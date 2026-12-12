import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFFont, PDFPage, degrees, rgb } from "pdf-lib";
import latin400 from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import latin700 from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url";
import ext400 from "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url";
import ext700 from "@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url";

type Kind = "latin" | "ext";
type Weight = 400 | 700;

const URLS: Record<Kind, Record<Weight, string>> = {
  latin: { 400: latin400, 700: latin700 },
  ext: { 400: ext400, 700: ext700 },
};

const bytesCache = new Map<string, Promise<ArrayBuffer>>();

export function fontBytes(kind: Kind, weight: Weight): Promise<ArrayBuffer> {
  const key = `${kind}${weight}`;
  let p = bytesCache.get(key);
  if (!p) {
    p = fetch(URLS[kind][weight]).then((r) => r.arrayBuffer());
    bytesCache.set(key, p);
  }
  return p;
}

let uiFontsPromise: Promise<void> | null = null;

/** Registers the same fonts that are stamped into the PDF so the HTML preview matches the output. */
export function registerUiFonts(): Promise<void> {
  if (!uiFontsPromise) {
    uiFontsPromise = (async () => {
      const faces: FontFace[] = [];
      for (const kind of ["latin", "ext"] as Kind[]) {
        for (const weight of [400, 700] as Weight[]) {
          const buf = await fontBytes(kind, weight);
          faces.push(
            new FontFace(kind === "latin" ? "HFSans" : "HFSansExt", buf.slice(0), { weight: String(weight) }),
          );
        }
      }
      await Promise.all(
        faces.map(async (f) => {
          await f.load();
          document.fonts.add(f);
        }),
      );
    })().catch(() => undefined);
  }
  return uiFontsPromise;
}

export const UI_FONT_STACK = "HFSans, HFSansExt, 'Helvetica Neue', Arial, sans-serif";

export class FontSet {
  latin!: PDFFont;
  ext: PDFFont | null = null;
  private latinSet = new Set<number>();
  private extSet = new Set<number>();

  static async create(doc: PDFDocument, bold: boolean, texts: string[]): Promise<FontSet> {
    doc.registerFontkit(fontkit);
    const w: Weight = bold ? 700 : 400;
    const fs = new FontSet();
    fs.latin = await doc.embedFont(await fontBytes("latin", w), { subset: true });
    fs.latinSet = new Set(fs.latin.getCharacterSet());
    const needsExt = texts.some((t) => Array.from(t).some((ch) => !fs.latinSet.has(ch.codePointAt(0)!)));
    if (needsExt) {
      fs.ext = await doc.embedFont(await fontBytes("ext", w), { subset: true });
      fs.extSet = new Set(fs.ext.getCharacterSet());
    }
    return fs;
  }

  runs(text: string): { font: PDFFont; str: string }[] {
    const out: { font: PDFFont; str: string }[] = [];
    for (const ch of Array.from(text)) {
      const cp = ch.codePointAt(0)!;
      let font: PDFFont | null = null;
      let c = ch;
      if (this.latinSet.has(cp)) font = this.latin;
      else if (this.ext && this.extSet.has(cp)) font = this.ext;
      else {
        font = this.latin;
        c = "?";
      }
      const last = out[out.length - 1];
      if (last && last.font === font) last.str += c;
      else out.push({ font, str: c });
    }
    return out;
  }

  width(text: string, size: number): number {
    return this.runs(text).reduce((a, r) => a + r.font.widthOfTextAtSize(r.str, size), 0);
  }

  draw(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    color: { r: number; g: number; b: number },
    rotation = 0,
  ) {
    const rad = (rotation * Math.PI) / 180;
    let cx = x;
    let cy = y;
    for (const run of this.runs(text)) {
      page.drawText(run.str, {
        x: cx,
        y: cy,
        size,
        font: run.font,
        color: rgb(color.r, color.g, color.b),
        rotate: degrees(rotation),
      });
      const w = run.font.widthOfTextAtSize(run.str, size);
      cx += Math.cos(rad) * w;
      cy += Math.sin(rad) * w;
    }
  }
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
