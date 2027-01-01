/* Zapis i otwieranie plików z zapamiętaniem miejsca na dysku.
 *
 *  • EXE (Electron): ścieżka pliku (webUtils / IPC) → zapis „Zapisz” nadpisuje ten sam plik (przez IPC `writeFile`),
 *    „Zapisz jako” otwiera okno systemowe w folderze pliku źródłowego (`saveFileAs`).
 *  • Przeglądarka z File System Access API (Chrome / Edge): uchwyt pliku (`FileSystemFileHandle`) → „Zapisz” nadpisuje plik,
 *    „Zapisz jako” otwiera okno systemowe w tym samym folderze (`startIn`).
 *  • Inne przeglądarki: pobranie pliku (folder Pobrane) – program uczciwie o tym informuje.
 * Błędy (plik otwarty w innym programie, tylko do odczytu, brak uprawnień, brak miejsca…) są tłumaczone na polskie komunikaty. */
import { getPrefs } from "./prefs";

export interface Origin {
  path?: string;
  handle?: FileSystemFileHandle;
}

const origins = new Map<string, Origin>();
const fileHandles = new WeakMap<File, FileSystemFileHandle>();
const filePathsLocal = new WeakMap<File, string>();

export function rememberFileHandle(file: File, handle: FileSystemFileHandle | undefined | null) {
  if (handle) fileHandles.set(file, handle);
}
export function rememberFilePath(file: File, path: string | undefined) {
  if (path) filePathsLocal.set(file, path);
}

/** przypisuje dokumentowi miejsce, z którego został otwarty (do „Zapisz” / „Zapisz jako”) */
export function registerOrigin(docId: string, file: File) {
  const o: Origin = {};
  const h = fileHandles.get(file);
  if (h) o.handle = h;
  let p = filePathsLocal.get(file);
  if (!p) {
    try {
      p = window.pdfforge?.getPathForFile?.(file) || undefined;
    } catch {
      p = undefined;
    }
  }
  if (p) o.path = p;
  if (o.path || o.handle) origins.set(docId, o);
}
export const getOrigin = (docId: string): Origin | undefined => origins.get(docId);
export const setOrigin = (docId: string, o: Origin) => origins.set(docId, o);
export const forgetOrigin = (docId: string) => origins.delete(docId);

export const hasFsAccess = () => typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function";

/** wynik zapisu – do okna „Zapisano / Nie udało się zapisać” */
export type SaveOutcome =
  | { ok: true; how: "path" | "handle" | "download"; name: string; path?: string; folder?: string; bytes: number; at: number; backup?: boolean }
  | { ok: false; canceled?: boolean; code: string; title: string; message: string; hint?: string; name: string };

const fail = (name: string, code: string, title: string, message: string, hint?: string): SaveOutcome => ({ ok: false, code, title, message, hint, name });

