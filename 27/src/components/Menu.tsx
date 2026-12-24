import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { rowPad, useMenuFit } from "../lib/menuFit";

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  header?: boolean;
  hint?: string;
  /** shows a tick in front of the label */
  checked?: boolean;
  /** nested menu – opens on hover */
  sub?: MenuItem[];
  /** keep the menu open after the click (used for check lists) */
  keepOpen?: boolean;
  /** row of icon buttons (right-click menu of the document in other viewers: rotate, print, select, hand, zoom) */
  iconRow?: { icon: ReactNode; title: string; onClick: () => void; disabled?: boolean; active?: boolean }[];
}

function List({ items, onClose, sub }: { items: MenuItem[]; onClose: () => void; sub?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // menu nigdy nie jest wyższe niż okno: zwarte odstępy, a w ostateczności przewijanie; podmenu są „fixed” (nie są ucinane)
  const fit = useMenuFit(ref, sub ? "sub" : "free", items.length);

  return (
    <div
      ref={ref}
      className={`w-max min-w-[220px] max-w-[360px] overflow-y-auto overscroll-contain rounded-lg border border-[#d4d4d4] bg-white shadow-[0_6px_24px_rgba(0,0,0,0.18)] ${fit.dens === 2 ? "py-0.5" : "py-1.5"} ${
        sub ? "fixed z-[101]" : ""
      }`}
      style={{
        maxHeight: fit.maxH,
        ...(sub ? (fit.pos ? { left: fit.pos.left, top: fit.pos.top } : { left: 0, top: 0, visibility: "hidden" as const }) : null),
      }}
      onMouseLeave={() => setOpen(null)}
    >
      {items.map((it, i) => {
        if (it.separator) return <div key={i} className={`h-px bg-[#e4e4e4] ${fit.dens === 0 ? "my-1.5" : "my-0.5"}`} />;
        if (it.header)
          return (
            <div key={i} className={`px-3 pb-1 ${fit.dens === 0 ? "pt-1.5" : "pt-0.5"} text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]`}>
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
              className={`flex w-full items-center gap-2 px-3 text-left transition-colors ${rowPad(fit.dens, "context")} ${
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
    const place = () => {
      const r = el.getBoundingClientRect();
      const nx = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
      const ny = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
      setPos((p) => (Math.abs(p.x - nx) < 0.5 && Math.abs(p.y - ny) < 0.5 ? p : { x: nx, y: ny }));
    };
    place();
    // po zagęszczeniu / przewinięciu menu zmienia wysokość – ustaw je ponownie w oknie
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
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
