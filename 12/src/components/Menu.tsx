import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  header?: boolean;
  hint?: string;
  /** shows a tick in front of the label (like the "Pokaż narzędzia …" menus in Acrobat) */
  checked?: boolean;
  /** nested menu – opens on hover */
  sub?: MenuItem[];
  /** keep the menu open after the click (used for check lists) */
  keepOpen?: boolean;
  /** row of icon buttons (right-click menu of the document in Acrobat: rotate, print, select, hand, zoom) */
  iconRow?: { icon: ReactNode; title: string; onClick: () => void; disabled?: boolean; active?: boolean }[];
}

function List({ items, onClose, sub }: { items: MenuItem[]; onClose: () => void; sub?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState<{ left: boolean; dy: number }>({ left: false, dy: 0 });

  useLayoutEffect(() => {
    if (!sub || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setFlip({ left: r.right > window.innerWidth - 4, dy: Math.min(0, window.innerHeight - 8 - r.bottom) });
  }, [sub]);

  return (
    <div
      ref={ref}
      className={`min-w-[220px] max-w-[360px] rounded-lg border border-[#d4d4d4] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.18)] ${
        sub ? "absolute top-[-7px] z-[101] max-h-[80vh] overflow-y-auto" : ""
      } ${sub ? (flip.left ? "right-full" : "left-full") : ""}`}
      style={sub ? { marginTop: flip.dy } : undefined}
      onMouseLeave={() => setOpen(null)}
    >
      {items.map((it, i) => {
        if (it.separator) return <div key={i} className="my-1.5 h-px bg-[#e4e4e4]" />;
        if (it.header)
          return (
            <div key={i} className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">
              {it.label}
            </div>
          );
        if (it.iconRow)
          return (
            <div key={i} className="mx-2 mb-1 flex items-center justify-between rounded-lg border border-[#c9c9c9] px-1 py-0.5">
              {it.iconRow.map((b, j) => (
                <button
                  key={j}
                  title={b.title}
                  aria-label={b.title}
                  disabled={b.disabled}
                  onClick={() => {
                    onClose();
                    b.onClick();
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-md ${
                    b.disabled ? "text-[#b4b4b4]" : b.active ? "bg-[#3a3a3a] text-white" : "text-[#2c2c2c] hover:bg-[#eaf2fd]"
                  }`}
                >
                  {b.icon}
                </button>
              ))}
            </div>
          );
        const hasSub = !!it.sub && it.sub.length > 0;
        return (
          <div key={i} className="relative" onMouseEnter={() => setOpen(hasSub && !it.disabled ? i : null)}>
            <button
              disabled={it.disabled}
              onClick={() => {
                if (hasSub) {
                  setOpen(i);
                  return;
                }
                if (!it.keepOpen) onClose();
                it.onClick?.();
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] transition-colors ${
                it.disabled ? "cursor-not-allowed text-[#b4b4b4]" : it.danger ? "text-[#d7373f] hover:bg-[#fdecec]" : "text-[#2c2c2c] hover:bg-[#eaf2fd]"
              }`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">{it.checked ? <Check size={14} /> : it.icon}</span>
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.hint && <span className="ml-4 text-[11px] text-[#8a8a8a]">{it.hint}</span>}
              {hasSub && <ChevronRight size={13} className="text-[#777]" />}
            </button>
            {hasSub && open === i && <List items={it.sub!} onClose={onClose} sub />}
          </div>
        );
      })}
    </div>
  );
}

export function Menu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    const ny = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
    setPos({ x: nx, y: ny });
  }, [x, y]);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down, true);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="fixed z-[100]" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      <List items={items} onClose={onClose} />
    </div>
  );
}
