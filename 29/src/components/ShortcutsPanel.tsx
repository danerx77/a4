import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Download, Globe, Keyboard, Link2, Pencil, Pin, PinOff, Plus, RotateCcw, Search, Trash2, Upload, X, Zap } from "lucide-react";
import { useStore } from "../store";
import { CATALOG, CATEGORIES, getCmd, type Ctx } from "../lib/commands";
import { getViewTool } from "../lib/viewTool";
import { KEY_ACTIONS, comboFor, comboOf } from "../lib/keymap";
import {
  SHORTCUT_COLORS,
  addShortcut,
  comboAllowed,
  comboConflict,
  comboWarning,
  describeTarget,
  exportShortcutsJson,
  importShortcutsJson,
  moveShortcut,
  removeShortcut,
  resetShortcuts,
  runShortcut,
  updateShortcut,
  useShortcuts,
  type ShortcutKind,
  type UserShortcut,
} from "../lib/shortcuts";
import { downloadBlob } from "../lib/tools";
import { openPreferences } from "../lib/prefs";
import { Modal, ghost, primary } from "./AppDialogs";

const inp = "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]";
const lab = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]";

/** ikona skrótu (polecenie → jego ikona, adres → ziemia / łącze) w kolorowym kafelku */
export function ShortcutIcon({ s, size = 16, tile = false }: { s: Pick<UserShortcut, "kind" | "target" | "color" | "label">; size?: number; tile?: boolean }) {
  const cmd = s.kind === "command" ? getCmd(s.target) : undefined;
  const Icon = cmd?.icon ?? (s.kind === "pdfurl" ? Globe : s.kind === "link" ? Link2 : Zap);
  if (!tile) return <Icon size={size} style={{ color: s.color }} />;
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md" style={{ background: `${s.color}1f`, color: s.color }}>
      <Icon size={size} />
    </span>
  );
}

/** użyj w oknie: zwraca funkcję uruchamiającą skrót z bieżącym kontekstem programu */
export function useRunShortcut() {
  const store = useStore();
  const { notify } = store;
  return (s: UserShortcut) => {
    const ctx: Ctx = { store, vt: getViewTool() };
    const err = runShortcut(s, ctx);
    if (err) notify(err);
  };
}

/* ------------------------------------------------------------------ */
/* Okno „Dodaj / edytuj skrót”                                          */
/* ------------------------------------------------------------------ */

