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
}

export const DEFAULT_STAMP: StampPrefs = { frame: true, icon: "adobe", heading: true, details: true, badge: true };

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
