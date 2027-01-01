import { PDFDocument, PDFName, PDFPage, PDFString, degrees, type PDFImage } from "pdf-lib";
import type { DocState, FontId, ImageEdit, LinkEdit, TextEdit, Watermark } from "./types";
import { getSource } from "./pdf";
import { IN, fontInfo, stampsFor } from "./headerFooter";
import { FontSet, hexToRgb, styledWidth } from "./pdfText";
import { baselineOffset, linesOf, resolveStyle } from "./textEdit";
import { rgb } from "pdf-lib";
import { addAnnots } from "./annotExport";
import { collectOutline, writeOutline } from "./bookmarks";
import { annotIndexesOf, removeAnnotsAt } from "./fileAnnots";
import { removePageImages } from "./pdfImageRemove";
import { addFormFields, existingFieldNames, preserveSourceFields } from "./formFields";

/** Builds a real PDF from the page list of a document, baking in the header / footer. */
export async function buildPdf(doc: DocState): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const bySrc = new Map<string, number[]>();
  doc.pages.forEach((p, pos) => {
    if (!p.src) return;
    const arr = bySrc.get(p.src) ?? [];
    arr.push(pos);
    bySrc.set(p.src, arr);
  });

  const copied: (PDFPage | undefined)[] = new Array(doc.pages.length);
  for (const [srcId, positions] of bySrc) {
    const src = getSource(srcId);
    if (!src) throw new Error("Brak źródła dla jednej ze stron.");
    const pdf = await PDFDocument.load(src.bytes, { ignoreEncryption: true, updateMetadata: false });
    const seen = new Set<number>();
    const firstIdx: number[] = [];
    const firstPos: number[] = [];
    const dupPos: number[] = [];
    for (const pos of positions) {
      const idx = doc.pages[pos].index;
      if (seen.has(idx)) dupPos.push(pos);
      else {
        seen.add(idx);
        firstIdx.push(idx);
        firstPos.push(pos);
      }
    }
    // adnotacje z pliku, które użytkownik usunął w panelu komentarzy – indeksy liczone na stronie źródłowej
    const dropIdx = (pos: number) => annotIndexesOf(pdf.getPage(doc.pages[pos].index), doc.pages[pos].removedFileAnnots ?? []);
    const drops = firstPos.map(dropIdx);
    const pages = await out.copyPages(pdf, firstIdx);
    pages.forEach((pg, k) => {
      if (drops[k].length) removeAnnotsAt(pg, drops[k]);
      copied[firstPos[k]] = pg;
    });
    for (const pos of dupPos) {
      const d = dropIdx(pos);
      const [pg] = await out.copyPages(pdf, [doc.pages[pos].index]);
      if (d.length) removeAnnotsAt(pg, d);
      copied[pos] = pg;
    }
  }

  // fonts for text added / edited by the user (one FontSet per family + weight)
  const editTexts = new Map<string, { font: FontId; bold: boolean; texts: string[] }>();
  for (const p of doc.pages) {
    for (const t of p.texts ?? []) {
      const key = `${t.font}-${t.bold}`;
      const e = editTexts.get(key) ?? { font: t.font, bold: t.bold, texts: [] };
      e.texts.push(t.text);
      editTexts.set(key, e);
    }
  }
  if (doc.wm?.enabled && doc.wm.text.trim()) {
    const w = doc.wm;
    const key = `${w.font}-${w.bold}`;
    const e = editTexts.get(key) ?? { font: w.font, bold: w.bold, texts: [] };
    e.texts.push(w.text);
    editTexts.set(key, e);
  }
  const editFonts = new Map<string, FontSet>();
  for (const [key, e] of editTexts) editFonts.set(key, await FontSet.create(out, e.font, e.bold, e.texts));

  // images placed by the user
  const embedded = new Map<string, PDFImage>();
  for (const p of doc.pages) {
    for (const im of p.images ?? []) {
      if (embedded.has(im.id)) continue;
      embedded.set(im.id, im.mime === "image/jpeg" ? await out.embedJpg(im.bytes) : await out.embedPng(im.bytes));
    }
  }

  const finalPages: PDFPage[] = [];
  // pola formularza ze źródeł wracają do /AcroForm, a nazwy nowych pól nie mogą się z nimi powtarzać
  try {
    preserveSourceFields(out, copied.filter((p): p is PDFPage => !!p));
  } catch (e) {
    console.warn("zachowanie pól formularza", e);
  }
  const formNames = existingFieldNames(out);
  doc.pages.forEach((item, i) => {
    let page: PDFPage;
    if (item.src && copied[i]) {
      page = out.addPage(copied[i]!);
      if (item.removedImages?.length) removePageImages(out, page, item.removedImages.map((r) => r.rect));
    } else {
      page = out.addPage([item.w, item.h]);
    }
    if (item.texts?.length) drawEdits(page, item.texts, editFonts);
    if (item.images?.length) drawImages(page, item.images, embedded);
    if (doc.wm?.enabled && doc.wm.text.trim() && wmApplies(doc.wm, i, doc.pages.length)) drawWatermark(page, doc.wm, editFonts);
    if (item.annots?.length) addAnnots(out, page, item.annots);
    if (item.fields?.length) {
      try {
        addFormFields(out, page, item.fields, formNames);
      } catch (e) {
        console.warn("pola formularza", e);
      }
    }
    if (item.rotation) {
      const cur = page.getRotation().angle;
      page.setRotation(degrees((((cur + item.rotation) % 360) + 360) % 360));
    }
    finalPages.push(page);
  });

  // link annotations
  doc.pages.forEach((item, i) => {
    if (item.links?.length) addLinks(out, finalPages[i], item.links, finalPages);
  });

  const hf = doc.hf;
  if (hf.enabled) {
    // one embedded font set per (font, weight) – single pages may use their own font
    const texts = new Map<string, string[]>();
    const keyOf = (it: { font?: FontId; bold?: boolean }) => `${it.font ?? hf.font}|${(it.bold ?? hf.bold) ? 1 : 0}`;
    doc.pages.forEach((_, i) =>
      stampsFor(hf, doc, i).forEach((it) => {
        const k = keyOf(it);
        const arr = texts.get(k) ?? [];
        arr.push(it.text);
        texts.set(k, arr);
      }),
    );
    if (texts.size) {
      const sets = new Map<string, FontSet>();
      for (const [k, list] of texts) {
        const [f, b] = k.split("|");
        sets.set(k, await FontSet.create(out, f as FontId, b === "1", list));
      }
      const color = hexToRgb(hf.color);
      finalPages.forEach((page, i) => {
        const items = stampsFor(hf, doc, i);
        if (!items.length) return;
        const box = page.getCropBox();
        const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
        const uw = box.width;
        const uh = box.height;
        const vw = R === 90 || R === 270 ? uh : uw;
        const vh = R === 90 || R === 270 ? uw : uh;
        for (const it of items) {
          const fs = sets.get(keyOf(it));
          if (!fs) continue;
          const isz = it.size ?? hf.size;
          const baseline = fontInfo(it.font ?? hf.font).baseline;
          const mt = (it.marginV ?? hf.marginTop) * IN;
          const mb = (it.marginV ?? hf.marginBottom) * IN;
          const ml = (it.marginH ?? hf.marginLeft) * IN;
          const mr = (it.marginH ?? hf.marginRight) * IN;
          const tw = fs.width(it.text, isz);
          const vx = it.align === "l" ? ml : it.align === "r" ? vw - mr - tw : ml + (vw - ml - mr - tw) / 2;
          const vy = it.zone === "header" ? vh - mt - baseline * isz : mb + (1 - baseline) * isz;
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
          fs.draw(page, it.text, box.x + ux, box.y + uy, isz, it.color ? hexToRgb(it.color) : color, R, { underline: it.underline ?? hf.underline, opacity: it.opacity ?? hf.opacity });
        }
      });
    }
  }

  // zakładki (z plików źródłowych + własne) – tworzymy je ponownie, bo kopiowanie stron ich nie przenosi
  try {
    writeOutline(out, finalPages, await collectOutline(doc));
  } catch {
    /* zakładki nie są krytyczne – zapis pliku trwa dalej */
  }

  out.setTitle(doc.name.replace(/\.pdf$/i, ""));
  out.setProducer("PdfForge");
  out.setCreator("PdfForge");
  return out.save();
}

