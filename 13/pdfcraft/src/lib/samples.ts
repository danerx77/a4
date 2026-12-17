import { PDFDocument, PDFPage, rgb } from "pdf-lib";
import { FontSet, hexToRgb } from "./pdfText";
import { createSelfSigned, loadP12, signPdf, renderCustomStamp, bytesToBin, binToBytes, type Identity } from "./signing";
import forge from "node-forge";

type BaseKind = "report" | "contract" | "deck";
export type SampleKind = BaseKind | "signed" | "tampered" | "sig-zaufany" | "sig-szafir" | "sig-kwalifikowany" | "sig-niewidoczny";

interface Spec {
  name: string;
  tag: string;
  accent: string;
  chapters: string[];
  size: (i: number) => [number, number];
}

const SPECS: Record<BaseKind, Spec> = {
  report: {
    name: "Raport kwartalny Q3.pdf",
    tag: "RAP",
    accent: "#1473e6",
    chapters: [
      "Podsumowanie zarządu",
      "Wyniki sprzedaży",
      "Analiza rynku",
      "Koszty operacyjne",
      "Plan inwestycji",
      "Zespół i rekrutacja",
      "Ryzyka i szanse",
      "Wnioski i rekomendacje",
    ],
    size: () => [595, 842],
  },
  contract: {
    name: "Umowa ramowa.pdf",
    tag: "UMO",
    accent: "#2d9d78",
    chapters: [
      "Strony umowy",
      "Przedmiot umowy",
      "Harmonogram płatności",
      "Odpowiedzialność stron",
      "Poufność informacji",
      "Postanowienia końcowe",
    ],
    size: (i) => (i === 2 ? [842, 595] : [595, 842]),
  },
  deck: {
    name: "Prezentacja produktu.pdf",
    tag: "PRE",
    accent: "#d9480f",
    chapters: ["Witamy", "Problem klientów", "Nasze rozwiązanie", "Plan wdrożenia", "Pytania i odpowiedzi"],
    size: () => [960, 540],
  },
};

const LOREM = [
  "Zgodnie z przyjętymi założeniami, wyniki za ostatni okres przekroczyły prognozy o kilka punktów procentowych.",
  "Zespół projektowy zakończył kluczowe prace analityczne i przekazał rekomendacje do dalszej weryfikacji.",
  "Dzięki optymalizacji procesów udało się skrócić średni czas realizacji zamówienia o około jedną czwartą.",
  "W kolejnym kwartale planujemy rozszerzyć zakres działań i uruchomić pilotaż w dwóch nowych lokalizacjach.",
  "Szczegółowe zestawienia znajdują się w załącznikach, a źródła danych zostały zweryfikowane niezależnie.",
  "Wszystkie zmiany wymagają akceptacji obu stron i muszą zostać potwierdzone na piśmie przed wejściem w życie.",
];

