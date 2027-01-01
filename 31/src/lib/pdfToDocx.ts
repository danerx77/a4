/* PDF → Word (.docx) – silnik zachowujący układ.
 * Wejście: `extractPage` (tekst z prawdziwymi czcionkami i kolorami, obrazy, linie, wypełnienia).
 * Wyjście: dokument OOXML pisany bezpośrednio (JSZip):
 *   • każda strona PDF = sekcja o tym samym rozmiarze i marginesach,
 *   • akapity z wyrównaniem, wcięciami, tabulatorami i interlinią jak w oryginale (tekst pozostaje tekstem),
 *   • tabele z ramek (szerokości kolumn, scalone komórki, obramowania, cieniowanie),
 *   • kolumny → tabela układu bez ramek,
 *   • zdjęcia i logotypy jako obrazy w tych samych miejscach (można je zaznaczyć i przesuwać),
 *   • linie i tła jako kształty, podkreślenia / przekreślenia / zakreślenia jako format tekstu, łącza WWW.
 * Nie używa DOM – działa także w Node (testy). */
import JSZip from "jszip";
import { encodeImage, extractPage, imagePixels, type Box, type Chunk, type Fill, type HLine, type PageContent, type VLine } from "./pdfExtract";

export interface PdfToDocxOptions {
  /** numery stron (1-based) */
  pages: number[];
  title: string;
  /** "exact" – łamanie wierszy jak w PDF (domyślnie); "flow" – akapity ciągłe, wygodniejsze do przepisywania */
  mode?: "exact" | "flow";
  /** szerokość tekstu w pt czcionką zainstalowaną w systemie; null = czcionka niedostępna */
  measure?: (text: string, font: string, bold: boolean, italic: boolean, size: number) => number | null;
  /** zrzut fragmentu strony do PNG (wykresy i logotypy wektorowe) – tylko przeglądarka */
  renderRegion?: (pageNo: number, box: Box) => Promise<Uint8Array | null>;
  onProgress?: (msg: string) => void;
}

export interface PdfToDocxResult {
  bytes: Uint8Array;
  pages: number;
  paragraphs: number;
  tables: number;
  images: number;
  /** strony bez warstwy tekstowej (skany) */
  scanned: number[];
}

/* ------------------------------------------------------------------ */
/* pomocnicze                                                          */
/* ------------------------------------------------------------------ */

const tw = (pt: number) => Math.round(pt * 20);
const emu = (pt: number) => Math.round(pt * 12700);
const esc = (s: string) =>
  s
    // znaki niedozwolone w XML 1.0 oraz samotne surogaty
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
const isWhite = (c: string) => parseInt(c.slice(0, 2), 16) > 246 && parseInt(c.slice(2, 4), 16) > 246 && parseInt(c.slice(4, 6), 16) > 246;

interface TChunk extends Chunk {
  underline?: boolean;
  strike?: boolean;
  shade?: string;
  vert?: "superscript" | "subscript";
  link?: string;
}

interface Seg {
  x: number;
  x2: number;
  chunks: TChunk[];
}

interface Row {
  base: number;
  size: number;
  x: number;
  x2: number;
  segs: Seg[];
}

interface Cell {
  r: number;
  c: number;
  rs: number;
  cs: number;
  chunks: TChunk[];
  fill?: string;
}

interface Grid {
  xs: number[];
  ys: number[];
  cells: Cell[];
  h: HLine[];
  v: VLine[];
}

/* ------------------------------------------------------------------ */
/* tabele z linii                                                      */
/* ------------------------------------------------------------------ */

function cluster(values: number[], tol: number): number[] {
  const s = [...values].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const v of s) {
    const g = groups[groups.length - 1];
    if (g && v - g[g.length - 1] <= tol) g.push(v);
    else groups.push([v]);
  }
  return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

/** Scala nakładające się odcinki. Pasek z PDF to często wypełniony i obrysowany prostokąt (3 linie: obrys, środek, obrys) –
 *  wynik ma mieć pełną grubość całości, a nie grubość przypadkowo pierwszej linii. */
function mergeLines<T extends { width: number; color: string }>(lines: T[], pos: (l: T) => number, from: (l: T) => number, to: (l: T) => number, make: (l: T, a: number, b: number, at: number, width: number) => T): T[] {
  const s = [...lines].sort((a, b) => pos(a) - a.width / 2 - (pos(b) - b.width / 2) || from(a) - from(b));
  const out: T[] = [];
  for (const l of s) {
    let merged = false;
    for (let i = out.length - 1; i >= 0; i--) {
      const p = out[i];
      const pLo = pos(p) - p.width / 2;
      const pHi = pos(p) + p.width / 2;
      const lo = pos(l) - l.width / 2;
      if (lo - pHi > 0.8 || l.color !== p.color) continue;
      const overlap = Math.min(to(l), to(p)) - Math.max(from(l), from(p));
      // równe odcinki (ten sam pasek) albo przedłużenie tej samej linii
      if (overlap >= -1.6) {
        const y1 = Math.min(pLo, lo);
        const y2 = Math.max(pHi, pos(l) + l.width / 2);
        out[i] = make(p, Math.min(from(p), from(l)), Math.max(to(p), to(l)), (y1 + y2) / 2, y2 - y1);
        merged = true;
        break;
      }
    }
    if (!merged) out.push(l);
  }
  return out;
}

function findGrids(h: HLine[], v: VLine[]): { grids: Grid[]; usedH: Set<HLine>; usedV: Set<VLine> } {
  const n = h.length + v.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  h.forEach((a, i) =>
    v.forEach((b, j) => {
      if (b.x >= a.x1 - 2.5 && b.x <= a.x2 + 2.5 && a.y >= b.y1 - 2.5 && a.y <= b.y2 + 2.5) parent[find(i)] = find(h.length + j);
    }),
  );
  const comps = new Map<number, { h: HLine[]; v: VLine[] }>();
  h.forEach((l, i) => {
    const k = find(i);
    if (!comps.has(k)) comps.set(k, { h: [], v: [] });
    comps.get(k)!.h.push(l);
  });
  v.forEach((l, j) => {
    const k = find(h.length + j);
    if (!comps.has(k)) comps.set(k, { h: [], v: [] });
    comps.get(k)!.v.push(l);
  });
  const grids: Grid[] = [];
  const usedH = new Set<HLine>();
  const usedV = new Set<VLine>();
  for (const c of comps.values()) {
    if (c.h.length < 2 || c.v.length < 1) continue;
    const xs = cluster([...c.v.map((l) => l.x), Math.min(...c.h.map((l) => l.x1)), Math.max(...c.h.map((l) => l.x2))], 3);
    const ys = cluster(
      c.h.map((l) => l.y),
      3,
    );
    if (xs.length < 2 || ys.length < 2 || xs[xs.length - 1] - xs[0] < 20 || ys[ys.length - 1] - ys[0] < 8) continue;
    if (xs.length > 40 || ys.length > 200) continue;
    const vAt = (x: number, y: number) => c.v.some((l) => Math.abs(l.x - x) < 3.2 && l.y1 <= y + 1 && l.y2 >= y - 1);
    const hAt = (y: number, x: number) => c.h.some((l) => Math.abs(l.y - y) < 3.2 && l.x1 <= x + 1 && l.x2 >= x - 1);
    const R = ys.length - 1;
    const C = xs.length - 1;
    const taken = Array.from({ length: R }, () => new Array<boolean>(C).fill(false));
    const cells: Cell[] = [];
    for (let r = 0; r < R; r++)
      for (let col = 0; col < C; col++) {
        if (taken[r][col]) continue;
        let cs = 1;
        const ym = (ys[r] + ys[r + 1]) / 2;
        while (col + cs < C && !taken[r][col + cs] && !vAt(xs[col + cs], ym)) cs++;
        let rs = 1;
        while (r + rs < R) {
          const open = Array.from({ length: cs }, (_, k) => (xs[col + k] + xs[col + k + 1]) / 2).every((xm) => !hAt(ys[r + rs], xm));
          const free = Array.from({ length: cs }, (_, k) => !taken[r + rs][col + k]).every(Boolean);
          const y2 = (ys[r + rs] + ys[r + rs + 1]) / 2;
          const inner = Array.from({ length: cs - 1 }, (_, k) => xs[col + k + 1]).some((x) => vAt(x, y2));
          if (!open || !free || inner) break;
          rs++;
        }
        for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) taken[r + a][col + b] = true;
        cells.push({ r, c: col, rs, cs, chunks: [] });
      }
    grids.push({ xs, ys, cells, h: c.h, v: c.v });
    c.h.forEach((l) => usedH.add(l));
    c.v.forEach((l) => usedV.add(l));
  }
  return { grids, usedH, usedV };
}

