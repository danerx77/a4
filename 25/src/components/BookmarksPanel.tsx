import { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkPlus, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Pencil, Trash2, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { countNodes, loadFileOutline, loadUserBookmarks, newUserBookmark, onBookmarksChanged, saveUserBookmarks, userNodes, type BmNode } from "../lib/bookmarks";

/** Panel zakładek (jak w czytnikach PDF): zakładki zapisane w pliku (drzewo) oraz własne zakładki dodawane do bieżącej strony.
 *  Własne zakładki są zapamiętywane w programie i dopisywane do pliku przy zapisie / eksporcie PDF. */
export function BookmarksPanel({ doc, current, onGo, onClose, width = 300 }: { width?: number; doc: DocState; current: number; onGo: (index: number) => void; onClose: () => void }) {
  const [fileTree, setFileTree] = useState<BmNode[]>([]);
  const [busy, setBusy] = useState(true);
  const [rev, setRev] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  // zakładki z pliku – odczyt po zmianie zestawu stron (np. po usunięciu strony cel zakładki znika)
  const sig = useMemo(() => doc.pages.map((p) => `${p.src ?? "-"}:${p.index}`).join("|"), [doc.pages]);
  useEffect(() => {
    let live = true;
    setBusy(true);
    void loadFileOutline(doc)
      .then((t) => {
        if (!live) return;
        setFileTree(t);
        setOpen(new Set(t.filter((n) => n.items.length).map((n) => n.id)));
      })
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  useEffect(() => onBookmarksChanged(() => setRev((r) => r + 1)), []);

  const mine = useMemo(() => userNodes(doc), [doc, rev]);

  const add = useCallback(
    (title: string) => {
      const list = loadUserBookmarks(doc.name);
      saveUserBookmarks(doc.name, [...list, newUserBookmark(doc, current, title)]);
      setAdding(null);
    },
    [doc, current],
  );
  const remove = (id: string) =>
    saveUserBookmarks(
      doc.name,
      loadUserBookmarks(doc.name).filter((b) => b.id !== id),
    );
  const rename = (id: string, title: string) => {
    saveUserBookmarks(
      doc.name,
      loadUserBookmarks(doc.name).map((b) => (b.id === id ? { ...b, title: title.trim() || b.title } : b)),
    );
    setEditing(null);
  };

  const allIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (l: BmNode[]) => l.forEach((n) => (n.items.length && ids.push(n.id), walk(n.items)));
    walk(fileTree);
    return ids;
  }, [fileTree]);

  const row = (n: BmNode, depth: number) => {
    const has = n.items.length > 0;
    const isOpen = open.has(n.id);
    const here = n.page !== null && n.page === current;
    return (
      <div key={n.id}>
        <div className={`group flex items-center gap-0.5 rounded-md pr-1 ${here ? "bg-[#e3eefc]" : "hover:bg-[#f0f3f8]"}`} style={{ paddingLeft: 4 + depth * 14 }}>
          {has ? (
            <button
              className="flex h-6 w-5 shrink-0 items-center justify-center text-[#555]"
              onClick={() =>
                setOpen((o) => {
                  const x = new Set(o);
                  if (x.has(n.id)) x.delete(n.id);
                  else x.add(n.id);
                  return x;
                })
              }
              aria-label={isOpen ? "Zwiń" : "Rozwiń"}
            >
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}
          {editing?.id === n.id ? (
            <input
              autoFocus
              value={editing.title}
              onChange={(e) => setEditing({ id: n.id, title: e.target.value })}
              onBlur={() => rename(n.id, editing.title)}
              onKeyDown={(e) => {
                if (e.key === "Enter") rename(n.id, editing.title);
                if (e.key === "Escape") setEditing(null);
              }}
              className="h-6 min-w-0 flex-1 rounded border border-[#1473e6] px-1.5 text-[12.5px] outline-none"
            />
          ) : (
            <button
              disabled={n.page === null}
              onClick={() => n.page !== null && onGo(n.page)}
              title={n.page === null ? "Cel zakładki nie istnieje w tym dokumencie" : `Przejdź do strony ${n.page + 1}`}
              className={`flex min-h-[26px] min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left text-[12.5px] ${n.page === null ? "cursor-default text-[#aaa]" : "text-[#222]"}`}
            >
              <Bookmark size={12} className={n.user ? "shrink-0 fill-[#e6a000] text-[#e6a000]" : "shrink-0 text-[#1473e6]"} />
              <span className="min-w-0 flex-1 truncate">{n.title}</span>
              {n.page !== null && <span className="shrink-0 text-[11px] tabular-nums text-[#888]">{n.page + 1}</span>}
            </button>
          )}
          {n.user && editing?.id !== n.id && (
            <span className="flex shrink-0 opacity-0 group-hover:opacity-100">
              <button className="rounded p-1 text-[#666] hover:bg-[#dde5f1]" title="Zmień nazwę" onClick={() => setEditing({ id: n.id, title: n.title })}>
                <Pencil size={12} />
              </button>
              <button className="rounded p-1 text-[#c0392b] hover:bg-[#fde8e6]" title="Usuń zakładkę" onClick={() => remove(n.id)}>
                <Trash2 size={12} />
              </button>
            </span>
          )}
        </div>
        {has && isOpen && n.items.map((c) => row(c, depth + 1))}
      </div>
    );
  };

  return (
    <aside className="flex shrink-0 flex-col border-l border-[#d0d0d0] bg-white" style={{ width }} aria-label="Zakładki">
      <div className="flex h-11 shrink-0 items-center gap-1 px-2">
        <button onClick={onClose} className="rounded p-1.5 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel zakładek" title="Zamknij">
          <X size={16} />
        </button>
        <b className="mr-auto pl-1 text-[15px] text-[#111]">Zakładki</b>
        <button disabled={!allIds.length} onClick={() => setOpen(new Set(allIds))} className="rounded p-1.5 text-[#444] hover:bg-[#eee] disabled:opacity-30" title="Rozwiń wszystkie">
          <ChevronsUpDown size={15} />
        </button>
        <button disabled={!allIds.length} onClick={() => setOpen(new Set())} className="rounded p-1.5 text-[#444] hover:bg-[#eee] disabled:opacity-30" title="Zwiń wszystkie">
          <ChevronsDownUp size={15} />
        </button>
        <button onClick={() => setAdding(`Strona ${current + 1}`)} className="flex items-center gap-1 rounded-md bg-[#1473e6] px-2 py-1 text-[12px] font-semibold text-white hover:bg-[#0d66d0]" title="Dodaj zakładkę do bieżącej strony">
          <BookmarkPlus size={14} /> Dodaj
        </button>
      </div>

      {adding !== null && (
        <div className="mx-2 mb-2 rounded-lg border border-[#cfe0f8] bg-[#f3f8fe] p-2">
          <div className="mb-1 text-[11.5px] text-[#4a6a95]">Nowa zakładka – strona {current + 1}</div>
          <div className="flex gap-1.5">
            <input
              autoFocus
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") add(adding);
                if (e.key === "Escape") setAdding(null);
              }}
              className="h-7 min-w-0 flex-1 rounded border border-[#b9c7dc] px-2 text-[12.5px] outline-none focus:border-[#1473e6]"
            />
            <button onClick={() => add(adding)} className="h-7 rounded bg-[#1473e6] px-2.5 text-[12px] font-semibold text-white">
              OK
            </button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto px-1 pb-3">
        <div className="px-2 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">Własne zakładki ({mine.length})</div>
        {mine.length ? mine.map((n) => row(n, 0)) : <div className="px-2 pb-2 text-[12px] leading-snug text-[#888]">Brak. „Dodaj” tworzy zakładkę do strony, którą właśnie oglądasz. Zakładki trafią do pliku przy zapisie.</div>}

        <div className="px-2 pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]">Zakładki z pliku ({countNodes(fileTree)})</div>
        {busy ? (
          <div className="px-2 text-[12px] text-[#888]">Odczytywanie…</div>
        ) : fileTree.length ? (
          fileTree.map((n) => row(n, 0))
        ) : (
          <div className="px-2 text-[12px] leading-snug text-[#888]">Ten dokument nie ma zakładek zapisanych w pliku.</div>
        )}
      </div>
    </aside>
  );
}
