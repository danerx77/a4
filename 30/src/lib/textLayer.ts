/* Niewidoczna warstwa tekstu dla arkuszy zapisanych jako OBRAZ (tryb rastrowy drukarki „PdfForge PDF”).
 * Gdy arkusza nie da się złożyć wektorowo (jasność / kontrast, „Drukuj jako obraz”, wyłączony tryb inteligentny), wynik jest bitmapą –
 * ale tekst z oryginału jest dopisywany na wierzchu jako niewidoczny (tryb renderowania 3), więc plik nadal można przeszukiwać,
 * zaznaczać i kopiować z niego tekst (jak po OCR, tylko dokładniej – tekst pochodzi z pliku źródłowego). */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDFDocument, TextRenderingMode, beginText, endText, popGraphicsState, pushGraphicsState, setCharacterSpacing, setFontAndSize, setTextMatrix, setTextRenderingMode, showText } from "pdf-lib";
import type { JobPlan } from "./printEngine";
import { FontSet } from "./pdfText";

interface Item {
  face: number;
  str: string;
  x: number;
  y: number;
  size: number;
  ang: number;
  width: number;
}

const MAX_ITEMS = 120_000;

type M = number[];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/** dopisuje niewidoczny tekst do arkuszy `out` (strona i = arkusz i planu). Zwraca liczbę dopisanych fragmentów. */
export async function addInvisibleText(out: PDFDocument, pdf: PDFDocumentProxy, plan: JobPlan, opts: { mirror?: boolean } = {}): Promise<number> {
  if (opts.mirror) return 0;
  const items: Item[] = [];
  const cache = new Map<number, { str: string; tr: M; width: number }[]>();
  const pageText = async (n: number) => {
    let c = cache.get(n);
    if (!c) {
      const pg = await pdf.getPage(n);
      const tc = await pg.getTextContent();
      c = [];
      for (const it of tc.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        c.push({ str: it.str, tr: it.transform as M, width: it.width });
      }
      pg.cleanup();
      cache.set(n, c);
    }
    return c;
  };
  for (let fi = 0; fi < plan.faces.length && items.length < MAX_ITEMS; fi++) {
    const spec = plan.faces[fi].spec;
    if (!spec) continue;
    for (const pl of spec.placements) {
      const pg = await pdf.getPage(pl.page);
      const vp = pg.getViewport({ scale: pl.scale });
      pg.cleanup();
      for (const t of await pageText(pl.page)) {
        const m = mul(vp.transform as M, t.tr);
        const size = Math.hypot(m[2], m[3]);
        if (!(size > 0.5)) continue;
        const x = pl.x + m[4];
        const y = pl.y + m[5];
        // poza komórką (przycięte) – pomijamy
        if (x < pl.bx - 2 || x > pl.bx + pl.bw + 2 || y < pl.by - 2 || y > pl.by + pl.bh + 2) continue;
        items.push({ face: fi, str: t.str, x, y, size, ang: -Math.atan2(m[1], m[0]), width: t.width * pl.scale });
      }
    }
  }
  if (!items.length) return 0;

  const fonts = await FontSet.create(out, "arial", false, items.map((i) => i.str));
  for (const it of items) {
    const page = out.getPage(it.face);
    const H = page.getHeight();
    const cos = Math.cos(it.ang);
    const sin = Math.sin(it.ang);
    const runs = fonts.runs(it.str);
    // rozciągnięcie tekstu do szerokości z oryginału (odstęp między znakami), żeby zaznaczenie pasowało do obrazu
    const w0 = runs.reduce((a, r) => a + r.font.widthOfTextAtSize(r.str, it.size), 0);
    const n = Array.from(it.str).length;
    const cs = n > 1 && w0 > 0 && it.width > 0 ? Math.max(-it.size * 0.3, Math.min(it.size * 1.5, (it.width - w0) / (n - 1))) : 0;
    let off = 0;
    for (const r of runs) {
      const key = page.node.newFontDictionary(r.font.name, r.font.ref);
      const px = it.x + cos * off;
      const py = H - it.y - sin * off;
      page.pushOperators(
        pushGraphicsState(),
        beginText(),
        setTextRenderingMode(TextRenderingMode.Invisible),
        setFontAndSize(key, it.size),
        setCharacterSpacing(cs),
        setTextMatrix(cos, sin, -sin, cos, px, py),
        showText(r.font.encodeText(r.str)),
        endText(),
        popGraphicsState(),
      );
      off += r.font.widthOfTextAtSize(r.str, it.size) + cs * Array.from(r.str).length;
    }
  }
  return items.length;
}
