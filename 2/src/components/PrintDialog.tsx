import { useEffect, useMemo, useState } from "react";
import { Loader2, Printer, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { buildPdf } from "../lib/export";
import { registerUiFonts } from "../lib/pdfText";
import { renderBytesToImages } from "../lib/pdf";
import { parseRange, printImages } from "../lib/print";

type Scope = "all" | "current" | "selected" | "range";

export function PrintDialog({
  doc,
  selected,
  current,
  onClose,
}: {
  doc: DocState;
  /** 1-based numbers of the selected pages */
  selected: number[];
  /** 1-based number of the page currently visible */
  current: number;
  onClose: () => void;
}) {
  const total = doc.pages.length;
  const [scope, setScope] = useState<Scope>(selected.length ? "selected" : "all");
  const [range, setRange] = useState(`1-${total}`);
  const [dpi, setDpi] = useState(150);
  const [copies, setCopies] = useState(1);
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");

  const pages = useMemo(() => {
    switch (scope) {
      case "all":
        return Array.from({ length: total }, (_, i) => i + 1);
      case "current":
        return [current];
      case "selected":
        return selected;
      default:
        return parseRange(range, total);
    }
  }, [scope, range, total, current, selected]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !state) onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, state]);

  const run = async () => {
    if (!pages?.length) return;
    setError("");
    setState({ done: 0, total: pages.length });
    try {
      await registerUiFonts();
      const bytes = await buildPdf(doc);
      const images = await renderBytesToImages(bytes, dpi, pages, (done, tot) => setState({ done, total: tot }));
      const all = Array.from({ length: Math.max(1, copies) }, () => images).flat();
      await printImages(all, doc.name.replace(/\.pdf$/i, ""));
      onClose();
    } catch (e) {
      setError((e as Error).message || "Nie udało się przygotować wydruku.");
      setState(null);
    }
  };

  const radio = (value: Scope, label: string, disabled = false) => (
    <label className={`flex items-center gap-2 py-1 text-[13px] ${disabled ? "text-[#aaa]" : "cursor-pointer text-[#222]"}`}>
      <input
        type="radio"
        name="scope"
        className="accent-[#1473e6]"
        checked={scope === value}
        disabled={disabled}
        onChange={() => setScope(value)}
      />
      {label}
    </label>
  );

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-4" onMouseDown={() => !state && onClose()}>
      <div
        className="w-full max-w-[420px] rounded-2xl bg-white shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Drukuj"
      >
        <div className="flex items-center gap-2 border-b border-[#e3e3e3] px-5 py-3.5">
          <Printer size={18} className="text-[#1473e6]" />
          <h2 className="text-[15px] font-bold text-[#222]">Drukuj</h2>
          <button onClick={onClose} disabled={!!state} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee] disabled:opacity-40" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-4">
          <div className="mb-3 truncate text-[12.5px] text-[#666]">
            {doc.name} · {total} str.
          </div>

          <div className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-[#888]">Zakres stron</div>
          {radio("all", `Wszystkie strony (${total})`)}
          {radio("current", `Bieżąca strona (${current})`)}
          {radio("selected", `Zaznaczone strony (${selected.length})`, selected.length === 0)}
          {radio("range", "Zakres:")}
          {scope === "range" && (
            <div className="mb-1 ml-6">
              <input
                value={range}
                onChange={(e) => setRange(e.target.value)}
                placeholder="np. 1-3, 5, 8-"
                className={`h-8 w-full rounded-md border px-2 text-[13px] outline-none ${
                  pages ? "border-[#c9c9c9] focus:border-[#1473e6]" : "border-[#d7373f]"
                }`}
              />
              {!pages && <div className="mt-1 text-[11.5px] text-[#d7373f]">Niepoprawny zakres (strony 1–{total}).</div>}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-[#888]">Jakość</span>
              <select
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
                className="h-8 w-full rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]"
              >
                <option value={100}>Szkic (100 dpi)</option>
                <option value={150}>Standardowa (150 dpi)</option>
                <option value={220}>Wysoka (220 dpi)</option>
                <option value={300}>Maksymalna (300 dpi)</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-[#888]">Kopie</span>
              <input
                type="number"
                min={1}
                max={99}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                className="h-8 w-full rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
              />
            </label>
          </div>

          <p className="mt-3 text-[11.5px] leading-relaxed text-[#777]">
            Wydruk zawiera wszystkie Twoje zmiany: kolejność i obrót stron, edytowany tekst, nagłówek, stopkę i numerację. W oknie drukarki
            wybierz drukarkę lub „Zapisz jako PDF”.
          </p>
          {error && <div className="mt-2 rounded-md bg-[#fdecec] px-3 py-2 text-[12.5px] text-[#b3261e]">{error}</div>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#e3e3e3] px-5 py-3">
          <button onClick={onClose} disabled={!!state} className="h-8 rounded-full px-4 text-[13px] font-semibold text-[#444] hover:bg-[#eee] disabled:opacity-40">
            Anuluj
          </button>
          <button
            onClick={run}
            disabled={!pages?.length || !!state}
            className="flex h-8 items-center gap-2 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]"
          >
            {state ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Przygotowanie {state.done}/{state.total}
              </>
            ) : (
              <>
                <Printer size={14} /> Drukuj
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
