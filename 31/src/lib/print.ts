import type { PrintImage } from "./pdf";

/** Prints already rasterised pages through a hidden iframe (works from file:// and in every browser). */
export async function printImages(images: PrintImage[], title: string): Promise<void> {
  if (!images.length) throw new Error("Brak stron do wydrukowania.");
  const sizes = new Map<string, { name: string; w: number; h: number }>();
  const key = (i: PrintImage) => `${Math.round(i.w)}x${Math.round(i.h)}`;
  for (const im of images) {
    if (!sizes.has(key(im))) sizes.set(key(im), { name: `s${sizes.size}`, w: Math.round(im.w), h: Math.round(im.h) });
  }
  const css = [...sizes.values()]
    .map((s) => `@page ${s.name}{size:${s.w}pt ${s.h}pt;margin:0}.${s.name}{page:${s.name};width:${s.w}pt;height:${s.h}pt}`)
    .join("\n");
  const first = sizes.get(key(images[0]))!;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${first.w}pt ${first.h}pt;margin:0}
html,body{margin:0;padding:0;background:#fff}
.p{overflow:hidden;break-after:page;page-break-after:always;position:relative}
.p:last-child{break-after:auto;page-break-after:auto}
.p img{display:block;width:100%;height:100%}
${css}
</style></head><body>${images
    .map((im) => `<div class="p ${sizes.get(key(im))!.name}">${im.url ? `<img src="${im.url}" alt="">` : ""}</div>`)
    .join("")}</body></html>`;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  document.body.appendChild(iframe);

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    iframe.remove();
    images.forEach((i) => i.url && URL.revokeObjectURL(i.url));
  };

  await new Promise<void>((resolve, reject) => {
    iframe.onload = async () => {
      try {
        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        if (!win || !doc) throw new Error("Nie można otworzyć okna drukowania.");
        await Promise.all(
          Array.from(doc.images).map((img) => img.decode().catch(() => undefined)),
        );
        win.addEventListener("afterprint", () => window.setTimeout(cleanup, 500));
        window.setTimeout(cleanup, 15 * 60 * 1000);
        win.focus();
        win.print();
        resolve();
      } catch (e) {
        cleanup();
        reject(e);
      }
    };
    iframe.srcdoc = html;
  });
}

/** Parses "1-3, 5, 8-" into 1-based page numbers (unique, ascending). */
export function parseRange(input: string, total: number): number[] | null {
  const out = new Set<number>();
  for (const raw of input.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d*)-(\d*)$/.exec(raw);
    if (m) {
      const a = m[1] ? parseInt(m[1], 10) : 1;
      const b = m[2] ? parseInt(m[2], 10) : total;
      if (a < 1 || b < a) return null;
      for (let n = a; n <= Math.min(b, total); n++) out.add(n);
    } else if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      if (n < 1 || n > total) return null;
      out.add(n);
    } else return null;
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}
