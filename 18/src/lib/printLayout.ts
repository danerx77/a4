/* Układ okna Drukuj: gotowe układy (obecny, klasyczny, kompaktowy, podgląd po lewej / na dole) i układ własny
 * (położenie i rozmiar podglądu, skala interfejsu, tło podglądu). Zapamiętywany w localStorage. */

export type LayoutPreset = "current" | "classic" | "compact" | "left" | "stack" | "custom";
export type PreviewSide = "right" | "left" | "bottom" | "top";
export type PreviewBg = "gray" | "white" | "dark";

export interface PrintLayout {
  preset: LayoutPreset;
  side: PreviewSide;
  /** szerokość panelu ustawień (px) przy podglądzie obok */
  panelW: number;
  /** wysokość podglądu (px) przy podglądzie nad / pod ustawieniami */
  previewH: number;
  /** skala interfejsu panelu ustawień (0,8 – 1,3) */
  zoom: number;
  previewBg: PreviewBg;
  showPreview: boolean;
}

type Def = Omit<PrintLayout, "preset">;

export const PRESET_DEFS: Record<Exclude<LayoutPreset, "custom">, Def> = {
  current: { side: "right", panelW: 560, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true },
  classic: { side: "right", panelW: 480, previewH: 320, zoom: 0.92, previewBg: "white", showPreview: true },
  compact: { side: "right", panelW: 420, previewH: 280, zoom: 0.85, previewBg: "gray", showPreview: true },
  left: { side: "left", panelW: 540, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true },
  stack: { side: "bottom", panelW: 560, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true },
};

export const PRESET_LABEL: Record<LayoutPreset, string> = {
  current: "Obecny",
  classic: "Klasyczny (jak w czytnikach PDF)",
  compact: "Kompaktowy",
  left: "Podgląd po lewej",
  stack: "Podgląd na dole",
  custom: "Własny",
};

export const PREVIEW_BG_CLASS: Record<PreviewBg, string> = {
  gray: "bg-[#dcdcdc]",
  white: "bg-white",
  dark: "bg-[#3a3d42]",
};

const KEY = "pdfforge.printLayout.v1";

export const defaultLayout: PrintLayout = { preset: "current", ...PRESET_DEFS.current };

export function loadLayout(): PrintLayout {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") return { ...defaultLayout, ...raw };
  } catch {
    /* ignore */
  }
  return { ...defaultLayout };
}

export function storeLayout(l: PrintLayout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* ignore */
  }
}

export function layoutFromPreset(p: Exclude<LayoutPreset, "custom">): PrintLayout {
  return { preset: p, ...PRESET_DEFS[p] };
}
