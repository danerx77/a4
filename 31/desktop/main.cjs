// PdfForge - okno aplikacji desktopowej (Electron).
// Aplikacja to pojedynczy plik app/index.html zbudowany przez Vite (npm run build).
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

const DEBUG = process.argv.includes("--debug") || process.env.PDFFORGE_DEBUG === "1";
let win = null;
/** sciezki PDF podane w wierszu polecenia, czekajace na odebranie przez okno */
let pending = [];

function log(...a) {
  console.log("[PdfForge]", ...a);
}

function pdfPathsFrom(argv) {
  return (argv || [])
    .filter((a) => typeof a === "string" && /\.(pdf|docx|xlsx|pptx|odt|ods|rtf|html|htm|md|csv|tsv|json|txt)$/i.test(a))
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
      out.push({ name: path.basename(p), data: fs.readFileSync(p), path: p });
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
    title: "PdfForge",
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

// "Ostatnio otwierane": ponowne otwarcie pliku z dysku po zapisanej sciezce
ipcMain.handle("pdfforge:read-file", (_e, p) => {
  try {
    if (typeof p !== "string" || !/\.pdf$/i.test(p)) return { ok: false, error: "To nie jest plik PDF." };
    return { ok: true, name: path.basename(p), data: fs.readFileSync(p), path: p };
  } catch (e) {
    return { ok: false, error: "Nie mozna odczytac pliku (przeniesiony lub usuniety?)." };
  }
});

ipcMain.handle("pdfforge:initial-files", () => {
  const files = readFiles(pending);
  pending = [];
  return files;
});

ipcMain.handle("pdfforge:open-dialog", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "Otwórz plik PDF (lub Word / Excel / PowerPoint – zostanie skonwertowany)",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "PDF i dokumenty (konwersja do PDF)", extensions: ["pdf", "docx", "xlsx", "pptx", "odt", "ods", "rtf", "html", "htm", "md", "csv", "tsv", "json", "txt", "xml"] },
      { name: "Pliki PDF", extensions: ["pdf"] },
      { name: "Wszystkie pliki", extensions: ["*"] },
    ],
  });
  return r.canceled ? [] : readFiles(r.filePaths);
});

ipcMain.handle("pdfforge:printers", async () => {
  try {
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  } catch (e) {
    log("Nie mozna pobrac listy drukarek:", e && e.message);
    return [];
  }
});

// ---------- mozliwosci drukarki (obszar nadruku, papiery, dupleks, kolor) ----------
const { execFile } = require("child_process");

function runPs(script, env) {
  return new Promise((resolve, reject) => {
    const full = "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;" + script;
    const enc = Buffer.from(full, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
      { env: Object.assign({}, process.env, env), timeout: 20000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message || "").toString().trim())) : resolve(String(stdout))),
    );
  });
}

const PS_CAPS = `
Add-Type -AssemblyName System.Drawing
$ps = New-Object System.Drawing.Printing.PrinterSettings
$ps.PrinterName = $env:PDFFORGE_PRINTER
if (-not $ps.IsValid) { throw 'Nieprawidlowa drukarka' }
$d = $ps.DefaultPageSettings
$papers = @()
foreach ($p in $ps.PaperSizes) { $papers += [pscustomobject]@{ n = $p.PaperName; w = $p.Width; h = $p.Height } }
[pscustomobject]@{
  hx = $d.HardMarginX; hy = $d.HardMarginY
  duplex = [bool]$ps.CanDuplex; color = [bool]$ps.SupportsColor
  pn = $d.PaperSize.PaperName; pw = $d.PaperSize.Width; ph = $d.PaperSize.Height
  papers = $papers
} | ConvertTo-Json -Compress -Depth 4
`;

const inchHundredthToMm = (v) => Math.round((Number(v) / 100) * 25.4 * 10) / 10;

