/* Własne skróty użytkownika (panel boczny „Skróty” + Preferencje → Skróty klawiaturowe).
 * Skrót = nazwa + akcja + (opcjonalna) kombinacja klawiszy + (opcjonalne) przypięcie do prawego paska bocznego.
 * Akcją może być DOWOLNE polecenie z katalogu (`lib/commands.tsx`: każde narzędzie, okno, tryb), otwarcie PDF z adresu URL albo link w przeglądarce.
 * Zapis: `localStorage` (`pdfforge.shortcuts.v1`); eksport / import jako plik JSON (`*.shortcuts.json`).
 * Wykonywanie kombinacji: `App.tsx` (`runShortcut`). Wbudowane skróty programu (Ctrl+S…) zmienia się w Preferencje → Skróty klawiaturowe (`lib/keymap.ts`). */
import { useSyncExternalStore } from "react";
import { cmdDisabled, getCmd, type Ctx } from "./commands";
import { KEY_ACTIONS, comboFor } from "./keymap";

export type ShortcutKind = "command" | "pdfurl" | "link";

export interface UserShortcut {
  id: string;
  label: string;
  kind: ShortcutKind;
  /** id polecenia z katalogu albo adres URL */
  target: string;
  /** np. „Ctrl+Shift+1”, „F6”; pusty = bez skrótu klawiszowego */
  combo: string;
  /** przycisk na prawym pasku bocznym */
  pinned: boolean;
  color: string;
}

export const SHORTCUT_COLORS = ["#1473e6", "#2b579a", "#217346", "#d24726", "#d7373f", "#8a3ffc", "#e6a000", "#1b8a8f", "#c2185b", "#555555"];

