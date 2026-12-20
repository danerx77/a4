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

interface PdfForgeBridge {
  isDesktop: true;
  takeInitialFiles: () => Promise<{ name: string; data: Uint8Array }[]>;
  openDialog: () => Promise<{ name: string; data: Uint8Array }[]>;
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
  /** pokaż plik w Eksploratorze */
  showItem?: (path: string) => Promise<void>;
  fetchUrl?: (url: string) => Promise<{ ok: boolean; name?: string; data?: Uint8Array; error?: string }>;
  onOpenFiles: (cb: (files: { name: string; data: Uint8Array }[]) => void) => () => void;
}

interface Window {
  pdfforge?: PdfForgeBridge;
}
