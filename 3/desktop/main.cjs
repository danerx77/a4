// PdfCraft - okno aplikacji desktopowej (Electron).
// Aplikacja to pojedynczy plik app/index.html zbudowany przez Vite (npm run build).
const { app, BrowserWindow, Menu, shell } = require("electron");
const path = require("path");

const DEBUG = process.argv.includes("--debug") || process.env.PDFCRAFT_DEBUG === "1";
let win = null;

function log(...a) {
  console.log("[PdfCraft]", ...a);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: "PdfCraft",
    backgroundColor: "#ececec",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: true,
    },
  });

  // aplikacja ma wlasny pasek menu (Plik / Edycja / ...), systemowy nie jest potrzebny
  Menu.setApplicationMenu(null);

  const file = path.join(__dirname, "app", "index.html");
  log("Laduje:", file);
  win.loadFile(file);

  // F12 / Ctrl+Shift+I - narzedzia deweloperskie, F5 / Ctrl+R - przeladowanie
  win.webContents.on("before-input-event", (_e, input) => {
    if (input.type !== "keyDown") return;
    const k = (input.key || "").toLowerCase();
    if (k === "f12" || (input.control && input.shift && k === "i")) win.webContents.toggleDevTools();
    if (k === "f5" || (input.control && k === "r")) win.webContents.reload();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  if (DEBUG) {
    log("TRYB DEBUG - DevTools otwarte, logi konsoli aplikacji pojawia sie ponizej.");
    win.webContents.openDevTools({ mode: "detach" });
    win.webContents.on("console-message", (...args) => {
      // starsze wersje Electrona: (event, level, message, line, source), nowsze: (event)
      const ev = args[0] || {};
      const message = ev.message !== undefined ? ev.message : args[2];
      const level = ev.level !== undefined ? ev.level : args[1];
      const line = ev.lineNumber !== undefined ? ev.lineNumber : args[3];
      log("[konsola]", level, message, line ? "(linia " + line + ")" : "");
    });
  }

  win.webContents.on("did-fail-load", (_e, code, desc, url) => log("BLAD ladowania:", code, desc, url));
  win.webContents.on("render-process-gone", (_e, details) => log("Proces renderera zakonczony:", JSON.stringify(details)));
  win.on("closed", () => (win = null));
}

const lock = app.requestSingleInstanceLock();
if (!lock && !DEBUG) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on("window-all-closed", () => app.quit());
}
