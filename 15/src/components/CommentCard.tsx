import { useEffect, useRef, useState } from "react";
import { Check, Circle, CornerDownRight, Highlighter, MessageSquare, MoreHorizontal, MoveUpRight, Minus, Pencil, Square, StickyNote, Strikethrough, Trash2, Underline } from "lucide-react";
import type { Annot, AnnotKind } from "../lib/types";
import { ANNOT_COLORS, KIND_LABEL, fmtShort, fmtTs, getAuthor, initialOf } from "../lib/annotUtil";
import { uid } from "../lib/pdf";
import { useStore } from "../store";

export function KindIcon({ kind, size = 15, color }: { kind: AnnotKind; size?: number; color?: string }) {
  const p = { size, color, strokeWidth: 1.9 };
  switch (kind) {
    case "note":
      return <MessageSquare {...p} />;
    case "highlight":
      return <Highlighter {...p} />;
    case "underline":
      return <Underline {...p} />;
    case "strike":
      return <Strikethrough {...p} />;
    case "rect":
      return <Square {...p} />;
    case "ellipse":
      return <Circle {...p} />;
    case "line":
      return <Minus {...p} />;
    case "arrow":
      return <MoveUpRight {...p} />;
    case "ink":
      return <Pencil {...p} />;
    default:
      return <StickyNote {...p} />;
  }
}

/** Round avatar of a comment: the icon of its type on a grey disc (like in Acrobat), the initial letter for replies. */
export function Avatar({ annot, size = 26 }: { annot: Annot; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#dedede] text-[#444]" style={{ width: size, height: size }} title={KIND_LABEL[annot.kind]}>
      <KindIcon kind={annot.kind} size={Math.round(size * 0.55)} color="#4a4a4a" />
    </span>
  );
}

/**
 * One comment in the Acrobat style: author + time on top, the text, replies and an "Odpowiedz" field.
 * Used in the side panel (selected comment) and in the popup that opens next to a note on the page.
 */
