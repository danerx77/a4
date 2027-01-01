import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Bookmark, FileText, MessageSquare, Plus, Search, X } from "lucide-react";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check, Seg } from "./printUi";
import { useStore } from "../store";
import { searchFile, searchOpenDoc, type AdvHit, type AdvOptions, type HitKind } from "../lib/advSearch";

type Scope = "current" | "open" | "files";

const DEFAULTS: AdvOptions = { query: "", matchCase: false, wholeWord: false, regex: false, inText: true, inBookmarks: true, inComments: true };
/** ostatnie wyniki – po zamknięciu okna (np. po kliknięciu trafienia) wracają przy ponownym otwarciu */
let last: { opts: AdvOptions; scope: Scope; hits: AdvHit[]; files: File[] } = { opts: DEFAULTS, scope: "current", hits: [], files: [] };

const KIND_LABEL: Record<HitKind, string> = { text: "Tekst", bookmark: "Zakładka", comment: "Komentarz" };
const KIND_ICON: Record<HitKind, ReactElement> = {
  text: <FileText size={12} />,
  bookmark: <Bookmark size={12} />,
  comment: <MessageSquare size={12} />,
};
const KIND_COLOR: Record<HitKind, string> = { text: "bg-[#e8f0fb] text-[#1a5fb4]", bookmark: "bg-[#e6f4ec] text-[#1f7a4d]", comment: "bg-[#fdf1d6] text-[#9a6a00]" };