/* ------------------------------------------------------------------ */
/* wiersze                                                             */
/* ------------------------------------------------------------------ */

const LIST_MARK = /^([•·▪■●○◦▸►–—*✓✔➢-]|\d{1,3}[.)]|[a-zA-Z][.)])$/;

/** znaki z czcionek symboli (Wingdings, Symbol, OpenSymbol – obszar prywatny) → zwykłe znaki Unicode */
const SYMBOLS: Record<number, string> = { 0xf0b7: "•", 0xf0a7: "▪", 0xf0d8: "➢", 0xf0fc: "✓", 0xf076: "❖", 0xf0e0: "→", 0xf06f: "○", 0xf06e: "■", 0xf071: "❑", 0xe000: "•", 0xe00a: "▪", 0xe00c: "○" };
function fixSymbols(c: TChunk): TChunk {
  const symbolFont = /symbol|wingding|webding|dingbat/i.test(c.font);
  if (!symbolFont && !/[\uE000-\uF8FF]/.test(c.text)) return c;
  const text = c.text.replace(/[\uE000-\uF8FF]/g, (ch) => SYMBOLS[ch.charCodeAt(0)] ?? "•");
  return { ...c, text, font: symbolFont && text !== c.text ? "Calibri" : c.font };
}

function makeRows(chunks: TChunk[]): Row[] {
  const sorted = [...chunks].sort((a, b) => b.size - a.size || a.base - b.base);
  const groups: { base: number; size: number; list: TChunk[] }[] = [];
  for (const c of sorted) {
    let g = groups.find((g) => Math.abs(g.base - c.base) < Math.max(1.2, Math.min(g.size, c.size) * 0.3));
    if (!g && c.size < 20) {
      // indeks górny / dolny: mniejsza czcionka tuż obok większej
      g = groups.find((g) => c.size < g.size * 0.8 && Math.abs(g.base - c.base) < g.size * 0.55 && g.list.some((o) => Math.abs(o.x + o.w - c.x) < g.size * 0.4 || Math.abs(c.x + c.w - o.x) < g.size * 0.4));
      if (g) c.vert = c.base < g.base ? "superscript" : "subscript";
    }
    if (g) g.list.push(c);
    else groups.push({ base: c.base, size: c.size, list: [c] });
  }
  return groups
    .sort((a, b) => a.base - b.base)
    .map((g) => {
      const list = g.list.sort((a, b) => a.x - b.x);
      const segs: Seg[] = [];
      for (const c of list) {
        const last = segs[segs.length - 1];
        const gap = last ? c.x - last.x2 : Infinity;
        const marker = !!last && segs.length === 1 && last.chunks.length === 1 && LIST_MARK.test(last.chunks[0].text.trim()) && gap > g.size * 0.45;
        const bulletColumn = !!last && /^[•●▪■○◦▸►➢✓✔]/.test(c.text.trimStart()) && gap > g.size * 0.25;
        if (last && !marker && !bulletColumn && gap < Math.max(g.size * 1.25, 8)) {
          const prev = last.chunks[last.chunks.length - 1];
          if (gap > g.size * 0.16 && !prev.text.endsWith(" ") && !c.text.startsWith(" ")) prev.text += " ";
          last.chunks.push(c);
          last.x2 = Math.max(last.x2, c.x + c.w);
        } else segs.push({ x: c.x, x2: c.x + c.w, chunks: [c] });
      }
      return { base: g.base, size: g.size, segs, x: segs[0].x, x2: Math.max(...segs.map((s) => s.x2)) };
    });
}

/* ------------------------------------------------------------------ */
/* bloki i kolumny                                                     */
/* ------------------------------------------------------------------ */

type Node = { t: "rows"; rows: Row[]; y: number } | { t: "grid"; grid: Grid; y: number } | { t: "cols"; split: number; left: Node[]; right: Node[]; y: number };

interface Item {
  x: number;
  x2: number;
  top: number;
  bottom: number;
  chunk?: TChunk;
  grid?: Grid;
}

