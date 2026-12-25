import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Copy, CopyPlus, Eraser, EyeOff, Layers, Link2, Maximize2, Minus, Plus, X, ZoomIn, ZoomOut } from "lucide-react";
import type { DocState } from "../lib/types";
import { pageDims } from "../lib/pdf";
import { PageFace } from "./PageFace";
import { Check, ProfileBar, Seg, SourcePicker, inputCls, selectCls } from "./printUi";
import {
  COLOR_LABEL,
  PAPERS,
  copyRef,
  defaultSource,
  PAPER_IDS,
  effective,
  hasPerCopy,
  pickAutoPaper,
  type ColorMode,
  type CopyDefault,
  type CopyRule,
  type Effective,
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

/** one accent colour per copy so that "Kopia 2" looks the same everywhere in the dialog */
const COPY_COLORS = ["#1473e6", "#c2185b", "#2d9d78", "#e08a00", "#7b3fd1", "#0097a7", "#8d6e63", "#5c6bc0"];
const copyColor = (k: number) => COPY_COLORS[(k - 1) % COPY_COLORS.length];

type Patch = Partial<PageRule> & { same1?: boolean; sameAs?: number };

function applyPatch(target: Record<string, unknown>, p: Patch) {
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === false) delete target[k];
    else target[k] = v;
  }
}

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
  /** "Osobno dla każdej kopii" switch */
  const [separate, setSeparate] = useState(false);
  const [activeCopy, setActiveCopy] = useState(1);
  const last = useRef<number | null>(null);
  const total = doc.pages.length;
  /** zoom of the page grid in % and the fixed number of columns (0 = automatic) */
  const [zoom, setZoom] = useState(() => {
    const v = Number(localStorage.getItem("pdfforge.pp.zoom"));
    return v >= 30 && v <= 600 ? v : 100;
  });
  const [cols, setCols] = useState(0);
  /** powiększony podgląd jednej strony (lupa na miniaturze albo dwuklik) */
  const [peek, setPeek] = useState<number | null>(null);
  useEffect(() => {
    if (peek === null) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPeek(null);
      else if (e.key === "ArrowLeft") setPeek((n) => (n && n > 1 ? n - 1 : n));
      else if (e.key === "ArrowRight") setPeek((n) => (n && n < total ? n + 1 : n));
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [peek, total]);
  const gridWrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      localStorage.setItem("pdfforge.pp.zoom", String(zoom));
    } catch {
      /* ignore */
    }
  }, [zoom]);
  const changeZoom = (v: number) => {
    setCols(0);
    setZoom(Math.max(30, Math.min(600, Math.round(v))));
  };
  /** n columns that fill the width of the grid */
  const fitColumns = (n: number) => {
    setCols(n);
    if (!n) return;
    const w = (gridWrap.current?.clientWidth ?? 800) - 40 - 16 * (n - 1);
    const boxPx = w / n - 20;
    setZoom(Math.max(30, Math.min(600, Math.round((boxPx / 138) * 100))));
  };
  const box = Math.round((138 * zoom) / 100);
  // Ctrl + mouse wheel zooms the grid (needs a non passive listener)
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = gridWrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      changeZoom(zoomRef.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  /* marquee selection – drag a frame over many pages (like in "Organizuj strony"); Ctrl / Shift adds to the selection */
  const [mq, setMq] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const suppressClick = useRef(false);
  const startMarquee = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const root = gridWrap.current;
    if (!root) return;
    const rb = root.getBoundingClientRect();
    if (e.clientX > rb.left + root.clientWidth || e.clientY > rb.top + root.clientHeight) return; // scroll bars stay usable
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
    // auto scroll when the pointer is held near the top / bottom edge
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

  const nums = useMemo(() => [...sel].sort((a, b) => a - b), [sel]);
  const numsKey = nums.join(",");
  const sizes = useMemo(() => {
    const m = new Map<string, number>();
    infos.forEach((i) => m.set(i.std, (m.get(i.std) ?? 0) + 1));
    return [...m.entries()];
  }, [infos]);

  const copiesOf = (n: number) => effective(settings, n, rules[n]).copies;
  /** the largest number of copies among the selected pages */
  const maxCopies = nums.reduce((m, n) => Math.max(m, copiesOf(n)), 1);
  /** the largest number of copies of any page of the document = number of tabs at the top */
  const docCopies = infos.reduce((m, i) => Math.max(m, copiesOf(i.num)), 1);
  const topCopy = Math.min(activeCopy, docCopies);
  const ac = Math.min(activeCopy, Math.max(1, maxCopies));

  // when the selection changes open the "separate" mode automatically if any page already has per-copy settings
  /**
   * true when the copies of page n print differently: either the page has per-copy rules or the document defaults of
   * copy 2, 3… (top bar: own colour / duplex) differ from copy 1
   */
  const copiesDiffer = (n: number) => {
    const cnt = copiesOf(n);
    if (cnt < 2) return false;
    if (hasPerCopy(rules[n])) return true;
    const a = effective(settings, n, rules[n], 1);
    for (let k = 2; k <= cnt; k++) {
      const b = effective(settings, n, rules[n], k);
      if (a.color !== b.color || a.duplex !== b.duplex || a.threshold !== b.threshold || a.paper !== b.paper || a.orient !== b.orient || a.fit !== b.fit || a.customScale !== b.customScale) return true;
    }
    return false;
  };
  /** changes whenever the document defaults of any copy change (top bar) */
  const defaultsKey = JSON.stringify(settings.copyDefaults ?? {}) + settings.color + settings.sides + settings.duplexFrom;
  useEffect(() => {
    setSeparate(nums.some((n) => copiesDiffer(n)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numsKey, defaultsKey]);

  const sepOn = separate && maxCopies > 1;
  /** which copy the editor below writes to: null = every copy of the page */
  const scopeCopy: number | null = sepOn ? ac : null;

  const readRaw = (n: number, k: keyof CopyRule) => (scopeCopy ? rules[n]?.perCopy?.[scopeCopy]?.[k] : (rules[n] as CopyRule | undefined)?.[k]);

  /** value shared by every selected page in the current scope (undefined = inherit) or "mixed" */
  const common = <K extends keyof CopyRule>(k: K): { mixed: boolean; value: CopyRule[K] | undefined } => {
    if (!nums.length) return { mixed: false, value: undefined };
    const first = readRaw(nums[0], k);
    const mixed = nums.some((n) => readRaw(n, k) !== first);
    return { mixed, value: mixed ? undefined : (first as CopyRule[K] | undefined) };
  };

  /** writes into the page rule (copy === null) or into the rule of one copy */
  const patchWith = (p: Patch, copy: number | null) => {
    const next: Rules = { ...rules };
    for (const n of nums) {
      const r: PageRule = { ...next[n] };
      if (copy === null) {
        applyPatch(r as Record<string, unknown>, p);
      } else {
        const pc: Record<number, CopyRule> = { ...(r.perCopy ?? {}) };
        const c: CopyRule = { ...(pc[copy] ?? {}) };
        applyPatch(c as Record<string, unknown>, p);
        if (Object.keys(c).length) pc[copy] = c;
        else delete pc[copy];
        if (Object.keys(pc).length) r.perCopy = pc;
        else delete r.perCopy;
      }
      if (Object.keys(r).length) next[n] = r;
      else delete next[n];
    }
    onRules(next);
  };
  const patch = (p: Patch) => patchWith(p, scopeCopy);

  const setCopies = (v: number) => {
    const count = Math.max(1, Math.min(99, v));
    const next: Rules = { ...rules };
    for (const n of nums) {
      const r: PageRule = { ...next[n] };
      if (count === (settings.pageCopies || 1)) delete r.copies;
      else r.copies = count;
      if (r.perCopy) {
        const pc: Record<number, CopyRule> = {};
        for (const [k, c] of Object.entries(r.perCopy)) if (Number(k) <= count) pc[Number(k)] = c;
        if (Object.keys(pc).length) r.perCopy = pc;
        else delete r.perCopy;
      }
      if (Object.keys(r).length) next[n] = r;
      else delete next[n];
    }
    onRules(next);
    if (count > 1 && maxCopies <= 1) setSeparate(false);
  };

  const switchSeparate = (on: boolean) => {
    if (!on) {
      // back to "the same for all copies" – the per-copy overrides are dropped
      const next: Rules = { ...rules };
      for (const n of nums) {
        if (!next[n]?.perCopy) continue;
        const r: PageRule = { ...next[n] };
        delete r.perCopy;
        if (Object.keys(r).length) next[n] = r;
        else delete next[n];
      }
      onRules(next);
    }
    setSeparate(on);
  };

  /** copies the overrides of the active copy to every other copy */
  const copyToOthers = () => {
    const next: Rules = { ...rules };
    for (const n of nums) {
      const src = next[n]?.perCopy?.[ac] ?? {};
      const cnt = copiesOf(n);
      const pc: Record<number, CopyRule> = { ...(next[n]?.perCopy ?? {}) };
      for (let k = 1; k <= cnt; k++) {
        if (Object.keys(src).length) pc[k] = { ...src };
        else delete pc[k];
      }
      const r: PageRule = { ...next[n] };
      if (Object.keys(pc).length) r.perCopy = pc;
      else delete r.perCopy;
      if (Object.keys(r).length) next[n] = r;
      else delete next[n];
    }
    onRules(next);
    setMsg(`Ustawienia kopii ${ac} skopiowano do pozostałych kopii.`);
  };

  const resetCopy = () => {
    const next: Rules = { ...rules };
    for (const n of nums) {
      const pc = { ...(next[n]?.perCopy ?? {}) };
      delete pc[ac];
      const r: PageRule = { ...next[n] };
      if (Object.keys(pc).length) r.perCopy = pc;
      else delete r.perCopy;
      if (Object.keys(r).length) next[n] = r;
      else delete next[n];
    }
    onRules(next);
  };

  const reset = () => {
    const next = { ...rules };
    nums.forEach((n) => delete next[n]);
    onRules(next);
    setSeparate(false);
  };

  /* top bar: defaults of the copy that is selected there */
  const topRef = topCopy > 1 ? (settings.copyDefaults?.[topCopy]?.sameAs ?? (settings.copyDefaults?.[topCopy] ? 0 : 1)) : 0;
  /** the copy whose values are shown / edited at the top (follows "jak kopia N") */
  const topSrc = defaultSource(settings, topCopy);
  const topD: CopyDefault | undefined = topSrc > 1 ? settings.copyDefaults?.[topSrc] : undefined;
  const topLike = topCopy > 1 && topRef > 0;
  const topColor: ColorMode = topD?.color ?? settings.color;
  const topSides: "simplex" | "duplex" | "from" = topD?.sides ?? settings.sides;
  const topFrom = topD?.duplexFrom ?? settings.duplexFrom;
  const setTop = (p: CopyDefault) => {
    if (topCopy <= 1) onSettings({ ...settings, ...p });
    else onSettings({ ...settings, copyDefaults: { ...(settings.copyDefaults ?? {}), [topCopy]: { ...(topD ?? {}), ...p, sameAs: undefined } } });
  };
  /** 0 = own settings, N = like copy N (1 = no entry at all) */
  const setTopSource = (v: number) => {
    const cd = { ...(settings.copyDefaults ?? {}) };
    if (v === 0) cd[topCopy] = { color: topColor, sides: topSides, duplexFrom: topFrom };
    else if (v === 1) delete cd[topCopy];
    else cd[topCopy] = { sameAs: v };
    onSettings({ ...settings, copyDefaults: cd });
  };
  /** which copy the editor below is "like" (0 = own, null = differs between pages) */
  const likeVals = nums.map((n) => copyRef(rules[n]?.perCopy?.[ac], ac));
  const likeOf: number | null = ac > 1 && sepOn && nums.length ? (likeVals.every((v) => v === likeVals[0]) ? likeVals[0] : null) : 0;
  const setLikeSrc = (v: number) => patchWith({ sameAs: v > 0 ? v : undefined, same1: undefined }, ac);
  const stepCopy = (d: number) => {
    const c = Math.max(1, Math.min(docCopies, topCopy + d));
    setActiveCopy(c);
    if (c > 1 && maxCopies > 1) setSeparate(true);
  };

  const selectWhere = (f: (i: (typeof infos)[number]) => boolean) => setSel(new Set(infos.filter(f).map((i) => i.num)));

  const color = common("color");
  const paper = common("paper");
  const orient = common("orient");
  const fit = common("fit");
  const sides = common("sides");
  const thr = common("threshold");
  const customScale = common("customScale");
  const skipMixed = nums.some((n) => !!rules[n]?.skip !== !!rules[nums[0]]?.skip);
  const skipOn = nums.length > 0 && !skipMixed && !!rules[nums[0]]?.skip;
  const copiesMixed = nums.some((n) => copiesOf(n) !== copiesOf(nums[0]));
  /** every selected page prints this copy exactly like copy 1 */
  const like1 = !!likeOf && likeOf > 0;

  /** what an "inherit" choice resolves to for the first selected page (page rule → global default) */
  const inheritFrom = (n: number): Effective => {
    const r = rules[n];
    const base: PageRule | undefined = scopeCopy && r ? { ...r, perCopy: undefined } : undefined;
    return effective(settings, n, base, scopeCopy ?? 1);
  };
  const inh = nums.length ? inheritFrom(nums[0]) : null;
  const scopeHasDefaults = !!scopeCopy && scopeCopy > 1 && defaultSource(settings, scopeCopy) > 1;
  const inhLabel = scopeCopy ? (scopeHasDefaults ? `domyślne kopii ${scopeCopy}` : "jak dla całej strony") : "ustawienia ogólne";

  const anyBw = nums.some((n) => effective(settings, n, rules[n], scopeCopy ?? 1).color === "bw");

  const defPaper = settings.autoPaper ? "wg rozmiaru strony" : settings.paper;
  const sidesLabel = settings.sides === "simplex" ? "jednostronnie" : settings.sides === "duplex" ? "dwustronnie" : `dwustronnie od str. ${settings.duplexFrom}`;
  const colorSeg = (v: ColorMode | undefined) => v ?? "default";

  const chip = "rounded px-1 py-[1px] text-[9.5px] font-bold leading-none";

  const paperName = (e: Effective, w: number, h: number) => (e.paper === "auto" ? pickAutoPaper(w, h, settings.maxPaper) : e.paper);
  const describe = (e: Effective, w: number, h: number) =>
    [
      COLOR_LABEL[e.color],
      paperName(e, w, h),
      e.duplex ? "dwustronnie" : "jednostronnie",
      e.fit === "custom" ? `skala ${e.customScale}%` : FIT_LABEL[e.fit].toLowerCase(),
    ].join(" · ");

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/45 p-3" onMouseDown={onClose}>
      <div
        className="flex h-[94vh] w-full max-w-[1280px] flex-col overflow-hidden rounded-2xl bg-[#ececec] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Wydruk strona po stronie"
      >
        <div className="flex items-center gap-2 border-b border-[#d4d4d4] bg-white px-5 py-3">
          <Layers size={18} className="text-[#1473e6]" />
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-[#222]">Wydruk strona po stronie</h2>
            <div className="text-[11.5px] text-[#777]">
              {doc.name} · zaznacz strony i ustaw dla nich kolor, papier, skalę, druk dwustronny lub liczbę kopii – każda kopia może mieć inne ustawienia
            </div>
          </div>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        {/* defaults + copy switcher */}
        <div className="flex flex-col gap-2 border-b border-[#d4d4d4] bg-[#f6f6f6] px-5 py-2.5">
          <div
            className="flex h-[38px] w-fit max-w-full flex-nowrap items-center gap-2 overflow-x-auto rounded-xl px-3"
            style={{ background: `${copyColor(topCopy)}14`, boxShadow: `inset 0 0 0 1.5px ${copyColor(topCopy)}66` }}
          >
            <span className="inline-block min-w-[262px] whitespace-nowrap text-[12px] font-semibold text-[#555]">
              Domyślnie dla całego dokumentu
              {topCopy > 1 && (
                <>
                  {" "}
                  – <b style={{ color: copyColor(topCopy) }}>kopia {topCopy}</b>
                </>
              )}
              :
            </span>
            <div className={`flex flex-nowrap items-center gap-2 whitespace-nowrap ${topLike ? "pointer-events-none opacity-55" : ""}`}>
              <Seg<ColorMode>
                small
                value={topColor}
                options={[
                  { v: "bw", label: "Czarno-biały" },
                  { v: "gray", label: "Szarość" },
                  { v: "color", label: "Kolor" },
                ]}
                onChange={(v) => setTop({ color: v })}
              />
              <Seg<"simplex" | "duplex" | "from">
                small
                value={topSides}
                options={[
                  { v: "simplex", label: "Jednostronnie" },
                  { v: "duplex", label: "Dwustronnie" },
                  { v: "from", label: "Dwustr. od str." },
                ]}
                onChange={(v) => setTop({ sides: v })}
              />
              {topSides === "from" && (
                <input
                  type="number"
                  min={1}
                  max={total}
                  value={topFrom}
                  onChange={(e) => setTop({ duplexFrom: Math.max(1, Math.min(total, Number(e.target.value) || 1)) })}
                  className={`${inputCls} !h-6 w-14 text-[12px]`}
                />
              )}
            </div>
          </div>

          {/* copy switcher: 1 | 2 | 3 … */}
          <div className="flex h-[34px] flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap">
            <span className="text-[12px] font-semibold text-[#555]">Kopia:</span>
            {docCopies > 1 && (
              <div className="flex flex-col" title="Przełącz kopię strzałkami">
                <button onClick={() => stepCopy(-1)} disabled={topCopy <= 1} className="flex h-4 w-5 items-center justify-center rounded text-[#555] hover:bg-white disabled:opacity-25" aria-label="Poprzednia kopia">
                  <ChevronUp size={13} strokeWidth={3} />
                </button>
                <button onClick={() => stepCopy(1)} disabled={topCopy >= docCopies} className="flex h-4 w-5 items-center justify-center rounded text-[#555] hover:bg-white disabled:opacity-25" aria-label="Następna kopia">
                  <ChevronDown size={13} strokeWidth={3} />
                </button>
              </div>
            )}
            <div className="inline-flex items-center gap-1 rounded-full bg-[#e9e9e9] p-1">
              {Array.from({ length: docCopies }, (_, k) => k + 1).map((c) => {
                const on = c === topCopy;
                return (
                  <button
                    key={c}
                    onClick={() => {
                      setActiveCopy(c);
                      if (c > 1 && maxCopies > 1) setSeparate(true);
                    }}
                    title={c === 1 ? "Kopia 1 – ustawienia główne" : settings.copyDefaults?.[c] ? (settings.copyDefaults[c].sameAs ? `Kopia ${c} – jak kopia ${settings.copyDefaults[c].sameAs}` : `Kopia ${c} – własne ustawienia`) : `Kopia ${c} – jak kopia 1`}
                    className={`relative flex h-7 min-w-[58px] items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-bold transition-colors ${on ? "text-white shadow" : "text-[#555] hover:bg-white/70"}`}
                    style={on ? { background: copyColor(c) } : undefined}
                  >
                    {c === 1 ? "Kopia 1" : `Kopia ${c}`}
                    {c > 1 && settings.copyDefaults?.[c] && !settings.copyDefaults[c].sameAs && <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? "#fff" : copyColor(c) }} />}
                  </button>
                );
              })}
            </div>
            {docCopies > 1 && (
              <div className={`flex items-center gap-1.5 ${topCopy > 1 ? "" : "invisible"}`} aria-hidden={topCopy === 1}>
                <SourcePicker copy={topCopy} value={topRef} onChange={setTopSource} color={copyColor(topCopy)} />
                <Link2 size={13} className="text-[#999]" />
              </div>
            )}
            <div className="ml-1 flex items-center gap-1 rounded-full border border-[#d0d0d0] bg-white py-0.5 pl-2.5 pr-0.5" title="Ile egzemplarzy ma każda strona (strony z własną liczbą kopii zostają bez zmian)">
              <span className="text-[11.5px] font-semibold text-[#555]">Egz. stron:</span>
              <button
                onClick={() => onSettings({ ...settings, pageCopies: Math.max(1, (settings.pageCopies || 1) - 1) })}
                disabled={(settings.pageCopies || 1) <= 1}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[#eee] disabled:opacity-35"
                aria-label="Mniej kopii wszystkich stron"
              >
                <Minus size={13} />
              </button>
              <b className="w-5 text-center text-[13px] text-[#222]">{settings.pageCopies || 1}</b>
              <button
                onClick={() => {
                  const n = Math.min(99, (settings.pageCopies || 1) + 1);
                  onSettings({ ...settings, pageCopies: n });
                  setActiveCopy(Math.max(docCopies, n));
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[#eee]"
                aria-label="Więcej kopii wszystkich stron"
              >
                <Plus size={13} />
              </button>
            </div>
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
            ["Z wieloma kopiami", () => selectWhere((i) => copiesOf(i.num) > 1)],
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
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[#dcdcdc] bg-[#f3f3f3] px-5 py-1.5 text-[12px] text-[#555]">
              <span className="font-semibold">Skala podglądu:</span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => changeZoom(zoom - 15)} className="flex h-6 w-6 items-center justify-center rounded-md border border-[#c9c9c9] bg-white hover:bg-[#eee]" title="Oddal" aria-label="Oddal">
                  <ZoomOut size={14} />
                </button>
                <input type="range" min={30} max={600} step={5} value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} className="w-36 accent-[#1473e6]" aria-label="Skala podglądu" />
                <button onClick={() => changeZoom(zoom + 15)} className="flex h-6 w-6 items-center justify-center rounded-md border border-[#c9c9c9] bg-white hover:bg-[#eee]" title="Przybliż" aria-label="Przybliż">
                  <ZoomIn size={14} />
                </button>
                <b className="w-10 text-right tabular-nums text-[#222]">{zoom}%</b>
              </div>
              <div className="flex items-center gap-1">
                {[
                  ["Przegląd", 45],
                  ["Normalnie", 100],
                  ["Szczegóły", 190],
                  ["Duże", 320],
                ].map(([l, z]) => (
                  <button
                    key={l as string}
                    onClick={() => changeZoom(z as number)}
                    className={`h-6 rounded-md border px-2 font-semibold ${zoom === z && !cols ? "border-[#1473e6] bg-[#e7f0fd] text-[#1473e6]" : "border-[#c9c9c9] bg-white text-[#333] hover:bg-[#eee]"}`}
                  >
                    {l as string}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5">
                <Maximize2 size={13} /> Układ:
                <select value={cols} onChange={(e) => fitColumns(Number(e.target.value))} className="h-6 rounded-md border border-[#c9c9c9] bg-white px-1 text-[12px] font-semibold text-[#333]">
                  <option value={0}>Automatyczny</option>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "kolumna" : n < 5 ? "kolumny" : "kolumn"} w rzędzie
                    </option>
                  ))}
                </select>
              </label>
              <span className="ml-auto text-[11px] text-[#888]">Przeciągnij ramką = zaznacz wiele stron · Ctrl/Shift = dodaj · Ctrl + kółko = przybliżanie</span>
            </div>
          <div ref={gridWrap} className="pc-scroll min-h-0 flex-1 select-none overflow-auto p-5" onMouseDown={startMarquee}>
            {mq && <div className="pointer-events-none fixed z-[200] border border-[#1473e6] bg-[#1473e6]/15" style={{ left: Math.min(mq.x1, mq.x2), top: Math.min(mq.y1, mq.y2), width: Math.abs(mq.x2 - mq.x1), height: Math.abs(mq.y2 - mq.y1) }} />}
            <div
              className="grid items-start gap-4"
              style={{ gridTemplateColumns: cols ? `repeat(${cols}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(${box + 38}px, 1fr))` }}
            >
              {infos.map((i) => {
                const r = rules[i.num];
                const ec = effective(settings, i.num, r);
                /** the grid shows the copy that is selected at the top */
                const missing = topCopy > ec.copies;
                const e = effective(settings, i.num, r, missing ? 1 : topCopy);
                const isSel = sel.has(i.num);
                const compact = box < 92;
                const k = box / Math.max(i.w, i.h);
                const perCopyRows = e.copies > 1 ? Array.from({ length: e.copies }, (_, c) => effective(settings, i.num, r, c + 1)) : [];
                const own = hasPerCopy(r);
                return (
                  <button
                    key={i.page.id}
                    data-pg={i.num}
                    onClick={(ev) => click(i.num, ev)}
                    onDoubleClick={() => setPeek(i.num)}
                    className={`group relative flex flex-col items-center rounded-xl p-2.5 text-left transition-colors ${
                      isSel ? "bg-[#cfe2fb] ring-2 ring-[#1473e6]" : "hover:bg-white/80"
                    }`}
                  >
                    <div className="flex items-center justify-center" style={{ width: box, height: box }}>
                      <div className={`relative shadow-[0_1px_4px_rgba(0,0,0,0.3)] ${e.skip || missing ? "opacity-60 grayscale" : ""}`}>
                        <PageFace page={i.page} width={Math.max(20, i.w * k)} sharp />
                        <span
                          role="button"
                          tabIndex={-1}
                          title="Powiększ stronę (albo dwuklik)"
                          aria-label={`Powiększ stronę ${i.num}`}
                          onMouseDown={(ev) => ev.stopPropagation()}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setPeek(i.num);
                          }}
                          className="absolute right-1 top-1 hidden h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white shadow hover:bg-black/85 group-hover:flex"
                        >
                          <ZoomIn size={13} />
                        </span>
                      </div>
                      {e.skip && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                          <div className="rounded-full bg-white/90 p-1.5 shadow ring-1 ring-[#d7373f]/40">
                            <EyeOff size={compact ? 18 : 26} className="text-[#d7373f]" />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-[#333]">
                      {i.num}
                      {e.copies > 1 && (
                        <span className="rounded-full bg-[#c2185b] px-1.5 py-[1px] text-[10px] font-bold leading-none text-white">×{e.copies}</span>
                      )}
                      {missing && !compact && <span className="rounded-full bg-[#e3e3e3] px-1.5 py-[1px] text-[9.5px] font-bold leading-none text-[#777]">brak kopii {topCopy}</span>}
                    </div>

                    {compact ? null : perCopyRows.length === 0 ? (
                      <div className="mt-1 flex flex-wrap justify-center gap-1">
                        <span className={`${chip} ${r?.color ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{COLOR_SHORT[e.color]}</span>
                        <span className={`${chip} ${r?.paper ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{paperName(e, i.w, i.h)}</span>
                        <span className={`${chip} ${r?.sides ? "bg-[#1473e6] text-white" : "bg-[#d9d9d9] text-[#555]"}`}>{e.duplex ? "2 STR." : "1 STR."}</span>
                        {r && (r.fit || r.orient) && <span className={`${chip} bg-[#1473e6] text-white`}>SKALA</span>}
                      </div>
                    ) : (
                      <div className="mt-1 flex w-full flex-col gap-[3px]">
                        {perCopyRows.slice(0, 4).map((ce, c) => (
                          <div
                            key={c}
                            className={`flex items-center gap-1 rounded px-1 py-[2px] text-[9.5px] font-bold leading-none text-[#444] ${c + 1 === topCopy ? "bg-white ring-1" : "bg-white/60"}`}
                            style={c + 1 === topCopy ? { boxShadow: `0 0 0 1.5px ${copyColor(c + 1)}` } : undefined}
                          >
                            <span
                              className="flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full text-[8.5px] text-white"
                              style={{ background: copyColor(c + 1) }}
                            >
                              {c + 1}
                            </span>
                            <span className="truncate">
                              {own ? `${COLOR_SHORT[ce.color]} · ${paperName(ce, i.w, i.h)} · ${ce.duplex ? "2S" : "1S"}` : `${COLOR_SHORT[ce.color]} · ${paperName(ce, i.w, i.h)}`}
                            </span>
                          </div>
                        ))}
                        {perCopyRows.length > 4 && <div className="text-center text-[9.5px] font-bold text-[#777]">+ {perCopyRows.length - 4} kopii</div>}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          </div>

          {/* inspector */}
          <aside className="w-[390px] shrink-0 overflow-auto border-l border-[#d4d4d4] bg-white">
            {!nums.length ? (
              <div className="p-4">
                <div className="mt-10 text-center text-[13px] leading-relaxed text-[#777]">
                  <Copy size={30} strokeWidth={1.3} className="mx-auto mb-3 text-[#aaa]" />
                  Zaznacz jedną lub więcej stron po lewej, aby ustawić ich wydruk osobno.
                  <div className="mt-3 text-[12px] text-[#999]">
                    Strony bez własnych ustawień drukują się według ustawień ogólnych: {COLOR_LABEL[settings.color].toLowerCase()}, papier {defPaper}, {sidesLabel}.
                  </div>
                  <div className="mt-4 rounded-lg bg-[#f4f6fa] p-3 text-left text-[12px] leading-snug text-[#5a6b85]">
                    <b className="text-[#27508a]">Wskazówka:</b> ustaw liczbę kopii strony większą niż 1 i wybierz „Osobno dla każdej kopii”, aby np. kopia 1 była w kolorze na A3, a kopia 2
                    czarno-biała na A4.
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="border-b border-[#eee] px-4 py-3">
                  <div className="text-[14px] font-bold text-[#222]">{nums.length === 1 ? `Strona ${nums[0]}` : `${nums.length} zaznaczonych stron`}</div>
                  <div className="text-[11.5px] text-[#888]">
                    {nums.length <= 8 ? `str. ${nums.join(", ")}` : `str. ${nums.slice(0, 8).join(", ")}…`}
                  </div>
                </div>

                {/* 1. number of copies */}
                <section className="border-b border-[#eee] px-4 py-3">
                  <div className="mb-2 text-[12px] font-bold text-[#333]">1 · Ile kopii tej strony?</div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCopies(maxCopies - 1)}
                      disabled={maxCopies <= 1 && !copiesMixed}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9c9c9] bg-white text-[#333] hover:bg-[#f3f3f3] disabled:opacity-40"
                      aria-label="Mniej kopii"
                    >
                      <Minus size={16} />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={copiesMixed ? "" : copiesOf(nums[0])}
                      placeholder={copiesMixed ? "różne" : ""}
                      onChange={(e) => setCopies(Number(e.target.value) || 1)}
                      className={`${inputCls} !h-9 w-16 text-center text-[16px] font-bold`}
                    />
                    <button
                      onClick={() => setCopies(maxCopies + 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9c9c9] bg-white text-[#333] hover:bg-[#f3f3f3]"
                      aria-label="Więcej kopii"
                    >
                      <Plus size={16} />
                    </button>
                    <span className="text-[12px] text-[#777]">{maxCopies > 1 ? `${maxCopies} egz. każdej strony` : "1 egzemplarz"}</span>
                  </div>

                  {maxCopies > 1 && (
                    <div className="mt-3">
                      <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#efefef] p-1">
                        {[
                          { v: false, t: "Jednakowe", d: "wszystkie kopie tak samo" },
                          { v: true, t: "Osobno", d: "każda kopia inaczej" },
                        ].map((o) => (
                          <button
                            key={String(o.v)}
                            onClick={() => switchSeparate(o.v)}
                            className={`rounded-lg px-2 py-1.5 text-left transition-colors ${sepOn === o.v ? "bg-white shadow-sm" : "hover:bg-white/50"}`}
                          >
                            <span className={`block text-[12.5px] font-bold ${sepOn === o.v ? "text-[#1473e6]" : "text-[#444]"}`}>{o.t}</span>
                            <span className="block text-[10.5px] leading-tight text-[#888]">{o.d}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* 2. copy tabs */}
                {sepOn && (
                  <section className="border-b border-[#eee] bg-[#fafbfd] px-4 py-3">
                    <div className="mb-2 text-[12px] font-bold text-[#333]">2 · Wybierz kopię do ustawienia</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Array.from({ length: maxCopies }, (_, c) => c + 1).map((c) => {
                        const e = nums.length === 1 ? effective(settings, nums[0], rules[nums[0]], c) : null;
                        const info = infos[nums[0] - 1];
                        const custom = nums.some((n) => !!rules[n]?.perCopy?.[c] && Object.keys(rules[n]!.perCopy![c]).length > 0);
                        const act = c === ac;
                        const refs = nums.map((n) => copyRef(rules[n]?.perCopy?.[c], c));
                        const same = refs.every((v) => v === refs[0]) ? refs[0] : 0;
                        return (
                          <button
                            key={c}
                            onClick={() => setActiveCopy(c)}
                            className="flex items-center gap-2 rounded-lg border-2 bg-white px-2 py-1.5 text-left transition-colors"
                            style={{ borderColor: act ? copyColor(c) : "#e3e3e3", background: act ? `${copyColor(c)}14` : "#fff" }}
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white" style={{ background: copyColor(c) }}>
                              {c}
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[12px] font-bold leading-tight text-[#222]">
                                Kopia {c}
                                {same ? <span className="ml-1 text-[9px] font-bold uppercase" style={{ color: copyColor(c) }}>jak kopia {same}</span> : custom && <span className="ml-1 text-[9px] font-bold uppercase" style={{ color: copyColor(c) }}>własne</span>}
                              </span>
                              <span className="block truncate text-[10.5px] leading-tight text-[#777]">
                                {e && info ? `${COLOR_SHORT[e.color]} · ${paperName(e, info.w, info.h)} · ${e.duplex ? "2 str." : "1 str."}` : custom ? "ma własne ustawienia" : "jak dla strony"}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 3. editor */}
                <section className="flex flex-col gap-4 px-4 py-3">
                  <div className="flex items-center gap-2">
                    {sepOn ? (
                      <>
                        <span className="flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-bold text-white" style={{ background: copyColor(ac) }}>
                          {ac}
                        </span>
                        <div className="text-[12.5px] font-bold text-[#222]">
                          Ustawienia kopii {ac} <span className="font-normal text-[#888]">z {maxCopies}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-[12px] font-bold text-[#333]">{maxCopies > 1 ? "2 · Ustawienia (wszystkie kopie)" : "2 · Ustawienia wydruku"}</div>
                    )}
                  </div>

                  {sepOn && ac > 1 && (
                    <div className="-mt-1 rounded-lg border border-[#e3e3e3] bg-[#fafbfd] p-2" style={{ borderColor: `${copyColor(ac)}55` }}>
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Źródło ustawień kopii {ac}</div>
                      <SourcePicker copy={ac} value={likeOf} onChange={setLikeSrc} color={copyColor(ac)} ownLabel="Własne / domyślne" />
                      {like1 && <div className="mt-1.5 text-[11px] leading-snug text-[#777]">Kopia {ac} używa ustawień kopii {likeOf} – zmień kopię {likeOf}, a ta zmieni się razem z nią.</div>}
                    </div>
                  )}
                  <fieldset disabled={like1} className={`m-0 flex min-w-0 flex-col gap-4 border-0 p-0 ${like1 ? "opacity-40" : ""}`}>
                  <Field label="Kolor" hint={inh ? `${inhLabel}: ${COLOR_LABEL[inh.color]}` : undefined}>
                    <Seg<string>
                      small
                      value={color.mixed ? null : colorSeg(color.value)}
                      options={[
                        { v: "default", label: "Domyślnie", title: `Domyślnie: ${inh ? COLOR_LABEL[inh.color] : ""}` },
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
                          <span>{thr.value ?? inh?.threshold ?? settings.threshold}</span>
                        </div>
                        <input
                          type="range"
                          min={60}
                          max={250}
                          value={thr.value ?? inh?.threshold ?? settings.threshold}
                          onChange={(e) => patch({ threshold: Number(e.target.value) })}
                          className="w-full accent-[#1473e6]"
                        />
                        <div className="text-[11px] leading-snug text-[#888]">Wyżej = więcej jasnych linii zamieni się w czarne. Niżej = jasne warstwy znikną.</div>
                      </div>
                    )}
                  </Field>

                  <Field label="Papier" hint={inh ? `${inhLabel}: ${inh.paper === "auto" ? "wg rozmiaru strony" : inh.paper}` : undefined}>
                    <select
                      className={selectCls}
                      value={paper.mixed ? "__mixed" : (paper.value ?? "")}
                      onChange={(e) => patch({ paper: e.target.value ? (e.target.value as PaperId | "auto") : undefined })}
                    >
                      {paper.mixed && <option value="__mixed">— różne —</option>}
                      <option value="">Domyślnie ({scopeCopy ? "jak strona" : defPaper})</option>
                      <option value="auto">Automatycznie wg rozmiaru strony</option>
                      {PAPER_IDS.map((id) => (
                        <option key={id} value={id}>
                          {PAPERS[id].label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Strony arkusza" hint={inh ? `${inhLabel}: ${inh.duplex ? "dwustronnie" : "jednostronnie"}` : undefined}>
                    <Seg<string>
                      small
                      value={sides.mixed ? null : (sides.value ?? "default")}
                      options={[
                        { v: "default", label: "Domyślnie", title: `Domyślnie: ${inh ? (inh.duplex ? "dwustronnie" : "jednostronnie") : sidesLabel}` },
                        { v: "simplex", label: "Jednostronnie" },
                        { v: "duplex", label: "Dwustronnie" },
                      ]}
                      onChange={(v) => patch({ sides: v === "default" ? undefined : (v as "simplex" | "duplex") })}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Orientacja">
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
                    </Field>
                    <Field label="Skala">
                      <select
                        className={selectCls}
                        value={fit.mixed ? "__mixed" : (fit.value ?? "")}
                        onChange={(e) => patch({ fit: e.target.value ? (e.target.value as FitMode) : undefined })}
                      >
                        {fit.mixed && <option value="__mixed">— różne —</option>}
                        <option value="">Domyślnie ({FIT_LABEL[inh?.fit ?? settings.fit]})</option>
                        {(Object.keys(FIT_LABEL) as FitMode[]).map((f) => (
                          <option key={f} value={f}>
                            {FIT_LABEL[f]}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  {fit.value === "custom" && (
                    <div className="-mt-2 flex items-center gap-2 text-[12.5px] text-[#555]">
                      Skala własna:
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

                  </fieldset>

                  {sepOn && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={copyToOthers}
                        className="flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] px-2.5 text-[12px] font-semibold text-[#333] hover:bg-[#f3f3f3]"
                        title="Przepisz ustawienia tej kopii na wszystkie pozostałe kopie"
                      >
                        <CopyPlus size={14} /> Zastosuj do wszystkich kopii
                      </button>
                      <button
                        onClick={resetCopy}
                        className="flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] px-2.5 text-[12px] font-semibold text-[#333] hover:bg-[#f3f3f3]"
                      >
                        <Eraser size={14} /> Wyczyść kopię {ac}
                      </button>
                    </div>
                  )}
                </section>

                {/* summary */}
                {nums.length === 1 && maxCopies > 1 && (
                  <section className="border-t border-[#eee] bg-[#fafbfd] px-4 py-3">
                    <div className="mb-2 text-[12px] font-bold text-[#333]">Podsumowanie wydruku strony {nums[0]}</div>
                    <div className="flex flex-col gap-1.5">
                      {Array.from({ length: maxCopies }, (_, c) => {
                        const info = infos[nums[0] - 1];
                        const e = effective(settings, nums[0], rules[nums[0]], c + 1);
                        return (
                          <button
                            key={c}
                            onClick={() => {
                              setSeparate(true);
                              setActiveCopy(c + 1);
                            }}
                            className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-left text-[11.5px] leading-snug text-[#444] ring-1 ring-[#e3e3e3] hover:ring-[#1473e6]"
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white" style={{ background: copyColor(c + 1) }}>
                              {c + 1}
                            </span>
                            <span>{describe(e, info.w, info.h)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                <section className="flex flex-col gap-2 border-t border-[#eee] px-4 py-3">
                  <Check checked={skipOn} onChange={(v) => patchWith({ skip: v ? true : undefined }, null)}>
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
                </section>
              </div>
            )}
          </aside>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#d4d4d4] bg-white px-5 py-3">
          <ProfileBar settings={settings} rules={rules} onApply={onApplyProfile} onMessage={setMsg} />
          {msg && <span className="text-[12px] font-semibold text-[#2d9d78]">{msg}</span>}
          <button onClick={onClose} className="ml-auto h-8 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
            Gotowe
          </button>
        </div>
      </div>
      {peek !== null &&
        (() => {
          const i = infos[peek - 1];
          if (!i) return null;
          const r = rules[i.num];
          const e = effective(settings, i.num, r);
          const maxW = Math.max(240, Math.min(window.innerWidth * 0.9, window.innerHeight * 0.78 * (i.w / i.h)));
          return (
            <div
              className="fixed inset-0 z-[230] flex flex-col items-center justify-center gap-2 bg-black/70 p-4"
              onMouseDown={(ev) => {
                ev.stopPropagation();
                setPeek(null);
              }}
            >
              <div className="flex items-center gap-3 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-[#222] shadow-lg" onMouseDown={(ev) => ev.stopPropagation()}>
                <button className="rounded-full p-1 hover:bg-[#eee] disabled:opacity-30" disabled={peek <= 1} onClick={() => setPeek(peek - 1)} aria-label="Poprzednia strona">
                  <ChevronUp size={16} className="-rotate-90" />
                </button>
                <span>
                  Strona {peek} z {total}
                  {e.skip ? " · pominięta w wydruku" : ""}
                  {e.copies > 1 ? ` · ×${e.copies}` : ""}
                </span>
                <button className="rounded-full p-1 hover:bg-[#eee] disabled:opacity-30" disabled={peek >= total} onClick={() => setPeek(peek + 1)} aria-label="Następna strona">
                  <ChevronDown size={16} className="-rotate-90" />
                </button>
                <button className="rounded-full p-1 hover:bg-[#eee]" onClick={() => setPeek(null)} aria-label="Zamknij powiększenie">
                  <X size={16} />
                </button>
              </div>
              <div className={`overflow-hidden rounded bg-white shadow-2xl ${e.skip ? "opacity-70" : ""}`} onMouseDown={(ev) => ev.stopPropagation()}>
                <PageFace key={`${peek}-${i.page.id}`} page={i.page} width={maxW} sharp />
              </div>
              <div className="text-[11.5px] text-white/80">← → zmiana strony · Esc zamyka</div>
            </div>
          );
        })()}
    </div>
  );
}
