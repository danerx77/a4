/* Wyszukiwanie zaawansowane: wiele plików (otwarte karty i pliki z dysku), całe słowa, wyrażenia regularne,
 * a także zakładki i komentarze. Działa lokalnie (pdf.js), bez wysyłania czegokolwiek w sieć. */
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocState } from "./types";
import { getSource, openPdfBytes, destroyPdf } from "./pdf";
import { loadFileOutline, userNodes, pageIndexOf, type BmNode } from "./bookmarks";

export type HitKind = "text" | "bookmark" | "comment";

export interface AdvOptions {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  inText: boolean;
  inBookmarks: boolean;
  inComments: boolean;
}

export interface AdvHit {
  id: string;
  /** id otwartej karty (null = plik z dysku, niewczytany do programu) */
  docId: string | null;
  file: string;
  /** numer strony od 0 */
  page: number;
  kind: HitKind;
  before: string;
  match: string;
  after: string;
}

let seq = 0;

/** Buduje wyrażenie regularne z opcji; zgłasza czytelny błąd dla niepoprawnego wyrażenia. */
export function buildMatcher(o: AdvOptions): RegExp {
  const q = o.query.trim();
  if (!q) throw new Error("Wpisz szukaną frazę.");
  let src = o.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (o.wholeWord) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
  try {
    return new RegExp(src, `gu${o.matchCase ? "" : "i"}`);
  } catch {
    throw new Error("Niepoprawne wyrażenie regularne.");
  }
}

function snippets(text: string, re: RegExp, max = 50): { before: string; match: string; after: string }[] {
  const out: { before: string; match: string; after: string }[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.length < max) {
    if (m[0] === "") {
      re.lastIndex++;
      continue;
    }
    const a = Math.max(0, m.index - 38);
    const b = Math.min(text.length, m.index + m[0].length + 48);
    out.push({
      before: (a > 0 ? "…" : "") + text.slice(a, m.index),
      match: m[0],
      after: text.slice(m.index + m[0].length, b) + (b < text.length ? "…" : ""),
    });
  }
  return out;
}

async function pageString(pdf: PDFDocumentProxy, index: number): Promise<string> {
  const page = await pdf.getPage(index + 1);
  const tc = await page.getTextContent();
  let s = "";
  for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
    if (typeof it.str !== "string") continue;
    s += it.str;
    s += it.hasEOL ? " " : "";
  }
  page.cleanup();
  return s.replace(/\s+/g, " ").trim();
}

function flatten(nodes: BmNode[], out: BmNode[] = []): BmNode[] {
  for (const n of nodes) {
    out.push(n);
    flatten(n.items, out);
  }
  return out;
}

type RawAnnot = { subtype?: string; contentsObj?: { str?: string }; contents?: string; titleObj?: { str?: string } };

/** Przeszukuje dokument otwarty w programie (z jego zmianami: własne teksty, komentarze, własne zakładki). */
export async function searchOpenDoc(doc: DocState, o: AdvOptions, cancelled: () => boolean, onProgress?: (done: number, total: number) => void): Promise<AdvHit[]> {
  const re = buildMatcher(o);
  const hits: AdvHit[] = [];
  const push = (page: number, kind: HitKind, text: string) => {
    for (const sn of snippets(text, re)) hits.push({ id: `h${++seq}`, docId: doc.id, file: doc.name, page, kind, ...sn });
  };
  const total = doc.pages.length;
  for (let i = 0; i < total; i++) {
    if (cancelled()) return hits;
    const p = doc.pages[i];
    if (o.inText) {
      const src = p.src ? getSource(p.src) : undefined;
      if (src) {
        try {
          push(i, "text", await pageString(src.doc, p.index));
        } catch {
          /* strona nieczytelna – pomijamy */
        }
      }
      for (const t of p.texts ?? []) push(i, "text", t.text);
    }
    if (o.inComments) {
      for (const a of p.annots ?? []) {
        if (a.text) push(i, "comment", a.text);
        for (const r of a.replies ?? []) push(i, "comment", r.text);
      }
      // komentarze zapisane w samym pliku (np. dodane w innym programie)
      const src = p.src ? getSource(p.src) : undefined;
      if (src) {
        try {
          const page = await src.doc.getPage(p.index + 1);
          const list = (await page.getAnnotations()) as RawAnnot[];
          for (const a of list) {
            if (a.subtype === "Link" || a.subtype === "Widget" || a.subtype === "Popup") continue;
            const t = a.contentsObj?.str ?? a.contents;
            if (t) push(i, "comment", t);
          }
          page.cleanup();
        } catch {
          /* ignore */
        }
      }
    }
    onProgress?.(i + 1, total);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
  }
  if (o.inBookmarks && !cancelled()) {
    const nodes = flatten([...(await loadFileOutline(doc)), ...userNodes(doc)]);
    for (const n of nodes) push(n.page ?? 0, "bookmark", n.title);
  }
  return hits;
}

/** Przeszukuje plik PDF z dysku (bez otwierania go w programie). */
export async function searchFile(file: File, o: AdvOptions, cancelled: () => boolean, onProgress?: (done: number, total: number) => void): Promise<AdvHit[]> {
  const re = buildMatcher(o);
  const hits: AdvHit[] = [];
  const push = (page: number, kind: HitKind, text: string) => {
    for (const sn of snippets(text, re)) hits.push({ id: `h${++seq}`, docId: null, file: file.name, page, kind, ...sn });
  };
  const pdf = await openPdfBytes(new Uint8Array(await file.arrayBuffer()));
  try {
    const total = pdf.numPages;
    for (let i = 0; i < total; i++) {
      if (cancelled()) break;
      if (o.inText) push(i, "text", await pageString(pdf, i));
      if (o.inComments) {
        const page = await pdf.getPage(i + 1);
        for (const a of (await page.getAnnotations()) as RawAnnot[]) {
          if (a.subtype === "Link" || a.subtype === "Widget" || a.subtype === "Popup") continue;
          const t = a.contentsObj?.str ?? a.contents;
          if (t) push(i, "comment", t);
        }
        page.cleanup();
      }
      onProgress?.(i + 1, total);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    if (o.inBookmarks && !cancelled()) {
      const walk = async (items: { title: string; dest: unknown; items?: unknown[] }[]) => {
        for (const it of items) {
          const idx = await pageIndexOf(pdf, it.dest);
          push(idx ?? 0, "bookmark", it.title || "");
          if (it.items?.length) await walk(it.items as never);
        }
      };
      const outline = (await pdf.getOutline()) as { title: string; dest: unknown; items?: unknown[] }[] | null;
      if (outline) await walk(outline);
    }
  } finally {
    void destroyPdf(pdf);
  }
  return hits;
}
