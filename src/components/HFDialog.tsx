import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Hash, ListOrdered, X } from "lucide-react";
import { useStore } from "../store";
import type { DocState, HFSettings } from "../lib/types";
import {
  NUMBER_FORMATS,
  NUM_STYLES,
  appliesTo,
  defaultHF,
  formatDate,
  hasContent,
  stampsFor,
} from "../lib/headerFooter";
import { PageCanvas, Stamps } from "./PageFace";
import { pageDims } from "../lib/pdf";

type Zone = "header" | "footer";
type Align = "l" | "c" | "r";
type FieldKey = `${Zone}.${Align}`;

const ZONE_LABEL: Record<Zone, string> = { header: "Nagłówek", footer: "Stopka" };
const ALIGN_LABEL: Record<Align, string> = { l: "po lewej", c: "na środku", r: "po prawej" };
const ALIGN_PLACEHOLDER: Record<Align, string> = { l: "Lewy", c: "Środek", r: "Prawy" };

const inputCls =
  "h-8 w-full rounded-md border border-[#c9c9c9] bg-white px-2.5 text-[13px] text-[#222] outline-none transition-colors placeholder:text-[#aaa] focus:border-[#1473e6] focus:shadow-[0_0_0_3px_rgba(20,115,230,0.18)]";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-[#e6e6e6] px-5 py-4">
      <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.06em] text-[#6e6e6e]">{title}</h3>
      {children}
    </section>
  );
}

function Labeled({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-[12px] text-[#555] ${className}`}>
      {label}
      {children}
    </label>
  );
}

function NumField({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <div className="relative">
      <input
        type="number"
        className={`${inputCls} ${suffix ? "pr-9" : ""}`}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          onChange(Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min);
        }}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-[#8a8a8a]">
          {suffix}
        </span>
      )}
    </div>
  );
}

