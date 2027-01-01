import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ClipboardList, Download, Filter, MoreHorizontal, Search, Trash2, X } from "lucide-react";
import type { Annot, AnnotKind, DocState } from "../lib/types";
import { useStore } from "../store";
import { Avatar, CommentCard } from "./CommentCard";
import { KIND_LABEL, defaultsFor, fmtShort, fmtTs, getAuthor, setAuthor } from "../lib/annotUtil";
import { downloadBlob } from "../lib/tools";
import { uid } from "../lib/pdf";
import { FileAnnotsSection } from "./CommentsExtras";

type SortKey = "page" | "date" | "author" | "type";
type StatusFilter = "all" | "open" | "resolved";

const sel = "h-7 min-w-0 flex-1 rounded-md border border-[#cfcfcf] bg-white px-1 text-[12px] text-[#333] outline-none focus:border-[#1473e6]";

/** scrolls the page so that the comment is in the middle of the screen */
function revealAnnot(id: string) {
  window.setTimeout(() => {
    const el = document.querySelector<Element>(`[data-annot="${id}"]`);
    el?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, 120);
}

/**
 * Comments panel: "Komentarze: N" with close / search / filter / more buttons,
 * a field "Dodaj komentarz" at the top, comments grouped by page (collapsible), compact rows with author and time,
 * the selected comment opens in place (text, replies, "Odpowiedz").
 */
export function CommentsPanel({ doc, onClose, width = 340 }: { doc: DocState; onClose: () => void; width?: number }) {
  const { ui, setUI, openInViewer, setPageObjects, notify } = useStore();
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sort, setSort] = useState<SortKey>("page");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<AnnotKind | "all">("all");
  const [who, setWho] = useState("all");
  const [expandAll, setExpandAll] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [author, setAuthorState] = useState(getAuthor());
  const [draft, setDraft] = useState("");

  const all = useMemo(() => doc.pages.flatMap((p, i) => (p.annots ?? []).map((a) => ({ page: p, index: i, a }))), [doc.pages]);
  const authors = useMemo(() => [...new Set(all.map((e) => e.a.author))].sort((x, y) => x.localeCompare(y, "pl")), [all]);
  const kinds = useMemo(() => [...new Set(all.map((e) => e.a.kind))], [all]);
  const resolvedCount = all.filter((e) => e.a.resolved).length;
  const filtersOn = status !== "all" || kind !== "all" || who !== "all" || sort !== "page";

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

  // groups in the order of the list
  const groups = useMemo(() => {
    const out: { head: string; items: typeof list }[] = [];
    for (const e of list) {
      const h = heading(e);
      const last = out[out.length - 1];
      if (last && last.head === h) last.items.push(e);
      else out.push({ head: h, items: [e] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, sort]);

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
    const rows = [...all]
      .sort((x, y) => x.index - y.index || x.a.ts - y.a.ts)
      .map(({ a, index }: { a: Annot; index: number }) => {
        const replies = (a.replies ?? []).map((r) => `    ↳ ${r.author} (${fmtTs(r.ts)}): ${r.text}`).join("\n");
        return `Strona ${index + 1} · ${KIND_LABEL[a.kind]}${a.resolved ? " · rozwiązany" : ""}\n  ${a.author} (${fmtTs(a.ts)}): ${a.text || "—"}${replies ? "\n" + replies : ""}`;
      });
    downloadBlob(`${doc.name.replace(/\.pdf$/i, "")} – komentarze.txt`, new Blob(["\ufeff" + rows.join("\n\n")], { type: "text/plain;charset=utf-8" }));
  };

  /** the field at the top: a general comment of the current page (a note in the corner of the page) */
  const addGeneral = () => {
    const t = draft.trim();
    if (!t) return;
    const idx = Math.max(0, Math.min(doc.pages.length - 1, ui.page));
    const page = doc.pages[idx];
    if (!page) return;
    const existing = page.annots ?? [];
    const n = existing.filter((a) => a.kind === "note").length;
    const note: Annot = {
      id: uid("a"),
      kind: "note",
      x: Math.min(Math.max(0, page.w - 40), 28 + (n % 12) * 6),
      y: Math.min(Math.max(0, page.h - 40), 28 + n * 30),
      w: 24,
      h: 24,
      color: ui.annotColor,
      ...defaultsFor("note"),
      text: t,
      author: getAuthor(),
      ts: Date.now(),
    };
    setPageObjects(doc.id, page.id, { annots: [...existing, note] }, "Dodaj komentarz");
    setUI({ selAnnot: note.id });
    setDraft("");
    openInViewer(doc.id, idx);
    revealAnnot(note.id);
  };

  const total = all.length;
  const menuItem = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#eef4fd] disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <aside className="flex shrink-0 flex-col border-l border-[#d0d0d0] bg-white" style={{ width }} aria-label="Komentarze">
      <div className="relative flex h-11 shrink-0 items-center gap-1 px-2">
        <button onClick={onClose} className="rounded p-1.5 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel komentarzy" title="Zamknij">
          <X size={16} />
        </button>
        <b className="mr-auto pl-1 text-[15px] text-[#111]">Komentarze: {total}</b>
        <button
          onClick={() => setSearchOpen((v) => !v)}
          className={`rounded p-1.5 hover:bg-[#eee] ${searchOpen || q ? "bg-[#e1ecfb] text-[#0b4fa8]" : "text-[#444]"}`}
          aria-label="Szukaj w komentarzach"
          title="Szukaj w komentarzach"
        >
          <Search size={16} />
        </button>
        <button
          onClick={() => setFilterOpen((v) => !v)}
          className={`rounded p-1.5 hover:bg-[#eee] ${filterOpen || filtersOn ? "bg-[#e1ecfb] text-[#0b4fa8]" : "text-[#444]"}`}
          aria-label="Sortuj i filtruj komentarze"
          title="Sortuj i filtruj"
        >
          <Filter size={16} />
        </button>
        <button onClick={() => setMoreOpen((v) => !v)} className="rounded p-1.5 text-[#444] hover:bg-[#eee]" aria-label="Więcej opcji" title="Więcej opcji">
          <MoreHorizontal size={16} />
        </button>
        {moreOpen && (
          <>
            <div className="fixed inset-0 z-[80]" onMouseDown={() => setMoreOpen(false)} />
            <div className="absolute right-2 top-10 z-[85] w-[250px] rounded-lg border border-[#d0d0d0] bg-white py-1 shadow-[0_6px_22px_rgba(0,0,0,0.22)]">
              <button
                className={menuItem}
                onClick={() => {
                  setExpandAll((v) => !v);
                  setCollapsed(new Set());
                  setMoreOpen(false);
                }}
              >
                {expandAll ? "Zwiń wszystkie komentarze" : "Rozwiń wszystkie komentarze"}
              </button>
              <button
                className={menuItem}
                disabled={!total}
                onClick={() => {
                  exportList();
                  setMoreOpen(false);
                }}
              >
                <Download size={14} /> Eksportuj listę do pliku TXT
              </button>
              <button
                className={menuItem}
                disabled={!resolvedCount}
                onClick={() => {
                  removeResolved();
                  setMoreOpen(false);
                }}
              >
                <Trash2 size={14} /> Usuń rozwiązane ({resolvedCount})
              </button>
              <button
                className={menuItem}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: "comment-summary" }));
                  setMoreOpen(false);
                }}
              >
                <ClipboardList size={14} /> Podsumowanie komentarzy…
              </button>
              <div className="my-1 h-px bg-[#e5e5e5]" />
              <label className="flex items-center gap-2 px-3 py-1.5 text-[12px] text-[#555]">
                Autor
                <input
                  value={author}
                  onChange={(e) => {
                    setAuthorState(e.target.value);
                    setAuthor(e.target.value);
                  }}
                  className="h-7 min-w-0 flex-1 rounded-md border border-[#cfcfcf] px-2 text-[12px] outline-none focus:border-[#1473e6]"
                />
              </label>
            </div>
          </>
        )}
      </div>

      {searchOpen && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2 top-2 text-[#999]" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj w komentarzach" className="h-7 w-full rounded-md border border-[#cfcfcf] pl-7 pr-2 text-[12.5px] outline-none focus:border-[#1473e6]" />
          </div>
        </div>
      )}

      {filterOpen && (
        <div className="mx-3 mb-2 flex flex-col gap-1.5 rounded-lg border border-[#e0e0e0] bg-[#fafafa] p-2 text-[11.5px] text-[#666]">
          <div className="flex items-center gap-1.5">
            <span className="w-[54px] shrink-0">Sortuj:</span>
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
          <div className="flex items-center gap-1.5">
            <span className="w-[54px] shrink-0">Filtr:</span>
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
          {filtersOn && (
            <button
              onClick={() => {
                setSort("page");
                setStatus("all");
                setKind("all");
                setWho("all");
              }}
              className="self-start text-[#0b57d0] underline"
            >
              Wyczyść filtry
            </button>
          )}
        </div>
      )}

      <div className="px-3 pb-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") addGeneral();
          }}
          placeholder="Dodaj komentarz"
          aria-label="Dodaj komentarz do bieżącej strony"
          className="h-9 w-full rounded-md border border-[#9a9a9a] bg-white px-3 text-[13px] outline-none focus:border-[#1473e6] focus:ring-2 focus:ring-[#1473e6]/20"
        />
        {draft.trim() && (
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button onClick={() => setDraft("")} className="h-7 rounded-full border border-[#c9c9c9] px-3 text-[12px] font-semibold text-[#333] hover:bg-[#f2f2f2]">
              Anuluj
            </button>
            <button onClick={addGeneral} className="h-7 rounded-full bg-[#1473e6] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0d66d0]">
              Opublikuj
            </button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-[#ececec]">
        {total === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] leading-relaxed text-[#777]">
            Brak komentarzy. Wpisz komentarz powyżej albo wybierz narzędzie komentarza na lewym pasku i kliknij na stronie.
          </div>
        ) : list.length === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] text-[#777]">Nic nie pasuje do filtru.</div>
        ) : (
          groups.map((g) => {
            const shut = collapsed.has(g.head);
            return (
              <div key={g.head}>
                <button
                  onClick={() =>
                    setCollapsed((c) => {
                      const n = new Set(c);
                      if (n.has(g.head)) n.delete(g.head);
                      else n.add(g.head);
                      return n;
                    })
                  }
                  className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[13px] font-semibold text-[#222] hover:bg-[#f6f6f6]"
                  aria-expanded={!shut}
                >
                  {shut ? <ChevronRight size={15} className="text-[#555]" /> : <ChevronDown size={15} className="text-[#555]" />}
                  {g.head}
                  <span className="ml-auto text-[13px] font-semibold tabular-nums text-[#444]">{g.items.length}</span>
                </button>
                {!shut &&
                  g.items.map(({ a, page, index }) => {
                    const open = expandAll || ui.selAnnot === a.id;
                    const selected = ui.selAnnot === a.id;
                    return (
                      <div
                        key={a.id}
                        onClick={() => {
                          if (selected && !expandAll) return;
                          setUI({ selAnnot: a.id });
                          openInViewer(doc.id, index);
                          revealAnnot(a.id);
                        }}
                        className={`cursor-pointer border-l-[3px] px-3 py-2.5 ${selected ? "border-l-[#1473e6] bg-[#eef4fd]" : "border-l-transparent hover:bg-[#f7f7f7]"} ${a.resolved && !open ? "opacity-60" : ""}`}
                      >
                        {open ? (
                          <CommentCard docId={doc.id} pageId={page.id} annot={a} list={page.annots ?? []} />
                        ) : (
                          <div className="flex gap-2.5">
                            <Avatar annot={a} />
                            <div className="min-w-0 flex-1 text-[13px] leading-snug">
                              <div className="flex items-baseline gap-2">
                                <b className="truncate text-[#222]">{a.author}</b>
                                <span className="shrink-0 text-[11.5px] text-[#777]">{fmtShort(a.ts)}</span>
                                {sort !== "page" && <span className="ml-auto shrink-0 rounded bg-[#eee] px-1 text-[10px] font-semibold text-[#666]">str. {index + 1}</span>}
                              </div>
                              <div className={`break-words ${a.text ? "text-[#333]" : "italic text-[#999]"}`}>{a.text || KIND_LABEL[a.kind]}</div>
                              <div className="mt-0.5 flex gap-3 text-[11.5px]">
                                {(a.replies?.length ?? 0) > 0 && <span className="text-[#1473e6]">Odpowiedzi: {a.replies!.length}</span>}
                                {a.resolved && <span className="font-semibold text-[#2d9d78]">✓ Rozwiązany</span>}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            );
          })
        )}
        <FileAnnotsSection doc={doc} />
      </div>
    </aside>
  );
}