function wrap(fs: FontSet, text: string, size: number, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (fs.width(t, size) > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function mix(hex: string, amount: number) {
  const c = hexToRgb(hex);
  return rgb(c.r + (1 - c.r) * amount, c.g + (1 - c.g) * amount, c.b + (1 - c.b) * amount);
}

function drawSamplePage(
  page: PDFPage,
  spec: Spec,
  i: number,
  regular: FontSet,
  bold: FontSet,
  W: number,
  H: number,
) {
  const accent = hexToRgb(spec.accent);
  const margin = 48;
  const landscape = W > H;
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });

  // title block (kept below the header zone so the stamped header stays readable)
  const blockH = landscape ? 78 : 64;
  const blockY = H - 78 - blockH;
  page.drawRectangle({ x: margin, y: blockY, width: W - margin * 2, height: blockH, color: rgb(accent.r, accent.g, accent.b) });
  bold.draw(page, spec.chapters[i], margin + 18, blockY + blockH / 2 - 8, landscape ? 26 : 21, { r: 1, g: 1, b: 1 });
  regular.draw(
    page,
    `${spec.name.replace(/\.pdf$/i, "")} · rozdział ${i + 1}`,
    margin + 18,
    blockY + 12,
    9.5,
    { r: 1, g: 1, b: 1 },
  );

  // paragraphs
  let y = blockY - 34;
  const colW = landscape ? (W - margin * 2 - 30) / 2 : W - margin * 2;
  const paragraphs = [LOREM[i % LOREM.length], LOREM[(i + 2) % LOREM.length], LOREM[(i + 4) % LOREM.length]];
  const gray = { r: 0.25, g: 0.27, b: 0.3 };
  const x0 = margin;
  for (let p = 0; p < (landscape ? 2 : 3); p++) {
    for (const line of wrap(regular, paragraphs[p], 11, colW)) {
      regular.draw(page, line, x0, y, 11, gray);
      y -= 16;
    }
    y -= 10;
  }

  // figure: bars
  const figX = landscape ? margin + colW + 30 : margin;
  const figTop = landscape ? blockY - 30 : y - 10;
  const figH = landscape ? 220 : 170;
  const figW = colW;
  page.drawRectangle({
    x: figX,
    y: figTop - figH,
    width: figW,
    height: figH,
    color: mix(spec.accent, 0.92),
    borderColor: mix(spec.accent, 0.7),
    borderWidth: 0.8,
  });
  const bars = 7;
  const bw = (figW - 40) / bars;
  for (let b = 0; b < bars; b++) {
    const v = 0.25 + 0.7 * Math.abs(Math.sin((b + 1) * (i + 2) * 0.9));
    const bh = (figH - 40) * v;
    page.drawRectangle({
      x: figX + 20 + b * bw + 4,
      y: figTop - figH + 20,
      width: bw - 8,
      height: bh,
      color: mix(spec.accent, b % 2 ? 0.25 : 0),
    });
  }
  regular.draw(page, `Rys. ${i + 1}. Wartości w ujęciu kwartalnym`, figX, figTop - figH - 16, 9, {
    r: 0.45,
    g: 0.45,
    b: 0.5,
  });

  // watermark-ish source tag so that moved pages can be recognised easily
  const tag = `${spec.tag}-${i + 1}`;
  const tagSize = landscape ? 64 : 76;
  const tw = bold.width(tag, tagSize);
  bold.draw(page, tag, W - margin - tw, 78, tagSize, {
    r: accent.r + (1 - accent.r) * 0.82,
    g: accent.g + (1 - accent.g) * 0.82,
    b: accent.b + (1 - accent.b) * 0.82,
  });
}

/* ------------------------------------------------------------------ */
/* signed samples – show the signature status (green / yellow / red)   */
/* ------------------------------------------------------------------ */

const DEMO_KEY = "pdfcraft.demoSigner.v1";
const DEMO_PASS = "pdfcraft-demo";
let demoIdentity: Promise<Identity> | null = null;

/** The demo signer is created once and kept, so that once it is trusted it stays trusted. */
function getDemoIdentity(): Promise<Identity> {
  if (!demoIdentity) {
    demoIdentity = (async () => {
      try {
        const stored = localStorage.getItem(DEMO_KEY);
        if (stored) return loadP12(binToBytes(forge.util.decode64(stored)), DEMO_PASS);
      } catch {
        /* create a new one */
      }
      // let the "busy" label paint before the (CPU heavy) key generation
      await new Promise((r) => setTimeout(r, 30));
      const { identity, p12 } = createSelfSigned({ name: "Anna Nowak (certyfikat demo PdfCraft)", org: "PdfCraft Demo", country: "PL", years: 10, password: DEMO_PASS });
      try {
        localStorage.setItem(DEMO_KEY, forge.util.encode64(bytesToBin(p12)));
      } catch {
        /* ignore */
      }
      return identity;
    })();
    demoIdentity.catch(() => (demoIdentity = null));
  }
  return demoIdentity;
}

async function makeSigned(tamper: boolean): Promise<{ name: string; bytes: Uint8Array }> {
  const base = await makeSample("contract");
  const id = await getDemoIdentity();
  // the standard Acrobat layered, text-only appearance – the one that has the yellow "?" in Acrobat (our stamp replaces it)
  const out = await signPdf(base.bytes, id, {
    reason: "Zatwierdzam tresc umowy",
    location: "Warszawa",
    visible: {
      page: 0,
      x: 0.08,
      y: 0.84,
      w: 250 / 595,
      h: 72 / 842,
      layered: ["Digitally signed by Anna Nowak (demo PdfCraft)", "Reason: Zatwierdzam tresc umowy", "Location: Warszawa", `Date: ${new Date().toISOString().slice(0, 10).replace(/-/g, ".")}`],
    },
  });
  if (!tamper) return { name: "Umowa podpisana.pdf", bytes: out };
  // change one character of the signed /Reason text – the file stays readable, but the signature no longer matches
  const needle = "/Reason <FEFF";
  const hay = bytesToBin(out.subarray(0, Math.min(out.length, 400000)));
  const at = hay.indexOf(needle);
  if (at >= 0) {
    const pos = at + needle.length + 3;
    out[pos] = out[pos] === 0x31 ? 0x32 : 0x31;
  }
  return { name: "Umowa zmieniona po podpisaniu.pdf", bytes: out };
}

