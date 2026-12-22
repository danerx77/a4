import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, FolderOpen, Info, RefreshCw, Save } from "lucide-react";
import { useStore } from "../store";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check } from "./printUi";
import { setPrefs, usePrefs } from "../lib/prefs";

/* ------------------------------------------------------------------ */
/* Okno z wynikiem zapisu („Zapisano” / „Nie udało się zapisać”)       */
/* ------------------------------------------------------------------ */

const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function SaveResultDialog() {
  const store = useStore();
  const rep = store.saveReport;
  const prefs = usePrefs();
  if (!rep) return null;
  const o = rep.outcome;
  const close = store.dismissSaveReport;
  const bridge = window.pdfforge;

  if (!o.ok) {
    return (
      <div className="fixed inset-0 z-[160]">
        <Modal
          title="Nie udało się zapisać"
          icon={<AlertTriangle size={18} className="text-[#d7373f]" />}
          onClose={close}
          width={540}
          footer={
            <>
              <button className={ghost} onClick={close}>
                Zamknij
              </button>
              <button
                className={ghost}
                onClick={() => {
                  close();
                  void store.save(rep.docId, undefined, undefined, "as");
                }}
              >
                Zapisz jako inny plik…
              </button>
              <button
                className={primary}
                onClick={() => {
                  close();
                  void store.save(rep.docId);
                }}
              >
                <RefreshCw size={14} /> Spróbuj ponownie
              </button>
            </>
          }
        >
          <div className="rounded-lg border border-[#f3c4c4] bg-[#fdf1f1] p-3">
            <div className="text-[14px] font-bold text-[#9b1c1c]">{o.title}</div>
            <div className="mt-1 text-[13px] leading-relaxed text-[#444]">{o.message}</div>
          </div>
          {o.hint && (
            <div className="mt-3 flex gap-2 rounded-lg bg-[#f1f6fd] p-3 text-[12.5px] leading-relaxed text-[#274b7a]">
              <Info size={16} className="mt-0.5 shrink-0" />
              <span>{o.hint}</span>
            </div>
          )}
          <div className="mt-3 text-[11.5px] text-[#888]">Dokument nie został zmieniony na dysku, a Twoje zmiany w programie są nadal dostępne (karta zostaje oznaczona jako niezapisana).</div>
        </Modal>
      </div>
    );
  }

  const where =
    o.how === "download"
      ? "Przeglądarka pobrała plik do domyślnego folderu „Pobrane”. (Chrome i Edge potrafią zapisywać w wybranym folderze i nadpisywać plik – ta przeglądarka nie.)"
      : o.path
        ? o.path
        : `Nadpisano plik „${o.name}” w miejscu, z którego został otwarty.`;
  return (
    <div className="fixed inset-0 z-[160]">
      <Modal
        title="Zapisano"
        icon={<CheckCircle2 size={18} className="text-[#1b8a3a]" />}
        onClose={close}
        width={500}
        footer={
          <>
            {o.path && bridge?.showItem && (
              <button className={`${ghost} mr-auto flex items-center gap-1.5`} onClick={() => void bridge.showItem?.(o.path!)}>
                <FolderOpen size={14} /> Pokaż w folderze
              </button>
            )}
            <button className={ghost} onClick={() => (close(), void store.save(rep.docId, undefined, undefined, "as"))}>
              Zapisz jako…
            </button>
            <button className={primary} onClick={close} autoFocus>
              OK
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <Save size={28} className="mt-0.5 shrink-0 text-[#1473e6]" />
          <div className="min-w-0">
            <div className="truncate text-[14px] font-bold text-[#222]">{o.name}</div>
            <div className="mt-1 break-all text-[12.5px] leading-relaxed text-[#555]">{where}</div>
            <div className="mt-2 text-[12px] text-[#777]">
              Rozmiar: {fmtSize(o.bytes)} · {new Date(o.at).toLocaleTimeString("pl-PL")}
              {rep.encrypted ? " · chroniony hasłem" : ""}
              {o.backup ? " · poprzednia wersja zachowana jako .bak" : ""}
            </div>
          </div>
        </div>
        <div className="mt-4 border-t border-[#eee] pt-3">
          <Check checked={!prefs.showSaveDialog} onChange={(v) => setPrefs({ showSaveDialog: !v })}>
            Nie pokazuj tego okna po zapisaniu (zostanie krótki komunikat; zmienisz to w Preferencje → Zapisywanie)
          </Check>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Utwórz pusty PDF                                                     */
/* ------------------------------------------------------------------ */

const MM = 72 / 25.4;
const SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: "A4", label: "A4 (210 × 297 mm)", w: 210, h: 297 },
  { id: "A3", label: "A3 (297 × 420 mm)", w: 297, h: 420 },
  { id: "A5", label: "A5 (148 × 210 mm)", w: 148, h: 210 },
  { id: "A2", label: "A2 (420 × 594 mm)", w: 420, h: 594 },
  { id: "A1", label: "A1 (594 × 841 mm)", w: 594, h: 841 },
  { id: "A0", label: "A0 (841 × 1189 mm)", w: 841, h: 1189 },
  { id: "B5", label: "B5 (176 × 250 mm)", w: 176, h: 250 },
  { id: "Letter", label: "Letter (216 × 279 mm)", w: 215.9, h: 279.4 },
  { id: "Legal", label: "Legal (216 × 356 mm)", w: 215.9, h: 355.6 },
  { id: "Tabloid", label: "Tabloid (279 × 432 mm)", w: 279.4, h: 431.8 },
  { id: "custom", label: "Własny rozmiar…", w: 210, h: 297 },
];

const LAST = "pdfforge.newpdf";

export function NewPdfDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const init = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(LAST) ?? "{}") as { size?: string; land?: boolean; pages?: number; cw?: number; ch?: number };
    } catch {
      return {};
    }
  }, []);
  const [size, setSize] = useState(init.size ?? "A4");
  const [land, setLand] = useState(!!init.land);
  const [pages, setPages] = useState(init.pages ?? 1);
  const [cw, setCw] = useState(init.cw ?? 210);
  const [ch, setCh] = useState(init.ch ?? 297);
  const [name, setName] = useState("");

  const base = SIZES.find((s) => s.id === size) ?? SIZES[0];
  const wMm = size === "custom" ? cw : base.w;
  const hMm = size === "custom" ? ch : base.h;
  const [fw, fh] = land ? [Math.max(wMm, hMm), Math.min(wMm, hMm)] : [Math.min(wMm, hMm), Math.max(wMm, hMm)];
  const valid = fw >= 20 && fh >= 20 && fw <= 5000 && fh <= 5000 && pages >= 1 && pages <= 500;

  const go = () => {
    if (!valid) return;
    try {
      localStorage.setItem(LAST, JSON.stringify({ size, land, pages, cw, ch }));
    } catch {
      /* ignore */
    }
    store.newBlank({ w: fw * MM, h: fh * MM, pages, name });
    onClose();
  };

  const input = "h-8 rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]";
  const prevW = 90;
  const k = Math.min(prevW / fw, 120 / fh);
  return (
    <Modal
      title="Utwórz pusty plik PDF"
      icon={<FilePlus2 size={18} />}
      onClose={onClose}
      width={520}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} onClick={go} disabled={!valid}>
            <FilePlus2 size={14} /> Utwórz
          </button>
        </>
      }
    >
      <div className="flex gap-5">
        <div className="min-w-0 flex-1 space-y-3 text-[13px]">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Nazwa pliku (opcjonalnie)</span>
            <input className={`${input} w-full`} value={name} placeholder="Nowy dokument" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Rozmiar strony</span>
            <select className={`${input} w-full`} value={size} onChange={(e) => setSize(e.target.value)}>
              {SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {size === "custom" && (
            <div className="flex items-center gap-2">
              <input type="number" min={20} max={5000} className={`${input} w-24`} value={cw} onChange={(e) => setCw(Number(e.target.value))} />
              <span>×</span>
              <input type="number" min={20} max={5000} className={`${input} w-24`} value={ch} onChange={(e) => setCh(Number(e.target.value))} />
              <span className="text-[#777]">mm (szer. × wys.)</span>
            </div>
          )}
          <div className="flex items-center gap-4">
            <div className="flex overflow-hidden rounded-md border border-[#c9c9c9]">
              {[
                [false, "Pionowo"],
                [true, "Poziomo"],
              ].map(([v, l]) => (
                <button key={String(l)} onClick={() => setLand(v as boolean)} className={`h-8 px-3 text-[12.5px] ${land === v ? "bg-[#1473e6] font-semibold text-white" : "bg-white text-[#333] hover:bg-[#f0f0f0]"}`}>
                  {l as string}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              Liczba stron:
              <input type="number" min={1} max={500} className={`${input} w-20`} value={pages} onChange={(e) => setPages(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} />
            </label>
          </div>
          <div className="text-[11.5px] leading-relaxed text-[#777]">Pusty dokument otworzy się w nowej karcie. Dodasz na nim tekst, obrazy, komentarze i podpis, a stronami zarządzisz w „Organizuj strony”.</div>
        </div>
        <div className="flex w-[120px] shrink-0 flex-col items-center justify-center">
          <div className="border border-[#bbb] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.2)]" style={{ width: fw * k, height: fh * k }} />
          <div className="mt-2 text-center text-[11.5px] text-[#666]">
            {Math.round(fw)} × {Math.round(fh)} mm
            <br />
            {pages} str.
          </div>
        </div>
      </div>
    </Modal>
  );
}
