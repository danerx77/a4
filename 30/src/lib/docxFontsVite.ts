/* Loader czcionek silnika Word → PDF dla Vite / Electrona: czcionki są wbudowane w jedyny plik `dist/index.html`
 * (import `?inline` → data URL), ładowane leniwie – tylko te warianty, które faktycznie występują w dokumencie.
 * Arimo / Tinos / Cousine pochodzą z Fontsource (WOFF); Carlito (= Calibri) i Caladea (= Cambria) leżą w `src/fonts/*.ttf`
 * (przekonwertowane z WOFF2 Fontsource – podzbiory WOFF2 nie dają się osadzać w PDF przez fontkit, TTF działa). */
import type { FamKey, FontBytesLoader, FontKind } from "./docxFonts";

const woff = import.meta.glob("/node_modules/@fontsource/{arimo,tinos,cousine}/files/*-{latin,latin-ext}-{400,700}-{normal,italic}.woff", {
  query: "?inline",
  import: "default",
}) as Record<string, () => Promise<string>>;
const ttf = import.meta.glob("/src/fonts/*.ttf", { query: "?inline", import: "default" }) as Record<string, () => Promise<string>>;

const cache = new Map<string, Promise<ArrayBuffer>>();

export const viteFontLoader: FontBytesLoader = (fam: FamKey, bold: boolean, italic: boolean, kind: FontKind) => {
  const name = `${fam}-${kind === "ext" ? "latin-ext" : "latin"}-${bold ? 700 : 400}-${italic ? "italic" : "normal"}`;
  let p = cache.get(name);
  if (!p) {
    const loader = fam === "carlito" || fam === "caladea" || fam === "dejavu" ? ttf[`/src/fonts/${name}.ttf`] : woff[`/node_modules/@fontsource/${fam}/files/${name}.woff`];
    if (!loader) return Promise.reject(new Error(`Brak czcionki ${name}`));
    p = loader()
      .then((url) => fetch(url))
      .then((r) => r.arrayBuffer());
    cache.set(name, p);
  }
  return p;
};
