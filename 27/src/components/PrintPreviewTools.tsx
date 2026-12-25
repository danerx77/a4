import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Expand, Loader2, Minus, Plus, ScanSearch } from "lucide-react";

/* Narzędzia podglądu okna Drukuj (v24):
 *  – SheetNav: pasek arkuszy jak w klasycznym oknie drukowania – przyciski „<” „>” w ramkach, suwak z prostokątnym uchwytem,
 *    podpis „Arkusz N z M” z polem do wpisania numeru. Klik / przeciągnięcie PRZESKAKUJE od razu na wskazany arkusz (dowolną liczbę),
 *    a klawisze: ←/→ (±1), PageUp/PageDown (±krok), Home/End.
 *  – PreviewViewer: podgląd arkusza z powiększaniem (−/+, Dopasuj, 1:1, Ctrl + kółko, dwuklik), przesuwaniem (przeciąganie)
 *    i przyciskiem „Powiększ okno” (osobne duże okno). Przybliżenie zwiększa też rozdzielczość renderowanego arkusza (PrintDialog). */

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function SheetNav({ index, count, onChange, label = "Arkusz" }: { index: number; count: number; onChange: (i: number) => void; label?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const last = Math.max(0, count - 1);
  const frac = last ? index / last : 0;
  const step = Math.max(2, Math.round(count / 10));

  const fromX = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || !r.width) return index;
    return clamp(Math.round(((clientX - r.left - 8) / Math.max(1, r.width - 16)) * last), 0, last);
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (count < 2) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus();
    onChange(fromX(e.clientX));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const i = fromX(e.clientX);
    if (i !== index) onChange(i);
  };
  const key = (e: RKeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    const to = k === "ArrowLeft" || k === "ArrowDown" ? index - 1 : k === "ArrowRight" || k === "ArrowUp" ? index + 1 : k === "PageDown" ? index + step : k === "PageUp" ? index - step : k === "Home" ? 0 : k === "End" ? last : null;
    if (to === null) return;
    e.preventDefault();
    onChange(clamp(to, 0, last));
  };
  const commit = () => {
    if (draft !== null) {
      const n = parseInt(draft, 10);
      if (Number.isFinite(n)) onChange(clamp(n - 1, 0, last));
    }
    setDraft(null);
  };
  const btn =
    "flex h-8 w-9 shrink-0 items-center justify-center rounded-[5px] border border-[#8f8f8f] bg-white text-[#222] shadow-[0_1px_0_rgba(0,0,0,0.12)] hover:border-[#1473e6] hover:bg-[#eef5fe] active:bg-[#dfeafb] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-[#8f8f8f] disabled:hover:bg-white";
  return (
    <div className="mt-3 select-none">
      <div className="flex items-center gap-2">
        <button className={btn} disabled={index <= 0} onClick={() => onChange(index - 1)} aria-label="Poprzedni arkusz" title="Poprzedni arkusz">
          <ChevronLeft size={17} />
        </button>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label="Przeskocz do arkusza"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={index + 1}
          title="Kliknij lub przeciągnij – przeskakuje od razu do wybranego arkusza"
          onPointerDown={down}
          onPointerMove={move}
          onKeyDown={key}
          className={`relative h-8 min-w-0 flex-1 touch-none rounded-[5px] border border-[#8f8f8f] bg-white outline-none focus-visible:ring-2 focus-visible:ring-[#1473e6]/50 ${count > 1 ? "cursor-pointer" : "opacity-50"}`}
        >
          <div className="absolute left-2 right-2 top-1/2 h-[3px] -translate-y-1/2 rounded bg-[#d4d4d4]" />
          <div className="absolute left-2 top-1/2 h-[3px] -translate-y-1/2 rounded bg-[#1473e6]" style={{ width: `calc((100% - 16px) * ${frac})` }} />
          {count > 1 &&
            count <= 40 &&
            Array.from({ length: count }, (_, i) => (
              <div key={i} className="absolute top-[calc(50%+5px)] h-[4px] w-px bg-[#b5b5b5]" style={{ left: `calc(8px + (100% - 16px) * ${last ? i / last : 0})` }} />
            ))}
          <div
            className="absolute top-1/2 h-[22px] w-[11px] -translate-x-1/2 -translate-y-1/2 rounded-[3px] border border-[#0d57b8] bg-[#1473e6] shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
            style={{ left: `calc(8px + (100% - 16px) * ${frac})` }}
          />
        </div>
        <button className={btn} disabled={index >= last} onClick={() => onChange(index + 1)} aria-label="Następny arkusz" title="Następny arkusz">
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[12.5px] text-[#333]">
        <span>{label}</span>
        <input
          value={draft ?? String(index + 1)}
          inputMode="numeric"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(null);
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          aria-label="Numer arkusza"
          title="Wpisz numer arkusza i naciśnij Enter"
          className="h-6 w-11 rounded border border-[#c9c9c9] bg-white text-center text-[12.5px] font-semibold tabular-nums outline-none focus:border-[#1473e6]"
        />
        <span>z {count}</span>
      </div>
    </div>
  );
}

export const PV_MIN = 0.5;
export const PV_MAX = 6;