function layoutItems(items: Item[], depth: number): Node[] {
  if (!items.length) return [];
  const flat = (): Node[] => {
    const out: Node[] = [];
    const grids = items.filter((i) => i.grid).sort((a, b) => a.top - b.top);
    let chunks = items.filter((i) => i.chunk).map((i) => i.chunk!);
    for (const g of grids) {
      const above = chunks.filter((c) => c.base < g.top + 2);
      chunks = chunks.filter((c) => c.base >= g.top + 2);
      if (above.length) out.push({ t: "rows", rows: makeRows(above), y: Math.min(...above.map((c) => c.base)) });
      out.push({ t: "grid", grid: g.grid!, y: g.top });
    }
    if (chunks.length) out.push({ t: "rows", rows: makeRows(chunks), y: Math.min(...chunks.map((c) => c.base)) });
    return out;
  };
  if (depth > 2 || items.length < 6) return flat();
  const minX = Math.min(...items.map((i) => i.x));
  const maxX = Math.max(...items.map((i) => i.x2));
  if (maxX - minX < 150) return flat();
  const byTop = [...items].sort((a, b) => a.top - b.top);
  // stykające się fragmenty jednej linii (tytuł, odnośnik pocięty na kawałki) liczymy jako całość – podział na kolumny nie może ich przeciąć
  const span = new Map<Item, [number, number]>(items.map((i) => [i, [i.x, i.x2]]));
  const byBase = items.filter((i) => i.chunk).sort((a, b) => a.chunk!.base - b.chunk!.base);
  let lineNo = 0;
  const lineOf = new Map<Item, number>(byBase.map((i, k) => [i, k && i.chunk!.base - byBase[k - 1].chunk!.base > 1.5 ? ++lineNo : lineNo]));
  const line = byBase.sort((a, b) => lineOf.get(a)! - lineOf.get(b)! || a.x - b.x);
  let run: Item[] = [];
  let runEnd = 0;
  const closeRun = () => {
    if (run.length > 1) for (const i of run) span.set(i, [run[0].x, runEnd]);
    run = [];
  };
  for (const i of line) {
    const prev = run[run.length - 1];
    if (prev && (lineOf.get(prev) !== lineOf.get(i) || i.x - runEnd > Math.min(7, i.chunk!.size * 0.6))) closeRun();
    runEnd = run.length ? Math.max(runEnd, i.x2) : i.x2;
    run.push(i);
  }
  closeRun();
  const x1Of = (i: Item) => span.get(i)![0];
  const x2Of = (i: Item) => span.get(i)![1];
  const rowsOf = (l: Item[]) => cluster(l.map((i) => i.bottom), 3).length;
  const segWidth = (l: Item[]) => {
    const rows = makeRows(l.filter((i) => i.chunk).map((i) => ({ ...i.chunk! })));
    const widths = rows.map((r) => r.segs.reduce((s, g) => s + g.x2 - g.x, 0));
    const lo = Math.min(...l.map((i) => i.x));
    const hi = Math.max(...l.map((i) => i.x2));
    return l.some((i) => i.grid) ? 1 : median(widths) / Math.max(1, hi - lo);
  };
  // Listy ustawione tabulatorami (wspólne linie bazowe, krótkie wiersze) to NIE łamy – zostają zwykłymi wierszami z tabulatorami.
  // Łamy (tabela układu) tylko gdy strony są od siebie niezależne albo obie są zawijaną prozą.
  const trueColumns = (l: Item[], r: Item[]) => {
    if (l.some((i) => i.grid) || r.some((i) => i.grid)) return true;
    const bases = (a: Item[]) => cluster(a.map((i) => i.bottom), 2);
    const lb = bases(l);
    const rb = bases(r);
    const [few, many] = lb.length <= rb.length ? [lb, rb] : [rb, lb];
    const shared = few.filter((y) => many.some((o) => Math.abs(o - y) < 2)).length / Math.max(1, few.length);
    if (shared < 0.6) return true;
    const prose = (a: Item[]) => {
      const rows = makeRows(a.filter((i) => i.chunk).map((i) => ({ ...i.chunk! })));
      const hi = Math.max(...rows.map((q) => q.x2));
      const lo = Math.min(...rows.map((q) => q.x));
      const full = rows.filter((q) => q.x2 >= lo + (hi - lo) * 0.85 && rowText(q).length > 30 && !BULLET.test(rowText(q))).length;
      return rows.length >= 4 && full / rows.length >= 0.5;
    };
    return prose(l) && prose(r);
  };
  let best: { split: number; band: Item[]; score: number } | null = null;
  for (let x = minX + 60; x < maxX - 60; x += 3) {
    let band: Item[] = [];
    const close = () => {
      if (band.length >= 6) {
        const l = band.filter((i) => x2Of(i) <= x);
        const r = band.filter((i) => x1Of(i) >= x);
        const nl = rowsOf(l);
        const nr = rowsOf(r);
        if (nl >= 3 && nr >= 3 && segWidth(l) > 0.55 && segWidth(r) > 0.55 && trueColumns(l, r)) {
          const gutter = Math.min(...r.map((i) => i.x)) - Math.max(...l.map((i) => i.x2));
          const score = band.length * 100 + Math.min(gutter, 99);
          if (gutter >= 9 && (!best || score > best.score)) best = { split: x, band: [...band], score };
        }
      }
      band = [];
    };
    for (const it of byTop) {
      if (x1Of(it) < x && x2Of(it) > x) close();
      else band.push(it);
    }
    close();
  }
  if (!best) return flat();
  const { split, band } = best as { split: number; band: Item[]; score: number };
  const set = new Set(band);
  const bandTop = Math.min(...band.map((i) => i.top));
  const rest = items.filter((i) => !set.has(i));
  const above = rest.filter((i) => i.top < bandTop);
  const below = rest.filter((i) => i.top >= bandTop);
  const l = band.filter((i) => x2Of(i) <= split);
  const r = band.filter((i) => x1Of(i) >= split);
  const mid = (Math.max(...l.map((i) => i.x2)) + Math.min(...r.map((i) => i.x))) / 2;
  return [...layoutItems(above, depth + 1), { t: "cols", split: mid, left: layoutItems(l, depth + 1), right: layoutItems(r, depth + 1), y: bandTop }, ...layoutItems(below, depth + 1)];
}

/* ------------------------------------------------------------------ */
/* XML                                                                 */
/* ------------------------------------------------------------------ */

interface Writer {
  opts: PdfToDocxOptions;
  rels: Map<string, string>;
  media: { name: string; bytes: Uint8Array }[];
  nextId: number;
  stats: { paragraphs: number; tables: number; images: number };
  body: number;
}

const link = (w: Writer, url: string) => {
  let id = w.rels.get(url);
  if (!id) {
    id = `rLink${w.rels.size + 1}`;
    w.rels.set(url, id);
  }
  return id;
};

interface RunFmt {
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  color: string;
  underline?: boolean;
  strike?: boolean;
  shade?: string;
  vert?: string;
  spacing: number;
  link?: string;
}

function fmtOf(w: Writer, c: TChunk): RunFmt {
  const size = Math.max(1, Math.round((c.vert ? c.size / 0.65 : c.size) * 2) / 2);
  let spacing = 0;
  const text = c.text.trimEnd();
  if (w.opts.measure && text.length > 3 && !c.vert && c.w > 0) {
    const m = w.opts.measure(text, c.font, c.bold, c.italic, c.size);
    if (m && m > 0) {
      const per = (c.w - m) / text.length;
      if (Math.abs(per) > 0.04 && Math.abs(per) < c.size * 0.12) spacing = Math.round(per * 20);
    }
  }
  return { font: c.font, size, bold: c.bold, italic: c.italic, color: c.color, underline: c.underline, strike: c.strike, shade: c.shade, vert: c.vert, spacing, link: c.link };
}

