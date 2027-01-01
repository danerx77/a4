import { useMemo } from "react";
import { Columns2, FolderOpen, Sparkles } from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { PageGrid } from "./PageGrid";
import { getSource } from "../lib/pdf";
import { srcColor } from "../lib/menus";
import { pickFiles } from "../lib/picker";

function PaneHeader({ doc, side }: { doc: DocState; side: 0 | 1 }) {
  const { docs, active, second, ui, setUI, getSelection } = useStore();
  const sel = getSelection(doc.id).length;
  const sources = useMemo(() => {
    const m = new Map<string, number>();
    doc.pages.forEach((p) => p.src && m.set(p.src, (m.get(p.src) ?? 0) + 1));
    return Array.from(m.entries());
  }, [doc.pages]);

  const change = (id: string) => {
    if (side === 0) {
      if (second && id === second.id) setUI({ activeId: id, splitId: active?.id ?? null });
      else setUI({ activeId: id });
    } else if (active && id === active.id) setUI({ activeId: doc.id, splitId: id });
    else setUI({ splitId: id });
  };

  return (
    <div className="flex h-10 shrink-0 items-center gap-3 border-b border-[#d4d4d4] bg-[#f6f6f6] px-4 text-[12.5px]">
      {ui.split ? (
        <select
          value={doc.id}
          onChange={(e) => change(e.target.value)}
          className="max-w-[260px] truncate rounded-md border border-[#c9c9c9] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#222] outline-none focus:border-[#1473e6]"
        >
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      ) : (
        <span className="max-w-[320px] truncate font-semibold text-[#222]">{doc.name}</span>
      )}
      <span className="text-[#777]">
        {doc.pages.length} {pl(doc.pages.length)}
        {sel > 0 && <span className="ml-2 font-semibold text-[#1473e6]">· zaznaczono {sel}</span>}
      </span>
      {sources.length > 1 && (
        <div className="ml-auto flex min-w-0 items-center gap-3 overflow-hidden text-[11.5px] text-[#666]">
          {sources.map(([id, n]) => (
            <span key={id} className="flex min-w-0 items-center gap-1.5" title={`Strony pochodzące z „${getSource(id)?.name}”`}>
              <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: srcColor(id) }} />
              <span className="max-w-[140px] truncate">{getSource(id)?.name}</span>
              <span className="text-[#999]">({n})</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function pl(n: number) {
  if (n === 1) return "strona";
  const d = n % 10;
  const t = n % 100;
  if (d >= 2 && d <= 4 && !(t >= 12 && t <= 14)) return "strony";
  return "stron";
}

function Pane({ doc, side }: { doc: DocState; side: 0 | 1 }) {
  const { ui, setUI } = useStore();
  const focused = ui.split && ui.focus === side;
  return (
    <section
      className={`relative flex min-w-0 flex-1 flex-col ${side === 1 ? "border-l-2 border-[#c4c4c4]" : ""}`}
      onMouseDownCapture={() => ui.split && ui.focus !== side && setUI({ focus: side })}
    >
      {focused && <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[2px] bg-[#1473e6]" />}
      <PaneHeader doc={doc} side={side} />
      <PageGrid key={doc.id} doc={doc} side={side} />
    </section>
  );
}

function EmptySecondPane() {
  const { addSample, ui, setUI } = useStore();
  return (
    <section
      className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 border-l-2 border-[#c4c4c4] bg-[#efefef] p-8 text-center"
      onMouseDownCapture={() => ui.focus !== 1 && setUI({ focus: 1 })}
    >
      <Columns2 size={36} strokeWidth={1.4} className="text-[#9a9a9a]" />
      <div className="text-[15px] font-semibold text-[#444]">Otwórz drugi plik, aby przenosić strony między dokumentami</div>
      <div className="flex gap-2">
        <button
          onClick={() => pickFiles()}
          className="flex items-center gap-2 rounded-full bg-[#1473e6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0d66d0]"
        >
          <FolderOpen size={15} /> Otwórz PDF
        </button>
        <button
          onClick={() => addSample("contract")}
          className="flex items-center gap-2 rounded-full border border-[#b9b9b9] bg-white px-4 py-2 text-[13px] font-semibold text-[#333] hover:bg-[#f4f4f4]"
        >
          <Sparkles size={15} /> Przykładowa umowa
        </button>
      </div>
    </section>
  );
}

export function OrganizeView() {
  const { active, second, ui } = useStore();
  if (!active) return null;
  return (
    <div className="flex min-h-0 flex-1 bg-[#ececec]">
      <Pane doc={active} side={0} />
      {ui.split && (second ? <Pane doc={second} side={1} /> : <EmptySecondPane />)}
    </div>
  );
}
