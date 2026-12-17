import { useSyncExternalStore } from "react";

/** Which bars of the window are visible + which buttons of the toolbar the user hid (like Adobe "Dostosuj pasek narzędzi"). */
export interface LayoutState {
  menubar: boolean;
  toolstrip: boolean;
  tabbar: boolean;
  sigbar: boolean;
  /** vertical tool bar on the left side of the document (arrow, hand, comments, sign…) */
  lefttool: boolean;
  /** ids of hidden toolbar buttons */
  hidden: string[];
}

export interface ToolbarItem {
  id: string;
  label: string;
  group: "main" | "organize" | "right" | "left";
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
  { id: "split", label: "Dwa pliki obok siebie", group: "right" },
  { id: "thumbs", label: "Rozmiar miniatur", group: "right" },
  { id: "comment", label: "Komentarz", group: "right" },
  { id: "edit", label: "Edytuj PDF", group: "right" },
  { id: "hf", label: "Nagłówek i stopka", group: "right" },
  { id: "print", label: "Drukuj", group: "right" },
  { id: "save", label: "Zapisz", group: "right" },
  { id: "l-select", label: "Strzałka (zaznaczanie)", group: "left" },
  { id: "l-hand", label: "Rączka (przesuwanie strony)", group: "left" },
  { id: "l-zoom", label: "Powiększanie (kliknij, aby przybliżyć)", group: "left" },
  { id: "l-loupe", label: "Lupa (okno z powiększeniem, kółko myszy)", group: "left" },
  { id: "l-snapshot", label: "Zdjęcie (kopiuj obszar jako obraz)", group: "left" },
  { id: "l-comment", label: "Komentarze (notatka, zakreślenie…)", group: "left" },
  { id: "l-draw", label: "Rysuj odręcznie", group: "left" },
  { id: "l-edit", label: "Edytuj PDF (pole tekstowe)", group: "left" },
  { id: "l-sign", label: "Podpis", group: "left" },
  { id: "l-save", label: "Zapisz / Zapisz jako", group: "left" },
  { id: "l-print", label: "Drukuj", group: "left" },
];

export const GROUP_LABEL: Record<ToolbarItem["group"], string> = {
  main: "Główne",
  organize: "Organizowanie stron (widoczne w trybie „Organizuj strony”)",
  right: "Prawa strona paska",
  left: "Lewy pasek narzędzi (przy dokumencie)",
};

const KEY = "pdfcraft.layout.v1";
export const DEFAULT_LAYOUT: LayoutState = { menubar: true, toolstrip: true, tabbar: true, sigbar: true, lefttool: true, hidden: [] };

function load(): LayoutState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      return {
        menubar: raw.menubar !== false,
        toolstrip: raw.toolstrip !== false,
        tabbar: raw.tabbar !== false,
        sigbar: raw.sigbar !== false,
        lefttool: raw.lefttool !== false,
        hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((x: unknown) => typeof x === "string") : [],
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

export function toggleBar(k: "menubar" | "toolstrip" | "tabbar" | "sigbar" | "lefttool") {
  commit({ ...state, [k]: !state[k] });
}

export function toggleToolbarItem(id: string) {
  const hidden = state.hidden.includes(id) ? state.hidden.filter((x) => x !== id) : [...state.hidden, id];
  commit({ ...state, hidden });
}

/** shows all hidden buttons again (the visibility of the bars themselves is not changed) */
export function resetToolbar() {
  commit({ ...state, hidden: [] });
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

export const openCustomizeToolbar = () => window.dispatchEvent(new CustomEvent("pdfcraft:customize-toolbar"));
