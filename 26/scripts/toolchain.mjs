// Wspólne "składowisko" zależności w SYSTEMIE – instalacja raz, budowanie z plików systemowych.
//
// Problem: w każdej nowej kopii projektu (a4/15, a4/16 …) npm instalował ~450 pakietów od nowa (3 minuty) i pobierał Electrona.
// Rozwiązanie: node_modules leżą w  %LOCALAPPDATA%\PdfForge\toolchain\{app,desktop}  (poza projektem), a w projekcie powstają
// tylko dowiązania (junction – nie wymagają praw administratora). Instalacja odbywa się tylko wtedy, gdy zmieni się
// package.json (porównywany jest skrót). Kolejne budowania trwają kilkadziesiąt sekund.
//
// Użycie:  node scripts/toolchain.mjs            (podłącz node_modules dla aplikacji i desktop)
//          node scripts/toolchain.mjs app        (tylko aplikacja)
//          node scripts/toolchain.mjs desktop    (tylko Electron / electron-builder)
//          node scripts/toolchain.mjs --local    (zwykłe node_modules w projekcie, bez wspólnego składowiska)
//          node scripts/toolchain.mjs --status   (pokaż stan)
//          node scripts/toolchain.mjs --unlink   (zdejmij dowiązania node_modules – dla metod „klasycznych”)
// Zmienna PDFFORGE_HOME zmienia folder składowiska (domyślnie %LOCALAPPDATA%\PdfForge, na innych systemach ~/.pdfforge).
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.PDFFORGE_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "PdfForge") : path.join(os.homedir(), ".pdfforge"));
const tcRoot = path.join(home, "toolchain");
const args = process.argv.slice(2);
const local = args.includes("--local") || process.env.PDFFORGE_LOCAL_MODULES === "1";
const which = args.filter((a) => !a.startsWith("--"));
const targets = [
  { name: "app", dir: root, probe: path.join("vite", "bin", "vite.js") },
  { name: "desktop", dir: path.join(root, "desktop"), probe: path.join("electron-builder", "cli.js") },
].filter((t) => !which.length || which.includes(t.name));

