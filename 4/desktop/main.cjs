// PdfCraft - okno aplikacji desktopowej (Electron).
// Aplikacja to pojedynczy plik app/index.html zbudowany przez Vite (npm run build).
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

const DEBUG = process.argv.includes("--debug") || process.env.PDFCRAFT_DEBUG === "1";
let win = null;
/** sciezki PDF podane w wierszu polecenia, czekajace na odebranie przez okno */
let pending = [];

function log(...a) {
  console.log("[PdfCraft]", ...a);
}

function pdfPathsFrom(argv) {
  return (argv || [])
    .filter((a) => typeof a === "string" && /\.pdf$/i.test(a))
    .filter((a) => {
      try {
        return fs.statSync(a).isFile();
      } catch {
        return false;
      }
    });
}

function readFiles(paths) {
  const out = [];
  for (const p of paths) {
    try {
      out.push({ name: path.basename(p), data: fs.readFileSync(p) });
    } catch (e) {
      log("Nie mozna odczytac pliku:", p, e && e.message);
    }
  }
  return out;
}

function iconPath() {
  return path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png");
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: "PdfCraft",
    icon: iconPath(),
    backgroundColor: "#ececec",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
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

  // przeciagniecie pliku na okno nie moze zastapic aplikacji podgladem pliku
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://") || /\.pdf($|\?)/i.test(url)) e.preventDefault();
  });

  if (DEBUG) {
    log("TRYB DEBUG - DevTools otwarte, logi konsoli aplikacji pojawia sie ponizej.");
    win.webContents.openDevTools({ mode: "detach" });
  }
  // bledy aplikacji zawsze trafiaja do konsoli procesu (przydatne przy debuguj-exe.bat)
  win.webContents.on("console-message", (...args) => {
    // starsze wersje Electrona: (event, level, message, line, source), nowsze: (event)
    const ev = args[0] || {};
    const message = ev.message !== undefined ? ev.message : args[2];
    const level = ev.level !== undefined ? ev.level : args[1];
    const line = ev.lineNumber !== undefined ? ev.lineNumber : args[3];
    const isError = level === 3 || level === "error";
    if (DEBUG || isError) log("[konsola]", level, message, line ? "(linia " + line + ")" : "");
  });

  win.webContents.on("did-fail-load", (_e, code, desc, url) => log("BLAD ladowania:", code, desc, url));
  win.webContents.on("render-process-gone", (_e, details) => log("Proces renderera zakonczony:", JSON.stringify(details)));
  win.on("closed", () => (win = null));
}

ipcMain.handle("pdfcraft:initial-files", () => {
  const files = readFiles(pending);
  pending = [];
  return files;
});

ipcMain.handle("pdfcraft:open-dialog", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "Otwórz plik PDF",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Pliki PDF", extensions: ["pdf"] }],
  });
  return r.canceled ? [] : readFiles(r.filePaths);
});

const lock = app.requestSingleInstanceLock();
if (!lock && !DEBUG) {
  app.quit();
} else {
  pending = pdfPathsFrom(process.argv.slice(1));

  app.on("second-instance", (_e, argv) => {
    const files = readFiles(pdfPathsFrom(argv.slice(1)));
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (files.length) win.webContents.send("pdfcraft:open-files", files);
    }
  });
  app.on("open-file", (e, p) => {
    e.preventDefault();
    if (win) win.webContents.send("pdfcraft:open-files", readFiles([p]));
    else pending.push(p);
  });
  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on("window-all-closed", () => app.quit());
}
