import { getPrefs } from "./prefs";
/* „Ostatnio otwierane”: trwała lista plików (localStorage) z miniaturą pierwszej strony, liczbą stron i datą.
 * Ponowne otwarcie: plik z tej sesji – z pamięci; wersja EXE – z dysku po ścieżce (IPC `readFile`);
 * przeglądarka nie zachowuje dostępu do pliku między sesjami, więc pokazuje okno wyboru pliku. */
import { useSyncExternalStore } from "react";
import { getThumb } from "./pdf";

export interface RecentEntry {
  id: string;
  name: string;
  /** pełna ścieżka na dysku (tylko wersja EXE) */
  path?: string;
  size: number;
  pages: number;
  openedAt: number;
  /** miniatura pierwszej strony (data URL, ~120 px) */
  thumb?: string;
  pinned?: boolean;
}

const KEY = "pdfforge.recent.v1";
const MAX = 30;
/** ile pozycji pokazują menu i ekran główny (Preferencje → Ogólne) */
export const recentLimit = () => Math.min(MAX, Math.max(1, getPrefs().recentMax || 10));

const sessionFiles = new Map<string, File>();
const filePaths = new WeakMap<File, string>();
const listeners = new Set<() => void>();
let cache: RecentEntry[] | null = null;

/** wersja EXE: zapamiętuje ścieżkę pliku, żeby można go było otworzyć po ponownym uruchomieniu */
export function setFilePath(file: File, path: string | undefined) {
  if (path) filePaths.set(file, path);
}

function read(): RecentEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? (raw as RecentEntry[]) : [];
  } catch {
    return [];
  }
}

function write(list: RecentEntry[]) {
  const sorted = sortRecent(list).slice(0, MAX);
  cache = sorted;
  try {
    localStorage.setItem(KEY, JSON.stringify(sorted));
  } catch {
    // brak miejsca (miniatury) – zapisujemy bez miniatur
    try {
      localStorage.setItem(KEY, JSON.stringify(sorted.map((e) => ({ ...e, thumb: undefined }))));
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l());
}

export const sortRecent = (list: RecentEntry[]) => list.slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.openedAt - a.openedAt);

export function getRecent(): RecentEntry[] {
  if (!cache) cache = sortRecent(read());
  return cache;
}

export function useRecent(): RecentEntry[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getRecent,
    getRecent,
  );
}

async function makeThumb(srcId: string): Promise<string | undefined> {
  try {
    const url = await getThumb(srcId, 0);
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = 128 / Math.max(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * Math.min(1, k)));
    c.height = Math.max(1, Math.round(img.naturalHeight * Math.min(1, k)));
    const ctx = c.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  } catch {
    return undefined;
  }
}

/** Dopisuje plik do listy (na początek). Miniatura dochodzi chwilę później. */
export function rememberRecent(file: File, name: string, pages: number, srcId: string) {
  let path = filePaths.get(file);
  if (!path) {
    try {
      path = window.pdfforge?.getPathForFile?.(file) || undefined;
    } catch {
      path = undefined;
    }
  }
  const id = path ?? `${name}:${file.size}`;
  sessionFiles.set(id, file);
  const prev = read().find((e) => e.id === id);
  const entry: RecentEntry = { id, name, path, size: file.size, pages, openedAt: Date.now(), thumb: prev?.thumb, pinned: prev?.pinned };
  write([entry, ...getRecent().filter((e) => e.id !== id)]);
  void makeThumb(srcId).then((thumb) => {
    if (!thumb) return;
    write(getRecent().map((e) => (e.id === id ? { ...e, thumb } : e)));
  });
}

export function removeRecent(id: string) {
  sessionFiles.delete(id);
  write(getRecent().filter((e) => e.id !== id));
}

export function clearRecent(keepPinned = true) {
  write(keepPinned ? getRecent().filter((e) => e.pinned) : []);
}

export function togglePinRecent(id: string) {
  write(getRecent().map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e)));
}

/** Zwraca plik gotowy do otwarcia albo null (wtedy trzeba pokazać okno wyboru pliku). */
export async function resolveRecent(e: RecentEntry): Promise<File | null> {
  const mem = sessionFiles.get(e.id);
  if (mem) return mem;
  const bridge = window.pdfforge;
  if (e.path && bridge?.readFile) {
    const r = await bridge.readFile(e.path);
    if (r.ok && r.data) {
      const f = new File([r.data as BlobPart], e.name, { type: "application/pdf" });
      setFilePath(f, e.path);
      return f;
    }
    return null;
  }
  return null;
}

export const formatSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function formatWhen(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const hm = d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `Dziś, ${hm}`;
  if (diff === 1) return `Wczoraj, ${hm}`;
  return d.toLocaleDateString("pl-PL", { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
