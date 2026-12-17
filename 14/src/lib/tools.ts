import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField } from "pdf-lib";
import { openPdfBytes } from "./pdf";
import { FontSet } from "./pdfText";
import { PAPERS, type PaperId } from "./printEngine";

const MM = 72 / 25.4;

export const bytesToFile = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], /\.pdf$/i.test(name) ? name : `${name}.pdf`, { type: "application/pdf" });

export function downloadBlob(name: string, data: Blob | Uint8Array, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, "");
export const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/* ------------------------------------------------------------------ */
/* ZIP (stored, no compression) – enough to hand over many images       */
/* ------------------------------------------------------------------ */

let crcTable: Uint32Array | null = null;
function crc32(buf: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const local = new Uint8Array(30 + name.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, f.bytes.length, true);
    dv.setUint32(22, f.bytes.length, true);
    dv.setUint16(26, name.length, true);
    local.set(name, 30);
    chunks.push(local, f.bytes);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.bytes.length, true);
    cv.setUint32(24, f.bytes.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += local.length + f.bytes.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Export                                                               */
/* ------------------------------------------------------------------ */

async function canvasBlob(canvas: HTMLCanvasElement, mime: string, q?: number): Promise<Blob> {
  const b = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, q));
  if (!b) throw new Error("Nie udało się zapisać obrazu strony.");
  return b;
}

/** renders pages (1-based numbers) of finished PDF bytes to PNG / JPEG files */
export async function renderPagesToImages(
  bytes: Uint8Array,
  pages: number[],
  dpi: number,
  format: "png" | "jpeg",
  base: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const pdf = await openPdfBytes(bytes);
  const out: { name: string; bytes: Uint8Array }[] = [];
  const digits = String(pdf.numPages).length;
  for (let i = 0; i < pages.length; i++) {
    const n = pages[i];
    const page = await pdf.getPage(n);
    const vp = page.getViewport({ scale: dpi / 72 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport: vp }).promise;
    const blob = await canvasBlob(canvas, format === "png" ? "image/png" : "image/jpeg", 0.92);
    out.push({ name: `${base}-${String(n).padStart(digits, "0")}.${format === "png" ? "png" : "jpg"}`, bytes: new Uint8Array(await blob.arrayBuffer()) });
    page.cleanup();
    canvas.width = canvas.height = 0;
    onProgress?.(i + 1, pages.length);
  }
  return out;
}

export async function extractText(bytes: Uint8Array, pages: number[]): Promise<string> {
  const pdf = await openPdfBytes(bytes);
  const parts: string[] = [];
  for (const n of pages) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    let s = "";
    for (const it of tc.items) {
      if ("str" in it) s += it.str + (it.hasEOL ? "\n" : "");
    }
    parts.push(`--- Strona ${n} ---\n${s.trim()}\n`);
    page.cleanup();
  }
  return parts.join("\n");
}

/** copy of the chosen pages as a new PDF */
export async function extractPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pages.map((n) => n - 1));
  copied.forEach((p) => out.addPage(p));
  out.setProducer("PdfCraft");
  return out.save();
}

/* ------------------------------------------------------------------ */
/* Create                                                               */
/* ------------------------------------------------------------------ */

export function paperSize(id: PaperId, landscape: boolean): [number, number] {
  const p = PAPERS[id];
  const w = p.w * MM;
  const h = p.h * MM;
  return landscape ? [h, w] : [w, h];
}

export async function createBlankPdf(id: PaperId, landscape: boolean, count: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [w, h] = paperSize(id, landscape);
  for (let i = 0; i < count; i++) pdf.addPage([w, h]);
  pdf.setProducer("PdfCraft");
  return pdf.save();
}

async function imageToPng(file: File): Promise<{ bytes: Uint8Array; w: number; h: number; jpeg: boolean }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isJpeg = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
  const isPng = file.type === "image/png" || /\.png$/i.test(file.name);
  const bmp = await createImageBitmap(file);
  if (isJpeg || isPng) return { bytes: buf, w: bmp.width, h: bmp.height, jpeg: isJpeg };
  // gif / bmp / webp … → png through a canvas
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0);
  const blob = await canvasBlob(canvas, "image/png");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: bmp.width, h: bmp.height, jpeg: false };
}

