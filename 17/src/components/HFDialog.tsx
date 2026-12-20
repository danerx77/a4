import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Hash, X } from "lucide-react";
import { useStore } from "../store";
import type { DocState, HFSettings } from "../lib/types";
import {
  FONTS,
  FONT_SIZES,
  IN,
  NUMBER_FORMATS,
  NUM_STYLES,
  appliesTo,
  defaultHF,
  formatDate,
  hasContent,
  ruleCount,
  stampsFor,
} from "../lib/headerFooter";
import { PageCanvas, Stamps } from "./PageFace";
import { HFPagesDialog } from "./HFPagesDialog";
import { pageDims } from "../lib/pdf";

type Zone = "header" | "footer";
type Align = "l" | "c" | "r";
type FieldKey = `${Zone}.${Align}`;

const FIELDS: { key: FieldKey; label: string }[] = [
  { key: "header.l", label: "Tekst nagłówka z lewej" },
  { key: "header.c", label: "Środkowy tekst nagłówka" },
  { key: "header.r", label: "Tekst nagłówka z prawej" },
  { key: "footer.l", label: "Tekst stopki z lewej" },
  { key: "footer.c", label: "Środkowy tekst stopki" },
  { key: "footer.r", label: "Tekst stopki z prawej" },
];

/* ------------------------------ saved presets ------------------------------ */

type PresetData = Omit<HFSettings, "enabled">;
interface Preset {
  name: string;
  data: PresetData;
}
const STORE_KEY = "pdfforge.hf.presets";

function loadPresets(): Preset[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p) => p && typeof p.name === "string" && p.data)
      .map((p) => ({ name: p.name, data: { ...stripEnabled(defaultHF()), ...p.data } }));
  } catch {
    return [];
  }
}
function persistPresets(list: Preset[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable – presets live only for this session */
  }
}
function stripEnabled(h: HFSettings): PresetData {
  const { enabled: _e, pageRules: _p, ...rest } = h;
  void _e;
  void _p;
  return rest;
}

/** Exchange file: { type, version, presets: [{ name, data }] } – also accepts a single preset or a bare array. */
const FILE_TYPE = "pdfforge-header-footer";