async function printerCapsWindows(name) {
  const out = await runPs(PS_CAPS, { PDFFORGE_PRINTER: name });
  const j = JSON.parse(out.replace(/^\uFEFF/, ""));
  const papers = (Array.isArray(j.papers) ? j.papers : j.papers ? [j.papers] : []).map((p) => ({ name: String(p.n), wMm: inchHundredthToMm(p.w), hMm: inchHundredthToMm(p.h) }));
  return {
    ok: true,
    source: "windows",
    // obszar, ktorego drukarka nie wydrukuje (wiekszy z brzegow) – w mm
    hardMarginMm: Math.max(inchHundredthToMm(j.hx), inchHundredthToMm(j.hy)),
    hardMarginXmm: inchHundredthToMm(j.hx),
    hardMarginYmm: inchHundredthToMm(j.hy),
    duplex: !!j.duplex,
    color: !!j.color,
    defaultPaper: { name: String(j.pn || ""), wMm: inchHundredthToMm(j.pw), hMm: inchHundredthToMm(j.ph) },
    papers,
  };
}

function printerCapsCups(name) {
  return new Promise((resolve) => {
    execFile("lpoptions", ["-p", name, "-l"], { timeout: 8000 }, (err, stdout) => {
      if (err) return resolve({ ok: false, error: "Nie mozna odczytac ustawien drukarki." });
      const text = String(stdout);
      const line = (key) => new RegExp("^" + key + "[^:]*:\\s*(.*)$", "mi").exec(text);
      const size = line("PageSize");
      const dup = line("Duplex");
      const col = line("(ColorModel|ColorMode|PrintoutMode)");
      const names = size ? size[1].split(/\s+/).map((x) => x.replace(/^\*/, "")) : [];
      const DIM = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8] };
      const papers = names.filter((n) => DIM[n.replace(/\..*$/, "")]).map((n) => ({ name: n, wMm: DIM[n.replace(/\..*$/, "")][0], hMm: DIM[n.replace(/\..*$/, "")][1] }));
      resolve({
        ok: true,
        source: "cups",
        hardMarginMm: null,
        duplex: dup ? /DuplexNoTumble|DuplexTumble|Long|Short/i.test(dup[1]) : false,
        color: col ? !/^\*?(Gray|Grayscale|Mono)/i.test(col[1].trim()) || /RGB|Color/i.test(col[1]) : true,
        defaultPaper: null,
        papers,
      });
    });
  });
}

ipcMain.handle("pdfforge:printer-caps", async (_e, name) => {
  try {
    name = String(name || "").trim();
    if (!name) return { ok: false, error: "Brak drukarki." };
    if (process.platform === "win32") return await printerCapsWindows(name);
    return await printerCapsCups(name);
  } catch (e) {
    log("Nie mozna odczytac ustawien drukarki:", e && e.message);
    return { ok: false, error: (e && e.message) || "Nie mozna odczytac ustawien drukarki." };
  }
});

