/* Narzędzia dokumentu oparte na pdf-lib: podział, kadrowanie stron, usuwanie ukrytych informacji, tło strony. */
import { PDFArray, PDFDict, PDFDocument, PDFName, rgb } from "pdf-lib";

const MM = 72 / 25.4;

/* ---------------- podział dokumentu ---------------- */

export type SplitMode = "every" | "ranges" | "single";

export interface SplitPart {
  /** nazwa części (dopisywana do nazwy pliku) */
  label: string;
  /** numery stron (od 1) */
  pages: number[];
}

/** Plan podziału: co N stron / każda strona osobno / własne zakresy (np. „1-3, 4-4, 5-10”). */
export function planSplit(total: number, mode: SplitMode, n: number, ranges: string): SplitPart[] {
  const parts: SplitPart[] = [];
  if (mode === "single") {
    for (let i = 1; i <= total; i++) parts.push({ label: `strona ${i}`, pages: [i] });
  } else if (mode === "every") {
    const k = Math.max(1, Math.floor(n) || 1);
    for (let s = 1; s <= total; s += k) {
      const e = Math.min(total, s + k - 1);
      parts.push({ label: s === e ? `strona ${s}` : `strony ${s}-${e}`, pages: Array.from({ length: e - s + 1 }, (_, i) => s + i) });
    }
  } else {
    // każdy zakres oddzielony przecinkiem lub średnikiem = osobny plik
    for (const chunk of ranges.split(/[;,]/).map((x) => x.trim()).filter(Boolean)) {
      const m = /^(\d+)\s*-\s*(\d+)$/.exec(chunk) ?? /^(\d+)$/.exec(chunk);
      if (!m) throw new Error(`Niepoprawny zakres: „${chunk}”. Użyj np. 1-3, 4-4, 5-10.`);
      let a = parseInt(m[1], 10);
      let b = parseInt(m[2] ?? m[1], 10);
      if (a > b) [a, b] = [b, a];
      a = Math.max(1, a);
      b = Math.min(total, b);
      if (a > total) throw new Error(`Zakres „${chunk}” wykracza poza dokument (${total} str.).`);
      parts.push({ label: a === b ? `strona ${a}` : `strony ${a}-${b}`, pages: Array.from({ length: b - a + 1 }, (_, i) => a + i) });
    }
  }
  if (!parts.length) throw new Error("Brak części do utworzenia.");
  return parts;
}

export async function splitPdf(bytes: Uint8Array, parts: SplitPart[]): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out: { name: string; bytes: Uint8Array }[] = [];
  for (let i = 0; i < parts.length; i++) {
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(src, parts[i].pages.map((n) => n - 1));
    copied.forEach((p) => doc.addPage(p));
    doc.setProducer("PdfForge");
    out.push({ name: `${String(i + 1).padStart(2, "0")} - ${parts[i].label}.pdf`, bytes: await doc.save() });
  }
  return out;
}

/* ---------------- kadrowanie stron ---------------- */

export interface CropMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Przycina widoczny obszar wybranych stron o podane marginesy (mm) – ustawia CropBox, treść nie jest kasowana. */
export async function cropPdf(bytes: Uint8Array, pages: number[], m: CropMargins): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const all = doc.getPages();
  for (const n of pages) {
    const p = all[n - 1];
    if (!p) continue;
    const box = p.getMediaBox();
    const x = box.x + m.left * MM;
    const y = box.y + m.bottom * MM;
    const w = box.width - (m.left + m.right) * MM;
    const h = box.height - (m.top + m.bottom) * MM;
    if (w < 20 || h < 20) throw new Error(`Strona ${n}: marginesy są zbyt duże – nic by nie zostało.`);
    p.setCropBox(x, y, w, h);
  }
  doc.setProducer("PdfForge");
  return doc.save();
}

/* ---------------- tło strony ---------------- */

