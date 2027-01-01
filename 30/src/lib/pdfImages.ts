/* Wykrywanie obrazów z pliku PDF w trybie „Edytuj plik PDF”: ramki na stronie, po kliknięciu obraz staje się
 * zwykłym obiektem (przesuwanie, skalowanie, usuwanie), a oryginał jest usuwany z treści strony przy zapisie. */
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { getSource, openPdfBytes } from "./pdf";
import { encodeImage, extractPage, imagePixels, type Box, type ImageRef } from "./pdfExtract";
import type { PdfRect } from "./pdfImageRemove";

export interface FoundImage {
  key: string;
  /** widoczny prostokąt (pt, układ strony przy obrocie 0) */
  box: Box;
  /** pełny prostokąt w układzie PDF – do usunięcia z treści */
  rect: PdfRect;
  ref: ImageRef;
}

const cache = new Map<string, Promise<FoundImage[]>>();

export function findPageImages(srcId: string, index: number): Promise<FoundImage[]> {
  const key = `${srcId}:${index}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const src = getSource(srcId);
      if (!src) return [];
      const page = await src.doc.getPage(index + 1);
      const vp = page.getViewport({ scale: 1 });
      const content = await extractPage(page, pdfjs.OPS as unknown as Record<string, number>);
      return content.images
        .filter((r) => r.w >= 8 && r.h >= 8)
        .slice(0, 80)
        .map((ref, i) => {
          const [x0, y0] = vp.convertToPdfPoint(ref.x, ref.y);
          const [x1, y1] = vp.convertToPdfPoint(ref.x + ref.w, ref.y + ref.h);
          const b = ref.clip ?? ref;
          return { key: `${key}:${i}`, box: { x: b.x, y: b.y, w: b.w, h: b.h }, rect: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)] as PdfRect, ref };
        });
    })().catch((e) => {
      console.warn("wykrywanie obrazów", e);
      cache.delete(key);
      return [];
    });
    cache.set(key, p);
  }
  return p;
}

/** piksele wykrytego obrazu jako PNG / JPEG (do przesuwania i eksportu).
 *  Czytamy z OSOBNO otwartej kopii: dokument podglądu zwalnia dane obrazów po narysowaniu strony. */
export async function grabImage(srcId: string, index: number, img: FoundImage): Promise<{ bytes: Uint8Array; mime: "image/png" | "image/jpeg" } | null> {
  const src = getSource(srcId);
  if (!src) return null;
  const doc = await openPdfBytes(src.bytes);
  try {
    const page = await doc.getPage(index + 1);
    const content = await extractPage(page, pdfjs.OPS as unknown as Record<string, number>);
    const ref = content.images.find((r) => Math.abs(r.x - img.ref.x) < 0.5 && Math.abs(r.y - img.ref.y) < 0.5 && Math.abs(r.w - img.ref.w) < 0.5 && Math.abs(r.h - img.ref.h) < 0.5);
    const got = ref ? await imagePixels(page, ref) : null;
    if (!got) return null;
    const enc = await encodeImage(got.px);
    return { bytes: enc.bytes, mime: enc.ext === "jpeg" ? "image/jpeg" : "image/png" };
  } finally {
    await doc.loadingTask.destroy();
  }
}
