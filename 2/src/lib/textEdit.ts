import type { FontId, TextEdit } from "./types";
import { fontInfo } from "./headerFooter";

/** line height as a multiple of the font size – shared by the HTML editor and the PDF export */
export const LINE_H = 1.2;

/** distance from the top of a text box to the baseline of line `k` (pt) */
export const baselineOffset = (font: FontId, size: number, k = 0) => size * (fontInfo(font).baseline + (LINE_H - 1) / 2) + k * size * LINE_H;

export const linesOf = (t: string) => t.split(/\r?\n/);

let cnv: HTMLCanvasElement | null = null;
const FAMILY: Record<FontId, string> = { arial: "Arial, sans-serif", times: "'Times New Roman', serif", courier: "'Courier New', monospace" };

/** approximate width of a text box in pt (used for hit testing / sizing) */
export function measureText(t: Pick<TextEdit, "text" | "font" | "bold" | "size">): { w: number; h: number } {
  cnv ??= document.createElement("canvas");
  const ctx = cnv.getContext("2d")!;
  ctx.font = `${t.bold ? "700" : "400"} ${t.size}px HF-${t.font}, ${FAMILY[t.font]}`;
  const ls = linesOf(t.text);
  const w = Math.max(...ls.map((l) => ctx.measureText(l || " ").width));
  return { w, h: ls.length * t.size * LINE_H };
}

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
export const rgbHex = (r: number, g: number, b: number) => `#${hex(r)}${hex(g)}${hex(b)}`;

/**
 * Looks at the rendered page and guesses the background and text colour in a rectangle
 * (rect in css px of the canvas' displayed size).
 */
export function sampleColors(
  canvas: HTMLCanvasElement | null,
  shownW: number,
  rect: { x: number; y: number; w: number; h: number },
): { bg: string; fg: string } {
  const fallback = { bg: "#ffffff", fg: "#000000" };
  if (!canvas || !canvas.width || !shownW) return fallback;
  try {
    const k = canvas.width / shownW;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return fallback;
    const px = (x: number, y: number) => {
      const cx = Math.max(0, Math.min(canvas.width - 1, Math.round(x * k)));
      const cy = Math.max(0, Math.min(canvas.height - 1, Math.round(y * k)));
      return ctx.getImageData(cx, cy, 1, 1).data;
    };
    const m = 2;
    const pts: [number, number][] = [
      [rect.x - m, rect.y + rect.h / 2],
      [rect.x + rect.w + m, rect.y + rect.h / 2],
      [rect.x + rect.w / 2, rect.y - m],
      [rect.x + rect.w / 2, rect.y + rect.h + m],
      [rect.x - m, rect.y - m],
      [rect.x + rect.w + m, rect.y + rect.h + m],
      [rect.x - m, rect.y + rect.h + m],
      [rect.x + rect.w + m, rect.y - m],
    ];
    const votes = new Map<string, { n: number; c: Uint8ClampedArray }>();
    for (const [x, y] of pts) {
      const c = px(x, y);
      const key = `${c[0] >> 4},${c[1] >> 4},${c[2] >> 4}`;
      const v = votes.get(key);
      if (v) v.n++;
      else votes.set(key, { n: 1, c });
    }
    const bgPx = [...votes.values()].sort((a, b) => b.n - a.n)[0].c;
    const bg = [bgPx[0], bgPx[1], bgPx[2]];
    const sx = Math.max(0, Math.floor(rect.x * k));
    const sy = Math.max(0, Math.floor(rect.y * k));
    const sw = Math.max(1, Math.min(canvas.width - sx, Math.ceil(rect.w * k)));
    const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil(rect.h * k)));
    const d = ctx.getImageData(sx, sy, sw, sh).data;
    let best = 0;
    let fg = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
      if (dist > best) {
        best = dist;
        fg = [d[i], d[i + 1], d[i + 2]];
      }
    }
    return { bg: rgbHex(bg[0], bg[1], bg[2]), fg: best < 90 ? "#000000" : rgbHex(fg[0], fg[1], fg[2]) };
  } catch {
    return fallback;
  }
}
