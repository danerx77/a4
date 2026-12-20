import { useRef, useState } from "react";
import { Check as CheckIcon, LayoutTemplate } from "lucide-react";
import { PRESET_LABEL, layoutFromPreset, type LayoutPreset, type PreviewBg, type PreviewSide, type PrintLayout } from "../lib/printLayout";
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
  const presets: Exclude<LayoutPreset, "custom">[] = ["current", "classic", "compact", "left", "stack"];
  return (
    <>
      <button ref={btn} onClick={toggle} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-semibold text-[#444] hover:bg-[#eee]" title="Zmień układ okna drukowania">
        <LayoutTemplate size={14} /> Układ
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[300]" onMouseDown={() => setOpen(false)} />
          <div className="fixed z-[301] max-h-[80vh] w-[320px] overflow-auto rounded-xl border border-[#d4d4d4] bg-white p-3 text-[#222] shadow-2xl" style={{ top: pos.top, right: pos.right }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Gotowe układy</div>
            <div className="mb-3 flex flex-col">
              {presets.map((p) => (
                <button key={p} onClick={() => onChange(layoutFromPreset(p))} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-[#f0f5fd] ${layout.preset === p ? "bg-[#eaf2fe] font-semibold text-[#1473e6]" : ""}`}>
                  <span className="w-4">{layout.preset === p && <CheckIcon size={14} />}</span>
                  {PRESET_LABEL[p]}
                </button>
              ))}
              <div className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] ${layout.preset === "custom" ? "bg-[#eaf2fe] font-semibold text-[#1473e6]" : "text-[#555]"}`}>
                <span className="w-4">{layout.preset === "custom" && <CheckIcon size={14} />}</span>
                {PRESET_LABEL.custom} <span className="text-[11.5px] font-normal text-[#888]">– zmień ustawienia poniżej</span>
              </div>
            </div>

            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Własny układ</div>
            <Check checked={layout.showPreview} onChange={(v) => custom({ showPreview: v })}>
              Pokaż podgląd wydruku
            </Check>
            <div className="mt-1 text-[12.5px] text-[#333]">Położenie podglądu:</div>
            <div className="mb-2 mt-0.5">
              <Seg<PreviewSide>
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
              <label className="mb-2 block text-[12.5px] text-[#333]">
                Szerokość ustawień: <b>{layout.panelW}px</b>
                <input type="range" min={320} max={900} step={10} value={layout.panelW} onChange={(e) => custom({ panelW: Number(e.target.value) })} className="mt-0.5 block w-full accent-[#1473e6]" />
              </label>
            ) : (
              <label className="mb-2 block text-[12.5px] text-[#333]">
                Wysokość podglądu: <b>{layout.previewH}px</b>
                <input type="range" min={160} max={700} step={10} value={layout.previewH} onChange={(e) => custom({ previewH: Number(e.target.value) })} className="mt-0.5 block w-full accent-[#1473e6]" />
              </label>
            )}
            <label className="mb-2 block text-[12.5px] text-[#333]">
              Rozmiar interfejsu ustawień: <b>{Math.round(layout.zoom * 100)}%</b>
              <input type="range" min={0.8} max={1.3} step={0.05} value={layout.zoom} onChange={(e) => custom({ zoom: Number(e.target.value) })} className="mt-0.5 block w-full accent-[#1473e6]" />
            </label>
            <div className="text-[12.5px] text-[#333]">Tło podglądu:</div>
            <div className="mt-0.5">
              <Seg<PreviewBg>
                value={layout.previewBg}
                onChange={(v) => custom({ previewBg: v })}
                options={[
                  { v: "gray", label: "Szare" },
                  { v: "white", label: "Białe" },
                  { v: "dark", label: "Ciemne" },
                ]}
              />
            </div>
            <div className="mt-3 text-[11.5px] leading-snug text-[#888]">
              Okno możesz też przesuwać (nagłówek), powiększać (krawędzie i rogi) i maksymalizować (dwuklik nagłówka); granicę między ustawieniami a podglądem przeciągniesz myszą. Układ jest zapamiętywany.
            </div>
          </div>
        </>
      )}
    </>
  );
}