/** every image becomes one page ("fit" = A4 / chosen paper with margin, "image" = page of the size of the picture) */
export async function createFromImages(files: File[], mode: "image" | "fit", id: PaperId, landscape: "auto" | boolean, margin: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const f of files) {
    const im = await imageToPng(f);
    const img = im.jpeg ? await pdf.embedJpg(im.bytes) : await pdf.embedPng(im.bytes);
    if (mode === "image") {
      const k = 72 / 96;
      const page = pdf.addPage([im.w * k, im.h * k]);
      page.drawImage(img, { x: 0, y: 0, width: im.w * k, height: im.h * k });
    } else {
      const land = landscape === "auto" ? im.w > im.h : landscape;
      const [pw, ph] = paperSize(id, land);
      const page = pdf.addPage([pw, ph]);
      const m = margin * MM;
      const s = Math.min((pw - 2 * m) / im.w, (ph - 2 * m) / im.h);
      const w = im.w * s;
      const h = im.h * s;
      page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    }
  }
  pdf.setProducer("PdfCraft");
  return pdf.save();
}

export async function createFromText(text: string, id: PaperId, size: number, font: "arial" | "times" | "courier"): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fs = await FontSet.create(pdf, font, false, [text]);
  const [pw, ph] = paperSize(id, false);
  const m = 20 * MM;
  const lineH = size * 1.35;
  const maxW = pw - 2 * m;
  const lines: string[] = [];
  for (const raw of text.replace(/\r/g, "").replace(/\t/g, "    ").split("\n")) {
    if (!raw.trim()) {
      lines.push("");
      continue;
    }
    let cur = "";
    for (const word of raw.split(/(\s+)/)) {
      const t = cur + word;
      if (cur && fs.width(t, size) > maxW) {
        lines.push(cur.trimEnd());
        cur = word.trimStart();
      } else cur = t;
    }
    lines.push(cur.trimEnd());
  }
  let page = pdf.addPage([pw, ph]);
  let y = ph - m - size;
  for (const l of lines) {
    if (y < m) {
      page = pdf.addPage([pw, ph]);
      y = ph - m - size;
    }
    if (l) fs.draw(page, l, m, y, size, { r: 0, g: 0, b: 0 }, 0, {});
    y -= lineH;
  }
  pdf.setProducer("PdfCraft");
  return pdf.save();
}

/* ------------------------------------------------------------------ */
/* Compress                                                             */
/* ------------------------------------------------------------------ */

export type CompressLevel = "lossless" | "medium" | "high";
export const COMPRESS_LEVELS: Record<CompressLevel, { label: string; desc: string; dpi: number; q: number }> = {
  lossless: { label: "Optymalizacja struktury", desc: "Bez utraty jakości – tekst zostaje zaznaczalny. Zysk zwykle niewielki.", dpi: 0, q: 0 },
  medium: { label: "Średnia", desc: "Strony jako obrazy 150 dpi (JPEG 70%). Dobre do ekranu i poczty.", dpi: 150, q: 0.7 },
  high: { label: "Maksymalna", desc: "Strony jako obrazy 100 dpi (JPEG 50%). Najmniejszy plik, tekst nie jest zaznaczalny.", dpi: 100, q: 0.5 },
};

export async function compressPdf(bytes: Uint8Array, level: CompressLevel, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const cfg = COMPRESS_LEVELS[level];
  if (!cfg.dpi) {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    pdf.setProducer("PdfCraft");
    return pdf.save({ useObjectStreams: true, addDefaultPage: false });
  }
  const src = await openPdfBytes(bytes);
  const out = await PDFDocument.create();
  for (let n = 1; n <= src.numPages; n++) {
    const page = await src.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: cfg.dpi / 72 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport: vp }).promise;
    const blob = await canvasBlob(canvas, "image/jpeg", cfg.q);
    const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const p = out.addPage([base.width, base.height]);
    p.drawImage(img, { x: 0, y: 0, width: base.width, height: base.height });
    page.cleanup();
    canvas.width = canvas.height = 0;
    onProgress?.(n, src.numPages);
  }
  out.setProducer("PdfCraft");
  return out.save({ useObjectStreams: true });
}

/* ------------------------------------------------------------------ */
/* Forms                                                                */
/* ------------------------------------------------------------------ */

export type FormFieldInfo =
  | { kind: "text"; name: string; value: string; multiline: boolean }
  | { kind: "check"; name: string; value: boolean }
  | { kind: "choice"; name: string; value: string; options: string[] };

export async function listFormFields(bytes: Uint8Array): Promise<FormFieldInfo[]> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out: FormFieldInfo[] = [];
  for (const f of pdf.getForm().getFields()) {
    const name = f.getName();
    if (f instanceof PDFTextField) out.push({ kind: "text", name, value: f.getText() ?? "", multiline: f.isMultiline() });
    else if (f instanceof PDFCheckBox) out.push({ kind: "check", name, value: f.isChecked() });
    else if (f instanceof PDFDropdown || f instanceof PDFOptionList) out.push({ kind: "choice", name, value: f.getSelected()[0] ?? "", options: f.getOptions() });
    else if (f instanceof PDFRadioGroup) out.push({ kind: "choice", name, value: f.getSelected() ?? "", options: f.getOptions() });
  }
  return out;
}

