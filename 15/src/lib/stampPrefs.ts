import { useEffect, useState } from "react";

/**
 * Wygląd stempla statusu podpisu (rysowanego na polu podpisu w widoku dokumentu).
 * Dwa niezależne wybory (po dwie opcje w osobnych rzędach) + trzy przełączniki:
 *  - frame: "z ramką i tłem" (jak w Acrobacie) albo "bez ramki"
 *  - icon:  "adobe" (gruby zielony ptaszek z cieniem / czerwone X) albo "ring" (pierścień z ikoną)
 */
export interface StampPrefs {
  frame: boolean;
  icon: "adobe" | "ring";
  heading: boolean;
  details: boolean;
  badge: boolean;
  /** multiplier of the automatic text size (1 = like Acrobat, which fits the text to the field) */
  textScale: number;
  /** also show a small status badge on signature fields that keep their own (original) look */
  customBadge: boolean;
}

export const DEFAULT_STAMP: StampPrefs = { frame: true, icon: "adobe", heading: true, details: true, badge: true, textScale: 1, customBadge: false };

const KEY = "pdfcraft.stamp";
const EVT = "pdfcraft:stamp";

export function loadStamp(): StampPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        frame: raw.frame !== false,
        icon: raw.icon === "ring" ? "ring" : "adobe",
        heading: raw.heading !== false,
        details: raw.details !== false,
        badge: raw.badge !== false,
        textScale: typeof raw.textScale === "number" ? Math.max(0.6, Math.min(1.5, raw.textScale)) : 1,
        customBadge: raw.customBadge === true,
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_STAMP };
}

export function saveStamp(p: StampPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVT));
}

export function useStampPrefs(): [StampPrefs, (patch: Partial<StampPrefs>) => void] {
  const [prefs, setPrefs] = useState<StampPrefs>(() => loadStamp());
  useEffect(() => {
    const on = () => setPrefs(loadStamp());
    window.addEventListener(EVT, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(EVT, on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return [prefs, (patch) => saveStamp({ ...loadStamp(), ...patch })];
}

/** "2026.11.30 16:31:59 CET" */
export function stampDate(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  let tz = "";
  try {
    tz = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(d).find((x) => x.type === "timeZoneName")?.value ?? "";
  } catch {
    /* ignore */
  }
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${tz ? " " + tz : ""}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Largest font size (px) at which the wrapped lines fit into w × h; returns the size and the number of wrapped lines. */
export function fitText(lines: string[], w: number, h: number, max: number, min = 6): number {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const ctx = measureCtx;
  if (ctx) ctx.font = `100px "Times New Roman", Times, serif`;
  if (!ctx) return Math.max(min, Math.min(max, h / (lines.length * 1.3)));
  for (let size = max; size >= min; size -= Math.max(0.1, size * 0.03)) {
    // measured at a fixed reference size and scaled – exact at any (also tiny) size
    const k = size / 100;
    let rows = 0;
    for (const line of lines) {
      let cur = "";
      let n = 1;
      for (const word of line.split(" ")) {
        const t = cur ? cur + " " + word : word;
        if (cur && ctx.measureText(t).width * k > w) {
          n++;
          cur = word;
        } else cur = t;
      }
      rows += n;
    }
    if (rows * size * 1.2 <= h) return size;
  }
  return min;
}

/* ------------------------------------------------------------------ */
/* Automatic layout of the stamp text – the way Acrobat fits it        */
/* ------------------------------------------------------------------ */

const HEAD_FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';
const BODY_FONT = '"Times New Roman", Times, "Liberation Serif", serif';
export const STAMP_HEAD_FONT = HEAD_FONT;
export const STAMP_BODY_FONT = BODY_FONT;

function textWidth(font: string, text: string): number {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const ctx = measureCtx;
  if (!ctx) return text.length * 50;
  ctx.font = `100px ${font}`;
  return ctx.measureText(text).width; // width of the text at 100 px
}

function wrapRows(lines: string[], w: number, size: number): number {
  const k = size / 100;
  let rows = 0;
  for (const line of lines) {
    let cur = "";
    let n = 1;
    for (const word of line.split(" ")) {
      const t = cur ? cur + " " + word : word;
      if (cur && textWidth(BODY_FONT, t) * k > w) {
        n++;
        cur = word;
      } else cur = t;
    }
    rows += n;
  }
  return rows;
}

export interface StampLayout {
  /** heading lines (1 or 2) and their font size */
  head: string[];
  hs: number;
  /** body font size and top offset of the body */
  ts: number;
  textTop: number;
  pad: number;
}

/**
 * Acrobat fits the text of the signature appearance to the field: the font is as large as the field allows (longer text →
 * smaller font, a bigger field → a bigger font) and the heading ("Podpis jest prawidłowy") is a little larger than half
 * of the body or about a fifth of the field height, but never wider than the field. This reproduces that behaviour, so the
 * stamp is automatically adjusted to every field size – nothing is cut off and nothing is tiny.
 */
export function layoutStamp(o: { W: number; H: number; heading?: string; lines: string[]; showHeading: boolean; showText: boolean; textScale?: number }): StampLayout {
  const { W, H } = o;
  const pad = Math.max(0.6, Math.min(W, H) * 0.035);
  const availW = Math.max(4, W - 3 * pad);
  const scale = o.textScale ?? 1;
  const heading = o.showHeading ? (o.heading ?? "") : "";

  const headFor = (want: number): { head: string[]; hs: number } => {
    if (!heading) return { head: [], hs: 0 };
    const w1 = textWidth(HEAD_FONT, heading) / 100;
    const one = Math.min(want, availW / w1);
    if (one >= want * 0.62 || !heading.includes(" ")) return { head: [heading], hs: Math.max(0.8, one) };
    // narrow field: two lines, as Acrobat does for "Signature Not Verified"
    const words = heading.split(" ");
    let best: string[] = [heading];
    let bw = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const m = Math.max(textWidth(HEAD_FONT, a), textWidth(HEAD_FONT, b));
      if (m < bw) {
        bw = m;
        best = [a, b];
      }
    }
    const two = Math.min(want, availW / (bw / 100));
    return two > one ? { head: best, hs: Math.max(0.8, two) } : { head: [heading], hs: Math.max(0.8, one) };
  };

  if (!o.showText || !o.lines.length) {
    const want = Math.min(H * 0.34, 40) * scale;
    const h = headFor(want);
    return { head: h.head, hs: h.hs, ts: 0, textTop: pad + h.head.length * h.hs * 1.25, pad };
  }

  let best: StampLayout | null = null;
  const max = Math.max(1, H * 0.36);
  for (let size = max; size >= 0.8; size -= Math.max(0.05, size * 0.025)) {
    const h = headFor(Math.min(Math.max(size * 0.88, H * 0.2), H * 0.3) * scale);
    const headH = h.head.length * h.hs * 1.25;
    const rows = wrapRows(o.lines, availW, size * scale);
    const need = headH + rows * size * scale * 1.2;
    if (need <= H - 2 * pad) {
      best = { head: h.head, hs: h.hs, ts: size * scale, textTop: pad + headH, pad };
      break;
    }
  }
  if (!best) {
    const h = headFor(Math.max(0.8, H * 0.14));
    best = { head: h.head, hs: h.hs, ts: 0.8, textTop: pad + h.head.length * h.hs * 1.25, pad };
  }
  return best;
}
