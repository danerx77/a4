// PdfCraft - most miedzy aplikacja (React) a procesem glownym Electrona.
// Dzieki temu PDF-y przekazane z Eksploratora ("Otworz za pomoca" / przeciagniecie na EXE)
// otwieraja sie w aplikacji.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pdfcraft", {
  isDesktop: true,
  /** pliki PDF podane przy starcie programu */
  takeInitialFiles: () => ipcRenderer.invoke("pdfcraft:initial-files"),
  /** natywne okno wyboru plikow */
  openDialog: () => ipcRenderer.invoke("pdfcraft:open-dialog"),
  /** lista drukarek zainstalowanych w systemie */
  listPrinters: () => ipcRenderer.invoke("pdfcraft:printers"),
  /** mozliwosci drukarki: obszar nadruku (margines sprzetowy), papiery, dupleks, kolor */
  printerCaps: (name) => ipcRenderer.invoke("pdfcraft:printer-caps", name),
  /** druk arkuszy (obrazow) bezposrednio na wybrana drukarke */
  printSheets: (job) => ipcRenderer.invoke("pdfcraft:print-sheets", job),
  /** zapis PDF z wirtualnej drukarki "PdfCraft PDF" */
  savePdf: (o) => ipcRenderer.invoke("pdfcraft:save-pdf", o),
  /** prawdziwe okno preferencji / wlasciwosci sterownika drukarki (Windows) */
  openDriverDialog: (name, kind) => ipcRenderer.invoke("pdfcraft:printer-driver", name, kind),
  /** pokaz plik w Eksploratorze */
  showItem: (p) => ipcRenderer.invoke("pdfcraft:show-item", p),
  /** pobranie PDF z adresu URL (bez CORS) */
  fetchUrl: (url) => ipcRenderer.invoke("pdfcraft:fetch-url", url),
  /** pliki PDF przekazane do juz dzialajacej aplikacji */
  onOpenFiles: (cb) => {
    const handler = (_e, files) => cb(files);
    ipcRenderer.on("pdfcraft:open-files", handler);
    return () => ipcRenderer.removeListener("pdfcraft:open-files", handler);
  },
});
