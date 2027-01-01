import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Download, Save, Trash2, Upload } from "lucide-react";
import {
  loadProfiles,
  parseProfile,
  storeProfiles,
  type PrintProfile,
  type PrintSettings,
  type Rules,
} from "../lib/printEngine";

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#888]">{children}</div>;
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T | undefined | null;
  options: { v: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-[#efefef] p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          title={o.title}
          onClick={() => onChange(o.v)}
          className={`whitespace-nowrap rounded-md px-2.5 ${small ? "h-6 text-[11.5px]" : "h-7 text-[12.5px]"} font-semibold transition-colors ${
            value === o.v ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * "Źródło ustawień kopii": własne ustawienia albo „Jak kopia N” (N = dowolna niższa kopia).
 * Numer kopii zmienia się listą albo strzałkami góra / dół (także klawiszami ↑ ↓).
 * value: 0 = własne, N = jak kopia N, null = różne (kilka zaznaczonych stron).
 */
export function SourcePicker({
  copy,
  value,
  onChange,
  color,
  ownLabel = "Własne ustawienia",
}: {
  copy: number;
  value: number | null;
  onChange: (v: number) => void;
  color?: string;
  ownLabel?: string;
}) {
  const max = Math.max(1, copy - 1);
  const like = value !== null && value > 0;
  const cur = like ? (value as number) : 1;
  const step = (d: number) => onChange(Math.max(1, Math.min(max, (like ? cur : d > 0 ? 0 : max + 1) + d)));
  const on = "bg-white text-[#1473e6] shadow-sm";
  const off = "text-[#555] hover:text-[#222]";
  return (
    <div className="inline-flex flex-nowrap items-center gap-0.5 rounded-lg bg-[#efefef] p-0.5" style={color ? { boxShadow: `inset 0 0 0 1px ${color}33` } : undefined}>
      <button
        type="button"
        onClick={() => onChange(0)}
        title="Ta kopia ma własne ustawienia"
        className={`h-6 whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold transition-colors ${value === 0 ? on : off}`}
      >
        {ownLabel}
      </button>
      <div className={`flex h-6 items-center rounded-md pl-1 transition-colors ${like ? on : off}`}>
        <select
          value={like ? cur : ""}
          onChange={(e) => e.target.value && onChange(Number(e.target.value))}
          title={`Kopia ${copy} drukuje się tak samo jak wybrana kopia (↑ ↓ – zmiana numeru)`}
          aria-label={`Kopia ${copy} jak kopia…`}
          className="h-5 cursor-pointer rounded bg-transparent px-1 text-[11.5px] font-semibold outline-none"
        >
          {!like && <option value="">Jak kopia…</option>}
          {Array.from({ length: max }, (_, i) => i + 1).map((k) => (
            <option key={k} value={k}>
              Jak kopia {k}
            </option>
          ))}
        </select>
        <div className="flex flex-col">
          <button
            type="button"
            onClick={() => step(1)}
            disabled={like && cur >= max}
            className="flex h-3 w-4 items-center justify-center text-[#666] hover:text-[#1473e6] disabled:opacity-25"
            aria-label="Wyższy numer kopii"
            title="Wyższa kopia"
          >
            <ChevronUp size={11} strokeWidth={3} />
          </button>
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={like && cur <= 1}
            className="flex h-3 w-4 items-center justify-center text-[#666] hover:text-[#1473e6] disabled:opacity-25"
            aria-label="Niższy numer kopii"
            title="Niższa kopia"
          >
            <ChevronDown size={11} strokeWidth={3} />
          </button>
        </div>
      </div>
    </div>
  );
}

export const selectCls =
  "h-8 w-full rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6] disabled:bg-[#f3f3f3] disabled:text-[#999]";
export const inputCls =
  "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6] disabled:bg-[#f3f3f3] disabled:text-[#999]";

export function Check({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-w-0 items-center gap-2 py-1 text-[13px] ${disabled ? "text-[#aaa]" : "cursor-pointer text-[#222]"}`}>
      <input type="checkbox" className="shrink-0 accent-[#1473e6]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** "Zapisane ustawienia" – saved presets (settings + per-page rules), stored in the browser, importable / exportable. */
export function ProfileBar({
  settings,
  rules,
  onApply,
  onMessage,
}: {
  settings: PrintSettings;
  rules: Rules;
  onApply: (p: PrintProfile) => void;
  onMessage?: (m: string) => void;
}) {
  const [list, setList] = useState<PrintProfile[]>(() => loadProfiles());
  const [sel, setSel] = useState("");
  const [name, setName] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const commit = (next: PrintProfile[]) => {
    setList(next);
    storeProfiles(next);
  };

  const save = () => {
    const n = (name || sel).trim();
    if (!n) {
      onMessage?.("Wpisz nazwę ustawień.");
      return;
    }
    const p: PrintProfile = { name: n, settings: { ...settings, copies: 1 }, rules: JSON.parse(JSON.stringify(rules)) };
    commit([...list.filter((x) => x.name !== n), p]);
    setSel(n);
    setName("");
    onMessage?.(`Zapisano ustawienia „${n}”.`);
  };

  const remove = () => {
    if (!sel) return;
    commit(list.filter((x) => x.name !== sel));
    onMessage?.(`Usunięto „${sel}”.`);
    setSel("");
  };

  const exportIt = () => {
    const cur = list.find((x) => x.name === sel) ?? { name: name.trim() || "ustawienia-wydruku", settings, rules };
    const blob = new Blob([JSON.stringify(cur, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cur.name.replace(/[\\/:*?"<>|]+/g, "_")}.printsettings.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const importIt = async (f: File) => {
    const p = parseProfile(await f.text());
    if (!p) {
      onMessage?.("To nie jest poprawny plik ustawień wydruku.");
      return;
    }
    commit([...list.filter((x) => x.name !== p.name), p]);
    setSel(p.name);
    onApply(p);
    onMessage?.(`Zaimportowano „${p.name}”.`);
  };

  const btn = "flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] bg-white px-2.5 text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3] disabled:cursor-not-allowed disabled:text-[#aaa]";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] font-semibold text-[#444]">Zapisane ustawienia:</span>
      <select
        value={sel}
        onChange={(e) => {
          setSel(e.target.value);
          const p = list.find((x) => x.name === e.target.value);
          if (p) onApply(p);
        }}
        className={`${selectCls} !w-[180px]`}
      >
        <option value="">— wybierz —</option>
        {list.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
          </option>
        ))}
      </select>
      <span className="text-[12px] text-[#888]">lub</span>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nazwa nowych ustawień" className={`${inputCls} w-[170px]`} />
      <button className={btn} onClick={save} title="Zapisz bieżące ustawienia (razem z ustawieniami stron)">
        <Save size={14} /> Zapisz
      </button>
      <button className={btn} onClick={() => file.current?.click()} title="Wczytaj ustawienia z pliku">
        <Upload size={14} /> Importuj…
      </button>
      <button className={btn} onClick={exportIt} title="Zapisz ustawienia do pliku">
        <Download size={14} /> Eksportuj
      </button>
      <button className={btn} onClick={remove} disabled={!sel} title="Usuń wybrane zapisane ustawienia">
        <Trash2 size={14} /> Usuń
      </button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importIt(f);
        }}
      />
    </div>
  );
}