export function HFDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { docs, setHF } = useStore();
  const [draft, setDraft] = useState<HFSettings>(() => ({ ...doc.hf, enabled: true }));
  const [applyAll, setApplyAll] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [focusKey, setFocusKey] = useState<FieldKey>("footer.c");
  const [qpos, setQpos] = useState<FieldKey>("footer.c");
  const [qfmt, setQfmt] = useState<string>("pageof");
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

  const quickInsert = () => {
    const fmt = NUMBER_FORMATS.find((f) => f.id === qfmt);
    if (fmt) setField(qpos, fmt.tpl);
    setFocusKey(qpos);
  };

  const count = doc.pages.length;
  const pIdx = Math.min(previewIdx, Math.max(0, count - 1));
  const page = doc.pages[pIdx];
  const stamps = useMemo(
    () => (page ? stampsFor({ ...draft, enabled: true }, doc, pIdx) : []),
    [draft, doc, page, pIdx],
  );
  const inRange = page ? appliesTo(draft, pIdx, count) : false;

  const vis = page ? pageDims(page) : { w: 595, h: 842 };
  const maxW = 400;
  const maxH = 470;
  const s = Math.min(maxW / vis.w, maxH / vis.h);
  const pw = Math.round(vis.w * s);
  const ph = Math.round(vis.h * s);

  const ok = () => {
    setHF(doc.id, { ...draft, enabled: hasContent(draft) }, applyAll);
    onClose();
  };
  const clear = () => {
    setHF(doc.id, defaultHF(), applyAll);
    onClose();
  };

  const renderField = (zone: Zone) => (
    <div className="mb-3 last:mb-0">
      <div className="mb-1.5 text-[12.5px] font-semibold text-[#333]">{ZONE_LABEL[zone]}</div>
      <div className="grid grid-cols-3 gap-2">
        {(["l", "c", "r"] as Align[]).map((a) => {
          const key = `${zone}.${a}` as FieldKey;
          return (
            <input
              key={key}
              ref={(el) => {
                refs.current[key] = el;
              }}
              className={`${inputCls} ${focusKey === key ? "border-[#1473e6]" : ""}`}
              placeholder={ALIGN_PLACEHOLDER[a]}
              value={getField(key)}
              onFocus={() => setFocusKey(key)}
              onChange={(e) => setField(key, e.target.value)}
              spellCheck={false}
            />
          );
        })}
      </div>
    </div>
  );

  const chip =
    "flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] bg-white px-2.5 text-[12.5px] text-[#333] transition-colors hover:border-[#1473e6] hover:bg-[#eaf2fd] hover:text-[#0b4fa8]";

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Dodaj nagłówek i stopkę"
        className="flex h-[700px] max-h-full w-[1000px] max-w-full flex-col overflow-hidden rounded-xl bg-white shadow-[0_20px_70px_rgba(0,0,0,0.45)]"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e0e0e0] px-5">
          <div className="min-w-0">
            <div className="text-[16px] font-bold text-[#222]">Dodaj nagłówek i stopkę</div>
            <div className="truncate text-[12px] text-[#777]">{doc.name}</div>
          </div>
          <button className="flex h-8 w-8 items-center justify-center rounded-md text-[#555] hover:bg-[#eee]" onClick={onClose} title="Zamknij">
            <X size={18} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="w-[520px] shrink-0 overflow-y-auto border-r border-[#e0e0e0]">
            <Section title="Treść">
              {renderField("header")}
              {renderField("footer")}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-[#777]">
                  Wstaw w polu: <b className="text-[#333]">{ZONE_LABEL[focusKey.split(".")[0] as Zone]} {ALIGN_LABEL[focusKey.split(".")[1] as Align]}</b>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className={chip} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<1>>")}>
                  <Hash size={14} /> Numer strony
                </button>
                <button className={chip} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<N>>")}>
                  <ListOrdered size={14} /> Liczba stron
                </button>
                <button className={chip} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<data>>")}>
                  <CalendarDays size={14} /> Data
                </button>
                <button className={chip} onMouseDown={(e) => e.preventDefault()} onClick={() => insert("<<plik>>")}>
                  <FileText size={14} /> Nazwa pliku
                </button>
              </div>
            </Section>

            <Section title="Numeracja stron">
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <Labeled label="Pozycja numeru">
                  <select className={inputCls} value={qpos} onChange={(e) => setQpos(e.target.value as FieldKey)}>
                    {(["footer", "header"] as Zone[]).flatMap((z) =>
                      (["c", "r", "l"] as Align[]).map((a) => (
                        <option key={`${z}.${a}`} value={`${z}.${a}`}>
                          {ZONE_LABEL[z]} · {ALIGN_LABEL[a]}
                        </option>
                      )),
                    )}
                  </select>
                </Labeled>
                <Labeled label="Format">
                  <select className={inputCls} value={qfmt} onChange={(e) => setQfmt(e.target.value)}>
                    {NUMBER_FORMATS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <button
                  onClick={quickInsert}
                  className="h-8 rounded-md bg-[#1473e6] px-3.5 text-[12.5px] font-semibold text-white hover:bg-[#0d66d0]"
                >
                  Wstaw
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Labeled label="Styl numerów">
                  <select
                    className={inputCls}
                    value={draft.numStyle}
                    onChange={(e) => patch({ numStyle: e.target.value as HFSettings["numStyle"] })}
                  >
                    {NUM_STYLES.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label="Pierwsza strona ma nr">
                  <NumField value={draft.start} min={0} max={9999} onChange={(v) => patch({ start: Math.round(v) })} />
                </Labeled>
                <Labeled label="Format daty">
                  <select
                    className={inputCls}
                    value={draft.dateFormat}
                    onChange={(e) => patch({ dateFormat: e.target.value as HFSettings["dateFormat"] })}
                  >
                    {(["dmy", "iso", "long"] as const).map((f) => (
                      <option key={f} value={f}>
                        {formatDate(new Date(), f)}
                      </option>
                    ))}
                  </select>
                </Labeled>
              </div>
            </Section>

            <Section title="Wygląd">
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <Labeled label="Rozmiar czcionki">
                  <NumField value={draft.size} min={4} max={48} step={0.5} suffix="pt" onChange={(v) => patch({ size: v })} />
                </Labeled>
                <Labeled label="Kolor">
                  <div className="flex h-8 items-center gap-2 rounded-md border border-[#c9c9c9] bg-white px-1.5">
                    <input
                      type="color"
                      value={draft.color}
                      onChange={(e) => patch({ color: e.target.value })}
                      className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[12px] uppercase text-[#555]">{draft.color}</span>
                  </div>
                </Labeled>
                <button
                  onClick={() => patch({ bold: !draft.bold })}
                  className={`h-8 w-9 rounded-md border text-[14px] font-bold transition-colors ${
                    draft.bold ? "border-[#1473e6] bg-[#d6e6fb] text-[#0b4fa8]" : "border-[#c9c9c9] bg-white text-[#333] hover:bg-[#f3f3f3]"
                  }`}
                  title="Pogrubienie"
                >
                  B
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Labeled label="Margines górny">
                  <NumField value={draft.marginTop} min={0} max={100} step={0.5} suffix="mm" onChange={(v) => patch({ marginTop: v })} />
                </Labeled>
                <Labeled label="Margines dolny">
                  <NumField value={draft.marginBottom} min={0} max={100} step={0.5} suffix="mm" onChange={(v) => patch({ marginBottom: v })} />
                </Labeled>
                <Labeled label="Margines boczny">
                  <NumField value={draft.marginSide} min={0} max={100} step={0.5} suffix="mm" onChange={(v) => patch({ marginSide: v })} />
                </Labeled>
              </div>
            </Section>

            <Section title="Zakres stron">
              <div className="grid grid-cols-3 gap-2">
                <Labeled label="Od strony (0 = pierwsza)">
                  <NumField value={draft.rangeFrom} min={0} max={9999} onChange={(v) => patch({ rangeFrom: Math.round(v) })} />
                </Labeled>
                <Labeled label="Do strony (0 = ostatnia)">
                  <NumField value={draft.rangeTo} min={0} max={9999} onChange={(v) => patch({ rangeTo: Math.round(v) })} />
                </Labeled>
                <Labeled label="Strony">
                  <select className={inputCls} value={draft.subset} onChange={(e) => patch({ subset: e.target.value as HFSettings["subset"] })}>
                    <option value="all">Wszystkie w zakresie</option>
                    <option value="odd">Tylko nieparzyste</option>
                    <option value="even">Tylko parzyste</option>
                  </select>
                </Labeled>
              </div>
              {docs.length > 1 && (
                <label className="mt-4 flex cursor-pointer items-center gap-2 text-[12.5px] text-[#333]">
                  <input
                    type="checkbox"
                    checked={applyAll}
                    onChange={(e) => setApplyAll(e.target.checked)}
                    className="h-4 w-4 accent-[#1473e6]"
                  />
                  Zastosuj te ustawienia do wszystkich otwartych plików
                </label>
              )}
            </Section>
          </div>

          <div className="flex min-w-0 flex-1 flex-col bg-[#e4e4e4]">
            <div className="flex h-9 shrink-0 items-center justify-between px-4 text-[11px] font-bold uppercase tracking-[0.06em] text-[#6e6e6e]">
              <span>Podgląd</span>
              <span className="font-normal normal-case tracking-normal">Uwzględnia zapisywane teksty i marginesy</span>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 pb-2">
              {page ? (
                <div className="relative bg-white shadow-[0_3px_16px_rgba(0,0,0,0.3)]" style={{ width: pw, height: ph }}>
                  <PageCanvas page={page} width={pw} />
                  {inRange && <Stamps items={stamps} hf={{ ...draft, enabled: true }} scale={pw / vis.w} />}
                </div>
              ) : (
                <div className="text-[13px] text-[#777]">Dokument nie ma stron.</div>
              )}
            </div>
            <div className="flex h-12 shrink-0 items-center justify-center gap-2">
              <button
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#444] hover:bg-black/10 disabled:opacity-30"
                disabled={pIdx <= 0}
                onClick={() => setPreviewIdx(pIdx - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <span className="min-w-[110px] text-center text-[12.5px] tabular-nums text-[#444]">
                Strona {count ? pIdx + 1 : 0} z {count}
                {page && !inRange && <span className="block text-[11px] text-[#999]">poza zakresem</span>}
              </span>
              <button
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#444] hover:bg-black/10 disabled:opacity-30"
                disabled={pIdx >= count - 1}
                onClick={() => setPreviewIdx(pIdx + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex h-16 shrink-0 items-center justify-between border-t border-[#e0e0e0] bg-[#fafafa] px-5">
          <button
            onClick={clear}
            className="h-9 rounded-full px-4 text-[13px] font-semibold text-[#d7373f] hover:bg-[#fdecec]"
          >
            Usuń nagłówek i stopkę
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="h-9 rounded-full border border-[#b9b9b9] bg-white px-5 text-[13px] font-semibold text-[#333] hover:bg-[#f0f0f0]"
            >
              Anuluj
            </button>
            <button
              onClick={ok}
              className="h-9 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0]"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
