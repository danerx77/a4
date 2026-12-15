import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Bold, Check, GripVertical, Trash2, Underline } from "lucide-react";
import type { DocState, FontId, PageItem, TextEdit } from "../lib/types";
import { getTextLines, uid, type TextLine } from "../lib/pdf";
import { uiFontStack } from "../lib/pdfText";
import { FONTS, FONT_SIZES } from "../lib/headerFooter";
import { LINE_H, sampleColors } from "../lib/textEdit";
import { useStore } from "../store";

/** Frame with the size of the un-rotated page, rotated like the page itself. Children use px = pt * scale. */
function frameStyle(page: PageItem, scale: number): CSSProperties {
  return {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: page.w * scale,
    height: page.h * scale,
    transform: `translate(-50%, -50%) rotate(${page.rotation}deg)`,
  };
}

const fontCss = (t: Pick<TextEdit, "font" | "bold" | "size">, scale: number): CSSProperties => ({
  fontFamily: uiFontStack(t.font),
  fontWeight: t.bold ? 700 : 400,
  fontSize: t.size * scale,
  lineHeight: LINE_H,
});

function EditVisual({
  t,
  scale,
  onPointerDown,
}: {
  t: TextEdit;
  scale: number;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  return (
    <>
      {t.cover && (
        <div
          style={{
            position: "absolute",
            left: t.cover.x * scale,
            top: t.cover.y * scale,
            width: t.cover.w * scale,
            height: t.cover.h * scale,
            background: t.cover.color,
          }}
        />
      )}
      <div
        onPointerDown={onPointerDown}
        title={onPointerDown ? "Kliknij, aby edytować" : undefined}
        className={onPointerDown ? "cursor-text rounded-[2px] hover:outline hover:outline-1 hover:outline-[#1473e6]/60" : undefined}
        style={{
          position: "absolute",
          left: t.x * scale,
          top: t.y * scale,
          ...fontCss(t, scale),
          minWidth: onPointerDown ? t.size * scale * 0.6 : undefined,
          color: t.color,
          whiteSpace: "pre",
          textDecoration: t.underline ? "underline" : "none",
          pointerEvents: onPointerDown ? "auto" : "none",
        }}
      >
        {t.text || (onPointerDown ? "\u00a0" : "")}
      </div>
    </>
  );
}

/** Read-only rendering of text added by the user (thumbnails, viewer without the text tool). */
export function EditsOverlay({ page, scale }: { page: PageItem; scale: number }) {
  if (!page.texts?.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div style={frameStyle(page, scale)}>
        {page.texts.map((t) => (
          <EditVisual key={t.id} t={t} scale={scale} />
        ))}
      </div>
    </div>
  );
}

function toLocal(e: { clientX: number; clientY: number }, frame: HTMLElement, page: PageItem, scale: number) {
  const r = frame.getBoundingClientRect();
  const dx = e.clientX - (r.left + r.width / 2);
  const dy = e.clientY - (r.top + r.height / 2);
  const a = (page.rotation * Math.PI) / 180;
  const lx = dx * Math.cos(a) + dy * Math.sin(a);
  const ly = -dx * Math.sin(a) + dy * Math.cos(a);
  return { x: lx / scale + page.w / 2, y: ly / scale + page.h / 2 };
}

interface Editing {
  draft: TextEdit;
  /** serialized initial state – nothing is saved when it did not change */
  initial: string;
  /** the text already exists in page.texts */
  stored: boolean;
}

const btn =
  "flex h-7 w-7 items-center justify-center rounded-md text-[#333] hover:bg-[#ececec] data-[on=true]:bg-[#d6e6fb] data-[on=true]:text-[#0b4fa8]";

function Toolbar({
  anchor,
  draft,
  patch,
  onDelete,
  onDone,
}: {
  anchor: HTMLElement | null;
  draft: TextEdit;
  patch: (p: Partial<TextEdit>) => void;
  onDelete: () => void;
  onDone: () => void;
}) {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    window.addEventListener("scroll", f, true);
    window.addEventListener("resize", f);
    return () => {
      window.removeEventListener("scroll", f, true);
      window.removeEventListener("resize", f);
    };
  }, []);
  useLayoutEffect(() => force((n) => n + 1), [draft.x, draft.y, draft.text, draft.size]);
  if (!anchor) return null;
  const r = anchor.getBoundingClientRect();
  const W = 470;
  const left = Math.max(8, Math.min(window.innerWidth - W - 8, r.left - 4));
  const top = r.top - 52 < 8 ? r.bottom + 10 : r.top - 52;
  const sizes = FONT_SIZES.includes(draft.size) ? FONT_SIZES : [...FONT_SIZES, draft.size].sort((a, b) => a - b);
  return createPortal(
    <div
      data-text-editor
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-[130] flex items-center gap-1 rounded-xl border border-[#cfcfcf] bg-white px-2 py-1.5 shadow-xl"
      style={{ left, top, width: W }}
    >
      <select
        value={draft.font}
        onChange={(e) => patch({ font: e.target.value as FontId })}
        className="h-7 rounded-md border border-[#c9c9c9] bg-white px-1 text-[12.5px] outline-none focus:border-[#1473e6]"
        title="Czcionka"
      >
        {FONTS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </select>
      <select
        value={draft.size}
        onChange={(e) => patch({ size: Number(e.target.value) })}
        className="h-7 w-[58px] rounded-md border border-[#c9c9c9] bg-white px-1 text-[12.5px] outline-none focus:border-[#1473e6]"
        title="Rozmiar (pt)"
      >
        {sizes.map((s) => (
          <option key={s} value={s}>
            {Math.round(s * 10) / 10}
          </option>
        ))}
      </select>
      <button className={btn} data-on={draft.bold} title="Pogrubienie" onClick={() => patch({ bold: !draft.bold })}>
        <Bold size={15} />
      </button>
      <button className={btn} data-on={draft.underline} title="Podkreślenie" onClick={() => patch({ underline: !draft.underline })}>
        <Underline size={15} />
      </button>
      <input
        type="color"
        value={draft.color}
        onChange={(e) => patch({ color: e.target.value })}
        className="h-7 w-8 cursor-pointer rounded-md border border-[#c9c9c9] bg-white p-0.5"
        title="Kolor tekstu"
      />
      {draft.cover && (
        <input
          type="color"
          value={draft.cover.color}
          onChange={(e) => patch({ cover: { ...draft.cover!, color: e.target.value } })}
          className="h-7 w-8 cursor-pointer rounded-md border border-[#c9c9c9] bg-white p-0.5"
          title="Kolor tła pod tekstem (zasłania oryginał)"
        />
      )}
      <div className="mx-1 h-5 w-px bg-[#dcdcdc]" />
      <button className={`${btn} hover:!bg-[#fde8e8] hover:!text-[#c62828]`} title="Usuń / przywróć oryginał" onClick={onDelete}>
        <Trash2 size={15} />
      </button>
      <button
        onClick={onDone}
        className="ml-auto flex h-7 items-center gap-1 rounded-md bg-[#1473e6] px-2.5 text-[12.5px] font-semibold text-white hover:bg-[#0d66d0]"
      >
        <Check size={14} /> Gotowe
      </button>
    </div>,
    document.body,
  );
}

/** Interactive layer: click existing text to edit it, click an empty spot to add new text. */
export function TextEditorLayer({ doc, page, width }: { doc: DocState; page: PageItem; width: number }) {
  const { setText, removeText } = useStore();
  const frameRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [lines, setLines] = useState<TextLine[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const editingRef = useRef<Editing | null>(null);
  editingRef.current = editing;
  const pw = page.rotation % 180 !== 0 ? page.h : page.w;
  const scale = width / pw;

  useEffect(() => {
    let alive = true;
    setLines([]);
    if (page.src) {
      getTextLines(page.src, page.index)
        .then((l) => alive && setLines(l))
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [page.src, page.index]);

  const covers = useMemo(() => {
    const list = (page.texts ?? []).filter((t) => t.cover).map((t) => t.cover!);
    if (editing?.draft.cover) list.push(editing.draft.cover);
    return list;
  }, [page.texts, editing]);

  const freeLines = useMemo(
    () =>
      lines.filter((l) => {
        const cx = l.x + l.w / 2;
        const cy = l.y + l.h / 2;
        return !covers.some((c) => cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h);
      }),
    [lines, covers],
  );

  const close = useCallback(
    (save: boolean) => {
      const ed = editingRef.current;
      if (!ed) return;
      editingRef.current = null;
      setEditing(null);
      if (!save) return;
      const d = ed.draft;
      if (JSON.stringify(d) === ed.initial) return;
      if (!d.text.trim() && !d.cover) {
        if (ed.stored) removeText(doc.id, page.id, d.id);
        return;
      }
      setText(doc.id, page.id, d);
    },
    [doc.id, page.id, removeText, setText],
  );

  // any press outside of the editor box / toolbar finishes editing
  useEffect(() => {
    if (!editing) return;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-text-editor]")) return;
      close(true);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [!!editing, close]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => close(true), [close]);

  const begin = (draft: TextEdit, stored: boolean) => {
    setEditing({ draft, initial: stored ? JSON.stringify(draft) : JSON.stringify({ ...draft, text: draft.cover ? draft.text : "" }), stored });
    window.setTimeout(() => {
      const ta = taRef.current;
      if (ta) {
        ta.focus();
        if (draft.text) ta.select();
      }
    }, 20);
  };

  const patch = (p: Partial<TextEdit>) => setEditing((ed) => (ed ? { ...ed, draft: { ...ed.draft, ...p } } : ed));

  const startFromLine = (l: TextLine, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const canvas = frameRef.current?.closest("[data-page-idx]")?.querySelector("canvas") ?? null;
    const pad = Math.max(1, l.size * 0.08);
    const rect = { x: l.x - pad, y: l.y, w: l.w + pad * 2, h: l.h };
    const cols =
      page.rotation === 0
        ? sampleColors(canvas, width, { x: rect.x * scale, y: rect.y * scale, w: rect.w * scale, h: rect.h * scale })
        : { bg: "#ffffff", fg: "#000000" };
    const draft: TextEdit = {
      id: uid("t"),
      x: l.x,
      y: l.base - l.size * (FONTS.find((f) => f.id === l.font)!.baseline + (LINE_H - 1) / 2),
      text: l.str,
      font: l.font,
      bold: l.bold,
      underline: false,
      size: Math.round(l.size * 10) / 10,
      color: cols.fg,
      cover: { ...rect, color: cols.bg },
    };
    close(true);
    begin(draft, false);
  };

  const startNew = (e: React.PointerEvent) => {
    if (e.button !== 0 || !frameRef.current) return;
    const p = toLocal(e, frameRef.current, page, scale);
    const size = 14;
    const draft: TextEdit = {
      id: uid("t"),
      x: Math.max(0, Math.min(page.w - 20, p.x)),
      y: Math.max(0, Math.min(page.h - size, p.y - size * 0.6)),
      text: "",
      font: "arial",
      bold: false,
      underline: false,
      size,
      color: "#000000",
    };
    close(true);
    begin(draft, false);
  };

  const startStored = (t: TextEdit, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    close(true);
    begin(t, true);
  };

  const startMove = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ed = editingRef.current;
    if (!ed || !frameRef.current) return;
    const p0 = toLocal(e, frameRef.current, page, scale);
    const ox = p0.x - ed.draft.x;
    const oy = p0.y - ed.draft.y;
    const move = (ev: PointerEvent) => {
      const p = toLocal(ev, frameRef.current!, page, scale);
      patch({ x: p.x - ox, y: p.y - oy });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const d = editing?.draft;

  return (
    <div className="absolute inset-0 cursor-text overflow-hidden" onPointerDown={startNew}>
      <div ref={frameRef} style={frameStyle(page, scale)}>
        {(page.texts ?? []).map((t) =>
          d && d.id === t.id ? null : <EditVisual key={t.id} t={t} scale={scale} onPointerDown={(e) => startStored(t, e)} />,
        )}

        {freeLines.map((l, i) => (
          <div
            key={i}
            onPointerDown={(e) => startFromLine(l, e)}
            title="Kliknij, aby edytować ten tekst"
            className="absolute cursor-text rounded-[2px] outline-dashed outline-1 outline-[#1473e6]/25 hover:bg-[#1473e6]/10 hover:outline-[#1473e6]"
            style={{ left: l.x * scale, top: l.y * scale, width: l.w * scale, height: l.h * scale }}
          />
        ))}

        {d && (
          <>
            {d.cover && (
              <div
                style={{
                  position: "absolute",
                  left: d.cover.x * scale,
                  top: d.cover.y * scale,
                  width: d.cover.w * scale,
                  height: d.cover.h * scale,
                  background: d.cover.color,
                }}
              />
            )}
            <div
              ref={boxRef}
              data-text-editor
              onPointerDown={(e) => e.stopPropagation()}
              className="cursor-text"
              style={{
                position: "absolute",
                left: d.x * scale,
                top: d.y * scale,
                display: "inline-grid",
                outline: "1.5px dashed #1473e6",
                outlineOffset: 2,
              }}
            >
              <div
                aria-hidden
                style={{ ...fontCss(d, scale), gridArea: "1 / 1", visibility: "hidden", whiteSpace: "pre", minWidth: d.size * scale * 3, padding: 0 }}
              >
                {d.text + " "}
              </div>
              <textarea
                ref={taRef}
                value={d.text}
                rows={1}
                spellCheck={false}
                onChange={(e) => patch({ text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
                    e.preventDefault();
                    close(true);
                  }
                }}
                style={{
                  ...fontCss(d, scale),
                  gridArea: "1 / 1",
                  color: d.color,
                  textDecoration: d.underline ? "underline" : "none",
                  whiteSpace: "pre",
                  resize: "none",
                  overflow: "hidden",
                  background: "transparent",
                  border: 0,
                  outline: 0,
                  padding: 0,
                  margin: 0,
                  width: "100%",
                  height: "100%",
                }}
              />
              <div
                onPointerDown={startMove}
                title="Przeciągnij, aby przesunąć"
                className="absolute flex h-5 w-4 cursor-move items-center justify-center rounded bg-[#1473e6] text-white"
                style={{ left: -26, top: 0 }}
              >
                <GripVertical size={12} />
              </div>
            </div>
            <Toolbar
              anchor={boxRef.current}
              draft={d}
              patch={patch}
              onDone={() => close(true)}
              onDelete={() => {
                const ed = editingRef.current;
                if (ed?.stored) removeText(doc.id, page.id, ed.draft.id);
                close(false);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
