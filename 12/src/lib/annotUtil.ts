import type { Annot, AnnotKind } from "./types";

export const ANNOT_COLORS = ["#f5c400", "#ff8a00", "#e5383b", "#d6336c", "#7048e8", "#1473e6", "#2d9d78", "#2b2b2b"];

export const KIND_LABEL: Record<AnnotKind, string> = {
  note: "Notatka",
  highlight: "Zakreślenie",
  underline: "Podkreślenie",
  strike: "Przekreślenie",
  rect: "Prostokąt",
  ellipse: "Elipsa",
  line: "Linia",
  arrow: "Strzałka",
  ink: "Rysunek",
};

const AUTHOR_KEY = "pdfcraft.author";

export function getAuthor(): string {
  try {
    return localStorage.getItem(AUTHOR_KEY)?.trim() || "Użytkownik";
  } catch {
    return "Użytkownik";
  }
}

export function setAuthor(name: string) {
  try {
    localStorage.setItem(AUTHOR_KEY, name.trim());
  } catch {
    /* ignore */
  }
}

export function defaultsFor(kind: AnnotKind): { width: number; opacity: number } {
  switch (kind) {
    case "highlight":
      return { width: 1, opacity: 0.4 };
    case "underline":
    case "strike":
      return { width: 1.5, opacity: 1 };
    case "note":
      return { width: 1, opacity: 1 };
    default:
      return { width: 2, opacity: 1 };
  }
}

export function moveAnnot(a: Annot, dx: number, dy: number): Annot {
  return {
    ...a,
    x: a.x + dx,
    y: a.y + dy,
    quads: a.quads?.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })),
    points: a.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
  };
}

export function boundsOf(rects: { x: number; y: number; w: number; h: number }[]) {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function fmtTs(ts: number): string {
  return new Date(ts).toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Adobe style time: today only "21:25", otherwise the date as well. */
export function fmtShort(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const time = d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const date = d.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}) });
  return `${date} ${time}`;
}

export const initialOf = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** "keep the tool selected" (the pin in the comment toolbar): after placing a comment the tool stays active */
const PIN_KEY = "pdfcraft.annotPin";
const pinListeners = new Set<() => void>();
export function getPin(): boolean {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}
export function setPin(v: boolean) {
  try {
    localStorage.setItem(PIN_KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
  pinListeners.forEach((l) => l());
}
export function subscribePin(cb: () => void) {
  pinListeners.add(cb);
  return () => {
    pinListeners.delete(cb);
  };
}
