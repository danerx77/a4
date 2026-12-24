/* Inteligentna drukarka „PdfForge PDF” – wynik WEKTOROWY.
 *
 * Dotychczas wirtualna drukarka zamieniała każdy arkusz na obraz (JPEG / PNG), więc tekst w wyniku nie był tekstem.
 * Tu arkusze z planu wydruku (`planJob`) są składane z PRAWDZIWEJ zawartości stron źródłowego PDF-a (pdf-lib `embedPage`):
 * tekst, czcionki, krzywe i obrazy zostają takie, jak w pliku – wynik można zaznaczać, przeszukiwać i kopiować, a plik jest mały.
 * Obsługiwane wektorowo: wiele stron na arkuszu, skala / dopasowanie, obrót stron i arkuszy, własne papiery, ramki, margines
 * drukarki (przycinanie), kolor / skala szarości / czarno-biały (jako odcienie szarości – blend „Color”), oszczędzanie tonera,
 * negatyw (blend „Difference”), lustro, znak wodny, znaczniki cięcia, linia informacyjna, wygląd adnotacji / pól formularza
 * (spłaszczany do zawartości zgodnie z flagami wydruku). Tylko jasność / kontrast i „Drukuj jako obraz” wymuszają tryb rastrowy. */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFHexString,
  PDFRef,
  PDFStream,
  PDFString,
  clip,
  concatTransformationMatrix,
  drawObject,
  endPath,
  fill,
  grayscale,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setFillingColor,
  setGraphicsState,
  type PDFEmbeddedPage,
  type PDFPage,
} from "pdf-lib";
import type { JobPlan, PrintSettings } from "./printEngine";
import type { PrinterProps } from "./printerProps";
import type { PdfPrinterSettings } from "./pdfPrinter";
import { FontSet, hexToRgb } from "./pdfText";
import { writeOutline, type BmNode } from "./bookmarks";

export type VectorIntent = "print" | "display" | "none";

/** Czy cały wydruk da się złożyć wektorowo (bez rastrowania). */
export function canVector(s: Pick<PrintSettings, "asImage">, p: PrinterProps, cfg: PdfPrinterSettings): boolean {
  return rasterReason(s, p, cfg) === null;
}

/** Powód, dla którego wydruk jest rastrowy (do wyświetlenia w oknie), albo null gdy wektorowy. */
export function rasterReason(s: Pick<PrintSettings, "asImage">, p: PrinterProps, cfg: PdfPrinterSettings): string | null {
  if (cfg.smart === false) return "Wyłączono tryb inteligentny w ustawieniach drukarki PdfForge PDF.";
  if (s.asImage) return "Zaznaczono „Drukuj jako obraz”.";
  if (p.brightness !== 100 || p.contrast !== 100) return "Zmieniono jasność lub kontrast (wymaga przetworzenia pikseli).";
  return null;
}