// ---------- wlasciwosci systemowe drukarki (to samo, co pokazuje okno „Preferencje drukowania” w Windows) ----------
// Windows: System.Printing → PrintCapabilities (co drukarka umie) + UserPrintTicket (biezace ustawienia uzytkownika).
// Linux / macOS: lpoptions -l (opcje PPD z wartoscia domyslna oznaczona gwiazdka).
const PS_SYSPROPS = `
Add-Type -AssemblyName System.Printing
$name = $env:PDFFORGE_PRINTER
$srv = New-Object System.Printing.LocalPrintServer
$q = $null
try { $q = $srv.GetPrintQueue($name) } catch { }
if ($q -eq $null) { try { $q = New-Object System.Printing.PrintQueue($srv, $name) } catch { throw 'Nie mozna otworzyc kolejki drukarki.' } }
$cap = $null; try { $cap = $q.GetPrintCapabilities() } catch { }
$t = $null; try { $t = $q.UserPrintTicket } catch { }
function S($v) { if ($v -eq $null) { return $null } return [string]$v }
function Items($c) { $r = @(); if ($c -ne $null) { foreach ($x in $c) { $r += [string]$x } } return $r }
$info = [ordered]@{}
foreach ($k in 'FullName','Comment','Location','Description') { try { $info[$k] = S $q.$k } catch { } }
try { $info.Driver = S $q.QueueDriver.Name } catch { }
try { $info.Port = S $q.QueuePort.Name } catch { }
try { $info.Status = S $q.QueueStatus } catch { }
try { $info.Shared = [bool]$q.IsShared } catch { }
try { $info.Offline = [bool]$q.IsOffline } catch { }
$sizes = @()
if ($cap -ne $null -and $cap.PageMediaSizeCapability -ne $null) {
  foreach ($m in $cap.PageMediaSizeCapability) {
    if ($m.Width -and $m.Height) { $sizes += [pscustomobject]@{ n = [string]$m.PageMediaSizeName; w = [math]::Round($m.Width / 96 * 25.4, 1); h = [math]::Round($m.Height / 96 * 25.4, 1) } }
  }
}
$res = @()
if ($cap -ne $null -and $cap.PageResolutionCapability -ne $null) {
  foreach ($r in $cap.PageResolutionCapability) { $res += [pscustomobject]@{ x = $r.X; y = $r.Y; q = [string]$r.QualitativeResolution } }
}
$cur = [ordered]@{}
if ($t -ne $null) {
  $cur.orientation = S $t.PageOrientation
  $cur.duplex = S $t.Duplexing
  $cur.color = S $t.OutputColor
  $cur.collate = S $t.Collation
  $cur.source = S $t.InputBin
  $cur.media = S $t.PageMediaType
  $cur.quality = S $t.OutputQuality
  $cur.staple = S $t.Stapling
  $cur.copies = $t.CopyCount
  try { if ($t.PageMediaSize -ne $null) { $cur.paperName = S $t.PageMediaSize.PageMediaSizeName; $cur.paperW = [math]::Round($t.PageMediaSize.Width / 96 * 25.4, 1); $cur.paperH = [math]::Round($t.PageMediaSize.Height / 96 * 25.4, 1) } } catch { }
  try { if ($t.PageResolution -ne $null) { $cur.resX = $t.PageResolution.X; $cur.resY = $t.PageResolution.Y } } catch { }
}
$lists = [ordered]@{}
if ($cap -ne $null) {
  $lists.orientation = Items $cap.PageOrientationCapability
  $lists.duplex = Items $cap.DuplexingCapability
  $lists.color = Items $cap.OutputColorCapability
  $lists.collate = Items $cap.CollationCapability
  $lists.source = Items $cap.InputBinCapability
  $lists.media = Items $cap.PageMediaTypeCapability
  $lists.quality = Items $cap.OutputQualityCapability
  $lists.staple = Items $cap.StaplingCapability
}
$maxCopies = $null; if ($cap -ne $null) { $maxCopies = $cap.MaxCopyCount }
[pscustomobject]@{ info = $info; cur = $cur; lists = $lists; sizes = $sizes; res = $res; maxCopies = $maxCopies } | ConvertTo-Json -Compress -Depth 6
`;

async function printerPropsWindows(name) {
  const out = await runPs(PS_SYSPROPS, { PDFFORGE_PRINTER: name });
  const j = JSON.parse(out.replace(/^\uFEFF/, ""));
  const arr = (v) => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
  return { ok: true, source: "windows", name, info: j.info || {}, cur: j.cur || {}, lists: j.lists || {}, sizes: arr(j.sizes), res: arr(j.res), maxCopies: j.maxCopies || null };
}

function printerPropsCups(name) {
  return new Promise((resolve) => {
    execFile("lpoptions", ["-p", name, "-l"], { timeout: 8000 }, (err, stdout) => {
      if (err) return resolve({ ok: false, error: "Nie mozna odczytac wlasciwosci drukarki (lpoptions)." });
      const options = [];
      String(stdout)
        .split(/\r?\n/)
        .forEach((ln) => {
          const m = /^([^/:]+)\/([^:]*):\s*(.*)$/.exec(ln.trim());
          if (!m) return;
          const choices = m[3].split(/\s+/).filter(Boolean);
          const def = choices.find((c) => c.startsWith("*"));
          options.push({ key: m[1], label: m[2].trim() || m[1], choices: choices.map((c) => c.replace(/^\*/, "")), current: def ? def.replace(/^\*/, "") : choices[0] || "" });
        });
      resolve({ ok: true, source: "cups", name, options });
    });
  });
}

