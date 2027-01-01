import { rememberFileHandle } from "./fileIO";
/**
 * Robust file reading. Files dragged from a phone (MTP), USB sticks, network or cloud folders (OneDrive "files on demand")
 * sometimes make `file.arrayBuffer()` fail in one browser but work through another API – so several strategies are tried.
 */

function readWithFileReader(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(new Uint8Array(fr.result as ArrayBuffer));
    fr.onerror = () => reject(fr.error ?? new Error("FileReader error"));
    fr.readAsArrayBuffer(file);
  });
}

async function readWithStream(file: Blob): Promise<Uint8Array> {
  const reader = file.stream().getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function readFileBytes(file: Blob & { name?: string }): Promise<Uint8Array> {
  const strategies: (() => Promise<Uint8Array>)[] = [
    async () => new Uint8Array(await file.arrayBuffer()),
    () => readWithFileReader(file),
    () => readWithStream(file),
    async () => new Uint8Array(await new Response(file).arrayBuffer()),
  ];
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const run of strategies) {
      try {
        const bytes = await run();
        if (bytes.length > 0) return bytes;
      } catch (e) {
        lastError = e;
      }
    }
    // cloud placeholders (OneDrive) need a moment to be downloaded
    await sleep(600);
  }
  const name = file.name ? `„${file.name}”` : "pliku";
  const detail = lastError instanceof Error && lastError.message ? ` (${lastError.message})` : "";
  throw new Error(
    `Nie można odczytać ${name}${detail}. Jeśli plik jest na telefonie, w chmurze (OneDrive) lub na pendrive – użyj przycisku „Otwórz” (Ctrl+O) zamiast przeciągania, ` +
      `poczekaj aż plik zostanie pobrany albo użyj „Otwórz z adresu URL…”.`,
  );
}

/** true when the data starts with a PDF header (it may be preceded by a few bytes of garbage) */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 1100);
  for (let i = 0; i + 4 <= n; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
  }
  return false;
}

/** Gathers dropped / pasted files; also uses the File System Access handles and directory entries when `files` is empty. */
export async function filesFromTransfer(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const items = Array.from(dt.items ?? []).filter((i) => i.kind === "file");
  type WithHandle = DataTransferItem & { getAsFileSystemHandle?: () => Promise<{ kind: string; getFile?: () => Promise<File> } | null> };
  for (const item of items) {
    let file: File | null = null;
    try {
      file = item.getAsFile();
    } catch {
      /* ignore */
    }
    // uchwyt pliku (Chrome / Edge) – dzięki niemu „Zapisz” może nadpisać przeciągnięty plik
    let dropHandle: FileSystemFileHandle | undefined;
    if (!window.pdfforge) {
      try {
        const h = await (item as WithHandle).getAsFileSystemHandle?.();
        if (h && h.kind === "file") dropHandle = h as unknown as FileSystemFileHandle;
      } catch {
        /* ignore */
      }
    }
    if (!file && dropHandle) {
      try {
        file = await dropHandle.getFile();
      } catch {
        /* ignore */
      }
    }
    if (file && dropHandle) rememberFileHandle(file, dropHandle);
    if (!file) {
      try {
        const h = await (item as WithHandle).getAsFileSystemHandle?.();
        if (h && h.kind === "file" && h.getFile) file = await h.getFile();
      } catch {
        /* ignore */
      }
    }
    if (!file) {
      try {
        const entry = item.webkitGetAsEntry?.();
        if (entry && entry.isFile) {
          file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
        }
      } catch {
        /* ignore */
      }
    }
    if (file) out.push(file);
  }
  if (!out.length) out.push(...Array.from(dt.files ?? []));
  return out;
}

/** a link dropped / pasted instead of a file */
export function urlFromTransfer(dt: DataTransfer): string | null {
  const raw = dt.getData("text/uri-list") || dt.getData("text/plain") || "";
  const line = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^https?:\/\//i.test(l));
  return line ?? null;
}
