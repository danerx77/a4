import { useSyncExternalStore } from "react";
import type { TextEdit } from "./types";

/** Link between the text editor on the page and the "Edytuj PDF" side panel. */
export interface ActiveEditor {
  draft: TextEdit;
  patch: (p: Partial<TextEdit>) => void;
  remove: () => void;
  done: () => void;
}

/** format fields that are remembered for the next new text box */
export const FORMAT_KEYS = ["font", "size", "bold", "italic", "underline", "color", "align", "script", "lineH", "tracking", "hscale"] as const;
export type FormatPatch = Partial<Pick<TextEdit, (typeof FORMAT_KEYS)[number]>>;

interface Snapshot {
  active: ActiveEditor | null;
  defaults: FormatPatch;
}

let snap: Snapshot = { active: null, defaults: {} };
const subs = new Set<() => void>();

function emit(next: Snapshot) {
  snap = next;
  subs.forEach((f) => f());
}

export function setActiveEditor(a: ActiveEditor | null) {
  if (a === snap.active) return;
  emit({ ...snap, active: a });
}

/** clears the active editor, but only when it is still the one with the given text id */
export function clearActiveEditor(textId: string) {
  if (snap.active && snap.active.draft.id === textId) emit({ ...snap, active: null });
}

export function setTextDefaults(p: FormatPatch) {
  emit({ ...snap, defaults: { ...snap.defaults, ...p } });
}

export function getTextDefaults(): FormatPatch {
  return snap.defaults;
}

export function useTextBridge(): Snapshot {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => snap,
  );
}

export function pickFormat(t: Partial<TextEdit>): FormatPatch {
  const out: Record<string, unknown> = {};
  for (const k of FORMAT_KEYS) if (k in t && t[k] !== undefined) out[k] = t[k];
  return out as FormatPatch;
}
