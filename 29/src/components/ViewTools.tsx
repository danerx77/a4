import { useEffect, useLayoutEffect, useRef } from "react";
import { Camera, Copy, Download, Minus, Plus, ScanSearch, Stamp, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { pageDims, renderRegionTo } from "../lib/pdf";
import {
  LOUPE_MAX,
  LOUPE_MIN,
  getLoupe,
  loupeMemory,
  patchLoupe,
  rememberLoupe,
  setLoupe,
  setSnapResult,
  setSnapSel,
  setViewTool,
  useLoupe,
  useSnapResult,
  useSnapSel,
  type ViewTool,
} from "../lib/viewTool";
import { downloadBlob } from "../lib/tools";
import { addImgStamp, toJpegBlob } from "../lib/imgStamps";
import { useStore } from "../store";
import { useDocSignatures, type DocSignatures } from "../lib/sigMarks";
import { loadStamp } from "../lib/stampPrefs";
import { drawStampCanvas } from "../lib/stampCanvas";
import { stampLines } from "./SignatureBar";

const PT = 96 / 72;

/** frame size (pt) of the area that fills the loupe window at the given magnification */
function frameSize(l: { mag: number; w: number; h: number }) {
  return { w: l.w / (l.mag * PT), h: l.h / (l.mag * PT) };
}

/** keeps the frame inside the page (the frame may be bigger than the page – then it is centred) */
function clampCenter(l: { cx: number; cy: number; mag: number; w: number; h: number }, vw: number, vh: number) {
  const f = frameSize(l);
  const cx = f.w >= vw ? vw / 2 : Math.max(f.w / 2, Math.min(vw - f.w / 2, l.cx));
  const cy = f.h >= vh ? vh / 2 : Math.max(f.h / 2, Math.min(vh - f.h / 2, l.cy));
  return { cx, cy };
}

/** Red frame on the page that marks the area shown in the loupe window. The mouse wheel over it changes the magnification. */
export function LoupePageFrame({ index, scale, vw, vh }: { index: number; scale: number; vw: number; vh: number }) {
  const l = useLoupe();
  if (!l || l.page !== index) return null;
  const f = frameSize(l);
  const c = clampCenter(l, vw, vh);
  return (
    <div
      data-loupe-frame
      className="pointer-events-none absolute z-20 border-2 border-[#e5242b]"
      style={{ left: (c.cx - f.w / 2) * scale, top: (c.cy - f.h / 2) * scale, width: f.w * scale, height: f.h * scale, boxShadow: "0 0 0 1px rgba(255,255,255,0.7)" }}
    />
  );
}

/** Rubber band of the snapshot tool. */
export function SnapPageFrame({ index, scale }: { index: number; scale: number }) {
  const s = useSnapSel();
  if (!s || s.page !== index) return null;
  const x = Math.min(s.x0, s.x1);
  const y = Math.min(s.y0, s.y1);
  const w = Math.abs(s.x1 - s.x0);
  const h = Math.abs(s.y1 - s.y0);
  return <div className="pointer-events-none absolute z-20 border border-dashed border-[#0b57d0] bg-[#1473e6]/15" style={{ left: x * scale, top: y * scale, width: w * scale, height: h * scale }} />;
}

function zoomLoupe(e: { deltaY: number; deltaMode?: number }) {
  const cur = getLoupe();
  if (!cur) return;
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  const mag = Math.max(LOUPE_MIN, Math.min(LOUPE_MAX, cur.mag * Math.exp(-dy / 420)));
  rememberLoupe({ mag });
  patchLoupe({ mag });
}

/**
 * Transparent layer over the scrolling area while the loupe / snapshot tool is active:
 *  – loupe: click or drag marks the area, the mouse wheel over the red frame changes the magnification,
 *  – snapshot: drag a rectangle (a click takes the whole page) → picture in the clipboard.
 */
export function ToolOverlay({ scrollRef, doc, tool }: { scrollRef: React.RefObject<HTMLDivElement | null>; doc: DocState; tool: Extract<ViewTool, "loupe" | "snapshot"> }) {
  const ref = useRef<HTMLDivElement>(null);
  const { notify } = useStore();
  const sigs = useDocSignatures(doc);
  const live = useRef({ doc, tool, notify, sigs });
  live.current = { doc, tool, notify, sigs };

  // leave a little room for the native scroll bars
  const sc = scrollRef.current;
  const right = sc ? sc.offsetWidth - sc.clientWidth : 0;
  const bottom = sc ? sc.offsetHeight - sc.clientHeight : 0;

  useEffect(() => {
    const el = ref.current;
    const scroller = scrollRef.current;
    if (!el || !scroller) return;

    type Hit = { i: number; r: DOMRect };
    const find = (cx: number, cy: number, only?: number): Hit | null => {
      const list = Array.from(scroller.querySelectorAll<HTMLElement>("[data-page-idx]"));
      const hits: { hit: Hit; d: number }[] = [];
      list.forEach((p, i) => {
        if (only !== undefined && i !== only) return;
        const r = p.getBoundingClientRect();
        const dx = cx < r.left ? r.left - cx : cx > r.right ? cx - r.right : 0;
        const dy = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
        hits.push({ hit: { i, r }, d: Math.hypot(dx, dy) });
      });
      hits.sort((a, b) => a.d - b.d);
      const best = hits[0];
      if (!best) return null;
      return best.d < 6 || only !== undefined ? best.hit : null;
    };
    const toPt = (i: number, r: DOMRect, cx: number, cy: number) => {
      const vis = pageDims(live.current.doc.pages[i]);
      const x = Math.max(0, Math.min(vis.w, ((cx - r.left) / r.width) * vis.w));
      const y = Math.max(0, Math.min(vis.h, ((cy - r.top) / r.height) * vis.h));
      return { x, y };
    };

    let drag: { page: number; sx: number; sy: number; moved: boolean; r: DOMRect } | null = null;

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const hit = find(e.clientX, e.clientY);
      if (!hit) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const p = toPt(hit.i, hit.r, e.clientX, e.clientY);
      drag = { page: hit.i, sx: e.clientX, sy: e.clientY, moved: false, r: hit.r };
      if (live.current.tool === "loupe") {
        const cur = getLoupe();
        const mem = loupeMemory();
        setLoupe({ page: hit.i, cx: p.x, cy: p.y, mag: cur?.mag ?? mem.mag, w: cur?.w ?? mem.w, h: cur?.h ?? mem.h });
      } else {
        setSnapSel({ page: hit.i, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
      const hit = find(e.clientX, e.clientY, drag.page);
      if (!hit) return;
      drag.r = hit.r;
      const p = toPt(hit.i, hit.r, e.clientX, e.clientY);
      if (live.current.tool === "loupe") patchLoupe({ cx: p.x, cy: p.y });
      else {
        const a = toPt(hit.i, hit.r, drag.sx, drag.sy);
        setSnapSel({ page: drag.page, x0: a.x, y0: a.y, x1: p.x, y1: p.y });
      }
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (live.current.tool !== "snapshot") return;
      const hit = find(e.clientX, e.clientY, d.page);
      const vis = pageDims(live.current.doc.pages[d.page]);
      setSnapSel(null);
      if (!hit) return;
      const a = toPt(d.page, hit.r, d.sx, d.sy);
      const b = toPt(d.page, hit.r, e.clientX, e.clientY);
      const rect = d.moved ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) } : { x: 0, y: 0, w: vis.w, h: vis.h };
      if (rect.w < 2 || rect.h < 2) return;
      void takeSnapshot(live.current.doc, d.page, rect, live.current.notify, live.current.sigs);
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return; // Ctrl + wheel = page zoom (handled by the viewer)
      e.preventDefault();
      if (live.current.tool === "loupe") {
        const frame = scroller.querySelector<HTMLElement>("[data-loupe-frame]");
        const r = frame?.getBoundingClientRect();
        if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          zoomLoupe(e);
          return;
        }
      }
      const k = e.deltaMode === 1 ? 33 : 1;
      scroller.scrollBy({ left: e.deltaX * k, top: e.deltaY * k });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.body.dataset.modal) {
        setSnapSel(null);
        setViewTool("select");
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, [scrollRef]);

  return <div ref={ref} className="absolute left-0 top-0 z-30 touch-none" style={{ right, bottom, cursor: "crosshair" }} aria-label={tool === "loupe" ? "Wskaż obszar do powiększenia" : "Zaznacz obszar do skopiowania"} />;
}

/** short banner that explains the active tool */
export function ToolHint({ tool }: { tool: "loupe" | "snapshot" }) {
  const l = useLoupe();
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 z-40 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-full bg-[#1f1f1f]/90 px-3.5 py-1.5 text-[12px] text-white shadow-lg">
      {tool === "loupe" ? <ScanSearch size={14} className="shrink-0" /> : <Camera size={14} className="shrink-0" />}
      <span className="truncate">
        {tool === "loupe"
          ? l
            ? "Kółko myszy nad czerwoną ramką zmienia powiększenie · przeciągnij, aby przesunąć obszar · Esc – zamknij"
            : "Lupa: kliknij miejsce na stronie, które chcesz powiększyć"
          : "Zdjęcie: przeciągnij prostokąt (samo kliknięcie = cała strona) – obraz trafi do schowka · Esc – zakończ"}
      </span>
    </div>
  );
}

/** Floating loupe window (draggable, resizable) with a sharp, vector render of the marked area. */
export function LoupeWindow({ doc }: { doc: DocState }) {
  const l = useLoupe();
  const winRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const open = !!l;

  // body size → loupe state (the user resizes the window with the corner)
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      const cur = getLoupe();
      if (cur && w > 60 && h > 60 && (Math.abs(cur.w - w) > 1 || Math.abs(cur.h - h) > 1)) {
        rememberLoupe({ w, h });
        patchLoupe({ w, h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomLoupe(e);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [open]);

  const page = l ? doc.pages[l.page] : undefined;
  const key = l ? `${l.page}|${l.cx.toFixed(2)}|${l.cy.toFixed(2)}|${l.mag.toFixed(3)}|${l.w}|${l.h}` : "";
  useEffect(() => {
    const canvas = canvasRef.current;
    const cur = getLoupe();
    if (!canvas || !cur || !page?.src) return;
    const vis = pageDims(page);
    const f = frameSize(cur);
    const c = clampCenter(cur, vis.w, vis.h);
    const k = cur.mag * PT;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const region = { x: (c.cx - f.w / 2) * k, y: (c.cy - f.h / 2) * k, w: cur.w, h: cur.h };
    let handle: ReturnType<typeof renderRegionTo> | null = null;
    const t = window.setTimeout(() => {
      handle = renderRegionTo(page.src!, page.index, page.rotation, vis.w * k, dpr, region, canvas, false);
      handle.promise.catch(() => undefined);
    }, 30);
    return () => {
      window.clearTimeout(t);
      handle?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page]);

  useEffect(() => () => setLoupe(null), []);

  if (!l) return null;

  const startDrag = (e: React.PointerEvent) => {
    const win = winRef.current;
    const parent = win?.offsetParent as HTMLElement | null;
    if (!win || !parent || (e.target as HTMLElement).closest("button, select")) return;
    e.preventDefault();
    const pr = parent.getBoundingClientRect();
    const wr = win.getBoundingClientRect();
    const off = { x: e.clientX - wr.left, y: e.clientY - wr.top };
    const mv = (ev: PointerEvent) => {
      const x = Math.max(0, Math.min(pr.width - 80, ev.clientX - pr.left - off.x));
      const y = Math.max(0, Math.min(pr.height - 40, ev.clientY - pr.top - off.y));
      win.style.left = `${x}px`;
      win.style.top = `${y}px`;
      win.style.right = "auto";
      win.style.bottom = "auto";
    };
    const end = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", end);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", end);
  };

  const setMag = (m: number) => {
    const mag = Math.max(LOUPE_MIN, Math.min(LOUPE_MAX, m));
    rememberLoupe({ mag });
    patchLoupe({ mag });
  };
  const btn = "flex h-6 w-6 items-center justify-center rounded text-[#333] hover:bg-[#e3e3e3]";

  return (
    <div
      ref={winRef}
      className="absolute z-50 flex flex-col overflow-hidden rounded-lg border border-[#b8b8b8] bg-[#f3f3f3] shadow-[0_8px_30px_rgba(0,0,0,0.35)]"
      style={{ right: 22, bottom: 22 }}
      role="dialog"
      aria-label="Lupa"
    >
      <div onPointerDown={startDrag} className="flex h-8 shrink-0 cursor-move select-none items-center gap-1 border-b border-[#d4d4d4] bg-[#e9e9e9] px-2">
        <ScanSearch size={14} className="text-[#1473e6]" />
        <b className="text-[12px] text-[#222]">Lupa</b>
        <div className="ml-auto flex items-center gap-0.5">
          <button className={btn} title="Pomniejsz" aria-label="Pomniejsz lupę" onClick={() => setMag(l.mag / 1.4)}>
            <Minus size={13} />
          </button>
          <select
            value=""
            onChange={(e) => e.target.value && setMag(Number(e.target.value))}
            className="h-6 w-[62px] rounded border border-[#c9c9c9] bg-white px-1 text-center text-[11.5px] font-semibold tabular-nums outline-none"
            aria-label="Powiększenie lupy"
            title="Powiększenie (kółko myszy nad czerwoną ramką)"
          >
            <option value="">{Math.round(l.mag * 100)}%</option>
            {[1, 2, 3, 4, 6, 8, 12, 16, 24, 32].map((m) => (
              <option key={m} value={m}>
                {m * 100}%
              </option>
            ))}
          </select>
          <button className={btn} title="Powiększ" aria-label="Powiększ lupę" onClick={() => setMag(l.mag * 1.4)}>
            <Plus size={13} />
          </button>
          <button className={btn} title="Zamknij lupę (Esc)" aria-label="Zamknij lupę" onClick={() => setViewTool("select")}>
            <X size={14} />
          </button>
        </div>
      </div>
      <div ref={bodyRef} className="relative bg-white" style={{ width: l.w, height: l.h, minWidth: 200, minHeight: 140, maxWidth: "70vw", maxHeight: "70vh", resize: "both", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
        <div className="pointer-events-none absolute inset-0 border border-[#e5242b]/60" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Snapshot                                                            */
/* ------------------------------------------------------------------ */

/** Rysuje na zdjęciu stemple podpisów cyfrowych (te same, które widać na stronie) – pole podpisu standardowego typu jest w kopii do wyświetlania ukryte. */
function paintSignatureStamps(ctx: CanvasRenderingContext2D, page: DocState["pages"][number], rect: { x: number; y: number; w: number; h: number }, k: number, sigs: DocSignatures) {
  if (!page.src) return;
  const prefs = loadStamp();
  const list = (sigs.widgets.get(page.src) ?? []).filter((w) => w.pageIndex === page.index);
  // współrzędne pól są w przestrzeni strony bez obrotu użytkownika; zdjęcie robimy dla strony po obrocie – przeliczamy
  const rot = ((page.rotation % 360) + 360) % 360;
  const vis = pageDims(page);
  const baseW = rot === 90 || rot === 270 ? vis.h : vis.w;
  const baseH = rot === 90 || rot === 270 ? vis.w : vis.h;
  for (const w of list) {
    const rep = sigs.byKey.get(`${page.src}:${w.gapStart}`);
    if (!rep || w.look !== "std" || w.w <= 3 || w.h <= 3) continue;
    let x = w.x;
    let y = w.y;
    let ww = w.w;
    let hh = w.h;
    if (rot === 90) [x, y, ww, hh] = [baseH - y - hh, x, hh, ww];
    else if (rot === 180) [x, y] = [baseW - x - ww, baseH - y - hh];
    else if (rot === 270) [x, y, ww, hh] = [y, baseW - x - ww, hh, ww];
    if (x + ww < rect.x || y + hh < rect.y || x > rect.x + rect.w || y > rect.y + rect.h) continue;
    drawStampCanvas(ctx, { px: (x - rect.x) * k, py: (y - rect.y) * k, k, W: ww, H: hh, status: rep.status, prefs, lines: stampLines(rep) });
  }
}

async function takeSnapshot(doc: DocState, pageIdx: number, rect: { x: number; y: number; w: number; h: number }, notify: (m: string) => void, sigs?: DocSignatures) {
  const page = doc.pages[pageIdx];
  if (!page?.src) {
    notify("Ta strona nie ma zawartości do skopiowania.");
    return;
  }
  const vis = pageDims(page);
  // at least 100 %, up to 400 %, at most 6000 px on the longer side
  const S = Math.max(1, Math.min(4, 6000 / (Math.max(rect.w, rect.h) * PT)));
  const k = PT * S;
  const canvas = document.createElement("canvas");
  try {
    await renderRegionTo(page.src, page.index, page.rotation, vis.w * k, 1, { x: rect.x * k, y: rect.y * k, w: rect.w * k, h: rect.h * k }, canvas, true).promise;
    const ctx2 = canvas.getContext("2d");
    if (ctx2 && sigs) paintSignatureStamps(ctx2, page, rect, k, sigs);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("png");
    let copied = false;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      copied = true;
    } catch {
      copied = false;
    }
    const base = doc.name.replace(/\.pdf$/i, "");
    setSnapResult({ url: URL.createObjectURL(blob), blob, w: canvas.width, h: canvas.height, name: `${base} – zdjęcie str. ${pageIdx + 1}.png`, copied });
    notify(copied ? `Skopiowano zdjęcie do schowka (${canvas.width} × ${canvas.height} px).` : "Nie udało się skopiować do schowka – zapisz zdjęcie jako plik.");
  } catch (e) {
    console.error(e);
    notify("Nie udało się wykonać zdjęcia obszaru.");
  }
}

/** Card with the result of the snapshot tool. */
export function SnapshotCard() {
  const r = useSnapResult();
  const { notify } = useStore();
  useEffect(
    () => () => {
      setSnapResult(null);
    },
    [],
  );
  if (!r) return null;
  const close = () => {
    URL.revokeObjectURL(r.url);
    setSnapResult(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": r.blob })]);
      notify("Skopiowano zdjęcie do schowka.");
    } catch {
      notify("Schowek nie przyjął obrazu – użyj „Zapisz PNG”.");
    }
  };
  const saveJpg = async () => {
    try {
      downloadBlob(r.name.replace(/\.png$/i, ".jpg"), await toJpegBlob(r.blob), "image/jpeg");
    } catch {
      notify("Nie udało się zapisać pliku JPG.");
    }
  };
  const asStamp = async () => {
    try {
      const ok = await addImgStamp(r.blob, `Zdjęcie ${new Date().toLocaleTimeString("pl-PL")}`, r.w, r.h);
      notify(ok ? "Dodano nowy stempel – znajdziesz go w oknie „Dodaj stempel” → „Własne stemple ze zdjęć”." : "Nie udało się zapisać stempla (brak miejsca w pamięci przeglądarki).");
    } catch {
      notify("Nie udało się utworzyć stempla ze zdjęcia.");
    }
  };
  return (
    <div className="absolute bottom-4 left-4 z-50 w-[280px] rounded-xl border border-[#c9c9c9] bg-white p-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.3)]" role="dialog" aria-label="Zdjęcie obszaru">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-[#222]">
        <Camera size={14} className="text-[#1473e6]" /> Zdjęcie obszaru
        <button onClick={close} className="ml-auto rounded p-0.5 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
          <X size={14} />
        </button>
      </div>
      <div className="flex h-[130px] items-center justify-center overflow-hidden rounded-md bg-[#e9e9e9] ring-1 ring-[#d4d4d4]">
        <img src={r.url} alt="Podgląd zdjęcia" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="mt-1 text-[11px] text-[#777]">
        {r.w} × {r.h} px · {r.copied ? "skopiowano do schowka ✓" : "nie skopiowano do schowka"}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <button onClick={() => void copy()} className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border border-[#c9c9c9] text-[12px] font-semibold text-[#333] hover:bg-[#f2f2f2]">
          <Copy size={13} /> Kopiuj
        </button>
        <button onClick={() => downloadBlob(r.name, r.blob, "image/png")} className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#1473e6] text-[12px] font-semibold text-white hover:bg-[#0d66d0]">
          <Download size={13} /> Zapisz PNG
        </button>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <button onClick={() => void saveJpg()} className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border border-[#c9c9c9] text-[12px] font-semibold text-[#333] hover:bg-[#f2f2f2]">
          <Download size={13} /> Zapisz JPG
        </button>
        <button onClick={() => void asStamp()} title="Zapisz zdjęcie jako nowy stempel (okno Dodaj stempel)" className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border border-[#1473e6] text-[12px] font-semibold text-[#1473e6] hover:bg-[#eaf2fe]">
          <Stamp size={13} /> Nowy stempel
        </button>
      </div>
    </div>
  );
}