ipcMain.handle("pdfforge:printer-props", async (_e, name) => {
  try {
    name = String(name || "").trim();
    if (!name) return { ok: false, error: "Brak drukarki." };
    if (process.platform === "win32") return await printerPropsWindows(name);
    return await printerPropsCups(name);
  } catch (e) {
    log("Nie mozna odczytac wlasciwosci drukarki:", e && e.message);
    return { ok: false, error: (e && e.message) || "Nie mozna odczytac wlasciwosci drukarki." };
  }
});

const PT_TO_MICRON = 352.778;

const NAMED_PAPERS = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8] };
/** standardowy papier (nazwa) zamiast wymiaru w mikronach – sterowniki lepiej go rozpoznaja */
function namedPageSize(Wpt, Hpt) {
  const w = (Math.min(Wpt, Hpt) / 72) * 25.4;
  const h = (Math.max(Wpt, Hpt) / 72) * 25.4;
  for (const k of Object.keys(NAMED_PAPERS)) {
    if (Math.abs(NAMED_PAPERS[k][0] - w) < 1.2 && Math.abs(NAMED_PAPERS[k][1] - h) < 1.2) return k;
  }
  return null;
}

/** drukuje jedna "partie" arkuszy o tym samym rozmiarze na wybrana drukarke (bez okna systemowego) */
function printBatch(batch, job) {
  const W = Math.round(batch[0].w);
  const H = Math.round(batch[0].h);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pages = batch
    .map((s) => `<div class="p">${s.bytes ? `<img src="data:${s.mime};base64,${Buffer.from(s.bytes).toString("base64")}">` : ""}</div>`)
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(job.title || "PdfForge")}</title><style>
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
        const pageSize = namedPageSize(W, H) || { width: Math.round(Math.min(W, H) * PT_TO_MICRON), height: Math.round(Math.max(W, H) * PT_TO_MICRON) };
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
            pageSize,
            duplexMode: job.duplex ? (job.duplexEdge === "short" ? "shortEdge" : "longEdge") : "simplex",
            copies: Math.min(99, Math.max(1, Number(job.copies) || 1)),
            collate: job.collate !== false,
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

