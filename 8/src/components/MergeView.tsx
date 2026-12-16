import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, FileText, Files, FolderOpen, Grid3x3, LayoutGrid, List, Loader2, Settings, Trash2, X } from "lucide-react";
import { useStore } from "../store";
import { PageFace } from "./PageFace";
import { pageDims } from "../lib/pdf";
import { pl } from "./OrganizeView";

interface Entry {
  docId: string;
  pageId: string;
}

type View = "grid" | "list" | "pages";

function Steps({ step, big }: { step: 1 | 2 | 3; big?: boolean }) {
  const items = ["Wybierz pliki", "Zmień kolejność stron", "Połącz"];
  return (
    <div className={`mx-auto flex items-start justify-center ${big ? "w-[520px]" : "w-[460px]"}`}>
      {items.map((l, i) => {
        const n = i + 1;
        const done = n < step;
        const cur = n === step;
        return (
          <div key={l} className="flex flex-1 items-start first:flex-none last:flex-none">
            {i > 0 && <div className={`mt-[9px] h-px flex-1 ${done || cur ? "bg-[#6b6b6b]" : "bg-[#c9c9c9]"}`} />}
            <div className="flex w-[110px] flex-col items-center gap-1.5 text-center">
              <span
                className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 ${
                  cur ? "border-[#444] bg-white" : done ? "border-[#444] bg-[#444]" : "border-[#8a8a8a] bg-white"
                }`}
              >
                {cur && <span className="h-2 w-2 rounded-full bg-[#444]" />}
                {done && <Check size={10} className="text-white" strokeWidth={3} />}
              </span>
              <span className={`text-[11.5px] leading-tight ${cur ? "font-bold text-[#111]" : "font-semibold text-[#333]"}`}>{l}</span>
            </div>
            {i < items.length - 1 && <div className={`mt-[9px] h-px flex-1 ${done ? "bg-[#6b6b6b]" : "bg-[#c9c9c9]"}`} />}
          </div>
        );
      })}
    </div>
  );
}

function FilesGlyph() {
  return (
    <svg width="130" height="112" viewBox="0 0 130 112" fill="none" stroke="#6b6b6b" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M44 6h28l16 16v44a4 4 0 0 1-4 4H44a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4Z" fill="#fff" />
      <path d="M72 6v16h16" />
      <path d="M50 30h14M50 38h26M50 46h26" />
      <rect x="8" y="42" width="38" height="62" rx="5" fill="#fff" />
      <rect x="14" y="52" width="14" height="9" rx="1.5" fill="#6b6b6b" stroke="none" />
      <path d="M34 53h6M14 70h26M14 78h18" />
      <rect x="76" y="48" width="42" height="56" rx="5" fill="#fff" />
      <rect x="85" y="68" width="24" height="16" rx="2" />
      <path d="M92 68v16M100 68v16M85 76h24" />
      <path d="M84 58h26" />
    </svg>
  );
}

export function MergeView({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { docs } = store;
  const [seq, setSeq] = useState<Entry[]>([]);
  const [view, setView] = useState<View>("grid");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [name, setName] = useState("Połączony dokument.pdf");
  const [closeSources, setCloseSources] = useState(false);
  const [menu, setMenu] = useState<"add" | "open" | "opts" | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [fileDrop, setFileDrop] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const known = useRef<Set<string>>(new Set(docs.map((d) => d.id)));

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !menu && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, menu]);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  // pages of files that were closed in the meantime disappear
  const entries = useMemo(() => seq.filter((e) => docById.get(e.docId)?.pages.some((p) => p.id === e.pageId)), [seq, docById]);

  const addDocs = (ids: string[]) => {
    setSeq((cur) => {
      const have = new Set(cur.map((e) => e.docId));
      const add: Entry[] = [];
      for (const id of ids) {
        if (have.has(id)) continue;
        const d = docById.get(id);
        if (d) d.pages.forEach((p) => add.push({ docId: id, pageId: p.id }));
      }
      return add.length ? [...cur, ...add] : cur;
    });
  };

  // files opened from here (or drag & dropped) are added automatically
  useEffect(() => {
    const fresh = docs.filter((d) => !known.current.has(d.id)).map((d) => d.id);
    if (!fresh.length) return;
    fresh.forEach((id) => known.current.add(id));
    addDocs(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  /** unique files in order of first appearance */
  const files = useMemo(() => {
    const out: { id: string; pages: number }[] = [];
    for (const e of entries) {
      const f = out.find((x) => x.id === e.docId);
      if (f) f.pages += 1;
      else out.push({ id: e.docId, pages: 1 });
    }
    return out;
  }, [entries]);

  const moveFile = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const order = files.map((f) => f.id);
    const a = order.indexOf(fromId);
    const b = order.indexOf(toId);
    order.splice(a, 1);
    order.splice(b, 0, fromId);
    setSeq(order.flatMap((id) => entries.filter((e) => e.docId === id)));
  };

  const movePage = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const list = entries.slice();
    const a = list.findIndex((e) => e.pageId === fromKey);
    const [it] = list.splice(a, 1);
    const b = list.findIndex((e) => e.pageId === toKey);
    list.splice(b, 0, it);
    setSeq(list);
  };

  const removeFiles = (ids: string[]) => {
    const s = new Set(ids);
    setSeq(entries.filter((e) => !s.has(e.docId)));
    setPicked(new Set());
  };

  const addFromFiles = (list: File[]) => {
    if (list.length) void store.openFiles(list);
  };

  const available = docs.filter((d) => !files.some((f) => f.id === d.id));
  const totalPages = entries.length;
  const step: 1 | 2 = entries.length ? 2 : 1;

  const merge = () => {
    if (!entries.length) return;
    setBusy(true);
    const srcIds = files.map((f) => f.id);
    const id = store.mergePages(entries, name);
    setBusy(false);
    if (id) {
      store.notify(`Połączono ${files.length} ${files.length === 1 ? "plik" : "plików"} (${totalPages} ${pl(totalPages)}) w nowy dokument.`);
      if (closeSources) srcIds.forEach((s) => store.closeDoc(s));
      onClose();
    }
  };

  const tbtn = "flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-[#222] hover:bg-[#f0f0f0] disabled:cursor-not-allowed disabled:text-[#b0b0b0] disabled:hover:bg-transparent";
  const vbtn = (v: View, icon: ReactNode, title: string) => (
    <button
      title={title}
      aria-label={title}
      onClick={() => setView(v)}
      className={`flex h-9 w-9 items-center justify-center rounded-md ${view === v ? "bg-[#e1e1e1] text-[#111]" : "text-[#444] hover:bg-[#f0f0f0]"}`}
    >
      {icon}
    </button>
  );

  const addMenu = (
    <div className="absolute left-0 top-full z-20 mt-1 w-[230px] overflow-hidden rounded-lg border border-[#d4d4d4] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]">
      <button
        className="block w-full px-4 py-2 text-left text-[13px] hover:bg-[#e8f0fb]"
        onClick={() => {
          setMenu(null);
          input.current?.click();
        }}
      >
        Dodaj pliki z komputera…
      </button>
      <button
        disabled={!available.length}
        className="block w-full px-4 py-2 text-left text-[13px] hover:bg-[#e8f0fb] disabled:text-[#aaa] disabled:hover:bg-transparent"
        onClick={() => setMenu("open")}
      >
        Dodaj otwarte pliki ({available.length})…
      </button>
    </div>
  );

  const openList = <OpenPicker docs={available} onAdd={(ids) => { addDocs(ids); setMenu(null); }} onClose={() => setMenu(null)} />;

  const toolbarAdd = (
    <div className="relative">
      <button className={tbtn} onClick={() => setMenu(menu === "add" ? null : "add")}>
        <FileTextPlus />
        Dodaj pliki
        <ChevronDown size={11} className="-ml-0.5 mt-1.5 opacity-70" />
      </button>
      {menu === "add" && addMenu}
      {menu === "open" && openList}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[110] flex flex-col bg-white"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.stopPropagation();
          setFileDrop(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setFileDrop(false)}
      onDrop={(e) => {
        setFileDrop(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          e.stopPropagation();
          addFromFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      {menu && <div className="fixed inset-0 z-10" onMouseDown={() => setMenu(null)} />}

      {/* top bar */}
      <div className="relative z-20 flex h-14 shrink-0 items-center border-b border-[#d9d9d9] px-5">
        <h1 className="text-[17px] font-bold text-[#111]">Połącz pliki</h1>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1">
          {toolbarAdd}
          <button className={`${tbtn} !px-2`} title="Usuń zaznaczone pliki" disabled={!picked.size} onClick={() => removeFiles([...picked])}>
            <Trash2 size={17} />
          </button>
          <div className="mx-2 h-6 w-px bg-[#d9d9d9]" />
          {vbtn("grid", <LayoutGrid size={17} />, "Widok plików – kafelki")}
          {vbtn("list", <List size={17} />, "Widok plików – lista")}
          {vbtn("pages", <Grid3x3 size={17} />, "Widok wszystkich stron")}
          <div className="mx-2 h-6 w-px bg-[#d9d9d9]" />
          <div className="relative z-20">
            <button className={tbtn} onClick={() => setMenu(menu === "opts" ? null : "opts")}>
              <Settings size={17} />
              Opcje
            </button>
            {menu === "opts" && (
              <div className="absolute left-0 top-full mt-1 w-[320px] rounded-lg border border-[#d4d4d4] bg-white p-4 shadow-[0_6px_24px_rgba(0,0,0,0.22)]">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Nazwa nowego pliku</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-full rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]" />
                </label>
                <label className="mt-3 flex cursor-pointer items-start gap-2 text-[13px] text-[#222]">
                  <input type="checkbox" className="mt-0.5 accent-[#1473e6]" checked={closeSources} onChange={(e) => setCloseSources(e.target.checked)} />
                  <span>
                    Zamknij pliki źródłowe po połączeniu
                    <span className="block text-[11.5px] text-[#888]">Oryginały na dysku nigdy nie są zmieniane.</span>
                  </span>
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-3">
          <button onClick={onClose} className="h-9 rounded-full border-2 border-[#2c2c2c] px-5 text-[13.5px] font-bold text-[#111] hover:bg-[#f2f2f2]">
            Zamknij
          </button>
          <button
            onClick={merge}
            disabled={!entries.length || busy}
            className="flex h-9 items-center gap-2 rounded-full bg-[#1473e6] px-6 text-[13.5px] font-bold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#e6e6e6] disabled:text-[#999]"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            Połącz
          </button>
        </div>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          addFromFiles(f);
        }}
      />

      {/* body */}
      {step === 1 ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="mx-auto flex min-h-full max-w-[900px] flex-col items-center px-6 pb-10 pt-12">
            <h2 className="mb-14 text-center text-[24px] font-bold text-[#111]">Połącz wiele plików w jeden plik PDF</h2>
            <Steps step={1} big />
            <div
              className={`mt-14 flex h-[280px] w-[400px] max-w-full flex-col items-center justify-center rounded-md border border-dashed px-8 text-center transition-colors ${
                fileDrop ? "border-[#1473e6] bg-[#f1f7fe]" : "border-[#bdbdbd] bg-white"
              }`}
            >
              <FilesGlyph />
              <div className="mt-6 text-[16px] font-bold text-[#111]">Przeciągnij i upuść pliki</div>
              <div className="mt-1 text-[13px] leading-snug text-[#222]">Wybierz pliki PDF lub mieszankę dokumentów PDF i innych plików.</div>
            </div>
            <div className="relative mt-14 flex items-center gap-1.5">
              <button
                onClick={() => setMenu(menu === "open" ? null : "open")}
                disabled={!docs.length}
                className="h-10 rounded-full bg-[#444] px-6 text-[14px] font-bold text-white outline-2 outline-offset-2 hover:bg-[#2c2c2c] focus-visible:outline disabled:cursor-not-allowed disabled:bg-[#bdbdbd]"
                title={docs.length ? undefined : "Brak otwartych plików"}
              >
                Dodaj otwarte pliki
              </button>
              <button onClick={() => input.current?.click()} className="h-10 rounded-full bg-[#1473e6] px-6 text-[14px] font-bold text-white hover:bg-[#0d66d0]">
                Dodaj pliki
              </button>
              {menu === "open" && <div className="absolute left-0 top-full z-20 mt-1">{openList}</div>}
            </div>
            <div className="mt-auto pt-16 text-[13px] text-[#1473e6]">
              <button className="hover:underline" onClick={() => store.notify("Aby otworzyć wiele plików naraz, zaznacz je w oknie wyboru z klawiszem Ctrl lub Shift.")}>
                Pomoc
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative z-0 min-h-0 flex-1 overflow-auto bg-[#f7f7f7]">
          <div className="border-b border-[#e6e6e6] bg-white py-6">
            <Steps step={2} />
          </div>
          <div className="mx-auto max-w-[1180px] px-6 py-5">
            <div className="mb-4 flex flex-wrap items-center gap-x-3 text-[13px] text-[#555]">
              <b className="text-[#111]">
                {files.length} {files.length === 1 ? "plik" : files.length < 5 ? "pliki" : "plików"}
              </b>
              · {totalPages} {pl(totalPages)}
              <span className="text-[#888]">
                {view === "pages" ? "Przeciągnij stronę, aby zmienić jej miejsce. Krzyżyk usuwa stronę z wyniku." : "Przeciągnij plik, aby zmienić kolejność."}
              </span>
            </div>

            {view === "grid" && (
              <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
                {files.map((f, i) => {
                  const d = docById.get(f.id)!;
                  const first = d.pages[0];
                  const vis = first ? pageDims(first) : { w: 595, h: 842 };
                  const k = Math.min(130 / vis.w, 170 / vis.h);
                  const isPicked = picked.has(f.id);
                  return (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={() => setDragKey(f.id)}
                      onDragEnd={() => {
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      onDragOver={(e) => {
                        if (dragKey) {
                          e.preventDefault();
                          setOverKey(f.id);
                        }
                      }}
                      onDrop={(e) => {
                        if (!dragKey) return;
                        e.preventDefault();
                        e.stopPropagation();
                        moveFile(dragKey, f.id);
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      onClick={() =>
                        setPicked((cur) => {
                          const n = new Set(cur);
                          if (n.has(f.id)) n.delete(f.id);
                          else n.add(f.id);
                          return n;
                        })
                      }
                      className={`group relative cursor-grab rounded-xl bg-white p-3 text-center shadow-sm ring-2 transition-shadow hover:shadow-md ${
                        isPicked ? "ring-[#1473e6]" : overKey === f.id && dragKey !== f.id ? "ring-[#7db7ff]" : "ring-transparent"
                      } ${dragKey === f.id ? "opacity-40" : ""}`}
                    >
                      <span className="absolute left-2 top-2 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#2b2b2b] px-1.5 text-[11.5px] font-bold text-white">{i + 1}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFiles([f.id]);
                        }}
                        className="absolute right-2 top-2 z-10 hidden h-6 w-6 items-center justify-center rounded-full bg-white text-[#444] shadow ring-1 ring-[#ddd] hover:bg-[#fde8e8] hover:text-[#c62828] group-hover:flex"
                        title="Usuń z listy"
                      >
                        <X size={13} />
                      </button>
                      <div className="mx-auto flex h-[176px] items-center justify-center">
                        <div className="shadow-[0_1px_5px_rgba(0,0,0,0.35)]">
                          {first ? <PageFace page={first} width={vis.w * k} /> : <FileText size={40} className="text-[#bbb]" />}
                        </div>
                      </div>
                      <div className="mt-2 truncate text-[12.5px] font-semibold text-[#222]" title={d.name}>
                        {d.name}
                      </div>
                      <div className="text-[11.5px] text-[#888]">
                        {f.pages} {pl(f.pages)}
                        {f.pages !== d.pages.length && ` z ${d.pages.length}`}
                      </div>
                    </div>
                  );
                })}
                <button
                  onClick={() => input.current?.click()}
                  className="flex min-h-[236px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#c4c4c4] text-[13px] font-semibold text-[#555] hover:border-[#1473e6] hover:bg-[#f4f8fe] hover:text-[#1473e6]"
                >
                  <FolderOpen size={26} strokeWidth={1.5} />
                  Dodaj kolejne pliki
                </button>
              </div>
            )}

            {view === "list" && (
              <div className="divide-y divide-[#eee] overflow-hidden rounded-xl bg-white shadow-sm">
                {files.map((f, i) => {
                  const d = docById.get(f.id)!;
                  return (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={() => setDragKey(f.id)}
                      onDragEnd={() => {
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      onDragOver={(e) => {
                        if (dragKey) {
                          e.preventDefault();
                          setOverKey(f.id);
                        }
                      }}
                      onDrop={(e) => {
                        if (!dragKey) return;
                        e.preventDefault();
                        e.stopPropagation();
                        moveFile(dragKey, f.id);
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      className={`flex cursor-grab items-center gap-3 px-4 py-2.5 ${overKey === f.id && dragKey !== f.id ? "bg-[#eaf3fe]" : ""} ${dragKey === f.id ? "opacity-40" : ""}`}
                    >
                      <input
                        type="checkbox"
                        className="accent-[#1473e6]"
                        checked={picked.has(f.id)}
                        onChange={(e) =>
                          setPicked((cur) => {
                            const n = new Set(cur);
                            if (e.target.checked) n.add(f.id);
                            else n.delete(f.id);
                            return n;
                          })
                        }
                      />
                      <span className="w-6 text-center text-[12px] font-bold text-[#888]">{i + 1}</span>
                      <FileText size={18} className="shrink-0 text-[#d7373f]" />
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#222]" title={d.name}>
                        {d.name}
                      </span>
                      <span className="shrink-0 text-[12px] text-[#888]">
                        {f.pages} {pl(f.pages)}
                      </span>
                      <button
                        onClick={() => removeFiles([f.id])}
                        className="rounded p-1 text-[#555] hover:bg-[#fde8e8] hover:text-[#c62828]"
                        title="Usuń z listy"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {view === "pages" && (
              <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))" }}>
                {entries.map((e, i) => {
                  const d = docById.get(e.docId)!;
                  const p = d.pages.find((x) => x.id === e.pageId)!;
                  const vis = pageDims(p);
                  const k = Math.min(110 / vis.w, 140 / vis.h);
                  const fileNo = files.findIndex((f) => f.id === e.docId) + 1;
                  return (
                    <div
                      key={e.pageId}
                      draggable
                      onDragStart={() => setDragKey(e.pageId)}
                      onDragEnd={() => {
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      onDragOver={(ev) => {
                        if (dragKey) {
                          ev.preventDefault();
                          setOverKey(e.pageId);
                        }
                      }}
                      onDrop={(ev) => {
                        if (!dragKey) return;
                        ev.preventDefault();
                        ev.stopPropagation();
                        movePage(dragKey, e.pageId);
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      className={`group relative cursor-grab rounded-lg bg-white p-2 text-center shadow-sm ring-2 ${overKey === e.pageId && dragKey !== e.pageId ? "ring-[#7db7ff]" : "ring-transparent"} ${
                        dragKey === e.pageId ? "opacity-40" : ""
                      }`}
                    >
                      <button
                        onClick={() => setSeq(entries.filter((x) => x.pageId !== e.pageId))}
                        className="absolute right-1.5 top-1.5 z-10 hidden h-5 w-5 items-center justify-center rounded-full bg-white text-[#444] shadow ring-1 ring-[#ddd] hover:bg-[#fde8e8] hover:text-[#c62828] group-hover:flex"
                        title="Usuń stronę z wyniku"
                      >
                        <X size={12} />
                      </button>
                      <div className="mx-auto flex h-[146px] items-center justify-center">
                        <div className="shadow-[0_1px_4px_rgba(0,0,0,0.35)]">
                          <PageFace page={p} width={vis.w * k} />
                        </div>
                      </div>
                      <div className="mt-1 text-[12px] font-bold text-[#333]">{i + 1}</div>
                      <div className="truncate text-[10.5px] text-[#999]" title={d.name}>
                        plik {fileNo} · str. {d.pages.indexOf(p) + 1}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {fileDrop && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-4 border-dashed border-[#1473e6] bg-[#1473e6]/10 text-[20px] font-bold text-[#0b4fa8]">
          Upuść pliki PDF, aby dodać je do połączenia
        </div>
      )}
    </div>
  );
}

function FileTextPlus() {
  return <Files size={17} />;
}

function OpenPicker({ docs, onAdd, onClose }: { docs: { id: string; name: string; pages: { id: string }[] }[]; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [on, setOn] = useState<Set<string>>(() => new Set(docs.map((d) => d.id)));
  return (
    <div className="absolute left-0 top-full z-30 mt-1 w-[340px] rounded-lg border border-[#d4d4d4] bg-white p-3 shadow-[0_6px_24px_rgba(0,0,0,0.22)]" onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-2 text-[12px] font-bold text-[#333]">Otwarte pliki</div>
      {docs.length === 0 ? (
        <div className="py-3 text-center text-[12.5px] text-[#888]">Wszystkie otwarte pliki są już na liście.</div>
      ) : (
        <div className="max-h-[260px] overflow-auto">
          {docs.map((d) => (
            <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1.5 text-[13px] hover:bg-[#f2f2f2]">
              <input
                type="checkbox"
                className="accent-[#1473e6]"
                checked={on.has(d.id)}
                onChange={(e) =>
                  setOn((cur) => {
                    const n = new Set(cur);
                    if (e.target.checked) n.add(d.id);
                    else n.delete(d.id);
                    return n;
                  })
                }
              />
              <FileText size={15} className="shrink-0 text-[#d7373f]" />
              <span className="min-w-0 flex-1 truncate" title={d.name}>
                {d.name}
              </span>
              <span className="text-[11.5px] text-[#888]">
                {d.pages.length} {pl(d.pages.length)}
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button onClick={onClose} className="h-8 rounded-full px-3 text-[12.5px] font-semibold text-[#444] hover:bg-[#eee]">
          Anuluj
        </button>
        <button
          disabled={!on.size}
          onClick={() => onAdd([...on])}
          className="h-8 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]"
        >
          Dodaj
        </button>
      </div>
    </div>
  );
}
