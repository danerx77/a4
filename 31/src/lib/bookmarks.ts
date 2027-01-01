/* Zakładki (spis treści) dokumentu: odczyt zakładek z plików PDF (pdf.js getOutline), własne zakładki użytkownika
 * (localStorage, osobno dla każdej nazwy pliku) oraz zapis wszystkich zakładek do wynikowego PDF (pdf-lib). */
import { PDFHexString, PDFName, type PDFDocument, type PDFPage, type PDFRef } from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocState } from "./types";
import { getSource, uid } from "./pdf";

export interface BmNode {
  id: string;
  title: string;
  /** numer strony (od 0) w bieżącym dokumencie; null = cel poza dokumentem (np. strona została usunięta) */
  page: number | null;
  items: BmNode[];
  user?: boolean;
}

export interface UserBookmark {
  id: string;
  title: string;
  pageId: string;
  pageIndex: number;
}

const KEY = "pdfforge.bookmarks.v1";
const EVENT = "pdfforge:bookmarks-changed";

function readAll(): Record<string, UserBookmark[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function loadUserBookmarks(docName: string): UserBookmark[] {
  return readAll()[docName] ?? [];
}

export function saveUserBookmarks(docName: string, list: UserBookmark[]) {
  const all = readAll();
  if (list.length) all[docName] = list;
  else delete all[docName];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onBookmarksChanged(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

export function newUserBookmark(doc: DocState, pageIndex: number, title?: string): UserBookmark {
  const p = doc.pages[pageIndex];
  return { id: uid("bm"), title: title?.trim() || `Strona ${pageIndex + 1}`, pageId: p?.id ?? "", pageIndex };
}

/** Własne zakładki jako węzły (numer strony odnajdywany po id strony, a gdy jej nie ma – po zapamiętanym numerze). */
export function userNodes(doc: DocState): BmNode[] {
  return loadUserBookmarks(doc.name).map((b) => {
    const byId = doc.pages.findIndex((p) => p.id === b.pageId);
    const page = byId >= 0 ? byId : b.pageIndex < doc.pages.length ? b.pageIndex : null;
    return { id: b.id, title: b.title, page, items: [], user: true };
  });
}

type RawItem = { title: string; dest: unknown; items?: RawItem[] };

export async function pageIndexOf(pdf: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    const d = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(d) || !d.length) return null;
    const ref = d[0];
    if (typeof ref === "number") return ref;
    if (ref && typeof ref === "object") return await pdf.getPageIndex(ref as never);
  } catch {
    /* ignore */
  }
  return null;
}

/** Zakładki zapisane w plikach PDF, z których pochodzą strony dokumentu (przeliczone na numery stron dokumentu). */
export async function loadFileOutline(doc: DocState): Promise<BmNode[]> {
  const srcIds: string[] = [];
  for (const p of doc.pages) if (p.src && !srcIds.includes(p.src)) srcIds.push(p.src);
  const groups: { name: string; nodes: BmNode[] }[] = [];
  for (const srcId of srcIds) {
    const src = getSource(srcId);
    if (!src) continue;
    let raw: RawItem[] | null = null;
    try {
      raw = (await src.doc.getOutline()) as RawItem[] | null;
    } catch {
      raw = null;
    }
    if (!raw?.length) continue;
    const walk = async (items: RawItem[], depth: number): Promise<BmNode[]> => {
      const out: BmNode[] = [];
      for (const it of items) {
        if (depth > 12) break;
        const idx = await pageIndexOf(src.doc, it.dest);
        const pos = idx === null ? -1 : doc.pages.findIndex((p) => p.src === srcId && p.index === idx);
        out.push({ id: uid("fo"), title: (it.title || "(bez nazwy)").trim() || "(bez nazwy)", page: pos >= 0 ? pos : null, items: await walk(it.items ?? [], depth + 1) });
      }
      return out;
    };
    groups.push({ name: src.name, nodes: await walk(raw, 0) });
  }
  if (groups.length <= 1) return groups[0]?.nodes ?? [];
  return groups.map((g) => ({ id: uid("fg"), title: g.name, page: g.nodes.find((n) => n.page !== null)?.page ?? null, items: g.nodes }));
}

export function countNodes(nodes: BmNode[]): number {
  return nodes.reduce((n, x) => n + 1 + countNodes(x.items), 0);
}

/** Zapis zakładek do wynikowego PDF (dokument jest budowany od zera, więc zakładki plików źródłowych trzeba przenieść). */
export function writeOutline(out: PDFDocument, pages: PDFPage[], nodes: BmNode[]) {
  if (!nodes.length) return;
  const ctx = out.context;
  const build = (list: BmNode[], parent: PDFRef): { first: PDFRef; last: PDFRef; count: number } | null => {
    if (!list.length) return null;
    const refs = list.map(() => ctx.nextRef());
    let total = list.length;
    list.forEach((n, i) => {
      const kids = build(n.items, refs[i]);
      const dict = ctx.obj({ Title: PDFHexString.fromText(n.title), Parent: parent });
      const d = dict as unknown as { set: (k: PDFName, v: unknown) => void };
      if (i > 0) d.set(PDFName.of("Prev"), refs[i - 1]);
      if (i < list.length - 1) d.set(PDFName.of("Next"), refs[i + 1]);
      if (n.page !== null && pages[n.page]) d.set(PDFName.of("Dest"), ctx.obj([pages[n.page].ref, PDFName.of("Fit")]));
      if (kids) {
        d.set(PDFName.of("First"), kids.first);
        d.set(PDFName.of("Last"), kids.last);
        d.set(PDFName.of("Count"), ctx.obj(kids.count));
        total += kids.count;
      }
      ctx.assign(refs[i], dict);
    });
    return { first: refs[0], last: refs[refs.length - 1], count: total };
  };
  const rootRef = ctx.nextRef();
  const top = build(nodes, rootRef);
  if (!top) return;
  ctx.assign(rootRef, ctx.obj({ Type: "Outlines", First: top.first, Last: top.last, Count: top.count }));
  out.catalog.set(PDFName.of("Outlines"), rootRef);
}

/** Wszystkie zakładki dokumentu (z plików + własne) – używane przy zapisie. */
export async function collectOutline(doc: DocState): Promise<BmNode[]> {
  const file = await loadFileOutline(doc);
  const mine = userNodes(doc);
  if (!mine.length) return file;
  return [...file, ...(file.length ? [{ id: uid("fm"), title: "Moje zakładki", page: mine.find((m) => m.page !== null)?.page ?? null, items: mine }] : mine)];
}