/** tłumaczy błąd systemu / przeglądarki na zrozumiały komunikat */
export function explainSaveError(name: string, code: string | undefined, raw: string | undefined): SaveOutcome {
  const c = (code || "").toUpperCase();
  const r = (raw || "").toLowerCase();
  if (c === "ABORTERROR" || c === "CANCELED") return { ok: false, canceled: true, code: "CANCELED", title: "Anulowano", message: "Zapis został anulowany.", name };
  if (c === "EBUSY" || c === "ETXTBSY" || c === "EMFILE" || r.includes("being used by another process") || r.includes("resource busy") || c === "NOMODIFICATIONALLOWEDERROR" || c === "NOTREADABLEERROR" || c === "INVALIDSTATEERROR")
    return fail(
      name,
      "BUSY",
      "Nie można nadpisać pliku – jest otwarty w innym programie",
      `Plik „${name}” jest w tej chwili używany (otwarty w innym czytniku PDF, w przeglądarce, w programie pocztowym albo synchronizowany przez chmurę).`,
      "Zamknij plik w tamtym programie i kliknij „Spróbuj ponownie”, albo zapisz dokument pod inną nazwą („Zapisz jako…”).",
    );
  if (c === "EPERM" || c === "EACCES" || c === "EROFS" || c === "NOTALLOWEDERROR" || r.includes("permission") || r.includes("read-only") || r.includes("access is denied"))
    return fail(
      name,
      "DENIED",
      "Brak uprawnień do zapisu w tym miejscu",
      `Nie można zapisać „${name}”: plik jest tylko do odczytu, folder jest chroniony (np. Program Files, dysk sieciowy) albo przeglądarka nie dostała zgody na zapis.`,
      "Wybierz „Zapisz jako…” i inny folder (np. Dokumenty), albo zdejmij atrybut „tylko do odczytu” z pliku. W przeglądarce zezwól na zapis, gdy zapyta.",
    );
  if (c === "ENOENT" || c === "NOTFOUNDERROR")
    return fail(name, "MISSING", "Folder lub plik już nie istnieje", `Miejsce zapisu „${name}” zostało przeniesione, usunięte albo jest niedostępne (np. odłączony pendrive lub dysk sieciowy).`, "Użyj „Zapisz jako…” i wybierz inny folder.");
  if (c === "ENOSPC" || r.includes("no space") || c === "QUOTAEXCEEDEDERROR") return fail(name, "FULL", "Brak miejsca na dysku", "Na dysku docelowym brakuje wolnego miejsca.", "Zwolnij miejsce albo zapisz plik na innym dysku („Zapisz jako…”).");
  if (c === "ENAMETOOLONG") return fail(name, "NAME", "Zbyt długa ścieżka lub nazwa pliku", "Windows ogranicza ścieżkę do ok. 260 znaków.", "Zapisz plik w krótszej ścieżce („Zapisz jako…”).");
  if (c === "SECURITYERROR") return fail(name, "SECURITY", "Przeglądarka zablokowała okno zapisu", "Okno wyboru pliku nie może być tu otwarte (np. program uruchomiony w ramce lub bez gestu użytkownika).", "Kliknij „Zapisz” jeszcze raz. Plik zostanie też pobrany do folderu Pobrane, jeśli wybierzesz „Pobierz kopię”.");
  return fail(name, "OTHER", "Nie udało się zapisać pliku", raw ? `Szczegóły: ${raw}` : "Wystąpił nieznany błąd podczas zapisu.", "Spróbuj ponownie albo użyj „Zapisz jako…”.");
}

const errCode = (e: unknown): string => {
  const x = e as { name?: string; code?: string };
  return x?.code || x?.name || "";
};

const baseName = (p: string) => p.split(/[\\/]/).pop() || p;
const dirName = (p: string) => p.replace(/[\\/][^\\/]*$/, "");

function toBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

function downloadFallback(name: string, bytes: Uint8Array): SaveOutcome {
  const file = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
  const url = URL.createObjectURL(toBlob(bytes));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
  return { ok: true, how: "download", name: file, folder: "Pobrane", bytes: bytes.length, at: Date.now() };
}

