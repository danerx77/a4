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
img{display:block;width:100%;height:100%;image-rendering:-webkit-optimize-contrast}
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
            scaleFactor: 100,
            dpi: { horizontal: Math.min(600, Math.max(300, Number(job.dpi) || 300)), vertical: Math.min(600, Math.max(300, Number(job.dpi) || 300)) },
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


// ---------- pobieranie PDF z adresu URL (OneDrive / SharePoint / Dysk Google / Dropbox / zwykle https) ----------
const dns = require("dns").promises;
const net = require("net");
const MAX_BYTES = 150 * 1024 * 1024;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::1" || v === "::" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
}

async function assertPublic(u) {
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Dozwolone są tylko adresy http:// i https://.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Ten adres jest niedozwolony.");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("Ten adres jest niedozwolony.");
}

function directLink(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  const host = u.hostname.toLowerCase();
  if (host === "1drv.ms" || host === "onedrive.live.com" || host.endsWith(".onedrive.live.com")) {
    const b64 = Buffer.from(raw).toString("base64").replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
    return "https://api.onedrive.com/v1.0/shares/u!" + b64 + "/root/content";
  }
  if (host.endsWith(".sharepoint.com") || host === "sharepoint.com") {
    u.searchParams.set("download", "1");
    return u.toString();
  }
  if (host === "drive.google.com" || host === "docs.google.com") {
    const m = /\/d\/([\w-]{10,})/.exec(u.pathname);
    const id = (m && m[1]) || u.searchParams.get("id");
    if (id) return "https://drive.usercontent.google.com/download?id=" + id + "&export=download&confirm=t";
  }
  if (host === "www.dropbox.com" || host === "dropbox.com") {
    u.searchParams.set("dl", "1");
    return u.toString();
  }
  return raw;
}

function fileNameFrom(res, finalUrl) {
  const cd = res.headers.get("content-disposition") || "";
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(cd);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd);
  let name = "";
  try {
    name = star ? decodeURIComponent(star[1].trim()) : plain ? plain[1].trim() : "";
  } catch {
    name = plain ? plain[1].trim() : "";
  }
  if (!name) {
    try {
      name = decodeURIComponent(finalUrl.pathname.split("/").filter(Boolean).pop() || "");
    } catch {
      name = "";
    }
  }
  name = name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "z-internetu";
  return /\.pdf$/i.test(name) ? name : name + ".pdf";
}

ipcMain.handle("pdfcraft:fetch-url", async (_e, target) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try {
    target = String(target || "").trim();
    if (!target) return { ok: false, error: "Brak adresu URL." };
    let current = new URL(directLink(target));
    let res = null;
    for (let i = 0; i <= 6; i++) {
      await assertPublic(current);
      res = await fetch(current, { redirect: "manual", signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 PdfCraft", accept: "application/pdf,application/octet-stream,*/*" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location"), current);
        res = null;
        continue;
      }
      break;
    }
    if (!res) return { ok: false, error: "Zbyt wiele przekierowań." };
    if (!res.ok) return { ok: false, error: "Serwer zwrócił błąd " + res.status + ". Sprawdź, czy link jest publiczny („każdy z linkiem”)." };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return { ok: false, error: "Plik jest zbyt duży (limit 150 MB)." };
    if (!buf.subarray(0, 1100).toString("latin1").includes("%PDF")) {
      return { ok: false, error: "Ten adres nie wskazuje bezpośrednio na plik PDF (to strona WWW). Użyj linku do pobrania pliku lub udostępnienia „każdy z linkiem”." };
    }
    return { ok: true, name: fileNameFrom(res, current), data: buf };
  } catch (e) {
    return { ok: false, error: e && e.name === "AbortError" ? "Przekroczono czas pobierania." : (e && e.message) || "Nie udało się pobrać pliku." };
  } finally {
    clearTimeout(timer);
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
