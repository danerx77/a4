import type { ReactNode } from "react";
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
      <div className={`flex items-center gap-1 rounded-t-[inherit] ${flat ? "bg-white" : "bg-[#f6f7f9]"} pr-1 ${collapsed ? "rounded-b-[inherit]" : "border-b border-[#ececec]"}`}>
        <button
          onClick={onToggle}
          aria-expanded={!collapsed}
          className={`flex min-w-0 flex-1 items-center gap-1.5 px-2.5 text-left ${flat ? "py-0.5" : dense ? "py-1" : "py-1.5"}`}
          title={collapsed ? "Rozwiń sekcję" : "Zwiń sekcję do jednego wiersza"}
        >
          {collapsed ? <ChevronRight size={14} className="shrink-0 text-[#666]" /> : <ChevronDown size={14} className="shrink-0 text-[#666]" />}
          <span className="shrink-0 text-[12px] font-bold text-[#333]">{SECTION_TITLE[id]}</span>
          {collapsed && summary && <span className="min-w-0 flex-1 truncate pl-2 text-right text-[12px] font-normal text-[#1473e6]">{summary}</span>}
        </button>
        <span className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/sec:opacity-100">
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
    <div className="mt-2 rounded-lg border border-dashed border-[#cfd6e2] bg-[#fafbfd] p-2">
      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">
        Ukryte sekcje ({hidden.length})
        <button onClick={onShowAll} className="rounded px-1.5 py-0.5 normal-case text-[#1473e6] hover:bg-[#e8f0fb]">
          Pokaż wszystkie
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {hidden.map((id) => (
          <button key={id} onClick={() => onShow(id)} className="flex items-center gap-1 rounded-full border border-[#c9d3e3] bg-white px-2 py-0.5 text-[11.5px] text-[#334] hover:border-[#1473e6] hover:bg-[#eaf2fe]">
            <Plus size={11} /> {SECTION_TITLE[id]}
          </button>
        ))}
      </div>
    </div>
  );
}
