import { useMemo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, Download, MessageSquare, Search, Trash2, X } from "lucide-react";
import type { Annot, AnnotKind, DocState } from "../lib/types";
import { useStore } from "../store";
import { CommentCard, KindIcon } from "./CommentCard";
import { KIND_LABEL, fmtTs, getAuthor, setAuthor } from "../lib/annotUtil";
import { downloadBlob } from "../lib/tools";

type SortKey = "page" | "date" | "author" | "type";
type StatusFilter = "all" | "open" | "resolved";

const sel = "h-6 min-w-0 flex-1 rounded-md border border-[#cfcfcf] bg-white px-1 text-[11.5px] text-[#333] outline-none focus:border-[#1473e6]";

/** Comments panel in the style of Acrobat: sorting, filters (type / author / status), expand all, delete resolved, export. */
export function CommentsPanel({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { ui, setUI, openInViewer, setPageObjects, notify } = useStore();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("page");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<AnnotKind | "all">("all");
  const [who, setWho] = useState("all");
  const [expandAll, setExpandAll] = useState(false);
  const [author, setAuthorState] = useState(getAuthor());

  const all = useMemo(() => doc.pages.flatMap((p, i) => (p.annots ?? []).map((a) => ({ page: p, index: i, a }))), [doc.pages]);
  const authors = useMemo(() => [...new Set(all.map((e) => e.a.author))].sort((x, y) => x.localeCompare(y, "pl")), [all]);
  const kinds = useMemo(() => [...new Set(all.map((e) => e.a.kind))], [all]);
  const resolvedCount = all.filter((e) => e.a.resolved).length;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = all.filter(({ a }) => {
      if (status === "open" && a.resolved) return false;
      if (status === "resolved" && !a.resolved) return false;
      if (kind !== "all" && a.kind !== kind) return false;
      if (who !== "all" && a.author !== who) return false;
      if (!needle) return true;
      return (
        a.text.toLowerCase().includes(needle) ||
        a.author.toLowerCase().includes(needle) ||
        KIND_LABEL[a.kind].toLowerCase().includes(needle) ||
        (a.replies ?? []).some((r) => r.text.toLowerCase().includes(needle))
      );
    });
    const cmp: Record<SortKey, (x: (typeof out)[number], y: (typeof out)[number]) => number> = {
      page: (x, y) => x.index - y.index || x.a.y - y.a.y || x.a.x - y.a.x,
      date: (x, y) => y.a.ts - x.a.ts,
      author: (x, y) => x.a.author.localeCompare(y.a.author, "pl") || x.index - y.index,
      type: (x, y) => KIND_LABEL[x.a.kind].localeCompare(KIND_LABEL[y.a.kind], "pl") || x.index - y.index,
    };
    return out.sort(cmp[sort]);
  }, [all, q, status, kind, who, sort]);

  const heading = (e: (typeof list)[number]) => (sort === "page" ? `Strona ${e.index + 1}` : sort === "author" ? e.a.author : sort === "type" ? KIND_LABEL[e.a.kind] : new Date(e.a.ts).toLocaleDateString("pl-PL"));

  const removeResolved = () => {
    let n = 0;
    for (const p of doc.pages) {
      const keep = (p.annots ?? []).filter((a) => !a.resolved);
      if (keep.length !== (p.annots ?? []).length) {
        n += (p.annots ?? []).length - keep.length;
        setPageObjects(doc.id, p.id, { annots: keep }, "Usuń rozwiązane komentarze");
      }
    }
    notify(n ? `Usunięto rozwiązane komentarze: ${n}.` : "Brak rozwiązanych komentarzy.");
  };

  const exportList = () => {
    const rows = all
      .sort((x, y) => x.index - y.index || x.a.ts - y.a.ts)
      .map(({ a, index }: { a: Annot; index: number }) => {
        const replies = (a.replies ?? []).map((r) => `    ↳ ${r.author} (${fmtTs(r.ts)}): ${r.text}`).join("\n");
        return `Strona ${index + 1} · ${KIND_LABEL[a.kind]}${a.resolved ? " · rozwiązany" : ""}\n  ${a.author} (${fmtTs(a.ts)}): ${a.text || "—"}${replies ? "\n" + replies : ""}`;
      });
    downloadBlob(`${doc.name.replace(/\.pdf$/i, "")} – komentarze.txt`, new Blob(["\ufeff" + rows.join("\n\n")], { type: "text/plain;charset=utf-8" }));
  };

  const total = all.length;
  let lastHead = "";

  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-l border-[#d0d0d0] bg-white">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e6e6e6] px-4">
        <MessageSquare size={16} className="text-[#e6a000]" />
        <b className="text-[14px] text-[#111]">Komentarze</b>
        <span className="rounded-full bg-[#eee] px-2 py-0.5 text-[11px] font-semibold text-[#666]">{total}</span>
        <button onClick={() => setExpandAll((v) => !v)} title={expandAll ? "Zwiń wszystkie" : "Rozwiń wszystkie"} className="ml-auto rounded p-1 text-[#444] hover:bg-[#eee]" aria-label="Rozwiń lub zwiń wszystkie komentarze">
          {expandAll ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
        </button>
        <button onClick={exportList} disabled={!total} title="Eksportuj listę komentarzy do pliku TXT" className="rounded p-1 text-[#444] hover:bg-[#eee] disabled:opacity-30" aria-label="Eksportuj komentarze">
          <Download size={15} />
        </button>
        <button onClick={removeResolved} disabled={!resolvedCount} title="Usuń rozwiązane komentarze" className="rounded p-1 text-[#444] hover:bg-[#eee] disabled:opacity-30" aria-label="Usuń rozwiązane komentarze">
          <Trash2 size={15} />
        </button>
        <button onClick={onClose} className="rounded p-1 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel">
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-col gap-1.5 border-b border-[#eee] px-3 py-2">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2 top-2 text-[#999]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj w komentarzach" className="h-7 w-full rounded-md border border-[#cfcfcf] pl-7 pr-2 text-[12px] outline-none focus:border-[#1473e6]" />
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#666]">
          <span className="w-[52px] shrink-0">Sortuj:</span>
          <select className={sel} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="page">Strona</option>
            <option value="date">Data (najnowsze)</option>
            <option value="author">Autor</option>
            <option value="type">Typ</option>
          </select>
          <select className={sel} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} title="Status">
            <option value="all">Wszystkie</option>
            <option value="open">Otwarte</option>
            <option value="resolved">Rozwiązane</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#666]">
          <span className="w-[52px] shrink-0">Filtr:</span>
          <select className={sel} value={kind} onChange={(e) => setKind(e.target.value as AnnotKind | "all")}>
            <option value="all">Każdy typ</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <select className={sel} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">Każdy autor</option>
            {authors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {total === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] leading-relaxed text-[#777]">
            <MessageSquare size={30} className="mx-auto mb-3 text-[#c8c8c8]" />
            Brak komentarzy. Włącz narzędzia komentarzy („Komentarz” na pasku) i dodaj notatkę, zakreślenie, strzałkę lub rysunek.
          </div>
        ) : list.length === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] text-[#777]">Nic nie pasuje do filtru.</div>
        ) : (
          list.map((e) => {
            const { a, page, index } = e;
            const head = heading(e);
            const showHead = head !== lastHead;
            lastHead = head;
            const open = expandAll || ui.selAnnot === a.id;
            return (
              <div key={a.id}>
                {showHead && <div className="sticky top-0 z-10 border-b border-[#eee] bg-[#f7f7f7] px-4 py-1 text-[11px] font-bold uppercase tracking-wide text-[#777]">{head}</div>}
                <div
                  onClick={() => {
                    setUI({ selAnnot: a.id });
                    openInViewer(doc.id, index);
                  }}
                  className={`cursor-pointer border-b border-[#eee] px-4 py-2.5 ${ui.selAnnot === a.id ? "bg-[#eef4fd]" : "hover:bg-[#fafafa]"} ${a.resolved ? "opacity-60" : ""}`}
                >
                  {open ? (
                    <CommentCard docId={doc.id} pageId={page.id} annot={a} list={page.annots ?? []} />
                  ) : (
                    <div className="flex gap-2.5">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: a.color }}>
                        <KindIcon kind={a.kind} size={13} color={a.color === "#f5c400" ? "#222" : "#fff"} />
                      </span>
                      <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
                        <div className="flex items-baseline gap-1.5">
                          <b className="truncate text-[#222]">{a.author}</b>
                          <span className="shrink-0 text-[11px] text-[#888]">{fmtTs(a.ts)}</span>
                          {sort !== "page" && <span className="ml-auto shrink-0 rounded bg-[#eee] px-1 text-[10px] font-semibold text-[#666]">str. {index + 1}</span>}
                        </div>
                        <div className={`break-words ${a.text ? "text-[#333]" : "italic text-[#999]"}`}>{a.text || KIND_LABEL[a.kind]}</div>
                        <div className="mt-0.5 flex gap-3 text-[11px]">
                          {(a.replies?.length ?? 0) > 0 && <span className="text-[#1473e6]">Odpowiedzi: {a.replies!.length}</span>}
                          {a.resolved && <span className="font-semibold text-[#2d9d78]">✓ Rozwiązany</span>}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-[#e6e6e6] px-3 py-2 text-[12px] text-[#555]">
        Autor:
        <input
          value={author}
          onChange={(e) => {
            setAuthorState(e.target.value);
            setAuthor(e.target.value);
          }}
          className="h-7 min-w-0 flex-1 rounded-md border border-[#cfcfcf] px-2 text-[12px] outline-none focus:border-[#1473e6]"
        />
        <span className="shrink-0 text-[11px] text-[#888]">{list.length === total ? `${total}` : `${list.length} z ${total}`}</span>
      </div>
    </aside>
  );
}
