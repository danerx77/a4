import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";

pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();

export interface PdfSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  /** visual size (pt) of every page at rotation 0 */
  sizes: { w: number; h: number }[];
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

export async function loadSource(name: string, bytes: Uint8Array): Promise<PdfSource> {
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string };
    if (err?.name === "PasswordException") {
      throw new Error(`„${name}” jest chroniony hasłem – ta wersja nie obsługuje zaszyfrowanych plików.`);
    }
    throw new Error(`Nie można otworzyć „${name}”. Plik jest uszkodzony lub nie jest dokumentem PDF.`);
  }
  const sizes: { w: number; h: number }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    sizes.push({ w: vp.width, h: vp.height });
    page.cleanup();
  }
  const src: PdfSource = { id: uid("s"), name, bytes, doc, sizes };
  sources.set(src.id, src);
  return src;
}

/* ------------------------------------------------------------------ */
/* Thumbnail rendering with a small concurrency limited queue          */
/* ------------------------------------------------------------------ */

const MAX_CONCURRENT = 3;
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
          const next = queue.shift();
          if (next) next();
        });
    };
    if (running < MAX_CONCURRENT) run();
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
      const scale = THUMB_MAX / Math.max(vp0.width, vp0.height);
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
): RenderHandle {
  let cancelled = false;
  let task: RenderTask | null = null;
  const promise = (async () => {
    const src = sources.get(srcId);
    if (!src) return;
    const page = await src.doc.getPage(index + 1);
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

export function pageDims(p: { w: number; h: number; rotation: number }) {
  const swap = p.rotation % 180 !== 0;
  return swap ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}
