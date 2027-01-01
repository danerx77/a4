/* Loader czcionek silnika Word → PDF dla Vite / Electrona: czcionki są wbudowane w jedyny plik `dist/index.html`
 * (data URL), ładowane leniwie – tylko te warianty i podzbiory, które faktycznie występują w dokumencie.
 * Arimo / Tinos / Cousine pochodzą z Fontsource (WOFF). Carlito (= Calibri), Caladea (= Cambria) i DejaVu (symbole)
 * są w Fontsource tylko jako WOFF2 – wtyczka `scripts/vite-woff2-ttf.mjs` zamienia je na TTF przy budowaniu. */
import type { FamKey, FontBytesLoader, FontKind } from "./docxFonts";

const woff = import.meta.glob("/node_modules/@fontsource/{arimo,tinos,cousine}/files/*-{latin,latin-ext}-{400,700}-{normal,italic}.woff", {
  query: "?inline",
  import: "default",
}) as Record<string, () => Promise<string>>;
const ttf = import.meta.glob(
  [
    "/node_modules/@fontsource/{carlito,caladea}/files/*-{latin,latin-ext,extra,greek,cyrillic}-{400,700}-{normal,italic}.woff2",
    "/node_modules/@fontsource/dejavu-sans/files/dejavu-sans-{latin,latin-ext,extra,greek,cyrillic}-400-normal.woff2",
  ],
  { query: "?ttf", import: "default" },
) as Record<string, () => Promise<string>>;

const cache = new Map<string, Promise<ArrayBuffer>>();

export const viteFontLoader: FontBytesLoader = (fam: FamKey, bold: boolean, italic: boolean, kind: FontKind) => {
  const pkg = fam === "dejavu" ? "dejavu-sans" : fam;
  const subset = kind === "ext" ? "latin-ext" : kind;
  const name = `${pkg}-${subset}-${bold ? 700 : 400}-${italic ? "italic" : "normal"}`;
  let p = cache.get(name);
  if (!p) {
    const dir = `/node_modules/@fontsource/${pkg}/files`;
    const loader = ttf[`${dir}/${name}.woff2`] ?? woff[`${dir}/${name}.woff`];
    if (!loader) return Promise.reject(new Error(`Brak czcionki ${name}`));
    p = loader()
      .then((url) => fetch(url))
      .then((r) => r.arrayBuffer());
    cache.set(name, p);
  }
  return p;
};
