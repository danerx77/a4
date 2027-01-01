/* Wyciąganie STRUKTURY z PDF (akapity, nagłówki, listy, tabele, pozycje tekstu) – baza konwersji PDF → Word / Excel / PowerPoint / HTML / RTF / XML…
 * Wszystko działa lokalnie na pdf.js (`getTextContent`). Algorytm jest heurystyczny (jak w większości konwerterów offline):
 *  1) elementy tekstu → wiersze (ta sama linia bazowa), 2) wiersze → segmenty (duże odstępy = kolumny),
 *  3) kolejne wiersze o tych samych kolumnach → tabela, 4) reszta → akapity (odstęp pionowy, wcięcie, punktor),
 *  5) nagłówki wg rozmiaru czcionki względem tekstu podstawowego. */
import { openPdfBytes } from "./pdf";

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  size: number;
}

export interface Seg {
  /** lewa krawędź w pt (od lewej strony strony) */
  x: number;
  x2: number;
  text: string;
  bold: boolean;
  italic: boolean;
}

export interface TLine {
  /** linia bazowa liczona od GÓRY strony (pt) */
  y: number;
  x: number;
  x2: number;
  size: number;
  segs: Seg[];
  runs: Run[];
  text: string;
}

export type ParaBlock = {
  t: "p";
  text: string;
  runs: Run[];
  size: number;
  heading: 0 | 1 | 2 | 3;
  list: "" | "bullet" | "number";
  x: number;
  x2: number;
  y: number;
  y2: number;
  center: boolean;
};
export type TableBlock = { t: "table"; rows: string[][]; x: number; y: number; y2: number };
export type Block = ParaBlock | TableBlock;

export interface PageStruct {
  n: number;
  w: number;
  h: number;
  blocks: Block[];
  lines: TLine[];
}

interface RawItem {
  str: string;
  x: number;
  y: number;
  w: number;
  size: number;
  bold: boolean;
  italic: boolean;
}

const BOLD_RX = /bold|black|heavy|semibold|demi/i;
const ITALIC_RX = /italic|oblique|ital\b/i;
const BULLET_RX = /^([•·▪■●○◦–—\-*►▶✓✔])\s+/;
const NUM_RX = /^(\(?\d{1,3}[.)]|\(?[a-zA-Z][.)])\s+/;

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

type PdfDoc = Awaited<ReturnType<typeof openPdfBytes>>;
type PdfPage = Awaited<ReturnType<PdfDoc["getPage"]>>;

async function pageItems(page: PdfPage): Promise<{ items: RawItem[]; h: number; w: number }> {
  const vp = page.getViewport({ scale: 1 });
  // wczytanie operatorów ładuje czcionki → znamy prawdziwe nazwy (Bold / Italic)
  try {
    await page.getOperatorList();
  } catch {
    /* ignore */
  }
  const tc = await page.getTextContent();
  const fontNames = new Map<string, { bold: boolean; italic: boolean }>();
  const flags = (fn: string) => {
    let f = fontNames.get(fn);
    if (!f) {
      let name = "";
      try {
        const o = page.commonObjs.has(fn) ? (page.commonObjs.get(fn) as { name?: string }) : undefined;
        name = o?.name ?? "";
      } catch {
        /* ignore */
      }
      const fam = (tc.styles as Record<string, { fontFamily?: string }>)[fn]?.fontFamily ?? "";
      const all = `${name} ${fam}`;
      f = { bold: BOLD_RX.test(all), italic: ITALIC_RX.test(all) };
      fontNames.set(fn, f);
    }
    return f;
  };
  const items: RawItem[] = [];
  for (const it of tc.items) {
    if (!("str" in it)) continue;
    const str = it.str;
    // same spacje (osobne elementy pdf.js) pomijamy – odstępy wynikają z położenia sąsiednich elementów
    if (!str || !str.trim()) continue;
    const t = it.transform as number[];
    const size = Math.hypot(t[0], t[1]) || Math.abs(it.height) || 10;
    const f = flags(it.fontName);
    // jeden element z wieloma spacjami (kolumny „na spacjach”) → osobne elementy, położenie szacowane proporcjonalnie do znaków
    if (/\S\s{3,}\S/.test(str) && str.length > 0) {
      const per = it.width / str.length;
      let pos = 0;
      for (const m of str.matchAll(/\S(?:[^\n]*?\S)?(?=\s{3,}|\s*$)/g)) {
        const idx = m.index ?? pos;
        items.push({ str: m[0], x: t[4] + idx * per, y: vp.height - t[5], w: m[0].length * per, size, bold: f.bold, italic: f.italic });
        pos = idx + m[0].length;
      }
      continue;
    }
    items.push({ str, x: t[4], y: vp.height - t[5], w: it.width, size, bold: f.bold, italic: f.italic });
  }
  return { items, h: vp.height, w: vp.width };
}

