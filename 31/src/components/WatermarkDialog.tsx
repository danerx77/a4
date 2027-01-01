import { useState } from "react";
import { Stamp } from "lucide-react";
import type { DocState, Watermark } from "../lib/types";
import { useStore } from "../store";
import { FONTS } from "../lib/headerFooter";
import { uiFontStack } from "../lib/pdfText";
import { pageDims } from "../lib/pdf";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check, Seg, inputCls, selectCls } from "./printUi";

export const defaultWatermark = (): Watermark => ({
  enabled: true,
  text: "POUFNE",
  font: "arial",
  bold: true,
  italic: false,
  size: 72,
  color: "#d32f2f",
  opacity: 0.25,
  angle: 45,
  rangeFrom: 0,
  rangeTo: 0,
});

export function WatermarkDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { setWatermark } = useStore();
  const existing = doc.wm?.enabled ? doc.wm : undefined;
  const [wm, setWm] = useState<Watermark>(() => existing ?? defaultWatermark());
  const set = <K extends keyof Watermark>(k: K, v: Watermark[K]) => setWm((c) => ({ ...c, [k]: v }));

  const first = doc.pages[0];
  const dims = first ? pageDims(first) : { w: 595, h: 842 };
  const PW = 230;
  const k = PW / dims.w;

  const apply = () => {
    if (!wm.text.trim()) return;
    setWatermark(doc.id, { ...wm, enabled: true });
    onClose();
  };

  return (
    <Modal
      title={existing ? "Zaktualizuj znak wodny" : "Dodaj znak wodny"}
      icon={<Stamp size={18} />}
      onClose={onClose}
      width={700}
      footer={
        <>
          {existing && (
            <button
              className="mr-auto h-8 rounded-full px-4 text-[13px] font-semibold text-[#c62828] hover:bg-[#fde8e8]"
              onClick={() => {
                setWatermark(doc.id, undefined);
                onClose();
              }}
            >
              Usuń znak wodny
            </button>
          )}
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} onClick={apply} disabled={!wm.text.trim()}>
            {existing ? "Zaktualizuj" : "Dodaj"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[1fr_250px] gap-6">
        <div className="flex flex-col gap-3.5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Tekst znaku wodnego</span>
            <input autoFocus value={wm.text} onChange={(e) => set("text", e.target.value)} className={`${inputCls} w-full`} />
          </label>
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Czcionka</span>
              <select className={selectCls} value={wm.font} onChange={(e) => set("font", e.target.value as Watermark["font"])}>
                {FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Rozmiar</span>
              <input type="number" min={8} max={300} value={wm.size} onChange={(e) => set("size", Math.max(8, Math.min(300, Number(e.target.value) || 72)))} className={`${inputCls} w-full`} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Check checked={wm.bold} onChange={(v) => set("bold", v)}>
              Pogrubienie
            </Check>
            <Check checked={wm.italic} onChange={(v) => set("italic", v)}>
              Kursywa
            </Check>
            <label className="flex items-center gap-2 text-[13px] text-[#333]">
              Kolor
              <input type="color" value={wm.color} onChange={(e) => set("color", e.target.value)} className="h-8 w-10 cursor-pointer rounded-md border border-[#c9c9c9] bg-white p-0.5" />
            </label>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[11px] font-semibold uppercase tracking-wide text-[#888]">
              <span>Przezroczystość</span>
              <span className="normal-case">{Math.round((1 - wm.opacity) * 100)}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={Math.round(wm.opacity * 100)}
              onChange={(e) => set("opacity", Number(e.target.value) / 100)}
              className="w-full accent-[#1473e6]"
            />
            <div className="text-[11px] text-[#999]">Przesuń w prawo, aby znak był wyraźniejszy.</div>
          </div>
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Kąt obrotu</span>
            <div className="flex items-center gap-3">
              <Seg<string>
                small
                value={String(wm.angle)}
                options={[
                  { v: "0", label: "0°" },
                  { v: "45", label: "45°" },
                  { v: "90", label: "90°" },
                  { v: "-45", label: "−45°" },
                ]}
                onChange={(v) => set("angle", Number(v))}
              />
              <input type="number" min={-180} max={180} value={wm.angle} onChange={(e) => set("angle", Math.max(-180, Math.min(180, Number(e.target.value) || 0)))} className={`${inputCls} !h-7 w-20`} />
            </div>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-[#333]">
            Strony od
            <input type="number" min={0} max={doc.pages.length} value={wm.rangeFrom || ""} placeholder="1" onChange={(e) => set("rangeFrom", Number(e.target.value) || 0)} className={`${inputCls} w-16`} />
            do
            <input type="number" min={0} max={doc.pages.length} value={wm.rangeTo || ""} placeholder={String(doc.pages.length)} onChange={(e) => set("rangeTo", Number(e.target.value) || 0)} className={`${inputCls} w-16`} />
          </div>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Podgląd</div>
          <div className="relative overflow-hidden bg-white shadow-[0_1px_6px_rgba(0,0,0,0.35)]" style={{ width: PW, height: dims.h * k }}>
            <div className="absolute left-3 right-3 top-4 space-y-2">
              {Array.from({ length: 9 }, (_, i) => (
                <div key={i} className="h-1.5 rounded bg-[#e4e4e4]" style={{ width: `${70 + ((i * 37) % 30)}%` }} />
              ))}
            </div>
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: `translate(-50%,-50%) rotate(${-wm.angle}deg)`,
                whiteSpace: "nowrap",
                fontFamily: uiFontStack(wm.font),
                fontWeight: wm.bold ? 700 : 400,
                fontStyle: wm.italic ? "italic" : "normal",
                fontSize: wm.size * k,
                lineHeight: 1,
                color: wm.color,
                opacity: wm.opacity,
              }}
            >
              {wm.text}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
