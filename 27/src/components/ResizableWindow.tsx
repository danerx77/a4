import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Maximize2, Minimize2, RotateCcw, X } from "lucide-react";

/**
 * Okno dialogowe, którego rozmiar i położenie użytkownik zmienia sam:
 *  – przeciąganie za nagłówek (przesuwanie), 8 uchwytów (krawędzie i rogi) do zmiany rozmiaru,
 *  – podwójne kliknięcie nagłówka / przycisk = maksymalizacja, przycisk „↺” = rozmiar domyślny,
 *  – rozmiar i położenie są zapamiętywane (localStorage, klucz `storageKey`),
 *  – okno zawsze mieści się w widocznym obszarze (także po zmianie rozmiaru okna przeglądarki),
 *  – `children` może być funkcją, która dostaje aktualny rozmiar (układ responsywny: wąskie okno = jedna kolumna).
 */

export interface WinSize {
  w: number;
  h: number;
}
interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
  max: boolean;
}

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const HANDLES: { edge: Edge; cls: string; cursor: string }[] = [
  { edge: "n", cls: "left-2 right-2 top-0 h-1.5", cursor: "ns-resize" },
  { edge: "s", cls: "left-2 right-2 bottom-0 h-1.5", cursor: "ns-resize" },
  { edge: "e", cls: "top-2 bottom-2 right-0 w-1.5", cursor: "ew-resize" },
  { edge: "w", cls: "top-2 bottom-2 left-0 w-1.5", cursor: "ew-resize" },
  { edge: "ne", cls: "right-0 top-0 h-3 w-3", cursor: "nesw-resize" },
  { edge: "nw", cls: "left-0 top-0 h-3 w-3", cursor: "nwse-resize" },
  { edge: "se", cls: "bottom-0 right-0 h-3.5 w-3.5", cursor: "nwse-resize" },
  { edge: "sw", cls: "bottom-0 left-0 h-3 w-3", cursor: "nesw-resize" },
];

const vw = () => window.innerWidth;
const vh = () => window.innerHeight;

function clampGeo(g: Geo, min: WinSize): Geo {
  const w = Math.max(Math.min(min.w, vw()), Math.min(g.w, vw()));
  const h = Math.max(Math.min(min.h, vh()), Math.min(g.h, vh()));
  const x = Math.max(0, Math.min(g.x, vw() - w));
  const y = Math.max(0, Math.min(g.y, Math.max(0, vh() - h)));
  return { ...g, w, h, x, y };
}

function initial(key: string, def: WinSize, min: WinSize): Geo {
  let saved: Partial<Geo> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    saved = null;
  }
  const w = Math.min(saved?.w ?? def.w, vw() - 16);
  const h = Math.min(saved?.h ?? def.h, vh() - 16);
  const g: Geo = {
    w,
    h,
    x: saved?.x ?? Math.round((vw() - w) / 2),
    y: saved?.y ?? Math.round((vh() - h) / 2),
    max: !!saved?.max,
  };
  return clampGeo(g, min);
}

