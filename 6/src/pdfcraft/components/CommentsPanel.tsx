import { useMemo, useState } from "react";
import { MessageSquare, Search, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { useStore } from "../store";
import { CommentCard, KindIcon } from "./CommentCard";
import { KIND_LABEL, fmtTs, getAuthor, setAuthor } from "../lib/annotUtil";

export function CommentsPanel({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { ui, setUI, openInViewer } = useStore();
  const [q, setQ] = useState("");
  const [showResolved, setShowResolved] = useState(true);
  const [author, setAuthorState] = useState(getAuthor());

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return doc.pages
      .map((p, i) => ({
        page: p,
        index: i,
        items: (p.annots ?? []).filter((a) => {
          if (!showResolved && a.resolved) return false;
          if (!needle) return true;
          return (
            a.text.toLowerCase().includes(needle) ||
            a.author.toLowerCase().includes(needle) ||
            KIND_LABEL[a.kind].toLowerCase().includes(needle) ||
            (a.replies ?? []).some((r) => r.text.toLowerCase().includes(needle))
          );
        }),
      }))
      .filter((g) => g.items.length);
  }, [doc.pages, q, showResolved]);

  const total = doc.pages.reduce((n, p) => n + (p.annots?.length ?? 0), 0);

  return (
    <aside className="flex w-[330px] shrink-0 flex-col border-l border-[#d0d0d0] bg-white">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e6e6e6] px-4">
        <MessageSquare size={16} className="text-[#e6a000]" />
        <b className="text-[14px] text-[#111]">Komentarze</b>
        <span className="rounded-full bg-[#eee] px-2 py-0.5 text-[11px] font-semibold text-[#666]">{total}</span>
        <button onClick={onClose} className="ml-auto rounded p-1 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel">
          <X size={15} />
        </button>
      </div>
      <div className="flex items-center gap-2 border-b border-[#eee] px-3 py-2">
        <div className="relative flex-1">
          <Search size={13} className="pointer-events-none absolute left-2 top-2 text-[#999]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Szukaj w komentarzach"
            className="h-7 w-full rounded-md border border-[#cfcfcf] pl-7 pr-2 text-[12px] outline-none focus:border-[#1473e6]"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-1 text-[11.5px] text-[#555]">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> rozwiązane
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {total === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] leading-relaxed text-[#777]">
            <MessageSquare size={30} className="mx-auto mb-3 text-[#c8c8c8]" />
            Brak komentarzy. Włącz narzędzia komentarzy („Komentarz” na pasku) i dodaj notatkę, zakreślenie, strzałkę lub rysunek.
          </div>
        ) : groups.length === 0 ? (
          <div className="px-6 py-10 text-center text-[12.5px] text-[#777]">Nic nie pasuje do filtru.</div>
        ) : (
          groups.map((g) => (
            <section key={g.page.id}>
              <div className="sticky top-0 z-10 border-b border-[#eee] bg-[#f7f7f7] px-4 py-1 text-[11px] font-bold uppercase tracking-wide text-[#777]">
                Strona {g.index + 1}
              </div>
              {g.items.map((a) => {
                const sel = ui.selAnnot === a.id;
                return (
                  <div
                    key={a.id}
                    onClick={() => {
                      setUI({ selAnnot: a.id });
                      openInViewer(doc.id, g.index);
                    }}
                    className={`cursor-pointer border-b border-[#eee] px-4 py-2.5 ${sel ? "bg-[#eef4fd]" : "hover:bg-[#fafafa]"} ${a.resolved ? "opacity-60" : ""}`}
                  >
                    {sel ? (
                      <CommentCard docId={doc.id} pageId={g.page.id} annot={a} list={g.page.annots ?? []} />
                    ) : (
                      <div className="flex gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: a.color }}>
                          <KindIcon kind={a.kind} size={13} color={a.color === "#f5c400" ? "#222" : "#fff"} />
                        </span>
                        <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
                          <div className="flex items-baseline gap-1.5">
                            <b className="truncate text-[#222]">{a.author}</b>
                            <span className="shrink-0 text-[11px] text-[#888]">{fmtTs(a.ts)}</span>
                          </div>
                          <div className={`break-words ${a.text ? "text-[#333]" : "italic text-[#999]"}`}>{a.text || KIND_LABEL[a.kind]}</div>
                          {(a.replies?.length ?? 0) > 0 && <div className="mt-0.5 text-[11px] text-[#1473e6]">Odpowiedzi: {a.replies!.length}</div>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))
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
      </div>
    </aside>
  );
}