/** Maps a point of the visual page (origin bottom-left, rotation as the page is now) to user space. */
function toUser(R: number, uw: number, uh: number, vx: number, vy: number): [number, number] {
  switch (R) {
    case 90:
      return [uw - vy, vx];
    case 180:
      return [uw - vx, uh - vy];
    case 270:
      return [vy, uh - vx];
    default:
      return [vx, vy];
  }
}

function drawEdits(page: PDFPage, texts: TextEdit[], fonts: Map<string, FontSet>) {
  const box = page.getCropBox();
  const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const uw = box.width;
  const uh = box.height;
  const vh = R === 90 || R === 270 ? uw : uh;
  // 1) paint the original text over
  for (const t of texts) {
    if (!t.cover) continue;
    const c = t.cover;
    const [ax, ay] = toUser(R, uw, uh, c.x, vh - (c.y + c.h));
    const [bx, by] = toUser(R, uw, uh, c.x + c.w, vh - c.y);
    const col = hexToRgb(c.color);
    page.drawRectangle({
      x: box.x + Math.min(ax, bx),
      y: box.y + Math.min(ay, by),
      width: Math.abs(bx - ax),
      height: Math.abs(by - ay),
      color: rgb(col.r, col.g, col.b),
      borderWidth: 0,
    });
  }
  // 2) draw the new text
  for (const t of texts) {
    const fs = fonts.get(`${t.font}-${t.bold}`);
    if (!fs || !t.text.trim()) continue;
    const color = hexToRgb(t.color);
    const st = resolveStyle(t);
    const opts = { underline: t.underline, italic: st.italic, tracking: st.tracking, hscale: st.hscale };
    const lines = linesOf(t.text);
    const widths = lines.map((l) => styledWidth(fs, l, st.size, opts));
    const boxW = Math.max(...widths);
    lines.forEach((line, k) => {
      if (!line) return;
      const off = st.align === "center" ? (boxW - widths[k]) / 2 : st.align === "right" ? boxW - widths[k] : 0;
      const [ux, uy] = toUser(R, uw, uh, t.x + off, vh - (t.y + baselineOffset(t.font, st.size, k, st.lineH) - st.rise));
      fs.drawStyled(page, line, box.x + ux, box.y + uy, st.size, color, R, opts);
    });
  }
}

