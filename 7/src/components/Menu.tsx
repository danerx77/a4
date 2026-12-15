import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  header?: boolean;
  hint?: string;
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
    <div
      ref={ref}
      className="fixed z-[100] min-w-[220px] max-w-[320px] rounded-lg border border-[#d4d4d4] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.18)]"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) => {
        if (it.separator) return <div key={i} className="my-1.5 h-px bg-[#e4e4e4]" />;
        if (it.header)
          return (
            <div key={i} className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">
              {it.label}
            </div>
          );
        return (
          <button
            key={i}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick?.();
            }}
            className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] transition-colors ${
              it.disabled
                ? "cursor-not-allowed text-[#b4b4b4]"
                : it.danger
                  ? "text-[#d7373f] hover:bg-[#fdecec]"
                  : "text-[#2c2c2c] hover:bg-[#eaf2fd]"
            }`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.hint && <span className="text-[11px] text-[#8a8a8a]">{it.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