ipcMain.handle("pdfforge:print-sheets", async (_e, job) => {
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


// ---------- wirtualna drukarka "PdfForge PDF": zapis wyniku ----------
const fs2 = require("fs");
const path2 = require("path");
function uniquePath(dir, name) {
  const base = name.replace(/\.pdf$/i, "");
  let p = path2.join(dir, base + ".pdf");
  for (let i = 2; fs2.existsSync(p) && i < 1000; i++) p = path2.join(dir, base + " (" + i + ").pdf");
  return p;
}
ipcMain.handle("pdfforge:save-pdf", async (_e, o) => {
  try {
    const name = String((o && o.name) || "PdfForge.pdf").replace(/[\\/:*?"<>|]+/g, "_");
    const buf = Buffer.from(o.bytes);
    let target;
    if (o.mode === "documents") {
      const dir = path2.join(app.getPath("documents"), "PdfForge PDF");
      fs2.mkdirSync(dir, { recursive: true });
      target = o.replace ? path2.join(dir, name.replace(/\.pdf$/i, "") + ".pdf") : uniquePath(dir, name);
    } else {
      const r = await dialog.showSaveDialog(win, {
        title: "Zapisz wynik drukarki PdfForge PDF jako",
        defaultPath: path2.join(app.getPath("documents"), name),
        filters: [{ name: "Pliki PDF", extensions: ["pdf"] }],
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      target = r.filePath;
    }
    fs2.writeFileSync(target, buf);
    log("PdfForge PDF zapisano:", target);
    return { ok: true, path: target };
  } catch (e) {
    log("Blad zapisu PDF:", e && e.message);
    return { ok: false, error: (e && e.message) || "Nie udalo sie zapisac pliku." };
  }
});
// "Zapisz" / "Zapisz jako" dokumentu: bezpieczny zapis (plik tymczasowy -> zamiana), czytelne kody bledow dla interfejsu
function writePdfSafe(target, buf, backup) {
  const tmp = target + ".pdfforge-tmp";
  let madeBackup = false;
  try {
    if (fs2.existsSync(target)) {
      // tylko do odczytu / zablokowany przez inny program -> blad od razu, zanim cokolwiek zmienimy
      fs2.accessSync(target, fs2.constants.W_OK);
      const fd = fs2.openSync(target, "r+");
      fs2.closeSync(fd);
      if (backup) {
        try {
          fs2.copyFileSync(target, target + ".bak");
          madeBackup = true;
        } catch {
          /* kopia zapasowa jest dodatkiem */
        }
      }
    }
    fs2.writeFileSync(tmp, buf);
    fs2.renameSync(tmp, target);
    return { ok: true, backup: madeBackup };
  } catch (e) {
    try {
      if (fs2.existsSync(tmp)) fs2.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    log("Blad zapisu pliku:", target, e && e.code, e && e.message);
    return { ok: false, code: (e && e.code) || "", error: (e && e.message) || "Nie udalo sie zapisac pliku." };
  }
}
ipcMain.handle("pdfforge:write-file", (_e, o) => {
  try {
    if (!o || typeof o.path !== "string" || !/\.pdf$/i.test(o.path)) return { ok: false, code: "EINVAL", error: "Niepoprawna sciezka pliku." };
    return writePdfSafe(o.path, Buffer.from(o.bytes), !!o.backup);
  } catch (e) {
    return { ok: false, code: (e && e.code) || "", error: (e && e.message) || "Nie udalo sie zapisac pliku." };
  }
});
ipcMain.handle("pdfforge:save-file-as", async (_e, o) => {
  try {
    const name = String((o && o.name) || "Dokument.pdf").replace(/[\\/:*?"<>|]+/g, "_");
    let dir = o && o.defaultDir && fs2.existsSync(o.defaultDir) ? o.defaultDir : app.getPath("documents");
    // rozszerzenie z proponowanej nazwy (PDF, DOCX, XLSX…) – nie zawsze zapisujemy PDF
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(name) || [null, "pdf"])[1].toLowerCase();
    const r = await dialog.showSaveDialog(win, {
      title: "Zapisz jako",
      defaultPath: path2.join(dir, name),
      filters: [{ name: ext === "pdf" ? "Dokument PDF" : "Plik " + ext.toUpperCase(), extensions: [ext] }],
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    let target = r.filePath;
    if (!target.toLowerCase().endsWith("." + ext)) target += "." + ext;
    const res = writePdfSafe(target, Buffer.from(o.bytes), false);
    return res.ok ? { ok: true, path: target } : res;
  } catch (e) {
    return { ok: false, code: (e && e.code) || "", error: (e && e.message) || "Nie udalo sie zapisac pliku." };
  }
});
ipcMain.handle("pdfforge:show-item", (_e, p) => {
  try {
    if (p) shell.showItemInFolder(String(p));
  } catch {
    /* ignore */
  }
});
// prawdziwe okno sterownika drukarki (zakladki producenta: Ustawienia, Uklad, Jakosc, Znak wodny...) - tylko Windows
ipcMain.handle("pdfforge:printer-driver", (_e, name, kind) => {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve({ ok: false, error: "Okno sterownika jest dostepne tylko w Windows." });
    if (!name || /["\r\n]/.test(String(name))) return resolve({ ok: false, error: "Niepoprawna nazwa drukarki." });
    // /e = preferencje drukowania, /p = wlasciwosci drukarki
    const flag = kind === "properties" ? "/p" : "/e";
    execFile("rundll32.exe", ["printui.dll,PrintUIEntry", flag, "/n" + name], (err) => resolve(err ? { ok: false, error: err.message } : { ok: true }));
    setTimeout(() => resolve({ ok: true }), 1500);
  });
});


// ---------- drukarka systemowa "PdfForge PDF" (widoczna w innych programach, tylko Windows) ----------
// Windows nie pozwala programowi bez wlasnego sterownika dodac "prawdziwej" wirtualnej drukarki, dlatego rejestrujemy drukarke
// "PdfForge PDF" na wbudowanym sterowniku "Microsoft Print to PDF" (port PORTPROMPT: = okno "Zapisz jako" przy kazdym wydruku).
// Wydruk z innego programu daje plik PDF, ktory mozna od razu otworzyc w PdfForge.
const SYS_PRINTER = "PdfForge PDF";
function psRun(script) {
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, timeout: 60000 }, (err, stdout, stderr) =>
      resolve({ err, out: String(stdout || "").trim(), errText: String(stderr || (err && err.message) || "").trim() }),
    );
  });
}
ipcMain.handle("pdfforge:system-printer", async (_e, action) => {
  if (process.platform !== "win32") return { ok: false, error: "Drukarka systemowa jest dostepna tylko w Windows." };
  const q = `'${SYS_PRINTER}'`;
  if (action === "status") {
    const r = await psRun(`$p = Get-Printer -Name ${q} -ErrorAction SilentlyContinue; if ($p) { 'yes' } else { 'no' }; $d = Get-PrinterDriver -Name 'Microsoft Print to PDF' -ErrorAction SilentlyContinue; if ($d) { 'driver' } else { 'nodriver' }`);
    if (r.err && !r.out) return { ok: false, error: r.errText };
    return { ok: true, installed: /yes/.test(r.out), driver: /\bdriver\b/.test(r.out) };
  }
  if (action === "install") {
    const r = await psRun(
      `if (-not (Get-Printer -Name ${q} -ErrorAction SilentlyContinue)) { Add-Printer -Name ${q} -DriverName 'Microsoft Print to PDF' -PortName 'PORTPROMPT:' -ErrorAction Stop }`,
    );
    if (r.err) return { ok: false, error: /denied|odmowa|Access/i.test(r.errText) ? "Brak uprawnien – uruchom program jako administrator." : r.errText || "Nie udalo sie dodac drukarki." };
    return { ok: true, installed: true };
  }
  if (action === "remove") {
    const r = await psRun(`Remove-Printer -Name ${q} -ErrorAction Stop`);
    if (r.err) return { ok: false, error: r.errText || "Nie udalo sie usunac drukarki." };
    return { ok: true, installed: false };
  }
  return { ok: false, error: "Nieznana akcja." };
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

ipcMain.handle("pdfforge:fetch-url", async (_e, target) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try {
    target = String(target || "").trim();
    if (!target) return { ok: false, error: "Brak adresu URL." };
    let current = new URL(directLink(target));
    let res = null;
    for (let i = 0; i <= 6; i++) {
      await assertPublic(current);
      res = await fetch(current, { redirect: "manual", signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 PdfForge", accept: "application/pdf,application/octet-stream,*/*" } });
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

// Znacznik czasu RFC 3161: wysyla zapytanie (application/timestamp-query) do serwera TSA – bez CORS, z ochrona SSRF.
ipcMain.handle("pdfforge:tsa-request", async (_e, url, body) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const u = new URL(String(url || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: "Adres TSA musi zaczynac sie od http:// lub https://." };
    await assertPublic(u);
    const res = await fetch(u, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/timestamp-query", accept: "application/timestamp-reply", "user-agent": "PdfForge" },
      body: Buffer.from(body),
    });
    if (!res.ok) return { ok: false, error: "Serwer TSA zwrocil blad " + res.status + "." };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 200000) return { ok: false, error: "Odpowiedz TSA jest zbyt duza." };
    return { ok: true, data: buf };
  } catch (e) {
    return { ok: false, error: e && e.name === "AbortError" ? "Przekroczono czas oczekiwania na serwer TSA." : (e && e.message) || "Nie udalo sie polaczyc z serwerem TSA." };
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
      if (files.length) win.webContents.send("pdfforge:open-files", files);
    }
  });
  app.on("open-file", (e, p) => {
    e.preventDefault();
    if (win) win.webContents.send("pdfforge:open-files", readFiles([p]));
    else pending.push(p);
  });
  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on("window-all-closed", () => app.quit());
}

/* ------------------------------------------------------------------ */
/* Konwersja dokumentow przez zainstalowane programy (jak w czytnikach PDF):                  */
/* Word / Excel / PowerPoint (automatyzacja COM, Windows) albo LibreOffice (soffice --headless). */
/* Wlaczana / wylaczana w Preferencje → Ogolne → „Konwersja do PDF”. Wbudowany silnik zostaje.   */
/* ------------------------------------------------------------------ */
const os = require("os");
let officeInfo = null;

function runPs(script, env, timeout) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc], { windowsHide: true, timeout: timeout || 120000, env: { ...process.env, ...(env || {}) }, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") }),
    );
  });
}

function findSoffice() {
  const cands = [];
  if (process.platform === "win32") {
    for (const base of [process.env["ProgramFiles"], process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")]) {
      if (base) cands.push(path.join(base, "LibreOffice", "program", "soffice.exe"));
    }
  } else if (process.platform === "darwin") cands.push("/Applications/LibreOffice.app/Contents/MacOS/soffice");
  else cands.push("/usr/bin/soffice", "/usr/local/bin/soffice", "/usr/bin/libreoffice", "/snap/bin/libreoffice");
  for (const c of cands) if (c && fs.existsSync(c)) return c;
  return "";
}

async function detectOffice() {
  if (officeInfo) return officeInfo;
  const info = { platform: process.platform, word: false, excel: false, powerpoint: false, soffice: findSoffice() };
  if (process.platform === "win32") {
    const r = await runPs("$o=@{}; foreach($n in 'Word','Excel','PowerPoint'){ $o[$n]=[bool](Test-Path ('Registry::HKEY_CLASSES_ROOT\\' + $n + '.Application\\CLSID')) }; $o | ConvertTo-Json -Compress", {}, 20000);
    try {
      const j = JSON.parse(r.out.trim());
      info.word = !!j.Word;
      info.excel = !!j.Excel;
      info.powerpoint = !!j.PowerPoint;
    } catch (e) {
      /* brak informacji */
    }
  }
  officeInfo = info;
  return info;
}

const PS_WORD = "$ErrorActionPreference='Stop'; $app=New-Object -ComObject Word.Application; $app.Visible=$false; try{$app.DisplayAlerts=0}catch{}; try{ $d=$app.Documents.Open($env:PF_IN,$false,$true,$false); $d.ExportAsFixedFormat($env:PF_OUT,17,$false,0,0,1,1,0,$true,$true,1,$true,$false,$false); $d.Close(0) } finally { try{$app.Quit(0)}catch{} }";
const PS_EXCEL = "$ErrorActionPreference='Stop'; $app=New-Object -ComObject Excel.Application; $app.Visible=$false; $app.DisplayAlerts=$false; try{ $wb=$app.Workbooks.Open($env:PF_IN,0,$true); $wb.ExportAsFixedFormat(0,$env:PF_OUT); $wb.Close($false) } finally { try{$app.Quit()}catch{} }";
const PS_PPT = "$ErrorActionPreference='Stop'; $app=New-Object -ComObject PowerPoint.Application; try{ $p=$app.Presentations.Open($env:PF_IN,-1,0,0); $p.SaveAs($env:PF_OUT,32); $p.Close() } finally { try{$app.Quit()}catch{} }";

const WORD_EXT = ["doc", "docx", "docm", "dot", "dotx", "dotm", "rtf", "odt", "wps", "txt", "html", "htm"];
const EXCEL_EXT = ["xls", "xlsx", "xlsm", "xlsb", "csv", "ods", "tsv"];
const PPT_EXT = ["ppt", "pptx", "pptm", "pps", "ppsx", "odp"];

/* PDF → Word przez Microsoft Word (Word sam otwiera PDF i odtwarza akapity, tabele i obrazy – „PDF Reflow”).
 * Ostrzezenie Worda o konwersji PDF jest na czas operacji wylaczane, a poprzednie ustawienie przywracane. */
const PS_PDF_TO_WORD = [
  "$ErrorActionPreference='Stop'",
  "$app=New-Object -ComObject Word.Application",
  "$app.Visible=$false",
  "try{$app.DisplayAlerts=0}catch{}",
  "$key='HKCU:\\Software\\Microsoft\\Office\\' + $app.Version + '\\Word\\Options'",
  "$old=$null",
  "try{ $old=(Get-ItemProperty -Path $key -Name DisableConvertPdfWarning -ErrorAction Stop).DisableConvertPdfWarning }catch{}",
  "try{ if(-not (Test-Path $key)){ New-Item -Path $key -Force | Out-Null }; Set-ItemProperty -Path $key -Name DisableConvertPdfWarning -Value 1 -Type DWord }catch{}",
  "try{ $d=$app.Documents.Open($env:PF_IN,$false,$true,$false); $d.SaveAs2($env:PF_OUT,16); $d.Close(0) }",
  "finally { try{ if($old -eq $null){ Remove-ItemProperty -Path $key -Name DisableConvertPdfWarning -ErrorAction SilentlyContinue } else { Set-ItemProperty -Path $key -Name DisableConvertPdfWarning -Value $old } }catch{}; try{$app.Quit(0)}catch{} }",
].join("; ");

ipcMain.handle("pdfforge:pdf-to-word", async (_e, o) => {
  let dir = "";
  try {
    const info = await detectOffice();
    if (process.platform !== "win32" || !info.word) return { ok: false, error: "Nie znaleziono programu Microsoft Word." };
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfforge-p2w-"));
    const inFile = path.join(dir, "in.pdf");
    const outFile = path.join(dir, "out.docx");
    fs.writeFileSync(inFile, Buffer.from(o.data));
    const r = await runPs(PS_PDF_TO_WORD, { PF_IN: inFile, PF_OUT: outFile }, 300000);
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 100) return { ok: true, data: fs.readFileSync(outFile) };
    return { ok: false, error: "Microsoft Word: " + (r.err || "brak pliku wynikowego").slice(0, 300) };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        /* pliki tymczasowe usunie system */
      }
    }
  }
});

ipcMain.handle("pdfforge:office-detect", () => detectOffice());

ipcMain.handle("pdfforge:office-convert", async (_e, o) => {
  let dir = "";
  try {
    const info = await detectOffice();
    const name = String((o && o.name) || "dokument");
    const ext = ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "").toLowerCase();
    const engine = (o && o.engine) || "auto";
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfforge-conv-"));
    const inFile = path.join(dir, "in." + ext);
    const outFile = path.join(dir, "out.pdf");
    fs.writeFileSync(inFile, Buffer.from(o.data));
    const kind = WORD_EXT.includes(ext) ? "word" : EXCEL_EXT.includes(ext) ? "excel" : PPT_EXT.includes(ext) ? "powerpoint" : "";
    const errors = [];
    // 1) Microsoft Office (COM)
    if (process.platform === "win32" && engine !== "libreoffice" && kind && info[kind]) {
      const script = kind === "word" ? PS_WORD : kind === "excel" ? PS_EXCEL : PS_PPT;
      const label = kind === "word" ? "Microsoft Word" : kind === "excel" ? "Microsoft Excel" : "Microsoft PowerPoint";
      const r = await runPs(script, { PF_IN: inFile, PF_OUT: outFile }, 180000);
      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 100) return { ok: true, data: fs.readFileSync(outFile), engine: label };
      errors.push(label + ": " + (r.err || "brak pliku wynikowego").slice(0, 300));
    }
    // 2) LibreOffice
    if (engine !== "msoffice" && info.soffice) {
      const profile = path.join(dir, "lo-profile").replace(/\\/g, "/");
      const url = "file://" + (profile.startsWith("/") ? "" : "/") + profile;
      const code = await new Promise((resolve) =>
        execFile(info.soffice, ["--headless", "--norestore", "--nolockcheck", "-env:UserInstallation=" + url, "--convert-to", "pdf", "--outdir", dir, inFile], { windowsHide: true, timeout: 180000 }, (err) => resolve(err ? err.message : "")),
      );
      const lo = path.join(dir, "in.pdf");
      if (fs.existsSync(lo) && fs.statSync(lo).size > 100) return { ok: true, data: fs.readFileSync(lo), engine: "LibreOffice" };
      errors.push("LibreOffice: " + (code || "brak pliku wynikowego").slice(0, 300));
    }
    if (!errors.length) errors.push(info.word || info.excel || info.powerpoint || info.soffice ? "Dla formatu „." + ext + "” nie ma pasującego programu." : "Nie znaleziono Microsoft Office ani LibreOffice.");
    return { ok: false, error: errors.join(" | ") };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        /* pliki tymczasowe zostana usuniete przez system */
      }
    }
  }
});
