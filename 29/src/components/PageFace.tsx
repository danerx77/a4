import { useEffect, useRef, useState } from "react";
import type { HFSettings, PageItem } from "../lib/types";
import { getThumb, pageDims, renderPageTo, renderRegionTo, type Region } from "../lib/pdf";
import { IN, type StampItem } from "../lib/headerFooter";
import { uiFontStack } from "../lib/pdfText";
import { EditsOverlay } from "./TextLayer";

/** Header / footer overlay positioned in the visual page space. `scale` = css px per pt. */
export function Stamps({ items, hf, scale }: { items: StampItem[]; hf: HFSettings; scale: number }) {
  if (!items.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {items.map((it, i) => {
        const ml = (it.marginH ?? hf.marginLeft) * IN * scale;
        const mr = (it.marginH ?? hf.marginRight) * IN * scale;
        const style: React.CSSProperties = {
          position: "absolute",
          fontFamily: uiFontStack(it.font ?? hf.font),
          fontWeight: (it.bold ?? hf.bold) ? 700 : 400,
          fontSize: (it.size ?? hf.size) * scale,
          lineHeight: 1,
          color: it.color ?? hf.color,
          opacity: it.opacity ?? hf.opacity,
          textDecoration: (it.underline ?? hf.underline) ? "underline" : "none",
          whiteSpace: "nowrap",
        };
        if (it.zone === "header") style.top = (it.marginV ?? hf.marginTop) * IN * scale;
        else style.bottom = (it.marginV ?? hf.marginBottom) * IN * scale;
        if (it.align === "l") style.left = ml;
        else if (it.align === "r") style.right = mr;
        else {
          style.left = `calc(${ml}px + (100% - ${ml + mr}px) / 2)`;
          style.transform = "translateX(-50%)";
        }
        return (
          <span key={i} style={style}>
            {it.text}
          </span>
        );
      })}
    </div>
  );
}

function ThumbImg({ src, index }: { src: string; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    getThumb(src, index)
      .then((u) => alive && setUrl(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [visible, src, index]);

  return (
    <div ref={ref} className="absolute inset-0">
      {url ? (
        <img src={url} alt="" draggable={false} className="block h-full w-full select-none" />
      ) : (
        <div className="h-full w-full animate-pulse bg-[#f2f2f2]" />
      )}
    </div>
  );
}

/** A page thumbnail with the live header/footer overlay. `width` is the visual page width in px. */
export const PageFace = ({
  page,
  width,
  hf,
  stamps,
  sharp,
}: {
  page: PageItem;
  width: number;
  hf?: HFSettings;
  stamps?: StampItem[];
  /** przy dużej miniaturze rysuj stronę ostro (pełna rozdzielczość zamiast stałej miniatury) – okno „strona po stronie”, powiększenie */
  sharp?: boolean;
}) => {
  const vis = pageDims(page);
  const scale = width / vis.w;
  const height = vis.h * scale;
  return (
    <div className="relative overflow-hidden bg-white" style={{ width, height }}>
      {page.src && (
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: page.w * scale,
            height: page.h * scale,
            transform: `translate(-50%, -50%) rotate(${page.rotation}deg)`,
          }}
        >
          <ThumbImg src={page.src} index={page.index} />
        </div>
      )}
      {sharp && page.src && width * Math.min(window.devicePixelRatio || 1, 2) > 260 && <PageCanvas page={page} width={width} />}
      <EditsOverlay page={page} scale={scale} />
      {hf && stamps && <Stamps items={stamps} hf={hf} scale={scale} />}
    </div>
  );
};

/** Largest canvas we are happy to allocate for a whole page (per side / total pixels). Bigger pages are drawn in parts. */
const MAX_SIDE = 4600;
const MAX_AREA = 16_000_000;
const MAX_TILE = 4096;

/**
 * Full resolution canvas rendering (viewer + dialog preview).
 * Normal pages are drawn as one canvas. Very large pages (A0 drawings, maps) or high zoom levels would need a canvas the
 * browser cannot create – then a quick low resolution picture of the whole page is shown and the part that is visible on
 * screen is drawn sharply on top of it (and redrawn while scrolling).
 */
