/* Preferencje programu (okno „Preferencje…”, Ctrl+K) – jedno miejsce na wszystkie ustawienia użytkownika.
 * Zapis w `localStorage` (klucz `pdfforge.prefs.v1`), odczyt przez `getPrefs()` (poza Reactem) lub `usePrefs()` (w komponentach).
 * Dodając nowe ustawienie: dopisz pole w `Prefs`, wartość domyślną w `DEFAULT_PREFS` i kontrolkę w `PreferencesDialog.tsx`. */
import { useEffect, useState } from "react";

export type ThumbSize = "s" | "m" | "l";
export type PropsMode = "system" | "app" | "ask";
export type PreviewQuality = "fast" | "normal" | "high";
export type ConvMode = "builtin" | "office" | "auto";
export type StartView = "home" | "organize" | "view";

export interface Prefs {
  /* Ogólne */
  startView: StartView;
  confirmClose: boolean;
  recentMax: number;
  /* Konwersja do PDF */
  /** metoda konwersji Word / Excel / PowerPoint → PDF: wbudowany silnik PdfForge, zainstalowany Office / LibreOffice (jak w czytnikach PDF) albo automatycznie */
  convMode: ConvMode;
  /** gdy Office / LibreOffice zawiedzie – użyj silnika wbudowanego */
  convFallback: boolean;
  /* Zapisywanie */
  /** po „Zapisz” pokazuj okno z wynikiem (ścieżka, rozmiar) */
  showSaveDialog: boolean;
  /** pytaj przed nadpisaniem istniejącego pliku przy „Zapisz” */
  confirmOverwrite: boolean;
  /** EXE: przed nadpisaniem zostaw kopię „plik.pdf.bak” */
  makeBackup: boolean;
  /** „Zapisz jako” otwiera okno systemowe w folderze pliku źródłowego */
  saveAsAtOrigin: boolean;
  /* Widok */
  thumbOrganize: number;
  /* Panel boczny */
  sideOpenAtStart: boolean;
  sideThumbSize: ThumbSize;
  sideShowNumbers: boolean;
  sideBookmarksWidth: number;
  sideCommentsWidth: number;
  /* Drukowanie */
  /** co robi przycisk „Właściwości” w oknie Drukuj: okno systemowe sterownika / okno PdfForge / pytanie */
  propsMode: PropsMode;
  /** „Zaawansowane” otwiera okno systemowe (Właściwości drukarki) zamiast okna PdfForge */
  advancedSystem: boolean;
  /** zapamiętuj ustawienia „strona po stronie” dla dokumentu (też po zmianach w Organizuj strony) */
  rememberPageRules: boolean;
  previewQuality: PreviewQuality;
  /** okno Drukuj: niebieska informacja „Część stron jest zmniejszana…” pod podglądem (domyślnie wyłączona) */
  printNoteScale: boolean;
  /** okno Drukuj: zielona informacja o stemplach podpisów cyfrowych pod podglądem (domyślnie wyłączona) */
  printNoteSign: boolean;
  /* Wydajność */
  maxConcurrentThumbs: number;
  /** pliki z dużymi stronami (A3 i większe): szybszy podgląd wydruku */
  fastLargePages: boolean;
  /* Skróty klawiaturowe – zmienione względem domyślnych (id akcji → kombinacja, "" = wyłączony) */
  keymap: Record<string, string>;
}

export const DEFAULT_PREFS: Prefs = {
  startView: "home",
  confirmClose: true,
  recentMax: 10,
  convMode: "builtin",
  convFallback: true,
  showSaveDialog: true,
  confirmOverwrite: false,
  makeBackup: false,
  saveAsAtOrigin: true,
  thumbOrganize: 170,
  sideOpenAtStart: true,
  sideThumbSize: "m",
  sideShowNumbers: true,
  sideBookmarksWidth: 300,
  sideCommentsWidth: 340,
  propsMode: "system",
  advancedSystem: false,
  rememberPageRules: true,
  previewQuality: "normal",
  printNoteScale: false,
  printNoteSign: false,
  maxConcurrentThumbs: 3,
  fastLargePages: true,
  keymap: {},
};

const KEY = "pdfforge.prefs.v1";
const EVT = "pdfforge:prefs";
let cache: Prefs | null = null;

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw) as Partial<Prefs>;
      return { ...DEFAULT_PREFS, ...j, keymap: { ...(j.keymap ?? {}) } };
    }
  } catch {
    /* uszkodzony zapis – wracają domyślne */
  }
  return { ...DEFAULT_PREFS };
}

export function getPrefs(): Prefs {
  if (!cache) cache = read();
  return cache;
}

export function setPrefs(patch: Partial<Prefs>) {
  cache = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* brak miejsca / tryb prywatny */
  }
  window.dispatchEvent(new CustomEvent(EVT));
}

/** przywraca wartości domyślne (wszystkie albo wskazane pola) */
export function resetPrefs(keys?: (keyof Prefs)[]) {
  if (!keys) {
    cache = { ...DEFAULT_PREFS, keymap: {} };
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(EVT));
    return;
  }
  const patch: Record<string, unknown> = {};
  for (const k of keys) patch[k] = DEFAULT_PREFS[k];
  setPrefs(patch as Partial<Prefs>);
}

export function usePrefs(): Prefs {
  const [p, setP] = useState<Prefs>(getPrefs);
  useEffect(() => {
    const on = () => setP(getPrefs());
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return p;
}

/** otwiera okno Preferencje (opcjonalnie na wskazanej kategorii) */
export const openPreferences = (page?: string) => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: page ? `prefs:${page}` : "prefs" }));
