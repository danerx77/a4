// Adnotacje zapisane W PLIKU PDF (stemple, tabelki, pola tekstowe, rysunki, zakreślenia, załączniki…).
// Acrobat pokazuje je w panelu „Komentarze”; PdfForge robi to samo: czyta je przez pdf.js (bez zmiany pliku),
// opisuje (typ, autor, data, treść, status, tekst z wyglądu stempla) i pozwala je wyeksportować lub usunąć z wyniku.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } from "pdf-lib";
import type { DocState } from "./types";
import { getSource } from "./pdf";

export type FileAnnotGroup = "stamp" | "text" | "markup" | "shape" | "ink" | "attach" | "other";

export interface FileAnnot {
  /** unikalny klucz: źródło:strona:id */
  key: string;
  srcId: string;
  /** strona w źródle (0-based) */
  pageIndex: number;
  /** numer obiektu PDF – potrzebny do usunięcia adnotacji z wyniku */
  objNum: number;
  subtype: string;
  label: string;
  group: FileAnnotGroup;
  author: string;
  subject: string;
  contents: string;
  created?: number;
  modified?: number;
  /** prostokąt w układzie PDF [x1, y1, x2, y2] */
  rect: number[];
  hasAppearance: boolean;
  /** nazwa stempla (np. Approved, Draft) */
  stampName?: string;
  /** tekst odczytany ze strumienia wyglądu (stemple „tabelki”, pieczątki) */
  apText?: string;
  /** czy wygląd zawiera linie / prostokąty (tabela, ramka) */
  apTable?: boolean;
  /** status przeglądu (Accepted, Rejected…) i odpowiedzi */
  status?: string;
  replyTo?: string;
  color?: string;
}

const LABELS: Record<string, [string, FileAnnotGroup]> = {
  Text: ["Notatka", "text"],
  FreeText: ["Pole tekstowe", "text"],
  Caret: ["Wstawianie tekstu", "text"],
  Highlight: ["Zakreślenie", "markup"],
  Underline: ["Podkreślenie", "markup"],
  Squiggly: ["Podkreślenie falistą linią", "markup"],
  StrikeOut: ["Przekreślenie", "markup"],
  Stamp: ["Stempel", "stamp"],
  Square: ["Prostokąt", "shape"],
  Circle: ["Elipsa", "shape"],
  Line: ["Linia / strzałka", "shape"],
  Polygon: ["Wielokąt", "shape"],
  PolyLine: ["Łamana", "shape"],
  Ink: ["Rysunek odręczny", "ink"],
  FileAttachment: ["Załącznik", "attach"],
  Sound: ["Dźwięk", "attach"],
  Redact: ["Redakcja", "other"],
  Watermark: ["Znak wodny", "other"],
  Screen: ["Ekran / multimedia", "other"],
  "3D": ["Obiekt 3D", "other"],
};

const SKIP = new Set(["Link", "Popup", "Widget", "TrapNet", "PrinterMark"]);

export const GROUP_LABEL: Record<FileAnnotGroup, string> = {
  stamp: "Stemple i pieczątki",
  text: "Notatki i pola tekstowe",
  markup: "Zakreślenia i podkreślenia",
  shape: "Kształty i linie",
  ink: "Rysunki odręczne",
  attach: "Załączniki",
  other: "Inne",
};

/** data PDF D:YYYYMMDDHHmmSS+HH'mm' → ms */
export function parsePdfDate(s: unknown): number | undefined {
  if (typeof s !== "string") return undefined;
  const m = s.match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(Z|[+-]\d{2}'?\d{0,2}'?)?/);
  if (!m) return undefined;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", tz] = m;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (tz && tz !== "Z") {
    const sign = tz[0] === "-" ? -1 : 1;
    const hh = parseInt(tz.slice(1, 3), 10) || 0;
    const mm = parseInt(tz.replace(/\D/g, "").slice(2, 4), 10) || 0;
    t -= sign * (hh * 60 + mm) * 60000;
  }
  return Number.isFinite(t) ? t : undefined;
}

