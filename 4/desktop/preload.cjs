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
  /** pliki PDF przekazane do juz dzialajacej aplikacji */
  onOpenFiles: (cb) => {
    const handler = (_e, files) => cb(files);
    ipcRenderer.on("pdfcraft:open-files", handler);
    return () => ipcRenderer.removeListener("pdfcraft:open-files", handler);
  },
});