function toLines(items: RawItem[]): TLine[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: RawItem[][] = [];
  for (const it of sorted) {
    const row = rows.find((r) => Math.abs(r[0].y - it.y) < Math.max(1.5, Math.min(r[0].size, it.size) * 0.45));
    if (row) row.push(it);
    else rows.push([it]);
  }
  rows.sort((a, b) => a[0].y - b[0].y);
  const lines: TLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    const size = median(row.map((r) => r.size));
    const segs: Seg[] = [];
    const runs: Run[] = [];
    let prevEnd = -Infinity;
    for (const it of row) {
      const gap = it.x - prevEnd;
      const last = segs[segs.length - 1];
      const newSeg = !last || gap > Math.max(size * 2.2, 14);
      const space = !newSeg && gap > size * 0.14 && !last.text.endsWith(" ") && !it.str.startsWith(" ");
      if (newSeg) {
        segs.push({ x: it.x, x2: it.x + it.w, text: it.str, bold: it.bold, italic: it.italic });
      } else {
        last.text += (space ? " " : "") + it.str;
        last.x2 = it.x + it.w;
        last.bold = last.bold && it.bold;
        last.italic = last.italic && it.italic;
      }
      const lr = runs[runs.length - 1];
      const txt = (newSeg && runs.length ? "\t" : space ? " " : "") + it.str;
      if (lr && lr.bold === it.bold && lr.italic === it.italic && Math.abs(lr.size - it.size) < 0.6) lr.text += txt;
      else runs.push({ text: txt, bold: it.bold, italic: it.italic, size: it.size });
      prevEnd = it.x + it.w;
    }
    const text = segs.map((s) => s.text.trim()).join("\t");
    if (!text.trim()) continue;
    lines.push({ y: row[0].y, x: segs[0].x, x2: segs[segs.length - 1].x2, size, segs, runs, text });
  }
  return lines;
}

/** kolumny tabeli: kolejne wiersze mają ≥ 2 segmentów i ich lewe krawędzie leżą w tych samych miejscach */
function findTables(lines: TLine[]): { from: number; to: number; cols: number[] }[] {
  const out: { from: number; to: number; cols: number[] }[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].segs.length < 2) {
      i++;
      continue;
    }
    const cols: number[] = lines[i].segs.map((s) => s.x);
    let j = i + 1;
    while (j < lines.length) {
      const l = lines[j];
      const prev = lines[j - 1];
      const tol = Math.max(8, l.size * 0.9);
      if (l.segs.length < 2 && !(l.segs.length === 1 && cols.some((c) => Math.abs(c - l.segs[0].x) < 6) && l.y - prev.y < prev.size * 2.2)) break;
      if (l.y - prev.y > Math.max(prev.size, l.size) * 3.2) break;
      const matches = l.segs.filter((s) => cols.some((c) => Math.abs(c - s.x) < tol)).length;
      if (matches < Math.min(2, l.segs.length)) break;
      for (const s of l.segs) if (!cols.some((c) => Math.abs(c - s.x) < tol)) cols.push(s.x);
      j++;
    }
    if (j - i >= 2 && cols.length >= 2) {
      out.push({ from: i, to: j, cols: cols.sort((a, b) => a - b) });
      i = j;
    } else i++;
  }
  return out;
}

function stripBullet(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r, text: r.text.replace(/\t/g, " ") }));
  if (out[0]) out[0].text = out[0].text.replace(BULLET_RX, "").replace(/^\s+/, "");
  return out;
}