function rgbHex(c: ArrayLike<number> | null | undefined): string | undefined {
  if (!c || c.length < 3) return undefined;
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${h(c[0])}${h(c[1])}${h(c[2])}`;
}

const cache = new Map<string, Promise<FileAnnot[]>>();

interface RawAnnot {
  subtype?: string;
  id?: string;
  rect?: number[];
  contentsObj?: { str?: string };
  contents?: string;
  titleObj?: { str?: string };
  title?: string;
  subjectObj?: { str?: string };
  creationDate?: string;
  modificationDate?: string;
  hasAppearance?: boolean;
  name?: string;
  inReplyTo?: string;
  state?: string;
  stateModel?: string;
  color?: ArrayLike<number> | null;
  richText?: { str?: string };
}

/** adnotacje jednej strony pliku źródłowego (z pamięcią podręczną) */
export function getFileAnnots(srcId: string, pageIndex: number): Promise<FileAnnot[]> {
  const key = `${srcId}:${pageIndex}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async (): Promise<FileAnnot[]> => {
    const src = getSource(srcId);
    if (!src) return [];
    const page = await src.doc.getPage(pageIndex + 1);
    const raw = (await page.getAnnotations()) as RawAnnot[];
    page.cleanup();
    const out: FileAnnot[] = [];
    const apInfo = await readAppearances(src.bytes, pageIndex);
    for (const a of raw) {
      const st = a.subtype ?? "";
      if (!st || SKIP.has(st)) continue;
      const [label, group] = LABELS[st] ?? [st, "other" as FileAnnotGroup];
      const num = parseInt(a.id ?? "", 10);
      const ap = Number.isFinite(num) ? apInfo.get(num) : undefined;
      out.push({
        key: `${srcId}:${pageIndex}:${a.id ?? out.length}`,
        srcId,
        pageIndex,
        objNum: Number.isFinite(num) ? num : -1,
        subtype: st,
        label,
        group,
        author: (a.titleObj?.str ?? a.title ?? "").trim() || "—",
        subject: (a.subjectObj?.str ?? "").trim(),
        contents: ((a.contentsObj?.str ?? a.contents ?? a.richText?.str ?? "") as string).trim(),
        created: parsePdfDate(a.creationDate),
        modified: parsePdfDate(a.modificationDate),
        rect: a.rect ?? [0, 0, 0, 0],
        hasAppearance: !!a.hasAppearance,
        stampName: st === "Stamp" ? a.name : undefined,
        apText: ap?.text || undefined,
        apTable: ap?.table || undefined,
        status: a.state ? `${a.stateModel === "Marked" ? "Zaznaczenie" : "Przegląd"}: ${a.state}` : undefined,
        replyTo: a.inReplyTo,
        color: rgbHex(a.color),
      });
    }
    return out;
  })().catch((e) => {
    console.warn("adnotacje z pliku – błąd odczytu", e);
    return [];
  });
  cache.set(key, job);
  return job;
}

/** wszystkie adnotacje z pliku dla stron dokumentu (w kolejności stron dokumentu), bez usuniętych przez użytkownika */
export async function collectFileAnnots(doc: DocState): Promise<{ pagePos: number; a: FileAnnot }[]> {
  const out: { pagePos: number; a: FileAnnot }[] = [];
  for (let i = 0; i < doc.pages.length; i++) {
    const p = doc.pages[i];
    if (!p.src) continue;
    const removed = new Set(p.removedFileAnnots ?? []);
    for (const a of await getFileAnnots(p.src, p.index)) if (!removed.has(a.objNum)) out.push({ pagePos: i, a });
  }
  return out;
}

export function clearFileAnnotsCache(srcId?: string) {
  for (const k of [...cache.keys()]) if (!srcId || k.startsWith(srcId + ":")) cache.delete(k);
}

/* ------------------------------------------------------------------ */
/* Tekst i „tabelki” ze strumienia wyglądu (AP/N) adnotacji            */
/* ------------------------------------------------------------------ */

interface ApInfo {
  text: string;
  table: boolean;
}

const docCache = new WeakMap<Uint8Array, Promise<PDFDocument | null>>();

function loadForAp(bytes: Uint8Array): Promise<PDFDocument | null> {
  let p = docCache.get(bytes);
  if (!p) {
    p = PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false }).catch(() => null);
    docCache.set(bytes, p);
  }
  return p;
}

function unesc(s: string): string {
  return s.replace(/\\([nrtbf()\\])|\\([0-7]{1,3})/g, (_m, c: string | undefined, o: string | undefined) => {
    if (o) return String.fromCharCode(parseInt(o, 8));
    return c === "n" || c === "r" || c === "t" ? " " : c === "b" || c === "f" ? "" : (c as string);
  });
}

