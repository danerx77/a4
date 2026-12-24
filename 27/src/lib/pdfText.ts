import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  PDFFont,
  PDFPage,
  beginText,
  degrees,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSpacing,
  setCharacterSqueeze,
  setFillingColor,
  setFontAndSize,
  setTextMatrix,
  showText,
} from "pdf-lib";
import arimoLatin400 from "@fontsource/arimo/files/arimo-latin-400-normal.woff?inline";
import arimoLatin700 from "@fontsource/arimo/files/arimo-latin-700-normal.woff?inline";
import arimoExt400 from "@fontsource/arimo/files/arimo-latin-ext-400-normal.woff?inline";
import arimoExt700 from "@fontsource/arimo/files/arimo-latin-ext-700-normal.woff?inline";
import tinosLatin400 from "@fontsource/tinos/files/tinos-latin-400-normal.woff?inline";
import tinosLatin700 from "@fontsource/tinos/files/tinos-latin-700-normal.woff?inline";
import tinosExt400 from "@fontsource/tinos/files/tinos-latin-ext-400-normal.woff?inline";
import tinosExt700 from "@fontsource/tinos/files/tinos-latin-ext-700-normal.woff?inline";
import cousineLatin400 from "@fontsource/cousine/files/cousine-latin-400-normal.woff?inline";
import cousineLatin700 from "@fontsource/cousine/files/cousine-latin-700-normal.woff?inline";
import cousineExt400 from "@fontsource/cousine/files/cousine-latin-ext-400-normal.woff?inline";
import cousineExt700 from "@fontsource/cousine/files/cousine-latin-ext-700-normal.woff?inline";
import notoLatin400 from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?inline";
import notoLatin700 from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?inline";
import notoExt400 from "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?inline";
import notoExt700 from "@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?inline";
import type { FontId } from "./types";

type Kind = "latin" | "ext";
type Weight = 400 | 700;

const URLS: Record<FontId, Record<Kind, Record<Weight, string>>> = {
  arial: { latin: { 400: arimoLatin400, 700: arimoLatin700 }, ext: { 400: arimoExt400, 700: arimoExt700 } },
  times: { latin: { 400: tinosLatin400, 700: tinosLatin700 }, ext: { 400: tinosExt400, 700: tinosExt700 } },
  courier: {
    latin: { 400: cousineLatin400, 700: cousineLatin700 },
    ext: { 400: cousineExt400, 700: cousineExt700 },
  },
  noto: { latin: { 400: notoLatin400, 700: notoLatin700 }, ext: { 400: notoExt400, 700: notoExt700 } },
};

const FALLBACK: Record<FontId, string> = {
  arial: "Arial, 'Helvetica Neue', sans-serif",
  times: "'Times New Roman', Times, serif",
  courier: "'Courier New', Courier, monospace",
  noto: "'Noto Sans', 'Segoe UI', sans-serif",
};

const bytesCache = new Map<string, Promise<ArrayBuffer>>();

export function fontBytes(font: FontId, kind: Kind, weight: Weight): Promise<ArrayBuffer> {
  const key = `${font}${kind}${weight}`;
  let p = bytesCache.get(key);
  if (!p) {
    p = fetch(URLS[font][kind][weight]).then((r) => r.arrayBuffer());
    bytesCache.set(key, p);
  }
  return p;
}

const uiFonts = new Map<FontId, Promise<void>>();

/** Registers the same fonts that are stamped into the PDF so the HTML preview matches the output. */
export function registerUiFont(font: FontId): Promise<void> {
  let p = uiFonts.get(font);
  if (!p) {
    p = (async () => {
      const faces: FontFace[] = [];
      for (const kind of ["latin", "ext"] as Kind[]) {
        for (const weight of [400, 700] as Weight[]) {
          const buf = await fontBytes(font, kind, weight);
          faces.push(new FontFace(`HF-${font}${kind === "ext" ? "-ext" : ""}`, buf.slice(0), { weight: String(weight) }));
        }
      }
      await Promise.all(
        faces.map(async (f) => {
          await f.load();
          document.fonts.add(f);
        }),
      );
    })().catch(() => undefined);
    uiFonts.set(font, p);
  }
  return p;
}

export function registerUiFonts(): Promise<void> {
  return Promise.all((Object.keys(URLS) as FontId[]).map(registerUiFont)).then(() => undefined);
}

export const uiFontStack = (font: FontId) => `HF-${font}, HF-${font}-ext, ${FALLBACK[font]}`;

export class FontSet {
  latin!: PDFFont;
  ext: PDFFont | null = null;
  private latinSet = new Set<number>();
  private extSet = new Set<number>();