export function structurePage(n: number, w: number, h: number, lines: TLine[], bodySize: number): PageStruct {
  const tables = findTables(lines);
  const inTable = new Map<number, number>();
  tables.forEach((t, ti) => {
    for (let k = t.from; k < t.to; k++) inTable.set(k, ti);
  });
  const blocks: Block[] = [];
  let cur: ParaBlock | null = null;
  let curLast: TLine | null = null;
  const flush = () => {
    if (cur) {
      cur.text = cur.text.trim();
      if (cur.text) blocks.push(cur);
    }
    cur = null;
    curLast = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const ti = inTable.get(i);
    if (ti !== undefined) {
      flush();
      const t = tables[ti];
      if (i === t.from) {
        const rows: string[][] = [];
        for (let k = t.from; k < t.to; k++) {
          const row = new Array<string>(t.cols.length).fill("");
          for (const s of lines[k].segs) {
            let best = 0;
            let bd = Infinity;
            t.cols.forEach((c, ci) => {
              const d = Math.abs(c - s.x);
              if (d < bd) {
                bd = d;
                best = ci;
              }
            });
            row[best] = (row[best] ? row[best] + " " : "") + s.text.trim();
          }
          rows.push(row);
        }
        const keep = t.cols.map((_, ci) => rows.some((r) => r[ci]));
        blocks.push({ t: "table", rows: rows.map((r) => r.filter((_, ci) => keep[ci])), x: lines[t.from].x, y: lines[t.from].y, y2: lines[t.to - 1].y });
      }
      continue;
    }
    const l = lines[i];
    const text = l.text.replace(/\t/g, "  ");
    const bullet = BULLET_RX.test(text);
    const num = !bullet && NUM_RX.test(text);
    const prev: TLine | null = curLast;
    const gap = prev ? l.y - prev.y : Infinity;
    const sameSize = prev ? Math.abs(prev.size - l.size) < 1.2 : false;
    const contiguous = !!cur && !!prev && gap < Math.max(l.size, prev.size) * 1.65 && sameSize && !bullet && !num && Math.abs(l.x - prev.x) < l.size * 3;
    if (contiguous && cur) {
      const c: ParaBlock = cur;
      const hyphen = c.text.endsWith("-") && !/\s-$/.test(c.text);
      c.text = (hyphen ? c.text.slice(0, -1) : c.text + " ") + text.trim();
      const nr = l.runs.map((r) => ({ ...r, text: r.text.replace(/\t/g, " ") }));
      const lastRun = c.runs[c.runs.length - 1];
      if (lastRun && !hyphen) lastRun.text += " ";
      c.runs.push(...nr);
      c.x2 = Math.max(c.x2, l.x2);
      c.y2 = l.y;
    } else {
      flush();
      const ratio = l.size / (bodySize || 11);
      const allBold = l.runs.every((r) => r.bold);
      let heading: 0 | 1 | 2 | 3 = 0;
      if (ratio >= 1.7) heading = 1;
      else if (ratio >= 1.35) heading = 2;
      else if (ratio >= 1.15 || (allBold && text.length < 90 && ratio >= 1.0 && !bullet && !num)) heading = 3;
      const center = Math.abs((l.x + l.x2) / 2 - w / 2) < w * 0.04 && l.x > w * 0.12;
      cur = {
        t: "p",
        text: (bullet ? text.replace(BULLET_RX, "") : text).trim(),
        runs: bullet ? stripBullet(l.runs) : l.runs.map((r) => ({ ...r, text: r.text.replace(/\t/g, " ") })),
        size: l.size,
        heading,
        list: bullet ? "bullet" : num ? "number" : "",
        x: l.x,
        x2: l.x2,
        y: l.y,
        y2: l.y,
        center,
      };
    }
    curLast = l;
  }
  flush();
  return { n, w, h, blocks, lines };
}

export interface DocStruct {
  pages: PageStruct[];
  bodySize: number;
  title: string;
}

/** struktura wybranych stron (numery 1-based) */
export async function extractStructure(bytes: Uint8Array, pages: number[], onProgress?: (done: number, total: number) => void): Promise<DocStruct> {
  const pdf = await openPdfBytes(bytes);
  const raw: { n: number; w: number; h: number; lines: TLine[] }[] = [];
  const sizeCount = new Map<number, number>();
  for (let i = 0; i < pages.length; i++) {
    const page = await pdf.getPage(pages[i]);
    const { items, w, h } = await pageItems(page);
    const lines = toLines(items);
    for (const l of lines) {
      const k = Math.round(l.size * 2) / 2;
      sizeCount.set(k, (sizeCount.get(k) ?? 0) + l.text.length);
    }
    raw.push({ n: pages[i], w, h, lines });
    page.cleanup();
    onProgress?.(i + 1, pages.length);
  }
  let bodySize = 11;
  let best = 0;
  for (const [s, c] of sizeCount) {
    if (c > best) {
      best = c;
      bodySize = s;
    }
  }
  const out = raw.map((r) => structurePage(r.n, r.w, r.h, r.lines, bodySize));
  let title = "";
  try {
    const meta = await pdf.getMetadata();
    title = ((meta.info as Record<string, unknown>)?.Title as string) ?? "";
  } catch {
    /* ignore */
  }
  if (!title) {
    for (const p of out) {
      const h = p.blocks.find((b): b is ParaBlock => b.t === "p" && b.heading > 0);
      if (h) {
        title = h.text.slice(0, 120);
        break;
      }
    }
  }
  return { pages: out, bodySize, title };
}

export const blockText = (b: Block): string => (b.t === "p" ? b.text : b.rows.map((r) => r.join("\t")).join("\n"));