export async function fillFormFields(bytes: Uint8Array, values: Record<string, string | boolean>, flatten: boolean): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const form = pdf.getForm();
  for (const [name, v] of Object.entries(values)) {
    try {
      const f = form.getField(name);
      if (f instanceof PDFTextField) f.setText(String(v));
      else if (f instanceof PDFCheckBox) (v ? f.check() : f.uncheck());
      else if (f instanceof PDFDropdown) {
        if (v) f.select(String(v));
      } else if (f instanceof PDFOptionList) {
        if (v) f.select(String(v));
      } else if (f instanceof PDFRadioGroup) {
        if (v) f.select(String(v));
      }
    } catch (e) {
      console.warn("field", name, e);
    }
  }
  try {
    form.updateFieldAppearances();
  } catch {
    /* fonts without Polish letters – keep the values anyway */
  }
  if (flatten) form.flatten();
  return pdf.save();
}

/* ------------------------------------------------------------------ */
/* Images drawn with canvas (stamps, typed text, signatures)            */
/* ------------------------------------------------------------------ */

export interface TextImageOpts {
  lines: string[];
  color: string;
  font?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  border?: boolean;
  fill?: string;
  /** degrees, counter clockwise */
  rotate?: number;
  opacity?: number;
  align?: "left" | "center";
}

const SCALE = 4;

/** draws text lines (optionally in a frame) to a PNG; returns the size in points */
export async function renderTextImage(o: TextImageOpts): Promise<{ bytes: Uint8Array; w: number; h: number; url: string }> {
  const size = (o.size ?? 20) * SCALE;
  const font = `${o.italic ? "italic " : ""}${o.bold ? "bold " : ""}${size}px ${o.font ?? "Arial, Helvetica, sans-serif"}`;
  const m = document.createElement("canvas").getContext("2d")!;
  m.font = font;
  const tw = Math.max(...o.lines.map((l) => m.measureText(l).width), 1);
  const pad = o.border ? size * 0.45 : size * 0.15;
  const lh = size * 1.2;
  const w = Math.ceil(tw + pad * 2);
  const h = Math.ceil(lh * o.lines.length + pad * 2 - (lh - size) * 0.3);
  const rad = ((o.rotate ?? 0) * Math.PI) / 180;
  const cw = Math.ceil(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)));
  const ch = Math.ceil(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate(-rad);
  ctx.translate(-w / 2, -h / 2);
  ctx.globalAlpha = o.opacity ?? 1;
  if (o.fill) {
    ctx.fillStyle = o.fill;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.strokeStyle = o.color;
  ctx.fillStyle = o.color;
  if (o.border) {
    ctx.lineWidth = size * 0.12;
    const r = size * 0.3;
    const b = ctx.lineWidth / 2;
    ctx.beginPath();
    ctx.roundRect(b, b, w - 2 * b, h - 2 * b, r);
    ctx.stroke();
  }
  ctx.font = font;
  ctx.textBaseline = "top";
  ctx.textAlign = o.align === "left" ? "left" : "center";
  o.lines.forEach((l, i) => ctx.fillText(l, o.align === "left" ? pad : w / 2, pad + i * lh));
  const blob = await canvasBlob(canvas, "image/png");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: cw / SCALE, h: ch / SCALE, url: URL.createObjectURL(blob) };
}

export async function canvasToImage(canvas: HTMLCanvasElement, wPt: number): Promise<{ bytes: Uint8Array; w: number; h: number; url: string }> {
  const blob = await canvasBlob(canvas, "image/png");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: wPt, h: (wPt * canvas.height) / canvas.width, url: URL.createObjectURL(blob) };
}

