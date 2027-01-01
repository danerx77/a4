/* Warstwa zaznaczania w widoku dokumentu (jak w czytnikach PDF): prawdziwy tekst do zaznaczania i kopiowania (warstwa pdf.js),
 * zdjęcia i grafiki wektorowe do kliknięcia (kopiuj / zapisz PNG), działające odnośniki i informacja o skanie bez tekstu.
 * Działa przy narzędziu „Zaznaczanie” (strzałka). Canvas strony pozostaje bez zmian – warstwa leży nad nim. */
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { Copy, Download, ScanText } from "lucide-react";
import { getSource, pageDims, renderRegionTo } from "../lib/pdf";
import { grabImage, type FoundImage } from "../lib/pdfImages";
import { extractPage, type Box } from "../lib/pdfExtract";
import { dialog } from "../lib/commands";
import type { PageItem } from "../lib/types";
import { useStore } from "../store";

interface Graphic {
  key: string;
  /** % szerokości / wysokości widocznej (obróconej) strony */
  left: number;
  top: number;
  width: number;
  height: number;
  /** zdjęcie – kopiujemy oryginalne piksele; null = grafika wektorowa (render wycinka strony) */
  image: FoundImage | null;
}

interface LinkBox {
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** prostokąt w układzie strony (obrót 0) → procenty strony obróconej przez użytkownika */
function place(b: Box, page: PageItem) {
  const W = page.w;
  const H = page.h;
  const r = ((page.rotation % 360) + 360) % 360;
  const v =
    r === 90 ? { x: H - b.y - b.h, y: b.x, w: b.h, h: b.w } : r === 180 ? { x: W - b.x - b.w, y: H - b.y - b.h, w: b.w, h: b.h } : r === 270 ? { x: b.y, y: W - b.x - b.w, w: b.h, h: b.w } : b;
  const d = pageDims(page);
  return { left: (v.x / d.w) * 100, top: (v.y / d.h) * 100, width: (v.w / d.w) * 100, height: (v.h / d.h) * 100 };
}

const toPng = async (blob: Blob): Promise<Blob> => {
  if (blob.type === "image/png") return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Nie udało się zapisać obrazu"))), "image/png"));
};

export function SelectLayer({ page, width }: { page: PageItem; width: number }) {
  const { notify } = useStore();
  const rootRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [graphics, setGraphics] = useState<Graphic[]>([]);
  const [links, setLinks] = useState<LinkBox[]>([]);
  const [scanned, setScanned] = useState(false);
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => setVisible(es.some((e) => e.isIntersecting)), { rootMargin: "500px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // tekst – przebudowa po zmianie strony / powiększenia
  useEffect(() => {
    const box = textRef.current;
    const src = getSource(page.src);
    if (!box || !visible || !src) return;
    let layer: InstanceType<typeof pdfjs.TextLayer> | null = null;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        const p = await (src.displayDoc ?? src.doc).getPage(page.index + 1);
        const rotation = (p.rotate + page.rotation) % 360;
        const base = p.getViewport({ scale: 1, rotation });
        const viewport = p.getViewport({ scale: width / base.width, rotation });
        const content = await p.getTextContent();
        if (cancelled) return;
        box.replaceChildren();
        box.style.setProperty("--total-scale-factor", String(viewport.scale));
        layer = new pdfjs.TextLayer({ textContentSource: content, container: box, viewport });
        await layer.render();
        const end = document.createElement("div");
        end.className = "endOfContent";
        box.append(end);
      } catch (e) {
        if (!cancelled) console.warn("[PdfForge] warstwa tekstu", e);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      layer?.cancel();
    };
  }, [visible, page.src, page.index, page.rotation, width]);

  // zdjęcia, grafiki i odnośniki – niezależne od powiększenia
  useEffect(() => {
    const src = getSource(page.src);
    if (!visible || !src) return;
    let cancelled = false;
    (async () => {
      try {
        const p = await src.doc.getPage(page.index + 1);
        const vp = p.getViewport({ scale: 1 });
        const content = await extractPage(p, pdfjs.OPS as unknown as Record<string, number>);
        const annots = await p.getAnnotations();
        const text = await p.getTextContent();
        if (cancelled) return;
        const pageArea = vp.width * vp.height;
        const images: Graphic[] = content.images
          .filter((r) => r.w >= 12 && r.h >= 12)
          .slice(0, 80)
          .map((ref, i) => {
            const b = ref.clip ?? ref;
            const [x0, y0] = vp.convertToPdfPoint(ref.x, ref.y);
            const [x1, y1] = vp.convertToPdfPoint(ref.x + ref.w, ref.y + ref.h);
            return {
              key: `i${i}`,
              ...place(b, page),
              image: { key: `sel:${i}`, box: { x: b.x, y: b.y, w: b.w, h: b.h }, rect: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], ref },
            };
          });
        const vectors: Graphic[] = content.curves
          .filter((b) => b.w >= 30 && b.h >= 30 && b.w * b.h < pageArea * 0.8)
          .slice(0, 30)
          .map((b, i) => ({ key: `v${i}`, ...place(b, page), image: null }));
        setGraphics([...vectors, ...images]);
        const hasText = text.items.some((it) => "str" in it && it.str.trim() !== "");
        setScanned(!hasText && content.images.some((r) => r.w * r.h > pageArea * 0.6));
        setLinks(
          (annots as { subtype?: string; url?: string; rect: number[] }[])
            .filter((a) => a.subtype === "Link" && a.url)
            .map((a) => {
              const [x0, y0] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
              const [x1, y1] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
              return { url: a.url!, ...place({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }, page) };
            }),
        );
      } catch (e) {
        console.warn("[PdfForge] grafiki na stronie", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, page.src, page.index, page.rotation, page.w, page.h]);

  useEffect(() => {
    if (!sel) return;
    const off = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-graphic]")) setSel(null);
    };
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [sel]);

  /** PNG zaznaczonego zdjęcia (oryginalna rozdzielczość) albo wycinka z grafiką */
  const png = async (g: Graphic): Promise<Blob> => {
    if (g.image) {
      const got = await grabImage(page.src!, page.index, g.image);
      if (got) return toPng(new Blob([got.bytes as BlobPart], { type: got.mime }));
    }
    const height = (pageDims(page).h * width) / pageDims(page).w;
    const region = { x: (g.left / 100) * width, y: (g.top / 100) * height, w: (g.width / 100) * width, h: (g.height / 100) * height };
    const canvas = document.createElement("canvas");
    const dpr = Math.min(6, Math.max(2, 2000 / Math.max(region.w, region.h)));
    await renderRegionTo(page.src!, page.index, page.rotation, width, dpr, region, canvas).promise;
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Nie udało się utworzyć obrazu"))), "image/png"));
  };

  const copy = async (g: Graphic) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png(g) })]);
      notify("Skopiowano obraz do schowka.");
    } catch (e) {
      notify(`Nie udało się skopiować obrazu: ${(e as Error).message}. Użyj „Zapisz PNG”.`);
    }
  };

  const save = async (g: Graphic) => {
    try {
      const url = URL.createObjectURL(await png(g));
      const a = document.createElement("a");
      a.href = url;
      a.download = `obraz-strona-${page.index + 1}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      notify(`Nie udało się zapisać obrazu: ${(e as Error).message}`);
    }
  };

  if (!page.src) return null;
  const chosen = graphics.find((g) => g.key === sel);
  const pct = (g: { left: number; top: number; width: number; height: number }) => ({ left: `${g.left}%`, top: `${g.top}%`, width: `${g.width}%`, height: `${g.height}%` });

  return (
    <div ref={rootRef} className="pc-select pointer-events-none absolute inset-0">
      <div
        ref={textRef}
        className="textLayer"
        onPointerDown={(e) => (e.button === 0 ? e.currentTarget.classList.add("selecting") : undefined)}
        onPointerUp={(e) => e.currentTarget.classList.remove("selecting")}
        onPointerLeave={(e) => (e.buttons === 0 ? e.currentTarget.classList.remove("selecting") : undefined)}
      />
      {graphics.map((g) => (
        <div
          key={g.key}
          data-graphic
          title={g.image ? "Zdjęcie – kliknij, aby zaznaczyć" : "Grafika – kliknij, aby zaznaczyć"}
          onClick={() => setSel(g.key)}
          onContextMenu={() => setSel(g.key)}
          onDoubleClick={() => void copy(g)}
          className={`pointer-events-auto absolute z-[1] cursor-pointer ${sel === g.key ? "bg-[#1473e6]/15 outline outline-2 outline-[#1473e6]" : ""}`}
          style={pct(g)}
        />
      ))}
      {links.map((l, i) => (
        <a key={i} href={l.url} target="_blank" rel="noreferrer noopener" title={l.url} className="pointer-events-auto absolute z-[3]" style={pct(l)} />
      ))}
      {chosen && (
        <div
          data-graphic
          className="pointer-events-auto absolute z-[4] flex gap-1 rounded-lg border border-[#d0d0d0] bg-white p-1 text-[12px] whitespace-nowrap text-[#222] shadow-lg"
          style={{ left: `${Math.max(0, Math.min(chosen.left, 60))}%`, top: `max(4px, calc(${chosen.top}% - 38px))` }}
        >
          <button className="flex items-center gap-1 rounded px-2 py-1 hover:bg-[#eef4fd]" onClick={() => void copy(chosen)}>
            <Copy size={13} /> Kopiuj obraz
          </button>
          <button className="flex items-center gap-1 rounded px-2 py-1 hover:bg-[#eef4fd]" onClick={() => void save(chosen)}>
            <Download size={13} /> Zapisz PNG
          </button>
        </div>
      )}
      {scanned && (
        <button
          onClick={() => dialog("tool-ocr")}
          className="pointer-events-auto absolute top-2 right-2 z-[3] flex items-center gap-1.5 rounded-full bg-[#1f1f1f]/80 px-3 py-1.5 text-[12px] text-white shadow hover:bg-[#1f1f1f]"
        >
          <ScanText size={13} /> Skan bez tekstu – rozpoznaj tekst (OCR)
        </button>
      )}
    </div>
  );
}