export function ResizableWindow({
  storageKey,
  title,
  subtitle,
  icon,
  defaultSize,
  minSize = { w: 520, h: 360 },
  z = 110,
  theme = "modern",
  onClose,
  closeDisabled,
  headerExtra,
  footer,
  children,
  escClose = true,
}: {
  storageKey: string;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  defaultSize: WinSize;
  minSize?: WinSize;
  z?: number;
  theme?: "modern" | "classic";
  onClose: () => void;
  closeDisabled?: boolean;
  /** dodatkowe przyciski w nagłówku (np. wybór układu) */
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode | ((size: WinSize) => ReactNode);
  /** Esc zamyka okno, gdy fokus jest w oknie */
  escClose?: boolean;
}) {
  const key = `pdfforge.winGeo.${storageKey}`;
  const [g, setG] = useState<Geo>(() => initial(key, defaultSize, minSize));
  const gRef = useRef(g);
  gRef.current = g;

  const persist = useCallback(
    (next: Geo) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    },
    [key],
  );

  // mieści się w oknie przeglądarki także po jego zmniejszeniu
  useEffect(() => {
    const onResize = () => setG((c) => clampGeo(c, minSize));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown: Geo = g.max ? { ...g, x: 0, y: 0, w: vw(), h: vh() } : g;
  const [, force] = useState(0);
  useLayoutEffect(() => {
    if (!g.max) return;
    const f = () => force((n) => n + 1);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [g.max]);

  const drag = useRef<{ mode: "move" | Edge; sx: number; sy: number; g0: Geo } | null>(null);

  const onDown = (mode: "move" | Edge) => (e: RPointerEvent) => {
    if (e.button !== 0) return;
    if (mode === "move" && (e.target as HTMLElement).closest("button, select, input, a")) return;
    if (g.max && mode !== "move") return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, g0: g.max ? { ...g, x: 0, y: 0, w: vw(), h: vh() } : g };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    const g0 = d.g0;
    if (d.mode === "move") {
      // przeciągnięcie zmaksymalizowanego okna przywraca poprzedni rozmiar
      if (g0.max || (gRef.current.max && (Math.abs(dx) > 3 || Math.abs(dy) > 3))) {
        const w = Math.min(defaultSize.w, vw() - 16);
        const h = Math.min(defaultSize.h, vh() - 16);
        const next = { ...gRef.current, max: false, w, h, x: e.clientX - w / 2, y: e.clientY - 18 };
        d.g0 = { ...next };
        d.sx = e.clientX;
        d.sy = e.clientY;
        setG(clampGeo(next, minSize));
        return;
      }
      setG(clampGeo({ ...g0, x: g0.x + dx, y: g0.y + dy }, minSize));
      return;
    }
    let { x, y, w, h } = g0;
    const mw = Math.min(minSize.w, vw());
    const mh = Math.min(minSize.h, vh());
    if (d.mode.includes("e")) w = Math.max(mw, Math.min(g0.w + dx, vw() - g0.x));
    if (d.mode.includes("s")) h = Math.max(mh, Math.min(g0.h + dy, vh() - g0.y));
    if (d.mode.includes("w")) {
      const nw = Math.max(mw, Math.min(g0.w - dx, g0.x + g0.w));
      x = g0.x + g0.w - nw;
      w = nw;
    }
    if (d.mode.includes("n")) {
      const nh = Math.max(mh, Math.min(g0.h - dy, g0.y + g0.h));
      y = g0.y + g0.h - nh;
      h = nh;
    }
    setG({ ...g0, x, y, w, h, max: false });
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    persist(gRef.current);
  };

  const toggleMax = () => {
    const next = { ...gRef.current, max: !gRef.current.max };
    setG(next);
    persist(next);
  };
  const reset = () => {
    const w = Math.min(defaultSize.w, vw() - 16);
    const h = Math.min(defaultSize.h, vh() - 16);
    const next = clampGeo({ w, h, x: Math.round((vw() - w) / 2), y: Math.round((vh() - h) / 2), max: false }, minSize);
    setG(next);
    persist(next);
  };

  const classic = theme === "classic";
  const size: WinSize = { w: shown.w, h: shown.h };

  return (
    <div
      className="fixed inset-0 bg-black/40"
      style={{ zIndex: z }}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (escClose && e.key === "Escape" && !closeDisabled) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        className={`absolute flex flex-col overflow-hidden bg-white shadow-2xl ${shown.max ? "" : classic ? "rounded-lg border border-[#8a8a8a]" : "rounded-2xl"}`}
        style={{ left: shown.x, top: shown.y, width: shown.w, height: shown.h }}
        role="dialog"
        aria-label={typeof title === "string" ? title : undefined}
      >
        <div
          className={`flex shrink-0 cursor-default select-none items-center gap-2 ${classic ? "bg-white px-3 py-2" : "border-b border-[#e3e3e3] px-5 py-3"}`}
          onPointerDown={onDown("move")}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onDoubleClick={(e) => !(e.target as HTMLElement).closest("button, select, input") && toggleMax()}
        >
          {icon}
          <h2 className={`truncate ${classic ? "text-[13px] text-[#111]" : "text-[15px] font-bold text-[#222]"}`}>{title}</h2>
          {subtitle && <span className="ml-2 min-w-0 truncate text-[12.5px] text-[#777]">{subtitle}</span>}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {headerExtra}
            <button onClick={reset} title="Rozmiar domyślny" aria-label="Rozmiar domyślny" className="rounded p-1 text-[#666] hover:bg-[#eee]">
              <RotateCcw size={14} />
            </button>
            <button onClick={toggleMax} title={g.max ? "Przywróć rozmiar" : "Maksymalizuj (dwuklik na nagłówku)"} aria-label="Maksymalizuj" className="rounded p-1 text-[#666] hover:bg-[#eee]">
              {g.max ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button onClick={onClose} disabled={closeDisabled} className="rounded p-1 text-[#666] hover:bg-[#e81123] hover:text-white disabled:opacity-40" aria-label="Zamknij">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1">{typeof children === "function" ? children(size) : children}</div>
        {footer}
        {!shown.max &&
          HANDLES.map((h) => (
            <div
              key={h.edge}
              className={`absolute z-10 ${h.cls}`}
              style={{ cursor: h.cursor, touchAction: "none" }}
              onPointerDown={onDown(h.edge)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
          ))}
        {!shown.max && (
          <svg className="pointer-events-none absolute bottom-0.5 right-0.5 z-10 text-[#b5b5b5]" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 3 3 11M11 7 7 11" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          </svg>
        )}
      </div>
    </div>
  );
}
