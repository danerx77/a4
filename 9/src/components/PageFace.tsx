import { useEffect, useRef, useState } from "react";
import type { HFSettings, PageItem } from "../lib/types";
import { getThumb, pageDims, renderPageTo } from "../lib/pdf";
import { IN, type StampItem } from "../lib/headerFooter";
import { uiFontStack } from "../lib/pdfText";
import { EditsOverlay } from "./TextLayer";

/** Header / footer overlay positioned in the visual page space. `scale` = css px per pt. */
export function Stamps({ items, hf, scale }: { items: StampItem[]; hf: HFSettings; scale: number }) {
  if (!items.length) return null;
  const ml = hf.marginLeft * IN * scale;
  const mr = hf.marginRight * IN * scale;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {items.map((it, i) => {
        const style: React.CSSProperties = {
          position: "absolute",
          fontFamily: uiFontStack(hf.font),
          fontWeight: hf.bold ? 700 : 400,
          fontSize: (it.size ?? hf.size) * scale,
          lineHeight: 1,
          color: it.color ?? hf.color,
          opacity: hf.opacity,
          textDecoration: hf.underline ? "underline" : "none",
          whiteSpace: "nowrap",
        };
        if (it.zone === "header") style.top = hf.marginTop * IN * scale;
        else style.bottom = hf.marginBottom * IN * scale;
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
}: {
  page: PageItem;
  width: number;
  hf?: HFSettings;
  stamps?: StampItem[];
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
      <EditsOverlay page={page} scale={scale} />
      {hf && stamps && <Stamps items={stamps} hf={hf} scale={scale} />}
    </div>
  );
};

/** Full resolution canvas rendering (viewer + dialog preview). */
export function PageCanvas({ page, width, hideSig = false }: { page: PageItem; width: number; hideSig?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const vis = pageDims(page);
  const height = (vis.h * width) / vis.w;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), {
      rootMargin: "700px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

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
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      handle = renderPageTo(page.src!, page.index, page.rotation, width, dpr, canvas, hideSig);
      handle.promise.catch(() => undefined);
    }, 90);
    return () => {
      window.clearTimeout(t);
      handle?.cancel();
    };
  }, [visible, page.src, page.index, page.rotation, width, hideSig]);

  return (
    <div ref={wrapRef} className="absolute inset-0" style={{ width, height }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