const hash = (f) => (fs.existsSync(f) ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") : "none");

// Pakiety powłoki podglądu w chmurze (Next.js + baza) – NIE są potrzebne do budowania aplikacji ani EXE.
// Do składowiska w systemie trafia „odchudzony” package.json (bez nich) + package-lock.json (dokładne wersje –
// dzięki temu npm nie próbuje pobierać świeżo wydanych wersji, które bywają jeszcze niedostępne: błąd ETARGET).
const SHELL_DEPS = [
  "next", "dotenv", "drizzle-orm", "drizzle-kit", "pg", "@types/pg", "eslint", "eslint-config-next",
  "@tailwindcss/postcss", "postcss",
];
function leanPackageJson(file) {
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of ["dependencies", "devDependencies"]) if (j[k]) for (const d of SHELL_DEPS) delete j[k][d];
  if (j.scripts) {
    for (const k of ["dev", "build", "start", "lint", "prebuild"]) delete j.scripts[k];
    j.scripts.build = "vite build";
  }
  return JSON.stringify(j, null, 2) + "\n";
}
const hashText = (t) => crypto.createHash("sha256").update(t).digest("hex");
const isLink = (p) => {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const exists = (p) => fs.existsSync(p);

/** Tworzy folder; jeśli po drodze leży PLIK (albo zepsute dowiązanie) o tej nazwie – zmienia mu nazwę na *.bak.
 *  (To naprawia błąd ENOTDIR: „not a directory, mkdir …\\toolchain\\app”.) */
function ensureDir(dir) {
  const parts = path.resolve(dir).split(path.sep);
  let cur = parts[0] + path.sep;
  for (const part of parts.slice(1)) {
    cur = path.join(cur, part);
    let st = null;
    try {
      st = fs.lstatSync(cur);
    } catch {
      st = null;
    }
    if (st && !st.isDirectory() && !(st.isSymbolicLink() && exists(cur) && fs.statSync(cur).isDirectory())) {
      const bak = cur + ".bak-" + Date.now();
      console.log(`[uwaga] „${cur}” nie jest folderem – zmieniam nazwę na „${path.basename(bak)}”.`);
      fs.renameSync(cur, bak);
      st = null;
    }
    if (!st) fs.mkdirSync(cur);
  }
}

function npmInstall(cwd) {
  const cache = path.join(home, "cache", "npm");
  try {
    ensureDir(cache);
  } catch (e) {
    console.log(`[uwaga] nie można utworzyć ${cache} (${e.message}) – npm użyje domyślnej pamięci podręcznej.`);
  }
  const r = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline", "--cache", cache], {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return r.status === 0;
}

function status() {
  console.log("Składowisko:", tcRoot);
  for (const t of targets) {
    const nm = path.join(t.dir, "node_modules");
    console.log(` - ${t.name}: node_modules ${isLink(nm) ? "→ " + fs.readlinkSync(nm) : exists(nm) ? "(zwykły folder w projekcie)" : "brak"}`);
  }
}

if (args.includes("--unlink")) {
  // metody „klasyczne” w buduj-exe.bat instalują zwykłe node_modules w projekcie – najpierw zdejmujemy dowiązania do składowiska
  for (const t of targets) {
    const nm = path.join(t.dir, "node_modules");
    if (isLink(nm)) {
      fs.rmSync(nm, { recursive: true, force: true });
      console.log(`[${t.name}] usunięto dowiązanie node_modules (pliki w składowisku zostają).`);
    }
  }
  process.exit(0);
}

if (args.includes("--status")) {
  status();
  process.exit(0);
}

let failed = false;
for (const t of targets) {
  const nm = path.join(t.dir, "node_modules");
  const pkg = path.join(t.dir, "package.json");

  if (local) {
    if (isLink(nm)) fs.rmSync(nm, { recursive: true, force: true });
    if (!exists(path.join(nm, t.probe))) {
      console.log(`[${t.name}] instaluję zależności w projekcie…`);
      if (!npmInstall(t.dir)) failed = true;
    }
    continue;
  }

  const store = path.join(tcRoot, t.name);
  const storeNm = path.join(store, "node_modules");
  try {
    ensureDir(store);
  } catch (e) {
    // brak dostępu / zablokowany folder w systemie → zwykłe node_modules w projekcie (tryb awaryjny)
    console.log(`[${t.name}] nie można użyć składowiska ${store} (${e.message}) – instaluję zwykłe node_modules w projekcie.`);
    if (isLink(nm)) fs.rmSync(nm, { recursive: true, force: true });
    if (!exists(path.join(nm, t.probe)) && !npmInstall(t.dir)) failed = true;
    continue;
  }
  const stamp = path.join(store, ".package.sha256");
  const lean = t.name === "app" ? leanPackageJson(pkg) : null;
  const lockFile = path.join(t.dir, "package-lock.json");
  const wanted = lean ? hashText(lean + hash(lockFile)) : hash(pkg) + hash(lockFile);
  const have = exists(stamp) ? fs.readFileSync(stamp, "utf8").trim() : "";

  if (have !== wanted || !exists(path.join(storeNm, t.probe))) {
    console.log(`[${t.name}] pierwsza instalacja / zmiana package.json – instaluję do ${store} (jednorazowo, kolejne wersje programu użyją tych plików)…`);
    if (lean) fs.writeFileSync(path.join(store, "package.json"), lean);
    else fs.copyFileSync(pkg, path.join(store, "package.json"));
    if (exists(lockFile) && lean) fs.copyFileSync(lockFile, path.join(store, "package-lock.json"));
    if (!npmInstall(store)) {
      console.error(`[${t.name}] BŁĄD instalacji zależności.`);
      failed = true;
      continue;
    }
    fs.writeFileSync(stamp, wanted);
  } else {
    console.log(`[${t.name}] zależności już zainstalowane w systemie (${store}) – pomijam instalację.`);
  }

  // dowiązanie projekt/node_modules -> składowisko
  try {
    if (isLink(nm)) {
      if (path.resolve(path.dirname(nm), fs.readlinkSync(nm)) !== path.resolve(storeNm)) {
        fs.rmSync(nm, { recursive: true, force: true });
        fs.symlinkSync(storeNm, nm, "junction");
      }
    } else if (exists(nm)) {
      // zwykły folder node_modules w projekcie – zostaje (działa jak dotąd); nie kasujemy cudzych plików
      console.log(`[${t.name}] w projekcie jest własny node_modules – zostawiam go (usuń folder, aby użyć wspólnych plików z systemu).`);
    } else {
      fs.symlinkSync(storeNm, nm, "junction");
    }
  } catch (e) {
    console.log(`[${t.name}] nie udało się utworzyć dowiązania (${e.message}) – instaluję zwykłe node_modules w projekcie.`);
    if (!npmInstall(t.dir)) failed = true;
  }
  if (!exists(path.join(nm, t.probe))) {
    console.log(`[${t.name}] brak ${t.probe} w node_modules – instaluję zwykłe node_modules w projekcie.`);
    try {
      if (isLink(nm)) fs.rmSync(nm, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    if (!npmInstall(t.dir)) failed = true;
  }
}
status();
process.exit(failed ? 1 : 0);
