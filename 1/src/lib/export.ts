import { PDFDocument, PDFPage, degrees } from "pdf-lib";
import type { DocState } from "./types";
import { getSource } from "./pdf";
import { IN, fontInfo, stampsFor } from "./headerFooter";
import { FontSet, hexToRgb } from "./pdfText";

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
    const pages = await out.copyPages(pdf, firstIdx);
    pages.forEach((pg, k) => (copied[firstPos[k]] = pg));
    for (const pos of dupPos) {
      const [pg] = await out.copyPages(pdf, [doc.pages[pos].index]);
      copied[pos] = pg;
    }
  }

  const finalPages: PDFPage[] = [];
  doc.pages.forEach((item, i) => {
    let page: PDFPage;
    if (item.src && copied[i]) {
      page = out.addPage(copied[i]!);
    } else {
      page = out.addPage([item.w, item.h]);
    }
    if (item.rotation) {
      const cur = page.getRotation().angle;
      page.setRotation(degrees((((cur + item.rotation) % 360) + 360) % 360));
    }
    finalPages.push(page);
  });

  const hf = doc.hf;
  if (hf.enabled) {
    const all = doc.pages.flatMap((_, i) => stampsFor(hf, doc, i).map((s) => s.text));
    if (all.length) {
      const fs = await FontSet.create(out, hf.font, hf.bold, all);
      const color = hexToRgb(hf.color);
      const size = hf.size;
      const baseline = fontInfo(hf.font).baseline;
      const mt = hf.marginTop * IN;
      const mb = hf.marginBottom * IN;
      const ml = hf.marginLeft * IN;
      const mr = hf.marginRight * IN;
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
          const tw = fs.width(it.text, size);
          const vx = it.align === "l" ? ml : it.align === "r" ? vw - mr - tw : ml + (vw - ml - mr - tw) / 2;
          const vy = it.zone === "header" ? vh - mt - baseline * size : mb + (1 - baseline) * size;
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
          fs.draw(page, it.text, box.x + ux, box.y + uy, size, color, R, { underline: hf.underline, opacity: hf.opacity });
        }
      });
    }
  }

  out.setTitle(doc.name.replace(/\.pdf$/i, ""));
  out.setProducer("PdfCraft");
  out.setCreator("PdfCraft");
  return out.save();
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