  static async create(doc: PDFDocument, font: FontId, bold: boolean, texts: string[]): Promise<FontSet> {
    doc.registerFontkit(fontkit);
    const w: Weight = bold ? 700 : 400;
    const fs = new FontSet();
    fs.latin = await doc.embedFont(await fontBytes(font, "latin", w), { subset: true });
    fs.latinSet = new Set(fs.latin.getCharacterSet());
    const needsExt = texts.some((t) => Array.from(t).some((ch) => !fs.latinSet.has(ch.codePointAt(0)!)));
    if (needsExt) {
      fs.ext = await doc.embedFont(await fontBytes(font, "ext", w), { subset: true });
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
    opts: { underline?: boolean; opacity?: number } = {},
  ) {
    const rad = (rotation * Math.PI) / 180;
    const c = rgb(color.r, color.g, color.b);
    const opacity = opts.opacity ?? 1;
    let cx = x;
    let cy = y;
    for (const run of this.runs(text)) {
      page.drawText(run.str, { x: cx, y: cy, size, font: run.font, color: c, rotate: degrees(rotation), opacity });
      const w = run.font.widthOfTextAtSize(run.str, size);
      cx += Math.cos(rad) * w;
      cy += Math.sin(rad) * w;
    }
    if (opts.underline) {
      // offset the line a little below the baseline, perpendicular to the text direction
      const off = size * 0.12;
      const ox = Math.sin(rad) * off;
      const oy = -Math.cos(rad) * off;
      page.drawLine({
        start: { x: x + ox, y: y + oy },
        end: { x: cx + ox, y: cy + oy },
        thickness: Math.max(0.4, size * 0.06),
        color: c,
        opacity,
      });
    }
  }

  /** Single line with opacity (watermark): uses the standard drawText path, which supports transparency. */
  drawWithOpacity(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    color: { r: number; g: number; b: number },
    rotationDeg: number,
    opacity: number,
    italic: boolean,
  ) {
    const rad = (rotationDeg * Math.PI) / 180;
    const c = rgb(color.r, color.g, color.b);
    let cx = x;
    let cy = y;
    for (const run of this.runs(text)) {
      page.drawText(run.str, {
        x: cx,
        y: cy,
        size,
        font: run.font,
        color: c,
        rotate: degrees(rotationDeg),
        ySkew: italic ? degrees(12) : undefined,
        opacity,
      });
      const w = run.font.widthOfTextAtSize(run.str, size);
      cx += Math.cos(rad) * w;
      cy += Math.sin(rad) * w;
    }
  }

  /** Draws text with tracking, horizontal scale and a synthetic italic (used for user edited text). */
  drawStyled(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    color: { r: number; g: number; b: number },
    rotation = 0,
    o: StyledOpts = {},
  ) {
    const rad = (rotation * Math.PI) / 180;
    const cs = Math.cos(rad);
    const sn = Math.sin(rad);
    const t = o.italic ? Math.tan((12 * Math.PI) / 180) : 0;
    const h = o.hscale ?? 1;
    const tr = o.tracking ?? 0;
    const c = rgb(color.r, color.g, color.b);
    let cx = x;
    let cy = y;
    for (const run of this.runs(text)) {
      const key = page.node.newFontDictionary(run.font.name, run.font.ref);
      page.pushOperators(
        pushGraphicsState(),
        beginText(),
        setFillingColor(c),
        setFontAndSize(key, size),
        setCharacterSpacing(tr),
        setCharacterSqueeze(h * 100),
        setTextMatrix(cs, sn, cs * t - sn, sn * t + cs, cx, cy),
        showText(run.font.encodeText(run.str)),
        endText(),
        popGraphicsState(),
      );
      const w = (run.font.widthOfTextAtSize(run.str, size) + tr * Array.from(run.str).length) * h;
      cx += cs * w;
      cy += sn * w;
    }
    if (o.underline) {
      const off = size * 0.12;
      const ox = sn * off;
      const oy = -cs * off;
      page.drawLine({
        start: { x: x + ox, y: y + oy },
        end: { x: cx + ox, y: cy + oy },
        thickness: Math.max(0.4, size * 0.06),
        color: c,
      });
    }
  }
}

export interface StyledOpts {
  underline?: boolean;
  italic?: boolean;
  /** extra space after every character, pt */
  tracking?: number;
  /** horizontal scale, 1 = 100% */
  hscale?: number;
}

/** Width of `text` in pt with tracking and horizontal scaling applied. */
export function styledWidth(fs: FontSet, text: string, size: number, o: StyledOpts = {}): number {
  const h = o.hscale ?? 1;
  const n = Array.from(text).length;
  return (fs.width(text, size) + (o.tracking ?? 0) * n) * h;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
