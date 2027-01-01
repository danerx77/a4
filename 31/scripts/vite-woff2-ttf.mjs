/* Wtyczka Vite: `plik.woff2?ttf` → data URL z czcionką TTF.
 * Carlito (= Calibri), Caladea (= Cambria) i DejaVu są w npm tylko jako WOFF2, którego nie da się osadzić w PDF.
 * Rozpakowujemy je w czasie budowania – w repozytorium nie muszą leżeć żadne pliki binarne (dawny folder src/fonts
 * ginął przy wysyłaniu na GitHuba i Word → PDF pokazywał „?” zamiast punktorów). */
import { readFile } from "node:fs/promises";
import wawoff from "wawoff2";

export default function woff2Ttf() {
  return {
    name: "pdfforge-woff2-ttf",
    enforce: "pre",
    async load(id) {
      if (!id.endsWith(".woff2?ttf")) return null;
      const ttf = await wawoff.decompress(await readFile(id.slice(0, -"?ttf".length)));
      return `export default "data:font/ttf;base64,${Buffer.from(ttf).toString("base64")}";`;
    },
  };
}
