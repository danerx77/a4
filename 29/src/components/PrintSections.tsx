import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ChevronUp, EyeOff, Plus } from "lucide-react";
import { SECTION_TITLE, type SectionId } from "../lib/printLayout";

/** Jedna sekcja okna Drukuj: nagłówek z szewronem (zwiń / rozwiń), podsumowaniem po zwinięciu oraz przyciskami
 *  „w górę / w dół / ukryj” widocznymi po najechaniu. Wygląd jak „Rozmiar i obsługa stron” w czytnikach PDF. */
export function PSection({
  id,
  summary,
  collapsed,
  dense,
  flat,
  first,
  last,
  onToggle,
  onMove,
  onHide,
  children,
}: {
  id: SectionId;
  summary?: string;
  collapsed: boolean;
  dense: boolean;
  flat?: boolean;
  first: boolean;
  last: boolean;
  onToggle: () => void;
  onMove: (dir: -1 | 1) => void;
  onHide: () => void;
  children: ReactNode;
}) {
  const mini = "flex h-6 w-6 items-center justify-center rounded text-[#777] hover:bg-[#e3e8f0] hover:text-[#222] disabled:opacity-25 disabled:hover:bg-transparent";
  return (
    <section className={`group/sec break-inside-avoid ${flat ? "mb-1.5 rounded-md" : dense ? "mb-1.5 rounded-md" : "mb-3 rounded-lg"} border border-[#e3e3e3] bg-white`} data-section={id}>
      <div className={`relative flex items-center gap-1 rounded-t-[inherit] ${flat ? "bg-white" : "bg-[#f6f7f9]"} pr-1 ${collapsed ? "rounded-b-[inherit]" : "border-b border-[#ececec]"}`}>
        <button
          onClick={onToggle}
          aria-expanded={!collapsed}
          className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0 px-2.5 text-left ${flat ? "py-0.5" : dense ? "py-1" : "py-1.5"}`}
          title={collapsed ? "Rozwiń sekcję" : "Zwiń sekcję do jednego wiersza"}
        >
          {collapsed ? <ChevronRight size={14} className="shrink-0 text-[#666]" /> : <ChevronDown size={14} className="shrink-0 text-[#666]" />}
          <span className="min-w-0 flex-1 text-[12px] font-bold leading-tight text-[#333]">{SECTION_TITLE[id]}</span>
          {collapsed && summary && <span className="min-w-0 max-w-full pl-5 text-[12px] font-normal leading-tight text-[#1473e6]">{summary}</span>}
        </button>
        {/* przyciski przesuwania / ukrywania pojawiają się po najechaniu NAD nagłówkiem (nie zabierają miejsca tytułowi) */}
        <span className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center rounded-md bg-white/95 opacity-0 shadow-sm ring-1 ring-[#dde3ee] transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/sec:pointer-events-auto group-hover/sec:opacity-100">
          <button className={mini} disabled={first} onClick={() => onMove(-1)} title="Przesuń sekcję wyżej" aria-label="Przesuń sekcję wyżej">
            <ChevronUp size={14} />
          </button>
          <button className={mini} disabled={last} onClick={() => onMove(1)} title="Przesuń sekcję niżej" aria-label="Przesuń sekcję niżej">
            <ChevronDown size={14} />
          </button>
          <button className={mini} onClick={onHide} title="Ukryj sekcję (przywrócisz ją z paska na dole albo z menu „Układ”)" aria-label="Ukryj sekcję">
            <EyeOff size={13} />
          </button>
        </span>
      </div>
      {!collapsed && <div className={flat ? "px-2.5 py-1.5" : dense ? "px-2.5 py-2" : "px-3 py-3"}>{children}</div>}
    </section>
  );
}

/** Pasek z ukrytymi sekcjami – jedno kliknięcie przywraca sekcję. */
export function HiddenSectionsBar({ hidden, onShow, onShowAll }: { hidden: SectionId[]; onShow: (id: SectionId) => void; onShowAll: () => void }) {
  if (!hidden.length) return null;
  return (
    <div className="mt-1 rounded-lg border border-dashed border-[#cfd6e2] bg-[#fafbfd] p-2">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">
        Ukryte sekcje ({hidden.length})
        <button onClick={onShowAll} className="rounded px-1.5 py-0.5 normal-case text-[#1473e6] hover:bg-[#e8f0fb]">
          Pokaż wszystkie
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {hidden.map((id) => (
          <button key={id} onClick={() => onShow(id)} className="flex max-w-full items-center gap-1 rounded-full border border-[#c9d3e3] text-left leading-tight bg-white px-2 py-0.5 text-[11.5px] text-[#334] hover:border-[#1473e6] hover:bg-[#eaf2fe]">
            <Plus size={11} /> {SECTION_TITLE[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Przewijany panel ustawień okna Drukuj. Skala (CSS `zoom`) jest stała albo – przy `fit` – sama się zmniejsza (do 70 %),
 *  gdy zawartość nie mieści się w wysokości okna, i wraca do `zoom`, gdy miejsca jest dość. Dzięki temu w układzie
 *  „Minimalistycznym” nie trzeba przewijać. Szerokość zawsze = szerokość panelu (procenty nie są skalowane przez `zoom`). */
export function FitPane({
  zoom,
  fit,
  className,
  style,
  innerClassName,
  children,
}: {
  zoom: number;
  fit: boolean;
  className?: string;
  style?: CSSProperties;
  innerClassName?: string;
  children: ReactNode;
}) {
  const paneRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState(zoom);
  const zRef = useRef(zoom);
  zRef.current = z;
  useEffect(() => setZ(zoom), [zoom, fit]);
  useEffect(() => {
    const pane = paneRef.current;
    const inner = innerRef.current;
    if (!fit || !pane || !inner) return;
    let raf = 0;
    let n = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const ph = pane.clientHeight;
        const h = inner.getBoundingClientRect().height;
        if (ph < 80 || h < 40) return;
        const cur = zRef.current;
        let next = cur;
        if (h > ph + 1) next = Math.max(0.7, (cur * ph * 0.99) / h);
        else if (cur < zoom && h < ph * 0.9) next = Math.min(zoom, (cur * ph * 0.96) / h);
        next = Math.round(next * 100) / 100;
        if (Math.abs(next - cur) >= 0.015 && n++ < 40) setZ(next);
      });
    };
    const ro = new ResizeObserver(() => {
      n = 0;
      measure();
    });
    ro.observe(pane);
    ro.observe(inner);
    measure();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [fit, zoom]);
  return (
    <div ref={paneRef} className={className} style={style}>
      <div ref={innerRef} className={innerClassName} style={{ zoom: fit ? z : zoom }}>
        {children}
      </div>
    </div>
  );
}
