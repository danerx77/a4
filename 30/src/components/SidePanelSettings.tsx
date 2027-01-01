import { Settings2 } from "lucide-react";
import { Check } from "./printUi";
import { openPreferences, setPrefs, usePrefs, type Prefs } from "../lib/prefs";

/** Okienko „Ustawienia panelu bocznego” (koło zębate przy pasku bocznym dokumentu). Te same wartości są w Preferencje → Panel boczny. */
export function SidePanelSettings({ onClose }: { onClose: () => void }) {
  const p = usePrefs();
  const size = (v: Prefs["sideThumbSize"], label: string) => (
    <button
      key={v}
      onClick={() => setPrefs({ sideThumbSize: v })}
      className={`h-7 flex-1 text-[12px] ${p.sideThumbSize === v ? "bg-[#1473e6] font-semibold text-white" : "bg-white text-[#333] hover:bg-[#f0f0f0]"}`}
    >
      {label}
    </button>
  );
  return (
    <>
      <div className="fixed inset-0 z-[80]" onMouseDown={onClose} />
      <div className="absolute bottom-0 right-full z-[85] mr-2 w-[270px] rounded-lg border border-[#d4d4d4] bg-white p-3 text-[12.5px] shadow-[0_6px_24px_rgba(0,0,0,0.22)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-2 font-bold text-[#222]">
          <Settings2 size={15} className="text-[#1473e6]" /> Ustawienia panelu bocznego
        </div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Rozmiar miniatur</div>
        <div className="mb-2 flex overflow-hidden rounded-md border border-[#c9c9c9]">
          {size("s", "Małe")}
          {size("m", "Średnie")}
          {size("l", "Duże")}
        </div>
        <div className="space-y-1.5">
          <Check checked={p.sideShowNumbers} onChange={(v) => setPrefs({ sideShowNumbers: v })}>
            Numery stron pod miniaturami
          </Check>
          <Check checked={p.sideOpenAtStart} onChange={(v) => setPrefs({ sideOpenAtStart: v })}>
            Otwieraj panel miniatur z dokumentem
          </Check>
        </div>
        <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Szerokość panelu zakładek: {p.sideBookmarksWidth}px</div>
        <input className="w-full" type="range" min={220} max={520} step={10} value={p.sideBookmarksWidth} onChange={(e) => setPrefs({ sideBookmarksWidth: Number(e.target.value) })} />
        <div className="mb-1 mt-2 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Szerokość panelu komentarzy: {p.sideCommentsWidth}px</div>
        <input className="w-full" type="range" min={260} max={560} step={10} value={p.sideCommentsWidth} onChange={(e) => setPrefs({ sideCommentsWidth: Number(e.target.value) })} />
        <button
          className="mt-3 h-8 w-full rounded-full border border-[#c9c9c9] text-[12.5px] font-semibold hover:bg-[#f3f3f3]"
          onClick={() => {
            onClose();
            openPreferences("side");
          }}
        >
          Więcej opcji – Preferencje…
        </button>
      </div>
    </>
  );
}
