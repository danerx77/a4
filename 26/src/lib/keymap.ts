/* Skróty klawiaturowe programu – lista akcji, wartości domyślne i zmiany użytkownika (Preferencje → Skróty klawiaturowe).
 * `App.tsx` zamienia naciśnięcie klawiszy na kombinację (`comboOf`) i szuka akcji (`actionFor`), a następnie ją wykonuje. */
import { getPrefs, setPrefs } from "./prefs";

export interface KeyAction {
  id: string;
  label: string;
  group: string;
  /** domyślna kombinacja, np. "Ctrl+Shift+S" */
  def: string;
  /** działa także w polu tekstowym i przy otwartym oknie (np. paski narzędzi) */
  global?: boolean;
}

export const KEY_ACTIONS: KeyAction[] = [
  { id: "open", label: "Otwórz plik…", group: "Plik", def: "Ctrl+O" },
  { id: "openUrl", label: "Otwórz z adresu URL…", group: "Plik", def: "Ctrl+Shift+O" },
  { id: "new", label: "Utwórz pusty PDF…", group: "Plik", def: "Ctrl+N" },
  { id: "save", label: "Zapisz", group: "Plik", def: "Ctrl+S" },
  { id: "saveAs", label: "Zapisz jako…", group: "Plik", def: "Ctrl+Shift+S" },
  { id: "print", label: "Drukuj…", group: "Plik", def: "Ctrl+P", global: true },
  { id: "props", label: "Właściwości dokumentu…", group: "Plik", def: "Ctrl+D" },
  { id: "close", label: "Zamknij plik", group: "Plik", def: "Ctrl+W" },
  { id: "closeAll", label: "Zamknij wszystkie pliki", group: "Plik", def: "Ctrl+Shift+W" },
  { id: "prefs", label: "Preferencje…", group: "Program", def: "Ctrl+K", global: true },
  { id: "palette", label: "Paleta poleceń", group: "Program", def: "Ctrl+Shift+K", global: true },
  { id: "undo", label: "Cofnij", group: "Edycja", def: "Ctrl+Z" },
  { id: "redo", label: "Ponów", group: "Edycja", def: "Ctrl+Y" },
  { id: "redo2", label: "Ponów (alternatywny skrót)", group: "Edycja", def: "Ctrl+Shift+Z" },
  { id: "advsearch", label: "Wyszukiwanie zaawansowane…", group: "Edycja", def: "Ctrl+Shift+F", global: true },
  { id: "spell", label: "Sprawdzanie pisowni…", group: "Edycja", def: "Shift+F7", global: true },
  { id: "bar-toolstrip", label: "Pokaż / ukryj pasek narzędzi", group: "Widok", def: "F8", global: true },
  { id: "bar-lefttool", label: "Pokaż / ukryj lewy pasek narzędzi", group: "Widok", def: "F7", global: true },
  { id: "bar-menubar", label: "Pokaż / ukryj pasek menu", group: "Widok", def: "F9", global: true },
  { id: "bar-propbar", label: "Pokaż / ukryj pasek właściwości", group: "Widok", def: "Ctrl+E", global: true },
];

/** kombinacja z zdarzenia klawiatury, np. „Ctrl+Shift+S”; null gdy naciśnięto sam modyfikator */
export function comboOf(e: KeyboardEvent): string | null {
  const k = e.key;
  if (k === "Control" || k === "Shift" || k === "Alt" || k === "Meta" || k === "Dead" || k === "Unidentified") return null;
  let key = k.length === 1 ? k.toUpperCase() : k;
  if (key === " ") key = "Space";
  if (key === "Esc") key = "Escape";
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey && !(key.length === 1 && !/[A-Z0-9]/.test(key) && !e.ctrlKey)) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
}

const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();

export function comboFor(id: string): string {
  const user = getPrefs().keymap;
  if (id in user) return user[id];
  return KEY_ACTIONS.find((a) => a.id === id)?.def ?? "";
}

/** akcja przypisana do kombinacji (z uwzględnieniem zmian użytkownika) */
export function actionFor(combo: string): KeyAction | null {
  const n = norm(combo);
  for (const a of KEY_ACTIONS) {
    const c = comboFor(a.id);
    if (c && norm(c) === n) return a;
  }
  return null;
}

/** inna akcja, która już używa tej kombinacji (do ostrzeżenia o konflikcie) */
export function conflictOf(id: string, combo: string): KeyAction | null {
  const n = norm(combo);
  if (!n) return null;
  return KEY_ACTIONS.find((a) => a.id !== id && norm(comboFor(a.id)) === n) ?? null;
}

export function setCombo(id: string, combo: string) {
  const def = KEY_ACTIONS.find((a) => a.id === id)?.def ?? "";
  const km = { ...getPrefs().keymap };
  if (norm(combo) === norm(def)) delete km[id];
  else km[id] = combo;
  setPrefs({ keymap: km });
}

export function resetKeymap() {
  setPrefs({ keymap: {} });
}

/** tekst do podpowiedzi w menu („Ctrl+S”) – zawsze aktualny skrót */
export function hintFor(id: string): string {
  return comboFor(id);
}
