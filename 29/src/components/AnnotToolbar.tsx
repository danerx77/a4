import { Circle, Highlighter, MessageSquare, MousePointer2, MoveUpRight, Minus, Pencil, Pin, PinOff, Square, Strikethrough, Underline, X } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import type { AnnotTool } from "../lib/types";
import { ANNOT_COLORS, getPin, setPin, subscribePin } from "../lib/annotUtil";
import { useStore } from "../store";

const TOOLS: { tool: AnnotTool; icon: ReactNode; label: string; key: string }[] = [
  { tool: "select", icon: <MousePointer2 size={16} />, label: "Zaznacz / przesuń komentarz", key: "V" },
  { tool: "note", icon: <MessageSquare size={16} />, label: "Dodaj komentarz (kliknij na stronie)", key: "N" },
  { tool: "highlight", icon: <Highlighter size={16} />, label: "Zakreśl tekst", key: "H" },
  { tool: "underline", icon: <Underline size={16} />, label: "Podkreśl tekst", key: "U" },
  { tool: "strike", icon: <Strikethrough size={16} />, label: "Przekreśl tekst", key: "S" },
  { tool: "rect", icon: <Square size={16} />, label: "Prostokąt", key: "R" },
  { tool: "ellipse", icon: <Circle size={16} />, label: "Elipsa", key: "O" },
  { tool: "line", icon: <Minus size={16} />, label: "Linia", key: "L" },
  { tool: "arrow", icon: <MoveUpRight size={16} />, label: "Strzałka", key: "A" },
  { tool: "ink", icon: <Pencil size={16} />, label: "Rysuj odręcznie", key: "D" },
];

export const ANNOT_KEYS: Record<string, AnnotTool> = Object.fromEntries(TOOLS.map((t) => [t.key.toLowerCase(), t.tool]));

export function AnnotToolbar({ panelOpen, onPanel, count }: { panelOpen: boolean; onPanel: () => void; count: number }) {
  const { ui, setUI } = useStore();
  const pinned = useSyncExternalStore(subscribePin, getPin);
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-[#e0c25a] bg-[#fff8dc] px-3">
      <span className="mr-1 flex items-center gap-1.5 text-[12.5px] font-bold text-[#7a5a00]">
        <MessageSquare size={15} /> Komentarze
      </span>
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          title={`${t.label} (${t.key})`}
          aria-label={t.label}
          onClick={() => setUI({ annotTool: t.tool })}
          className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
            ui.annotTool === t.tool ? "bg-[#1473e6] text-white shadow" : "text-[#4a3b00] hover:bg-[#f5e7a8]"
          }`}
        >
          {t.icon}
        </button>
      ))}
      <div className="mx-1 h-5 w-px bg-[#d9c46a]" />
      <button
        onClick={() => setPin(!pinned)}
        aria-pressed={pinned}
        title={pinned ? "Narzędzie zostaje wybrane po dodaniu komentarza (kliknij, aby wyłączyć)" : "Zachowaj narzędzie zaznaczone po dodaniu komentarza"}
        aria-label="Zachowaj narzędzie zaznaczone"
        className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${pinned ? "bg-[#d6e6fb] text-[#0b4fa8]" : "text-[#4a3b00] hover:bg-[#f5e7a8]"}`}
      >
        {pinned ? <Pin size={15} /> : <PinOff size={15} />}
      </button>
      <div className="mx-1 h-5 w-px bg-[#d9c46a]" />
      <div className="flex items-center gap-1" title="Kolor nowych komentarzy">
        {ANNOT_COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setUI({ annotColor: c })}
            aria-label={`Kolor ${c}`}
            className={`h-5 w-5 rounded-full border ${ui.annotColor === c ? "ring-2 ring-[#1473e6] ring-offset-1" : "border-black/15"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <button
        onClick={onPanel}
        className={`ml-3 flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold ${panelOpen ? "bg-[#1473e6] text-white" : "text-[#4a3b00] hover:bg-[#f5e7a8]"}`}
      >
        Lista komentarzy
        <span className={`rounded-full px-1.5 text-[11px] ${panelOpen ? "bg-white/25" : "bg-[#e9d37c]"}`}>{count}</span>
      </button>
      <span className="ml-auto hidden text-[11.5px] text-[#7a6a2a] xl:inline">Zakreślanie: przeciągnij po tekście · Esc – wróć do zaznaczania</span>
      <button
        onClick={() => setUI({ commentTool: false, annotTool: "select" })}
        className="ml-2 flex h-8 w-8 items-center justify-center rounded-md text-[#4a3b00] hover:bg-[#f5e7a8]"
        title="Zamknij narzędzia komentarzy"
        aria-label="Zamknij narzędzia komentarzy"
      >
        <X size={16} />
      </button>
    </div>
  );
}