function streamText(stream: PDFStream): { text: string; ops: number } {
  let raw = "";
  try {
    if (stream instanceof PDFRawStream) raw = new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
    else raw = new TextDecoder("latin1").decode((stream as unknown as { getContents(): Uint8Array }).getContents());
  } catch {
    return { text: "", ops: 0 };
  }
  const parts: string[] = [];
  const re = /\(((?:\\.|[^\\()])*)\)\s*Tj|\[([^\]]*)\]\s*TJ/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m[1] !== undefined) parts.push(unesc(m[1]));
    else {
      let s = "";
      for (const t of m[2].matchAll(/\(((?:\\.|[^\\()])*)\)|(-?\d+(?:\.\d+)?)/g)) {
        if (t[1] !== undefined) s += unesc(t[1]);
        else if (parseFloat(t[2]) < -250) s += " ";
      }
      parts.push(s);
    }
  }
  const ops = (raw.match(/\s(re|l)\s/g) ?? []).length;
  return { text: parts.join(" ").replace(/\s+/g, " ").trim(), ops };
}

async function readAppearances(bytes: Uint8Array, pageIndex: number): Promise<Map<number, ApInfo>> {
  const out = new Map<number, ApInfo>();
  try {
    const pdf = await loadForAp(bytes);
    if (!pdf) return out;
    const page = pdf.getPages()[pageIndex];
    const annots = page?.node.Annots();
    if (!annots) return out;
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i);
      if (!(ref instanceof PDFRef)) continue;
      const d = annots.lookupMaybe(i, PDFDict);
      const st = d?.get(PDFName.of("Subtype"))?.toString();
      if (!d || (st !== "/Stamp" && st !== "/FreeText" && st !== "/Square")) continue;
      const apDict = d.lookupMaybe(PDFName.of("AP"), PDFDict);
      let n = apDict?.lookup(PDFName.of("N"));
      if (n instanceof PDFDict) {
        for (const k of n.keys()) {
          const v = n.lookup(k);
          if (v instanceof PDFStream) {
            n = v;
            break;
          }
        }
      }
      if (!(n instanceof PDFStream)) continue;
      const first = streamText(n);
      let all = first.text;
      let totalOps = first.ops;
      const res = n.dict.lookupMaybe(PDFName.of("Resources"), PDFDict);
      const xo = res?.lookupMaybe(PDFName.of("XObject"), PDFDict);
      if (xo) {
        for (const k of xo.keys()) {
          const v = xo.lookup(k);
          if (v instanceof PDFStream) {
            const r = streamText(v);
            if (r.text) all = (all + " " + r.text).trim();
            totalOps += r.ops;
          }
        }
      }
      const printable = all.replace(/[^\p{L}\p{N}\s.,:;()\-/%@]/gu, "");
      const useful = printable.length >= Math.max(2, all.length * 0.6) ? printable.trim() : "";
      out.set(ref.objectNumber, { text: useful.slice(0, 600), table: totalOps >= 8 });
    }
  } catch (e) {
    console.warn("odczyt wyglądu adnotacji nie powiódł się", e);
  }
  return out;
}

/** pozycje (indeksy w tablicy /Annots) adnotacji o podanych numerach obiektów – liczone na stronie ŹRÓDŁOWEJ */
export function annotIndexesOf(page: { node: { Annots(): PDFArray | undefined } }, nums: number[]): number[] {
  const annots = page.node.Annots();
  if (!annots || !nums.length) return [];
  const want = new Set(nums);
  const idx: number[] = [];
  for (let i = 0; i < annots.size(); i++) {
    const r = annots.get(i);
    if (r instanceof PDFRef && want.has(r.objectNumber)) idx.push(i);
  }
  return idx;
}

/** usuwa adnotacje z kopii strony (kolejność /Annots po copyPages jest taka sama jak w źródle) */
export function removeAnnotsAt(page: { node: { Annots(): PDFArray | undefined } }, indexes: number[]) {
  const annots = page.node.Annots();
  if (!annots) return;
  for (const i of [...indexes].sort((a, b) => b - a)) if (i < annots.size()) annots.remove(i);
}

export function annotSizeText(rect: number[]): string {
  const w = Math.abs(rect[2] - rect[0]);
  const h = Math.abs(rect[3] - rect[1]);
  return `${(w * 0.3528).toFixed(0)} × ${(h * 0.3528).toFixed(0)} mm`;
}
