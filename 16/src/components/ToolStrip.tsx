import { createElement, useState, type ReactNode } from "react";
import { useLayout, resetBar, toggleBar, openCustomizeToolbar } from "../lib/layout";
import { barMenu, cmdDisabled, getCmd, type Ctx } from "../lib/commands";
import { useViewTool } from "../lib/viewTool";
import {
  CheckSquare,
  ChevronDown,
  Columns2,
  Copy,
  CopyPlus,
  FileInput,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  PanelLeft,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Undo2,
  BookOpen,
  MoreHorizontal,
  Settings2,
  RotateCcw as ResetIcon,
  EyeOff,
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
  labelOff,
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
  /** text label switched off for this button (icon only) */
  labelOff?: boolean;
}) {
  const { hidden, labelMode } = useLayout();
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
      {label && !labelOff && labelMode !== "never" && <span className={`${labelMode === "always" ? "inline" : "hidden"} whitespace-nowrap ${labelMode === "always" ? "" : strong ? "xl:inline" : "2xl:inline"}`}>{label}</span>}
      {caret && <ChevronDown size={12} className="-ml-0.5 opacity-60" />}
    </button>
  );
}

const Sep = () => <div className="mx-1 h-5 w-px bg-[#d8d8d8]" />;

export function ToolStrip(_props: { onHF: () => void; onPrint: () => void }) {
  const store = useStore();
  const { ui, setUI, target, canUndo, canRedo, undoLabel, redoLabel } = store;
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const layout = useLayout();
  const ctx: Ctx = { store, vt: useViewTool() };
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
    <div
      className="flex min-h-[46px] shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-[#d4d4d4] bg-white px-3 py-1"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY, items: barMenu("top", layout) });
      }}
    >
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
        {layout.topbar.map((id, i) => {
          if (id === "|") return <Sep key={`sep${i}`} />;
          const cmd = getCmd(id);
          if (!cmd) return null;
          const disabled = cmdDisabled(cmd, ctx);
          const active = !!cmd.active?.(ctx);
          const Icon = cmd.icon;
          const title = cmd.tip ?? `${cmd.label}${cmd.hint ? ` (${cmd.hint})` : ""}`;
          // the main "Zapisz" action keeps the blue pill look of Acrobat
          if (id === "save")
            return (
              <button
                key={`${id}${i}`}
                disabled={disabled}
                onClick={() => cmd.run(ctx)}
                className="ml-1 flex h-8 items-center gap-1.5 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]"
                title={title}
              >
                <Icon size={15} /> {cmd.label}
              </button>
            );
          return (
            <Btn
              key={`${id}${i}`}
              icon={<Icon size={layout.iconSize} />}
              label={cmd.label.replace(/…$/, "")}
              labelOff={layout.nolabel.includes(id)}
              strong
              title={title}
              active={active}
              disabled={disabled}
              caret={!!cmd.sub}
              onClick={(e) => {
                // a button with related tools (select ▸ hand…, comment ▸ highlight…) opens them in a small menu
                if (cmd.sub) {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({
                    x: r.left,
                    y: r.bottom + 4,
                    items: [
                      ...(cmd.menuOnClick ? [] : [{ label: cmd.label, icon: createElement(cmd.icon, { size: 15 }), onClick: () => cmd.run(ctx) } as MenuItem, { separator: true } as MenuItem]),
                      ...cmd.sub
                        .map((sid) => getCmd(sid))
                        .filter((c): c is NonNullable<typeof c> => !!c)
                        .map((c) => ({ label: c.label, icon: createElement(c.icon, { size: 15 }), hint: c.hint, checked: !!c.active?.(ctx), disabled: cmdDisabled(c, ctx), onClick: () => c.run(ctx) })),
                    ],
                  });
                  return;
                }
                cmd.run(ctx);
              }}
            />
          );
        })}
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
              { label: "Dostosuj pasek narzędzi", icon: <Settings2 size={15} />, onClick: () => openCustomizeToolbar("top") },
              { label: "Zresetuj pasek narzędzi", icon: <ResetIcon size={15} />, onClick: () => resetBar("top") },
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
