// Szybka kontrola przed uruchomieniem / budowaniem (wołana z plików .bat). NIGDY nie przerywa pracy (zawsze kod 0) –
// tylko wypisuje ostrzeżenia, żeby było widać, co jest nie tak (zamiast okna, które znika albo milczy).
//   - wersja programu (PdfForge N) i wersja Node.js,
//   - zbyt długa ścieżka projektu (wersja 19 miała folder „complete-project-and-feature-updates” – Windows / electron-builder
//     mają limit ok. 260 znaków; krótka nazwa PdfForge20 usuwa problem),
//   - znaki specjalne w ścieżce ( ) & ^ % ! – psują pliki .bat,
//   - Node.js starszy niż wymagany przez zależności (pdfjs-dist 6 wymaga Node >= 22.13 lub >= 24 tylko do instalacji).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const major = String(pkg.version).split(".")[0];
const warn = [];

if (root.length > 80) {
  warn.push(`Ścieżka projektu ma ${root.length} znaków. Skróć nazwę folderu (zalecane: PdfForge${major}) lub przenieś go bliżej korzenia dysku, np. C:\\PdfForge${major}.`);
}
if (/[()&^%!]/.test(root)) {
  warn.push("W ścieżce projektu są znaki ( ) & ^ % ! – pliki .bat mogą działać błędnie. Zmień nazwę folderu, np. na PdfForge" + major + ".");
}
const nodeMajor = Number(process.versions.node.split(".")[0]);
const nodeMinor = Number(process.versions.node.split(".")[1]);
if (nodeMajor < 20 || (nodeMajor === 22 && nodeMinor < 13)) {
  warn.push(`Node.js ${process.versions.node} jest stary. Zalecany Node.js LTS 22.13+ lub 24+ (https://nodejs.org).`);
}

console.log(`PdfForge ${major} | Node.js ${process.versions.node} | folder: ${root}`);
for (const w of warn) console.log("  [uwaga] " + w);
process.exit(0);
