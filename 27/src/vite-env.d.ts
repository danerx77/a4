/// <reference types="vite/client" />

interface PrinterCaps {
  ok: boolean;
  error?: string;
  source?: "windows" | "cups";
  /** unprintable edge of the printer in mm (the bigger of the horizontal / vertical one); null = unknown */
  hardMarginMm?: number | null;
  duplex?: boolean;
  color?: boolean;
  defaultPaper?: { name: string; wMm: number; hMm: number } | null;
  papers?: { name: string; wMm: number; hMm: number }[];
}

/** Właściwości systemowe drukarki odczytane przez wersję EXE (Windows: PrintCapabilities + UserPrintTicket, CUPS: lpoptions -l). */
interface PrinterSysProps {
  ok: boolean;
  error?: string;
  source?: "windows" | "cups";
  name?: string;
  /** Windows: informacje o kolejce (sterownik, port, stan, lokalizacja, komentarz…) */
  info?: Record<string, string | boolean | null | undefined>;
  /** Windows: bieżące (domyślne użytkownika) wartości – orientation, duplex, color, collate, source, media, quality, staple, copies, paperName/W/H, resX/Y */
  cur?: Record<string, string | number | null | undefined>;
  /** Windows: dostępne wartości – orientation, duplex, color, collate, source, media, quality, staple */
  lists?: Record<string, string[] | undefined>;
  sizes?: { n: string; w: number; h: number }[];
  res?: { x: number; y: number; q: string }[];
  maxCopies?: number | null;
  /** CUPS: opcje PPD */
  options?: { key: string; label: string; choices: string[]; current: string }[];
}

interface PdfForgeBridge {
  isDesktop: true;
  printerProps?: (name: string) => Promise<PrinterSysProps>;
  takeInitialFiles: () => Promise<{ name: string; data: Uint8Array; path?: string }[]>;
  /** ścieżka pliku z okna wyboru / przeciągniętego (Electron: webUtils.getPathForFile) */
  getPathForFile?: (file: File) => string;
  /** odczyt pliku PDF po ścieżce (Ostatnio otwierane) */
  readFile?: (path: string) => Promise<{ ok: boolean; name?: string; data?: Uint8Array; path?: string; error?: string }>;
  openDialog: () => Promise<{ name: string; data: Uint8Array; path?: string }[]>;
  listPrinters: () => Promise<{ name: string; displayName: string; isDefault: boolean }[]>;
  printerCaps?: (name: string) => Promise<PrinterCaps>;
  printSheets: (job: {
    deviceName: string;
    title: string;
    duplex: boolean;
    /** "long" (domyślnie) albo "short" – krawędź oprawy dupleksu */
    duplexEdge?: "long" | "short";
    copies?: number;
    collate?: boolean;
    color: boolean;
    dpi?: number;
    sheets: { w: number; h: number; mime: string; bytes: Uint8Array | null }[];
  }) => Promise<{ ok: boolean; error?: string }>;
  /** zapis PDF z wirtualnej drukarki PdfForge PDF (okno „Zapisz jako” albo folder Dokumenty) */
  savePdf?: (o: { name: string; bytes: Uint8Array; mode: "ask" | "documents"; replace?: boolean }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
  /** okno preferencji / właściwości sterownika drukarki w Windows (prawdziwe zakładki producenta) */
  openDriverDialog?: (name: string, kind: "preferences" | "properties") => Promise<{ ok: boolean; error?: string }>;
  /** drukarka systemowa „PdfForge PDF” widoczna w innych programach (Windows): sprawdź / dodaj / usuń */
  systemPrinter?: (action: "status" | "install" | "remove") => Promise<{ ok: boolean; installed?: boolean; driver?: boolean; error?: string }>;
  /** „Zapisz”: nadpisanie pliku po ścieżce (plik tymczasowy + zamiana; kody błędów: EBUSY, EPERM, EACCES, ENOENT, ENOSPC…) */
  writeFile?: (o: { path: string; bytes: Uint8Array; backup?: boolean }) => Promise<{ ok: boolean; code?: string; error?: string; backup?: boolean }>;
  /** „Zapisz jako”: okno systemowe w podanym folderze + zapis */
  saveFileAs?: (o: { name: string; bytes: Uint8Array; defaultDir?: string; backup?: boolean }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; code?: string; error?: string }>;
  /** pokaż plik w Eksploratorze */
  showItem?: (path: string) => Promise<void>;
  fetchUrl?: (url: string) => Promise<{ ok: boolean; name?: string; data?: Uint8Array; error?: string }>;
  tsaRequest?: (url: string, body: Uint8Array) => Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  onOpenFiles: (cb: (files: { name: string; data: Uint8Array; path?: string }[]) => void) => () => void;
}

interface Window {
  pdfforge?: PdfForgeBridge;
}
