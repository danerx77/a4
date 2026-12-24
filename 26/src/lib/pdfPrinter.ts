/* Wirtualna drukarka „PdfForge PDF”.
 * Zamiast na papier, wydruk (arkusze z okna Drukuj, z zachowaniem wszystkich ustawień: kolor, skala, papier,
 * wiele stron na arkuszu, strona po stronie, znak wodny…) trafia do nowego pliku PDF. */
import { PDFDocument } from "pdf-lib";
import { registerPaper, type CustomPaper, type PaperId } from "./printEngine";

export type PdfPreset = "high" | "press" | "small" | "standard" | "oversize";

export interface PdfPrinterSettings {
  preset: PdfPreset;
  /** rozdzielczość arkuszy zapisanych w PDF */
  dpi: number;
  /** format obrazów: JPEG (mały plik) lub PNG (bezstratny) */
  format: "jpeg" | "png";
  /** jakość JPEG 40–100 */
  quality: number;
  /** zapisz wszystko w skali szarości */
  gray: boolean;
  /** gdzie zapisać wynik: pytaj o nazwę pliku albo od razu do folderu Dokumenty */
  output: "ask" | "documents";
  /** stały rozmiar strony wyniku albo „auto” (z dokumentu) */
  paper: PaperId | "auto";
  /** po zapisaniu otwórz wynik w nowej karcie programu */
  showResult: boolean;
  /** dodaj informacje o dokumencie (tytuł, producent, data) */
  addInfo: boolean;
  /** nie osadzaj informacji o programie */
  title: string;
  author: string;
  /** zastąp istniejący plik bez pytania (tylko folder Dokumenty) */
  replace: boolean;
  /** własne rozmiary papieru dodane przyciskiem „Dodaj…” */
  customPapers: CustomPaper[];
  /** tryb inteligentny: wynik wektorowy (tekst zostaje tekstem, małe pliki); wyłączony = każdy arkusz jako obraz */
  smart: boolean;
  /** arkusze zapisane jako obraz dostają niewidoczną warstwę tekstu z pliku źródłowego (szukanie, kopiowanie) */
  textLayer: boolean;
}

export const PRESET_LABELS: Record<PdfPreset, string> = {
  high: "Druk o wysokiej jakości",
  press: "Jakość drukarska",
  small: "Najmniejszy rozmiar pliku",
  standard: "Standardowy",
  oversize: "Za duże strony",
};

export const PRESETS: Record<PdfPreset, Pick<PdfPrinterSettings, "dpi" | "format" | "quality" | "gray">> = {
  high: { dpi: 300, format: "jpeg", quality: 92, gray: false },
  press: { dpi: 600, format: "jpeg", quality: 98, gray: false },
  small: { dpi: 150, format: "jpeg", quality: 50, gray: false },
  standard: { dpi: 200, format: "jpeg", quality: 82, gray: false },
  oversize: { dpi: 150, format: "jpeg", quality: 80, gray: false },
};

export const defaultPdfPrinter: PdfPrinterSettings = {
  preset: "standard",
  ...PRESETS.standard,
  output: "ask",
  paper: "auto",
  /** domyślnie NIE otwieraj wyniku automatycznie (można włączyć w oknie Drukuj → „Po wydrukowaniu”) */
  showResult: false,
  addInfo: true,
  title: "",
  author: "",
  replace: false,
  customPapers: [],
  smart: true,
  textLayer: true,
};

