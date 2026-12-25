// Pilnuje, żeby PdfForge.exe ZAWSZE miał właściwą ikonę (czerwona kartka z literą P i niebieskim ołówkiem).
// Uruchamiany przez buduj-exe.bat, debuguj-exe.bat i przygotuj-srodowisko.bat przed budowaniem.
//   - brak wzorca desktop/icon-master/*  (pliki binarne nie trafiają na GitHub!) -> ODTWARZA go z scripts/icon-data.mjs (oryginalna ikona z a4/12, 16, 17),
//   - wzorzec zmieniony (suma SHA-256 się nie zgadza)                               -> generuje go na nowo,
//   - brak desktop/build/icon.ico|png lub plik inny niż wzorzec                      -> kopiuje wzorzec,
//   - sprawdza, że ICO zawiera rozmiar 256×256 i że desktop/package.json wskazuje build/icon.ico.
// Wynik: kod 0 = ikona poprawna, kod 1 = nie da się naprawić.
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { writeMaster } from "./make-icon.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const master = path.join(root, "desktop", "icon-master");
const build = path.join(root, "desktop", "build");
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

function fail(msg) {
  console.error("\n***** IKONA: " + msg + " *****\n");
  process.exit(1);
}

function readSums() {
  const sums = {};
  const f = path.join(master, "icon.sha256");
  if (!fs.existsSync(f)) return sums;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-f]{64})\s+(\S+)$/i);
    if (m) sums[m[2]] = m[1].toLowerCase();
  }
  return sums;
}

function masterOk() {
  const sums = readSums();
  for (const name of ["icon.ico", "icon.png"]) {
    const f = path.join(master, name);
    if (!fs.existsSync(f)) return false;
    if (!sums[name] || sha(f) !== sums[name]) return false;
  }
  return true;
}

if (!masterOk()) {
  try {
    writeMaster();
    console.log("[ikona] wzorzec desktop/icon-master/ był niekompletny lub zmieniony – odtworzono oryginalną ikonę z scripts/icon-data.mjs.");
  } catch (e) {
    fail("nie udało się wygenerować wzorca ikony: " + e.message);
  }
  if (!masterOk()) fail("wzorzec ikony nadal jest niepoprawny");
}

fs.mkdirSync(build, { recursive: true });
for (const name of ["icon.ico", "icon.png"]) {
  const src = path.join(master, name);
  const dst = path.join(build, name);
  if (!fs.existsSync(dst)) {
    fs.copyFileSync(src, dst);
    console.log(`[ikona] przywrócono brakujący plik desktop/build/${name}`);
  } else if (sha(dst) !== sha(src)) {
    fs.copyFileSync(src, dst);
    console.log(`[ikona] desktop/build/${name} był inny niż wzorzec – przywrócono właściwą ikonę`);
  }
}

// ICO musi mieć obraz 256x256 (Windows pokazuje go w Eksploratorze)
const ico = fs.readFileSync(path.join(build, "icon.ico"));
const count = ico.readUInt16LE(4);
let has256 = false;
for (let i = 0; i < count; i++) if ((ico[6 + 16 * i] || 256) === 256) has256 = true;
if (ico.readUInt16LE(2) !== 1 || !has256) fail("icon.ico nie jest poprawnym plikiem ICO z rozmiarem 256×256");

const pkg = JSON.parse(fs.readFileSync(path.join(root, "desktop", "package.json"), "utf8"));
if (pkg.build?.win?.icon !== "build/icon.ico") fail('desktop/package.json: build.win.icon musi mieć wartość "build/icon.ico"');

console.log("[ikona] OK – właściwa ikona PdfForge (czerwona kartka z P i ołówkiem) zostanie użyta w EXE.");
