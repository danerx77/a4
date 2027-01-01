import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EyeOff, Eraser, Hash, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import type { DocState, HFPageRule, HFSettings } from "../lib/types";
import { FONTS, FONT_SIZES, NUMBER_FORMATS, NUM_STYLES, ruleBadges, ruleCount, stampsFor } from "../lib/headerFooter";
import { pageDims } from "../lib/pdf";
import { parseRange } from "../lib/print";
import { PageFace } from "./PageFace";
import { Check, Seg, inputCls, selectCls } from "./printUi";

type Rules = Record<number, HFPageRule>;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#888]">{label}</span>
        {hint && <span className="truncate text-[10.5px] text-[#999]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * "Numeracja strona po stronie" – like the page by page print dialog, but for header / footer numbering:
 * every page can get its own number, numbering style, format, position, size and colour, or no number at all.
 */
export function HFPagesDialog({ doc, draft, onChange, onClose }: { doc: DocState; draft: HFSettings; onChange: (rules: Rules) => void; onClose: () => void }) {
  const rules: Rules = draft.pageRules ?? {};
  const total = doc.pages.length;
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [range, setRange] = useState("");
  const [zoom, setZoom] = useState(() => {
    const v = Number(localStorage.getItem("pdfforge.hfp.zoom"));
    return v >= 30 && v <= 320 ? v : 100;
  });
  const last = useRef<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const box = Math.round((138 * zoom) / 100);
  const hfOn: HFSettings = useMemo(() => ({ ...draft, enabled: true }), [draft]);

  useEffect(() => {
    try {
      localStorage.setItem("pdfforge.hfp.zoom", String(zoom));
    } catch {
      /* ignore */
    }
  }, [zoom]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => Math.max(30, Math.min(320, Math.round(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const infos = useMemo(() => doc.pages.map((p, i) => ({ num: i + 1, page: p, ...pageDims(p) })), [doc.pages]);
  const nums = useMemo(() => [...sel].sort((a, b) => a - b), [sel]);

  const click = (n: number, e: React.MouseEvent) => {
    if (suppressClick.current) return;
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
  /* zaznaczanie ramką – przeciągnij ramkę po miniaturach (jak w „Organizuj strony” i „Wydruk strona po stronie”); Ctrl / Shift dodaje do zaznaczenia */
  const [mq, setMq] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const suppressClick = useRef(false);
  const startMarquee = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const root = wrap.current;
    if (!root) return;
    const rb = root.getBoundingClientRect();
    if (e.clientX > rb.left + root.clientWidth || e.clientY > rb.top + root.clientHeight) return; // paski przewijania zostają sprawne
    const sx = e.clientX;
    const sy = e.clientY;
    const onCard = !!(e.target as HTMLElement).closest("[data-pg]");
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const base = additive ? new Set(sel) : new Set<number>();
    let moved = false;
    let px = sx;
    let py = sy;
    const apply = () => {
      const l = Math.min(sx, px);
      const r = Math.max(sx, px);
      const t = Math.min(sy, py);
      const b = Math.max(sy, py);
      setMq({ x1: sx, y1: sy, x2: px, y2: py });
      const hit = new Set(base);
      root.querySelectorAll<HTMLElement>("[data-pg]").forEach((c) => {
        const rc = c.getBoundingClientRect();
        if (rc.right >= l && rc.left <= r && rc.bottom >= t && rc.top <= b) hit.add(Number(c.dataset.pg));
      });
      setSel(hit);
    };
    const move = (ev: MouseEvent) => {
      px = ev.clientX;
      py = ev.clientY;
      if (!moved && Math.hypot(px - sx, py - sy) < 5) return;
      moved = true;
      apply();
    };
    // automatyczne przewijanie, gdy kursor jest przy górnej / dolnej krawędzi
    const timer = window.setInterval(() => {
      if (!moved) return;
      const rr = root.getBoundingClientRect();
      if (py < rr.top + 30) root.scrollTop -= 18;
      else if (py > rr.bottom - 30) root.scrollTop += 18;
      else return;
      apply();
    }, 40);
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.clearInterval(timer);
      setMq(null);
      if (moved) {
        suppressClick.current = true;
        window.setTimeout(() => (suppressClick.current = false), 0);
      } else if (!onCard && !additive) setSel(new Set());
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const selectWhere = (f: (n: number) => boolean) => setSel(new Set(infos.filter((i) => f(i.num)).map((i) => i.num)));

  /** writes a patch into the rules of every selected page (undefined value removes the key) */
  const patch = (p: Partial<HFPageRule>, perPage?: (n: number, idx: number) => Partial<HFPageRule>) => {
    const next: Rules = { ...rules };
    nums.forEach((n, idx) => {
      const r: Record<string, unknown> = { ...next[n] };
      for (const [k, v] of Object.entries({ ...p, ...(perPage ? perPage(n, idx) : {}) })) {
        if (v === undefined || v === "") delete r[k];
        else r[k] = v;
      }
      if (Object.keys(r).length) next[n] = r as HFPageRule;
      else delete next[n];
    });
    onChange(next);
  };
  const reset = () => {
    const next = { ...rules };
    nums.forEach((n) => delete next[n]);
    onChange(next);
  };

  const common = <K extends keyof HFPageRule>(k: K): { mixed: boolean; value: HFPageRule[K] | undefined } => {
    if (!nums.length) return { mixed: false, value: undefined };
    const first = rules[nums[0]]?.[k];
    const mixed = nums.some((n) => rules[n]?.[k] !== first);
    return { mixed, value: mixed ? undefined : first };
  };
  const hide = common("hide");
  const show = common("show");
  const visMode = hide.mixed || show.mixed ? null : hide.value ? "hide" : show.value ? "show" : "default";
  const number = common("number");
  const numStyle = common("numStyle");
  const fmt = common("fmt");
  const zone = common("zone");
  const align = common("align");
  const size = common("size");
  const color = common("color");
  const marginV = common("marginV");
  const marginH = common("marginH");
  const fontR = common("font");
  const bold = common("bold");
  const underline = common("underline");
  const opacity = common("opacity");
  // the zone decides which main margin is the default shown in the placeholder
  const zoneNow = zone.value ?? "footer";
  const defV = zoneNow === "header" ? draft.marginTop : draft.marginBottom;
  const fmtPreset = NUMBER_FORMATS.find((f) => f.tpl === fmt.value)?.id ?? (fmt.value ? "custom" : "");
  const customNumbers = nums.length > 0 && nums.every((n) => rules[n]?.number !== undefined);

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/45 p-3" onMouseDown={onClose}>
      <div className="flex h-[92vh] w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl bg-[#ececec] shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Numeracja strona po stronie">
        <div className="flex items-center gap-2 border-b border-[#d4d4d4] bg-white px-5 py-3">
          <Hash size={18} className="text-[#1473e6]" />
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-[#222]">Numeracja strona po stronie</h2>
            <div className="text-[11.5px] text-[#777]">
              {doc.name} · zaznacz strony i ustaw dla nich własny numer, styl, format, położenie, marginesy, czcionkę, rozmiar i kolor numeru – albo ukryj numer
            </div>
          </div>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#d4d4d4] bg-white px-5 py-2 text-[12px]">
          <span className="font-semibold text-[#555]">Zaznacz:</span>
          {(
            [
              ["Wszystkie", () => setSel(new Set(infos.map((i) => i.num)))],
              ["Nic", () => setSel(new Set())],
              ["Nieparzyste", () => selectWhere((n) => n % 2 === 1)],
              ["Parzyste", () => selectWhere((n) => n % 2 === 0)],
              ["Z ustawieniami", () => selectWhere((n) => !!rules[n])],
              ["Bez numeru", () => selectWhere((n) => !!rules[n]?.hide)],
            ] as [string, () => void][]
          ).map(([l, f]) => (
            <button key={l} onClick={f} className="h-6 rounded-md border border-[#c9c9c9] px-2 font-semibold text-[#333] hover:bg-[#f0f0f0]">
              {l}
            </button>
          ))}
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
            {nums.length ? <b className="text-[#1473e6]">Zaznaczono {nums.length}</b> : "Kliknij stronę lub przeciągnij ramkę, Ctrl – dodaj, Shift – zakres"}
            {ruleCount(draft) > 0 && <span className="ml-3">stron z własnymi ustawieniami: {ruleCount(draft)}</span>}
          </span>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[#dcdcdc] bg-[#f3f3f3] px-5 py-1.5 text-[12px] text-[#555]">
              <span className="font-semibold">Skala podglądu:</span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setZoom((z) => Math.max(30, z - 15))} className="flex h-6 w-6 items-center justify-center rounded-md border border-[#c9c9c9] bg-white hover:bg-[#eee]" aria-label="Oddal">
                  <ZoomOut size={14} />
                </button>
                <input type="range" min={30} max={320} step={5} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-36 accent-[#1473e6]" aria-label="Skala podglądu" />
                <button onClick={() => setZoom((z) => Math.min(320, z + 15))} className="flex h-6 w-6 items-center justify-center rounded-md border border-[#c9c9c9] bg-white hover:bg-[#eee]" aria-label="Przybliż">
                  <ZoomIn size={14} />
                </button>
                <b className="w-10 text-right tabular-nums text-[#222]">{zoom}%</b>
              </div>
              {(
                [
                  ["Przegląd", 45],
                  ["Normalnie", 100],
                  ["Szczegóły", 190],
                ] as [string, number][]
              ).map(([l, z]) => (
                <button key={l} onClick={() => setZoom(z)} className={`h-6 rounded-md border px-2 font-semibold ${zoom === z ? "border-[#1473e6] bg-[#e7f0fd] text-[#1473e6]" : "border-[#c9c9c9] bg-white text-[#333] hover:bg-[#eee]"}`}>
                  {l}
                </button>
              ))}
              <Maximize2 size={13} />
              <span className="ml-auto text-[11px] text-[#888]">Ctrl + kółko myszy = przybliżanie</span>
            </div>
            <div ref={wrap} className="min-h-0 flex-1 select-none overflow-auto p-5" onMouseDown={startMarquee}>
              {mq && <div className="pointer-events-none fixed z-[200] border border-[#1473e6] bg-[#1473e6]/15" style={{ left: Math.min(mq.x1, mq.x2), top: Math.min(mq.y1, mq.y2), width: Math.abs(mq.x2 - mq.x1), height: Math.abs(mq.y2 - mq.y1) }} />}
              <div className="grid items-start gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${box + 30}px, 1fr))` }}>
                {infos.map((i) => {
                  const r = rules[i.num];
                  const badges = ruleBadges(r);
                  const k = box / Math.max(i.w, i.h);
                  const isSel = sel.has(i.num);
                  const items = stampsFor(hfOn, doc, i.num - 1);
                  return (
                    <button key={i.page.id} data-pg={i.num} onClick={(ev) => click(i.num, ev)} className={`flex flex-col items-center rounded-xl p-2.5 text-left transition-colors ${isSel ? "bg-[#cfe2fb] ring-2 ring-[#1473e6]" : "hover:bg-white/80"}`}>
                      <div className="flex items-center justify-center" style={{ width: box, height: box }}>
                        <div className="relative shadow-[0_1px_4px_rgba(0,0,0,0.3)]">
                          <PageFace page={i.page} width={Math.max(20, i.w * k)} hf={hfOn} stamps={items} />
                          {r?.hide && (
                            <div className="absolute inset-0 flex items-center justify-center bg-white/40">
                              <EyeOff size={26} className="text-[#d7373f]" />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="mt-1.5 text-[12px] font-semibold text-[#333]">{i.num}</div>
                      {box >= 92 && badges.length > 0 && (
                        <div className="mt-1 flex flex-wrap justify-center gap-1">
                          {badges.slice(0, 3).map((b) => (
                            <span key={b} className="rounded bg-[#1473e6] px-1 py-[1px] text-[9.5px] font-bold leading-none text-white">
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="w-[370px] shrink-0 overflow-auto border-l border-[#d4d4d4] bg-white">
            {!nums.length ? (
              <div className="p-5 text-center text-[13px] leading-relaxed text-[#777]">
                <Hash size={30} strokeWidth={1.3} className="mx-auto mb-3 mt-8 text-[#aaa]" />
                Zaznacz jedną lub więcej stron po lewej, aby ustawić ich numerację osobno.
                <div className="mt-3 text-[12px] text-[#999]">Strony bez własnych ustawień dostają nagłówek i stopkę z głównego okna (zakres, format, styl, rozmiar).</div>
                <div className="mt-4 rounded-lg bg-[#f4f6fa] p-3 text-left text-[12px] leading-snug text-[#5a6b85]">
                  <b className="text-[#27508a]">Wskazówka:</b> zaznacz np. strony 1–2 i wybierz „Bez numeru”, a od strony 3 ustaw „Własny numer” 1 – numeracja zacznie się od trzeciej strony. Strony ze wstępem możesz
                  oznaczyć numerami rzymskimi.
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 p-4">
                <div>
                  <div className="text-[14px] font-bold text-[#222]">{nums.length === 1 ? `Strona ${nums[0]}` : `${nums.length} zaznaczonych stron`}</div>
                  <div className="text-[11.5px] text-[#888]">{nums.length <= 8 ? `str. ${nums.join(", ")}` : `str. ${nums.slice(0, 8).join(", ")}…`}</div>
                </div>

                <Field label="Nagłówek / stopka na tej stronie">
                  <Seg<string>
                    small
                    value={visMode}
                    options={[
                      { v: "default", label: "Domyślnie", title: "Według zakresu z głównego okna" },
                      { v: "hide", label: "Ukryj" },
                      { v: "show", label: "Pokaż zawsze", title: "Także poza wybranym zakresem stron" },
                    ]}
                    onChange={(v) => patch({ hide: v === "hide" ? true : undefined, show: v === "show" ? true : undefined })}
                  />
                </Field>

                <fieldset disabled={visMode === "hide"} className={`m-0 flex min-w-0 flex-col gap-4 border-0 p-0 ${visMode === "hide" ? "opacity-40" : ""}`}>
                  <Field label="Numer strony" hint={`domyślnie: od ${draft.start}`}>
                    <Check checked={customNumbers} onChange={(v) => patch({}, (_n, idx) => ({ number: v ? (number.value ?? draft.start + nums[0] - 1) + idx : undefined }))}>
                      Własny numer{nums.length > 1 ? " (pierwsza strona, kolejne +1)" : ""}
                    </Check>
                    {customNumbers && (
                      <div className="mt-1 flex items-center gap-2 text-[12.5px] text-[#555]">
                        Numer:
                        <input
                          type="number"
                          min={0}
                          max={99999}
                          value={rules[nums[0]]?.number ?? 1}
                          onChange={(e) => {
                            const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                            patch({}, (_n, idx) => ({ number: v + idx }));
                          }}
                          className={`${inputCls} w-24`}
                        />
                      </div>
                    )}
                  </Field>

                  <Field label="Styl numeru">
                    <select className={selectCls} value={numStyle.mixed ? "__mixed" : (numStyle.value ?? "")} onChange={(e) => patch({ numStyle: (e.target.value || undefined) as HFPageRule["numStyle"] })}>
                      {numStyle.mixed && <option value="__mixed">— różne —</option>}
                      <option value="">Domyślnie</option>
                      {NUM_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Format numeru" hint="<<1>> = numer, <<N>> = ostatni">
                    <select
                      className={selectCls}
                      value={fmt.mixed ? "__mixed" : fmtPreset}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "custom") patch({ fmt: fmt.value || "Str. <<1>>" });
                        else patch({ fmt: NUMBER_FORMATS.find((f) => f.id === v)?.tpl });
                      }}
                    >
                      {fmt.mixed && <option value="__mixed">— różne —</option>}
                      <option value="">Domyślnie (z głównego okna)</option>
                      {NUMBER_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                      <option value="custom">Własny tekst…</option>
                    </select>
                    {fmtPreset === "custom" && <input value={fmt.value ?? ""} onChange={(e) => patch({ fmt: e.target.value || undefined })} className={`${inputCls} mt-2 w-full`} placeholder="np. Załącznik A – str. <<1>>" />}
                  </Field>

                  <Field label="Położenie numeru">
                    <div className="flex flex-col gap-2">
                      <Seg<string>
                        small
                        value={zone.mixed ? null : (zone.value ?? "default")}
                        options={[
                          { v: "default", label: "Domyślnie" },
                          { v: "header", label: "Nagłówek" },
                          { v: "footer", label: "Stopka" },
                        ]}
                        onChange={(v) => patch({ zone: v === "default" ? undefined : (v as "header" | "footer") })}
                      />
                      <Seg<string>
                        small
                        value={align.mixed ? null : (align.value ?? "default")}
                        options={[
                          { v: "default", label: "Domyślnie" },
                          { v: "l", label: "Lewo" },
                          { v: "c", label: "Środek" },
                          { v: "r", label: "Prawo" },
                        ]}
                        onChange={(v) => patch({ align: v === "default" ? undefined : (v as "l" | "c" | "r") })}
                      />
                    </div>
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Rozmiar (pt)">
                      <select className={selectCls} value={size.mixed ? "__mixed" : (size.value ?? "")} onChange={(e) => patch({ size: e.target.value ? Number(e.target.value) : undefined })}>
                        {size.mixed && <option value="__mixed">— różne —</option>}
                        <option value="">Domyślnie ({draft.size})</option>
                        {FONT_SIZES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Kolor">
                      <div className="flex items-center gap-2">
                        <input type="color" value={color.value ?? draft.color} onChange={(e) => patch({ color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-[#c9c9c9] bg-white p-0.5" />
                        <button onClick={() => patch({ color: undefined })} disabled={!color.value && !color.mixed} className="text-[12px] text-[#0000ee] underline disabled:text-[#aaa] disabled:no-underline">
                          domyślny
                        </button>
                      </div>
                    </Field>
                  </div>
                  <Field label="Marginesy numeru (cale)" hint="od krawędzi strony">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-[11.5px] text-[#666]">
                        {zoneNow === "header" ? "Od góry" : "Od dołu"}
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.05}
                          value={marginV.mixed ? "" : (marginV.value ?? "")}
                          placeholder={marginV.mixed ? "różne" : `domyślnie ${defV}`}
                          onChange={(e) => patch({ marginV: e.target.value === "" ? undefined : Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                          className={`${inputCls} w-full`}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11.5px] text-[#666]">
                        {align.value === "l" ? "Od lewej" : align.value === "r" ? "Od prawej" : "Od boków"}
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.05}
                          value={marginH.mixed ? "" : (marginH.value ?? "")}
                          placeholder={marginH.mixed ? "różne" : `domyślnie ${draft.marginLeft}`}
                          onChange={(e) => patch({ marginH: e.target.value === "" ? undefined : Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                          className={`${inputCls} w-full`}
                        />
                      </label>
                    </div>
                    <div className="mt-1.5 flex gap-1.5 text-[11.5px]">
                      {[0.25, 0.5, 0.75, 1].map((v) => (
                        <button key={v} onClick={() => patch({ marginV: v })} className="h-6 rounded-md border border-[#c9c9c9] px-2 font-semibold text-[#333] hover:bg-[#f0f0f0]">
                          {v}"
                        </button>
                      ))}
                      <button onClick={() => patch({ marginV: undefined, marginH: undefined })} className="ml-auto text-[#0000ee] underline">
                        domyślne
                      </button>
                    </div>
                  </Field>

                  <Field label="Czcionka numeru">
                    <select className={selectCls} value={fontR.mixed ? "__mixed" : (fontR.value ?? "")} onChange={(e) => patch({ font: (e.target.value || undefined) as HFPageRule["font"] })}>
                      {fontR.mixed && <option value="__mixed">— różne —</option>}
                      <option value="">Domyślnie ({FONTS.find((f) => f.id === draft.font)?.label})</option>
                      {FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                      <Check checked={bold.mixed ? false : (bold.value ?? draft.bold)} onChange={(v) => patch({ bold: v === draft.bold ? undefined : v })}>
                        Pogrubienie
                      </Check>
                      <Check checked={underline.mixed ? false : (underline.value ?? draft.underline)} onChange={(v) => patch({ underline: v === draft.underline ? undefined : v })}>
                        Podkreślenie
                      </Check>
                    </div>
                  </Field>

                  <Field label="Przezroczystość" hint={`${Math.round((opacity.value ?? draft.opacity) * 100)}%`}>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round((opacity.value ?? draft.opacity) * 100)}
                      onChange={(e) => {
                        const v = Number(e.target.value) / 100;
                        patch({ opacity: Math.abs(v - draft.opacity) < 0.001 ? undefined : v });
                      }}
                      className="w-full accent-[#1473e6]"
                      aria-label="Przezroczystość numeru"
                    />
                  </Field>
                </fieldset>

                <button onClick={reset} className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-[#c9c9c9] text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3]">
                  <Eraser size={14} /> Przywróć domyślne dla zaznaczonych
                </button>
              </div>
            )}
          </aside>
        </div>

        <div className="flex items-center gap-3 border-t border-[#d4d4d4] bg-white px-5 py-3">
          <button
            onClick={() => onChange({})}
            disabled={ruleCount(draft) === 0}
            className="flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3] disabled:opacity-40"
          >
            <Eraser size={14} /> Wyczyść wszystkie strony
          </button>
          <span className="text-[11.5px] text-[#888]">Ustawienia zapiszą się po „OK” w oknie nagłówka i stopki. Numery stron odnoszą się do pozycji strony w dokumencie.</span>
          <button onClick={onClose} className="ml-auto h-8 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
            Gotowe
          </button>
        </div>
      </div>
    </div>
  );
}
