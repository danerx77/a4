// Odtwarza WZORZEC ikony PdfForge (desktop/icon-master/icon.png, icon.ico, icon.sha256) z danych w scripts/icon-data.mjs.
// Od wersji 21 nie rysujemy już „zastępczej” ikony – używana jest oryginalna ikona z wersji 12/16/17
// (czerwona zaokrąglona kartka z białą literą P i niebieskim ołówkiem). Czysty Node.js, bez zależności.
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { ICON_PNG_B64, ICON_ICO_B64 } from "./icon-data.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function writeMaster() {
  const dir = path.join(root, "desktop", "icon-master");
  fs.mkdirSync(dir, { recursive: true });
  const files = { "icon.ico": Buffer.from(ICON_ICO_B64, "base64"), "icon.png": Buffer.from(ICON_PNG_B64, "base64") };
  let sums = "";
  for (const [name, buf] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), buf);
    sums += crypto.createHash("sha256").update(buf).digest("hex") + "  " + name + "\n";
  }
  fs.writeFileSync(path.join(dir, "icon.sha256"), sums);
  return dir;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log("[ikona] zapisano wzorzec w " + writeMaster());
}