const KEY = "pdfforge.shortcuts.v1";
const uid = () => `sc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const DEFAULT_SHORTCUTS: UserShortcut[] = [
  { id: "sc-word", label: "PDF → Word / Excel…", kind: "command", target: "tool-convert", combo: "", pinned: true, color: "#2b579a" },
  { id: "sc-topdf", label: "Word / Excel → PDF…", kind: "command", target: "tool-toPdf", combo: "", pinned: true, color: "#217346" },
  { id: "sc-split", label: "Podziel dokument…", kind: "command", target: "tool-split", combo: "", pinned: false, color: "#d7373f" },
];

const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();

function sanitize(raw: unknown): UserShortcut[] | null {
  if (!Array.isArray(raw)) return null;
  const out: UserShortcut[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind: ShortcutKind = o.kind === "pdfurl" || o.kind === "link" ? o.kind : "command";
    if (typeof o.label !== "string" || typeof o.target !== "string") continue;
    out.push({
      id: typeof o.id === "string" && o.id ? o.id : uid(),
      label: o.label.slice(0, 80),
      kind,
      target: o.target.slice(0, 600),
      combo: typeof o.combo === "string" ? o.combo : "",
      pinned: o.pinned === true,
      color: typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : SHORTCUT_COLORS[0],
    });
  }
  return out;
}

function load(): UserShortcut[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
    return sanitize(JSON.parse(raw)) ?? DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  } catch {
    return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  }
}

let state: UserShortcut[] = load();
const listeners = new Set<() => void>();

function commit(next: UserShortcut[]) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* brak dostępu do pamięci */
  }
  listeners.forEach((l) => l());
}

export const getShortcuts = () => state;

export function useShortcuts(): UserShortcut[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export function addShortcut(s: Omit<UserShortcut, "id">): UserShortcut {
  const item = { ...s, id: uid() };
  commit([...state, item]);
  return item;
}

export function updateShortcut(id: string, patch: Partial<Omit<UserShortcut, "id">>) {
  commit(state.map((s) => (s.id === id ? { ...s, ...patch } : s)));
}

export function removeShortcut(id: string) {
  commit(state.filter((s) => s.id !== id));
}

export function moveShortcut(id: string, dir: -1 | 1) {
  const i = state.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.length) return;
  const next = state.slice();
  [next[i], next[j]] = [next[j], next[i]];
  commit(next);
}

export function resetShortcuts() {
  commit(DEFAULT_SHORTCUTS.map((s) => ({ ...s })));
}

export function exportShortcutsJson(): string {
  return JSON.stringify({ app: "PdfForge", kind: "shortcuts", version: 1, shortcuts: state }, null, 2);
}

/** import z pliku JSON; `merge` = dopisz do istniejących (bez duplikatów kombinacji), inaczej zastąp */
export function importShortcutsJson(text: string, merge: boolean): number {
  const raw = JSON.parse(text) as unknown;
  const list = sanitize(Array.isArray(raw) ? raw : (raw as { shortcuts?: unknown })?.shortcuts);
  if (!list) throw new Error("To nie jest plik skrótów PdfForge.");
  if (!merge) {
    commit(list);
    return list.length;
  }
  const used = new Set(state.map((s) => norm(s.combo)).filter(Boolean));
  const add = list.map((s) => ({ ...s, id: uid(), combo: s.combo && used.has(norm(s.combo)) ? "" : s.combo }));
  commit([...state, ...add]);
  return add.length;
}

/** skrót użytkownika przypisany do kombinacji */
export function shortcutForCombo(combo: string): UserShortcut | null {
  const n = norm(combo);
  if (!n) return null;
  return state.find((s) => s.combo && norm(s.combo) === n) ?? null;
}

/** kto już używa tej kombinacji (wbudowany skrót programu albo inny skrót użytkownika) – do ostrzeżenia o konflikcie */
export function comboConflict(combo: string, ignoreId?: string): string | null {
  const n = norm(combo);
  if (!n) return null;
  const builtin = KEY_ACTIONS.find((a) => norm(comboFor(a.id)) === n);
  if (builtin) return `wbudowany skrót programu „${builtin.label}”`;
  const user = state.find((s) => s.id !== ignoreId && s.combo && norm(s.combo) === n);
  if (user) return `własny skrót „${user.label}”`;
  return null;
}

/** czy kombinacja nadaje się na skrót globalny (modyfikator albo klawisz funkcyjny) – bez tego pisanie tekstu uruchamiałoby polecenia */
export function comboAllowed(combo: string): string | null {
  const parts = combo.split("+");
  const key = parts[parts.length - 1];
  const hasMod = parts.includes("Ctrl") || parts.includes("Alt");
  if (!hasMod && !/^F([1-9]|1[0-2])$/.test(key)) return "Skrót musi zawierać Ctrl lub Alt albo być klawiszem F1–F12.";
  return null;
}

/** ostrzeżenie (nie błąd): Ctrl+Alt+litera to AltGr – w polskim układzie wpisuje znaki ąćęłńóśźż */
export function comboWarning(combo: string): string | null {
  const parts = combo.split("+");
  if (parts.includes("Ctrl") && parts.includes("Alt") && /^[A-Z]$/.test(parts[parts.length - 1])) return "Ctrl+Alt+litera to AltGr – w polskim układzie klawiatury może wpisywać polskie znaki.";
  return null;
}

export function describeTarget(s: Pick<UserShortcut, "kind" | "target">): string {
  if (s.kind === "command") return getCmd(s.target)?.label ?? `Nieznane polecenie (${s.target})`;
  return s.target;
}

/** wykonuje skrót; zwraca komunikat błędu albo null */
export function runShortcut(s: UserShortcut, ctx: Ctx): string | null {
  if (s.kind === "command") {
    const cmd = getCmd(s.target);
    if (!cmd) return `Polecenie „${s.target}” nie istnieje.`;
    if (cmdDisabled(cmd, ctx)) return `„${cmd.label}” wymaga otwartego dokumentu.`;
    cmd.run(ctx);
    return null;
  }
  if (!/^https?:\/\//i.test(s.target)) return "Adres musi zaczynać się od http:// lub https://.";
  if (s.kind === "pdfurl") {
    void ctx.store.openFromUrl(s.target);
    return null;
  }
  window.open(s.target, "_blank", "noopener,noreferrer");
  return null;
}