function downloadJson(name: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, "_") || "naglowek-stopka"}.hfsettings.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function parsePresetFile(text: string): Preset[] | null {
  try {
    const raw = JSON.parse(text);
    const arr: unknown[] = Array.isArray(raw) ? raw : Array.isArray(raw?.presets) ? raw.presets : raw?.data ? [raw] : [];
    const out: Preset[] = [];
    for (const it of arr as { name?: unknown; data?: Partial<HFSettings> }[]) {
      if (!it || typeof it.name !== "string" || !it.name.trim() || !it.data || typeof it.data !== "object") continue;
      out.push({ name: it.name.trim(), data: { ...stripEnabled(defaultHF()), ...stripEnabled(it.data as HFSettings) } });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/* ---------------------------------- ui bits --------------------------------- */

const inputCls =
  "h-[26px] w-full rounded-[3px] border border-[#8e8f8f] bg-white px-1.5 text-[13px] text-[#111] outline-none focus:border-[#0067c0] focus:shadow-[0_0_0_1px_#0067c0] disabled:bg-[#ececec]";
const btnCls =
  "h-[26px] rounded-[3px] border border-[#adadad] bg-[#e1e1e1] px-4 text-[13px] text-[#111] hover:border-[#0078d7] hover:bg-[#e5f1fb] disabled:border-[#bfbfbf] disabled:bg-[#cccccc]/60 disabled:text-[#888] disabled:hover:bg-[#cccccc]/60";
const linkCls = "cursor-pointer text-[13px] text-[#0000ee] underline hover:text-[#551a8b]";

function Group({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={`rounded-[3px] border border-[#d5d5d5] px-4 pb-4 pt-1 ${className}`}>
      <legend className="px-1 text-[13px] text-[#111]">{title}</legend>
      {children}
    </fieldset>
  );
}

function NumInput({
  value,
  onChange,
  min = 0,
  max = 9999,
  step = 1,
  className = "",
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      className={`${inputCls} ${className}`}
      value={Number.isFinite(value) ? value : ""}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        onChange(Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min);
      }}
    />
  );
}

function MiniModal({
  title,
  onClose,
  onOk,
  okLabel = "OK",
  children,
}: {
  title: string;
  onClose: () => void;
  onOk?: () => void;
  okLabel?: string;
  children: ReactNode;
}) {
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
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-label={title} className="w-[460px] max-w-full rounded-md border border-[#9a9a9a] bg-[#f0f0f0] shadow-[0_12px_40px_rgba(0,0,0,0.4)]">
        <div className="flex h-9 items-center justify-between border-b border-[#d0d0d0] bg-white px-4">
          <div className="text-[13px] font-semibold text-[#111]">{title}</div>
          <button className="flex h-6 w-6 items-center justify-center rounded hover:bg-[#e5e5e5]" onClick={onClose} title="Zamknij">
            <X size={14} />
          </button>
        </div>
        <div className="space-y-3 px-4 py-4 text-[13px] text-[#111]">{children}</div>
        <div className="flex justify-end gap-2 px-4 pb-4">
          <button className={btnCls} onClick={onOk ?? onClose}>
            {okLabel}
          </button>
          {onOk && (
            <button className={btnCls} onClick={onClose}>
              Anuluj
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid grid-cols-[190px_1fr] items-center gap-3">
    <span>{label}</span>
    {children}
  </label>
);

/* -------------------------------- main dialog ------------------------------- */

export function HFDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { docs, setHF } = useStore();
  const [draft, setDraft] = useState<HFSettings>(() => ({ ...doc.hf, enabled: true }));
  const [applyAll, setApplyAll] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [focusKey, setFocusKey] = useState<FieldKey>("footer.c");
  const [sub, setSub] = useState<null | "look" | "format" | "range" | "save">(null);
  const [presets, setPresets] = useState<Preset[]>(loadPresets);
  const [selected, setSelected] = useState("");
  const [saveName, setSaveName] = useState("");
  const [qfmt, setQfmt] = useState<string>("pageof");
  const [viewMode, setViewMode] = useState<"full" | "edges">("edges");
  const [zoomPct, setZoomPct] = useState(100);
  const [fileMsg, setFileMsg] = useState("");
  const [pagesOpen, setPagesOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const refs = useRef<Partial<Record<FieldKey, HTMLInputElement | null>>>({});

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const patch = (p: Partial<HFSettings>) => setDraft((d) => ({ ...d, ...p }));
  const getField = (k: FieldKey) => {
    const [z, a] = k.split(".") as [Zone, Align];
    return draft[z][a];
  };
  const setField = (k: FieldKey, v: string) => {
    const [z, a] = k.split(".") as [Zone, Align];
    setDraft((d) => ({ ...d, [z]: { ...d[z], [a]: v } }));
  };

  const insert = (tpl: string) => {
    const el = refs.current[focusKey];
    const val = getField(focusKey);
    const s = el?.selectionStart ?? val.length;
    const e = el?.selectionEnd ?? val.length;
    setField(focusKey, val.slice(0, s) + tpl + val.slice(e));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(s + tpl.length, s + tpl.length);
    });
  };

  /* presets */
  const choosePreset = (name: string) => {
    setSelected(name);
    const p = presets.find((x) => x.name === name);
    if (p) setDraft((d) => ({ ...p.data, enabled: true, pageRules: d.pageRules }));
  };
  const savePreset = () => {
    const name = saveName.trim();
    if (!name) return;
    const next = [...presets.filter((p) => p.name !== name), { name, data: stripEnabled(draft) }].sort((a, b) =>
      a.name.localeCompare(b.name, "pl"),
    );
    setPresets(next);
    persistPresets(next);
    setSelected(name);
    setSub(null);
  };
  const deletePreset = () => {
    const next = presets.filter((p) => p.name !== selected);
    setPresets(next);
    persistPresets(next);
    setSelected("");
  };

  const exportOne = () => {
    const cur = presets.find((p) => p.name === selected);
    const entry = cur ?? { name: "Bieżące ustawienia", data: stripEnabled(draft) };
    downloadJson(entry.name, { type: FILE_TYPE, version: 1, presets: [entry] });
    setFileMsg(`Wyeksportowano „${entry.name}”.`);
  };
  const exportAll = () => {
    downloadJson("naglowek-stopka-wszystkie", { type: FILE_TYPE, version: 1, presets: presets });
    setFileMsg(`Wyeksportowano ustawienia: ${presets.length}.`);
  };
  const importFile = async (f: File) => {
    const list = parsePresetFile(await f.text());
    if (!list) {
      setFileMsg("To nie jest poprawny plik ustawień nagłówka i stopki.");
      return;
    }
    const names = new Set(list.map((p) => p.name));
    const next = [...presets.filter((p) => !names.has(p.name)), ...list].sort((a, b) => a.name.localeCompare(b.name, "pl"));
    setPresets(next);
    persistPresets(next);
    setSelected(list[0].name);
    setDraft({ ...list[0].data, enabled: true });
    setFileMsg(list.length === 1 ? `Zaimportowano „${list[0].name}”.` : `Zaimportowano ustawienia: ${list.length}.`);
  };
  useEffect(() => {
    if (!fileMsg) return;
    const t = window.setTimeout(() => setFileMsg(""), 4000);
    return () => window.clearTimeout(t);
  }, [fileMsg]);

  /* preview */
  const count = doc.pages.length;
  const pIdx = Math.min(previewIdx, Math.max(0, count - 1));
  const page = doc.pages[pIdx];
  const stamps = useMemo(
    () => (page ? stampsFor({ ...draft, enabled: true }, doc, pIdx) : []),
    [draft, doc, page, pIdx],
  );
  const inRange = page ? appliesTo(draft, pIdx, count) : false;

  const vis = page ? pageDims(page) : { w: 595, h: 842 };
  // "full" shows the whole page (fitted to a comfortable height), "edges" only the strips with the header and the footer
  const basePw = viewMode === "full" ? Math.min(640, Math.round((560 * vis.w) / vis.h)) : 560;
  const pw = Math.round((basePw * zoomPct) / 100);
  const scale = pw / vis.w;
  const ph = Math.round(vis.h * scale);
  const topH = Math.min(ph / 2, Math.max(96, Math.round((draft.marginTop * IN + draft.size + 34) * scale)));
  const botH = Math.min(ph / 2, Math.max(96, Math.round((draft.marginBottom * IN + draft.size + 34) * scale)));

  const ok = () => {
    setHF(doc.id, { ...draft, enabled: hasContent(draft) }, applyAll);
    onClose();
  };
  const clear = () => {
    setHF(doc.id, defaultHF(), applyAll);
    onClose();
  };

  const pageLayer = (
    <div className="relative bg-white" style={{ width: pw, height: ph }}>
      {page && <PageCanvas page={page} width={pw} />}
      {page && inRange && <Stamps items={stamps} hf={{ ...draft, enabled: true }} scale={scale} />}
      {/* margin guides */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-x-0 border-t border-dashed border-[#7a7a7a]" style={{ top: draft.marginTop * IN * scale }} />
        <div className="absolute inset-x-0 border-t border-dashed border-[#7a7a7a]" style={{ bottom: draft.marginBottom * IN * scale }} />
        <div className="absolute inset-y-0 border-l border-dashed border-[#1a6fe0]" style={{ left: draft.marginLeft * IN * scale }} />
        <div className="absolute inset-y-0 border-l border-dashed border-[#1a6fe0]" style={{ right: draft.marginRight * IN * scale }} />
      </div>
    </div>
  );

  const zigzag = (
    <svg width="100%" height="6" className="block" aria-hidden>
      <defs>
        <pattern id="hf-zz" width="8" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6 L4 1 L8 6" fill="none" stroke="#444" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="6" fill="url(#hf-zz)" />
    </svg>
  );

  const sizes = FONT_SIZES.includes(draft.size) ? FONT_SIZES : [...FONT_SIZES, draft.size].sort((a, b) => a - b);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Dodaj nagłówek i stopkę"
        className="flex max-h-full w-[960px] max-w-full flex-col overflow-hidden rounded-md border border-[#8a8a8a] bg-[#f0f0f0] shadow-[0_20px_70px_rgba(0,0,0,0.5)]"
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#d0d0d0] bg-white px-4">
          <div className="min-w-0">
            <span className="text-[14px] font-semibold text-[#111]">Dodaj nagłówek i stopkę</span>
            <span className="ml-3 truncate text-[12px] text-[#777]">{doc.name}</span>
          </div>
          <button className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#e5e5e5]" onClick={onClose} title="Zamknij">
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[13px] text-[#111]">
          {/* saved settings */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>Zapisane ustawienia:</span>
            <select className={`${inputCls} !w-[170px]`} value={selected} onChange={(e) => choosePreset(e.target.value)}>
              <option value="">[Nie określono]</option>
              {presets.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className={`${btnCls} !w-[84px] !px-0`} disabled={!selected} onClick={deletePreset}>
              Usuń
            </button>
            <button
              className={btnCls}
              onClick={() => {
                setSaveName(selected);
                setSub("save");
              }}
            >
              Zapisz ustawienia…
            </button>
            <button className={btnCls} onClick={() => importRef.current?.click()} title="Wczytaj zapisane ustawienia z pliku">
              Importuj…
            </button>
            <button className={btnCls} onClick={exportOne} title={selected ? `Zapisz „${selected}” do pliku` : "Zapisz bieżące ustawienia do pliku"}>
              Eksportuj…
            </button>
            <button className={btnCls} onClick={exportAll} disabled={!presets.length} title="Zapisz wszystkie zapisane ustawienia do jednego pliku">
              Eksportuj wszystkie
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void importFile(f);
              }}
            />
          </div>
          {fileMsg && <div className="mt-1.5 text-[12px] font-semibold text-[#1a7f37]">{fileMsg}</div>}

          {/* font + margins */}
          <div className="mt-3 grid grid-cols-[1fr_300px] gap-6">
            <div>
              <Group title="Czcionka">
                <div className="flex items-center gap-3">
                  <span>Nazwa:</span>
                  <select className={`${inputCls} !w-[260px]`} value={draft.font} onChange={(e) => patch({ font: e.target.value as HFSettings["font"] })}>
                    {FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <span className="ml-auto">Rozmiar:</span>
                  <select className={`${inputCls} !w-[84px]`} value={draft.size} onChange={(e) => patch({ size: Number(e.target.value) })}>
                    {sizes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    title="Podkreślenie"
                    onClick={() => patch({ underline: !draft.underline })}
                    className={`flex h-[26px] w-[26px] items-center justify-center rounded-[3px] border text-[15px] font-bold underline ${
                      draft.underline ? "border-[#0067c0] bg-[#cce4f7]" : "border-transparent hover:border-[#adadad] hover:bg-[#e5e5e5]"
                    }`}
                  >
                    U
                  </button>
                  <label className="relative block h-[22px] w-[22px] cursor-pointer border border-[#333]" title="Kolor tekstu" style={{ background: draft.color }}>
                    <input
                      type="color"
                      value={draft.color}
                      onChange={(e) => patch({ color: e.target.value })}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </Group>
              <button className={`${linkCls} mt-3 block`} onClick={() => setSub("look")}>
                Opcje wyglądu…
              </button>
            </div>

            <Group title="Marginesy (cale)">
              <div className="grid grid-cols-[auto_72px_auto_72px] items-center gap-x-3 gap-y-3">
                <span className="text-right">U góry:</span>
                <NumInput value={draft.marginTop} max={10} step={0.1} onChange={(v) => patch({ marginTop: v })} />
                <span className="text-right">U dołu:</span>
                <NumInput value={draft.marginBottom} max={10} step={0.1} onChange={(v) => patch({ marginBottom: v })} />
                <span className="text-right">Z lewej:</span>
                <NumInput value={draft.marginLeft} max={10} step={0.1} onChange={(v) => patch({ marginLeft: v })} />
                <span className="text-right">Z prawej:</span>
                <NumInput value={draft.marginRight} max={10} step={0.1} onChange={(v) => patch({ marginRight: v })} />
              </div>
            </Group>
          </div>

          {/* six text fields */}
          <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="flex flex-col gap-1.5">
                {f.label}
                <input
                  ref={(el) => {
                    refs.current[f.key] = el;
                  }}
                  className={`${inputCls} !h-[32px] ${focusKey === f.key ? "border-[#0067c0]" : ""}`}
                  value={getField(f.key)}
                  onFocus={() => setFocusKey(f.key)}
                  onChange={(e) => setField(f.key, e.target.value)}
                  spellCheck={false}
                />
              </label>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-3 items-center gap-4">
            <div className="pl-[10px]">
              <button className={btnCls} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<1>>")}>
                Wstaw numer strony
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-center">
              <button className={btnCls} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<data>>")}>
                Wstaw datę
              </button>
              <button className={`${btnCls} !w-auto gap-1.5 !px-3`} onClick={() => setPagesOpen(true)} title="Ustaw numerację osobno dla każdej strony – własny numer, styl, format, położenie lub brak numeru">
                <Hash size={14} className="mr-1.5 inline" />
                Numeracja strona po stronie…{ruleCount(draft) > 0 ? ` (${ruleCount(draft)})` : ""}
              </button>
            </div>
            <div className="text-right">
              <button className={linkCls} onClick={() => setSub("format")}>
                Format daty i numeru strony…
              </button>
            </div>
          </div>

          {/* preview */}
          <div className="mt-5 border-t border-[#d5d5d5] pt-3">
            <div className="text-[13px] font-semibold">Podgląd</div>
            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span>Podgląd strony</span>
                <NumInput
                  className="!w-[64px]"
                  value={count ? pIdx + 1 : 0}
                  min={count ? 1 : 0}
                  max={Math.max(1, count)}
                  onChange={(v) => setPreviewIdx(Math.max(0, Math.round(v) - 1))}
                />
                <span>z {count}</span>
                {page && !inRange && <span className="ml-2 text-[12px] text-[#a05a00]">(poza zakresem stron)</span>}
              </div>
              <button className={linkCls} onClick={() => setSub("range")}>
                Opcje zakresu stron…
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-2">
                <span>Widok:</span>
                <div className="inline-flex overflow-hidden rounded-[3px] border border-[#adadad]">
                  {(
                    [
                      ["edges", "Góra i dół"],
                      ["full", "Cała strona"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      onClick={() => setViewMode(v)}
                      className={`h-[26px] px-3 text-[13px] ${viewMode === v ? "bg-[#0067c0] text-white" : "bg-[#e1e1e1] text-[#111] hover:bg-[#e5f1fb]"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span>Skala podglądu:</span>
                <button className={`${btnCls} !w-[26px] !px-0`} onClick={() => setZoomPct((z) => Math.max(50, z - 25))} aria-label="Oddal" title="Oddal">
                  −
                </button>
                <input type="range" min={50} max={250} step={5} value={zoomPct} onChange={(e) => setZoomPct(Number(e.target.value))} className="w-32 accent-[#0067c0]" aria-label="Skala podglądu" />
                <button className={`${btnCls} !w-[26px] !px-0`} onClick={() => setZoomPct((z) => Math.min(250, z + 25))} aria-label="Przybliż" title="Przybliż">
                  +
                </button>
                <span className="w-10 tabular-nums">{zoomPct}%</span>
                <button className={`${btnCls} !px-2`} onClick={() => setZoomPct(100)}>
                  100%
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-auto bg-[#e4e4e4] p-3" style={{ maxHeight: "72vh" }}>
              {page ? (
                <div className="mx-auto w-fit border border-black bg-white shadow-[0_1px_6px_rgba(0,0,0,0.25)]">
                  {viewMode === "full" ? (
                    pageLayer
                  ) : (
                    <>
                      <div className="relative overflow-hidden" style={{ width: pw, height: topH }}>
                        {pageLayer}
                      </div>
                      {zigzag}
                      <div className="h-3 bg-white" />
                      {zigzag}
                      <div className="relative overflow-hidden" style={{ width: pw, height: botH }}>
                        <div className="absolute left-0" style={{ top: botH - ph }}>
                          {pageLayer}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="py-10 text-center text-[#777]">Dokument nie ma stron.</div>
              )}
            </div>
          </div>
        </div>

        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-t border-[#d0d0d0] bg-[#f0f0f0] px-4">
          <div className="flex items-center gap-4">
            <button className={btnCls} onClick={clear}>
              Usuń nagłówek i stopkę
            </button>
            {docs.length > 1 && (
              <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                <input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} className="h-4 w-4 accent-[#0067c0]" />
                Zastosuj do wszystkich otwartych plików
              </label>
            )}
          </div>
          <div className="flex gap-2">
            <button className={`${btnCls} !w-[96px] !px-0 !border-[#0067c0] !bg-[#0067c0] !text-white hover:!bg-[#005aa9]`} onClick={ok}>
              OK
            </button>
            <button className={`${btnCls} !w-[96px] !px-0`} onClick={onClose}>
              Anuluj
            </button>
          </div>
        </div>
      </div>

      {sub === "look" && (
        <MiniModal title="Opcje wyglądu" onClose={() => setSub(null)}>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-[#0067c0]" checked={draft.bold} onChange={(e) => patch({ bold: e.target.checked })} />
            Pogrubienie
          </label>
          <Row label="Krycie tekstu:">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(draft.opacity * 100)}
                onChange={(e) => patch({ opacity: Number(e.target.value) / 100 })}
                className="w-full accent-[#0067c0]"
              />
              <span className="w-10 text-right tabular-nums">{Math.round(draft.opacity * 100)}%</span>
            </div>
          </Row>
        </MiniModal>
      )}

      {sub === "format" && (
        <MiniModal title="Format daty i numeru strony" onClose={() => setSub(null)}>
          <Row label="Styl numerów:">
            <select className={inputCls} value={draft.numStyle} onChange={(e) => patch({ numStyle: e.target.value as HFSettings["numStyle"] })}>
              {NUM_STYLES.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Pierwsza strona ma numer:">
            <NumInput value={draft.start} max={9999} onChange={(v) => patch({ start: Math.round(v) })} />
          </Row>
          <Row label="Format daty:">
            <select className={inputCls} value={draft.dateFormat} onChange={(e) => patch({ dateFormat: e.target.value as HFSettings["dateFormat"] })}>
              {(["dmy", "iso", "long"] as const).map((f) => (
                <option key={f} value={f}>
                  {formatDate(new Date(), f)}
                </option>
              ))}
            </select>
          </Row>
          <div className="border-t border-[#d5d5d5] pt-3">
            <Row label="Wstaw w zaznaczonym polu:">
              <div className="flex gap-2">
                <select className={inputCls} value={qfmt} onChange={(e) => setQfmt(e.target.value)}>
                  {NUMBER_FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <button
                  className={btnCls}
                  onClick={() => {
                    const f = NUMBER_FORMATS.find((x) => x.id === qfmt);
                    if (f) insert(f.tpl);
                    setSub(null);
                  }}
                >
                  Wstaw
                </button>
              </div>
            </Row>
            <p className="mt-3 text-[12px] leading-relaxed text-[#555]">
              Znaczniki w tekście: <code>&lt;&lt;1&gt;&gt;</code> – numer strony, <code>&lt;&lt;N&gt;&gt;</code> – liczba stron,{" "}
              <code>&lt;&lt;data&gt;&gt;</code> – data, <code>&lt;&lt;plik&gt;&gt;</code> – nazwa pliku.
            </p>
          </div>
        </MiniModal>
      )}

      {sub === "range" && (
        <MiniModal title="Opcje zakresu stron" onClose={() => setSub(null)}>
          <Row label="Od strony (0 = pierwsza):">
            <NumInput value={draft.rangeFrom} onChange={(v) => patch({ rangeFrom: Math.round(v) })} />
          </Row>
          <Row label="Do strony (0 = ostatnia):">
            <NumInput value={draft.rangeTo} onChange={(v) => patch({ rangeTo: Math.round(v) })} />
          </Row>
          <Row label="Strony:">
            <select className={inputCls} value={draft.subset} onChange={(e) => patch({ subset: e.target.value as HFSettings["subset"] })}>
              <option value="all">Wszystkie w zakresie</option>
              <option value="odd">Tylko nieparzyste</option>
              <option value="even">Tylko parzyste</option>
            </select>
          </Row>
        </MiniModal>
      )}

      {sub === "save" && (
        <MiniModal title="Zapisz ustawienia" onClose={() => setSub(null)} onOk={savePreset} okLabel="Zapisz">
          <Row label="Nazwa ustawienia:">
            <input
              autoFocus
              className={inputCls}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && savePreset()}
            />
          </Row>
        </MiniModal>
      )}
      {pagesOpen && <HFPagesDialog doc={doc} draft={draft} onChange={(pageRules) => patch({ pageRules })} onClose={() => setPagesOpen(false)} />}
    </div>
  );
}