function drawImages(page: PDFPage, images: ImageEdit[], embedded: Map<string, PDFImage>) {
  const box = page.getCropBox();
  const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const uw = box.width;
  const uh = box.height;
  const vh = R === 90 || R === 270 ? uw : uh;
  for (const im of images) {
    const img = embedded.get(im.id);
    if (!img) continue;
    const [ux, uy] = toUser(R, uw, uh, im.x, vh - (im.y + im.h));
    page.drawImage(img, { x: box.x + ux, y: box.y + uy, width: im.w, height: im.h, rotate: degrees(R), opacity: im.opacity });
  }
}

export function wmApplies(wm: Watermark, pos: number, count: number): boolean {
  const p = pos + 1;
  const from = wm.rangeFrom > 0 ? wm.rangeFrom : 1;
  const to = wm.rangeTo > 0 ? Math.min(wm.rangeTo, count) : count;
  return p >= from && p <= to;
}

function drawWatermark(page: PDFPage, wm: Watermark, fonts: Map<string, FontSet>) {
  const fs = fonts.get(`${wm.font}-${wm.bold}`);
  if (!fs) return;
  const box = page.getCropBox();
  const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const uw = box.width;
  const uh = box.height;
  const vw = R === 90 || R === 270 ? uh : uw;
  const vh = R === 90 || R === 270 ? uw : uh;
  const opts = { italic: wm.italic };
  const tw = styledWidth(fs, wm.text, wm.size, opts);
  const a = (wm.angle * Math.PI) / 180;
  // text is centred on the page; vy grows upwards here
  const lift = wm.size * 0.35;
  const vx = vw / 2 - (tw / 2) * Math.cos(a) + lift * Math.sin(a);
  const vy = vh / 2 - (tw / 2) * Math.sin(a) - lift * Math.cos(a);
  const [ux, uy] = toUser(R, uw, uh, vx, vy);
  const c = hexToRgb(wm.color);
  // opacity needs the regular drawText path
  fs.drawWithOpacity(page, wm.text, box.x + ux, box.y + uy, wm.size, c, R + wm.angle, wm.opacity, !!wm.italic);
}

function addLinks(out: PDFDocument, page: PDFPage, links: LinkEdit[], all: PDFPage[]) {
  const box = page.getCropBox();
  const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const uw = box.width;
  const uh = box.height;
  const vh = R === 90 || R === 270 ? uw : uh;
  for (const l of links) {
    const [ax, ay] = toUser(R, uw, uh, l.x, vh - (l.y + l.h));
    const [bx, by] = toUser(R, uw, uh, l.x + l.w, vh - l.y);
    const rect = [box.x + Math.min(ax, bx), box.y + Math.min(ay, by), box.x + Math.max(ax, bx), box.y + Math.max(ay, by)];
    let action;
    if (l.url) {
      action = out.context.obj({ Type: "Action", S: "URI", URI: PDFString.of(l.url) });
    } else if (l.page && all[l.page - 1]) {
      action = out.context.obj({ Type: "Action", S: "GoTo", D: [all[l.page - 1].ref, PDFName.of("Fit")] });
    } else continue;
    const annot = out.context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: action });
    page.node.addAnnot(out.context.register(annot));
  }
}

export function downloadBytes(name: string, bytes: Uint8Array) {
  const file = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
