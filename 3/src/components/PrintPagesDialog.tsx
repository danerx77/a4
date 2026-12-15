import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Eraser, EyeOff, Layers, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { pageDims } from "../lib/pdf";
import { PageFace } from "./PageFace";
import { Check, Label, ProfileBar, Seg, inputCls, selectCls } from "./printUi";
import {
  COLOR_LABEL,
  PAPERS,
  PAPER_IDS,
  effective,
  pickAutoPaper,
  type ColorMode,
  type FitMode,
  type Orient,
  type PageRule,
  type PaperId,
  type PrintProfile,
  type PrintSettings,
  type Rules,
} from "../lib/printEngine";
import { parseRange } from "../lib/print";

const COLOR_SHORT: Record<ColorMode, string> = { color: "KOLOR", gray: "SZARY", bw: "CZ-B" };
const FIT_LABEL: Record<FitMode, string> = { fit: "Dopasuj", shrink: "Zmniejsz zbyt duże", actual: "Rzeczywisty rozmiar", custom: "Własna skala" };
const ORIENT_LABEL: Record<Orient, string> = { auto: "Automatycznie", portrait: "Pionowo", landscape: "Poziomo" };

type Key = keyof PageRule;

export function PrintPagesDialog({
  doc,
  settings,
  rules,
  onSettings,
  onRules,
  onApplyProfile,
  onClose,
}: {
  doc: DocState;
  settings: PrintSettings;
  rules: Rules;
  onSettings: (s: PrintSettings) => void;
  onRules: (r: Rules) => void;
  onApplyProfile: (p: PrintProfile) => void;
  onClose: () => void;
}) {
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [range, setRange] = useState("");
  const [msg, setMsg] = useState("");
  const last = useRef<number | null>(null);
  const total = doc.pages.length;

  const infos = useMemo(
    () =>
      doc.pages.map((p, i) => {
        const d = pageDims(p);
        return { num: i + 1, w: d.w, h: d.h, page: p, std: pickAutoPaper(d.w, d.h, "A0") };
      }),
    [doc.pages],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !el.closest("input,textarea,select")) {
        e.preventDefault();
        setSel(new Set(infos.map((i) => i.num)));
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [infos, onClose]);

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(""), 3000);
    return () => window.clearTimeout(t);
  }, [msg]);

  const click = (n: number, e: React.MouseEvent) => {
    setSel((cur) => {
      const next = new Set(cur);
      if (e.shiftKey && last.current) {
        const [a, b] = [Math.min(last.current, n), Math.max(last.current, n)];
        for (let i = a; i <= b; i++) next.add(i);
      } else if (e.ctrlKey || e.metaKey) {
        if (next.has(n)) next.delete(n);
        else next.add(n);
      } else {
        next.clear();
        next.add(n);
      }
      return next;
    });
    last.current = n;
  };

  const nums = [...sel].sort((a, b) => a - b);
  const sizes = useMemo(() => {
    const m = new Map<string, number>();
    infos.forEach((i) => m.set(i.std, (m.get(i.std) ?? 0) + 1));
    return [...m.entries()];
  }, [infos]);

  /** value shared by every selected page (undefined = default) or "mixed" */
  const common = <K extends Key>(k: K): { mixed: boolean; value: PageRule[K] | undefined } => {
    if (!nums.length) return { mixed: false, value: undefined };
    const first = rules[nums[0]]?.[k];
    const mixed = nums.some((n) => rules[n]?.[k] !== first);
    return { mixed, value: mixed ? undefined : first };
  };

  const patch = (p: PageRule) => {
    const next: Rules = { ...rules };
    for (const n of nums) {
      const r: PageRule = { ...next[n] };
      for (const [k, v] of Object.entries(p)) {
        if (v === undefined || v === false) delete r[k as Key];
        else (r as Record<string, unknown>)[k] = v;
      }
      if (Object.keys(r).length) next[n] = r;
      else delete next[n];
    }
    onRules(next);
  };

  const reset = () => {
    const next = { ...rules };
    nums.forEach((n) => delete next[n]);
    onRules(next);
  };

  const selectWhere = (f: (i: (typeof infos)[number]) => boolean) => setSel(new Set(infos.filter(f).map((i) => i.num)));

  const color = common("color");
  const paper = common("paper");
  const orient = common("orient");
  const fit = common("fit");
  const sides = common("sides");
  const copies = common("copies");
  const skip = common("skip");
  const customScale = common("customScale");
  const thr = common("threshold");
  const anyBw = nums.some((n) => effective(settings, n, rules[n]).color === "bw");

  const defPaper = settings.autoPaper ? "wg rozmiaru strony" : settings.paper;
  const sidesLabel = settings.sides === "simplex" ? "jednostronnie" : settings.sides === "duplex" ? "dwustronnie" : `dwustronnie od str. ${settings.duplexFrom}`;
  const colorSeg = (v: ColorMode | undefined) => v ?? "default";

  const chip = "rounded px-1 py-[1px] text-[9.5px] font-bold leading-none";

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/45 p-3" onMouseDown={onClose}>
      <div
        className="flex h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-2xl bg-[#ececec] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Wydruk strona po stronie"
      >
        <div className="flex items-center gap-2 border-b border-[#d4d4d4] bg-white px-5 py-3">
          <Layers size={18} className="text-[#1473e6]" />
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-[#222]">Wydruk strona po stronie</h2>
            <div className="text-[11.5px] text-[#777]">
              {doc.name} · zaznacz strony i ustaw dla nich kolor, papier, skalę, druk dwustronny lub liczbę kopii
            </div>
          </div>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        {/* defaults + quick selection */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-[#d4d4d4] bg-[#f6f6f6] px-5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-[#555]">Domyślnie dla całego dokumentu:</span>
            <Seg<ColorMode>
              small
              value={settings.color}
              options={[
                { v: "bw", label: "Czarno-biały" },
                { v: "gray", label: "Szarość" },
                { v: "color", label: "Kolor" },
              ]}
              onChange={(v) => onSettings({ ...settings, color: v })}
            />
            <Seg<"simplex" | "duplex" | "from">
              small
              value={settings.sides}
              options={[
                { v: "simplex", label: "Jednostronnie" },
                { v: "duplex", label: "Dwustronnie" },
                { v: "from", label: "Dwustr. od str." },
              ]}
              onChange={(v) => onSettings({ ...settings, sides: v })}
            />
            {settings.sides === "from" && (
              <input
                type="number"
                min={1}
                max={total}
                value={settings.duplexFrom}
                onChange={(e) => onSettings({ ...settings, duplexFrom: Math.max(1, Math.min(total, Number(e.target.value) || 1)) })}
                className={`${inputCls} !h-6 w-14 text-[12px]`}
              />
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-[#d4d4d4] bg-white px-5 py-2 text-[12px]">
          <span className="font-semibold text-[#555]">Zaznacz:</span>
          {[
            ["Wszystkie", () => setSel(new Set(infos.map((i) => i.num)))],
            ["Nic", () => setSel(new Set())],
            ["Nieparzyste", () => selectWhere((i) => i.num % 2 === 1)],
            ["Parzyste", () => selectWhere((i) => i.num % 2 === 0)],
            ["Pionowe", () => selectWhere((i) => i.h >= i.w)],
            ["Poziome", () => selectWhere((i) => i.w > i.h)],
            ["Z ustawieniami", () => selectWhere((i) => !!rules[i.num])],
          ].map(([l, f]) => (
            <button key={l as string} onClick={f as () => void} className="h-6 rounded-md border border-[#c9c9c9] px-2 font-semibold text-[#333] hover:bg-[#f0f0f0]">
              {l as string}
            </button>
          ))}
          <select
            value=""
            onChange={(e) => e.target.value && selectWhere((i) => i.std === e.target.value)}
            className="h-6 rounded-md border border-[#c9c9c9] bg-white px-1.5 text-[12px] font-semibold text-[#333]"
          >
            <option value="">wg rozmiaru strony…</option>
            {sizes.map(([id, n]) => (
              <option key={id} value={id}>
                Strony {id} ({n})
              </option>
            ))}
          </select>
          <input
            value={range}
            onChange={(e) => setRange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const r = parseRange(range, total);
                if (r) setSel(new Set(r));
              }
            }}
            placeholder="np. 1-3, 7 ⏎"
            className="h-6 w-28 rounded-md border border-[#c9c9c9] px-2 text-[12px] outline-none focus:border-[#1473e6]"
          />
          <span className="ml-auto text-[#777]">
            {nums.length ? <b className="text-[#1473e6]">Zaznaczono {nums.length}</b> : "Kliknij stronę, Ctrl – dodaj, Shift – zakres"}
          </span>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* grid */}
          <div className="min-w-0 flex-1 overflow-auto p-5" onMouseDown={(e) => e.target === e.currentTarget && setSel(new Set())}>
            <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }} onMouseDown={(e) => e.target === e.currentTarget && setSel(new Set())}>
              {infos.map((i) => {
                const r = rules[i.num];
                const e = effective(settings, i.num, r);
                const isSel = sel.has(i.num);
                const box = 138;
                const k = box / Math.max(i.w, i.h);
                const paperLabel = e.paper === "auto" ? pickAutoPaper(i.w, i.h, settings.maxPaper) : e.paper;
                return (
                  <button
                    key={i.page.id}
                    onClick={(ev) => click(i.num, ev)}
                    className={`group relative flex flex-col items-center rounded-xl p-2.5 text-left transition-colors ${
                      isSel ? "bg-[#cfe2fb] ring-2 ring-[#1473e6]" : "hover:bg-white/80"
                    }`}
                  >
                    <div className="flex items-center justify-center" style={{ width: box, height: box }}>
                      <div className={`relative shadow-[0_1px_4px_rgba(0,0,0,0.3)] ${e.skip ? "opacity-35" : ""}`}>
                        <PageFace page={i.page} width={Math.max(20, i.w * k)} />
                        {e.color !== "color" && <div className="pointer-events-none absolute inset-0 bg-white/0" />}
                      </div>
                      {e.skip && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <EyeOff size={30} className="text-[#d7373f]" />
                        </div>
                      )}
                    </div>
                    <div className="mt-1.5 text-[12px] font-semibold text-[#333]">{i.num}</div>
                    <div className="mt-1 flex flex-wrap justify-center gap-1">
                      <span className={`${chip} ${r?.color ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{COLOR_SHORT[e.color]}</span>
                      <span className={`${chip} ${r?.paper ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{paperLabel}</span>
                      <span className={`${chip} ${r?.sides ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{e.duplex ? "2 STR." : "1 STR."}</span>
                      {e.copies > 1 && <span className={`${chip} bg-[#c2185b] text-white`}>×{e.copies}</span>}
                      {r && (r.fit || r.orient) && <span className={`${chip} bg-[#1473e6] text-white`}>SKALA</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* inspector */}
          <aside className="w-[318px] shrink-0 overflow-auto border-l border-[#d4d4d4] bg-white p-4">
            {!nums.length ? (
              <div className="mt-10 text-center text-[13px] leading-relaxed text-[#777]">
                <Copy size={30} strokeWidth={1.3} className="mx-auto mb-3 text-[#aaa]" />
                Zaznacz jedną lub więcej stron po lewej, aby ustawić ich wydruk osobno.
                <div className="mt-3 text-[12px] text-[#999]">
                  Strony bez własnych ustawień drukują się według ustawień ogólnych: {COLOR_LABEL[settings.color].toLowerCase()}, papier{" "}
                  {defPaper}, {sidesLabel}.
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="text-[13px] font-bold text-[#222]">
                  {nums.length === 1 ? `Strona ${nums[0]}` : `${nums.length} zaznaczonych stron`}
                </div>

                <div>
                  <Label>Kolor</Label>
                  <Seg<string>
                    small
                    value={color.mixed ? null : colorSeg(color.value)}
                    options={[
                      { v: "default", label: "Domyślnie", title: `Domyślnie: ${COLOR_LABEL[settings.color]}` },
                      { v: "color", label: "Kolor" },
                      { v: "gray", label: "Szarość" },
                      { v: "bw", label: "Czarno-biały" },
                    ]}
                    onChange={(v) => patch({ color: v === "default" ? undefined : (v as ColorMode) })}
                  />
                  {anyBw && (
                    <div className="mt-2">
                      <div className="mb-0.5 flex justify-between text-[11.5px] text-[#666]">
                        <span>Próg czerni</span>
                        <span>{thr.value ?? settings.threshold}</span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={250}
                        value={thr.value ?? settings.threshold}
                        onChange={(e) => patch({ threshold: Number(e.target.value) })}
                        className="w-full accent-[#1473e6]"
                      />
                      <div className="text-[11px] leading-snug text-[#888]">Wyżej = więcej jasnych linii zamieni się w czarne. Niżej = jasne warstwy znikną.</div>
                    </div>
                  )}
                </div>

                <div>
                  <Label>Papier</Label>
                  <select
                    className={selectCls}
                    value={paper.mixed ? "__mixed" : (paper.value ?? "")}
                    onChange={(e) => patch({ paper: e.target.value ? (e.target.value as PaperId | "auto") : undefined })}
                  >
                    {paper.mixed && <option value="__mixed">— różne —</option>}
                    <option value="">Domyślnie ({defPaper})</option>
                    <option value="auto">Automatycznie wg rozmiaru strony</option>
                    {PAPER_IDS.map((id) => (
                      <option key={id} value={id}>
                        {PAPERS[id].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label>Strony arkusza</Label>
                  <Seg<string>
                    small
                    value={sides.mixed ? null : (sides.value ?? "default")}
                    options={[
                      { v: "default", label: "Domyślnie", title: `Domyślnie: ${sidesLabel}` },
                      { v: "simplex", label: "Jednostronnie" },
                      { v: "duplex", label: "Dwustronnie" },
                    ]}
                    onChange={(v) => patch({ sides: v === "default" ? undefined : (v as "simplex" | "duplex") })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Orientacja</Label>
                    <select
                      className={selectCls}
                      value={orient.mixed ? "__mixed" : (orient.value ?? "")}
                      onChange={(e) => patch({ orient: e.target.value ? (e.target.value as Orient) : undefined })}
                    >
                      {orient.mixed && <option value="__mixed">— różne —</option>}
                      <option value="">Domyślnie</option>
                      {(Object.keys(ORIENT_LABEL) as Orient[]).map((o) => (
                        <option key={o} value={o}>
                          {ORIENT_LABEL[o]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label>Kopie tej strony</Label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={copies.mixed ? "" : (copies.value ?? 1)}
                      placeholder={copies.mixed ? "różne" : ""}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                        patch({ copies: v === 1 ? undefined : v });
                      }}
                      className={`${inputCls} w-full`}
                    />
                  </div>
                </div>

                <div>
                  <Label>Skala</Label>
                  <select
                    className={selectCls}
                    value={fit.mixed ? "__mixed" : (fit.value ?? "")}
                    onChange={(e) => patch({ fit: e.target.value ? (e.target.value as FitMode) : undefined })}
                  >
                    {fit.mixed && <option value="__mixed">— różne —</option>}
                    <option value="">Domyślnie ({FIT_LABEL[settings.fit]})</option>
                    {(Object.keys(FIT_LABEL) as FitMode[]).map((f) => (
                      <option key={f} value={f}>
                        {FIT_LABEL[f]}
                      </option>
                    ))}
                  </select>
                  {fit.value === "custom" && (
                    <div className="mt-2 flex items-center gap-2 text-[12.5px] text-[#555]">
                      <input
                        type="number"
                        min={10}
                        max={400}
                        value={customScale.value ?? 100}
                        onChange={(e) => patch({ customScale: Math.max(10, Math.min(400, Number(e.target.value) || 100)) })}
                        className={`${inputCls} w-20`}
                      />
                      %
                    </div>
                  )}
                </div>

                <Check checked={!skip.mixed && !!skip.value} onChange={(v) => patch({ skip: v ? true : undefined })}>
                  <span className="flex items-center gap-1.5">
                    <EyeOff size={14} className="text-[#d7373f]" /> Nie drukuj tych stron
                  </span>
                </Check>

                <button
                  onClick={reset}
                  className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-[#c9c9c9] text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3]"
                >
                  <Eraser size={14} /> Przywróć domyślne dla zaznaczonych
                </button>
              </div>
            )}
          </aside>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#d4d4d4] bg-white px-5 py-3">
          <ProfileBar settings={settings} rules={rules} onApply={onApplyProfile} onMessage={setMsg} />
          {msg && <span className="text-[12px] font-semibold text-[#2d9d78]">{msg}</span>}
          <button
            onClick={onClose}
            className="ml-auto h-8 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0]"
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  );
}