function rPr(f: RunFmt): string {
  const font = esc(f.font);
  return `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>${f.bold ? "<w:b/><w:bCs/>" : ""}${f.italic ? "<w:i/><w:iCs/>" : ""}${f.strike ? "<w:strike/>" : ""}<w:color w:val="${f.color}"/>${f.spacing ? `<w:spacing w:val="${f.spacing}"/>` : ""}<w:sz w:val="${Math.round(f.size * 2)}"/><w:szCs w:val="${Math.round(f.size * 2)}"/>${f.underline ? '<w:u w:val="single"/>' : ""}${f.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${f.shade}"/>` : ""}${f.vert ? `<w:vertAlign w:val="${f.vert}"/>` : ""}</w:rPr>`;
}

type Piece = { k: "text"; text: string; f: RunFmt } | { k: "tab"; f: RunFmt } | { k: "br"; f: RunFmt };

function runsXml(w: Writer, pieces: Piece[]): string {
  const merged: Piece[] = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && last.k === "text" && p.k === "text" && JSON.stringify(last.f) === JSON.stringify(p.f)) last.text += p.text;
    else merged.push(p.k === "text" ? { ...p } : p);
  }
  let out = "";
  let open: string | undefined;
  for (const p of merged) {
    const url = p.k === "text" ? p.f.link : undefined;
    if (url !== open) {
      if (open) out += "</w:hyperlink>";
      if (url) out += `<w:hyperlink r:id="${link(w, url)}">`;
      open = url;
    }
    const inner = p.k === "text" ? `<w:t xml:space="preserve">${esc(p.text)}</w:t>` : p.k === "tab" ? "<w:tab/>" : "<w:br/>";
    out += `<w:r>${rPr(p.f)}${inner}</w:r>`;
  }
  if (open) out += "</w:hyperlink>";
  return out;
}

const spacerP = (h: number, extra = "") => {
  const line = Math.max(1, tw(h));
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${line}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>${extra}</w:pPr></w:p>`;
};

interface Flow {
  /** lewa i prawa krawędź obszaru (pt strony) */
  L: number;
  R: number;
  /** aktualny dół treści (pt od góry strony) */
  y: number;
  /** zapas na prawo, gdy czcionka zastępcza jest szersza */
  slack: number;
  /** poziome paski rozdzielające (jeszcze niewstawione) – kotwiczone przy akapicie, przesuwają się razem z tekstem */
  seps?: HLine[];
}

interface Para {
  rows: Row[];
  align: "left" | "center" | "right" | "both";
}

const BULLET = /^\s*([•·▪■●○◦▸►–—*✓✔➢-]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)])(\s|$)/;
const rowText = (r: Row) => r.segs.map((s) => s.chunks.map((c) => c.text).join("")).join("\t");

function makeParas(rows: Row[], flow: Flow): Para[] {
  const maxX2 = Math.max(...rows.map((r) => r.x2));
  const groups: Row[][] = [];
  for (const row of rows) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    let join = false;
    if (g && prev && row.segs.length === 1 && prev.segs.length === 1 && Math.abs(prev.size - row.size) < 0.8 && !BULLET.test(rowText(row))) {
      const gap = row.base - prev.base;
      const even = g.length < 2 || Math.abs(gap - (prev.base - g[g.length - 2].base)) < 1.2;
      const first = g[0];
      const sameLeft = g.length === 1 ? Math.abs(row.x - first.x) < 40 : Math.abs(row.x - g[1].x) < 2;
      const full = prev.x2 >= flow.L + (maxX2 - flow.L) * 0.8;
      const centered = Math.abs((row.x + row.x2) / 2 - (prev.x + prev.x2) / 2) < 2.5 && Math.abs(row.x - prev.x) > 2.5;
      join = gap > 0 && gap < row.size * 1.9 && even && ((sameLeft && full) || centered);
    }
    if (join) g.push(row);
    else groups.push([row]);
  }
  return groups.map((g) => {
    const center = (flow.L + flow.R) / 2;
    const spread = (f: (r: Row) => number, l = g) => Math.max(...l.map(f)) - Math.min(...l.map(f));
    let align: Para["align"] = "left";
    if (g[0].segs.length === 1) {
      const r = g[0];
      const isCentered = g.every((q) => Math.abs((q.x + q.x2) / 2 - center) < 5) && r.x - flow.L > 18;
      if (g.length >= 2 && spread((q) => q.x, g.slice(1)) < 1.6 && spread((q) => q.x2, g.slice(0, -1)) < 1.6 && g.length >= 3) align = "both";
      else if (isCentered) align = "center";
      else if (g.length >= 2 && spread((q) => (q.x + q.x2) / 2) < 3 && spread((q) => q.x) > 3) align = "center";
      else if ((g.length >= 2 && spread((q) => q.x2) < 2 && spread((q) => q.x) > 4) || (g.length === 1 && Math.abs(r.x2 - flow.R) < 2.5 && r.x - flow.L > (flow.R - flow.L) * 0.45)) align = "right";
    }
    return { rows: g, align };
  });
}

