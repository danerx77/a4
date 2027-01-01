import { useEffect, useRef, useState } from "react";
import { Check as CheckIcon, ChevronDown, ChevronUp, Eye, EyeOff, LayoutTemplate } from "lucide-react";
import { PRESET_LABEL, SECTION_TITLE, defaultSections, layoutFromPreset, normalizeSections, type LayoutPreset, type PreviewBg, type PreviewSide, type PrintLayout, type SectionId } from "../lib/printLayout";
import { Check, Seg } from "./printUi";

/** Przycisk „Układ” w nagłówku okna Drukuj: gotowe układy i układ własny (położenie podglądu, szerokość, skala, tło). */
export function PrintLayoutMenu({ layout, onChange }: { layout: PrintLayout; onChange: (l: PrintLayout) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const toggle = () => {
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    setOpen((v) => !v);
  };
  const custom = (patch: Partial<PrintLayout>) => onChange({ ...layout, ...patch, preset: "custom" });
  const presets: Exclude<LayoutPreset, "custom">[] = ["current", "classic", "minimal", "minimalBottom", "compact", "left", "stack"];
  const sec = normalizeSections(layout.sections);
  const setSec = (next: typeof sec) => onChange({ ...layout, sections: next });
  const move = (id: SectionId, dir: -1 | 1) => {
    const order = sec.order.slice();
    const i = order.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setSec({ ...sec, order });
  };
  const toggleHidden = (id: SectionId) => setSec({ ...sec, hidden: sec.hidden.includes(id) ? sec.hidden.filter((k) => k !== id) : [...sec.hidden, id] });
  const toggleCollapsed = (id: SectionId) => setSec({ ...sec, collapsed: sec.collapsed.includes(id) ? sec.collapsed.filter((k) => k !== id) : [...sec.collapsed, id] });
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [open]);
  return (
    <>
      <button ref={btn} onClick={toggle} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-semibold text-[#444] hover:bg-[#eee]" title="Zmień układ okna drukowania">
        <LayoutTemplate size={14} /> Układ
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[300]" onMouseDown={() => setOpen(false)} />
          <div
            className="fixed z-[301] w-[min(760px,calc(100vw-16px))] overflow-y-auto overflow-x-hidden rounded-xl border border-[#d4d4d4] bg-white p-3 text-[#222] shadow-2xl"
            style={{ top: pos.top, right: pos.right, maxHeight: `calc(100vh - ${pos.top + 8}px)` }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
              {/* lewa kolumna: gotowe układy + własny układ */}
              <div className="min-w-0">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Gotowe układy</div>
                <div className="mb-2 flex flex-col">
                  {presets.map((p) => (
                    <button
                      key={p}
                      onClick={() => {
                        onChange(layoutFromPreset(p));
                        setOpen(false);
                      }}
                      className={`flex items-start gap-2 rounded-md px-2 py-1 text-left text-[12.5px] leading-tight hover:bg-[#f0f5fd] ${layout.preset === p ? "bg-[#eaf2fe] font-semibold text-[#1473e6]" : ""}`}
                    >
                      <span className="mt-[1px] w-4 shrink-0">{layout.preset === p && <CheckIcon size={14} />}</span>
                      <span className="min-w-0 flex-1">{PRESET_LABEL[p]}</span>
                    </button>
                  ))}
                  <div className={`flex items-start gap-2 rounded-md px-2 py-1 text-[12.5px] leading-tight ${layout.preset === "custom" ? "bg-[#eaf2fe] font-semibold text-[#1473e6]" : "text-[#555]"}`}>
                    <span className="mt-[1px] w-4 shrink-0">{layout.preset === "custom" && <CheckIcon size={14} />}</span>
                    <span className="min-w-0 flex-1">
                      {PRESET_LABEL.custom} <span className="text-[11.5px] font-normal text-[#888]">– zmień ustawienia obok</span>
                    </span>
                  </div>
                </div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Własny układ</div>
                <div className="mb-0.5 text-[12px] text-[#333]">Kolumny ustawień:</div>
                <div className="mb-1">
                  <Seg<"1" | "2">
                    small
                    value={String(layout.cols) as "1" | "2"}
                    onChange={(v) => custom({ cols: v === "2" ? 2 : 1, flat: v === "2" ? true : layout.flat, dense: v === "2" ? true : layout.dense })}
                    options={[
                      { v: "1", label: "1 kolumna" },
                      { v: "2", label: "2 kolumny" },
                    ]}
                  />
                </div>
                <Check checked={layout.showPreview} onChange={(v) => custom({ showPreview: v })}>
                  Pokaż podgląd wydruku
                </Check>
                <div className="text-[12px] text-[#333]">Położenie podglądu:</div>
                <div className="mb-1 mt-0.5">
                  <Seg<PreviewSide>
                    small
                    value={layout.side}
                    onChange={(v) => custom({ side: v })}
                    options={[
                      { v: "right", label: "Prawo" },
                      { v: "left", label: "Lewo" },
                      { v: "top", label: "Góra" },
                      { v: "bottom", label: "Dół" },
                    ]}
                  />
                </div>
                {layout.side === "left" || layout.side === "right" ? (
                  <>
                    <label className="mb-1 block text-[12px] text-[#333]">
                      Szerokość podglądu: <b>{layout.previewW > 0 ? `${layout.previewW}px` : "automatyczna"}</b>
                      <input type="range" min={220} max={700} step={10} value={layout.previewW > 0 ? layout.previewW : 400} onChange={(e) => custom({ previewW: Number(e.target.value) })} className="block w-full accent-[#1473e6]" />
                      {layout.previewW > 0 && (
                        <button onClick={() => custom({ previewW: 0 })} className="rounded px-1.5 py-0.5 text-left text-[11.5px] leading-tight text-[#1473e6] hover:bg-[#e8f0fb]">
                          Ustawiaj szerokość ustawień zamiast podglądu
                        </button>
                      )}
                    </label>
                    {layout.previewW === 0 && (
                      <label className="mb-1 block text-[12px] text-[#333]">
                        Szerokość ustawień: <b>{layout.panelW}px</b>
                        <input type="range" min={320} max={900} step={10} value={layout.panelW} onChange={(e) => custom({ panelW: Number(e.target.value) })} className="block w-full accent-[#1473e6]" />
                      </label>
                    )}
                  </>
                ) : (
                  <label className="mb-1 block text-[12px] text-[#333]">
                    Wysokość podglądu: <b>{layout.previewH}px</b>
                    <input type="range" min={160} max={700} step={10} value={layout.previewH} onChange={(e) => custom({ previewH: Number(e.target.value) })} className="block w-full accent-[#1473e6]" />
                  </label>
                )}
                <label className="mb-1 block text-[12px] text-[#333]">
                  Rozmiar interfejsu ustawień: <b>{Math.round(layout.zoom * 100)}%</b>
                  <input type="range" min={0.7} max={1.3} step={0.05} value={layout.zoom} onChange={(e) => custom({ zoom: Number(e.target.value) })} className="block w-full accent-[#1473e6]" />
                </label>
                <div className="text-[12px] text-[#333]">Tło podglądu:</div>
                <div className="mt-0.5">
                  <Seg<PreviewBg>
                    small
                    value={layout.previewBg}
                    onChange={(v) => custom({ previewBg: v })}
                    options={[
                      { v: "gray", label: "Szare" },
                      { v: "white", label: "Białe" },
                      { v: "dark", label: "Ciemne" },
                    ]}
                  />
                </div>
              </div>

              {/* prawa kolumna: sekcje okna */}
              <div className="min-w-0">
                <div className="mb-1 flex items-start justify-between gap-2 text-[11px] font-bold uppercase leading-tight tracking-wide text-[#888]">
                  <span className="min-w-0">Sekcje okna (kolejność, ukrywanie, zwijanie)</span>
                  <button onClick={() => setSec(defaultSections())} className="shrink-0 rounded px-1.5 py-0.5 text-[11px] normal-case text-[#1473e6] hover:bg-[#e8f0fb]">
                    Domyślne
                  </button>
                </div>
                <div className="mb-2 flex flex-col rounded-lg border border-[#e3e3e3]">
                  {sec.order.map((id, i) => {
                    const hidden = sec.hidden.includes(id);
                    return (
                      <div key={id} className={`flex items-center gap-1 border-b border-[#f0f0f0] px-1.5 py-0.5 last:border-b-0 ${hidden ? "bg-[#fafafa] text-[#aaa]" : "text-[#222]"}`}>
                        <button onClick={() => toggleHidden(id)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[#eee]" title={hidden ? "Pokaż sekcję" : "Ukryj sekcję"}>
                          {hidden ? <EyeOff size={14} /> : <Eye size={14} className="text-[#1473e6]" />}
                        </button>
                        <button onClick={() => toggleCollapsed(id)} disabled={hidden} className={`min-w-0 flex-1 text-left text-[12px] leading-tight ${hidden ? "line-through" : ""}`} title="Kliknij, aby zwinąć / rozwinąć sekcję">
                          {SECTION_TITLE[id]}
                          {!hidden && sec.collapsed.includes(id) && <span className="ml-1 text-[11px] text-[#1473e6]">(zwinięta)</span>}
                        </button>
                        <button onClick={() => move(id, -1)} disabled={i === 0} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#666] hover:bg-[#eee] disabled:opacity-25" title="Wyżej">
                          <ChevronUp size={14} />
                        </button>
                        <button onClick={() => move(id, 1)} disabled={i === sec.order.length - 1} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#666] hover:bg-[#eee] disabled:opacity-25" title="Niżej">
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="mb-2 flex gap-1.5">
                  <button onClick={() => setSec({ ...sec, collapsed: sec.order.slice() })} className="h-7 flex-1 rounded-md border border-[#c9c9c9] text-[12px] font-semibold hover:bg-[#f3f3f3]">
                    Zwiń wszystkie
                  </button>
                  <button onClick={() => setSec({ ...sec, collapsed: [] })} className="h-7 flex-1 rounded-md border border-[#c9c9c9] text-[12px] font-semibold hover:bg-[#f3f3f3]">
                    Rozwiń wszystkie
                  </button>
                </div>
                <Check checked={layout.dense} onChange={(v) => custom({ dense: v })}>
                  Gęsty (minimalistyczny) wygląd sekcji
                </Check>
                <Check checked={layout.autoFit} onChange={(v) => custom({ autoFit: v })}>
                  Dopasuj skalę do wysokości okna (bez przewijania)
                </Check>
                <div className="mt-1 text-[11.5px] leading-snug text-[#888]">
                  Okno możesz też przesuwać (nagłówek), powiększać (krawędzie i rogi) i maksymalizować (dwuklik nagłówka); granicę między ustawieniami a podglądem przeciągniesz myszą. Układ jest zapamiętywany.
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