async function writeHandle(handle: FileSystemFileHandle, bytes: Uint8Array): Promise<void> {
  const perm = (handle as unknown as { requestPermission?: (o: { mode: string }) => Promise<string> }).requestPermission;
  if (perm) {
    const st = await perm.call(handle, { mode: "readwrite" });
    if (st !== "granted") throw Object.assign(new Error("Brak zgody na zapis"), { name: "NotAllowedError" });
  }
  const w = await handle.createWritable();
  try {
    await w.write(bytes as unknown as FileSystemWriteChunkType);
    await w.close();
  } catch (e) {
    try {
      await w.abort();
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/** „Zapisz” – nadpisuje plik, z którego dokument został otwarty. Zwraca null, gdy nie wiadomo, gdzie zapisać (→ „Zapisz jako”). */
export async function writeToOrigin(docId: string, bytes: Uint8Array): Promise<SaveOutcome | null> {
  const o = origins.get(docId);
  if (!o) return null;
  const bridge = window.pdfforge;
  if (o.path && bridge?.writeFile) {
    const r = await bridge.writeFile({ path: o.path, bytes, backup: getPrefs().makeBackup });
    if (r.ok) return { ok: true, how: "path", name: baseName(o.path), path: o.path, folder: dirName(o.path), bytes: bytes.length, at: Date.now(), backup: r.backup };
    return explainSaveError(baseName(o.path), r.code, r.error);
  }
  if (o.handle) {
    try {
      await writeHandle(o.handle, bytes);
      return { ok: true, how: "handle", name: o.handle.name, bytes: bytes.length, at: Date.now() };
    } catch (e) {
      return explainSaveError(o.handle.name, errCode(e), (e as Error)?.message);
    }
  }
  return null;
}

/** „Zapisz jako” – okno systemowe w folderze pliku źródłowego. Nowe miejsce staje się miejscem dokumentu. */
export async function saveWithDialog(docId: string, name: string, bytes: Uint8Array): Promise<SaveOutcome> {
  const file = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
  const o = origins.get(docId);
  const atOrigin = getPrefs().saveAsAtOrigin;
  const bridge = window.pdfforge;
  if (bridge?.saveFileAs) {
    const r = await bridge.saveFileAs({ name: file, bytes, defaultDir: atOrigin && o?.path ? dirName(o.path) : undefined, backup: false });
    if (r.canceled) return explainSaveError(file, "CANCELED", undefined);
    if (r.ok && r.path) {
      origins.set(docId, { path: r.path });
      return { ok: true, how: "path", name: baseName(r.path), path: r.path, folder: dirName(r.path), bytes: bytes.length, at: Date.now() };
    }
    return explainSaveError(file, r.code, r.error);
  }
  if (hasFsAccess()) {
    try {
      const picker = (window as unknown as { showSaveFilePicker: (o: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
      const opts: Record<string, unknown> = {
        suggestedName: file,
        types: [{ description: "Dokument PDF", accept: { "application/pdf": [".pdf"] } }],
      };
      opts.startIn = atOrigin && o?.handle ? o.handle : "documents";
      let h: FileSystemFileHandle;
      try {
        h = await picker.call(window, opts);
      } catch (e) {
        // nieobsługiwany startIn / uchwyt – drugie podejście bez niego
        if (errCode(e) === "AbortError") return explainSaveError(file, "CANCELED", undefined);
        if (errCode(e) === "TypeError") {
          delete opts.startIn;
          h = await picker.call(window, opts);
        } else throw e;
      }
      await writeHandle(h, bytes);
      origins.set(docId, { handle: h });
      return { ok: true, how: "handle", name: h.name, bytes: bytes.length, at: Date.now() };
    } catch (e) {
      const c = errCode(e);
      if (c === "SecurityError") return downloadFallback(file, bytes);
      return explainSaveError(file, c, (e as Error)?.message);
    }
  }
  return downloadFallback(file, bytes);
}

/** otwarcie plików z zapamiętaniem uchwytów (Chrome / Edge) – inaczej zwraca null i wywołujący używa zwykłego pola plików */
export async function pickPdfFilesWithHandles(): Promise<File[] | null> {
  const w = window as unknown as { showOpenFilePicker?: (o: object) => Promise<FileSystemFileHandle[]> };
  if (window.pdfforge || !w.showOpenFilePicker) return null;
  try {
    const hs = await w.showOpenFilePicker({ multiple: true, types: [{ description: "Dokument PDF", accept: { "application/pdf": [".pdf"] } }, { description: "Word, Excel, PowerPoint i inne (konwersja do PDF)", accept: { "application/octet-stream": [".docx", ".xlsx", ".pptx", ".odt", ".ods", ".rtf", ".html", ".htm", ".md", ".csv", ".tsv", ".json", ".txt", ".xml"] } }] });
    const out: File[] = [];
    for (const h of hs) {
      const f = await h.getFile();
      rememberFileHandle(f, h);
      out.push(f);
    }
    return out;
  } catch (e) {
    if (errCode(e) === "AbortError") return [];
    return null;
  }
}
