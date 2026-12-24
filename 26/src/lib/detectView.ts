// Stan „Pokaż wykryte obiekty” – kolorowe ramki na stronach wokół adnotacji, pól formularza i elementów wbudowanych w stronę
// (znaki wodne, spłaszczone stemple i tabelki, obrazy-pieczątki, warstwy). Zapamiętywany w localStorage.
import { useSyncExternalStore } from "react";

interface DetectState {
  show: boolean;
  /** klucz obiektu wskazanego w panelu (podświetlany mocniej, nawet gdy ramki są wyłączone) */
  focus: string | null;
}

const KEY = "pdfforge.detect.show";
let state: DetectState = {
  show: (() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  })(),
  focus: null,
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setDetectShow(v: boolean) {
  state = { ...state, show: v };
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
  emit();
}

export function toggleDetectShow() {
  setDetectShow(!state.show);
}

export function focusDetected(key: string | null) {
  state = { ...state, focus: key };
  emit();
}

export function useDetect(): DetectState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}