const KEY = "pdfforge.pdfPrinter.v1";
export function loadPdfPrinter(): PdfPrinterSettings {
  let cfg: PdfPrinterSettings;
  try {
    cfg = { ...defaultPdfPrinter, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    cfg = { ...defaultPdfPrinter };
  }
  if (!Array.isArray(cfg.customPapers)) cfg.customPapers = [];
  for (const c of cfg.customPapers) registerPaper(c);
  return cfg;
}
export function storePdfPrinter(s: PdfPrinterSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export interface PdfSheet {
  /** rozmiar strony w pt */
  w: number;
  h: number;
  mime: string;
  bytes: Uint8Array | null;
  /** arkusze o tym samym kluczu są osadzane w PDF tylko raz */
  key?: string;
}

/** zamienia gotowe arkusze na plik PDF (po jednej stronie na arkusz) */
export async function sheetsToPdf(
  sheets: PdfSheet[],
  cfg: PdfPrinterSettings,
  meta: { title: string },
  recode: (s: PdfSheet) => Promise<PdfSheet>,
  /** wywoływane przed zapisem – np. dopisanie niewidocznej warstwy tekstu */
  beforeSave?: (out: PDFDocument) => Promise<void>,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const cache = new Map<string, Awaited<ReturnType<typeof out.embedJpg>>>();
  for (const raw of sheets) {
    const page = out.addPage([raw.w, raw.h]);
    if (!raw.bytes) continue;
    let img = raw.key ? cache.get(raw.key) : undefined;
    if (!img) {
      const s = await recode(raw);
      img = s.mime === "image/png" ? await out.embedPng(s.bytes!) : await out.embedJpg(s.bytes!);
      if (raw.key) cache.set(raw.key, img);
    }
    page.drawImage(img, { x: 0, y: 0, width: raw.w, height: raw.h });
  }
  if (beforeSave) {
    try {
      await beforeSave(out);
    } catch (e) {
      console.warn("Nie udało się dopisać warstwy tekstu:", e);
    }
  }
  if (cfg.addInfo) {
    out.setTitle(cfg.title || meta.title);
    if (cfg.author) out.setAuthor(cfg.author);
    out.setProducer("PdfForge PDF (wirtualna drukarka)");
    out.setCreator("PdfForge");
    out.setCreationDate(new Date());
    out.setModificationDate(new Date());
  } else {
    out.setProducer("");
    out.setCreator("");
  }
  return out.save({ useObjectStreams: true });
}

/** kodowanie arkusza zgodnie z ustawieniami drukarki PDF (jakość, szarość, format) */
export async function recodeSheet(s: PdfSheet, cfg: PdfPrinterSettings): Promise<PdfSheet> {
  if (!s.bytes) return s;
  const sameFormat = s.mime === "image/png" || cfg.format === "jpeg";
  if (!cfg.gray && sameFormat && cfg.quality >= 95) return s;
  const bmp = await createImageBitmap(new Blob([s.bytes as BlobPart], { type: s.mime }));
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  if (cfg.gray) g.filter = "grayscale(1)";
  g.drawImage(bmp, 0, 0);
  bmp.close();
  // plik z czerni i bieli zostaje PNG (ostre linie), reszta według ustawienia formatu
  const type = s.mime === "image/png" ? "image/png" : cfg.format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, Math.min(1, Math.max(0.3, cfg.quality / 100))));
  c.width = c.height = 0;
  if (!blob) return s;
  return { ...s, mime: type, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

/** zapis wyniku: EXE → okno „Zapisz jako” lub folder Dokumenty; przeglądarka → pobranie pliku */
export async function deliverPdf(
  bytes: Uint8Array,
  fileName: string,
  cfg: PdfPrinterSettings,
): Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }> {
  const desktop = window.pdfforge;
  if (desktop?.savePdf) {
    return desktop.savePdf({ name: fileName, bytes, mode: cfg.output, replace: cfg.replace });
  }
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const w = window as unknown as {
    showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>; name: string }>;
  };
  if (cfg.output === "ask" && w.showSaveFilePicker) {
    try {
      const h = await w.showSaveFilePicker({ suggestedName: fileName, types: [{ description: "Plik PDF", accept: { "application/pdf": [".pdf"] } }] });
      const ws = await h.createWritable();
      await ws.write(blob);
      await ws.close();
      return { ok: true, path: h.name };
    } catch (e) {
      if ((e as Error).name === "AbortError") return { ok: false, canceled: true };
      /* inne błędy → zwykłe pobieranie */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, path: fileName };
}
