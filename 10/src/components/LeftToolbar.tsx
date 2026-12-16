import { useState, type ReactNode } from "react";
import {
  BadgeCheck,
  Circle,
  FilePen,
  Hand,
  Highlighter,
  MessageSquare,
  Minus,
  MoreHorizontal,
  MousePointer2,
  MoveUpRight,
  PenLine,
  Pencil,
  Printer,
  Save,
  SaveAll,
  Settings2,
  ShieldCheck,
  Square,
  Strikethrough,
  TextCursorInput,
  Underline,
  Undo2,
  ZoomIn,
  EyeOff,
  KeyRound,
  Camera,
  ScanSearch,
} from "lucide-react";
import { useStore } from "../store";
import { Menu, type MenuItem } from "./Menu";
import { openCustomizeToolbar, resetToolbar, toggleBar, useLayout } from "../lib/layout";
import { setViewTool, useViewTool, type ViewTool } from "../lib/viewTool";
import type { AnnotTool } from "../lib/types";
import { openDialog } from "./SignatureBar";

const openAppDialog = (id: string) => window.dispatchEvent(new CustomEvent("pdfcraft:dialog", { detail: id }));

function ToolBtn({
  id,
  icon,
  title,
  active,
  disabled,
  onClick,
  onCaret,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** a small triangle in the corner opens a menu with related tools (like in Acrobat) */
  onCaret?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const { hidden } = useLayout();
  if (hidden.includes(id)) return null;
  return (
    <div className="relative">
      <button
        title={title}
        aria-label={title}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        onContextMenu={(e) => {
          if (!onCaret) return;
          e.preventDefault();
          onCaret(e as unknown as React.MouseEvent<HTMLButtonElement>);
        }}
        className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
          disabled ? "cursor-not-allowed text-[#b9b9b9]" : active ? "bg-[#d6e6fb] text-[#0b4fa8]" : "text-[#2b2b2b] hover:bg-[#e8e8e8]"
        }`}
      >
        {icon}
      </button>
      {onCaret && !disabled && (
        <button
          tabIndex={-1}
          aria-label={`${title} – więcej narzędzi`}
          title="Więcej narzędzi"
          onClick={onCaret}
          className="absolute bottom-0 right-0 flex h-[13px] w-[13px] items-end justify-end rounded-br-md pb-[2px] pr-[2px] text-[#444] hover:text-[#0b4fa8]"
        >
          <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true">
            <path d="M6 0v6H0z" fill="currentColor" />
          </svg>
        </button>
      )}
    </div>
  );
}

const COMMENT_TOOLS: { tool: AnnotTool; label: string; icon: ReactNode }[] = [
  { tool: "note", label: "Dodaj komentarz", icon: <MessageSquare size={15} /> },
  { tool: "highlight", label: "Zakreśl tekst", icon: <Highlighter size={15} /> },
  { tool: "underline", label: "Podkreśl tekst", icon: <Underline size={15} /> },
  { tool: "strike", label: "Przekreśl tekst", icon: <Strikethrough size={15} /> },
  { tool: "rect", label: "Prostokąt", icon: <Square size={15} /> },
  { tool: "ellipse", label: "Elipsa", icon: <Circle size={15} /> },
  { tool: "line", label: "Linia", icon: <Minus size={15} /> },
  { tool: "arrow", label: "Strzałka (rysunek)", icon: <MoveUpRight size={15} /> },
  { tool: "ink", label: "Rysuj odręcznie", icon: <Pencil size={15} /> },
];

/** Vertical tool bar on the left of the document – arrow, hand, magnifier, comments, edit, sign, save. Can be switched off (View menu / F7). */
export function LeftToolbar() {
  const store = useStore();
  const { ui, setUI, target } = store;
  const vt = useViewTool();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const has = !!target;

  const comment = ui.commentTool && !ui.textTool;
  const editing = ui.textTool;
  const navActive = (t: ViewTool) => !comment && !editing && vt === t;

  const nav = (t: ViewTool) => {
    setViewTool(t);
    if (ui.commentTool || ui.textTool) setUI({ commentTool: false, textTool: false, annotTool: "select" });
  };
  const applyAnnot = (tool: AnnotTool) => {
    setViewTool("select");
    setUI({ mode: "view", commentTool: true, textTool: false, annotTool: tool });
  };

  const menuAt = (e: React.MouseEvent<HTMLElement>, items: MenuItem[]) => {
    const host = (e.currentTarget as HTMLElement).closest("div.relative") ?? e.currentTarget;
    const r = (host as HTMLElement).getBoundingClientRect();
    setMenu({ x: r.right + 6, y: r.top, items });
  };

  const commentMenu = (e: React.MouseEvent<HTMLElement>) =>
    menuAt(e, [
      { header: true, label: "Narzędzia komentarzy" },
      ...COMMENT_TOOLS.map((t) => ({ label: t.label, icon: t.icon, onClick: () => applyAnnot(t.tool) })),
    ]);

  const signMenu = (e: React.MouseEvent<HTMLElement>) =>
    menuAt(e, [
      { label: "Podpisz cyfrowo dokument…", icon: <PenLine size={15} />, disabled: !has, onClick: () => openDialog("sign-do") },
      { label: "Sprawdź podpisy w dokumencie…", icon: <BadgeCheck size={15} />, onClick: () => openDialog("sign") },
      { separator: true },
      { label: "Moje certyfikaty…", icon: <KeyRound size={15} />, onClick: () => openDialog("sign-ids") },
      { label: "Zaufane certyfikaty…", icon: <ShieldCheck size={15} />, onClick: () => openDialog("sign-trust") },
    ]);

  const saveMenu = (e: React.MouseEvent<HTMLElement>) =>
    menuAt(e, [
      { label: "Zapisz", icon: <Save size={15} />, hint: "Ctrl+S", disabled: !has, onClick: () => target && void store.save(target.id) },
      { label: "Zapisz jako…", icon: <SaveAll size={15} />, hint: "Ctrl+Shift+S", disabled: !has, onClick: () => openAppDialog("saveas") },
    ]);

  const navMenu = (e: React.MouseEvent<HTMLElement>) =>
    menuAt(e, [
      { header: true, label: "Narzędzia nawigacji" },
      { label: "Strzałka – zaznaczanie", icon: <MousePointer2 size={15} />, onClick: () => nav("select") },
      { label: "Rączka – przesuwanie strony", icon: <Hand size={15} />, onClick: () => nav("hand") },
      { label: "Powiększanie – kliknij, aby przybliżyć", icon: <ZoomIn size={15} />, onClick: () => nav("zoom") },
      { label: "Lupa – okno z powiększeniem (kółko myszy)", icon: <ScanSearch size={15} />, onClick: () => nav("loupe") },
      { label: "Zdjęcie – skopiuj obszar jako obraz", icon: <Camera size={15} />, onClick: () => nav("snapshot") },
    ]);

  return (
    <div className="flex w-[54px] shrink-0 flex-col items-center border-r border-[#d6d6d6] bg-[#efefef] py-2" aria-label="Lewy pasek narzędzi" role="toolbar">
      <div className="flex flex-col items-center rounded-xl border border-[#d2d2d2] bg-white px-[3px] pb-1.5 pt-1 shadow-[0_2px_8px_rgba(0,0,0,0.14)]">
        <div className="mb-1 h-[3px] w-6 rounded-full bg-[#c3c3c3]" aria-hidden="true" />

        <ToolBtn
          id="l-select"
          icon={<MousePointer2 size={18} />}
          title="Strzałka – zaznaczanie tekstu i obiektów"
          active={navActive("select")}
          onClick={() => nav("select")}
          onCaret={navMenu}
        />
        <ToolBtn id="l-hand" icon={<Hand size={18} />} title="Rączka – przeciągnij, aby przesuwać stronę" active={navActive("hand")} disabled={!has} onClick={() => nav("hand")} />
        <ToolBtn id="l-zoom" icon={<ZoomIn size={18} />} title="Powiększanie – kliknij, aby przybliżyć (Shift/Alt + klik – oddal)" active={navActive("zoom")} disabled={!has} onClick={() => nav("zoom")} />
        <ToolBtn id="l-loupe" icon={<ScanSearch size={18} />} title="Lupa – okno z powiększonym fragmentem (kółko myszy nad czerwoną ramką zmienia powiększenie)" active={navActive("loupe")} disabled={!has} onClick={() => nav("loupe")} />
        <ToolBtn id="l-snapshot" icon={<Camera size={18} />} title="Zdjęcie – zaznacz obszar i skopiuj go do schowka jako obraz" active={navActive("snapshot")} disabled={!has} onClick={() => nav("snapshot")} />

        <div className="my-1 h-px w-6 bg-[#dcdcdc]" />

        <ToolBtn
          id="l-comment"
          icon={<MessageSquare size={18} />}
          title="Dodaj komentarz (notatka, zakreślenie, strzałka…)"
          active={comment && ui.annotTool !== "ink"}
          disabled={!has}
          onClick={() => (comment && ui.annotTool !== "ink" ? setUI({ commentTool: false, annotTool: "select" }) : applyAnnot("note"))}
          onCaret={commentMenu}
        />
        <ToolBtn id="l-draw" icon={<Pencil size={18} />} title="Rysuj odręcznie" active={comment && ui.annotTool === "ink"} disabled={!has} onClick={() => applyAnnot("ink")} />
        <ToolBtn
          id="l-edit"
          icon={<TextCursorInput size={18} />}
          title="Edytuj PDF – pole tekstowe, obrazy, łącza"
          active={editing}
          disabled={!has}
          onClick={() => {
            setViewTool("select");
            setUI(editing ? { textTool: false } : { mode: "view", textTool: true, commentTool: false });
          }}
        />
        <ToolBtn id="l-sign" icon={<FilePen size={18} />} title="Podpis cyfrowy" disabled={false} onClick={signMenu} onCaret={signMenu} />

        <div className="my-1 h-px w-6 bg-[#dcdcdc]" />

        <ToolBtn
          id="l-save"
          icon={<Save size={18} />}
          title="Zapisz (Ctrl+S) – strzałka: Zapisz jako…"
          disabled={!has}
          onClick={() => target && void store.save(target.id)}
          onCaret={saveMenu}
        />
        <ToolBtn id="l-print" icon={<Printer size={18} />} title="Drukuj (Ctrl+P)" disabled={!has} onClick={() => openAppDialog("print")} />

        <button
          title="Więcej – dostosuj pasek narzędzi"
          aria-label="Więcej"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({
              x: r.right + 6,
              y: r.top - 70,
              items: [
                { label: "Dostosuj pasek narzędzi", icon: <Settings2 size={15} />, onClick: openCustomizeToolbar },
                { label: "Zresetuj pasek narzędzi", icon: <Undo2 size={15} />, onClick: resetToolbar },
                { separator: true },
                { label: "Ukryj lewy pasek (F7)", icon: <EyeOff size={15} />, onClick: () => toggleBar("lefttool") },
              ],
            });
          }}
          className="mt-1.5 flex h-8 w-8 items-center justify-center rounded-md bg-[#0b57d0] text-white hover:bg-[#0a49ad]"
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
      {menu && <Menu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
