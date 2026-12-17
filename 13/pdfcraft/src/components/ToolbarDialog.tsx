import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CaseSensitive, GripVertical, ChevronDown, ChevronRight, Minus, PlusCircle, RotateCcw, Trash2, X } from "lucide-react";
import { DEFAULT_LEFTBAR, DEFAULT_TOPBAR, GROUP_LABEL, TOOLBAR_ITEMS, setBar, setLayout, useLayout, type BarId } from "../lib/layout";
import { CATALOG, CATEGORIES, getCmd } from "../lib/commands";

/**
 * "Dostosuj pasek narzędzi" (like Acrobat): on the left the current bar, on the right the catalog of tools grouped by
 * category. Select a tool → "Dodaj" (or double click), "Separator", move up / down, remove. Nothing is applied until "Zapisz".
 */
export function CustomizeToolbarDialog({ which, onClose }: { which: BarId; onClose: () => void }) {
  const layout = useLayout();
  const [list, setList] = useState<string[]>(() => [...(which === "top" ? layout.topbar : layout.leftbar)]);
  const [hidden, setHidden] = useState<string[]>(() => [...layout.hidden]);
  const [nolabel, setNolabel] = useState<string[]>(() => [...layout.nolabel]);
  const [labelMode, setLabelMode] = useState(layout.labelMode);
  const [iconSize, setIconSize] = useState(layout.iconSize);
  const [leftSize, setLeftSize] = useState(layout.leftSize);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set([CATEGORIES[0]]));
  const [q, setQ] = useState("");

  const defaults = which === "top" ? DEFAULT_TOPBAR : DEFAULT_LEFTBAR;
  const changed = JSON.stringify(list) !== JSON.stringify(which === "top" ? layout.topbar : layout.leftbar) || JSON.stringify(hidden) !== JSON.stringify(layout.hidden) || JSON.stringify(nolabel) !== JSON.stringify(layout.nolabel) || labelMode !== layout.labelMode || iconSize !== layout.iconSize || leftSize !== layout.leftSize;

  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    return CATEGORIES.map((cat) => ({ cat, items: CATALOG.filter((c) => c.cat === cat && (!t || c.label.toLowerCase().includes(t))) })).filter((g) => g.items.length);
  }, [q]);

  const add = (id: string) => {
    if (list.includes(id)) return;
    const at = sel === null ? list.length : sel + 1;
    setList((l) => [...l.slice(0, at), id, ...l.slice(at)]);
    setSel(at);
  };
  const move = (d: -1 | 1) => {
    if (sel === null) return;
    const j = sel + d;
    if (j < 0 || j >= list.length) return;
    const n = [...list];
    [n[sel], n[j]] = [n[j], n[sel]];
    setList(n);
    setSel(j);
  };
  const dropOn = (to: number) => {
    if (drag === null || drag === to) return;
    setList((l) => {
      const n = [...l];
      const [m] = n.splice(drag, 1);
      n.splice(to, 0, m);
      return n;
    });
    setSel(to);
  };
  const toggleLabel = (id: string) => setNolabel((n) => (n.includes(id) ? n.filter((x) => x !== id) : [...n, id]));
  const remove = () => {
    if (sel === null) return;
    setList((l) => l.filter((_, i) => i !== sel));
    setSel(null);
  };
  const save = () => {
    setBar(which, list);
    setLayout(which === "top" ? { hidden, nolabel, labelMode, iconSize } : { leftSize });
    onClose();
  };
  const ibtn = "flex h-8 w-8 items-center justify-center rounded-md text-[#444] hover:bg-[#e6e6e6] disabled:cursor-not-allowed disabled:text-[#c0c0c0] disabled:hover:bg-transparent";
  const fixed = TOOLBAR_ITEMS;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-[760px] flex-col overflow-hidden rounded-xl bg-[#f4f4f4] shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Dostosuj pasek narzędzi">
        <div className="flex items-center border-b border-[#e0e0e0] bg-[#f1f4f9] px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-[#222]">Dostosuj pasek narzędzi – {which === "top" ? "Szybkie narzędzia (góra)" : "pasek boczny (lewy)"}</h2>
          <button onClick={onClose} className="ml-auto rounded p-1 text-[#555] hover:bg-[#e2e2e2]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 gap-4 overflow-hidden px-5 py-4">
          <div className="flex w-[250px] shrink-0 flex-col">
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#666]">Pasek narzędziowy</div>
            <div className="min-h-[260px] flex-1 overflow-y-auto rounded border border-[#e0e0e0] bg-white p-1">
              {list.length === 0 && <div className="p-3 text-[12px] text-[#888]">Pasek jest pusty – dodaj narzędzia z listy po prawej.</div>}
              {list.map((id, i) => {
                const c = getCmd(id);
                const Icon = c?.icon;
                return (
                  <div
                    key={`${id}${i}`}
                    draggable
                    onDragStart={() => setDrag(i)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(i);
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                    }}
                    onDrop={() => {
                      dropOn(i);
                      setDrag(null);
                      setOver(null);
                    }}
                    onClick={() => setSel(i)}
                    className={`flex w-full cursor-grab items-center gap-1.5 rounded px-1.5 py-1.5 text-left text-[12.5px] ${sel === i ? "bg-[#dbe9fc] ring-1 ring-[#1473e6]" : "hover:bg-[#f0f0f0]"} ${over === i && drag !== null && drag !== i ? "border-t-2 border-[#1473e6]" : ""}`}
                    title="Przeciągnij, aby zmienić kolejność"
                  >
                    <GripVertical size={13} className="shrink-0 text-[#aaa]" />
                    {id === "|" ? (
                      <>
                        <Minus size={15} className="text-[#888]" /> <span className="flex-1 text-[#777]">── separator ──</span>
                      </>
                    ) : (
                      <>
                        {Icon && <Icon size={15} className="shrink-0 text-[#333]" />}
                        <span className="min-w-0 flex-1 truncate">{c?.label ?? id}</span>
                        {c?.sub && <span className="text-[10px] text-[#888]">▸</span>}
                        {which === "top" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLabel(id);
                            }}
                            title={nolabel.includes(id) ? "Nazwa wyłączona – kliknij, aby pokazać napis obok ikony" : "Nazwa widoczna – kliknij, aby wyłączyć napis (zostanie sama ikona)"}
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded ${nolabel.includes(id) ? "text-[#b0b0b0] line-through hover:bg-[#e8e8e8]" : "bg-[#e3eefc] text-[#1473e6] hover:bg-[#d3e4fa]"}`}
                          >
                            <CaseSensitive size={15} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-1">
              <button className={ibtn} title="Przesuń w górę" disabled={sel === null || sel === 0} onClick={() => move(-1)}>
                <ArrowUp size={16} />
              </button>
              <button className={ibtn} title="Przesuń w dół" disabled={sel === null || sel >= list.length - 1} onClick={() => move(1)}>
                <ArrowDown size={16} />
              </button>
              <button className={ibtn} title="Usuń z paska" disabled={sel === null} onClick={remove}>
                <Trash2 size={16} />
              </button>
              <button
                className="ml-auto h-8 rounded-md px-2 text-[12px] font-semibold text-[#1473e6] hover:bg-[#e6eefb]"
                onClick={() => setList((l) => [...l.slice(0, sel === null ? l.length : sel + 1), "|", ...l.slice(sel === null ? l.length : sel + 1)])}
              >
                + Separator
              </button>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="mb-1.5 flex items-center gap-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#666]">Wybierz narzędzia do dodania</div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj narzędzia…" className="ml-auto h-7 w-40 rounded border border-[#cfcfcf] bg-white px-2 text-[12px] outline-none focus:border-[#1473e6]" />
            </div>
            <div className="min-h-[260px] flex-1 overflow-y-auto rounded border border-[#e0e0e0] bg-white">
              {groups.map(({ cat, items }) => {
                const isOpen = open.has(cat) || q.trim() !== "";
                return (
                  <div key={cat} className="border-b border-[#e6e6e6] last:border-b-0">
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-semibold text-[#333] hover:bg-[#f6f6f6]"
                      onClick={() =>
                        setOpen((o) => {
                          const n = new Set(o);
                          if (n.has(cat)) n.delete(cat);
                          else n.add(cat);
                          return n;
                        })
                      }
                    >
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {cat}
                    </button>
                    {isOpen &&
                      items.map((c) => {
                        const Icon = c.icon;
                        const on = list.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            onClick={() => setPick(c.id)}
                            onDoubleClick={() => add(c.id)}
                            title={c.tip ?? c.label}
                            className={`flex w-full items-center gap-2.5 px-5 py-1.5 text-left text-[12.5px] ${pick === c.id ? "bg-[#dbe9fc] text-[#0b4fa8]" : "text-[#222] hover:bg-[#f3f6fb]"}`}
                          >
                            <Icon size={16} className="shrink-0" />
                            <span className="min-w-0 flex-1 truncate">{c.label}</span>
                            {c.hint && <span className="text-[11px] text-[#999]">{c.hint}</span>}
                            {on && <span className="text-[11px] font-semibold text-[#1473e6]">✓ na pasku</span>}
                          </button>
                        );
                      })}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center">
              <button
                disabled={!pick || list.includes(pick)}
                onClick={() => pick && add(pick)}
                className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-[#1473e6] hover:bg-[#e6eefb] disabled:cursor-not-allowed disabled:text-[#b3b3b3] disabled:hover:bg-transparent"
              >
                <PlusCircle size={15} /> Dodaj do paska
              </button>
              <span className="ml-2 text-[11px] text-[#888]">lub kliknij dwukrotnie narzędzie</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[#e0e0e0] px-5 py-2.5 text-[12.5px] text-[#333]">
          {which === "top" ? (
            <>
              <label className="flex items-center gap-2">
                Napisy przy ikonach
                <select value={labelMode} onChange={(e) => setLabelMode(e.target.value as typeof labelMode)} className="h-7 rounded border border-[#cfcfcf] bg-white px-1.5 text-[12px]">
                  <option value="auto">Automatycznie (zależnie od szerokości okna)</option>
                  <option value="always">Zawsze pokazuj</option>
                  <option value="never">Nigdy (same ikony)</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                Rozmiar ikon {iconSize}px
                <input type="range" min={13} max={24} value={iconSize} onChange={(e) => setIconSize(Number(e.target.value))} className="w-24 accent-[#1473e6]" />
              </label>
              <span className="text-[11px] text-[#888]">Przycisk „Aa” przy narzędziu wyłącza tylko jego napis (np. dla „Dynamiczne powiększanie”). Kolejność zmienisz też przeciągając.</span>
            </>
          ) : (
            <label className="flex items-center gap-2">
              Rozmiar przycisków {leftSize}px
              <input type="range" min={28} max={52} value={leftSize} onChange={(e) => setLeftSize(Number(e.target.value))} className="w-32 accent-[#1473e6]" />
            </label>
          )}
        </div>

        {which === "top" && (
          <details className="border-t border-[#e0e0e0] px-5 py-2 text-[12.5px]">
            <summary className="cursor-pointer select-none font-semibold text-[#444]">Stałe przyciski paska (przełącznik widoku, Otwórz, Cofnij, narzędzia stron…)</summary>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5">
              {fixed.map((it) => (
                <label key={it.id} className="flex cursor-pointer items-center gap-2 py-0.5" title={GROUP_LABEL[it.group]}>
                  <input type="checkbox" className="accent-[#1473e6]" checked={!hidden.includes(it.id)} onChange={() => setHidden((h) => (h.includes(it.id) ? h.filter((x) => x !== it.id) : [...h, it.id]))} />
                  {it.label}
                </label>
              ))}
            </div>
          </details>
        )}

        <div className="flex items-center gap-2 border-t border-[#e0e0e0] px-5 py-3">
          <button
            onClick={() => {
              setList([...defaults]);
              if (which === "top") {
                setHidden([]);
                setNolabel([]);
                setLabelMode("auto");
                setIconSize(16);
              } else setLeftSize(36);
              setSel(null);
            }}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold text-[#444] hover:bg-[#e6e6e6]"
          >
            <RotateCcw size={14} /> Domyślne
          </button>
          <div className="ml-auto flex gap-2">
            <button onClick={save} disabled={!changed} className="h-9 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#d9d9d9] disabled:text-[#888]">
              Zapisz
            </button>
            <button onClick={onClose} className="h-9 rounded-full border-2 border-[#2b2b2b] bg-white px-6 text-[13px] font-semibold text-[#222] hover:bg-[#f0f0f0]">
              Anuluj
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
