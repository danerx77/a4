import { useState, type ReactNode } from "react";
import { useLayout, resetToolbar, toggleBar, toggleToolbarItem, openCustomizeToolbar, TOOLBAR_ITEMS, GROUP_LABEL } from "../lib/layout";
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
  PanelLeft,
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
  MoreHorizontal,
  Settings2,
  RotateCcw as ResetIcon,
  EyeOff,
  X,
} from "lucide-react";
import { useStore } from "../store";
import { Menu, type MenuItem } from "./Menu";
import { transferItems } from "../lib/menus";
import { pickFiles } from "../lib/picker";

function Btn({
  id,
  icon,
  label,
  title,
  onClick,
  disabled,
  active,
  caret,
  strong,
}: {
  id?: string;
  icon: ReactNode;
  label?: string;
  title: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  active?: boolean;
  caret?: boolean;
  strong?: boolean;
}) {
  const { hidden } = useLayout();
  if (id && hidden.includes(id)) return null;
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
  const layout = useLayout();
  const { hidden } = layout;
  const hid = (id: string) => hidden.includes(id);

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
      <div className={`mr-2 rounded-lg bg-[#efefef] p-0.5 ${hid("mode") ? "hidden" : "flex"}`}>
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

      <Btn id="open" icon={<FolderOpen size={16} />} label="Otwórz" title="Otwórz plik PDF" onClick={() => pickFiles()} />
      <Btn
        id="undo"
        icon={<Undo2 size={16} />}
        title={canUndo ? `Cofnij: ${undoLabel}` : "Cofnij"}
        disabled={!canUndo}
        onClick={store.undo}
      />
      <Btn
        id="redo"
        icon={<Redo2 size={16} />}
        title={canRedo ? `Ponów: ${redoLabel}` : "Ponów"}
        disabled={!canRedo}
        onClick={store.redo}
      />

      {organize && target && (
        <>
          <Sep />
          <Btn id="selectAll"
            icon={<CheckSquare size={16} />}
            title="Zaznacz wszystkie strony (Ctrl+A)"
            onClick={() => store.setSelection(target.id, target.pages.map((p) => p.id))}
            disabled={!target.pages.length}
          />
          <Btn id="rotL" icon={<RotateCcw size={16} />} title="Obróć w lewo" disabled={!has} onClick={() => store.rotate(docId, sel, -90)} />
          <Btn id="rotR" icon={<RotateCw size={16} />} title="Obróć w prawo" disabled={!has} onClick={() => store.rotate(docId, sel, 90)} />
          <Btn id="delete" icon={<Trash2 size={16} />} title="Usuń zaznaczone strony (Delete)" disabled={!has} onClick={() => store.remove(docId, sel)} />
          <Sep />
          <Btn id="duplicate" icon={<Copy size={16} />} label="Duplikuj" title="Duplikuj zaznaczone strony" disabled={!has} onClick={() => store.duplicate(docId, sel)} />
          <Btn id="blank" icon={<FilePlus2 size={16} />} label="Pusta" title="Wstaw pustą stronę" onClick={() => store.insertBlank(docId, insertIndex())} />
          <Btn id="fromFile" icon={<FileInput size={16} />} label="Z pliku" title="Wstaw strony z innego pliku PDF" onClick={() => pickFiles({ docId, index: insertIndex() })} />
          <Btn id="extract" icon={<Scissors size={16} />} label="Wyodrębnij" title="Wyodrębnij zaznaczone strony do nowego pliku" disabled={!has} onClick={() => store.extract(docId, sel)} />
          <Btn id="copyTo"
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
            <Btn id="split"
              icon={<Columns2 size={16} />}
              label="Dwa pliki"
              strong
              title="Podziel widok na dwa pliki obok siebie"
              active={ui.split}
              onClick={() => setUI({ split: !ui.split, focus: 0 })}
            />
            <div className={`mx-1 items-center gap-2 text-[#777] ${hid("thumbs") ? "hidden" : "flex"}`} title="Rozmiar miniatur">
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
        <Btn id="comment"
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
        <Btn id="edit"
          icon={<Type size={16} />}
          label="Edytuj PDF"
          strong
          title="Edytuj PDF: tekst, obrazy, łącza, znak wodny"
          active={!organize && ui.textTool}
          disabled={!target}
          onClick={() => setUI(!organize && ui.textTool ? { textTool: false } : { mode: "view", textTool: true, commentTool: false })}
        />
        <Btn id="hf"
          icon={<PanelTop size={16} />}
          label="Nagłówek i stopka"
          strong
          title="Nagłówek, stopka i numeracja stron"
          active={!!target?.hf.enabled}
          disabled={!target}
          onClick={onHF}
        />
        <Btn id="print" icon={<Printer size={16} />} label="Drukuj" strong title="Drukuj (Ctrl+P)" disabled={!target} onClick={onPrint} />
        <button
          disabled={!target}
          onClick={() => target && store.save(target.id)}
          className={`ml-1 h-8 items-center gap-1.5 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9] ${hid("save") ? "hidden" : "flex"}`}
          title="Zapisz plik PDF z wszystkimi zmianami"
        >
          <Download size={15} /> Zapisz
        </button>
      </div>
      <button
        title="Więcej – dostosuj pasek narzędzi"
        aria-label="Więcej"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({
            x: r.right - 230,
            y: r.bottom + 4,
            items: [
              { label: "Dostosuj pasek narzędzi", icon: <Settings2 size={15} />, onClick: openCustomizeToolbar },
              { label: "Zresetuj pasek narzędzi", icon: <ResetIcon size={15} />, onClick: resetToolbar },
              { separator: true },
              { label: "Ukryj pasek narzędzi (F8)", icon: <EyeOff size={15} />, onClick: () => toggleBar("toolstrip") },
              { label: layout.lefttool ? "Ukryj lewy pasek narzędzi (F7)" : "Pokaż lewy pasek narzędzi (F7)", icon: <PanelLeft size={15} />, onClick: () => toggleBar("lefttool") },
            ],
          });
        }}
        className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0b57d0] text-white hover:bg-[#0a49ad]"
      >
        <MoreHorizontal size={16} />
      </button>
      {menu && <Menu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** "Dostosuj pasek narzędzi" – choose which buttons are shown. */
export function CustomizeToolbarDialog({ onClose }: { onClose: () => void }) {
  const { hidden } = useLayout();
  const groups = (["main", "organize", "right", "left"] as const).map((g) => ({ g, items: TOOLBAR_ITEMS.filter((i) => i.group === g) }));
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Dostosuj pasek narzędzi">
        <div className="flex items-center gap-2 border-b border-[#e3e3e3] px-5 py-3">
          <Settings2 size={17} className="text-[#1473e6]" />
          <h2 className="text-[15px] font-bold text-[#222]">Dostosuj pasek narzędzi</h2>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          <p className="mb-2 text-[12px] text-[#777]">Zaznacz przyciski, które mają być widoczne na pasku narzędzi.</p>
          {groups.map(({ g, items }) => (
            <div key={g} className="mb-3">
              <div className="mb-1 text-[11.5px] font-bold uppercase tracking-wide text-[#888]">{GROUP_LABEL[g]}</div>
              {items.map((it) => (
                <label key={it.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[13px] text-[#222] hover:bg-[#f3f6fb]">
                  <input type="checkbox" className="accent-[#1473e6]" checked={!hidden.includes(it.id)} onChange={() => toggleToolbarItem(it.id)} />
                  {it.label}
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-[#e3e3e3] px-5 py-3">
          <button onClick={resetToolbar} className="flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            <ResetIcon size={14} /> Zresetuj
          </button>
          <button onClick={onClose} className="h-9 rounded-full bg-[#1473e6] px-7 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
            Gotowe
          </button>
        </div>
      </div>
    </div>
  );
}
