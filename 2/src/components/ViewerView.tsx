import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, PanelLeft, ZoomIn, ZoomOut, RotateCw, Type } from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { PageCanvas, PageFace, Stamps } from "./PageFace";
import { EditsOverlay, TextEditorLayer } from "./TextLayer";
import { stampsFor } from "../lib/headerFooter";
import { pageDims } from "../lib/pdf";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

function sizeLabel(w: number, h: number) {
  const mw = Math.round((w / 72) * 25.4);
  const mh = Math.round((h / 72) * 25.4);
  const near = (a: number, b: number) => Math.abs(a - b) <= 2;
  const a4 = (near(mw, 210) && near(mh, 297)) || (near(mw, 297) && near(mh, 210));
  return `${mw} × ${mh} mm${a4 ? " · A4" : ""}`;
}

function Viewer({ doc }: { doc: DocState }) {
  const { goto, rotate, ui, setUI } = useStore();
  const textTool = ui.textTool;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [cw, setCw] = useState(800);
  const [current, setCurrent] = useState(0);
  const [input, setInput] = useState("1");
  const [side, setSide] = useState(true);
  const count = doc.pages.length;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCw(el.clientWidth));
    ro.observe(el);
    setCw(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const widthFor = useCallback(
    (p: DocState["pages"][number]) => {
      const vis = pageDims(p);
      if (zoom === "fit") return Math.max(240, Math.min(cw - 72, 1400));
      return Math.round(vis.w * (96 / 72) * zoom);
    },
    [zoom, cw],
  );

  const scrollTo = useCallback((i: number, smooth = false) => {
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-page-idx="${i}"]`);
    if (!root || !el) return;
    root.scrollTo({ top: el.offsetTop - 20, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const updateCurrent = useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    const mid = root.scrollTop + root.clientHeight * 0.35;
    const els = root.querySelectorAll<HTMLElement>("[data-page-idx]");
    let idx = 0;
    els.forEach((el, i) => {
      if (el.offsetTop - 12 <= mid) idx = i;
    });
    setCurrent(idx);
  }, []);

  useEffect(() => {
    setInput(String(current + 1));
    setUI({ page: current });
  }, [current, setUI]);

  useEffect(() => {
    if (goto && goto.docId === doc.id) {
      const t = window.setTimeout(() => scrollTo(Math.min(goto.index, count - 1)), 60);
      return () => window.clearTimeout(t);
    }
  }, [goto, doc.id, count, scrollTo]);

  const go = (i: number) => {
    const n = Math.max(0, Math.min(count - 1, i));
    scrollTo(n, true);
  };

  const stepZoom = (dir: 1 | -1) => {
    const cur = zoom === "fit" ? (cw - 72) / (pageDims(doc.pages[0] ?? { w: 595, h: 842, rotation: 0 }).w * (96 / 72)) : zoom;
    if (dir > 0) setZoom(ZOOMS.find((z) => z > cur + 0.01) ?? ZOOMS[ZOOMS.length - 1]);
    else setZoom([...ZOOMS].reverse().find((z) => z < cur - 0.01) ?? ZOOMS[0]);
  };

  const cur = doc.pages[current];
  const iconBtn =
    "flex h-8 w-8 items-center justify-center rounded-md text-[#333] hover:bg-[#ececec] disabled:cursor-not-allowed disabled:text-[#b5b5b5] disabled:hover:bg-transparent";

  return (
    <div className="flex min-h-0 flex-1">
      {side && (
        <aside className="w-[176px] shrink-0 overflow-y-auto border-r border-[#d0d0d0] bg-[#f3f3f3] py-3">
          <div className="flex flex-col items-center gap-3">
            {doc.pages.map((p, i) => {
              const vis = pageDims(p);
              const s = Math.min(112 / vis.w, 150 / vis.h);
              const sel = i === current;
              return (
                <button key={p.id} onClick={() => go(i)} className="group flex flex-col items-center gap-1 outline-none">
                  <div
                    className={`rounded-sm p-[3px] transition-colors ${
                      sel ? "bg-[#1473e6]" : "bg-transparent group-hover:bg-[#b9d3f5]"
                    }`}
                  >
                    <div className="shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
                      <PageFace page={p} width={vis.w * s} hf={doc.hf} stamps={stampsFor(doc.hf, doc, i)} />
                    </div>
                  </div>
                  <span
                    className={`flex h-[20px] min-w-[24px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold tabular-nums ${
                      sel ? "bg-[#1473e6] text-white" : "text-[#555]"
                    }`}
                  >
                    {i + 1}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-[#d4d4d4] bg-white px-3">
          <button className={iconBtn} title="Panel miniatur" onClick={() => setSide((v) => !v)}>
            <PanelLeft size={16} className={side ? "text-[#1473e6]" : ""} />
          </button>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button className={iconBtn} title="Poprzednia strona" disabled={current <= 0} onClick={() => go(current - 1)}>
            <ChevronUp size={17} />
          </button>
          <button className={iconBtn} title="Następna strona" disabled={current >= count - 1} onClick={() => go(current + 1)}>
            <ChevronDown size={17} />
          </button>
          <div className="mx-1 flex items-center gap-1.5 text-[13px] text-[#444]">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") go((parseInt(input, 10) || 1) - 1);
              }}
              onBlur={() => setInput(String(current + 1))}
              className="h-7 w-11 rounded-md border border-[#c9c9c9] bg-white text-center text-[13px] tabular-nums outline-none focus:border-[#1473e6]"
              aria-label="Numer strony"
            />
            <span className="text-[#777]">/ {count}</span>
          </div>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button className={iconBtn} title="Pomniejsz" onClick={() => stepZoom(-1)}>
            <ZoomOut size={16} />
          </button>
          <select
            value={zoom === "fit" ? "fit" : String(zoom)}
            onChange={(e) => setZoom(e.target.value === "fit" ? "fit" : Number(e.target.value))}
            className="h-7 rounded-md border border-[#c9c9c9] bg-white px-1.5 text-[12.5px] outline-none focus:border-[#1473e6]"
          >
            <option value="fit">Dopasuj do szerokości</option>
            {ZOOMS.map((z) => (
              <option key={z} value={z}>
                {Math.round(z * 100)}%
              </option>
            ))}
          </select>
          <button className={iconBtn} title="Powiększ" onClick={() => stepZoom(1)}>
            <ZoomIn size={16} />
          </button>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button
            className={iconBtn}
            title="Obróć bieżącą stronę w prawo"
            disabled={!cur}
            onClick={() => cur && rotate(doc.id, [cur.id], 90)}
          >
            <RotateCw size={16} />
          </button>
        </div>

        {textTool && (
          <div className="flex shrink-0 items-center gap-2 border-b border-[#cfe0f7] bg-[#eaf3fe] px-4 py-1.5 text-[12.5px] text-[#0b4fa8]">
            <Type size={14} />
            <span>
              <b>Edycja tekstu:</b> kliknij istniejący tekst, aby go zmienić, albo puste miejsce na stronie, aby dopisać nowy. Zmiany zapisują
              się w pliku po kliknięciu „Zapisz”.
            </span>
            <button onClick={() => setUI({ textTool: false })} className="ml-auto rounded-md px-2 py-0.5 font-semibold hover:bg-[#d6e6fb]">
              Zakończ edycję
            </button>
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={() => requestAnimationFrame(updateCurrent)}
          className="relative min-h-0 flex-1 overflow-auto bg-[#d6d6d6]"
        >
          {count === 0 ? (
            <div className="flex h-full items-center justify-center text-[14px] text-[#666]">Ten dokument nie ma stron.</div>
          ) : (
            <div className="flex min-w-max flex-col items-center gap-4 px-9 py-5" style={{ minWidth: "100%" }}>
              {doc.pages.map((p, i) => {
                const w = widthFor(p);
                const vis = pageDims(p);
                const h = (vis.h * w) / vis.w;
                return (
                  <div
                    key={p.id}
                    data-page-idx={i}
                    className="relative shrink-0 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.3)]"
                    style={{ width: w, height: h }}
                  >
                    <PageCanvas page={p} width={w} />
                    {textTool ? (
                      <TextEditorLayer doc={doc} page={p} width={w} />
                    ) : (
                      <EditsOverlay page={p} scale={w / vis.w} />
                    )}
                    <Stamps items={stampsFor(doc.hf, doc, i)} hf={doc.hf} scale={w / vis.w} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {cur && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-[#2b2b2b]/85 px-2.5 py-1 text-[11.5px] text-white shadow-lg">
            {sizeLabel(pageDims(cur).w, pageDims(cur).h)}
          </div>
        )}
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#2b2b2b]/85 px-3 py-1 text-[12px] font-semibold tabular-nums text-white shadow-lg">
          {current + 1} / {count}
        </div>
      </div>
    </div>
  );
}

export function ViewerView() {
  const { target } = useStore();
  if (!target) return null;
  return <Viewer key={target.id} doc={target} />;
}