export const STAMPS: { id: string; label: string; lines: string[]; color: string }[] = [
  { id: "approved", label: "ZATWIERDZONO", lines: ["ZATWIERDZONO"], color: "#1a8f3c" },
  { id: "rejected", label: "ODRZUCONO", lines: ["ODRZUCONO"], color: "#c0392b" },
  { id: "confidential", label: "POUFNE", lines: ["POUFNE"], color: "#c0392b" },
  { id: "draft", label: "SZKIC", lines: ["SZKIC"], color: "#1a5fb4" },
  { id: "copy", label: "KOPIA", lines: ["KOPIA"], color: "#1a5fb4" },
  { id: "final", label: "OSTATECZNE", lines: ["OSTATECZNE"], color: "#1a8f3c" },
  { id: "urgent", label: "PILNE", lines: ["PILNE"], color: "#e07b00" },
  { id: "checked", label: "SPRAWDZONO", lines: ["SPRAWDZONO"], color: "#1a8f3c" },
  { id: "received", label: "OTRZYMANO", lines: ["OTRZYMANO"], color: "#6a3fb5" },
  { id: "paid", label: "ZAPŁACONO", lines: ["ZAPŁACONO"], color: "#1a8f3c" },
  { id: "void", label: "UNIEWAŻNIONO", lines: ["UNIEWAŻNIONO"], color: "#c0392b" },
];

/* ------------------------------------------------------------------ */
/* OCR                                                                  */
/* ------------------------------------------------------------------ */

export interface OcrProgress {
  page: number;
  total: number;
  status: string;
  /** 0 – 1 inside the current page */
  p: number;
}

interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Recognises the text of the chosen pages and puts it on them as an invisible layer, so the result is searchable and
 * selectable (like "Skanuj i wykonaj OCR" in Acrobat). The pictures of the pages stay untouched.
 * Language data is downloaded by tesseract.js on first use (internet connection needed once).
 */
export async function ocrPdf(bytes: Uint8Array, pages: number[], langs: string, dpi: number, onProgress: (p: OcrProgress) => void, isCancelled: () => boolean): Promise<{ bytes: Uint8Array; words: number }> {
  const { createWorker } = await import("tesseract.js");
  let cur: OcrProgress = { page: 0, total: pages.length, status: "Uruchamianie silnika OCR…", p: 0 };
  onProgress(cur);
  const worker = await createWorker(langs, 1, {
    logger: (m: { status: string; progress: number }) => {
      cur = { ...cur, status: m.status === "recognizing text" ? "Rozpoznawanie tekstu…" : m.status.includes("load") || m.status.includes("init") ? "Pobieranie danych języka…" : m.status, p: m.progress };
      onProgress(cur);
    },
  });
  try {
    const src = await openPdfBytes(bytes);
    const found = new Map<number, { words: OcrWord[]; w: number; h: number }>();
    let total = 0;
    for (let i = 0; i < pages.length; i++) {
      if (isCancelled()) throw new Error("Przerwano.");
      const n = pages[i];
      cur = { page: i + 1, total: pages.length, status: `Strona ${n}: renderowanie…`, p: 0 };
      onProgress(cur);
      const page = await src.getPage(n);
      const vp = page.getViewport({ scale: dpi / 72 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport: vp }).promise;
      const res = await worker.recognize(canvas, {}, { blocks: true });
      const words: OcrWord[] = [];
      for (const b of res.data.blocks ?? [])
        for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) if (w.text.trim() && w.confidence > 25) words.push({ text: w.text, ...w.bbox });
      found.set(n, { words, w: canvas.width, h: canvas.height });
      total += words.length;
      page.cleanup();
      canvas.width = canvas.height = 0;
    }
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const all = [...found.values()].flatMap((f) => f.words.map((w) => w.text));
    const fs = await FontSet.create(pdf, "arial", false, all);
    for (const [n, f] of found) {
      const page = pdf.getPage(n - 1);
      const box = page.getCropBox();
      const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
      const uw = box.width;
      const uh = box.height;
      const vw = R === 90 || R === 270 ? uh : uw;
      const vh = R === 90 || R === 270 ? uw : uh;
      const k = vw / f.w;
      for (const w of f.words) {
        const bw = (w.x1 - w.x0) * k;
        const bh = (w.y1 - w.y0) * k;
        const natural = fs.width(w.text, 10);
        if (!natural || bw < 1) continue;
        const size = Math.max(2, Math.min(bw / natural * 10, bh * 1.6));
        const vx = w.x0 * k;
        const vy = vh - w.y1 * k + bh * 0.2;
        let ux = vx;
        let uy = vy;
        switch (R) {
          case 90:
            ux = uw - vy;
            uy = vx;
            break;
          case 180:
            ux = uw - vx;
            uy = uh - vy;
            break;
          case 270:
            ux = vy;
            uy = uh - vx;
            break;
        }
        try {
          fs.draw(page, w.text, box.x + ux, box.y + uy, size, { r: 0, g: 0, b: 0 }, R, { opacity: 0 });
        } catch {
          /* a glyph the font cannot draw */
        }
      }
    }
    pdf.setProducer("PdfCraft OCR");
    return { bytes: await pdf.save(), words: total };
  } finally {
    await worker.terminate();
  }
}