/** Signatures with a look of their own (no Acrobat stamp): the viewer must show them untouched. */
async function makeOtherSigned(kind: "sig-zaufany" | "sig-szafir" | "sig-kwalifikowany" | "sig-niewidoczny"): Promise<{ name: string; bytes: Uint8Array }> {
  const base = await makeSample("contract");
  const id = await getDemoIdentity();
  const date = new Date().toLocaleString("pl-PL");
  const common = { reason: "Zatwierdzam treść umowy", location: "Warszawa" };
  if (kind === "sig-niewidoczny") {
    const out = await signPdf(base.bytes, id, { ...common, subFilter: "ETSI.CAdES.detached" });
    return { name: "Umowa – podpis niewidoczny (PAdES).pdf", bytes: out };
  }
  const dims = kind === "sig-szafir" ? { w: 120, h: 120 } : kind === "sig-zaufany" ? { w: 230, h: 100 } : { w: 280, h: 80 };
  const png = await renderCustomStamp(kind === "sig-zaufany" ? "zaufany" : kind === "sig-szafir" ? "szafir" : "kwalifikowany", "Anna Nowak", date, dims.w, dims.h);
  const out = await signPdf(base.bytes, id, {
    ...common,
    subFilter: kind === "sig-szafir" ? "adbe.pkcs7.detached" : "ETSI.CAdES.detached",
    visible: { page: 0, x: 0.08, y: 0.8, w: dims.w / 595, h: dims.h / 842, png },
  });
  const names = { "sig-zaufany": "Umowa – Podpis zaufany.pdf", "sig-szafir": "Umowa – pieczęć Szafir.pdf", "sig-kwalifikowany": "Umowa – podpis kwalifikowany (PAdES).pdf" } as const;
  return { name: names[kind], bytes: out };
}

export async function makeSample(kind: SampleKind): Promise<{ name: string; bytes: Uint8Array }> {
  if (kind === "signed") return makeSigned(false);
  if (kind === "tampered") return makeSigned(true);
  if (kind === "sig-zaufany" || kind === "sig-szafir" || kind === "sig-kwalifikowany" || kind === "sig-niewidoczny") return makeOtherSigned(kind);
  const spec = SPECS[kind];
  const doc = await PDFDocument.create();
  const regular = await FontSet.create(doc, "arial", false, ["ł"]);
  const bold = await FontSet.create(doc, "arial", true, ["ł"]);
  spec.chapters.forEach((_, i) => {
    const [W, H] = spec.size(i);
    const page = doc.addPage([W, H]);
    drawSamplePage(page, spec, i, regular, bold, W, H);
  });
  doc.setTitle(spec.name.replace(/\.pdf$/i, ""));
  const bytes = await doc.save();
  return { name: spec.name, bytes };
}

export const SAMPLE_INFO: { kind: SampleKind; title: string; desc: string; color: string }[] = [
  { kind: "report", title: "Raport kwartalny Q3", desc: "8 stron · A4", color: SPECS.report.accent },
  { kind: "contract", title: "Umowa ramowa", desc: "6 stron · A4 + 1 pozioma", color: SPECS.contract.accent },
  { kind: "deck", title: "Prezentacja produktu", desc: "5 slajdów · 16:9", color: SPECS.deck.accent },
  { kind: "signed", title: "Umowa podpisana cyfrowo", desc: "żółty ? → „Dodaj do zaufanych” → zielony ✓", color: "#1a7f37" },
  { kind: "sig-zaufany", title: "Podpis zaufany (gov.pl)", desc: "własna grafika – bez stempla, bez „?”", color: "#3b3f46" },
  { kind: "sig-szafir", title: "Pieczęć Szafir", desc: "niebieska okrągła pieczęć – wyświetlana bez zmian", color: "#1c4f9c" },
  { kind: "sig-kwalifikowany", title: "Podpis kwalifikowany (PAdES)", desc: "logo + „Elektronicznie podpisany przez”", color: "#d62828" },
  { kind: "sig-niewidoczny", title: "Podpis niewidoczny (PAdES)", desc: "brak pola na stronie – tylko pasek podpisów", color: "#6b7280" },
  { kind: "tampered", title: "Umowa zmieniona po podpisaniu", desc: "czerwony ✗ – podpis nieprawidłowy", color: "#c0392b" },
];
