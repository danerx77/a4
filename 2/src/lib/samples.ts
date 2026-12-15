import { PDFDocument, PDFPage, rgb } from "pdf-lib";
import { FontSet, hexToRgb } from "./pdfText";

export type SampleKind = "report" | "contract" | "deck";

interface Spec {
  name: string;
  tag: string;
  accent: string;
  chapters: string[];
  size: (i: number) => [number, number];
}

const SPECS: Record<SampleKind, Spec> = {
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

export async function makeSample(kind: SampleKind): Promise<{ name: string; bytes: Uint8Array }> {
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
];
