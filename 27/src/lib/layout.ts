import { useSyncExternalStore } from "react";

/** Which bars of the window are visible + which buttons of the toolbar the user hid ("Dostosuj pasek narzędzi"). */
export interface LayoutState {
  menubar: boolean;
  toolstrip: boolean;
  tabbar: boolean;
  sigbar: boolean;
  /** pasek właściwości zaznaczonego komentarza / bieżącego narzędzia (Ctrl+E) */
  propbar: boolean;
  /** vertical tool bar on the left side of the document (arrow, hand, comments, sign…) */
  lefttool: boolean;
  /** ids of hidden toolbar buttons (fixed buttons of the top bar: mode switch, open, undo, page tools…) */
  hidden: string[];
  /** commands shown on the right side of the top bar (ids from lib/commands.tsx, "|" = separator) – user editable */
  topbar: string[];
  /** commands of the left tool bar next to the document (ids from lib/commands.tsx, "|" = separator) – user editable */
  leftbar: string[];
  /** ids of top bar commands whose text label is switched off (icon only), e.g. "dynzoom" */
  nolabel: string[];
  /** text labels on the top bar: auto = depend on the window width, always, never (icons only) */
  labelMode: "auto" | "always" | "never";
  /** size of the icons on the top bar (px) */
  iconSize: number;
  /** size of the buttons on the left bar (px) */
  leftSize: number;
}

export const DEFAULT_TOPBAR = ["comment", "edit", "hf", "print", "save"];
export const DEFAULT_LEFTBAR = ["select", "hand", "zoomtool", "dynzoom", "loupe", "snapshot", "|", "comment-tools", "draw", "edit", "sign", "|", "save-tool", "print"];

export interface ToolbarItem {
  id: string;
  label: string;
  group: "main" | "organize";
}

export const TOOLBAR_ITEMS: ToolbarItem[] = [
  { id: "mode", label: "Przełącznik Wyświetl / Organizuj strony", group: "main" },
  { id: "open", label: "Otwórz", group: "main" },
  { id: "undo", label: "Cofnij", group: "main" },
  { id: "redo", label: "Ponów", group: "main" },
  { id: "selectAll", label: "Zaznacz wszystkie strony", group: "organize" },
  { id: "rotL", label: "Obróć w lewo", group: "organize" },
  { id: "rotR", label: "Obróć w prawo", group: "organize" },
  { id: "delete", label: "Usuń strony", group: "organize" },
  { id: "duplicate", label: "Duplikuj", group: "organize" },
  { id: "blank", label: "Wstaw pustą stronę", group: "organize" },
  { id: "fromFile", label: "Wstaw strony z pliku", group: "organize" },
  { id: "extract", label: "Wyodrębnij", group: "organize" },
  { id: "copyTo", label: "Kopiuj do…", group: "organize" },
  { id: "split", label: "Dwa pliki obok siebie", group: "organize" },
  { id: "thumbs", label: "Rozmiar miniatur", group: "organize" },
];

export const GROUP_LABEL: Record<ToolbarItem["group"], string> = {
  main: "Główne",
  organize: "Organizowanie stron (widoczne w trybie „Organizuj strony”)",
};

const KEY = "pdfforge.layout.v2";
export const DEFAULT_LAYOUT: LayoutState = { menubar: true, toolstrip: true, tabbar: true, sigbar: true, propbar: false, lefttool: true, hidden: [], topbar: DEFAULT_TOPBAR, leftbar: DEFAULT_LEFTBAR, nolabel: [], labelMode: "auto", iconSize: 16, leftSize: 36 };

function strs(v: unknown, fallback: string[]): string[] {
  return Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === "string") : [...fallback];
}

function clampNum(v: unknown, lo: number, hi: number, def: number): number {
  return typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def;
}

function load(): LayoutState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      return {
        menubar: raw.menubar !== false,
        toolstrip: raw.toolstrip !== false,
        tabbar: raw.tabbar !== false,
        sigbar: raw.sigbar !== false,
        propbar: raw.propbar === true,
        lefttool: raw.lefttool !== false,
        hidden: strs(raw.hidden, []),
        topbar: strs(raw.topbar, DEFAULT_TOPBAR),
        leftbar: strs(raw.leftbar, DEFAULT_LEFTBAR),
        nolabel: strs(raw.nolabel, []),
        labelMode: raw.labelMode === "always" || raw.labelMode === "never" ? raw.labelMode : "auto",
        iconSize: clampNum(raw.iconSize, 12, 26, 16),
        leftSize: clampNum(raw.leftSize, 28, 52, 36),
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_LAYOUT };
}

let state: LayoutState = load();
const listeners = new Set<() => void>();

function commit(next: LayoutState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

export function setLayout(patch: Partial<LayoutState>) {
  commit({ ...state, ...patch });
}

export function toggleBar(k: "menubar" | "toolstrip" | "tabbar" | "sigbar" | "lefttool" | "propbar") {
  commit({ ...state, [k]: !state[k] });
}

export function toggleToolbarItem(id: string) {
  const hidden = state.hidden.includes(id) ? state.hidden.filter((x) => x !== id) : [...state.hidden, id];
  commit({ ...state, hidden });
}

/** shows all hidden buttons again (the visibility of the bars themselves is not changed) */
export function resetToolbar() {
  commit({ ...state, hidden: [], topbar: [...DEFAULT_TOPBAR], leftbar: [...DEFAULT_LEFTBAR], nolabel: [], labelMode: "auto", iconSize: 16, leftSize: 36 });
}

export type BarId = "top" | "left";

export function setBar(which: BarId, ids: string[]) {
  commit({ ...state, ...(which === "top" ? { topbar: ids } : { leftbar: ids }) });
}

export function resetBar(which: BarId) {
  setBar(which, which === "top" ? [...DEFAULT_TOPBAR] : [...DEFAULT_LEFTBAR]);
}

/** adds the command to the bar, or removes it when it is already there (a tick in the "Pokaż narzędzia …" menus) */
export function toggleBarCommand(which: BarId, id: string) {
  const cur = which === "top" ? state.topbar : state.leftbar;
  setBar(which, cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
}

export function resetLayout() {
  commit({ ...DEFAULT_LAYOUT });
}

export function useLayout(): LayoutState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export const openCustomizeToolbar = (which: BarId = "top") => window.dispatchEvent(new CustomEvent("pdfforge:customize-toolbar", { detail: which }));
