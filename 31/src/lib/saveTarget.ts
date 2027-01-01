/* Zapis wyników konwersji z WYBOREM MIEJSCA:
 *  • EXE – natywne okno „Zapisz jako” (kolejne pliki startują w tym samym folderze),
 *  • Chrome / Edge – okno wyboru pliku (jeden wynik) albo folderu (kilka wyników), otwierane od razu po kliknięciu
 *    (po długiej konwersji przeglądarka nie pozwoliłaby już otworzyć okna),
 *  • pozostałe przeglądarki i podgląd w ramce – zwykłe pobranie do folderu „Pobrane” (mówimy o tym w komunikacie). */
import { downloadBlob } from "./tools";

export interface SaveTarget {
  /** zapisuje i zwraca opis miejsca; null = użytkownik anulował */
  write: (name: string, bytes: Uint8Array, mime: string) => Promise<string | null>;
}

const DOWNLOADS = "pobrano do folderu „Pobrane” (ta przeglądarka nie pozwala wybrać miejsca)";

const download: SaveTarget = {
  write: async (name, bytes, mime) => {
    downloadBlob(name, bytes, mime);
    return DOWNLOADS;
  },
};

async function writeHandle(handle: FileSystemFileHandle, bytes: Uint8Array) {
  const w = await handle.createWritable();
  try {
    await w.write(bytes as unknown as FileSystemWriteChunkType);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => {});
    throw e;
  }
}

/** wolna nazwa w folderze – nie nadpisujemy po cichu istniejących plików */
async function freeName(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? name : `${base} (${i})${ext}`;
    try {
      await dir.getFileHandle(candidate);
    } catch {
      return candidate;
    }
  }
  return name;
}

/** wywołaj bezpośrednio w obsłudze kliknięcia; `names` – proponowane nazwy wyników. Zwraca null po anulowaniu. */
export async function chooseSaveTarget(names: string[]): Promise<SaveTarget | null> {
  const bridge = window.pdfforge;
  if (bridge?.saveFileAs) {
    let dir: string | undefined;
    return {
      write: async (name, bytes) => {
        const r = await bridge.saveFileAs!({ name, bytes, defaultDir: dir });
        if (r.canceled) return null;
        if (!r.ok || !r.path) throw new Error(r.error || "Nie udało się zapisać pliku.");
        dir = r.path.replace(/[\\/][^\\/]*$/, "");
        return `zapisano: ${r.path}`;
      },
    };
  }
  const w = window as unknown as {
    showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandle>;
    showDirectoryPicker?: (o: object) => Promise<FileSystemDirectoryHandle>;
  };
  try {
    if (names.length === 1 && w.showSaveFilePicker) {
      const ext = names[0].slice(names[0].lastIndexOf("."));
      const handle = await w.showSaveFilePicker({ suggestedName: names[0], types: [{ description: `Plik ${ext}`, accept: { "application/octet-stream": [ext] } }] });
      return {
        write: async (_name, bytes) => {
          await writeHandle(handle, bytes);
          return `zapisano jako „${handle.name}” w wybranym miejscu`;
        },
      };
    }
    if (names.length > 1 && w.showDirectoryPicker) {
      const dir = await w.showDirectoryPicker({ mode: "readwrite" });
      return {
        write: async (name, bytes) => {
          const file = await freeName(dir, name);
          await writeHandle(await dir.getFileHandle(file, { create: true }), bytes);
          return `zapisano „${file}” w folderze „${dir.name}”`;
        },
      };
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return null;
    // SecurityError (ramka podglądu) itp. – pobranie
  }
  return download;
}
