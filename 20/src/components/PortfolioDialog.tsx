import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Download, ExternalLink, FilePlus2, FolderArchive, Paperclip, Trash2 } from "lucide-react";
import { Modal } from "./AppDialogs";
import { useStore } from "../store";
import { buildPortfolio, itemFromFile, mimeOf, sizeText, type PortfolioItem, type PortfolioOptions } from "../lib/portfolio";
import { buildPdf, downloadBytes } from "../lib/export";
import { getSource } from "../lib/pdf";
import { uid } from "../lib/pdf";
import { Check } from "./printUi";

interface Attachment {
  name: string;
  bytes: Uint8Array;
}

const KEY = "pdfforge.portfolio.v1";

/** Portfolio PDF: tworzenie (dowolne pliki + strona tytułowa) i przeglądanie załączników otwartego pliku. */
export function PortfolioDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { target, docs } = store;
  const [tab, setTab] = useState<"create" | "attach">("create");
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [title, setTitle] = useState("Portfolio PDF");
  const [author, setAuthor] = useState("");
  const [view, setView] = useState<PortfolioOptions["view"]>("D");
  const [openAfter, setOpenAfter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [atts, setAtts] = useState<Attachment[] | null>(null);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (typeof raw.author === "string") setAuthor(raw.author);
      if (raw.view === "D" || raw.view === "T" || raw.view === "H") setView(raw.view);
      if (typeof raw.openAfter === "boolean") setOpenAfter(raw.openAfter);
    } catch {
      /* ignore */
    }
  }, []);

  // załączniki otwartego dokumentu (portfolio i zwykłe pliki z osadzonymi plikami)
  useEffect(() => {
    let live = true;
    setAtts(null);
    void (async () => {
      const out: Attachment[] = [];
      const seen = new Set<string>();
      for (const p of target?.pages ?? []) {
        if (!p.src || seen.has(p.src)) continue;
        seen.add(p.src);
        try {
          const a = (await getSource(p.src)?.doc.getAttachments()) as Record<string, { filename: string; content: Uint8Array }> | null | undefined;
          for (const v of Object.values(a ?? {})) out.push({ name: v.filename, bytes: v.content });
        } catch {
          /* ignore */
        }
      }
      if (live) setAtts(out);
    })();
    return () => {
      live = false;
    };
  }, [target]);

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    const list = await Promise.all(files.map(itemFromFile));
    setItems((x) => [...x, ...list]);
  };
  const addOpenDocs = async () => {
    setBusy(true);
    try {
      const list: PortfolioItem[] = [];
      for (const d of docs) {
        if (items.some((i) => i.name === d.name)) continue;
        list.push({ id: uid("pf"), name: /\.pdf$/i.test(d.name) ? d.name : `${d.name}.pdf`, bytes: await buildPdf(d), mime: "application/pdf", note: "" });
      }
      setItems((x) => [...x, ...list]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, d: -1 | 1) =>
    setItems((x) => {
      const n = x.slice();
      const j = i + d;
      if (j < 0 || j >= n.length) return x;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const create = async () => {
    setBusy(true);
    setErr("");
    try {
      localStorage.setItem(KEY, JSON.stringify({ author, view, openAfter }));
      const bytes = await buildPortfolio(items, { title, author, view });
      const name = `${title.trim() || "Portfolio"}.pdf`;
      downloadBytes(name, bytes);
      if (openAfter) await store.openFiles([new File([bytes as BlobPart], name, { type: "application/pdf" })]);
      store.notify(`Utworzono portfolio „${name}” (${items.length} plików, ${sizeText(bytes.length)}).`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tabBtn = (id: typeof tab, label: string) => (
    <button onClick={() => setTab(id)} className={`h-8 rounded-md px-4 text-[13px] font-semibold ${tab === id ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"}`}>
      {label}
    </button>
  );

  return (
    <Modal
      title="Portfolio PDF"
      icon={<FolderArchive size={18} />}
      onClose={onClose}
      width={680}
      footer={
        tab === "create" ? (
          <>
            <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
              Anuluj
            </button>
            <button onClick={() => void create()} disabled={!items.length || busy} className="h-8 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]">
              {busy ? "Tworzenie…" : "Utwórz portfolio"}
            </button>
          </>
        ) : (
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Zamknij
          </button>
        )
      }
    >
      <div className="mb-3 inline-flex rounded-lg bg-[#efefef] p-0.5">
        {tabBtn("create", "Utwórz portfolio")}
        {tabBtn("attach", `Załączniki otwartego pliku${atts?.length ? ` (${atts.length})` : ""}`)}
      </div>

      {tab === "create" ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void addFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <p className="mb-2 text-[12.5px] leading-relaxed text-[#555]">
            Portfolio to jeden plik PDF z osadzonymi plikami (PDF, obrazy, dokumenty Office, arkusze…). Dodaj pliki, ustaw kolejność i utwórz plik – zawiera stronę tytułową z listą oraz wpis portfolio dla czytników, które go obsługują.
          </p>
          <div className="mb-2 flex flex-wrap gap-2">
            <button onClick={() => inputRef.current?.click()} className="flex h-8 items-center gap-1.5 rounded-md border border-[#1473e6] px-3 text-[12.5px] font-semibold text-[#1473e6] hover:bg-[#e8f0fb]">
              <FilePlus2 size={14} /> Dodaj pliki…
            </button>
            <button onClick={() => void addOpenDocs()} disabled={!docs.length || busy} className="h-8 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] font-semibold hover:bg-[#f3f3f3] disabled:opacity-40">
              Dodaj otwarte karty ({docs.length})
            </button>
            {items.length > 0 && (
              <button onClick={() => setItems([])} className="ml-auto h-8 rounded-md px-3 text-[12.5px] text-[#c0392b] hover:bg-[#fde8e6]">
                Wyczyść listę
              </button>
            )}
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const f = Array.from(e.target.files ?? []);
                e.target.value = "";
                void addFiles(f);
              }}
            />
          </div>

          <div className="mb-3 max-h-[260px] min-h-[110px] overflow-auto rounded-lg border border-[#d8d8d8]">
            {items.length === 0 ? (
              <div className="flex h-[110px] items-center justify-center px-4 text-center text-[12.5px] text-[#888]">Przeciągnij tu pliki albo użyj przycisku „Dodaj pliki…”.</div>
            ) : (
              items.map((it, i) => (
                <div key={it.id} className="flex items-center gap-2 border-b border-[#eee] px-2 py-1.5 last:border-b-0">
                  <Paperclip size={14} className="shrink-0 text-[#1473e6]" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-[#222]" title={it.name}>
                      {it.name}
                    </div>
                    <input
                      value={it.note}
                      onChange={(e) => setItems((x) => x.map((y) => (y.id === it.id ? { ...y, note: e.target.value } : y)))}
                      placeholder="Opis (opcjonalnie)"
                      className="mt-0.5 h-6 w-full rounded border border-transparent px-1 text-[12px] text-[#555] hover:border-[#ddd] focus:border-[#1473e6] focus:outline-none"
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right text-[11.5px] text-[#888]">{sizeText(it.bytes.length)}</span>
                  <button disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-[#555] hover:bg-[#eee] disabled:opacity-25" title="Wyżej">
                    <ArrowUp size={14} />
                  </button>
                  <button disabled={i === items.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-[#555] hover:bg-[#eee] disabled:opacity-25" title="Niżej">
                    <ArrowDown size={14} />
                  </button>
                  <button onClick={() => setItems((x) => x.filter((y) => y.id !== it.id))} className="rounded p-1 text-[#c0392b] hover:bg-[#fde8e6]" title="Usuń z portfolio">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-[110px_1fr] items-center gap-x-3 gap-y-2 text-[13px]">
            <span className="font-semibold text-[#333]">Tytuł:</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 rounded-md border border-[#c9c9c9] px-2 outline-none focus:border-[#1473e6]" />
            <span className="font-semibold text-[#333]">Autor:</span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} className="h-8 rounded-md border border-[#c9c9c9] px-2 outline-none focus:border-[#1473e6]" />
            <span className="font-semibold text-[#333]">Widok:</span>
            <select value={view} onChange={(e) => setView(e.target.value as PortfolioOptions["view"])} className="h-8 w-[260px] rounded-md border border-[#c9c9c9] bg-white px-2 outline-none focus:border-[#1473e6]">
              <option value="D">Szczegóły (lista plików)</option>
              <option value="T">Kafelki</option>
              <option value="H">Tylko strona tytułowa</option>
            </select>
            <span />
            <Check checked={openAfter} onChange={setOpenAfter}>
              Otwórz utworzony plik w programie
            </Check>
          </div>
          {err && <div className="mt-2 text-[12.5px] font-semibold text-[#d7373f]">{err}</div>}
        </div>
      ) : (
        <div>
          {target ? (
            <p className="mb-2 text-[12.5px] text-[#555]">
              Pliki osadzone w „<b>{target.name}</b>” (portfolio lub zwykły PDF z załącznikami).
            </p>
          ) : (
            <p className="mb-2 text-[12.5px] text-[#888]">Otwórz plik PDF, aby zobaczyć jego załączniki.</p>
          )}
          <div className="max-h-[320px] min-h-[110px] overflow-auto rounded-lg border border-[#d8d8d8]">
            {atts === null ? (
              <div className="p-4 text-[12.5px] text-[#888]">Odczytywanie…</div>
            ) : atts.length === 0 ? (
              <div className="p-4 text-[12.5px] text-[#888]">Ten dokument nie ma osadzonych plików.</div>
            ) : (
              atts.map((a, i) => (
                <div key={a.name + i} className="flex items-center gap-2 border-b border-[#eee] px-3 py-2 last:border-b-0">
                  <Paperclip size={14} className="shrink-0 text-[#1473e6]" />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={a.name}>
                    {a.name}
                  </span>
                  <span className="shrink-0 text-[11.5px] text-[#888]">{sizeText(a.bytes.length)}</span>
                  {mimeOf(a.name) === "application/pdf" && (
                    <button
                      onClick={() => {
                        void store.openFiles([new File([a.bytes as BlobPart], a.name, { type: "application/pdf" })]);
                        onClose();
                      }}
                      className="flex h-7 items-center gap-1 rounded-md border border-[#1473e6] px-2 text-[12px] font-semibold text-[#1473e6] hover:bg-[#e8f0fb]"
                    >
                      <ExternalLink size={12} /> Otwórz
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const blob = new Blob([a.bytes as BlobPart], { type: mimeOf(a.name) });
                      const url = URL.createObjectURL(blob);
                      const el = document.createElement("a");
                      el.href = url;
                      el.download = a.name;
                      document.body.appendChild(el);
                      el.click();
                      el.remove();
                      setTimeout(() => URL.revokeObjectURL(url), 5000);
                    }}
                    className="flex h-7 items-center gap-1 rounded-md border border-[#c9c9c9] px-2 text-[12px] font-semibold hover:bg-[#f3f3f3]"
                  >
                    <Download size={12} /> Zapisz
                  </button>
                </div>
              ))
            )}
          </div>
          {atts && atts.length > 1 && (
            <button
              onClick={() => {
                const pdfs = atts.filter((a) => mimeOf(a.name) === "application/pdf").map((a) => new File([a.bytes as BlobPart], a.name, { type: "application/pdf" }));
                if (pdfs.length) void store.openFiles(pdfs);
                onClose();
              }}
              className="mt-2 h-8 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] font-semibold hover:bg-[#f3f3f3]"
            >
              Otwórz wszystkie PDF-y z portfolio w kartach
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