/** Jednolite tło pod treścią wybranych stron. */
export async function addBackground(bytes: Uint8Array, pages: number[], hex: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error("Kolor tła musi mieć postać #RRGGBB.");
  const v = parseInt(m[1], 16);
  const c = rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
  const all = doc.getPages();
  for (const n of pages) {
    const p = all[n - 1];
    if (!p) continue;
    const b = p.getMediaBox();
    const ref = doc.context.register(doc.context.flateStream(`q ${c.red} ${c.green} ${c.blue} rg ${b.x} ${b.y} ${b.width} ${b.height} re f Q\n`));
    const cur = p.node.get(PDFName.of("Contents"));
    const arr = doc.context.obj([ref]) as PDFArray;
    if (cur instanceof PDFArray) for (let i = 0; i < cur.size(); i++) arr.push(cur.get(i));
    else if (cur) arr.push(cur);
    p.node.set(PDFName.of("Contents"), arr);
  }
  doc.setProducer("PdfForge");
  return doc.save();
}

/* ---------------- usuwanie ukrytych informacji ---------------- */

export interface SanitizeOpts {
  info: boolean;
  xmp: boolean;
  scripts: boolean;
  attachments: boolean;
  outline: boolean;
  thumbs: boolean;
}

export const SANITIZE_LABELS: Record<keyof SanitizeOpts, string> = {
  info: "Informacje o dokumencie (tytuł, autor, temat, słowa kluczowe)",
  xmp: "Metadane XMP",
  scripts: "JavaScript i automatyczne akcje",
  attachments: "Załączone pliki",
  outline: "Zakładki",
  thumbs: "Miniatury stron",
};

export async function sanitizePdf(bytes: Uint8Array, o: SanitizeOpts): Promise<{ bytes: Uint8Array; removed: string[] }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const cat = doc.catalog;
  const removed: string[] = [];
  const names = cat.lookupMaybe(PDFName.of("Names"), PDFDict);
  if (o.info) {
    doc.setTitle("");
    doc.setAuthor("");
    doc.setSubject("");
    doc.setKeywords([]);
    doc.setCreator("");
    removed.push("informacje o dokumencie");
  }
  if (o.xmp && cat.has(PDFName.of("Metadata"))) {
    cat.delete(PDFName.of("Metadata"));
    removed.push("metadane XMP");
  }
  if (o.scripts) {
    let any = false;
    for (const k of ["OpenAction", "AA"]) {
      if (cat.has(PDFName.of(k))) {
        cat.delete(PDFName.of(k));
        any = true;
      }
    }
    if (names?.has(PDFName.of("JavaScript"))) {
      names.delete(PDFName.of("JavaScript"));
      any = true;
    }
    for (const p of doc.getPages()) {
      if (p.node.has(PDFName.of("AA"))) {
        p.node.delete(PDFName.of("AA"));
        any = true;
      }
    }
    if (any) removed.push("skrypty i akcje");
  }
  if (o.attachments && names?.has(PDFName.of("EmbeddedFiles"))) {
    names.delete(PDFName.of("EmbeddedFiles"));
    removed.push("załączniki");
  }
  if (o.outline && cat.has(PDFName.of("Outlines"))) {
    cat.delete(PDFName.of("Outlines"));
    removed.push("zakładki");
  }
  if (o.thumbs) {
    let any = false;
    for (const p of doc.getPages()) {
      if (p.node.has(PDFName.of("Thumb"))) {
        p.node.delete(PDFName.of("Thumb"));
        any = true;
      }
    }
    if (any) removed.push("miniatury");
  }
  doc.setProducer("PdfForge");
  return { bytes: await doc.save(), removed };
}

/** odwrócenie kolejności wszystkich stron (narzędzie „Reverse pages” znane z pdfcraft) */
export async function reversePdf(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, src.getPageIndices().reverse());
  copied.forEach((p) => out.addPage(p));
  out.setProducer("PdfForge");
  return out.save();
}
