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

ipcMain.handle("pdfcraft:printers", async () => {
  try {
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  } catch (e) {
    log("Nie mozna pobrac listy drukarek:", e && e.message);
    return [];
  }
});

const PT_TO_MICRON = 352.778;

/** drukuje jedna "partie" arkuszy o tym samym rozmiarze na wybrana drukarke (bez okna systemowego) */
function printBatch(batch, job) {
  const W = Math.round(batch[0].w);
  const H = Math.round(batch[0].h);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pages = batch
    .map((s) => `<div class="p">${s.bytes ? `<img src="data:${s.mime};base64,${Buffer.from(s.bytes).toString("base64")}">` : ""}</div>`)
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(job.title || "PdfCraft")}</title><style>
@page{size:${W}pt ${H}pt;margin:0}
html,body{margin:0;padding:0;background:#fff}
.p{width:${W}pt;height:${H}pt;overflow:hidden;break-after:page;page-break-after:always}
.p:last-child{break-after:auto;page-break-after:auto}
img{display:block;width:100%;height:100%}
</style></head><body>${pages}</body></html>`;

  return new Promise((resolve, reject) => {
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    const done = (err) => {
      try {
        w.destroy();
      } catch {
        /* ignore */
      }
      err ? reject(err) : resolve();
    };
    w.webContents.once("did-fail-load", (_e, code, desc) => done(new Error("Nie mozna przygotowac wydruku: " + desc + " (" + code + ")")));
    w.webContents.once("did-finish-load", async () => {
      try {
        await w.webContents.executeJavaScript("Promise.all(Array.from(document.images).map(function(i){return i.decode().catch(function(){})}))");
        const landscape = W > H;
        w.webContents.print(
          {
            silent: true,
            printBackground: true,
            deviceName: job.deviceName,
            color: job.color !== false,
            landscape,
            margins: { marginType: "none" },
            pageSize: { width: Math.round(Math.min(W, H) * PT_TO_MICRON), height: Math.round(Math.max(W, H) * PT_TO_MICRON) },
            duplexMode: job.duplex ? "longEdge" : "simplex",
          },
          (ok, reason) => done(ok ? null : new Error("Drukarka odrzucila zadanie: " + (reason || "nieznany powod"))),
        );
      } catch (e) {
        done(e);
      }
    });
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

ipcMain.handle("pdfcraft:print-sheets", async (_e, job) => {
  try {
    const sheets = (job && job.sheets) || [];
    if (!sheets.length || !job.deviceName) return { ok: false, error: "Brak arkuszy lub drukarki." };
    // kolejne arkusze o tym samym rozmiarze trafiaja do jednego zadania drukowania
    const batches = [];
    for (const s of sheets) {
      const last = batches[batches.length - 1];
      if (last && Math.abs(last[0].w - s.w) < 1 && Math.abs(last[0].h - s.h) < 1) last.push(s);
      else batches.push([s]);
    }
    for (const b of batches) await printBatch(b, job);
    return { ok: true };
  } catch (e) {
    log("Blad druku:", e && e.message);
    return { ok: false, error: (e && e.message) || "Nie udalo sie wydrukowac." };
  }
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
