/* Układ okna Drukuj: gotowe układy (obecny, klasyczny, minimalistyczny, kompaktowy, podgląd po lewej / na dole) i układ własny
 * (położenie i rozmiar podglądu, skala interfejsu, tło podglądu) oraz SEKCJE okna: kolejność, ukrywanie i zwijanie
 * (jak „Rozmiar i obsługa stron” w czytnikach PDF). Zapamiętywane w localStorage. */

export type LayoutPreset = "current" | "classic" | "minimal" | "minimalBottom" | "compact" | "left" | "stack" | "custom";
export type PreviewSide = "right" | "left" | "bottom" | "top";
export type PreviewBg = "gray" | "white" | "dark";

/** Sekcje panelu ustawień okna Drukuj (każdą można przesunąć, ukryć albo zwinąć do jednego wiersza). */
export type SectionId = "profile" | "printer" | "copies" | "color" | "sides" | "paper" | "pages" | "perpage" | "size" | "orient" | "advanced" | "after";

export const SECTION_IDS: SectionId[] = ["profile", "printer", "copies", "color", "sides", "paper", "pages", "perpage", "size", "orient", "advanced", "after"];

export const SECTION_TITLE: Record<SectionId, string> = {
  profile: "Zapisane ustawienia (profile)",
  printer: "Drukarka",
  copies: "Kopie",
  color: "Kolor",
  sides: "Strony arkusza (dupleks)",
  paper: "Papier",
  pages: "Strony do wydruku",
  perpage: "Wydruk strona po stronie",
  size: "Rozmiar i obsługa stron (Dopasuj / Wiele)",
  orient: "Orientacja papieru i marginesy",
  advanced: "Zaawansowane (drukuj jako obraz)",
  after: "Po wydrukowaniu / zapisie PDF",
};

/** Przybliżona wysokość sekcji (jednostki względne) – służy do podziału sekcji na dwie kolumny w układzie minimalistycznym. */
export const SECTION_WEIGHT: Record<SectionId, number> = {
  profile: 2,
  printer: 5.5,
  copies: 1.2,
  color: 1.4,
  sides: 1.4,
  paper: 4,
  pages: 4,
  perpage: 2.5,
  size: 3.5,
  orient: 4.5,
  advanced: 4,
  after: 2,
};

export interface SectionPrefs {
  /** kolejność sekcji od góry */
  order: SectionId[];
  /** sekcje całkowicie ukryte (wracają z menu „Układ → Sekcje” albo z paska na dole ustawień) */
  hidden: SectionId[];
  /** sekcje zwinięte do jednego wiersza z podsumowaniem */
  collapsed: SectionId[];
}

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
  /** gęsty wygląd sekcji (minimalistyczny) */
  dense: boolean;
  /** stała szerokość podglądu (px) przy podglądzie obok; 0 = podgląd zajmuje resztę miejsca, a szerokość ustawień wyznacza panelW */
  previewW: number;
  /** liczba kolumn sekcji w panelu ustawień (2 = wszystko widać od razu, jak w klasycznym oknie drukowania) */
  cols: 1 | 2;
  /** płaski, zwarty wygląd sekcji (cienka ramka, mały nagłówek) */
  flat: boolean;
  /** automatycznie zmniejsza skalę panelu ustawień tak, żeby wszystko mieściło się w oknie bez przewijania (min. 70 %) */
  autoFit: boolean;
  sections: SectionPrefs;
}

type Def = Omit<PrintLayout, "preset">;

export const defaultSections = (): SectionPrefs => ({ order: SECTION_IDS.slice(), hidden: [], collapsed: [] });

/** Układ minimalistyczny: tylko to, co jest potrzebne do szybkiego wydruku (drukarka, kopie, kolor, strony, rozmiar, orientacja). */
const minimalSections = (): SectionPrefs => ({
  order: ["printer", "copies", "color", "pages", "size", "orient", "after", "sides", "paper", "perpage", "advanced", "profile"],
  hidden: ["profile", "perpage", "advanced", "sides", "paper"],
  collapsed: ["after"],
});
const base = { previewW: 0, cols: 1 as const, flat: false, autoFit: false };