export function PageCanvas({ page, width, hideSig = false }: { page: PageItem; width: number; hideSig?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detailRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const vis = pageDims(page);
  const height = (vis.h * width) / vis.w;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const tiled = width * dpr > MAX_SIDE || height * dpr > MAX_SIDE || width * dpr * height * dpr > MAX_AREA;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), {
      rootMargin: "700px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 1) whole page (normal pages) or low resolution base picture (very large pages / zoom)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!visible || !page.src) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    let handle: ReturnType<typeof renderPageTo> | null = null;
    const t = window.setTimeout(() => {
      if (tiled) {
        const k = Math.min(1, 2200 / Math.max(width, height), Math.sqrt(5_000_000 / (width * height)));
        handle = renderPageTo(page.src!, page.index, page.rotation, Math.max(60, width * k), 1, canvas, hideSig);
      } else {
        handle = renderPageTo(page.src!, page.index, page.rotation, width, dpr, canvas, hideSig);
      }
      handle.promise.catch(() => undefined);
    }, tiled ? 20 : 90);
    return () => {
      window.clearTimeout(t);
      handle?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, page.src, page.index, page.rotation, tiled ? Math.round(vis.w) : width, tiled, hideSig]);

  // 2) sharp part of the page that is currently on the screen
  useEffect(() => {
    const detail = detailRef.current;
    const wrap = wrapRef.current;
    if (!detail || !wrap) return;
    detail.style.display = "none";
    if (!tiled || !visible || !page.src) return;
    const scroller = wrap.closest<HTMLElement>(".pc-scroll");
    let handle: ReturnType<typeof renderRegionTo> | null = null;
    let timer = 0;
    let raf = 0;
    let shown: Region | null = null;
    let disposed = false;

    const wanted = (margin: number): Region | null => {
      const r = wrap.getBoundingClientRect();
      const sr = scroller ? scroller.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const mx = (sr.right - sr.left) * margin;
      const my = (sr.bottom - sr.top) * margin;
      const x0 = Math.max(0, sr.left - mx - r.left);
      const y0 = Math.max(0, sr.top - my - r.top);
      const x1 = Math.min(width, sr.right + mx - r.left);
      const y1 = Math.min(height, sr.bottom + my - r.top);
      if (x1 - x0 < 4 || y1 - y0 < 4) return null;
      const maxCss = MAX_TILE / dpr;
      let w = x1 - x0;
      let h = y1 - y0;
      let x = x0;
      let y = y0;
      if (w > maxCss) {
        x += (w - maxCss) / 2;
        w = maxCss;
      }
      if (h > maxCss) {
        y += (h - maxCss) / 2;
        h = maxCss;
      }
      return { x: Math.floor(x), y: Math.floor(y), w: Math.ceil(w), h: Math.ceil(h) };
    };
    const covers = (a: Region, b: Region) => a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;

    const draw = () => {
      if (disposed) return;
      const reg = wanted(0.45);
      if (!reg) return;
      handle?.cancel();
      const buf = document.createElement("canvas");
      const h = renderRegionTo(page.src!, page.index, page.rotation, width, dpr, reg, buf, hideSig);
      handle = h;
      h.promise
        .then(() => {
          if (disposed || handle !== h || !buf.width) return;
          detail.width = buf.width;
          detail.height = buf.height;
          detail.getContext("2d")?.drawImage(buf, 0, 0);
          detail.style.left = `${reg.x}px`;
          detail.style.top = `${reg.y}px`;
          detail.style.width = `${buf.width / dpr}px`;
          detail.style.height = `${buf.height / dpr}px`;
          detail.style.display = "block";
          shown = reg;
        })
        .catch(() => undefined);
    };
    const check = () => {
      raf = 0;
      const need = wanted(0);
      if (!need) return;
      if (shown && covers(shown, need)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, shown ? 90 : 30);
    };
    const onMove = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    (scroller ?? window).addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    timer = window.setTimeout(draw, 60);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
      handle?.cancel();
      (scroller ?? window).removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
    };
  }, [tiled, visible, page.src, page.index, page.rotation, width, height, dpr, hideSig]);

  return (
    <div ref={wrapRef} className="absolute inset-0" style={{ width, height }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      {tiled && <canvas ref={detailRef} className="absolute" style={{ display: "none", imageRendering: "auto" }} />}
    </div>
  );
}
