// Wspólne "składowisko" zależności w SYSTEMIE – instalacja raz, budowanie z plików systemowych.
//
// Problem: w każdej nowej kopii projektu (a4/15, a4/16 …) npm instalował ~450 pakietów od nowa (3 minuty) i pobierał Electrona.
// Rozwiązanie: node_modules leżą w  %LOCALAPPDATA%\PdfCraft\toolchain\{app,desktop}  (poza projektem), a w projekcie powstają
// tylko dowiązania (junction – nie wymagają praw administratora). Instalacja odbywa się tylko wtedy, gdy zmieni się
// package.json (porównywany jest skrót). Kolejne budowania trwają kilkadziesiąt sekund.
//
// Użycie:  node scripts/toolchain.mjs            (podłącz node_modules dla aplikacji i desktop)
//          node scripts/toolchain.mjs app        (tylko aplikacja)
//          node scripts/toolchain.mjs desktop    (tylko Electron / electron-builder)
//          node scripts/toolchain.mjs --local    (zwykłe node_modules w projekcie, bez wspólnego składowiska)
//          node scripts/toolchain.mjs --status   (pokaż stan)
// Zmienna PDFCRAFT_HOME zmienia folder składowiska (domyślnie %LOCALAPPDATA%\PdfCraft, na innych systemach ~/.pdfcraft).
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.PDFCRAFT_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "PdfCraft") : path.join(os.homedir(), ".pdfcraft"));
const tcRoot = path.join(home, "toolchain");
const args = process.argv.slice(2);
const local = args.includes("--local") || process.env.PDFCRAFT_LOCAL_MODULES === "1";
const which = args.filter((a) => !a.startsWith("--"));
const targets = [
  { name: "app", dir: root, probe: path.join("vite", "bin", "vite.js") },
  { name: "desktop", dir: path.join(root, "desktop"), probe: path.join("electron-builder", "cli.js") },
].filter((t) => !which.length || which.includes(t.name));

const hash = (f) => (fs.existsSync(f) ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") : "none");
const isLink = (p) => {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const exists = (p) => fs.existsSync(p);

function npmInstall(cwd) {
  const cache = path.join(home, "cache", "npm");
  fs.mkdirSync(cache, { recursive: true });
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
  fs.mkdirSync(store, { recursive: true });
  const stamp = path.join(store, ".package.sha256");
  const wanted = hash(pkg);
  const have = exists(stamp) ? fs.readFileSync(stamp, "utf8").trim() : "";

  if (have !== wanted || !exists(path.join(storeNm, t.probe))) {
    console.log(`[${t.name}] pierwsza instalacja / zmiana package.json – instaluję do ${store} (jednorazowo, kolejne wersje programu użyją tych plików)…`);
    fs.copyFileSync(pkg, path.join(store, "package.json"));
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