export const PRESET_DEFS: Record<Exclude<LayoutPreset, "custom">, () => Def> = {
  current: () => ({ ...base, side: "right", panelW: 560, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true, dense: false, sections: defaultSections() }),
  classic: () => ({ ...base, side: "right", panelW: 480, previewH: 320, zoom: 0.92, previewBg: "white", showPreview: true, dense: false, sections: defaultSections() }),
  // minimalistyczny (jak klasyczne okno „Drukuj” czytnika PDF): sekcje w 2 kolumnach, wąski podgląd o stałej szerokości – wszystko widać od razu
  minimal: () => ({ side: "right", panelW: 640, previewH: 300, zoom: 0.9, previewBg: "white", showPreview: true, dense: true, previewW: 300, cols: 2, flat: true, autoFit: true, sections: minimalSections() }),
  minimalBottom: () => ({ side: "bottom", panelW: 640, previewH: 230, zoom: 0.9, previewBg: "white", showPreview: true, dense: true, previewW: 0, cols: 2, flat: true, autoFit: true, sections: minimalSections() }),
  compact: () => ({ ...base, side: "right", panelW: 420, previewH: 280, zoom: 0.85, previewBg: "gray", showPreview: true, dense: true, sections: defaultSections() }),
  left: () => ({ ...base, side: "left", panelW: 540, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true, dense: false, sections: defaultSections() }),
  stack: () => ({ ...base, side: "bottom", panelW: 560, previewH: 320, zoom: 1, previewBg: "gray", showPreview: true, dense: false, sections: defaultSections() }),
};

export const PRESET_LABEL: Record<LayoutPreset, string> = {
  current: "Obecny",
  classic: "Klasyczny (jak w czytnikach PDF)",
  minimal: "Minimalistyczny (wszystko widać, wąski podgląd)",
  minimalBottom: "Minimalistyczny – podgląd na dole",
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

export const defaultLayout: PrintLayout = { preset: "current", ...PRESET_DEFS.current() };

/** Poprawia zapisane sekcje: usuwa nieznane, dopisuje brakujące (np. po aktualizacji programu). */
export function normalizeSections(p: Partial<SectionPrefs> | undefined): SectionPrefs {
  const known = new Set<string>(SECTION_IDS);
  const order = (p?.order ?? []).filter((id, i, a) => known.has(id) && a.indexOf(id) === i);
  for (const id of SECTION_IDS) if (!order.includes(id)) order.push(id);
  return {
    order,
    hidden: (p?.hidden ?? []).filter((id) => known.has(id)),
    collapsed: (p?.collapsed ?? []).filter((id) => known.has(id)),
  };
}

export function loadLayout(): PrintLayout {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object") {
      const l = { ...defaultLayout, ...raw } as PrintLayout;
      l.sections = normalizeSections(raw.sections);
      if (l.preset === "minimal" && !raw.sections) l.sections = minimalSections();
      // zapis ze starszej wersji (przed wprowadzeniem kolumn) – układy minimalistyczne ładujemy na nowo
      if ((l.preset === "minimal" || l.preset === "minimalBottom") && raw.cols === undefined) return layoutFromPreset(l.preset);
      // zapis z wersji bez „autoFit” – układy minimalistyczne dostają automatyczne dopasowanie skali
      if (raw.autoFit === undefined) l.autoFit = l.preset === "minimal" || l.preset === "minimalBottom";
      return l;
    }
  } catch {
    /* ignore */
  }
  return { ...defaultLayout, sections: defaultSections() };
}

export function storeLayout(l: PrintLayout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* ignore */
  }
}

export function layoutFromPreset(p: Exclude<LayoutPreset, "custom">): PrintLayout {
  return { preset: p, ...PRESET_DEFS[p]() };
}
