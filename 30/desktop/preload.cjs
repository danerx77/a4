// PdfForge - most miedzy aplikacja (React) a procesem glownym Electrona.
// Dzieki temu PDF-y przekazane z Eksploratora ("Otworz za pomoca" / przeciagniecie na EXE)
// otwieraja sie w aplikacji.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("pdfforge", {
  isDesktop: true,
  /** pliki PDF podane przy starcie programu */
  takeInitialFiles: () => ipcRenderer.invoke("pdfforge:initial-files"),
  /** odczyt pliku PDF z dysku po sciezce (Ostatnio otwierane) */
  readFile: (p) => ipcRenderer.invoke("pdfforge:read-file", p),
  /** sciezka pliku wybranego w okienku <input type=file> / przeciagnietego (Electron 32+: webUtils) */
  getPathForFile: (f) => {
    try {
      return webUtils.getPathForFile(f) || "";
    } catch (e) {
      return "";
    }
  },
  /** natywne okno wyboru plikow */
  openDialog: () => ipcRenderer.invoke("pdfforge:open-dialog"),
  /** lista drukarek zainstalowanych w systemie */
  listPrinters: () => ipcRenderer.invoke("pdfforge:printers"),
  /** mozliwosci drukarki: obszar nadruku (margines sprzetowy), papiery, dupleks, kolor */
  printerCaps: (name) => ipcRenderer.invoke("pdfforge:printer-caps", name),
  /** wlasciwosci systemowe drukarki (jak w „Preferencjach drukowania”): papiery, dupleks, kolor, tace, medium, jakosc */
  printerProps: (name) => ipcRenderer.invoke("pdfforge:printer-props", name),
  /** druk arkuszy (obrazow) bezposrednio na wybrana drukarke */
  printSheets: (job) => ipcRenderer.invoke("pdfforge:print-sheets", job),
  /** zapis PDF z wirtualnej drukarki "PdfForge PDF" */
  savePdf: (o) => ipcRenderer.invoke("pdfforge:save-pdf", o),
  /** prawdziwe okno preferencji / wlasciwosci sterownika drukarki (Windows) */
  openDriverDialog: (name, kind) => ipcRenderer.invoke("pdfforge:printer-driver", name, kind),
  /** drukarka systemowa "PdfForge PDF" (widoczna w innych programach): status / install / remove */
  systemPrinter: (action) => ipcRenderer.invoke("pdfforge:system-printer", action),
  /** "Zapisz": nadpisanie pliku po sciezce (z czytelnym kodem bledu: EBUSY, EPERM, ...) */
  writeFile: (o) => ipcRenderer.invoke("pdfforge:write-file", o),
  /** "Zapisz jako": okno systemowe w folderze pliku zrodlowego + zapis */
  saveFileAs: (o) => ipcRenderer.invoke("pdfforge:save-file-as", o),
  /** pokaz plik w Eksploratorze */
  showItem: (p) => ipcRenderer.invoke("pdfforge:show-item", p),
  /** pobranie PDF z adresu URL (bez CORS) */
  fetchUrl: (url) => ipcRenderer.invoke("pdfforge:fetch-url", url),
  /** zapytanie o znacznik czasu RFC 3161 do serwera TSA (bez CORS) */
  tsaRequest: (url, body) => ipcRenderer.invoke("pdfforge:tsa-request", url, body),
  /** programy do konwersji dokumentow (Word / Excel / PowerPoint przez COM, LibreOffice) */
  officeDetect: () => ipcRenderer.invoke("pdfforge:office-detect"),
  /** PDF → Word przez zainstalowany Microsoft Word ({data}) */
  pdfToWord: (o) => ipcRenderer.invoke("pdfforge:pdf-to-word", o),
  /** konwersja pliku do PDF przez zainstalowany program ({name, data, engine}) */
  officeConvert: (o) => ipcRenderer.invoke("pdfforge:office-convert", o),
  /** pliki PDF przekazane do juz dzialajacej aplikacji */
  onOpenFiles: (cb) => {
    const handler = (_e, files) => cb(files);
    ipcRenderer.on("pdfforge:open-files", handler);
    return () => ipcRenderer.removeListener("pdfforge:open-files", handler);
  },
});