/** paski leżące nad `limit` → pusty akapit o dokładnej wysokości z paskami zakotwiczonymi względem niego */
function separatorsXml(w: Writer, flow: Flow, limit: number): string {
  const take = (flow.seps ?? []).filter((l) => l.y <= limit);
  if (!take.length) return "";
  flow.seps = flow.seps!.filter((l) => l.y > limit);
  const bottom = Math.max(...take.map((l) => l.y + l.width / 2));
  const height = Math.max(1, Math.min(limit, Math.max(bottom, limit - 1.5)) - flow.y);
  const runs = take.map((l, i) => shape(w, { x: l.x1, y: l.y - l.width / 2 - flow.y, w: l.x2 - l.x1, h: Math.max(0.4, l.width) }, l.color, 400 + i, "paragraph")).join("");
  flow.y += height;
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.max(20, tw(height))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>${runs}</w:p>`;
}

function paragraphXml(w: Writer, p: Para, flow: Flow, nextBase?: number): string {
  const rows = p.rows;
  const first = rows[0];
  const size = Math.max(...rows.map((r) => r.size));
  const gaps = rows.slice(1).map((r, i) => r.base - rows[i].base);
  // pojedynczy wiersz nie może być wyższy niż odstęp do następnego – inaczej błąd kumuluje się w dół strony
  const room = nextBase !== undefined && nextBase - first.base > size * 0.7 ? nextBase - first.base : Infinity;
  const pitch = gaps.length ? median(gaps) : Math.min(size * 1.18, Math.max(size * 0.95, room));
  const top = first.base - pitch * 0.8;
  const separators = separatorsXml(w, flow, top + 1.5);
  const before = Math.max(0, top - flow.y);
  flow.y = Math.max(flow.y, top) + pitch * rows.length;

  const minX = Math.min(...rows.map((r) => r.x));
  const maxX = Math.max(...rows.map((r) => r.x2));
  const exact = (w.opts.mode ?? "exact") === "exact";
  let left = 0;
  let right = 0;
  let firstLine = 0;
  if (p.align === "center") {
    const off = (minX + maxX) / 2 - (flow.L + flow.R) / 2;
    left = (off > 0 ? 2 * off : 0) - Math.min(flow.slack, 20);
    right = (off < 0 ? -2 * off : 0) - Math.min(flow.slack, 20);
  } else if (p.align === "right") {
    right = flow.R - maxX;
    left = -flow.slack;
  } else if (rows.length === 1) {
    // jeden wiersz: prawe wcięcie nigdy nie może wymusić zawinięcia (ani zgubić tabulatorów)
    left = first.x - flow.L;
    right = -flow.slack;
  } else {
    const restX = rows.length > 1 ? Math.min(...rows.slice(1).map((r) => r.x)) : first.x;
    left = restX - flow.L;
    firstLine = first.x - restX;
    right = p.align === "both" ? flow.R - maxX : exact ? -flow.slack : Math.max(-flow.slack, flow.R - maxX - 4);
  }

  const tabs: string[] = [];
  const pieces: Piece[] = [];
  rows.forEach((row, ri) => {
    row.segs.forEach((seg, si) => {
      if (si > 0) {
        const isRight = si === row.segs.length - 1 && flow.R - seg.x2 < 4;
        const pos = tw((isRight ? seg.x2 : seg.x) - flow.L);
        const tab = `<w:tab w:val="${isRight ? "right" : "left"}" w:pos="${pos}"/>`;
        if (!tabs.includes(tab)) tabs.push(tab);
        pieces.push({ k: "tab", f: fmtOf(w, seg.chunks[0]) });
      }
      for (const c of seg.chunks) pieces.push({ k: "text", text: c.text, f: fmtOf(w, c) });
    });
    if (ri < rows.length - 1) {
      const last = pieces[pieces.length - 1];
      // justowanych akapitów nie łamiemy na sztywno: minimalnie szersza czcionka w Wordzie zostawiałaby samotne słowa w wierszu
      if (exact && p.align !== "both") pieces.push({ k: "br", f: last.f });
      else if (last.k === "text") {
        if (/\p{L}-$/u.test(last.text) && /^\p{Ll}/u.test(rowText(rows[ri + 1]))) last.text = last.text.slice(0, -1);
        else if (!last.text.endsWith(" ")) last.text += " ";
      }
    }
  });
  const ratio = size / (w.body || 11);
  const heading = rows.length <= 3 && rowText(first).length < 160 ? (ratio >= 1.7 ? 1 : ratio >= 1.35 ? 2 : ratio >= 1.18 && first.segs[0].chunks.every((c) => c.bold) ? 3 : 0) : 0;
  w.stats.paragraphs++;
  const ind = `<w:ind w:left="${tw(left)}" w:right="${tw(right)}"${firstLine > 0.5 ? ` w:firstLine="${tw(firstLine)}"` : firstLine < -0.5 ? ` w:hanging="${tw(-firstLine)}"` : ""}/>`;
  return `${separators}<w:p><w:pPr>${heading ? `<w:pStyle w:val="Heading${heading}"/>` : ""}<w:widowControl w:val="0"/>${tabs.length ? `<w:tabs>${tabs.sort((a, b) => Number(/pos="(-?\d+)"/.exec(a)![1]) - Number(/pos="(-?\d+)"/.exec(b)![1])).join("")}</w:tabs>` : ""}<w:spacing w:before="${tw(before)}" w:after="0" w:line="${Math.max(20, tw(pitch))}" w:lineRule="exact"/>${ind}<w:jc w:val="${p.align}"/></w:pPr>${runsXml(w, pieces)}</w:p>`;
}

const NO_BORDERS = ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="nil"/>`).join("");

const tableXml = (widths: number[], indent: number, rows: string) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + tw(b), 0)}" w:type="dxa"/><w:tblInd w:w="${tw(indent)}" w:type="dxa"/><w:tblBorders>${NO_BORDERS}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((x) => `<w:gridCol w:w="${tw(x)}"/>`).join("")}</w:tblGrid>${rows}</w:tbl>`;

function border(side: string, line: { width: number; color: string } | undefined) {
  if (!line) return `<w:${side} w:val="nil"/>`;
  return `<w:${side} w:val="single" w:sz="${Math.max(2, Math.min(96, Math.round(line.width * 8)))}" w:space="0" w:color="${line.color}"/>`;
}

function gridXml(w: Writer, g: Grid, flow: Flow): string {
  const { xs, ys } = g;
  const gap = ys[0] - flow.y;
  const spacer = spacerP(Math.max(0.5, gap));
  const vLine = (x: number, y: number) => g.v.find((l) => Math.abs(l.x - x) < 3.2 && l.y1 <= y && l.y2 >= y);
  const hLine = (y: number, x: number) => g.h.find((l) => Math.abs(l.y - y) < 3.2 && l.x1 <= x && l.x2 >= x);
  let rows = "";
  for (let r = 0; r < ys.length - 1; r++) {
    let cells = "";
    for (let c = 0; c < xs.length - 1; ) {
      const cell = g.cells.find((q) => q.c === c && q.r <= r && r < q.r + q.rs);
      if (!cell) {
        c++;
        continue;
      }
      const x0 = xs[cell.c];
      const x1 = xs[cell.c + cell.cs];
      const y0 = ys[cell.r];
      const y1 = ys[cell.r + cell.rs];
      const xm = (x0 + x1) / 2;
      const ym = (y0 + y1) / 2;
      const start = cell.r === r;
      let content = "";
      if (start && cell.chunks.length) {
        const inner: Flow = { L: x0, R: x1, y: y0, slack: 1.5 };
        content = makeParas(makeRows(cell.chunks), inner)
          .map((p, i, all) => paragraphXml(w, p, inner, all[i + 1]?.rows[0].base))
          .join("");
      }
      const borders = `<w:tcBorders>${border("top", hLine(ys[r], xm))}${border("left", vLine(x0, ym))}${border("bottom", hLine(ys[r + 1], xm))}${border("right", vLine(x1, ym))}</w:tcBorders>`;
      cells += `<w:tc><w:tcPr><w:tcW w:w="${tw(x1 - x0)}" w:type="dxa"/>${cell.cs > 1 ? `<w:gridSpan w:val="${cell.cs}"/>` : ""}${cell.rs > 1 ? `<w:vMerge w:val="${start ? "restart" : "continue"}"/>` : ""}${borders}${cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : ""}</w:tcPr>${content || spacerP(1)}</w:tc>`;
      c += cell.cs;
    }
    rows += `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${tw(Math.max(1, ys[r + 1] - ys[r] - 0.5))}" w:hRule="atLeast"/></w:trPr>${cells}</w:tr>`;
  }
  w.stats.tables++;
  flow.y = Math.max(flow.y + 0.5, ys[ys.length - 1]);
  return (
    spacer +
    tableXml(
      xs.slice(1).map((x, i) => x - xs[i]),
      xs[0] - flow.L,
      rows,
    )
  );
}