export function ShortcutEditor({ initial, onClose }: { initial?: UserShortcut | null; onClose: () => void }) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [kind, setKind] = useState<ShortcutKind>(initial?.kind ?? "command");
  const [target, setTarget] = useState(initial?.target ?? "");
  const [combo, setCombo] = useState(initial?.combo ?? "");
  const [pinned, setPinned] = useState(initial?.pinned ?? true);
  const [color, setColor] = useState(initial?.color ?? SHORTCUT_COLORS[0]);
  const [filter, setFilter] = useState("");
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!rec) return;
    const k = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(false);
      const c = comboOf(e);
      if (!c) return;
      setCombo(c);
      setRec(false);
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [rec]);

  const grouped = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return CATEGORIES.map((cat) => ({ cat, items: CATALOG.filter((c) => c.cat === cat && (!f || c.label.toLowerCase().includes(f) || c.id.includes(f))) })).filter((g) => g.items.length);
  }, [filter]);

  const conflict = combo ? comboConflict(combo, initial?.id) : null;
  const notAllowed = combo ? comboAllowed(combo) : null;
  const warn = combo ? comboWarning(combo) : null;

  const pickCmd = (id: string) => {
    setTarget(id);
    if (!label.trim()) setLabel((getCmd(id)?.label ?? "").replace(/…$/, ""));
  };

  const save = () => {
    if (!label.trim()) return setErr("Wpisz nazwę skrótu.");
    if (!target.trim()) return setErr(kind === "command" ? "Wybierz polecenie." : "Wpisz adres URL.");
    if (kind !== "command" && !/^https?:\/\//i.test(target.trim())) return setErr("Adres musi zaczynać się od http:// lub https://.");
    if (combo && notAllowed) return setErr(notAllowed);
    if (combo && conflict) return setErr(`Ta kombinacja jest już używana: ${conflict}.`);
    const data = { label: label.trim(), kind, target: target.trim(), combo, pinned, color };
    if (initial) updateShortcut(initial.id, data);
    else addShortcut(data);
    onClose();
  };

  return (
    <Modal
      title={initial ? "Edytuj skrót" : "Dodaj skrót"}
      icon={<Zap size={18} />}
      width={560}
      onClose={onClose}
      footer={
        <>
          {err && <span className="mr-auto text-[12px] font-semibold text-[#c0392b]">{err}</span>}
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} onClick={save}>
            Zapisz skrót
          </button>
        </>
      }
    >
      <div className="mb-3">
        <span className={lab}>Nazwa</span>
        <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} className={`${inp} w-full`} placeholder="np. Eksport do Worda" maxLength={80} />
      </div>
      <div className="mb-3">
        <span className={lab}>Akcja</span>
        <div className="mb-2 inline-flex rounded-lg bg-[#efefef] p-0.5">
          {(
            [
              ["command", "Polecenie programu"],
              ["pdfurl", "Otwórz PDF z adresu"],
              ["link", "Otwórz link (WWW)"],
            ] as [ShortcutKind, string][]
          ).map(([v, l]) => (
            <button key={v} onClick={() => (setKind(v), setTarget(v === kind ? target : ""))} className={`h-7 rounded-md px-3 text-[12.5px] font-semibold ${kind === v ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"}`}>
              {l}
            </button>
          ))}
        </div>
        {kind === "command" ? (
          <>
            <div className="relative mb-1.5">
              <Search size={14} className="absolute left-2 top-2.5 text-[#999]" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inp} w-full pl-7`} placeholder="Szukaj polecenia…" />
            </div>
            <div className="max-h-[200px] overflow-auto rounded-md border border-[#d9d9d9]">
              {grouped.map((g) => (
                <div key={g.cat}>
                  <div className="sticky top-0 bg-[#f3f3f3] px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-[#777]">{g.cat}</div>
                  {g.items.map((c) => (
                    <button key={c.id} onClick={() => pickCmd(c.id)} className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-[12.5px] ${target === c.id ? "bg-[#e8f0fb] font-semibold text-[#1473e6]" : "hover:bg-[#f6f6f6]"}`}>
                      <c.icon size={14} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    </button>
                  ))}
                </div>
              ))}
              {!grouped.length && <div className="p-3 text-center text-[12px] text-[#888]">Nic nie znaleziono.</div>}
            </div>
          </>
        ) : (
          <input value={target} onChange={(e) => setTarget(e.target.value)} className={`${inp} w-full`} placeholder="https://…" />
        )}
      </div>
      <div className="mb-3">
        <span className={lab}>Skrót klawiszowy (opcjonalnie)</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setRec(true)}
            className={`h-8 min-w-[170px] rounded-md border px-3 text-[13px] font-semibold ${rec ? "border-[#1473e6] bg-[#e8f0fb] text-[#1473e6]" : "border-[#c9c9c9] bg-white hover:bg-[#f3f3f3]"}`}
            title="Kliknij i naciśnij kombinację klawiszy (Esc – anuluj)"
          >
            {rec ? "Naciśnij klawisze…" : combo || "— kliknij, aby nagrać —"}
          </button>
          {combo && (
            <button className={ghost} onClick={() => setCombo("")}>
              Usuń
            </button>
          )}
        </div>
        {combo && (notAllowed || conflict) && <div className="mt-1 text-[12px] text-[#c0392b]">{notAllowed ?? `Już używane: ${conflict}.`}</div>}
        {combo && !notAllowed && !conflict && warn && <div className="mt-1 text-[12px] text-[#a76b00]">{warn}</div>}
      </div>
      <div className="mb-1 flex flex-wrap items-center gap-4">
        <div>
          <span className={lab}>Kolor</span>
          <div className="flex gap-1">
            {SHORTCUT_COLORS.map((c) => (
              <button key={c} onClick={() => setColor(c)} className={`h-5 w-5 rounded-full border-2 ${color === c ? "border-[#222]" : "border-transparent"}`} style={{ background: c }} aria-label={c} />
            ))}
          </div>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" className="accent-[#1473e6]" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Przypnij do prawego paska bocznego
        </label>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Lista własnych skrótów (panel boczny i Preferencje)                  */
/* ------------------------------------------------------------------ */

export function ShortcutManager({ compact = false, autoNew = 0 }: { compact?: boolean; autoNew?: number }) {
  const list = useShortcuts();
  const run = useRunShortcut();
  const { notify } = useStore();
  const [edit, setEdit] = useState<UserShortcut | null | "new">(null);
  const [q, setQ] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoNew) setEdit("new");
  }, [autoNew]);

  const f = q.trim().toLowerCase();
  const shown = list.filter((s) => !f || s.label.toLowerCase().includes(f) || describeTarget(s).toLowerCase().includes(f) || s.combo.toLowerCase().includes(f));

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const n = importShortcutsJson(await file.text(), true);
      notify(`Zaimportowano skróty: ${n}`);
    } catch (e) {
      notify((e as Error).message || "Nie udało się zaimportować skrótów.");
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search size={13} className="absolute left-2 top-2.5 text-[#999]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj skrótów…" className={`${inp} w-full pl-7`} />
        </div>
        <button onClick={() => setEdit("new")} className="flex h-8 items-center gap-1 rounded-md bg-[#1473e6] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0d66d0]" title="Dodaj własny skrót">
          <Plus size={14} /> Dodaj
        </button>
      </div>
      {!shown.length && <div className="rounded-lg border border-dashed border-[#ccc] p-4 text-center text-[12.5px] text-[#777]">{list.length ? "Brak wyników." : "Brak własnych skrótów. Kliknij „Dodaj”, aby utworzyć pierwszy."}</div>}
      <ul className="space-y-1">
        {shown.map((s) => {
          const i = list.findIndex((x) => x.id === s.id);
          return (
            <li key={s.id} className="group flex items-center gap-2 rounded-lg border border-[#e6e6e6] bg-white px-2 py-1.5 hover:border-[#bcd3f3] hover:bg-[#f7faff]">
              <button onClick={() => run(s)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title={`Uruchom: ${describeTarget(s)}`}>
                <ShortcutIcon s={s} tile />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[12.5px] text-[#222]">{s.label}</b>
                  <span className="block truncate text-[11px] text-[#888]">{describeTarget(s)}</span>
                </span>
                {s.combo && <kbd className="shrink-0 rounded border border-[#d0d0d0] bg-[#f6f6f6] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#444]">{s.combo}</kbd>}
              </button>
              <div className={`flex shrink-0 items-center ${compact ? "opacity-0 group-hover:opacity-100 focus-within:opacity-100" : ""}`}>
                <button className="rounded p-1 text-[#666] hover:bg-[#e8e8e8] disabled:opacity-25" disabled={i <= 0 || !!f} onClick={() => moveShortcut(s.id, -1)} title="W górę">
                  <ArrowUp size={13} />
                </button>
                <button className="rounded p-1 text-[#666] hover:bg-[#e8e8e8] disabled:opacity-25" disabled={i >= list.length - 1 || !!f} onClick={() => moveShortcut(s.id, 1)} title="W dół">
                  <ArrowDown size={13} />
                </button>
                <button className={`rounded p-1 hover:bg-[#e8e8e8] ${s.pinned ? "text-[#1473e6]" : "text-[#666]"}`} onClick={() => updateShortcut(s.id, { pinned: !s.pinned })} title={s.pinned ? "Odepnij od paska bocznego" : "Przypnij do paska bocznego"}>
                  {s.pinned ? <Pin size={13} /> : <PinOff size={13} />}
                </button>
                <button className="rounded p-1 text-[#666] hover:bg-[#e8e8e8]" onClick={() => setEdit(s)} title="Edytuj">
                  <Pencil size={13} />
                </button>
                <button className="rounded p-1 text-[#c0392b] hover:bg-[#fdeceb]" onClick={() => removeShortcut(s.id)} title="Usuń skrót">
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button className="flex h-7 items-center gap-1 rounded-md border border-[#c9c9c9] px-2 text-[11.5px] font-semibold hover:bg-[#f3f3f3]" onClick={() => downloadBlob("pdfforge.shortcuts.json", new Blob([exportShortcutsJson()], { type: "application/json" }))}>
          <Download size={12} /> Eksportuj
        </button>
        <button className="flex h-7 items-center gap-1 rounded-md border border-[#c9c9c9] px-2 text-[11.5px] font-semibold hover:bg-[#f3f3f3]" onClick={() => fileRef.current?.click()}>
          <Upload size={12} /> Importuj
        </button>
        <button className="flex h-7 items-center gap-1 rounded-md border border-[#c9c9c9] px-2 text-[11.5px] font-semibold hover:bg-[#f3f3f3]" onClick={() => window.confirm("Przywrócić domyślne skróty? Własne skróty zostaną usunięte.") && resetShortcuts()}>
          <RotateCcw size={12} /> Domyślne
        </button>
        <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={(e) => (void doImport(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      {edit && <ShortcutEditor initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel boczny „Skróty”                                                */
/* ------------------------------------------------------------------ */

export function ShortcutsPanel({ width = 320, onClose, autoNew = 0 }: { width?: number; onClose: () => void; autoNew?: number }) {
  const [showBuiltin, setShowBuiltin] = useState(false);
  return (
    <aside className="flex shrink-0 flex-col border-l border-[#d0d0d0] bg-white" style={{ width }} aria-label="Skróty">
      <div className="flex h-11 shrink-0 items-center gap-1 px-2">
        <button onClick={onClose} className="rounded p-1.5 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel skrótów" title="Zamknij">
          <X size={16} />
        </button>
        <b className="mr-auto pl-1 text-[15px] text-[#111]">Skróty</b>
        <button onClick={() => openPreferences("keys")} className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold text-[#1473e6] hover:bg-[#e8f0fb]" title="Skróty klawiaturowe programu (Preferencje)">
          <Keyboard size={14} /> Klawisze
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
        <div className="mb-2 rounded-lg bg-[#f4f7fb] px-2.5 py-2 text-[11.5px] leading-snug text-[#456]">
          Kliknij skrót, aby go uruchomić. Dodawaj własne skróty do dowolnego narzędzia, przypinaj je do paska bocznego i przypisuj klawisze.
        </div>
        <ShortcutManager compact autoNew={autoNew} />
        <button onClick={() => setShowBuiltin((v) => !v)} className="mt-4 flex w-full items-center gap-1 border-t border-[#eee] pt-2 text-left text-[11px] font-bold uppercase tracking-wide text-[#888] hover:text-[#444]">
          Wbudowane skróty programu {showBuiltin ? "▾" : "▸"}
        </button>
        {showBuiltin && (
          <div className="mt-1">
            {KEY_ACTIONS.map((a) => (
              <div key={a.id} className="flex items-center gap-2 border-b border-[#f3f3f3] py-1 text-[12px]">
                <span className="min-w-0 flex-1 truncate">{a.label}</span>
                <kbd className="rounded border border-[#d0d0d0] bg-[#f6f6f6] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#444]">{comboFor(a.id) || "—"}</kbd>
              </div>
            ))}
            <button onClick={() => openPreferences("keys")} className="mt-2 text-[12px] font-semibold text-[#1473e6] hover:underline">
              Zmień skróty wbudowane…
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
