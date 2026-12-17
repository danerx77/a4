import { useSyncExternalStore } from "react";

/**
 * Navigation tools of the left tool bar: arrow (select / text selection), hand (drag the page), zoom (click = zoom in),
 * loupe (a floating magnifier window like in Acrobat – the mouse wheel over the marked area changes the magnification)
 * and snapshot (copies a chosen part of the page to the clipboard as a picture).
 */
export type ViewTool = "select" | "hand" | "zoom" | "dynzoom" | "loupe" | "snapshot";

/** tiny external store helper */
function makeStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      value = v;
      listeners.forEach((l) => l());
    },
    use: () =>
      useSyncExternalStore(
        (cb) => {
          listeners.add(cb);
          return () => listeners.delete(cb);
        },
        () => value,
      ),
  };
}

const toolStore = makeStore<ViewTool>("select");

export function setViewTool(t: ViewTool) {
  if (t === toolStore.get()) return;
  toolStore.set(t);
}

export const getViewTool = () => toolStore.get();
export const useViewTool = toolStore.use;

/** Loupe: the marked area (centre in pt, visual page space) and the size / magnification of the loupe window. */
export interface LoupeState {
  page: number;
  cx: number;
  cy: number;
  /** 1 = 100 % (96 dpi) */
  mag: number;
  /** size of the picture in the loupe window, css px */
  w: number;
  h: number;
}

export const LOUPE_MIN = 0.5;
export const LOUPE_MAX = 40;
export const LOUPE_DEFAULT: Pick<LoupeState, "mag" | "w" | "h"> = { mag: 4, w: 360, h: 260 };

const loupeStore = makeStore<LoupeState | null>(null);
export const getLoupe = loupeStore.get;
export const useLoupe = loupeStore.use;
export function setLoupe(next: LoupeState | null) {
  loupeStore.set(next);
}
export function patchLoupe(p: Partial<LoupeState>) {
  const cur = loupeStore.get();
  if (cur) loupeStore.set({ ...cur, ...p });
}
/** the window size / magnification are remembered between uses */
let loupeMemo = { ...LOUPE_DEFAULT };
export function rememberLoupe(p: Partial<typeof LOUPE_DEFAULT>) {
  loupeMemo = { ...loupeMemo, ...p };
}
export const loupeMemory = () => loupeMemo;

/** Snapshot: rectangle being selected (pt, visual page space). */
export interface SnapSel {
  page: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const snapStore = makeStore<SnapSel | null>(null);
export const useSnapSel = snapStore.use;
export const setSnapSel = snapStore.set;

/** Result of the last snapshot (shown in a small card). */
export interface SnapResult {
  url: string;
  blob: Blob;
  w: number;
  h: number;
  name: string;
  copied: boolean;
}
const snapResult = makeStore<SnapResult | null>(null);
export const useSnapResult = snapResult.use;
export const setSnapResult = snapResult.set;
