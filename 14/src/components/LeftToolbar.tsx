import { useState } from "react";
import { MoreHorizontal, Settings2, Undo2, EyeOff } from "lucide-react";
import { useStore } from "../store";
import { Menu, type MenuItem } from "./Menu";
import { openCustomizeToolbar, resetBar, toggleBar, useLayout } from "../lib/layout";
import { useViewTool } from "../lib/viewTool";
import { barMenu, cmdDisabled, getCmd, type Cmd, type Ctx } from "../lib/commands";
import { createElement } from "react";

/**
 * Vertical tool bar on the left of the document (Acrobat: "pasek narzędzi"). It is a list of commands (lib/commands.tsx):
 *  - the little triangle in the corner of a button opens the related tools (select ▸ hand, magnifier…; comment ▸ highlight…),
 *  - right-click = "Pokaż narzędzia …" menu (tick list), the blue "…" button = Dostosuj / Zresetuj pasek narzędzi,
 *  - the user can add, remove and re-order commands in "Dostosuj pasek narzędzi".
 */
export function LeftToolbar() {
  const store = useStore();
  const vt = useViewTool();
  const layout = useLayout();
  const ctx: Ctx = { store, vt };
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  const subItems = (cmd: Cmd): MenuItem[] =>
    (cmd.sub ?? [])
      .map((id) => getCmd(id))
      .filter((c): c is Cmd => !!c)
      .map((c) => ({
        label: c.label,
        icon: createElement(c.icon, { size: 15 }),
        hint: c.hint,
        checked: !!c.active?.(ctx),
        disabled: cmdDisabled(c, ctx),
        onClick: () => c.run(ctx),
      }));

  const openSub = (e: React.MouseEvent<HTMLElement>, cmd: Cmd) => {
    const host = (e.currentTarget as HTMLElement).closest("div.relative") ?? e.currentTarget;
    const r = (host as HTMLElement).getBoundingClientRect();
    setMenu({ x: r.right + 6, y: r.top, items: [{ header: true, label: cmd.label }, ...subItems(cmd)] });
  };

  const barContext = (e: React.MouseEvent) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items: barMenu("left", layout) });
  };

  return (
    <div style={{ width: layout.leftSize + 18 }} className="flex shrink-0 flex-col items-center overflow-y-auto border-r border-[#d6d6d6] bg-[#efefef] py-2" aria-label="Lewy pasek narzędzi" role="toolbar" onContextMenu={barContext}>
      <div className="flex flex-col items-center rounded-xl border border-[#d2d2d2] bg-white px-[3px] pb-1.5 pt-1 shadow-[0_2px_8px_rgba(0,0,0,0.14)]">
        <div className="mb-1 h-[3px] w-6 rounded-full bg-[#c3c3c3]" aria-hidden="true" />

        {layout.leftbar.map((id, i) => {
          if (id === "|") return <div key={`sep${i}`} className="my-1 h-px w-6 bg-[#dcdcdc]" />;
          const cmd = getCmd(id);
          if (!cmd) return null;
          const disabled = cmdDisabled(cmd, ctx);
          const active = !!cmd.active?.(ctx);
          const Icon = cmd.icon;
          return (
            <div key={`${id}${i}`} className="relative">
              <button
                title={cmd.tip ?? `${cmd.label}${cmd.hint ? ` (${cmd.hint})` : ""}`}
                aria-label={cmd.label}
                aria-pressed={active}
                disabled={disabled}
                onClick={(e) => (cmd.menuOnClick ? openSub(e, cmd) : cmd.run(ctx))}
                style={{ width: layout.leftSize, height: layout.leftSize }}
                className={`flex items-center justify-center rounded-md transition-colors ${
                  disabled ? "cursor-not-allowed text-[#b9b9b9]" : active ? "bg-[#0b57d0] text-white" : "text-[#2b2b2b] hover:bg-[#e8e8e8]"
                }`}
              >
                <Icon size={Math.round(layout.leftSize * 0.5)} />
              </button>
              {cmd.sub && !disabled && (
                <button
                  tabIndex={-1}
                  aria-label={`${cmd.label} – więcej narzędzi`}
                  title="Więcej narzędzi"
                  onClick={(e) => openSub(e, cmd)}
                  className={`absolute bottom-0 right-0 flex h-[13px] w-[13px] items-end justify-end rounded-br-md pb-[2px] pr-[2px] ${active ? "text-white" : "text-[#444] hover:text-[#0b4fa8]"}`}
                >
                  <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true">
                    <path d="M6 0v6H0z" fill="currentColor" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}

        <button
          title="Więcej – dostosuj pasek narzędzi"
          aria-label="Więcej"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({
              x: r.right + 6,
              y: r.top - 70,
              items: [
                { label: "Dostosuj pasek narzędzi", icon: <Settings2 size={15} />, onClick: () => openCustomizeToolbar("left") },
                { label: "Zresetuj pasek narzędzi", icon: <Undo2 size={15} />, onClick: () => resetBar("left") },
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
