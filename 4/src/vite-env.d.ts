/// <reference types="vite/client" />

interface PdfCraftBridge {
  isDesktop: true;
  takeInitialFiles: () => Promise<{ name: string; data: Uint8Array }[]>;
  openDialog: () => Promise<{ name: string; data: Uint8Array }[]>;
  onOpenFiles: (cb: (files: { name: string; data: Uint8Array }[]) => void) => () => void;
}

interface Window {
  pdfcraft?: PdfCraftBridge;
}