/** Wyszukiwanie zaawansowane (Ctrl+Shift+F): wiele plików, całe słowa, wyrażenia regularne, zakładki i komentarze. */
export function AdvancedSearchDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { docs, target } = store;
  const storeRef = useRef(store);
  storeRef.current = store;
  const [opts, setOpts] = useState<AdvOptions>(last.opts);
  const [scope, setScope] = useState<Scope>(last.scope === "current" && !target ? "open" : last.scope);
  const [files, setFiles] = useState<File[]>(last.files);
  const [hits, setHits] = useState<AdvHit[]>(last.hits);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<HitKind | "all">("all");
  const cancel = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    return () => {
      cancel.current = true;
    };
  }, []);
  useEffect(() => {
    last = { opts, scope, hits, files };
  }, [opts, scope, hits, files]);

  const set = (p: Partial<AdvOptions>) => setOpts((o) => ({ ...o, ...p }));
  const noKind = !opts.inText && !opts.inBookmarks && !opts.inComments;

  const run = async () => {
    setErr("");
    if (!opts.query.trim()) return setErr("Wpisz szukaną frazę.");
    if (noKind) return setErr("Zaznacz, gdzie szukać: tekst, zakładki lub komentarze.");
    cancel.current = false;
    setBusy(true);
    setHits([]);
    const all: AdvHit[] = [];
    try {
      const jobs: { label: string; run: (p: (d: number, t: number) => void) => Promise<AdvHit[]> }[] = [];
      if (scope === "current" && target) jobs.push({ label: target.name, run: (p) => searchOpenDoc(target, opts, () => cancel.current, p) });
      if (scope === "open") for (const d of docs) jobs.push({ label: d.name, run: (p) => searchOpenDoc(d, opts, () => cancel.current, p) });
      if (scope === "files") for (const f of files) jobs.push({ label: f.name, run: (p) => searchFile(f, opts, () => cancel.current, p) });
      if (!jobs.length) throw new Error(scope === "files" ? "Dodaj pliki PDF do przeszukania." : "Brak otwartego dokumentu.");
      for (let i = 0; i < jobs.length; i++) {
        if (cancel.current) break;
        const j = jobs[i];
        const res = await j.run((d, t) => setProgress(`Plik ${i + 1} z ${jobs.length}: ${j.label} – strona ${d} z ${t}`));
        all.push(...res);
        setHits([...all]);
      }
    } catch (e) {
      setErr((e as Error).message || "Wyszukiwanie nie powiodło się.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const shown = useMemo(() => (filter === "all" ? hits : hits.filter((h) => h.kind === filter)), [hits, filter]);
  const groups = useMemo(() => {
    const m = new Map<string, AdvHit[]>();
    for (const h of shown) m.set(h.file, [...(m.get(h.file) ?? []), h]);
    return [...m.entries()];
  }, [shown]);
  const counts = useMemo(() => {
    const c: Record<HitKind, number> = { text: 0, bookmark: 0, comment: 0 };
    for (const h of hits) c[h.kind]++;
    return c;
  }, [hits]);

  const go = async (h: AdvHit) => {
    const s = storeRef.current;
    const q = { q: opts.query.trim(), matchCase: opts.matchCase, wholeWord: opts.wholeWord };
    let docId = h.docId;
    if (!docId) {
      const f = files.find((x) => x.name === h.file);
      if (!f) return;
      await s.openFiles([f]);
      await new Promise((r) => setTimeout(r, 400));
      docId = storeRef.current.docs.find((d) => d.name === h.file)?.id ?? null;
      if (!docId) return;
    }
    onClose();
    s.showDoc(docId);
    s.openInViewer(docId, h.page);
    if (h.kind === "text" && !opts.regex) window.setTimeout(() => window.dispatchEvent(new CustomEvent("pdfforge:find-query", { detail: q })), 350);
  };

  const copy = () => {
    const text = hits.map((h) => `${h.file}\tstr. ${h.page + 1}\t${KIND_LABEL[h.kind]}\t${h.before}${h.match}${h.after}`).join("\n");
    void navigator.clipboard?.writeText(text).then(() => store.notify(`Skopiowano ${hits.length} wyników do schowka.`));
  };

  return (
    <Modal
      title="Wyszukiwanie zaawansowane"
      icon={<Search size={18} />}
      onClose={onClose}
      width={820}
      footer={
        <>
          <span className="mr-auto text-[12px] text-[#666]">{busy ? progress : hits.length ? `Znaleziono: ${hits.length}` : ""}</span>
          {hits.length > 0 && (
            <button className={ghost} onClick={copy}>
              Kopiuj wyniki
            </button>
          )}
          {busy ? (
            <button className={ghost} onClick={() => (cancel.current = true)}>
              Przerwij
            </button>
          ) : (
            <button className={ghost} onClick={onClose}>
              Zamknij
            </button>
          )}
          <button className={primary} disabled={busy} onClick={() => void run()}>
            <Search size={14} /> {busy ? "Szukam…" : "Szukaj"}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="flex gap-2">
          <input
            ref={input}
            value={opts.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder={opts.regex ? "Wyrażenie regularne, np. \\d{2}-\\d{3}" : "Szukana fraza lub słowo"}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#c9c9c9] px-3 text-[14px] outline-none focus:border-[#1473e6]"
            aria-label="Szukana fraza"
          />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Gdzie szukać</div>
            <Seg<Scope>
              value={scope}
              onChange={setScope}
              options={[
                { v: "current", label: "Bieżący dokument" },
                { v: "open", label: `Wszystkie otwarte (${docs.length})` },
                { v: "files", label: "Pliki z dysku" },
              ]}
            />
            {scope === "files" && (
              <div className="mt-2 rounded-lg border border-dashed border-[#cfd6e2] bg-[#fafbfd] p-2">
                <div className="flex flex-wrap gap-1">
                  {files.map((f, i) => (
                    <span key={f.name + i} className="flex items-center gap-1 rounded-full border border-[#c9d3e3] bg-white px-2 py-0.5 text-[11.5px]">
                      {f.name}
                      <button onClick={() => setFiles((x) => x.filter((_, k) => k !== i))} aria-label="Usuń plik z listy" className="text-[#888] hover:text-[#c0392b]">
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  <button onClick={() => picker.current?.click()} className="flex items-center gap-1 rounded-full border border-[#1473e6] px-2 py-0.5 text-[11.5px] font-semibold text-[#1473e6] hover:bg-[#eaf2fe]">
                    <Plus size={11} /> Dodaj pliki PDF…
                  </button>
                </div>
                <input
                  ref={picker}
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  hidden
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    setFiles((x) => [...x, ...list.filter((f) => !x.some((y) => y.name === f.name && y.size === f.size))]);
                  }}
                />
                <div className="mt-1 text-[11px] text-[#888]">Pliki są tylko czytane – nie są otwierane w programie, dopóki nie klikniesz wyniku.</div>
              </div>
            )}
          </div>
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Szukaj w</div>
            <div className="flex flex-wrap gap-x-4">
              <Check checked={opts.inText} onChange={(v) => set({ inText: v })}>
                Tekst stron
              </Check>
              <Check checked={opts.inBookmarks} onChange={(v) => set({ inBookmarks: v })}>
                Zakładki
              </Check>
              <Check checked={opts.inComments} onChange={(v) => set({ inComments: v })}>
                Komentarze
              </Check>
            </div>
            <div className="mb-1 mt-2 text-[11px] font-bold uppercase tracking-wide text-[#888]">Opcje</div>
            <div className="flex flex-wrap gap-x-4">
              <Check checked={opts.wholeWord} onChange={(v) => set({ wholeWord: v })}>
                Tylko całe słowa
              </Check>
              <Check checked={opts.matchCase} onChange={(v) => set({ matchCase: v })}>
                Rozróżniaj wielkość liter
              </Check>
              <Check checked={opts.regex} onChange={(v) => set({ regex: v })}>
                Wyrażenie regularne
              </Check>
            </div>
          </div>
        </div>
        <button type="submit" hidden />
      </form>

      {err && <div className="mt-3 rounded-lg bg-[#fde8e6] px-3 py-2 text-[12.5px] text-[#b3261e]">{err}</div>}

      {hits.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Seg<HitKind | "all">
              small
              value={filter}
              onChange={setFilter}
              options={[
                { v: "all", label: `Wszystko (${hits.length})` },
                { v: "text", label: `Tekst (${counts.text})` },
                { v: "bookmark", label: `Zakładki (${counts.bookmark})` },
                { v: "comment", label: `Komentarze (${counts.comment})` },
              ]}
            />
          </div>
          <div className="max-h-[38vh] overflow-auto rounded-lg border border-[#e3e3e3]">
            {groups.map(([file, list]) => (
              <div key={file}>
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e3e3e3] bg-[#f4f6fa] px-3 py-1 text-[12px] font-bold text-[#333]">
                  <span className="truncate">{file}</span>
                  <span className="ml-2 shrink-0 font-normal text-[#666]">{list.length}</span>
                </div>
                {list.map((h) => (
                  <button key={h.id} onClick={() => void go(h)} className="flex w-full items-start gap-2 border-b border-[#f0f0f0] px-3 py-1.5 text-left text-[12.5px] hover:bg-[#eef4fd]">
                    <span className={`mt-0.5 flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${KIND_COLOR[h.kind]}`}>
                      {KIND_ICON[h.kind]} {KIND_LABEL[h.kind]}
                    </span>
                    <span className="mt-0.5 w-14 shrink-0 text-[11.5px] tabular-nums text-[#666]">str. {h.page + 1}</span>
                    <span className="min-w-0 flex-1 text-[#444]">
                      {h.before}
                      <mark className="rounded bg-[#ffe45c] px-0.5 text-[#111]">{h.match}</mark>
                      {h.after}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      {!busy && !err && hits.length === 0 && opts.query.trim() && last.hits.length === 0 && <div className="mt-4 text-center text-[12.5px] text-[#888]">Naciśnij „Szukaj”. Kliknięcie wyniku przechodzi do strony i podświetla trafienia.</div>}
    </Modal>
  );
}
