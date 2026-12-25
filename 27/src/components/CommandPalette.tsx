import { actionFor, comboOf } from "../lib/keymap";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useStore } from "../store";
import { useViewTool } from "../lib/viewTool";
import { CATALOG, cmdDisabled, type Cmd, type Ctx } from "../lib/commands";

/** Paleta poleceń (Ctrl+K): szybkie wyszukiwanie dowolnego polecenia z rejestru `COMMANDS` (te same polecenia, co w paskach i menu).
 *  Strzałki ↑ ↓ – wybór, Enter – uruchom, Esc – zamknij. Szukanie ignoruje wielkość liter i polskie znaki diakrytyczne. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

function score(c: Cmd, words: string[]): number {
  const label = fold(c.label);
  const hay = `${label} ${fold(c.cat)} ${fold(c.tip ?? "")}`;
  let sc = 0;
  for (const w of words) {
    if (!hay.includes(w)) return -1;
    sc += label.startsWith(w) ? 3 : label.includes(w) ? 2 : 1;
  }
  return sc;
}

export function CommandPalette() {
  const store = useStore();
  const vt = useViewTool();
  const ctx: Ctx = { store, vt };
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const c = comboOf(e);
      if (c && actionFor(c)?.id === "palette") {
        e.preventDefault();
        setQ("");
        setIdx(0);
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const items = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const all = CATALOG.filter((c) => c.label && c.id);
    if (!words.length) return all.slice(0, 60);
    return all
      .map((c) => ({ c, s: score(c, words) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c)
      .slice(0, 60);
  }, [q]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${idx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [idx]);

  if (!open) return null;
  const run = (c: Cmd) => {
    if (cmdDisabled(c, ctx)) return;
    setOpen(false);
    setTimeout(() => c.run(ctx), 0);
  };
  return (
    <div className="fixed inset-0 z-[400] flex items-start justify-center bg-black/30 pt-[12vh]" onMouseDown={() => setOpen(false)}>
      <div className="w-[min(640px,calc(100vw-24px))] overflow-hidden rounded-xl border border-[#d4d4d4] bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Paleta poleceń">
        <div className="flex items-center gap-2 border-b border-[#e6e6e6] px-3">
          <Search size={16} className="shrink-0 text-[#777]" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (items[idx]) run(items[idx]);
              }
            }}
            placeholder="Wpisz polecenie, np. drukuj, podpis, kompresuj…"
            className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none"
            aria-label="Szukaj polecenia"
          />
          <kbd className="shrink-0 rounded border border-[#ccc] bg-[#f6f6f6] px-1.5 text-[11px] text-[#666]">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1">
          {items.length === 0 && <div className="px-4 py-6 text-center text-[13px] text-[#777]">Brak pasujących poleceń.</div>}
          {items.map((c, i) => {
            const dis = cmdDisabled(c, ctx);
            return (
              <button
                key={c.id}
                data-i={i}
                onMouseMove={() => setIdx(i)}
                onClick={() => run(c)}
                disabled={dis}
                className={`flex w-full items-center gap-3 px-3 py-1.5 text-left text-[13px] ${i === idx ? "bg-[#eaf2fe]" : ""} ${dis ? "text-[#aaa]" : "text-[#222]"}`}
              >
                {createElement(c.icon, { size: 16, className: "shrink-0 text-[#555]" })}
                <span className="min-w-0 flex-1 leading-tight">{c.label}</span>
                <span className="shrink-0 text-[11px] text-[#888]">{c.cat}</span>
                {c.hint && <kbd className="shrink-0 rounded border border-[#ccc] bg-[#f6f6f6] px-1.5 text-[11px] text-[#666]">{c.hint}</kbd>}
              </button>
            );
          })}
        </div>
        <div className="border-t border-[#eee] bg-[#fafafa] px-3 py-1.5 text-[11.5px] text-[#777]">↑ ↓ wybór · Enter uruchom · Ctrl+K zamyka. Polecenia bez otwartego pliku są wyszarzone.</div>
      </div>
    </div>
  );
}