export function CommentCard({
  docId,
  pageId,
  annot,
  list,
  autoFocus,
  onDeleted,
}: {
  docId: string;
  pageId: string;
  annot: Annot;
  list: Annot[];
  autoFocus?: boolean;
  onDeleted?: () => void;
}) {
  const { setPageObjects, setUI } = useStore();
  const [text, setText] = useState(annot.text);
  const [reply, setReply] = useState("");
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(!!autoFocus || !annot.text);
  const latest = useRef({ text, annot, list });
  latest.current = { text, annot, list };
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setText(annot.text);
  }, [annot.id, annot.text]);

  useEffect(() => {
    if (autoFocus) taRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (editing) taRef.current?.focus();
  }, [editing]);

  const update = (patch: Partial<Annot>, label: string) =>
    setPageObjects(
      docId,
      pageId,
      { annots: latest.current.list.map((a) => (a.id === latest.current.annot.id ? { ...a, ...patch } : a)) },
      label,
    );

  // never lose a typed comment when the popup is closed by clicking elsewhere
  useEffect(
    () => () => {
      const { text: t, annot: a, list: l } = latest.current;
      if (t !== a.text && l.some((x) => x.id === a.id)) {
        setPageObjects(docId, pageId, { annots: l.map((x) => (x.id === a.id ? { ...x, text: t } : x)) }, "Edytuj komentarz");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [annot.id],
  );

  const sendReply = () => {
    const t = reply.trim();
    if (!t) return;
    update({ replies: [...(annot.replies ?? []), { id: uid("r"), author: getAuthor(), text: t, ts: Date.now() }] }, "Odpowiedz na komentarz");
    setReply("");
  };

  const remove = () => {
    setPageObjects(docId, pageId, { annots: list.filter((a) => a.id !== annot.id) }, "Usuń komentarz");
    setUI({ selAnnot: null });
    onDeleted?.();
  };

  const commit = () => {
    if (text !== annot.text) update({ text }, "Edytuj komentarz");
    if (text.trim()) setEditing(false);
  };

  return (
    <div data-annot-card className="text-[13px] text-[#222]">
      <div className="flex items-center gap-2 pr-5">
        <Avatar annot={annot} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-semibold">{annot.author}</div>
          <div className="text-[11.5px] text-[#777]" title={fmtTs(annot.ts)}>
            {fmtShort(annot.ts)}
            {annot.kind !== "note" && <span> · {KIND_LABEL[annot.kind]}</span>}
            {annot.resolved && <span className="font-semibold text-[#2d9d78]"> · rozwiązany</span>}
          </div>
        </div>
        <div className="relative">
          <button
            title="Więcej opcji"
            aria-label="Więcej opcji komentarza"
            onClick={() => setMenu((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#555] hover:bg-[#ececec]"
          >
            <MoreHorizontal size={16} />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-[96]" onMouseDown={() => setMenu(false)} />
              <div className="absolute right-0 top-8 z-[97] w-[200px] rounded-lg border border-[#d0d0d0] bg-white py-1 shadow-[0_6px_20px_rgba(0,0,0,0.22)]">
                <button
                  onClick={() => {
                    update({ resolved: !annot.resolved }, annot.resolved ? "Wznów komentarz" : "Rozwiąż komentarz");
                    setMenu(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#eef4fd]"
                >
                  <Check size={14} className={annot.resolved ? "text-[#2d9d78]" : "text-[#777]"} /> {annot.resolved ? "Oznacz jako nierozwiązany" : "Oznacz jako rozwiązany"}
                </button>
                <button
                  onClick={() => {
                    setEditing(true);
                    setMenu(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#eef4fd]"
                >
                  <Pencil size={14} className="text-[#777]" /> Edytuj tekst
                </button>
                <div className="flex items-center gap-1 px-3 py-1.5">
                  {ANNOT_COLORS.map((c) => (
                    <button
                      key={c}
                      title="Kolor"
                      onClick={() => update({ color: c }, "Zmień kolor komentarza")}
                      className={`h-4 w-4 rounded-full border ${annot.color === c ? "ring-2 ring-[#1473e6] ring-offset-1" : "border-black/10"}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <div className="my-1 h-px bg-[#e5e5e5]" />
                <button onClick={remove} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-[#b3261e] hover:bg-[#fde8e8]">
                  <Trash2 size={14} /> Usuń
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") (e.target as HTMLElement).blur();
            else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) (e.target as HTMLElement).blur();
          }}
          placeholder="Dodaj komentarz…"
          rows={3}
          className="mt-2 w-full resize-y rounded-md border border-[#1473e6] bg-white p-2 text-[13px] outline-none ring-2 ring-[#1473e6]/15"
        />
      ) : (
        <div onClick={() => setEditing(true)} title="Kliknij, aby edytować" className="mt-1.5 cursor-text whitespace-pre-wrap break-words rounded px-0.5 py-0.5 hover:bg-[#f5f7fb]">
          {annot.text}
        </div>
      )}

      {(annot.replies?.length ?? 0) > 0 && (
        <div className="mt-2 flex flex-col gap-2">
          {annot.replies!.map((r) => (
            <div key={r.id} className="group relative flex gap-2">
              <span className="mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#e6e6e6] text-[11px] font-bold text-[#555]">{initialOf(r.author)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[11.5px] text-[#777]">
                  <b className="truncate text-[#333]">{r.author}</b> · {fmtShort(r.ts)}
                  <button className="ml-auto hidden text-[#b33] group-hover:block" title="Usuń odpowiedź" onClick={() => update({ replies: annot.replies!.filter((x) => x.id !== r.id) }, "Usuń odpowiedź")}>
                    <Trash2 size={11} />
                  </button>
                </div>
                <div className="whitespace-pre-wrap break-words text-[12.5px]">{r.text}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex items-center gap-1.5">
        <CornerDownRight size={13} className="shrink-0 text-[#999]" />
        <input
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") sendReply();
          }}
          placeholder="Odpowiedz"
          className="h-7 min-w-0 flex-1 rounded-md border border-[#cfcfcf] px-2 text-[12.5px] outline-none focus:border-[#1473e6]"
        />
        {reply.trim() && (
          <button onClick={sendReply} className="h-7 rounded-md bg-[#1473e6] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0d66d0]">
            Opublikuj
          </button>
        )}
      </div>
    </div>
  );
}
