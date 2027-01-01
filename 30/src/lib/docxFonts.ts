/* Czcionki silnika Word → PDF (`docxLayout.ts`).
 * Metrycznie zgodne zamienniki czcionek Worda: Carlito = Calibri, Caladea = Cambria, Arimo = Arial, Tinos = Times New Roman, Cousine = Courier New.
 * Dzięki temu łamanie wierszy i liczba stron są takie same jak w Wordzie (poprzedni silnik używał Arimo zamiast Calibri – tekst był szerszy
 * i dokument 2-stronicowy zajmował 4 strony). Czcionki są ładowane leniwie (tylko używane warianty) przez wstrzykiwany `FontBytesLoader`,
 * więc ten plik działa też w Node (testy) – loader przeglądarkowy leży w `docxFontsVite.ts`. */
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont } from "pdf-lib";

export type FamKey = "arimo" | "tinos" | "cousine" | "carlito" | "caladea" | "dejavu";
export type FontKind = "latin" | "ext";
export type FontBytesLoader = (fam: FamKey, bold: boolean, italic: boolean, kind: FontKind) => Promise<ArrayBuffer | Uint8Array>;

export interface FontChoice {
  fam: FamKey;
  /** współczynnik szerokości względem czcionki zastępczej (np. Arial Narrow = 0.82) */
  scale: number;
}

const RULES: [RegExp, FamKey, number][] = [
  [/arial\s*narrow|helvetica\s*narrow|liberation\s*sans\s*narrow/i, "arimo", 0.82],
  [/verdana/i, "arimo", 1.1],
  [/tahoma|segoe|trebuchet|lucida\s*sans|century\s*gothic|gill|franklin|myriad|open\s*sans|roboto|noto\s*sans|source\s*sans/i, "arimo", 1],
  [/calibri|carlito|candara|corbel/i, "carlito", 1],
  [/aptos/i, "carlito", 1.05],
  [/cambria|caladea/i, "caladea", 1],
  [/consolas|lucida\s*console|courier|cousine|monospace|menlo|monaco/i, "cousine", 1],
  [/georgia/i, "tinos", 1.07],
  [/garamond/i, "tinos", 0.93],
  [/times|tinos|palatino|book\s*antiqua|bookman|century(?!\s*gothic)|constantia|baskerville|serif|minion|liberation\s*serif/i, "tinos", 1],
  [/arial|helvetica|arimo|liberation\s*sans|sans/i, "arimo", 1],
];

/** nazwa czcionki z dokumentu → rodzina zastępcza + współczynnik szerokości */
export function chooseFont(name: string | undefined): FontChoice {
  const n = (name ?? "").trim();
  if (!n) return { fam: "carlito", scale: 1 };
  for (const [re, fam, scale] of RULES) if (re.test(n)) return { fam, scale };
  return { fam: "arimo", scale: 1 };
}

export interface FaceMetrics {
  asc: number;
  desc: number;
  gap: number;
}

/** ligatury wyłączone – szerokości w Wordzie liczone są bez nich, a część ligatur (np. „ti” w Carlito) nie rysuje się w podzbiorach */
const NO_LIGA = { liga: false, clig: false, dlig: false, hlig: false, calt: false };

const clean = (s: string) => s.replace(/[\u200b\u200c\u200d\u200e\u200f\ufeff\u00ad\u2060]/g, "").replace(/[\u2028\u2029]/g, " ");

/** jeden wariant (rodzina + pogrubienie + kursywa): podzbiór łaciński + (na żądanie) rozszerzony */
export class Face {
  latin!: PDFFont;
  ext: PDFFont | null = null;
  metrics: FaceMetrics = { asc: 0.905, desc: 0.212, gap: 0.033 };
  private latinSet = new Set<number>();
  private extSet = new Set<number>();
  private extTried = false;
  private widthCache = new Map<string, number>();

  constructor(
    private pdf: PDFDocument,
    private loader: FontBytesLoader,
    readonly fam: FamKey,
    readonly bold: boolean,
    readonly italic: boolean,
  ) {}

  /** pełne pliki TTF (Carlito / Caladea / DejaVu) i podzbiory WOFF – fontkit osadza tylko użyte znaki */
  private get canSubset() {
    return true;
  }

  /** czcionka zapasowa dla znaków, których nie ma żaden z podzbiorów (● ○ ✓ →, greka, cyrylica…) */
  private fallback: PDFFont | null = null;
  private fallbackSet = new Set<number>();
  private fallbackTried = false;

