/// <reference types="vite/client" />

interface PdfCraftBridge {
  isDesktop: true;
  takeInitialFiles: () => Promise<{ name: string; data: Uint8Array }[]>;
  openDialog: () => Promise<{ name: string; data: Uint8Array }[]>;
  listPrinters: () => Promise<{ name: string; displayName: string; isDefault: boolean }[]>;
  printSheets: (job: {
    deviceName: string;
    title: string;
    duplex: boolean;
    color: boolean;
    dpi?: number;
    sheets: { w: number; h: number; mime: string; bytes: Uint8Array | null }[];
  }) => Promise<{ ok: boolean; error?: string }>;
  fetchUrl?: (url: string) => Promise<{ ok: boolean; name?: string; data?: Uint8Array; error?: string }>;
  onOpenFiles: (cb: (files: { name: string; data: Uint8Array }[]) => void) => () => void;
}

interface Window {
  pdfcraft?: PdfCraftBridge;
}
