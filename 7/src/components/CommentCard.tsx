import { useEffect, useRef, useState } from "react";
import { Check, CornerDownRight, Highlighter, MessageSquare, MoveUpRight, Minus, Pencil, Square, Circle, StickyNote, Strikethrough, Trash2, Underline } from "lucide-react";
import type { Annot, AnnotKind } from "../lib/types";
import { ANNOT_COLORS, KIND_LABEL, fmtTs, getAuthor } from "../lib/annotUtil";
import { uid } from "../lib/pdf";
import { useStore } from "../store";

export function KindIcon({ kind, size = 15, color }: { kind: AnnotKind; size?: number; color?: string }) {
  const p = { size, color, strokeWidth: 1.9 };
  switch (kind) {
    case "note":
      return <StickyNote {...p} />;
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
      return <MessageSquare {...p} />;
  }
}

/** Edit form of one comment: text, colour, replies, resolve and delete. Used in the side panel and in the popup on the page. */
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
  const latest = useRef({ text, annot, list });
  latest.current = { text, annot, list };
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setText(annot.text);
  }, [annot.id, annot.text]);

  useEffect(() => {
    if (autoFocus) taRef.current?.focus();
  }, [autoFocus]);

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

  return (
    <div data-annot-card className="text-[12.5px] text-[#222]">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white" style={{ background: annot.color }}>
          <KindIcon kind={annot.kind} size={13} color={annot.color === "#f5c400" ? "#222" : "#fff"} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-semibold">{annot.author}</div>
          <div className="text-[11px] text-[#777]">
            {KIND_LABEL[annot.kind]} · {fmtTs(annot.ts)}
          </div>
        </div>
        <button
          title={annot.resolved ? "Oznacz jako nierozwiązane" : "Oznacz jako rozwiązane"}
          onClick={() => update({ resolved: !annot.resolved }, annot.resolved ? "Wznów komentarz" : "Rozwiąż komentarz")}
          className={`flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#ececec] ${annot.resolved ? "text-[#2d9d78]" : "text-[#888]"}`}
        >
          <Check size={15} />
        </button>
        <button
          title="Usuń komentarz"
          onClick={() => {
            setPageObjects(docId, pageId, { annots: list.filter((a) => a.id !== annot.id) }, "Usuń komentarz");
            setUI({ selAnnot: null });
            onDeleted?.();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[#888] hover:bg-[#fde8e8] hover:text-[#c62828]"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <textarea
        ref={taRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== annot.text && update({ text }, "Edytuj komentarz")}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") (e.target as HTMLElement).blur();
        }}
        placeholder="Dodaj komentarz…"
        rows={3}
        className="mt-2 w-full resize-y rounded-md border border-[#cfcfcf] bg-white p-2 text-[12.5px] outline-none focus:border-[#1473e6]"
      />

      <div className="mt-1.5 flex items-center gap-1">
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

      {(annot.replies?.length ?? 0) > 0 && (
        <div className="mt-2 flex flex-col gap-1.5 border-l-2 border-[#e1e1e1] pl-2.5">
          {annot.replies!.map((r) => (
            <div key={r.id} className="group relative rounded-md bg-[#f5f6f8] px-2 py-1.5">
              <div className="flex items-center gap-1 text-[11px] text-[#777]">
                <CornerDownRight size={11} />
                <b className="text-[#333]">{r.author}</b> · {fmtTs(r.ts)}
                <button
                  className="ml-auto hidden text-[#b33] group-hover:block"
                  title="Usuń odpowiedź"
                  onClick={() => update({ replies: annot.replies!.filter((x) => x.id !== r.id) }, "Usuń odpowiedź")}
                >
                  <Trash2 size={11} />
                </button>
              </div>
              <div className="whitespace-pre-wrap break-words">{r.text}</div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 flex gap-1.5">
        <input
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") sendReply();
          }}
          placeholder="Odpowiedz…"
          className="h-7 min-w-0 flex-1 rounded-md border border-[#cfcfcf] px-2 text-[12px] outline-none focus:border-[#1473e6]"
        />
        <button
          onClick={sendReply}
          disabled={!reply.trim()}
          className="h-7 rounded-md bg-[#1473e6] px-2.5 text-[12px] font-semibold text-white disabled:bg-[#b9cfe9]"
        >
          Wyślij
        </button>
      </div>
    </div>
  );
}
