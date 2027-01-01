// The "legacy" build works in older Chromium versions too (Electron / the packaged EXE) –
// the modern build needs very new JS APIs (Map.getOrInsertComputed ...) and silently fails to open files there.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import type { FontId } from "./types";
import { classifyWidget } from "./sigAppearance";
import { getPrefs } from "./prefs";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();

export interface PdfSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  /** copy of a signed file used for DISPLAY only: the original appearance of the signature fields is removed,
   *  the viewer draws the status stamp (valid / unknown / invalid) itself.
   *  The original bytes (and so the signature) are never changed. */
  displayDoc?: PDFDocumentProxy;
  /** visual size (pt) of every page at rotation 0 */
  sizes: { w: number; h: number }[];
  /** the file was password protected – `bytes` is the decrypted working copy (saving can encrypt it again) */
  encrypted?: boolean;
}

const sources = new Map<string, PdfSource>();
let counter = 0;

export function uid(prefix: string) {
  counter += 1;
  return `${prefix}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function getSource(id: string | null): PdfSource | undefined {
  return id ? sources.get(id) : undefined;
}

const BR_NEEDLE = [0x42, 0x79, 0x74, 0x65, 0x52, 0x61, 0x6e, 0x67, 0x65]; // "ByteRange"
function hasByteRange(bytes: Uint8Array): boolean {
  const n = bytes.length - BR_NEEDLE.length;
  for (let i = 0; i < n; i++) {
    if (bytes[i] !== 0x42) continue;
    let k = 1;
    while (k < BR_NEEDLE.length && bytes[i + k] === BR_NEEDLE[k]) k++;
    if (k === BR_NEEDLE.length) return true;
  }
  return false;
}

/** Builds the display copy of a signed file (signature fields without their own appearance). */
async function makeDisplayDoc(bytes: Uint8Array): Promise<PDFDocumentProxy | undefined> {
  if (!hasByteRange(bytes)) return undefined;
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    let n = 0;
    for (const page of pdf.getPages()) {
      const annots = page.node.Annots();
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i++) {
        const a = annots.lookupMaybe(i, PDFDict);
        if (!a) continue;
        const parent = a.lookupMaybe(PDFName.of("Parent"), PDFDict);
        const ft = (a.get(PDFName.of("FT")) ?? parent?.get(PDFName.of("FT"))) as PDFName | undefined;
        if (ft?.toString() !== "/Sig") continue;
        const v = a.lookupMaybe(PDFName.of("V"), PDFDict) ?? parent?.lookupMaybe(PDFName.of("V"), PDFDict);
        if (!v?.lookupMaybe(PDFName.of("ByteRange"), PDFArray)) continue;
        // only the standard layered, text-only appearance is replaced by our stamp; every other look
        // (Podpis zaufany, Szafir, logo, handwritten image …) is shown exactly as it is in the file
        if (classifyWidget(a) !== "std") continue;
        a.delete(PDFName.of("AP"));
        const f = a.lookupMaybe(PDFName.of("F"), PDFNumber)?.asNumber() ?? 0;
        a.set(PDFName.of("F"), PDFNumber.of(f | 2));
        n++;
      }
    }
    if (!n) return undefined;
    const out = await pdf.save({ useObjectStreams: false, updateFieldAppearances: false });
    return await pdfjs.getDocument({ fontExtraProperties: true, data: out, useSystemFonts: true }).promise;
  } catch (e) {
    console.warn("display copy of the signed file failed", e);
    return undefined;
  }
}

export async function loadSource(name: string, bytes: Uint8Array, opts: { encrypted?: boolean } = {}): Promise<PdfSource> {
  const task = pdfjs.getDocument({ fontExtraProperties: true, data: bytes.slice(), useSystemFonts: true, maxImageSize: -1, stopAtErrors: false });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string };
    if (err?.name === "PasswordException") {
      throw new Error(`„${name}” jest chroniony hasłem – podaj poprawne hasło, aby go otworzyć.`);
    }
    console.error("PDF open error", e);
    const detail = (e as Error)?.message ? ` (${(e as Error).message})` : "";
    throw new Error(`Nie można otworzyć „${name}”. Plik jest uszkodzony lub nie jest dokumentem PDF.${detail}`);
  }
  // rozmiary stron pobieramy partiami równolegle – dla długich plików (zwłaszcza A3 i większych) to wyraźnie szybciej niż strona po stronie
  const sizes: { w: number; h: number }[] = new Array(doc.numPages);
  const BATCH = 12;
  for (let from = 1; from <= doc.numPages; from += BATCH) {
    const jobs: Promise<void>[] = [];
    for (let i = from; i < Math.min(doc.numPages + 1, from + BATCH); i++) {
      jobs.push(
        doc.getPage(i).then((page) => {
          const vp = page.getViewport({ scale: 1 });
          sizes[i - 1] = { w: vp.width, h: vp.height };
          page.cleanup();
        }),
      );
    }
    await Promise.all(jobs);
  }
  const displayDoc = await makeDisplayDoc(bytes);
  const src: PdfSource = { id: uid("s"), name, bytes, doc, displayDoc, sizes, encrypted: opts.encrypted };
  sources.set(src.id, src);
  return src;
}

/* ------------------------------------------------------------------ */
/* Thumbnail rendering with a small concurrency limited queue          */
/* ------------------------------------------------------------------ */

const maxConcurrent = () => Math.max(1, getPrefs().maxConcurrentThumbs || 3);
let running = 0;
const queue: (() => void)[] = [];

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      running++;
      job()
        .then(resolve, reject)
        .finally(() => {
          running--;
          while (running < maxConcurrent() && queue.length) queue.shift()!();
        });
    };
    if (running < maxConcurrent()) run();
    else queue.push(run);
  });
}

const thumbCache = new Map<string, Promise<string>>();
const THUMB_MAX = 460;

export function getThumb(srcId: string, index: number): Promise<string> {
  const key = `${srcId}:${index}`;
  let p = thumbCache.get(key);
  if (!p) {
    p = enqueue(async () => {
      const src = sources.get(srcId);
      if (!src) throw new Error("missing source");
      const page = await src.doc.getPage(index + 1);
      const vp0 = page.getViewport({ scale: 1 });
      // duże strony (A3 i większe) dostają mniejszą miniaturę – ta sama ostrość na ekranie, kilkukrotnie szybsze renderowanie
      const big = Math.max(vp0.width, vp0.height) > 900 && getPrefs().fastLargePages;
      const scale = (big ? 340 : THUMB_MAX) / Math.max(vp0.width, vp0.height);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(vp.width));
      canvas.height = Math.max(1, Math.ceil(vp.height));
      await page.render({ canvas, viewport: vp }).promise;
      page.cleanup();
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.88));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("thumb failed");
      return URL.createObjectURL(blob);
    });
    p.catch(() => thumbCache.delete(key));
    thumbCache.set(key, p);
  }
  return p;
}

/* ------------------------------------------------------------------ */
/* Full page rendering (viewer and preview dialog)                     */
/* ------------------------------------------------------------------ */

export interface RenderHandle {
  promise: Promise<void>;
  cancel: () => void;
}

/**
 * Renders a page so that its visual width is `cssWidth` css pixels (times dpr) into `target`.
 * `extraRotation` is the user rotation applied on top of the intrinsic page rotation.
 */
export function renderPageTo(
  srcId: string,
  index: number,
  extraRotation: number,
  cssWidth: number,
  dpr: number,
  target: HTMLCanvasElement,
  hideSig = false,
): RenderHandle {
  let cancelled = false;
  let task: RenderTask | null = null;
  const promise = (async () => {
    const src = sources.get(srcId);
    if (!src) return;
    const page = await (hideSig && src.displayDoc ? src.displayDoc : src.doc).getPage(index + 1);
    if (cancelled) return;
    const rotation = (page.rotate + extraRotation) % 360;
    const base = page.getViewport({ scale: 1, rotation });
    const scale = (cssWidth * dpr) / base.width;
    const vp = page.getViewport({ scale, rotation });
    const buf = document.createElement("canvas");
    buf.width = Math.max(1, Math.floor(vp.width));
    buf.height = Math.max(1, Math.floor(vp.height));
    task = page.render({ canvas: buf, viewport: vp });
    try {
      await task.promise;
    } catch (e) {
      if ((e as { name?: string })?.name === "RenderingCancelledException") return;
      throw e;
    }
    if (cancelled) return;
    target.width = buf.width;
    target.height = buf.height;
    target.getContext("2d")?.drawImage(buf, 0, 0);
    page.cleanup();
  })();
  return {
    promise,
    cancel: () => {
      cancelled = true;
      task?.cancel();
    },
  };
}

/** Rectangle in css px of the page drawn at `cssWidth` (origin = top-left of the page). */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Renders ONLY a rectangle of a page (css px at the given width) into `target`.
 * Used for very large pages (maps, drawings, plans) and high zoom levels: a canvas of the whole page would exceed what
 * the browser can allocate (blank / blurry result), a canvas of just the visible part never does.
 */
export function renderRegionTo(
  srcId: string,
  index: number,
  extraRotation: number,
  cssWidth: number,
  dpr: number,
  region: Region,
  target: HTMLCanvasElement,
  hideSig = false,
): RenderHandle {
  let cancelled = false;
  let task: RenderTask | null = null;
  const promise = (async () => {
    const src = sources.get(srcId);
    if (!src) return;
    const page = await (hideSig && src.displayDoc ? src.displayDoc : src.doc).getPage(index + 1);
    if (cancelled) return;
    const rotation = (page.rotate + extraRotation) % 360;
    const base = page.getViewport({ scale: 1, rotation });
    const scale = (cssWidth * dpr) / base.width;
    const vp = page.getViewport({ scale, rotation });
    const buf = document.createElement("canvas");
    buf.width = Math.max(1, Math.ceil(region.w * dpr));
    buf.height = Math.max(1, Math.ceil(region.h * dpr));
    task = page.render({ canvas: buf, viewport: vp, transform: [1, 0, 0, 1, -region.x * dpr, -region.y * dpr] });
    try {
      await task.promise;
    } catch (e) {
      if ((e as { name?: string })?.name === "RenderingCancelledException") return;
      throw e;
    }
    if (cancelled) return;
    target.width = buf.width;
    target.height = buf.height;
    target.getContext("2d")?.drawImage(buf, 0, 0);
    buf.width = buf.height = 0;
  })();
  return {
    promise,
    cancel: () => {
      cancelled = true;
      task?.cancel();
    },
  };
}

export function pageDims(p: { w: number; h: number; rotation: number }) {
  const swap = p.rotation % 180 !== 0;
  return swap ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

/* ------------------------------------------------------------------ */
/* Text lines (used by the text editor)                                */
/* ------------------------------------------------------------------ */

export interface TextLine {
  str: string;
  /** top-left of the line box, pt, visual page space (rotation 0) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** baseline y position */
  base: number;
  size: number;
  font: FontId;
  bold: boolean;
}

const linesCache = new Map<string, Promise<TextLine[]>>();

export function getTextLines(srcId: string, index: number): Promise<TextLine[]> {
  const key = `${srcId}:${index}`;
  let p = linesCache.get(key);
  if (!p) {
    p = (async () => {
      const src = sources.get(srcId);
      if (!src) return [];
      const page = await src.doc.getPage(index + 1);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      type Raw = { str: string; x: number; base: number; w: number; size: number; font: FontId; bold: boolean };
      const raws: Raw[] = [];
      for (const it of tc.items) {
        if (!("str" in it) || !it.str) continue;
        const tr = pdfjs.Util.transform(vp.transform, it.transform as number[]);
        const size = Math.hypot(tr[2], tr[3]);
        if (size < 1 || Math.abs(tr[1]) > size * 0.05 || tr[0] <= 0) continue;
        const style = tc.styles[it.fontName];
        const fam = (style?.fontFamily ?? "").toLowerCase();
        let name = "";
        try {
          const o = page.commonObjs.get(it.fontName) as { name?: string } | undefined;
          name = (o?.name ?? "").toLowerCase();
        } catch {
          /* font object not resolved yet */
        }
        const font: FontId =
          fam.includes("mono") || /courier|mono|consol/.test(name)
            ? "courier"
            : fam.includes("serif") && !fam.includes("sans")
              ? "times"
              : /times|georgia|garamond|serif/.test(name) && !/sans/.test(name)
                ? "times"
                : "arial";
        raws.push({
          str: it.str,
          x: tr[4],
          base: tr[5],
          w: it.width * vp.scale,
          size,
          font,
          bold: /bold|black|heavy|semibold/.test(name) || /bold/i.test(it.fontName),
        });
      }
      page.cleanup();
      // merge neighbours that sit on the same baseline into one editable line
      raws.sort((a, b) => (Math.abs(a.base - b.base) < Math.min(a.size, b.size) * 0.3 ? a.x - b.x : a.base - b.base));
      const lines: TextLine[] = [];
      let cur: (Raw & { end: number }) | null = null;
      const flush = () => {
        if (cur && cur.str.trim()) {
          const s = cur.size;
          lines.push({
            str: cur.str.replace(/\s+$/, ""),
            x: cur.x,
            y: cur.base - s * 0.88,
            w: cur.end - cur.x,
            h: s * 1.15,
            base: cur.base,
            size: s,
            font: cur.font,
            bold: cur.bold,
          });
        }
        cur = null;
      };
      for (const r of raws) {
        if (cur && Math.abs(cur.base - r.base) < Math.min(cur.size, r.size) * 0.3 && r.x - cur.end < cur.size * 0.9 && r.x - cur.end > -cur.size) {
          const gap = r.x - cur.end;
          const need = gap > cur.size * 0.15 && !/\s$/.test(cur.str) && !/^\s/.test(r.str);
          cur.str += (need ? " " : "") + r.str;
          cur.end = Math.max(cur.end, r.x + r.w);
          cur.size = Math.max(cur.size, r.size);
          cur.bold = cur.bold && r.bold;
        } else {
          flush();
          cur = { ...r, end: r.x + r.w };
        }
      }
      flush();
      return lines;
    })();
    p.catch(() => linesCache.delete(key));
    linesCache.set(key, p);
  }
  return p;
}

/* ------------------------------------------------------------------ */
/* Raster rendering of finished PDF bytes (printing)                   */
/* ------------------------------------------------------------------ */

export interface PrintImage {
  url: string;
  /** page size in pt */
  w: number;
  h: number;
}

export async function renderBytesToImages(
  bytes: Uint8Array,
  dpi: number,
  only?: number[],
  onProgress?: (done: number, total: number) => void,
): Promise<PrintImage[]> {
  const doc = await pdfjs.getDocument({ fontExtraProperties: true, data: bytes.slice(), useSystemFonts: true, maxImageSize: -1, stopAtErrors: false }).promise;
  const out: PrintImage[] = [];
  try {
    const list = (only ?? Array.from({ length: doc.numPages }, (_, k) => k + 1)).filter((n) => n >= 1 && n <= doc.numPages);
    for (const i of list) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: dpi / 72 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvas, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
      canvas.width = canvas.height = 0;
      page.cleanup();
      if (!blob) throw new Error("Nie udało się przygotować strony do druku.");
      out.push({ url: URL.createObjectURL(blob), w: base.width, h: base.height });
      onProgress?.(out.length, list.length);
    }
  } finally {
    void destroyPdf(doc);
  }
  return out;
}

/** pdfjs-dist 6.x: `PDFDocumentProxy.destroy()` zniknęło – zwalnia się je przez `loadingTask.destroy()`. Działa też w 5.x. */
export function destroyPdf(doc: PDFDocumentProxy | null | undefined): Promise<void> {
  if (!doc) return Promise.resolve();
  const d = doc as unknown as { loadingTask?: { destroy(): Promise<void> }; destroy?: () => Promise<void> };
  try {
    return Promise.resolve(d.loadingTask?.destroy ? d.loadingTask.destroy() : d.destroy?.()).catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
}

/** Opens finished PDF bytes (used by the print preview / print job). Call `destroy()` when done. */
export function openPdfBytes(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  return pdfjs.getDocument({ fontExtraProperties: true, data: bytes.slice(), useSystemFonts: true, maxImageSize: -1, stopAtErrors: false }).promise;
}
