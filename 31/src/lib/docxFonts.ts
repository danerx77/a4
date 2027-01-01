/* Czcionki silnika Word → PDF (`docxLayout.ts`).
 * Metrycznie zgodne zamienniki czcionek Worda: Carlito = Calibri, Caladea = Cambria, Arimo = Arial, Tinos = Times New Roman, Cousine = Courier New.
 * Dzięki temu łamanie wierszy i liczba stron są takie same jak w Wordzie (poprzedni silnik używał Arimo zamiast Calibri – tekst był szerszy
 * i dokument 2-stronicowy zajmował 4 strony). Czcionki są ładowane leniwie (tylko używane warianty) przez wstrzykiwany `FontBytesLoader`,
 * więc ten plik działa też w Node (testy) – loader przeglądarkowy leży w `docxFontsVite.ts`. */
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont } from "pdf-lib";

export type FamKey = "arimo" | "tinos" | "cousine" | "carlito" | "caladea" | "dejavu";
/** podzbiory Fontsource: podstawowy łaciński, rozszerzony (polskie znaki), „extra” (symbole ● ○ ✓ →), greka, cyrylica */
export type FontKind = "latin" | "ext" | "extra" | "greek" | "cyrillic";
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

interface Part {
  font: PDFFont;
  set: Set<number>;
}

/** jeden wariant (rodzina + pogrubienie + kursywa): podzbiór łaciński + kolejne (na żądanie) + czcionka zapasowa */
export class Face {
  latin!: PDFFont;
  metrics: FaceMetrics = { asc: 0.905, desc: 0.212, gap: 0.033 };
  private parts: Part[] = [];
  /** podzbiory jeszcze niezaładowane – w kolejności próbowania */
  private pending: [FamKey, FontKind, boolean, boolean][] = [];

  private widthCache = new Map<string, number>();

  constructor(
    private pdf: PDFDocument,
    private loader: FontBytesLoader,
    readonly fam: FamKey,
    readonly bold: boolean,
    readonly italic: boolean,
  ) {}

  async init() {
    this.pdf.registerFontkit(fontkit);
    const bytes = new Uint8Array(await this.loader(this.fam, this.bold, this.italic, "latin"));
    this.latin = await this.pdf.embedFont(bytes, { subset: true, features: NO_LIGA });
    this.parts = [{ font: this.latin, set: new Set(this.latin.getCharacterSet()) }];
    const own: FontKind[] = this.fam === "carlito" || this.fam === "caladea" ? ["ext", "extra", "greek", "cyrillic"] : ["ext"];
    this.pending = [
      ...own.map((k): [FamKey, FontKind, boolean, boolean] => [this.fam, k, this.bold, this.italic]),
      // czcionka zapasowa dla znaków, których nie ma żaden z podzbiorów (● ○ ✓ →, greka, cyrylica…)
      ...(["extra", "latin", "ext", "greek", "cyrillic"] as FontKind[]).map((k): [FamKey, FontKind, boolean, boolean] => ["dejavu", k, false, false]),
    ];
    try {
      const f = (fontkit as unknown as { create: (b: Uint8Array) => { ascent: number; descent: number; lineGap: number; unitsPerEm: number } }).create(bytes);
      const u = f.unitsPerEm || 1000;
      this.metrics = { asc: f.ascent / u, desc: Math.abs(f.descent) / u, gap: Math.max(0, f.lineGap) / u };
    } catch {
      /* zostają metryki domyślne */
    }
  }

  private find(cp: number): Part | undefined {
    return this.parts.find((p) => p.set.has(cp));
  }

  /** dołącza kolejne podzbiory, dopóki tekst zawiera znaki spoza już załadowanych */
  async ensure(text: string) {
    for (const ch of Array.from(clean(text))) {
      const cp = ch.codePointAt(0)!;
      if (cp >= 0xf000 && cp <= 0xf0ff) continue;
      while (!this.find(cp) && this.pending.length) {
        const [fam, kind, bold, italic] = this.pending.shift()!;
        try {
          const bytes = new Uint8Array(await this.loader(fam, bold, italic, kind));
          const font = await this.pdf.embedFont(bytes, { subset: true, features: NO_LIGA });
          this.parts.push({ font, set: new Set(font.getCharacterSet()) });
        } catch {
          /* brak tego podzbioru – próbujemy następny */
        }
      }
    }
  }

  runs(text: string): { font: PDFFont; str: string }[] {
    const out: { font: PDFFont; str: string }[] = [];
    for (const ch of Array.from(clean(text))) {
      const cp = ch.codePointAt(0)!;
      let c = ch;
      let part = this.find(cp);
      if (!part) {
        // znaki z czcionek symboli (Wingdings) → punktor; twardy łącznik i minus → łącznik
        c = cp >= 0xf000 && cp <= 0xf0ff ? "\u2022" : cp === 0x2011 || cp === 0x2212 ? "-" : cp === 0x00a0 || /\s/.test(ch) ? " " : "?";
        part = this.find(c.codePointAt(0)!) ?? this.parts[0];
        if (!part.set.has(c.codePointAt(0)!)) c = " ";
      }
      const last = out[out.length - 1];
      if (last && last.font === part.font) last.str += c;
      else out.push({ font: part.font, str: c });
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
          // brak plików czcionek: zamiennik zamiast zepsucia całej konwersji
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
