import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarCheck2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  FileSignature,
  List,
  MousePointer2,
  MousePointerClick,
  Send,
  TextCursorInput,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { Modal } from "./AppDialogs";
import { useStore } from "../store";
import type { DocState, FormFieldDef, FormFieldType } from "../lib/types";
import { renderPageTo, uid } from "../lib/pdf";
import { buildPdf, downloadBytes } from "../lib/export";
import { registerUiFonts } from "../lib/pdfText";
import { downloadBlob } from "../lib/tools";
import { inputCls, selectCls, Check } from "./printUi";
import {
  loadForms,
  newFormId,
  readFieldNames,
  readResponse,
  removeForm,
  responsesCsv,
  saveForms,
  stampFormId,
  subscribeForms,
  upsertForm,
  type TrackedForm,
} from "../lib/formTracker";

const TYPES: { id: FormFieldType; label: string; icon: typeof Type; w: number; h: number }[] = [
  { id: "text", label: "Pole tekstowe", icon: TextCursorInput, w: 150, h: 22 },
  { id: "checkbox", label: "Pole wyboru", icon: CheckSquare, w: 16, h: 16 },
  { id: "radio", label: "Przycisk opcji", icon: Circle, w: 16, h: 16 },
  { id: "dropdown", label: "Lista rozwijana", icon: ChevronDown, w: 150, h: 22 },
  { id: "list", label: "Pole listy", icon: List, w: 150, h: 64 },
  { id: "button", label: "Przycisk", icon: MousePointerClick, w: 100, h: 26 },
  { id: "signature", label: "Pole podpisu", icon: FileSignature, w: 180, h: 48 },
];

const LABEL: Record<FormFieldType, string> = Object.fromEntries(TYPES.map((t) => [t.id, t.label])) as Record<FormFieldType, string>;
const WIDTH = 620;

function nextName(all: FormFieldDef[], type: FormFieldType): string {
  const base = { text: "Tekst", checkbox: "Wybor", radio: "Grupa", dropdown: "Lista", list: "Pole_listy", button: "Przycisk", signature: "Podpis" }[type];
  let i = 1;
  while (all.some((f) => f.name === `${base}${i}`)) i++;
  return `${base}${i}`;
}