/** Dopisuje do strony wygląd adnotacji i pól formularza (strumienie AP), żeby `embedPage` – który kopiuje tylko treść strony – je zachował. */
export function flattenAppearances(doc: PDFDocument, intent: VectorIntent): number {
  if (intent === "none") return 0;
  const ctx = doc.context;
  let added = 0;
  for (const page of doc.getPages()) {
    let annots: PDFArray | undefined;
    try {
      annots = page.node.Annots();
    } catch {
      annots = undefined;
    }
    if (!annots || !annots.size()) continue;
    let wrapped = false;
    for (let j = 0; j < annots.size(); j++) {
      try {
        const a = annots.lookupMaybe(j, PDFDict);
        if (!a) continue;
        const sub = (a.get(PDFName.of("Subtype")) as PDFName | undefined)?.toString();
        if (sub === "/Link" || sub === "/Popup") continue;
        const fl = (a.lookupMaybe(PDFName.of("F"), PDFNumber)?.asNumber() ?? 0) | 0;
        const hidden = (fl & 2) !== 0;
        const noView = (fl & 32) !== 0;
        const printable = (fl & 4) !== 0;
        if (hidden) continue;
        if (intent === "print" ? !printable : noView) continue;
        const ap = a.lookupMaybe(PDFName.of("AP"), PDFDict);
        if (!ap) continue;
        let ref: PDFRef | undefined;
        let stream: PDFStream | undefined;
        let dict: PDFDict | undefined;
        const first = ap.get(PDFName.of("N"));
        const take = (o: unknown): boolean => {
          if (!(o instanceof PDFRef)) return false;
          const t = ctx.lookup(o);
          if (t instanceof PDFStream) {
            ref = o;
            stream = t;
            return true;
          }
          if (t instanceof PDFDict) dict = t;
          return false;
        };
        if (!take(first) && dict) {
          const as = a.get(PDFName.of("AS"));
          if (as instanceof PDFName) take((dict as PDFDict).get(as));
        }
        if (!ref || !stream) continue;
        const st: PDFStream = stream;
        const rect = a.lookupMaybe(PDFName.of("Rect"), PDFArray);
        if (!rect || rect.size() < 4) continue;
        const r = [0, 1, 2, 3].map((k) => rect.lookup(k, PDFNumber).asNumber());
        const rx0 = Math.min(r[0], r[2]);
        const rx1 = Math.max(r[0], r[2]);
        const ry0 = Math.min(r[1], r[3]);
        const ry1 = Math.max(r[1], r[3]);
        const bb = st.dict.lookupMaybe(PDFName.of("BBox"), PDFArray);
        if (!bb || bb.size() < 4) continue;
        const b = [0, 1, 2, 3].map((k) => bb.lookup(k, PDFNumber).asNumber());
        const mm = st.dict.lookupMaybe(PDFName.of("Matrix"), PDFArray);
        const m = mm && mm.size() >= 6 ? [0, 1, 2, 3, 4, 5].map((k) => mm.lookup(k, PDFNumber).asNumber()) : [1, 0, 0, 1, 0, 0];
        const xs: number[] = [];
        const ys: number[] = [];
        for (const [x, y] of [
          [b[0], b[1]],
          [b[2], b[1]],
          [b[0], b[3]],
          [b[2], b[3]],
        ]) {
          xs.push(m[0] * x + m[2] * y + m[4]);
          ys.push(m[1] * x + m[3] * y + m[5]);
        }
        const tx0 = Math.min(...xs);
        const tx1 = Math.max(...xs);
        const ty0 = Math.min(...ys);
        const ty1 = Math.max(...ys);
        const sx = tx1 - tx0 > 1e-6 ? (rx1 - rx0) / (tx1 - tx0) : 1;
        const sy = ty1 - ty0 > 1e-6 ? (ry1 - ry0) / (ty1 - ty0) : 1;
        if (!wrapped) {
          // zrównoważenie q/Q w oryginalnej treści strony – nasze operatory zawsze zaczynają od czystego stanu
          const start = ctx.register(ctx.stream("q"));
          const end = ctx.register(ctx.stream("Q"));
          page.node.wrapContentStreams(start, end);
          wrapped = true;
        }
        const name = page.node.newXObject("PfAnnot", ref);
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, rx0 - tx0 * sx, ry0 - ty0 * sy), drawObject(name), popGraphicsState());
        added++;
      } catch {
        /* uszkodzona adnotacja – pomijamy */
      }
    }
  }
  return added;
}

const ptr = (n: number) => Math.round(n * 1000) / 1000;
const MM = 72 / 25.4;

export interface VectorJob {
  /** PDF dokumentu po zastosowaniu zmian (to samo, co widzi podgląd wydruku) */
  srcBytes: Uint8Array;
  plan: JobPlan;
  intent: VectorIntent;
  props: PrinterProps;
  title: string;
  hwMm: number;
  cfg: PdfPrinterSettings;
  /** zakładki dokumentu (z `collectOutline`) – trafiają do wyniku, wskazując pierwszy arkusz z daną stroną */
  outline?: BmNode[];
  onProgress?: (done: number, total: number) => void;
}

export interface VectorResult {
  bytes: Uint8Array;
  /** ile arkuszy złożono wektorowo */
  sheets: number;
  /** ile adnotacji / pól dołączono do zawartości */
  annots: number;
  /** ile hiperłączy zachowano */
  links: number;
  /** liczba zakładek najwyższego poziomu przeniesionych do wyniku */
  bookmarks: number;
}