function nodesXml(w: Writer, nodes: Node[], flow: Flow): string {
  let out = "";
  for (const n of nodes) {
    if (n.t === "rows") {
      const paras = makeParas(n.rows, flow);
      paras.forEach((p, i) => (out += paragraphXml(w, p, flow, paras[i + 1]?.rows[0].base)));
    } else if (n.t === "grid") out += gridXml(w, n.grid, flow);
    else {
      // kolumny → tabela układu bez ramek
      const gap = n.y - flow.y;
      out += spacerP(Math.max(0.5, gap - 1));
      flow.y += Math.max(0.5, gap - 1);
      const lf: Flow = { L: flow.L, R: n.split, y: flow.y, slack: 4 };
      const rf: Flow = { L: n.split, R: flow.R, y: flow.y, slack: flow.slack };
      const left = nodesXml(w, n.left, lf);
      const right = nodesXml(w, n.right, rf);
      const cell = (width: number, xml: string) => `<w:tc><w:tcPr><w:tcW w:w="${tw(width)}" w:type="dxa"/></w:tcPr>${xml}${xml.endsWith("</w:tbl>") || !xml ? spacerP(0.5) : ""}</w:tc>`;
      out += tableXml([n.split - flow.L, flow.R - n.split], 0, `<w:tr>${cell(n.split - flow.L, left)}${cell(flow.R - n.split, right)}</w:tr>`);
      flow.y = Math.max(lf.y, rf.y);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* obiekty zakotwiczone                                                */
/* ------------------------------------------------------------------ */

function anchor(w: Writer, box: Box, behind: boolean, z: number, graphic: string, name: string, relV: "page" | "paragraph" = "page"): string {
  const id = w.nextId++;
  return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + z}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="0" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${emu(box.x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="${relV}"><wp:posOffset>${emu(box.y)}</wp:posOffset></wp:positionV><wp:extent cx="${Math.max(1, emu(box.w))}" cy="${Math.max(1, emu(box.h))}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="${name} ${id}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${graphic}</a:graphic></wp:anchor></w:drawing></w:r>`;
}

const xfrm = (box: Box, rot = 0) => `<a:xfrm${rot ? ` rot="${Math.round((((rot % 360) + 360) % 360) * 60000)}"` : ""}><a:off x="0" y="0"/><a:ext cx="${Math.max(1, emu(box.w))}" cy="${Math.max(1, emu(box.h))}"/></a:xfrm>`;

function picture(w: Writer, box: Box, bytes: Uint8Array, ext: string, behind: boolean, z: number): string {
  const n = w.media.length + 1;
  w.media.push({ name: `image${n}.${ext}`, bytes });
  w.stats.images++;
  const g = `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr>${xfrm(box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData>`;
  return anchor(w, box, behind, z, g, "Obraz");
}

function shape(w: Writer, box: Box, color: string, z: number, relV: "page" | "paragraph" = "page"): string {
  const g = `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr/><wps:spPr>${xfrm(box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData>`;
  return anchor(w, box, true, z, g, "Kształt", relV);
}

/** tekst obrócony (pionowy napis na marginesie, ukośny znak wodny) → pole tekstowe; 90° / 270° przez `vert`
 *  (pewne w każdym edytorze), inne kąty przez obrót kształtu */
function rotatedText(w: Writer, c: TChunk, z: number): string {
  const a = (c.angle * Math.PI) / 180;
  const pad = c.size * 0.6;
  const height = c.size * 1.3;
  let box: Box;
  let vert = "";
  let rot = 0;
  if (Math.abs(Math.abs(c.angle) - 90) < 2) {
    const up = c.angle < 0;
    vert = up ? "vert270" : "vert";
    box = up ? { x: c.x - c.size, y: c.base - c.w - pad / 2, w: height, h: c.w + pad } : { x: c.x - c.size * 0.3, y: c.base - pad / 2, w: height, h: c.w + pad };
  } else {
    const width = c.w + pad;
    const cx = c.x + (Math.cos(a) * c.w) / 2 + Math.sin(a) * c.size * 0.35;
    const cy = c.base + (Math.sin(a) * c.w) / 2 - Math.cos(a) * c.size * 0.35;
    box = { x: cx - width / 2, y: cy - height / 2, w: width, h: height };
    rot = c.angle;
  }
  const run = runsXml(w, [{ k: "text", text: c.text, f: fmtOf({ ...w, opts: { ...w.opts, measure: undefined } }, c) }]);
  const g = `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr>${xfrm(box, rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${run}</w:p></w:txbxContent></wps:txbx><wps:bodyPr${vert ? ` vert="${vert}"` : ""} wrap="${vert ? "square" : "none"}" lIns="0" tIns="0" rIns="0" bIns="0"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData>`;
  return anchor(w, box, false, z, g, "Tekst obrócony");
}

/* ------------------------------------------------------------------ */
/* strona                                                              */
/* ------------------------------------------------------------------ */

const overlaps = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
const chunkBox = (c: Chunk): Box => ({ x: c.x, y: c.base - c.size * 0.8, w: c.w, h: c.size });

function unionBoxes(boxes: Box[], pad: number): Box[] {
  const out: Box[] = [];
  for (let b of boxes) {
    for (let i = 0; i < out.length; i++) {
      if (overlaps(b, out[i], pad)) {
        const o = out.splice(i, 1)[0];
        const x = Math.min(o.x, b.x);
        const y = Math.min(o.y, b.y);
        b = { x, y, w: Math.max(o.x + o.w, b.x + b.w) - x, h: Math.max(o.y + o.h, b.y + b.h) - y };
        i = -1;
      }
    }
    out.push(b);
  }
  return out;
}

function decorate(chunks: TChunk[], hlines: HLine[], fills: Fill[]): { hlines: HLine[]; fills: Fill[] } {
  const restLines = hlines.filter((l) => {
    const hits = chunks.filter((c) => c.angle === 0 && Math.min(c.x + c.w, l.x2) - Math.max(c.x, l.x1) > c.w * 0.7 && l.y - c.base > -c.size * 0.45 && l.y - c.base < c.size * 0.3);
    if (!hits.length || l.width > hits[0].size * 0.16) return true;
    const lo = Math.min(...hits.map((c) => c.x));
    const hi = Math.max(...hits.map((c) => c.x + c.w));
    if (l.x1 < lo - 3 || l.x2 > hi + 3) return true;
    for (const c of hits) {
      if (l.y >= c.base - 0.5) c.underline = true;
      else if (c.base - l.y > c.size * 0.18) c.strike = true;
    }
    return false;
  });
  const restFills = fills.filter((f) => {
    if (isWhite(f.color)) return true;
    const hits = chunks.filter((c) => c.angle === 0 && f.h >= c.size * 0.75 && f.h <= c.size * 1.75 && c.base > f.y + f.h * 0.4 && c.base <= f.y + f.h + 1 && Math.min(c.x + c.w, f.x + f.w) - Math.max(c.x, f.x) > c.w * 0.8);
    if (!hits.length) return true;
    const lo = Math.min(...hits.map((c) => c.x));
    const hi = Math.max(...hits.map((c) => c.x + c.w));
    if (f.x < lo - 4 || f.x + f.w > hi + 4) return true;
    for (const c of hits) c.shade = f.color;
    return false;
  });
  return { hlines: restLines, fills: restFills };
}

interface LinkArea extends Box {
  url: string;
}

async function pageLinks(page: any): Promise<LinkArea[]> {
  const vp = page.getViewport({ scale: 1 });
  const list = (await page.getAnnotations().catch(() => [])) as { subtype?: string; url?: string; unsafeUrl?: string; rect: number[] }[];
  return list
    .filter((a) => a.subtype === "Link" && (a.url || a.unsafeUrl))
    .map((a) => {
      const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
      return { url: (a.url || a.unsafeUrl)!, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    });
}

interface PageOut {
  body: string;
  sect: string;
}

async function buildPage(w: Writer, page: any, content: PageContent, pageNo: number, links: LinkArea[], scanned: number[]): Promise<PageOut> {
  const PW = content.w;
  const PH = content.h;
  const pageBox = { x: 0, y: 0, w: PW, h: PH };
  const inPage = (c: Chunk) => c.x < PW && c.x + c.w > 0 && c.base > 0 && c.base < PH + c.size * 0.3;
  // usuń duplikaty (sztuczne pogrubienie: ten sam tekst narysowany dwa razy)
  const seen: Chunk[] = [];
  for (const c of content.chunks.filter(inPage)) {
    const dup = seen.find((o) => o.text === c.text && Math.abs(o.x - c.x) < 1.2 && Math.abs(o.base - c.base) < 1.2);
    if (dup) {
      if (Math.abs(dup.x - c.x) > 0.05) dup.bold = true;
    } else seen.push({ ...c });
  }
  let chunks: TChunk[] = seen.filter((c) => !c.invisible).map(fixSymbols);
  const hidden = seen.filter((c) => c.invisible);
  let images = content.images;
  const bigImage = images.find((i) => i.w * i.h > PW * PH * 0.7);
  if (bigImage && chunks.length < 3) {
    if (hidden.length > 10) {
      // skan z warstwą OCR: wynik jako edytowalny tekst zamiast zdjęcia
      chunks = hidden.map((c) => ({ ...c, color: "000000" }));
      images = images.filter((i) => i !== bigImage);
    } else scanned.push(pageNo);
  }
  for (const c of chunks) {
    const mx = c.x + c.w / 2;
    const my = c.base - c.size * 0.3;
    c.link = links.find((l) => mx >= l.x && mx <= l.x + l.w && my >= l.y && my <= l.y + l.h)?.url;
  }

  let fills = content.fills.filter((f) => !(isWhite(f.color) && f.w > PW * 0.9 && f.h > PH * 0.9));
  let hl = mergeLines(
    content.hlines.filter((l) => l.y > -1 && l.y < PH + 1),
    (l) => l.y,
    (l) => l.x1,
    (l) => l.x2,
    (l, a, b, y, width) => ({ ...l, x1: a, x2: b, y, width }),
  );
  let vl = mergeLines(
    content.vlines.filter((l) => l.x > -1 && l.x < PW + 1),
    (l) => l.x,
    (l) => l.y1,
    (l) => l.y2,
    (l, a, b, x, width) => ({ ...l, y1: a, y2: b, x, width }),
  );
  hl = hl.filter((l) => !isWhite(l.color));
  vl = vl.filter((l) => !isWhite(l.color));

  // grafika wektorowa z krzywymi (wykresy, logotypy) → obraz
  const vectorPics: { box: Box; bytes: Uint8Array }[] = [];
  if (w.opts.renderRegion) {
    for (const b of unionBoxes(content.curves.slice(0, 1500), 4)) {
      const box = { x: Math.max(0, b.x - 1), y: Math.max(0, b.y - 1), w: Math.min(PW, b.x + b.w + 1) - Math.max(0, b.x - 1), h: Math.min(PH, b.y + b.h + 1) - Math.max(0, b.y - 1) };
      if (box.w < 10 || box.h < 10 || box.w * box.h > PW * PH * 0.6) continue;
      const inside = chunks.filter((c) => overlaps(chunkBox(c), box, -1));
      if (inside.length > 25 || inside.reduce((s, c) => s + c.text.length, 0) > 220) continue;
      const bytes = await w.opts.renderRegion(pageNo, box);
      if (!bytes) continue;
      vectorPics.push({ box, bytes });
      chunks = chunks.filter((c) => !inside.includes(c));
      const within = (x: number, y: number) => x >= box.x - 1 && x <= box.x + box.w + 1 && y >= box.y - 1 && y <= box.y + box.h + 1;
      hl = hl.filter((l) => !(within(l.x1, l.y) && within(l.x2, l.y)));
      vl = vl.filter((l) => !(within(l.x, l.y1) && within(l.x, l.y2)));
      fills = fills.filter((f) => !(within(f.x, f.y) && within(f.x + f.w, f.y + f.h)));
    }
  }

  const horizontal = chunks.filter((c) => Math.abs(c.angle) < 2).map((c) => ({ ...c, angle: 0 }));
  const rotated = chunks.filter((c) => Math.abs(c.angle) >= 2);

  const { grids, usedH, usedV } = findGrids(hl, vl);
  let restH = hl.filter((l) => !usedH.has(l));
  const restV = vl.filter((l) => !usedV.has(l));
  // tekst do komórek; cieniowanie komórek
  let loose: TChunk[] = horizontal;
  for (const g of grids) {
    const box = { x: g.xs[0], y: g.ys[0], w: g.xs[g.xs.length - 1] - g.xs[0], h: g.ys[g.ys.length - 1] - g.ys[0] };
    const mine: TChunk[] = [];
    loose = loose.filter((c) => {
      const mx = c.x + Math.min(c.w / 2, 4);
      const my = c.base - c.size * 0.3;
      if (mx >= box.x - 1 && mx <= box.x + box.w && my >= box.y && my <= box.y + box.h) {
        mine.push(c);
        return false;
      }
      return true;
    });
    for (const cell of g.cells) {
      const x0 = g.xs[cell.c];
      const x1 = g.xs[cell.c + cell.cs];
      const y0 = g.ys[cell.r];
      const y1 = g.ys[cell.r + cell.rs];
      const f = fills.filter((f) => f.x <= (x0 + x1) / 2 && f.x + f.w >= (x0 + x1) / 2 && f.y <= (y0 + y1) / 2 && f.y + f.h >= (y0 + y1) / 2).sort((a, b) => b.seq - a.seq)[0];
      if (f && !isWhite(f.color)) cell.fill = f.color;
    }
    for (const c of mine) {
      const my = c.base - c.size * 0.3;
      const mx = c.x + Math.min(c.w / 2, 4);
      const cell = g.cells.find((q) => mx >= g.xs[q.c] - 1 && mx <= g.xs[q.c + q.cs] && my >= g.ys[q.r] && my <= g.ys[q.r + q.rs]);
      if (cell) cell.chunks.push(c);
      else loose.push(c);
    }
    // wypełnienia wewnątrz tabeli są już cieniowaniem komórek
    fills = fills.filter((f) => !(f.x >= box.x - 2 && f.y >= box.y - 2 && f.x + f.w <= box.x + box.w + 2 && f.y + f.h <= box.y + box.h + 2));
    for (const cell of g.cells) restH = decorate(cell.chunks, restH, []).hlines;
  }
  const dec = decorate(loose, restH, fills);
  restH = dec.hlines;
  fills = dec.fills;

  const items: Item[] = [
    ...loose.map((c) => ({ x: c.x, x2: c.x + c.w, top: c.base - c.size * 0.8, bottom: c.base, chunk: c })),
    ...grids.map((g) => ({ x: g.xs[0], x2: g.xs[g.xs.length - 1], top: g.ys[0], bottom: g.ys[g.ys.length - 1], grid: g })),
  ];
  const nodes = layoutItems(items, 0);

  // marginesy strony wg treści
  const L = items.length ? Math.max(0, Math.min(...items.map((i) => i.x))) : 56;
  const maxX = items.length ? Math.min(PW, Math.max(...items.map((i) => i.x2))) : PW - 56;
  // tekst wyśrodkowany na stronie nie może wyznaczać asymetrycznych marginesów
  const R = Math.max(maxX, Math.min(PW - L, PW - 8), L + 40);
  const firstTop = items.length ? Math.max(0, Math.min(...items.map((i) => i.top)) - 4) : 56;
  const top = Math.min(firstTop, PH / 2);
  const flow: Flow = { L, R, y: top + 1, slack: Math.max(0, Math.min(40, PW - R - 3)) };

  // obiekty zakotwiczone
  let anchors = "";
  let z = 0;
  const textBoxes = loose.map(chunkBox);
  for (const f of [...fills].sort((a, b) => a.seq - b.seq).slice(0, 300)) {
    const b = { x: Math.max(0, f.x), y: Math.max(0, f.y), w: Math.min(PW, f.x + f.w) - Math.max(0, f.x), h: Math.min(PH, f.y + f.h) - Math.max(0, f.y) };
    if (b.w > 0 && b.h > 0 && !isWhite(f.color)) anchors += shape(w, b, f.color, z++);
  }
  // długie poziome paski między wierszami → przy akapitach; pozostałe linie (krótkie, w grafice) → na stronie
  const separators = restH.filter((l) => l.x2 - l.x1 > PW * 0.3 && !textBoxes.some((t) => l.y > t.y + 1 && l.y < t.y + t.h - 1 && t.x < l.x2 && t.x + t.w > l.x1)).slice(0, 60);
  flow.seps = [...separators].sort((a, b) => a.y - b.y);
  for (const l of restH.filter((q) => !separators.includes(q)).slice(0, 300)) anchors += shape(w, { x: l.x1, y: l.y - l.width / 2, w: l.x2 - l.x1, h: Math.max(0.4, l.width) }, l.color, z++);
  for (const l of restV.slice(0, 300)) anchors += shape(w, { x: l.x - l.width / 2, y: l.y1, w: Math.max(0.4, l.width), h: l.y2 - l.y1 }, l.color, z++);
  const done = new Map<string, Awaited<ReturnType<typeof encodeImage>>>();
  let count = 0;
  for (const ref of images) {
    if (count >= 150) break;
    // drobne kafelki / wzorki pomijamy
    if (ref.w < 2 || ref.h < 2) continue;
    const key = `${ref.id}|${ref.m.map((v) => Math.sign(Math.round(v)))}|${ref.clip ? `${Math.round(ref.clip.x - ref.x)},${Math.round(ref.clip.y - ref.y)},${Math.round(ref.clip.w)},${Math.round(ref.clip.h)}` : ""}`;
    let enc = done.get(key);
    let box: Box = ref.clip ?? ref;
    if (!enc) {
      const got = await imagePixels(page, ref);
      if (!got) continue;
      enc = await encodeImage(got.px);
      box = got.box;
      done.set(key, enc);
    }
    const behind = textBoxes.some((t) => overlaps(t, box, -1)) || grids.some((g) => overlaps({ x: g.xs[0], y: g.ys[0], w: g.xs[g.xs.length - 1] - g.xs[0], h: g.ys[g.ys.length - 1] - g.ys[0] }, box, -2)) || box.w * box.h > pageBox.w * pageBox.h * 0.7;
    anchors += picture(w, box, enc.bytes, enc.ext, behind, z++);
    count++;
  }
  for (const v of vectorPics) anchors += picture(w, v.box, v.bytes, "png", false, z++);
  for (const c of rotated.slice(0, 60)) anchors += rotatedText(w, c, z++);

  let body = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>${anchors}</w:p>`;
  body += nodesXml(w, nodes, flow);
  body += separatorsXml(w, flow, PH);

  const bottom = Math.max(0, Math.min(PH - flow.y - 24, 40));
  const sect = `<w:sectPr><w:pgSz w:w="${tw(PW)}" w:h="${tw(PH)}"${PW > PH ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${tw(top)}" w:right="${tw(PW - R)}" w:bottom="${tw(bottom)}" w:left="${tw(L)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
  return { body, sect };
}

/* ------------------------------------------------------------------ */
/* pakiet                                                              */
/* ------------------------------------------------------------------ */

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const heading = (n: number) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="${n - 1}"/></w:pPr></w:style>`;
const STYLES = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pl-PL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1)}${heading(2)}${heading(3)}</w:styles>`;
const SETTINGS = `${HEAD}<w:settings ${NS}><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

export async function pdfToDocx(doc: any, OPS: Record<string, number>, opts: PdfToDocxOptions): Promise<PdfToDocxResult> {
  const w: Writer = { opts, rels: new Map(), media: [], nextId: 1, stats: { paragraphs: 0, tables: 0, images: 0 }, body: 11 };
  const pages = opts.pages.filter((n) => n >= 1 && n <= doc.numPages);
  if (!pages.length) throw new Error("Nie wybrano żadnej strony.");
  const scanned: number[] = [];
  const out: PageOut[] = [];
  for (let i = 0; i < pages.length; i++) {
    opts.onProgress?.(`Analiza strony ${i + 1} z ${pages.length}…`);
    const page = await doc.getPage(pages[i]);
    const content = await extractPage(page, OPS);
    if (i === 0) {
      // rozmiar tekstu podstawowego (najwięcej znaków)
      const hist = new Map<number, number>();
      for (const c of content.chunks) hist.set(Math.round(c.size * 2) / 2, (hist.get(Math.round(c.size * 2) / 2) ?? 0) + c.text.length);
      w.body = [...hist.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    }
    if (!content.chunks.length && !content.images.length && !content.hlines.length && content.curves.length) scanned.push(pages[i]);
    out.push(await buildPage(w, page, content, pages[i], await pageLinks(page), scanned));
    page.cleanup?.();
  }
  opts.onProgress?.("Zapisywanie pliku Word…");
  const body = out.map((p, i) => (i < out.length - 1 ? p.body + spacerP(0.5, p.sect) : p.body + spacerP(0.5) + p.sect)).join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  zip.file("_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file("docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(opts.title)}</dc:title><dc:creator>PdfForge</dc:creator></cp:coreProperties>`);
  zip.file("word/document.xml", `${HEAD}<w:document ${NS}><w:body>${body}</w:body></w:document>`);
  zip.file("word/styles.xml", STYLES);
  zip.file("word/settings.xml", SETTINGS);
  zip.file(
    "word/_rels/document.xml.rels",
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rStyles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rSettings" Type="${REL}/settings" Target="settings.xml"/>${w.media.map((m, i) => `<Relationship Id="rImg${i + 1}" Type="${REL}/image" Target="media/${m.name}"/>`).join("")}${[...w.rels].map(([url, id]) => `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${esc(url)}" TargetMode="External"/>`).join("")}</Relationships>`,
  );
  for (const m of w.media) zip.file(`word/media/${m.name}`, m.bytes);
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { bytes, pages: pages.length, ...w.stats, scanned };
}