/** Edytor formularzy – rysowanie pól (tekst, pola wyboru, przyciski opcji, listy, przyciski, podpis) na stronach dokumentu */
export function FormEditorDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { setPageObjects, notify, ui } = useStore();
  const [pageNo, setPageNo] = useState(() => Math.max(0, Math.min(doc.pages.length - 1, ui.page)));
  const [fields, setFields] = useState<Record<string, FormFieldDef[]>>(() => Object.fromEntries(doc.pages.map((p) => [p.id, p.fields ?? []])));
  const [tool, setTool] = useState<FormFieldType | "select">("select");
  const [sel, setSel] = useState<string | null>(null);
  const page = doc.pages[pageNo];
  const scale = WIDTH / page.w;
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const list = fields[page.id] ?? [];
  const all = Object.values(fields).flat();
  const cur = list.find((f) => f.id === sel) ?? null;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (!page.src) {
      c.width = WIDTH;
      c.height = Math.round(page.h * scale);
      const g = c.getContext("2d");
      if (g) {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
      }
      return;
    }
    const h = renderPageTo(page.src, page.index, 0, WIDTH, Math.min(2, window.devicePixelRatio || 1), c);
    h.promise.catch(() => undefined);
    return () => h.cancel();
  }, [page.id, page.src, page.index, scale, page.h]);

  const setList = (next: FormFieldDef[]) => setFields((m) => ({ ...m, [page.id]: next }));
  const patch = (id: string, p: Partial<FormFieldDef>) => setList(list.map((f) => (f.id === id ? { ...f, ...p } : f)));

  const drag = useRef<{ mode: "new" | "move" | "resize"; id: string; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number } | null>(null);
  const pt = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };

  const onDown = (e: React.PointerEvent) => {
    if (tool === "select") {
      setSel(null);
      return;
    }
    const p = pt(e);
    const def = TYPES.find((t) => t.id === tool)!;
    const f: FormFieldDef = {
      id: uid("ff"),
      type: tool,
      name: nextName(all, tool),
      x: Math.max(0, p.x),
      y: Math.max(0, p.y),
      w: 4,
      h: 4,
      border: true,
      fontSize: 0,
      ...(tool === "dropdown" || tool === "list" ? { options: ["Opcja 1", "Opcja 2", "Opcja 3"] } : {}),
      ...(tool === "button" ? { caption: "Wyślij", action: "none" as const } : {}),
      ...(tool === "radio" ? { exportValue: "Opcja1" } : {}),
    };
    setList([...list, f]);
    setSel(f.id);
    drag.current = { mode: "new", id: f.id, sx: p.x, sy: p.y, ox: f.x, oy: f.y, ow: def.w, oh: def.h };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const startMove = (e: React.PointerEvent, f: FormFieldDef, mode: "move" | "resize") => {
    e.stopPropagation();
    setSel(f.id);
    if (tool !== "select") return;
    const p = pt(e);
    drag.current = { mode, id: f.id, sx: p.x, sy: p.y, ox: f.x, oy: f.y, ow: f.w, oh: f.h };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = pt(e);
    const dx = p.x - d.sx;
    const dy = p.y - d.sy;
    if (d.mode === "new") patch(d.id, { w: Math.max(4, Math.abs(dx)), h: Math.max(4, Math.abs(dy)), x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y) });
    else if (d.mode === "move") patch(d.id, { x: Math.max(0, Math.min(page.w - d.ow, d.ox + dx)), y: Math.max(0, Math.min(page.h - d.oh, d.oy + dy)) });
    else patch(d.id, { w: Math.max(8, d.ow + dx), h: Math.max(8, d.oh + dy) });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.mode !== "new") return;
    const f = (fields[page.id] ?? []).find((x) => x.id === d.id);
    if (f && f.w < 10 && f.h < 10) patch(d.id, { w: d.ow, h: d.oh }); // samo kliknięcie = pole o domyślnym rozmiarze
    setTool("select");
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && sel && !(e.target as HTMLElement).closest("input,textarea,select")) {
        setFields((m) => ({ ...m, [page.id]: (m[page.id] ?? []).filter((f) => f.id !== sel) }));
        setSel(null);
      }
      e.stopPropagation();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [sel, page.id]);

  const save = () => {
    let n = 0;
    for (const p of doc.pages) {
      const next = fields[p.id] ?? [];
      if (JSON.stringify(next) !== JSON.stringify(p.fields ?? [])) setPageObjects(doc.id, p.id, { fields: next }, "Edytor formularzy");
      n += next.length;
    }
    notify(n ? `Zapisano pola formularza: ${n}. Zapisz plik, aby trafiły do PDF.` : "Brak pól formularza.");
    onClose();
  };

  const prop = "grid grid-cols-[110px_1fr] items-center gap-2 text-[12px] text-[#444]";
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-3" onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex h-[94vh] w-[min(1240px,98vw)] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-[#ddd] px-4">
          <TextCursorInput size={18} className="text-[#1473e6]" />
          <b className="text-[15px]">Edytor formularzy</b>
          <span className="text-[12px] text-[#777]">
            {doc.name} · pól: {all.length}
          </span>
          <button onClick={onClose} className="ml-auto rounded p-1.5 hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="w-[190px] shrink-0 space-y-1 overflow-y-auto border-r border-[#e3e3e3] bg-[#f7f8fa] p-2.5">
            <div className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#777]">Dodaj pole</div>
            <button onClick={() => setTool("select")} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${tool === "select" ? "bg-[#e1ecfb] text-[#0b4fa8]" : "hover:bg-[#eaeaea]"}`}>
              <MousePointer2 size={15} /> Zaznacz / przesuń
            </button>
            {TYPES.map((t) => (
              <button key={t.id} onClick={() => setTool(t.id)} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${tool === t.id ? "bg-[#e1ecfb] text-[#0b4fa8]" : "hover:bg-[#eaeaea]"}`}>
                <t.icon size={15} /> {t.label}
              </button>
            ))}
            <p className="px-1 pt-2 text-[11.5px] leading-snug text-[#666]">
              Wybierz rodzaj pola i przeciągnij prostokąt na stronie (lub kliknij). Pola przesuwasz myszą, rozmiar zmieniasz uchwytem w rogu, Delete usuwa.
            </p>
            <div className="px-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-[#777]">Pola na stronie</div>
            {list.map((f) => (
              <button key={f.id} onClick={() => { setSel(f.id); setTool("select"); }} className={`block w-full truncate rounded px-2 py-1 text-left text-[12px] ${sel === f.id ? "bg-[#e1ecfb]" : "hover:bg-[#eaeaea]"}`}>
                {f.name} <span className="text-[#888]">· {LABEL[f.type]}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1 overflow-auto bg-[#e9ebee] p-4">
            <div className="mb-2 flex items-center justify-center gap-2 text-[12.5px]">
              <button disabled={pageNo === 0} onClick={() => { setPageNo(pageNo - 1); setSel(null); }} className="rounded p-1 hover:bg-white disabled:opacity-30">
                <ChevronLeft size={16} />
              </button>
              Strona {pageNo + 1} z {doc.pages.length}
              <button disabled={pageNo >= doc.pages.length - 1} onClick={() => { setPageNo(pageNo + 1); setSel(null); }} className="rounded p-1 hover:bg-white disabled:opacity-30">
                <ChevronRight size={16} />
              </button>
            </div>
            <div
              ref={area}
              className="relative mx-auto select-none bg-white shadow-lg"
              style={{ width: WIDTH, height: Math.round(page.h * scale), cursor: tool === "select" ? "default" : "crosshair", touchAction: "none" }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
            >
              <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full" />
              {list.map((f) => (
                <div
                  key={f.id}
                  onPointerDown={(e) => startMove(e, f, "move")}
                  className={`absolute flex items-center overflow-hidden text-[11px] ${sel === f.id ? "outline outline-2 outline-[#1473e6]" : ""}`}
                  style={{
                    left: f.x * scale,
                    top: f.y * scale,
                    width: f.w * scale,
                    height: f.h * scale,
                    background: f.fill === "none" ? "transparent" : "rgba(214,228,255,0.75)",
                    border: f.border === false ? "none" : "1px solid #1f3a93",
                    borderRadius: f.type === "radio" ? "50%" : 0,
                    cursor: tool === "select" ? "move" : "crosshair",
                  }}
                  title={`${f.name} (${LABEL[f.type]})`}
                >
                  <span className="truncate px-1 text-[#1f3a93]">{f.type === "button" ? f.caption : f.type === "checkbox" || f.type === "radio" ? "" : f.type === "signature" ? "✎ Podpis" : f.value || f.name}</span>
                  {sel === f.id && <span onPointerDown={(e) => startMove(e, f, "resize")} className="absolute bottom-0 right-0 h-2.5 w-2.5 cursor-nwse-resize bg-[#1473e6]" />}
                </div>
              ))}
            </div>
          </div>
          <div className="w-[270px] shrink-0 overflow-y-auto border-l border-[#e3e3e3] p-3">
            {!cur ? (
              <div className="pt-8 text-center text-[12.5px] text-[#777]">Zaznacz pole, aby zmienić jego właściwości.</div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <b className="text-[13px]">{LABEL[cur.type]}</b>
                  <button onClick={() => { setList(list.filter((f) => f.id !== cur.id)); setSel(null); }} className="rounded p-1 text-[#c62828] hover:bg-[#fde8e8]" title="Usuń pole">
                    <Trash2 size={14} />
                  </button>
                </div>
                <label className={prop}>
                  {cur.type === "radio" ? "Grupa" : "Nazwa pola"}
                  <input className={inputCls} value={cur.name} onChange={(e) => patch(cur.id, { name: e.target.value.replace(/[.\s]+/g, "_") })} />
                </label>
                <label className={prop}>
                  Podpowiedź
                  <input className={inputCls} value={cur.tooltip ?? ""} onChange={(e) => patch(cur.id, { tooltip: e.target.value })} />
                </label>
                {cur.type === "text" && (
                  <>
                    <label className={prop}>
                      Wartość domyślna
                      <input className={inputCls} value={cur.value ?? ""} onChange={(e) => patch(cur.id, { value: e.target.value })} />
                    </label>
                    <label className={prop}>
                      Maks. znaków
                      <input type="number" min={0} className={inputCls} value={cur.maxLen ?? 0} onChange={(e) => patch(cur.id, { maxLen: Number(e.target.value) })} />
                    </label>
                    <Check checked={!!cur.multiline} onChange={(v) => patch(cur.id, { multiline: v })}>Wiele wierszy</Check>
                    <Check checked={!!cur.password} onChange={(v) => patch(cur.id, { password: v })}>Hasło (ukryte znaki)</Check>
                  </>
                )}
                {(cur.type === "checkbox" || cur.type === "radio") && <Check checked={!!cur.checked} onChange={(v) => patch(cur.id, { checked: v })}>Domyślnie zaznaczone</Check>}
                {cur.type === "radio" && (
                  <label className={prop}>
                    Wartość opcji
                    <input className={inputCls} value={cur.exportValue ?? ""} onChange={(e) => patch(cur.id, { exportValue: e.target.value })} />
                  </label>
                )}
                {(cur.type === "dropdown" || cur.type === "list") && (
                  <label className="block text-[12px] text-[#444]">
                    Opcje (jedna w wierszu)
                    <textarea className={`${inputCls} mt-1 h-24 w-full py-1`} value={(cur.options ?? []).join("\n")} onChange={(e) => patch(cur.id, { options: e.target.value.split("\n").filter((x) => x.trim()) })} />
                  </label>
                )}
                {cur.type === "button" && (
                  <>
                    <label className={prop}>
                      Napis
                      <input className={inputCls} value={cur.caption ?? ""} onChange={(e) => patch(cur.id, { caption: e.target.value })} />
                    </label>
                    <label className={prop}>
                      Działanie
                      <select className={selectCls} value={cur.action ?? "none"} onChange={(e) => patch(cur.id, { action: e.target.value as FormFieldDef["action"] })}>
                        <option value="none">Brak</option>
                        <option value="submit">Wyślij formularz (URL / mailto)</option>
                        <option value="reset">Wyczyść formularz</option>
                        <option value="print">Drukuj</option>
                      </select>
                    </label>
                    {cur.action === "submit" && (
                      <label className={prop}>
                        Adres
                        <input className={inputCls} value={cur.url ?? ""} placeholder="mailto:ja@firma.pl" onChange={(e) => patch(cur.id, { url: e.target.value })} />
                      </label>
                    )}
                  </>
                )}
                {cur.type !== "button" && cur.type !== "signature" && (
                  <>
                    <Check checked={!!cur.required} onChange={(v) => patch(cur.id, { required: v })}>Wymagane</Check>
                    <Check checked={!!cur.readOnly} onChange={(v) => patch(cur.id, { readOnly: v })}>Tylko do odczytu</Check>
                  </>
                )}
                {(cur.type === "text" || cur.type === "dropdown" || cur.type === "list") && (
                  <label className={prop}>
                    Rozmiar tekstu
                    <input type="number" min={0} max={72} className={inputCls} value={cur.fontSize ?? 0} onChange={(e) => patch(cur.id, { fontSize: Number(e.target.value) })} />
                  </label>
                )}
                <Check checked={cur.border !== false} onChange={(v) => patch(cur.id, { border: v })}>Ramka</Check>
                <Check checked={cur.fill !== "none"} onChange={(v) => patch(cur.id, { fill: v ? undefined : "none" })}>Wypełnienie tła</Check>
                <div className="grid grid-cols-4 gap-1 text-[11px] text-[#666]">
                  {(["x", "y", "w", "h"] as const).map((k) => (
                    <label key={k}>
                      {k.toUpperCase()}
                      <input type="number" className={`${inputCls} w-full`} value={Math.round(cur[k])} onChange={(e) => patch(cur.id, { [k]: Number(e.target.value) } as Partial<FormFieldDef>)} />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex h-14 shrink-0 items-center justify-end gap-2 border-t border-[#ddd] px-4">
          <span className="mr-auto text-[12px] text-[#666]">Pola trafią do pliku przy zapisie (Ctrl+S) i przy „Rozpowszechnij formularz”.</span>
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Anuluj
          </button>
          <button onClick={save} className="h-8 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
            Zastosuj
          </button>
        </div>
      </div>
    </div>
  );
}

/** Rozpowszechnianie formularza: plik do rozesłania + wpis w rejestrze (śledzenie) */
export function FormDistributeDialog({ doc, onClose, onTrack }: { doc: DocState; onClose: () => void; onTrack: () => void }) {
  const { notify } = useStore();
  const [title, setTitle] = useState(doc.name.replace(/\.pdf$/i, ""));
  const [recipients, setRecipients] = useState("");
  const [method, setMethod] = useState<TrackedForm["method"]>("mailto");
  const [returnTo, setReturnTo] = useState("");
  const [addSubmit, setAddSubmit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const go = async () => {
    setErr("");
    if (method !== "manual" && !returnTo.trim()) return setErr("Podaj adres, na który mają wracać wypełnione formularze.");
    setBusy(true);
    try {
      await registerUiFonts();
      const id = newFormId();
      let target = doc;
      if (addSubmit && method !== "manual") {
        const last = doc.pages[doc.pages.length - 1];
        const url = method === "mailto" ? `mailto:${returnTo.trim()}?subject=${encodeURIComponent("Wypełniony formularz " + title + " [" + id + "]")}` : returnTo.trim();
        const btn: FormFieldDef = { id: uid("ff"), type: "button", name: "PdfForge_Wyslij", x: Math.max(10, last.w - 150), y: Math.max(10, last.h - 46), w: 120, h: 26, caption: "Wyślij formularz", action: "submit", url };
        target = { ...doc, pages: doc.pages.map((p) => (p === last ? { ...p, fields: [...(p.fields ?? []), btn] } : p)) };
      }
      const built = await buildPdf(target);
      const names = await readFieldNames(built);
      if (!names.length) throw new Error("Dokument nie zawiera pól formularza – dodaj je w Edytorze formularzy.");
      const bytes = await stampFormId(built, id, title);
      const list = recipients.split(/[\s,;]+/).filter((x) => /@/.test(x)).map((email) => ({ email, sentAt: Date.now() }));
      const fileName = `${title} – formularz.pdf`;
      upsertForm({ id, title, fileName, createdAt: Date.now(), returnTo: returnTo.trim(), method, recipients: list, fieldNames: names, responses: [] });
      downloadBytes(fileName, bytes);
      if (list.length && method !== "manual") {
        const href = `mailto:${list.map((r) => r.email).join(",")}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`Dzień dobry,\n\nw załączeniu formularz „${title}” (nr ${id}). Proszę o wypełnienie i odesłanie.\n\n(Dołącz pobrany plik: ${fileName})`)}`;
        window.location.href = href;
      }
      notify(`Formularz gotowy (${names.length} pól) – plik pobrano, wpis dodano do śledzenia.`);
      onClose();
      onTrack();
    } catch (e) {
      setErr((e as Error).message || "Nie udało się przygotować formularza.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Rozpowszechnij formularz"
      icon={<Send size={18} />}
      onClose={onClose}
      width={600}
      footer={
        <>
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Anuluj
          </button>
          <button onClick={() => void go()} disabled={busy} className="h-8 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]">
            {busy ? "Przygotowuję…" : "Przygotuj i rozpocznij śledzenie"}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        <label className="block">
          Tytuł formularza
          <input className={`${inputCls} mt-1 w-full`} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block">
          Odbiorcy (adresy e-mail, oddzielone przecinkiem lub spacją)
          <textarea className={`${inputCls} mt-1 h-16 w-full py-1`} value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="anna@firma.pl, jan@firma.pl" />
        </label>
        <label className="block">
          Jak mają wracać odpowiedzi
          <select className={`${selectCls} mt-1 w-full`} value={method} onChange={(e) => setMethod(e.target.value as TrackedForm["method"])}>
            <option value="mailto">E-mailem (przycisk „Wyślij” otwiera wiadomość)</option>
            <option value="url">Na adres internetowy (HTTP, np. własny serwer)</option>
            <option value="manual">Ręcznie – odbiorca odsyła plik, ja go wczytam w śledzeniu</option>
          </select>
        </label>
        {method !== "manual" && (
          <>
            <label className="block">
              {method === "mailto" ? "Adres e-mail do odbioru odpowiedzi" : "Adres URL serwera odbierającego"}
              <input className={`${inputCls} mt-1 w-full`} value={returnTo} onChange={(e) => setReturnTo(e.target.value)} placeholder={method === "mailto" ? "ja@firma.pl" : "https://…"} />
            </label>
            <Check checked={addSubmit} onChange={setAddSubmit}>Dodaj przycisk „Wyślij formularz” na ostatniej stronie</Check>
          </>
        )}
        <p className="rounded-lg bg-[#f3f6fb] p-2.5 text-[12px] leading-relaxed text-[#555]">
          Program zapisze w pliku numer formularza i doda wpis do rejestru <b>Śledzenie formularzy</b>. Wypełnione kopie wczytasz w oknie śledzenia – odpowiedzi zostaną zestawione w tabeli (eksport do CSV/Excel).
          Wszystko działa lokalnie – bez serwera i konta.
        </p>
        {err && <div className="rounded-lg bg-[#fde8e8] p-2.5 text-[12.5px] text-[#a11]">{err}</div>}
      </div>
    </Modal>
  );
}

/** Śledzenie formularzy: odbiorcy, odpowiedzi, tabela i eksport */
export function FormTrackerDialog({ onClose }: { onClose: () => void }) {
  const { notify } = useStore();
  const [forms, setForms] = useState<TrackedForm[]>(loadForms);
  const [selId, setSelId] = useState<string | null>(() => loadForms()[0]?.id ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => subscribeForms(() => setForms(loadForms())), []);
  const sel = forms.find((f) => f.id === selId) ?? null;
  const cols = useMemo(() => (sel ? [...new Set([...sel.fieldNames, ...sel.responses.flatMap((r) => Object.keys(r.values))])] : []), [sel]);

  const update = (f: TrackedForm) => upsertForm(f);

  const addResponses = async (files: FileList | null) => {
    if (!files || !sel) return;
    let n = 0;
    let skipped = 0;
    const next: TrackedForm = { ...sel, responses: [...sel.responses], recipients: sel.recipients.map((r) => ({ ...r })) };
    for (const file of Array.from(files)) {
      try {
        const r = await readResponse(new Uint8Array(await file.arrayBuffer()));
        if (r.formId && r.formId !== sel.id) {
          skipped++;
          continue;
        }
        next.responses = next.responses.filter((x) => x.file !== file.name);
        next.responses.push({ file: file.name, receivedAt: Date.now(), values: r.values });
        const email = Object.values(r.values).find((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
        const rec = email ? next.recipients.find((x) => x.email.toLowerCase() === email.toLowerCase()) : undefined;
        if (rec) rec.repliedAt = Date.now();
        n++;
      } catch {
        skipped++;
      }
    }
    update(next);
    notify(`Wczytano odpowiedzi: ${n}${skipped ? ` · pominięto: ${skipped} (inny formularz lub błąd)` : ""}.`);
    if (fileRef.current) fileRef.current.value = "";
  };

  const replied = sel ? sel.recipients.filter((r) => r.repliedAt).length : 0;
  return (
    <Modal
      title="Śledzenie formularzy"
      icon={<CalendarCheck2 size={18} />}
      onClose={onClose}
      width={900}
      footer={
        <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
          Zamknij
        </button>
      }
    >
      {!forms.length ? (
        <div className="py-10 text-center text-[13px] text-[#777]">Nie rozesłano jeszcze żadnego formularza. Użyj <b>Rozpowszechnij formularz…</b> w menu Formularze.</div>
      ) : (
        <div className="grid grid-cols-[230px_1fr] gap-4">
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {forms.map((f) => (
              <button key={f.id} onClick={() => setSelId(f.id)} className={`block w-full rounded-lg border px-2.5 py-2 text-left ${selId === f.id ? "border-[#1473e6] bg-[#eaf2fe]" : "border-[#dde2ea] hover:bg-[#f5f7fa]"}`}>
                <div className="truncate text-[13px] font-semibold">{f.title}</div>
                <div className="text-[11.5px] text-[#777]">
                  {new Date(f.createdAt).toLocaleDateString("pl-PL")} · odpowiedzi: {f.responses.length}
                </div>
              </button>
            ))}
          </div>
          {sel && (
            <div className="min-w-0 space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[15px]">{sel.title}</b>
                <span className="rounded bg-[#eee] px-1.5 text-[11px] text-[#555]">{sel.id}</span>
                <span className="ml-auto text-[12px] text-[#555]">
                  Rozesłano: {sel.recipients.length} · odpowiedzi: {sel.responses.length}
                  {sel.recipients.length ? ` · oczekuje: ${sel.recipients.length - replied}` : ""}
                </span>
              </div>
              {sel.recipients.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-[#dde2ea]">
                  {sel.recipients.map((r) => (
                    <label key={r.email} className="flex items-center gap-2 border-b border-[#eef0f4] px-2.5 py-1 text-[12.5px] last:border-b-0">
                      <input
                        type="checkbox"
                        className="accent-[#1473e6]"
                        checked={!!r.repliedAt}
                        onChange={(e) => update({ ...sel, recipients: sel.recipients.map((x) => (x.email === r.email ? { ...x, repliedAt: e.target.checked ? Date.now() : undefined } : x)) })}
                      />
                      {r.email}
                      <span className="ml-auto text-[11.5px] text-[#777]">{r.repliedAt ? `odpowiedział ${new Date(r.repliedAt).toLocaleDateString("pl-PL")}` : "oczekuje"}</span>
                    </label>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => void addResponses(e.target.files)} />
                <button onClick={() => fileRef.current?.click()} className="h-8 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0d66d0]">
                  Wczytaj wypełnione formularze…
                </button>
                <button disabled={!sel.responses.length} onClick={() => downloadBlob(`${sel.title} – odpowiedzi.csv`, new Blob([responsesCsv(sel)], { type: "text/csv;charset=utf-8" }))} className="h-8 rounded-full border border-[#bbb] px-4 text-[12.5px] font-semibold hover:bg-[#f0f0f0] disabled:opacity-40">
                  Eksportuj do CSV (Excel)
                </button>
                <button
                  onClick={() => {
                    if (confirm("Usunąć ten formularz z rejestru śledzenia?")) {
                      removeForm(sel.id);
                      setSelId(null);
                    }
                  }}
                  className="ml-auto h-8 rounded-full border border-[#e0b4b4] px-4 text-[12.5px] font-semibold text-[#b71c1c] hover:bg-[#fde8e8]"
                >
                  Usuń wpis
                </button>
              </div>
              <div className="max-h-[34vh] overflow-auto rounded-lg border border-[#dde2ea]">
                {sel.responses.length ? (
                  <table className="w-full border-collapse text-[12px]">
                    <thead className="sticky top-0 bg-[#f3f5f9]">
                      <tr>
                        <th className="border-b border-[#dde2ea] px-2 py-1 text-left">Plik</th>
                        <th className="border-b border-[#dde2ea] px-2 py-1 text-left">Odebrano</th>
                        {cols.map((c) => (
                          <th key={c} className="border-b border-[#dde2ea] px-2 py-1 text-left">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sel.responses.map((r) => (
                        <tr key={r.file} className="odd:bg-white even:bg-[#fafbfd]">
                          <td className="border-b border-[#eef0f4] px-2 py-1">{r.file}</td>
                          <td className="border-b border-[#eef0f4] px-2 py-1 whitespace-nowrap">{new Date(r.receivedAt).toLocaleString("pl-PL")}</td>
                          {cols.map((c) => (
                            <td key={c} className="border-b border-[#eef0f4] px-2 py-1">
                              {r.values[c] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="px-4 py-8 text-center text-[12.5px] text-[#777]">Brak odpowiedzi. Wczytaj wypełnione pliki PDF odesłane przez odbiorców.</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

void saveForms;