export function PreviewViewer({
  url,
  busy,
  faceW,
  faceH,
  blank,
  empty,
  bgClass,
  zoom,
  onZoom,
  onExpand,
  expanded,
  children,
  small,
}: {
  url: string;
  busy: boolean;
  /** rozmiar arkusza (pt) */
  faceW: number;
  faceH: number;
  blank?: boolean;
  empty?: boolean;
  bgClass: string;
  /** 1 = „Dopasuj do okna” */
  zoom: number;
  onZoom: (z: number) => void;
  onExpand?: () => void;
  expanded?: boolean;
  /** nakładki wewnątrz kartki (np. obszar poza zasięgiem drukarki) */
  children?: ReactNode;
  small?: boolean;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 300, h: 300 });
  const anchor = useRef<{ fx: number; fy: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pad = 16;
  const aw = Math.max(40, box.w - pad * 2);
  const ah = Math.max(40, box.h - pad * 2);
  const ratio = faceW / Math.max(1, faceH);
  const fitW = Math.max(30, Math.min(aw, ah * ratio));
  const pageW = Math.round(fitW * zoom);
  const pageH = Math.round(pageW / ratio);
  /** zoom odpowiadający rzeczywistemu rozmiarowi kartki na ekranie (96 dpi) */
  const actualZoom = (faceW * 96) / 72 / fitW;

  const setZ = useCallback(
    (z: number) => {
      const el = stage.current;
      if (el && el.scrollWidth > 0) anchor.current = { fx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, fy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
      onZoom(clamp(Math.round(z * 100) / 100, PV_MIN, PV_MAX));
    },
    [onZoom],
  );
  useLayoutEffect(() => {
    const el = stage.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = a.fx * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = a.fy * el.scrollHeight - el.clientHeight / 2;
  }, [pageW, pageH]);

  // Ctrl + kółko = przybliżanie (nasłuch nie-pasywny)
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZ(zoomRef.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [setZ]);

  // przeciąganie = przesuwanie przybliżonego podglądu
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    const el = stage.current;
    if (!el || e.button !== 0 || (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const sl = el.scrollLeft;
    const st = el.scrollTop;
    el.setPointerCapture(e.pointerId);
    el.style.cursor = "grabbing";
    const mv = (ev: PointerEvent) => {
      el.scrollLeft = sl - (ev.clientX - x0);
      el.scrollTop = st - (ev.clientY - y0);
    };
    const up = () => {
      el.style.cursor = "";
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const tb = "flex h-6 min-w-6 items-center justify-center rounded-md border border-[#c9c9c9] bg-white px-1.5 text-[11.5px] font-semibold text-[#333] hover:border-[#1473e6] hover:bg-[#eef5fe] disabled:opacity-35";
  const moved = Math.abs(zoom - 1) > 0.01;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#444]">
        <button className={tb} onClick={() => setZ(zoom / 1.25)} disabled={zoom <= PV_MIN + 0.001} title="Oddal podgląd" aria-label="Oddal podgląd">
          <Minus size={13} />
        </button>
        <span className="w-11 text-center font-semibold tabular-nums text-[#222]" title="Powiększenie podglądu względem „Dopasuj”">
          {Math.round(zoom * 100)}%
        </span>
        <button className={tb} onClick={() => setZ(zoom * 1.25)} disabled={zoom >= PV_MAX - 0.001} title="Przybliż podgląd (Ctrl + kółko)" aria-label="Przybliż podgląd">
          <Plus size={13} />
        </button>
        <button className={`${tb} ${!moved ? "!border-[#1473e6] !bg-[#e7f0fd] !text-[#1473e6]" : ""}`} onClick={() => setZ(1)} title="Dopasuj całą kartkę do okna">
          Dopasuj
        </button>
        {!small && (
          <button className={tb} onClick={() => setZ(actualZoom)} title="Rzeczywisty rozmiar kartki na ekranie (96 dpi)">
            1:1
          </button>
        )}
        <button className={tb} onClick={() => setZ(2)} title="Powiększenie 200%">
          200%
        </button>
        {onExpand && (
          <button className={`${tb} ml-auto gap-1`} onClick={onExpand} title={expanded ? "Zamknij duży podgląd" : "Powiększ podgląd – osobne, duże okno ze zmianą rozmiaru"}>
            {expanded ? <ScanSearch size={13} /> : <Expand size={13} />}
            {!small && (expanded ? "Zamknij" : "Powiększ okno")}
          </button>
        )}
      </div>
      <div
        ref={stage}
        onPointerDown={drag}
        onDoubleClick={() => setZ(moved ? 1 : 2)}
        className={`relative flex min-h-0 flex-1 overflow-auto rounded-lg ${bgClass}`}
        style={{ cursor: moved ? "grab" : undefined }}
        title="Dwuklik = przybliż / dopasuj · Ctrl + kółko = powiększanie · przeciągnij, aby przesunąć"
      >
        <div className="m-auto shrink-0" style={{ padding: pad }}>
          {empty ? (
            <div className="text-[13px] text-[#777]">Brak stron do wydrukowania.</div>
          ) : blank ? (
            <div className="flex items-center justify-center bg-white text-[12px] text-[#aaa] shadow-md" style={{ width: pageW, height: pageH }}>
              Pusta strona (rewers kartki)
            </div>
          ) : (
            <div className="relative bg-white shadow-md ring-1 ring-black/20" style={{ width: pageW, height: pageH }}>
              {url ? <img src={url} alt="Podgląd wydruku" className="absolute inset-0 h-full w-full select-none" draggable={false} /> : <Loader2 className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-spin text-[#888]" />}
              {children}
            </div>
          )}
        </div>
      </div>
      <div className="mt-1 h-4 text-[11px] text-[#777]">
        {busy && url && (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" /> Doostrzanie podglądu…
          </span>
        )}
      </div>
    </div>
  );
}