  async init() {
    this.pdf.registerFontkit(fontkit);
    const bytes = new Uint8Array(await this.loader(this.fam, this.bold, this.italic, "latin"));
    this.latin = await this.pdf.embedFont(bytes, { subset: this.canSubset, features: NO_LIGA });
    this.latinSet = new Set(this.latin.getCharacterSet());
    try {
      const f = (fontkit as unknown as { create: (b: Uint8Array) => { ascent: number; descent: number; lineGap: number; unitsPerEm: number } }).create(bytes);
      const u = f.unitsPerEm || 1000;
      this.metrics = { asc: f.ascent / u, desc: Math.abs(f.descent) / u, gap: Math.max(0, f.lineGap) / u };
    } catch {
      /* zostają metryki domyślne */
    }
  }

  private async load(fam: FamKey, kind: FontKind, bold = this.bold, italic = this.italic): Promise<PDFFont | null> {
    try {
      const bytes = new Uint8Array(await this.loader(fam, bold, italic, kind));
      return await this.pdf.embedFont(bytes, { subset: this.canSubset, features: NO_LIGA });
    } catch {
      return null;
    }
  }

  /** dołącza podzbiór rozszerzony i (na żądanie) czcionkę zapasową, gdy tekst zawiera znaki spoza podstawowego */
  async ensure(text: string) {
    for (const ch of Array.from(clean(text))) {
      const cp = ch.codePointAt(0)!;
      if (this.latinSet.has(cp) || this.extSet.has(cp) || this.fallbackSet.has(cp)) continue;
      if (!this.extTried && this.fam !== "carlito" && this.fam !== "caladea" && this.fam !== "dejavu") {
        this.extTried = true;
        this.ext = await this.load(this.fam, "ext");
        if (this.ext) this.extSet = new Set(this.ext.getCharacterSet());
        if (this.extSet.has(cp)) continue;
      }
      if (!this.fallbackTried) {
        this.fallbackTried = true;
        this.fallback = await this.load("dejavu", "latin", false, false);
        if (this.fallback) this.fallbackSet = new Set(this.fallback.getCharacterSet());
      }
    }
  }

  runs(text: string): { font: PDFFont; str: string }[] {
    const out: { font: PDFFont; str: string }[] = [];
    for (const ch of Array.from(clean(text))) {
      const cp = ch.codePointAt(0)!;
      let font = this.latin;
      let c = ch;
      if (this.latinSet.has(cp)) font = this.latin;
      else if (this.ext && this.extSet.has(cp)) font = this.ext;
      else if (cp >= 0xf000 && cp <= 0xf0ff) {
        c = "\u2022";
      } else if (this.fallback && this.fallbackSet.has(cp)) font = this.fallback;
      else if (cp === 0x2011 || cp === 0x2212) c = "-";
      else c = "?";
      if (font === this.latin && !this.latinSet.has(c.codePointAt(0)!)) c = " ";
      const last = out[out.length - 1];
      if (last && last.font === font) last.str += c;
      else out.push({ font, str: c });
    }
    return out;
  }

  width(text: string, size: number): number {
    const key = `${size}|${text}`;
    const hit = this.widthCache.get(key);
    if (hit !== undefined) return hit;
    let w = 0;
    for (const r of this.runs(text)) w += r.font.widthOfTextAtSize(r.str, size);
    if (this.widthCache.size > 20000) this.widthCache.clear();
    this.widthCache.set(key, w);
    return w;
  }

  /** naturalna wysokość wiersza (jak w Wordzie: ascent + descent + lineGap czcionki) */
  lineHeight(size: number) {
    return (this.metrics.asc + this.metrics.desc + this.metrics.gap) * size;
  }
}

/** pula wariantów czcionek jednego dokumentu PDF */
export class FontPool {
  private faces = new Map<string, Promise<Face>>();
  /** rodziny, których plików zabrakło (użyto zamiennika) */
  readonly missing = new Set<FamKey>();
  constructor(
    readonly pdf: PDFDocument,
    private loader: FontBytesLoader,
  ) {}

  face(fam: FamKey, bold: boolean, italic: boolean): Promise<Face> {
    const key = `${fam}${bold ? "b" : ""}${italic ? "i" : ""}`;
    let p = this.faces.get(key);
    if (!p) {
      p = (async () => {
        const f = new Face(this.pdf, this.loader, fam, bold, italic);
        try {
          await f.init();
          return f;
        } catch (e) {
          // brak plików czcionek (np. niewgrany folder src/fonts): zamiennik zamiast zepsucia całej konwersji
          const alt: FamKey | null = fam === "carlito" ? "arimo" : fam === "caladea" ? "tinos" : null;
          if (!alt) throw e;
          this.missing.add(fam);
          const g = new Face(this.pdf, this.loader, alt, bold, italic);
          await g.init();
          return g;
        }
      })();
      this.faces.set(key, p);
    }
    return p;
  }
}
