/* Przeglądarkowa część konwersji PDF → Word: otwarcie PDF w pdf.js, dopasowanie szerokości czcionek
 * zainstalowanych w systemie (canvas) i zrzuty grafiki wektorowej (wykresy, logotypy). Silnik: `pdfToDocx.ts`. */
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { openPdfBytes } from "./pdf";
import { pdfToDocx, type PdfToDocxOptions, type PdfToDocxResult } from "./pdfToDocx";
import type { Box } from "./pdfExtract";

function fontMeasurer(): PdfToDocxOptions["measure"] {
  const ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!ctx) return undefined;
  const available = new Map<string, boolean>();
  const probe = "mmmmmmmmmmlli WAWA 1234567890";
  const installed = (font: string) => {
    let ok = available.get(font);
    if (ok === undefined) {
      // czcionka jest dostępna, gdy daje inną szerokość niż co najmniej jedna z czcionek zastępczych
      ok = ["monospace", "serif"].some((generic) => {
        ctx.font = `72px ${generic}`;
        const a = ctx.measureText(probe).width;
        ctx.font = `72px "${font}", ${generic}`;
        return Math.abs(ctx.measureText(probe).width - a) > 0.5;
      });
      available.set(font, ok);
    }
    return ok;
  };
  return (text, font, bold, italic, size) => {
    const name = font.replace(/["\\]/g, "");
    if (!installed(name)) return null;
    ctx.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}100px "${name}"`;
    ctx.fontKerning = "none";
    return (ctx.measureText(text).width * size) / 100;
  };
}

export async function buildLayoutDocx(bytes: Uint8Array, opts: Omit<PdfToDocxOptions, "measure" | "renderRegion">): Promise<PdfToDocxResult> {
  const doc = await openPdfBytes(bytes);
  const renderRegion = async (pageNo: number, box: Box): Promise<Uint8Array | null> => {
    const page = await doc.getPage(pageNo);
    const scale = Math.min(3, 2400 / Math.max(box.w, box.h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(box.w * scale));
    canvas.height = Math.max(1, Math.round(box.h * scale));
    await page.render({ canvas, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, -box.x * scale, -box.y * scale] }).promise;
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    canvas.width = canvas.height = 0;
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  };
  try {
    return await pdfToDocx(doc, pdfjs.OPS as unknown as Record<string, number>, { ...opts, measure: fontMeasurer(), renderRegion });
  } finally {
    await doc.loadingTask.destroy();
  }
}
