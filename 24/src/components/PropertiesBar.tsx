import { Trash2, X } from "lucide-react";
import { useStore } from "../store";
import { toggleBar } from "../lib/layout";
import { ANNOT_COLORS } from "../lib/annotUtil";
import type { Annot, AnnotKind } from "../lib/types";

const KIND: Record<AnnotKind, string> = {
  note: "Notatka",
  highlight: "Podświetlenie",
  underline: "Podkreślenie",
  strike: "Przekreślenie",
  rect: "Prostokąt",
  ellipse: "Elipsa",
  line: "Linia",
  arrow: "Strzałka",
  ink: "Rysunek odręczny",
};
const HAS_WIDTH: AnnotKind[] = ["rect", "ellipse", "line", "arrow", "ink", "underline", "strike"];
const MM = 25.4 / 72;

/** Pasek właściwości (Ctrl+E): kolor, grubość i krycie zaznaczonego komentarza, kolor nowych komentarzy albo informacje o stronie. */
export function PropertiesBar() {
  const store = useStore();
  const { target, ui, setUI } = store;
  if (!target) return null;
  const pageIdx = Math.min(ui.page, target.pages.length - 1);
  const page = target.pages[pageIdx];
  let owner: { pageId: string; list: Annot[] } | undefined;
  let sel: Annot | undefined;
  if (ui.selAnnot) {
    for (const p of target.pages) {
      const a = p.annots?.find((x) => x.id === ui.selAnnot);
      if (a) {
        sel = a;
        owner = { pageId: p.id, list: p.annots ?? [] };
        break;
      }
    }
  }
  const patch = (changes: Partial<Annot>) => {
    if (!sel || !owner) return;
    store.setPageObjects(target.id, owner.pageId, { annots: owner.list.map((a) => (a.id === sel!.id ? { ...a, ...changes } : a)) }, "Zmień właściwości komentarza");
  };
  const remove = () => {
    if (!sel || !owner) return;
    store.setPageObjects(target.id, owner.pageId, { annots: owner.list.filter((a) => a.id !== sel!.id) }, "Usuń komentarz");
    setUI({ selAnnot: null });
  };

  const swatches = (value: string, onPick: (c: string) => void) => (
    <div className="flex items-center gap-1" role="group" aria-label="Kolor">
      {ANNOT_COLORS.map((c) => (
        <button key={c} onClick={() => onPick(c)} title={c} aria-label={`Kolor ${c}`} style={{ background: c }} className={`h-5 w-5 rounded-full border ${value.toLowerCase() === c ? "ring-2 ring-[#1473e6] ring-offset-1" : "border-black/15"}`} />
      ))}
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#f5c400"} onChange={(e) => onPick(e.target.value)} title="Własny kolor" aria-label="Własny kolor" className="ml-0.5 h-6 w-6 cursor-pointer rounded border border-[#ccc] bg-white p-0" />
    </div>
  );
  const sep = <div className="mx-1 h-5 w-px bg-[#d4d4d4]" />;
  const range = (label: string, min: number, max: number, step: number, value: number, onChange: (n: number) => void, unit: string) => (
    <label className="flex items-center gap-1.5 text-[12px] text-[#444]">
      {label}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-24 accent-[#1473e6]" />
      <b className="w-10 tabular-nums">
        {value}
        {unit}
      </b>
    </label>
  );

  return (
    <div className="flex min-h-[36px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#d4d4d4] bg-[#f7f7f7] px-3 py-1 text-[12.5px]" role="toolbar" aria-label="Pasek właściwości">
      <span className="font-semibold text-[#333]">Właściwości</span>
      {sel ? (
        <>
          <span className="rounded bg-[#e8f0fb] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#1a5fb4]">
            {KIND[sel.kind]} · str. {target.pages.findIndex((p) => p.id === owner?.pageId) + 1}
          </span>
          {sep}
          {swatches(sel.color, (c) => patch({ color: c }))}
          {HAS_WIDTH.includes(sel.kind) && (
            <>
              {sep}
              {range("Grubość", 1, 16, 0.5, sel.width, (n) => patch({ width: n }), " pt")}
            </>
          )}
          {sep}
          {range("Krycie", 10, 100, 5, Math.round(sel.opacity * 100), (n) => patch({ opacity: n / 100 }), "%")}
          {sep}
          <span className="text-[11.5px] text-[#777]">
            {sel.author || "—"} · {new Date(sel.ts).toLocaleDateString("pl-PL")}
          </span>
          <button onClick={remove} className="flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-[#c0392b] hover:bg-[#fde8e6]" title="Usuń zaznaczony komentarz (Delete)">
            <Trash2 size={14} /> Usuń
          </button>
        </>
      ) : ui.commentTool && ui.annotTool !== "select" ? (
        <>
          <span className="rounded bg-[#fdf1d6] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#9a6a00]">Nowy: {KIND[ui.annotTool as AnnotKind]}</span>
          {sep}
          {swatches(ui.annotColor, (c) => setUI({ annotColor: c }))}
        </>
      ) : (
        <span className="flex flex-wrap items-center gap-x-3 text-[12px] text-[#555]">
          <span className="max-w-[240px] truncate" title={target.name}>
            {target.name}
          </span>
          {page && (
            <>
              <span>
                Strona <b>{pageIdx + 1}</b> z <b>{target.pages.length}</b>
              </span>
              <span>
                {(page.w * MM).toFixed(0)} × {(page.h * MM).toFixed(0)} mm
              </span>
              {page.rotation ? <span>Obrót {page.rotation}°</span> : null}
              <span>Komentarze na stronie: <b>{page.annots?.length ?? 0}</b></span>
            </>
          )}
          <span className="text-[#888]">Zaznacz komentarz lub wybierz narzędzie komentarzy, aby zmienić jego kolor, grubość i krycie.</span>
        </span>
      )}
      <button onClick={() => toggleBar("propbar")} className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-[#666] hover:bg-[#e8e8e8]" title="Ukryj pasek właściwości (Ctrl+E)" aria-label="Ukryj pasek właściwości">
        <X size={15} />
      </button>
    </div>
  );
}