export async function planToVectorPdf(job: VectorJob): Promise<VectorResult> {
  const { plan, props: p, cfg } = job;
  const src = await PDFDocument.load(job.srcBytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  const annots = flattenAppearances(src, job.intent);
  const srcPages = src.getPages();

  const out = await PDFDocument.create();

  // numery stron, które trafią do wyniku (każda osadzona raz, mimo wielu kopii / arkuszy)
  const needed = [...new Set(plan.faces.flatMap((f) => (f.spec ? f.spec.placements.map((pl) => pl.page) : [])))].filter((n) => n >= 1 && n <= srcPages.length);
  const boxes = needed.map((n) => {
    const b = srcPages[n - 1].getCropBox();
    return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
  });
  // jedno wywołanie = wspólne kopiowanie zasobów (czcionki i obrazy nie dublują się między stronami)
  const embedded = needed.length
    ? await out.embedPages(
        needed.map((n) => srcPages[n - 1]),
        boxes,
      )
    : [];
  const emb = new Map<number, PDFEmbeddedPage>();
  needed.forEach((n, i) => emb.set(n, embedded[i]));

  const wmText = p.wmOn ? p.wmText.trim() : "";
  const infoText = `${job.title} · ${new Date().toLocaleString("pl-PL")} · PdfForge`;
  let fonts: FontSet | null = null;
  if (wmText || p.pageInfo) fonts = await FontSet.create(out, "arial", true, [wmText, infoText]);

  // ExtGState: blendy i przezroczystość składane ręcznie (pdf-lib nie zna blendów „Color” itd.)
  const gsFor = (page: PDFPage, key: string, props: Record<string, unknown>) => page.node.newExtGState(key, out.context.obj({ Type: "ExtGState", ...props }) as PDFDict);

  // hiperłącza (adresy URL i skoki do stron) – przenoszone na arkusze z przeliczonym położeniem
  const refToPage = new Map<string, number>();
  srcPages.forEach((pg, i) => refToPage.set(pg.ref.toString(), i + 1));
  const firstFace = new Map<number, number>();
  plan.faces.forEach((f, fi) => f.spec?.placements.forEach((pl) => !firstFace.has(pl.page) && firstFace.set(pl.page, fi)));
  const pendingLinks: { face: number; rect: number[]; uri?: string; destPage?: number }[] = [];
  const linksOf = (n: number) => {
    const res: { rect: number[]; uri?: string; destPage?: number }[] = [];
    const sp = srcPages[n - 1];
    let arr: PDFArray | undefined;
    try {
      arr = sp.node.Annots();
    } catch {
      arr = undefined;
    }
    if (!arr) return res;
    for (let j = 0; j < arr.size(); j++) {
      try {
        const a = arr.lookupMaybe(j, PDFDict);
        if (!a || (a.get(PDFName.of("Subtype")) as PDFName | undefined)?.toString() !== "/Link") continue;
        const rr = a.lookupMaybe(PDFName.of("Rect"), PDFArray);
        if (!rr || rr.size() < 4) continue;
        const rect = [0, 1, 2, 3].map((k) => rr.lookup(k, PDFNumber).asNumber());
        const act = a.lookupMaybe(PDFName.of("A"), PDFDict);
        let uri: string | undefined;
        let destPage: number | undefined;
        let dest: unknown = a.get(PDFName.of("Dest"));
        if (act) {
          const kind = (act.get(PDFName.of("S")) as PDFName | undefined)?.toString();
          if (kind === "/URI") {
            const u = act.lookup(PDFName.of("URI"));
            if (u instanceof PDFString || u instanceof PDFHexString) uri = u.decodeText();
          } else if (kind === "/GoTo") dest = act.get(PDFName.of("D"));
        }
        if (!uri) {
          const da = dest instanceof PDFArray ? dest : dest instanceof PDFRef ? src.context.lookup(dest, PDFArray) : undefined;
          const t = da?.get(0);
          if (t instanceof PDFRef) destPage = refToPage.get(t.toString());
        }
        if (uri || destPage) res.push({ rect, uri, destPage });
      } catch {
        /* uszkodzone łącze – pomijamy */
      }
    }
    return res;
  };
  const linkCache = new Map<number, ReturnType<typeof linksOf>>();

  let sheets = 0;
  for (let fi = 0; fi < plan.faces.length; fi++) {
    const face = plan.faces[fi];
    const spec = face.spec;
    const W = spec ? spec.pw : face.w;
    const H = spec ? spec.ph : face.h;
    const page = out.addPage([W, H]);
    job.onProgress?.(fi, plan.faces.length);
    if (!spec) continue;
    sheets++;

    // 1) zawartość stron (z lustrem, jeśli wybrano)
    page.pushOperators(pushGraphicsState());
    if (p.mirror) page.pushOperators(concatTransformationMatrix(-1, 0, 0, 1, W, 0));
    for (const pl of spec.placements) {
      const e = emb.get(pl.page);
      const sp = srcPages[pl.page - 1];
      if (!e || !sp) continue;
      const cb = sp.getCropBox();
      const cw = cb.width;
      const ch = cb.height;
      const rot = (((sp.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
      const s = pl.scale;
      const X0 = pl.x;
      const Y0 = H - (pl.y + pl.h);
      let m: [number, number, number, number, number, number];
      if (rot === 90) m = [0, -s, s, 0, X0, Y0 + s * cw];
      else if (rot === 180) m = [-s, 0, 0, -s, X0 + s * cw, Y0 + s * ch];
      else if (rot === 270) m = [0, s, -s, 0, X0 + s * ch, Y0];
      else m = [s, 0, 0, s, X0, Y0];
      const name = page.node.newXObject("PfPage", e.ref);
      page.pushOperators(
        pushGraphicsState(),
        rectangle(ptr(pl.bx), ptr(H - pl.by - pl.bh), ptr(pl.bw), ptr(pl.bh)),
        clip(),
        endPath(),
        concatTransformationMatrix(m[0], m[1], m[2], m[3], ptr(m[4]), ptr(m[5])),
        drawObject(name),
        popGraphicsState(),
      );
      if (spec.border) page.drawRectangle({ x: X0, y: Y0, width: pl.w, height: pl.h, borderColor: rgb(0, 0, 0), borderWidth: 0.5 });
      if (!p.mirror) {
        let ls = linkCache.get(pl.page);
        if (!ls) linkCache.set(pl.page, (ls = linksOf(pl.page)));
        for (const l of ls) {
          const xs: number[] = [];
          const ys: number[] = [];
          for (const [x, y] of [
            [l.rect[0], l.rect[1]],
            [l.rect[2], l.rect[3]],
          ]) {
            const u = x - cb.x;
            const v = y - cb.y;
            xs.push(m[0] * u + m[2] * v + m[4]);
            ys.push(m[1] * u + m[3] * v + m[5]);
          }
          const rc = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
          // tylko część łącza widoczna w komórce arkusza
          const cx0 = pl.bx;
          const cx1 = pl.bx + pl.bw;
          const cy0 = H - pl.by - pl.bh;
          const cy1 = H - pl.by;
          const r2 = [Math.max(rc[0], cx0), Math.max(rc[1], cy0), Math.min(rc[2], cx1), Math.min(rc[3], cy1)];
          if (r2[2] - r2[0] > 1 && r2[3] - r2[1] > 1) pendingLinks.push({ face: fi, rect: r2, uri: l.uri, destPage: l.destPage });
        }
      }
    }
    page.pushOperators(popGraphicsState());

    const full = () => rectangle(0, 0, ptr(W), ptr(H));
    // 2) negatyw (różnica z bielą)
    if (p.negative) {
      const gs = gsFor(page, "PfNeg", { BM: PDFName.of("Difference") });
      page.pushOperators(pushGraphicsState(), setGraphicsState(gs), setFillingColor(grayscale(1)), full(), fill(), popGraphicsState());
    }
    // 3) skala szarości i czarno-biały → odcienie szarości (blend „Color” z szarością zachowuje jasność, usuwa barwę)
    if (spec.color !== "color") {
      const gs = gsFor(page, "PfGray", { BM: PDFName.of("Color") });
      page.pushOperators(pushGraphicsState(), setGraphicsState(gs), setFillingColor(grayscale(0.5)), full(), fill(), popGraphicsState());
    }
    // 4) oszczędzanie tonera: rozjaśnienie o 45 %
    if (spec.saveToner) {
      const gs = gsFor(page, "PfToner", { ca: 0.45, CA: 0.45 });
      page.pushOperators(pushGraphicsState(), setGraphicsState(gs), setFillingColor(grayscale(1)), full(), fill(), popGraphicsState());
    }

    // 5) znaczniki cięcia
    const inset = Math.max(job.hwMm, 3) * MM;
    if (p.cropMarks) {
      const len = 5 * MM;
      const line = { thickness: 0.4, color: rgb(0, 0, 0) };
      for (const [x, y, dx, dy] of [
        [inset, inset, 1, 1],
        [W - inset, inset, -1, 1],
        [inset, H - inset, 1, -1],
        [W - inset, H - inset, -1, -1],
      ] as const) {
        page.drawLine({ start: { x, y: H - y }, end: { x: x + dx * len, y: H - y }, ...line });
        page.drawLine({ start: { x, y: H - y }, end: { x, y: H - (y + dy * len) }, ...line });
      }
    }
    // 6) linia informacyjna u dołu arkusza
    if (p.pageInfo && fonts) fonts.draw(page, infoText, inset + 7 * MM, inset - 1.5 * MM, 2.6 * MM * 0.8, { r: 0, g: 0, b: 0 });
    // 7) znak wodny (prawdziwy tekst – można go zaznaczyć)
    if (wmText && fonts) {
      const size0 = (Math.min(W, H) * p.wmSize) / 100;
      const maxW = Math.hypot(W, H) * 0.92;
      const tw0 = fonts.width(wmText, size0);
      const size = tw0 > maxW ? (size0 * maxW) / tw0 : size0;
      const tw = fonts.width(wmText, size);
      const a = (p.wmAngle * Math.PI) / 180;
      const dx = -tw / 2;
      const dy = -size * 0.35;
      const x = W / 2 + dx * Math.cos(a) - dy * Math.sin(a);
      const y = H / 2 + dx * Math.sin(a) + dy * Math.cos(a);
      fonts.draw(page, wmText, x, y, size, hexToRgb(p.wmColor), p.wmAngle, { opacity: Math.min(1, Math.max(0.02, p.wmOpacity / 100)) });
    }
  }
  job.onProgress?.(plan.faces.length, plan.faces.length);

  let links = 0;
  for (const l of pendingLinks) {
    try {
      const page = out.getPage(l.face);
      const base: Record<string, any> = { Type: "Annot", Subtype: "Link", Rect: l.rect.map(ptr), Border: [0, 0, 0], F: 4 };
      if (l.uri) base.A = { Type: "Action", S: "URI", URI: PDFString.of(l.uri) };
      else {
        const target = l.destPage ? firstFace.get(l.destPage) : undefined;
        if (target === undefined) continue;
        base.Dest = [out.getPage(target).ref, PDFName.of("Fit")];
      }
      page.node.addAnnot(out.context.register(out.context.obj(base as never)));
      links++;
    } catch {
      /* pomijamy */
    }
  }

  // zakładki (konspekt): strona dokumentu → pierwszy arkusz, na którym się znalazła
  let bookmarks = 0;
  if (job.outline?.length) {
    try {
      const nPages = Math.max(0, ...[...firstFace.keys()]);
      const map = Array.from({ length: nPages }, (_, i) => {
        const f = firstFace.get(i + 1);
        return f === undefined ? undefined : out.getPage(f);
      }) as PDFPage[];
      writeOutline(out, map, job.outline);
      bookmarks = job.outline.length;
    } catch (e) {
      console.warn("Nie udało się zapisać zakładek w wyniku drukarki PDF:", e);
    }
  }

  if (cfg.addInfo) {
    out.setTitle(cfg.title || job.title);
    if (cfg.author) out.setAuthor(cfg.author);
    out.setProducer("PdfForge PDF (inteligentna drukarka – wektorowa)");
    out.setCreator("PdfForge");
    out.setCreationDate(new Date());
    out.setModificationDate(new Date());
  } else {
    out.setProducer("");
    out.setCreator("");
  }
  const bytes = await out.save({ useObjectStreams: true });
  return { bytes, sheets, annots, links, bookmarks };
}
