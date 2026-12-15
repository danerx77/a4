import { useState, type ReactNode } from "react";
import {
  CheckSquare,
  ChevronDown,
  Columns2,
  Copy,
  CopyPlus,
  Download,
  FileInput,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  PanelTop,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Undo2,
  BookOpen,
  Printer,
  Type,
  MessageSquare,
} from "lucide-react";
import { useStore } from "../store";
import { Menu, type MenuItem } from "./Menu";
import { transferItems } from "../lib/menus";
import { pickFiles } from "../lib/picker";

function Btn({
  icon,
  label,
  title,
  onClick,
  disabled,
  active,
  caret,
  strong,
}: {
  icon: ReactNode;
  label?: string;
  title: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  active?: boolean;
  caret?: boolean;
  strong?: boolean;
}) {
  return (
    <button
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors ${
        disabled
          ? "cursor-not-allowed text-[#b5b5b5]"
          : active
            ? "bg-[#d6e6fb] text-[#0b4fa8]"
            : "text-[#333] hover:bg-[#ececec]"
      }`}
    >
      {icon}
      {label && <span className={`hidden whitespace-nowrap ${strong ? "xl:inline" : "2xl:inline"}`}>{label}</span>}
      {caret && <ChevronDown size={12} className="-ml-0.5 opacity-60" />}
    </button>
  );
}

const Sep = () => <div className="mx-1 h-5 w-px bg-[#d8d8d8]" />;

export function ToolStrip({ onHF, onPrint }: { onHF: () => void; onPrint: () => void }) {
  const store = useStore();
  const { ui, setUI, target, canUndo, canRedo, undoLabel, redoLabel } = store;
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  const organize = ui.mode === "organize";
  const sel = target ? store.getSelection(target.id) : [];
  const has = sel.length > 0;
  const docId = target?.id ?? "";

  const insertIndex = () => {
    if (!target) return 0;
    if (!sel.length) return target.pages.length;
    const last = Math.max(...sel.map((id) => target.pages.findIndex((p) => p.id === id)));
    return last + 1;
  };

  const openMoveMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const items = transferItems(store, docId, sel);
    setMenu({ x: r.left, y: r.bottom + 4, items });
  };

  return (
    <div className="flex h-[46px] shrink-0 items-center gap-1 border-b border-[#d4d4d4] bg-white px-3">
      <div className="mr-2 flex rounded-lg bg-[#efefef] p-0.5">
        <button
          onClick={() => setUI({ mode: "view" })}
          className={`flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-semibold transition-colors ${
            !organize ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"
          }`}
        >
          <BookOpen size={14} /> Wyświetl
        </button>
        <button
          onClick={() => setUI({ mode: "organize" })}
          className={`flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-semibold transition-colors ${
            organize ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"
          }`}
        >
          <LayoutGrid size={14} /> Organizuj strony
        </button>
      </div>

      <Btn icon={<FolderOpen size={16} />} label="Otwórz" title="Otwórz plik PDF" onClick={() => pickFiles()} />
      <Btn
        icon={<Undo2 size={16} />}
        title={canUndo ? `Cofnij: ${undoLabel}` : "Cofnij"}
        disabled={!canUndo}
        onClick={store.undo}
      />
      <Btn
        icon={<Redo2 size={16} />}
        title={canRedo ? `Ponów: ${redoLabel}` : "Ponów"}
        disabled={!canRedo}
        onClick={store.redo}
      />

      {organize && target && (
        <>
          <Sep />
          <Btn
            icon={<CheckSquare size={16} />}
            title="Zaznacz wszystkie strony (Ctrl+A)"
            onClick={() => store.setSelection(target.id, target.pages.map((p) => p.id))}
            disabled={!target.pages.length}
          />
          <Btn icon={<RotateCcw size={16} />} title="Obróć w lewo" disabled={!has} onClick={() => store.rotate(docId, sel, -90)} />
          <Btn icon={<RotateCw size={16} />} title="Obróć w prawo" disabled={!has} onClick={() => store.rotate(docId, sel, 90)} />
          <Btn icon={<Trash2 size={16} />} title="Usuń zaznaczone strony (Delete)" disabled={!has} onClick={() => store.remove(docId, sel)} />
          <Sep />
          <Btn icon={<Copy size={16} />} label="Duplikuj" title="Duplikuj zaznaczone strony" disabled={!has} onClick={() => store.duplicate(docId, sel)} />
          <Btn icon={<FilePlus2 size={16} />} label="Pusta" title="Wstaw pustą stronę" onClick={() => store.insertBlank(docId, insertIndex())} />
          <Btn icon={<FileInput size={16} />} label="Z pliku" title="Wstaw strony z innego pliku PDF" onClick={() => pickFiles({ docId, index: insertIndex() })} />
          <Btn icon={<Scissors size={16} />} label="Wyodrębnij" title="Wyodrębnij zaznaczone strony do nowego pliku" disabled={!has} onClick={() => store.extract(docId, sel)} />
          <Btn
            icon={<CopyPlus size={16} />}
            label="Kopiuj do"
            title="Skopiuj zaznaczone strony do innego pliku (oryginał zostaje bez zmian)"
            disabled={!has}
            caret
            onClick={openMoveMenu}
          />
        </>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1">
        {organize && (
          <>
            <Btn
              icon={<Columns2 size={16} />}
              label="Dwa pliki"
              strong
              title="Podziel widok na dwa pliki obok siebie"
              active={ui.split}
              onClick={() => setUI({ split: !ui.split, focus: 0 })}
            />
            <div className="mx-1 flex items-center gap-2 text-[#777]" title="Rozmiar miniatur">
              <LayoutGrid size={12} />
              <input
                type="range"
                min={110}
                max={300}
                step={2}
                value={ui.thumb}
                onChange={(e) => setUI({ thumb: Number(e.target.value) })}
                className="h-1 w-16 cursor-pointer accent-[#1473e6]"
              />
              <LayoutGrid size={17} />
            </div>
            <Sep />
          </>
        )}
        <Btn
          icon={<MessageSquare size={16} />}
          label="Komentarz"
          strong
          title="Komentarze: notatki, zakreślenia, strzałki, rysunki"
          active={!organize && ui.commentTool && !ui.textTool}
          disabled={!target}
          onClick={() =>
            setUI(!organize && ui.commentTool ? { commentTool: false, annotTool: "select" } : { mode: "view", commentTool: true, textTool: false })
          }
        />
        <Btn
          icon={<Type size={16} />}
          label="Edytuj PDF"
          strong
          title="Edytuj PDF: tekst, obrazy, łącza, znak wodny"
          active={!organize && ui.textTool}
          disabled={!target}
          onClick={() => setUI(!organize && ui.textTool ? { textTool: false } : { mode: "view", textTool: true, commentTool: false })}
        />
        <Btn
          icon={<PanelTop size={16} />}
          label="Nagłówek i stopka"
          strong
          title="Nagłówek, stopka i numeracja stron"
          active={!!target?.hf.enabled}
          disabled={!target}
          onClick={onHF}
        />
        <Btn icon={<Printer size={16} />} label="Drukuj" strong title="Drukuj (Ctrl+P)" disabled={!target} onClick={onPrint} />
        <button
          disabled={!target}
          onClick={() => target && store.save(target.id)}
          className="ml-1 flex h-8 items-center gap-1.5 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]"
          title="Zapisz plik PDF z wszystkimi zmianami"
        >
          <Download size={15} /> Zapisz
        </button>
      </div>
      {menu && <Menu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
