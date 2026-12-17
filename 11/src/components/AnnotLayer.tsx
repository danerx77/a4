import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Annot, AnnotKind, AnnotQuad, DocState, PageItem } from "../lib/types";
import { getTextLines, uid } from "../lib/pdf";
import { boundsOf, defaultsFor, getAuthor, getPin, moveAnnot } from "../lib/annotUtil";
import { frameStyle, toLocal } from "./TextLayer";
import { CommentCard } from "./CommentCard";
import { useStore } from "../store";

type Pt = { x: number; y: number };

interface Draft {
  kind: AnnotKind;
  a: Pt;
  b: Pt;
  pts: Pt[];
}

/** size of the comment icon on the screen, css px */
const NOTE_PX = 24;

/** text markup: turns a dragged rectangle into one rectangle per (partly) selected line of text */
async function quadsFor(page: PageItem, a: Pt, b: Pt): Promise<AnnotQuad[]> {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  const start = a.y <= b.y ? a : b;
  const end = a.y <= b.y ? b : a;
  let lines: Awaited<ReturnType<typeof getTextLines>> = [];
  if (page.src) {
    try {
      lines = await getTextLines(page.src, page.index);
    } catch {
      lines = [];
    }
  }
  const hit = lines.filter((l) => l.y + l.h > y0 && l.y < y1 && l.x + l.w > x0 && l.x < x1);
  if (!hit.length) return [{ x: x0, y: y0, w: Math.max(4, x1 - x0), h: Math.max(8, y1 - y0) }];
  const out: AnnotQuad[] = [];
  for (const l of hit) {
    const isFirst = start.y >= l.y && start.y <= l.y + l.h;
    const isLast = end.y >= l.y && end.y <= l.y + l.h;
    let from = l.x;
    let to = l.x + l.w;
    if (isFirst && isLast) {
      from = Math.max(l.x, x0);
      to = Math.min(l.x + l.w, x1);
    } else if (isFirst) from = Math.max(l.x, start.x);
    else if (isLast) to = Math.min(l.x + l.w, end.x);
    if (to - from > 1) out.push({ x: from, y: l.y, w: to - from, h: l.h });
  }
  return out.length ? out : [{ x: x0, y: y0, w: Math.max(4, x1 - x0), h: Math.max(8, y1 - y0) }];
}

function arrowHead(p0: Pt, p1: Pt, size: number): string {
  const ang = Math.atan2(p0.y - p1.y, p0.x - p1.x);
  const a = (d: number): Pt => ({ x: p1.x + size * Math.cos(ang + d), y: p1.y + size * Math.sin(ang + d) });
  const l = a(0.45);
  const r = a(-0.45);
  return `${l.x},${l.y} ${p1.x},${p1.y} ${r.x},${r.y}`;
}

function Shape({ a, dx = 0, dy = 0, preview, ns }: { a: Annot; dx?: number; dy?: number; preview?: boolean; ns: number }) {
  const m = dx || dy ? moveAnnot(a, dx, dy) : a;
  const common = { stroke: a.color, strokeWidth: a.width, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (a.kind) {
    case "highlight":
      return (
        <g style={{ mixBlendMode: "multiply" }} opacity={a.opacity}>
          {(m.quads ?? [m]).map((q, i) => (
            <rect key={i} x={q.x} y={q.y} width={q.w} height={q.h} fill={a.color} />
          ))}
        </g>
      );
    case "underline":
    case "strike":
      return (
        <g>
          {(m.quads ?? [m]).map((q, i) => {
            const y = q.y + q.h * (a.kind === "underline" ? 0.9 : 0.55);
            return <line key={i} x1={q.x} x2={q.x + q.w} y1={y} y2={y} {...common} />;
          })}
        </g>
      );
    case "rect":
      return <rect x={m.x} y={m.y} width={m.w} height={m.h} {...common} />;
    case "ellipse":
      return <ellipse cx={m.x + m.w / 2} cy={m.y + m.h / 2} rx={m.w / 2} ry={m.h / 2} {...common} />;
    case "line":
    case "arrow": {
      const [p0, p1] = [m.points![0], m.points![m.points!.length - 1]];
      return (
        <g {...common}>
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} />
          {a.kind === "arrow" && <polyline points={arrowHead(p0, p1, 5 + a.width * 2.2)} />}
        </g>
      );
    }
    case "ink":
      return <polyline points={m.points!.map((p) => `${p.x},${p.y}`).join(" ")} {...common} />;
    case "note":
      // Adobe style speech bubble: always the same size on the screen, whatever the zoom is (ns = size in pt)
      return (
        <g opacity={preview ? 0.6 : 1} transform={`translate(${m.x} ${m.y}) scale(${ns / 24})`}>
          <path d="M5 2.5 H19 A3.5 3.5 0 0 1 22.5 6 V14.5 A3.5 3.5 0 0 1 19 18 H11.5 L6.2 22.6 V18 H5 A3.5 3.5 0 0 1 1.5 14.5 V6 A3.5 3.5 0 0 1 5 2.5 Z" fill={a.color} stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
          <path d="M5 2.5 H19 A3.5 3.5 0 0 1 22.5 6 V14.5 A3.5 3.5 0 0 1 19 18 H11.5 L6.2 22.6 V18 H5 A3.5 3.5 0 0 1 1.5 14.5 V6 A3.5 3.5 0 0 1 5 2.5 Z" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={0.6} strokeLinejoin="round" />
          {[7, 12, 17].map((cx) => (
            <circle key={cx} cx={cx} cy={10.2} r={1.35} fill="#fff" />
          ))}
          {a.resolved && (
            <g>
              <circle cx={22} cy={3} r={4.6} fill="#2d9d78" stroke="#fff" strokeWidth={1} />
              <path d="M19.8 3 L21.4 4.6 L24.2 1.6" fill="none" stroke="#fff" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}
        </g>
      );
  }
}

function hitStyle(a: Annot): { stroke: string; strokeWidth: number; fill: string } {
  return { stroke: "transparent", strokeWidth: Math.max(10, a.width + 8), fill: "transparent" };
}

function bboxPad(a: Annot, ns: number) {
  const b = a.kind === "note" ? { x: a.x, y: a.y, w: ns, h: ns } : a.quads?.length ? boundsOf(a.quads) : { x: a.x, y: a.y, w: a.w, h: a.h };
  const p = 3 + a.width / 2;
  return { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p };
}

/** Comments / markup of one page: shows them and – when a comment tool is active – lets the user draw new ones. */
export function AnnotLayer({ doc, page, width, passive }: { doc: DocState; page: PageItem; width: number; passive?: boolean }) {
  const { ui, setUI, setPageObjects } = useStore();
  const frameRef = useRef<HTMLDivElement>(null);
  const pw = page.rotation % 180 !== 0 ? page.h : page.w;
  const scale = width / pw;
  const annots = page.annots ?? [];
  const NOTE = NOTE_PX / scale;
  const tool = ui.annotTool;
  const drawing = ui.commentTool && tool !== "select";
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const [live, setLive] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [, force] = useState(0);

  const commit = (list: Annot[], label: string) => setPageObjects(doc.id, page.id, { annots: list }, label);

  const makeAnnot = (kind: AnnotKind, geo: Partial<Annot>): Annot => ({
    id: uid("a"),
    kind,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    color: ui.annotColor,
    ...defaultsFor(kind),
    text: "",
    author: getAuthor(),
    ts: Date.now(),
    ...geo,
  });

  // Delete / Escape for the selected comment of this page
  useEffect(() => {
    const mine = annots.find((a) => a.id === ui.selAnnot);
    if (!mine) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        commit(annots.filter((a) => a.id !== mine.id), "Usuń komentarz");
        setUI({ selAnnot: null });
        setCard(null);
      } else if (e.key === "Escape") {
        setUI({ selAnnot: null });
        setCard(null);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // keep the popup attached to its comment while scrolling / zooming
  useEffect(() => {
    if (!card) return;
    const f = () => force((n) => n + 1);
    window.addEventListener("scroll", f, true);
    window.addEventListener("resize", f);
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-annot-card], [data-annot]")) return;
      setCard(null);
    };
    document.addEventListener("pointerdown", down, true);
    return () => {
      window.removeEventListener("scroll", f, true);
      window.removeEventListener("resize", f);
      document.removeEventListener("pointerdown", down, true);
    };
  }, [card]);

  useEffect(() => {
    if (ui.selAnnot === null) setCard(null);
  }, [ui.selAnnot]);

  // the popup needs the freshly rendered element of a just created comment
  useEffect(() => {
    if (card) force((n) => n + 1);
  }, [card, annots.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!frameRef.current || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toLocal(e, frameRef.current, page, scale);
    const d: Draft = { kind: tool as AnnotKind, a: p, b: p, pts: [p] };
    draftRef.current = d;
    setDraft(d);
  };

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = draftRef.current;
    if (!d || !frameRef.current) return;
    const p = toLocal(e, frameRef.current, page, scale);
    const last = d.pts[d.pts.length - 1];
    const pts = d.kind === "ink" && Math.hypot(p.x - last.x, p.y - last.y) > 0.8 ? [...d.pts, p] : d.pts;
    const next = { ...d, b: p, pts };
    draftRef.current = next;
    setDraft(next);
  };

  const up = async (e: React.PointerEvent<HTMLDivElement>) => {
    const d = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (!d || !frameRef.current) return;
    const p = toLocal(e, frameRef.current, page, scale);
    const a = d.a;
    const dist = Math.hypot(p.x - a.x, p.y - a.y);
    let created: Annot | null = null;
    switch (d.kind) {
      case "note":
        created = makeAnnot("note", { x: Math.max(0, Math.min(page.w - NOTE, a.x)), y: Math.max(0, Math.min(page.h - NOTE, a.y)), w: NOTE, h: NOTE });
        break;
      case "highlight":
      case "underline":
      case "strike": {
        if (dist < 4) break;
        const quads = await quadsFor(page, a, p);
        created = makeAnnot(d.kind, { ...boundsOf(quads), quads });
        break;
      }
      case "rect":
      case "ellipse":
        if (Math.abs(p.x - a.x) < 4 || Math.abs(p.y - a.y) < 4) break;
        created = makeAnnot(d.kind, { x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(p.x - a.x), h: Math.abs(p.y - a.y) });
        break;
      case "line":
      case "arrow": {
        if (dist < 5) break;
        const pts = [a, p];
        created = makeAnnot(d.kind, { ...boundsOf([{ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(p.x - a.x), h: Math.abs(p.y - a.y) }]), points: pts });
        break;
      }
      case "ink": {
        const pts = [...d.pts, p];
        if (pts.length < 2) break;
        const xs = pts.map((q) => q.x);
        const ys = pts.map((q) => q.y);
        created = makeAnnot("ink", { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), points: pts });
        break;
      }
    }
    if (!created) return;
    const cur = annots;
    commit([...cur, created], `Dodaj: ${created.kind === "note" ? "notatkę" : "komentarz"}`);
    setUI({ selAnnot: created.id, ...(created.kind === "note" && !getPin() ? { annotTool: "select" as const } : {}) });
    if (created.kind === "note") setCard(created.id);
  };

  const startMove = (a: Annot, e: React.PointerEvent) => {
    e.stopPropagation();
    if (drawing) return;
    setUI({ selAnnot: a.id });
    if (a.kind === "note" || !ui.commentTool) setCard(a.id);
    if (!ui.commentTool || !frameRef.current) return;
    e.preventDefault();
    const frame = frameRef.current;
    const p0 = toLocal(e, frame, page, scale);
    let moved = false;
    let last = { dx: 0, dy: 0 };
    const mv = (ev: PointerEvent) => {
      const p = toLocal(ev, frame, page, scale);
      last = { dx: p.x - p0.x, dy: p.y - p0.y };
      if (Math.hypot(last.dx, last.dy) > 2) moved = true;
      if (moved) setLive({ id: a.id, ...last });
    };
    const end = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", end);
      setLive(null);
      if (moved) commit(annots.map((x) => (x.id === a.id ? moveAnnot(x, last.dx, last.dy) : x)), "Przesuń komentarz");
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", end);
  };

  const sel = annots.find((a) => a.id === ui.selAnnot);
  const cardAnnot = card ? annots.find((a) => a.id === card) : undefined;
  const cardEl = cardAnnot ? document.querySelector<HTMLElement>(`[data-annot="${cardAnnot.id}"]`) : null;

  const draftAnnot: Annot | null = draft
    ? (() => {
        const { a, b } = draft;
        const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
        const base = makeAnnot(draft.kind, { ...rect, points: draft.kind === "ink" ? draft.pts : [a, b] });
        if (draft.kind === "highlight" || draft.kind === "underline" || draft.kind === "strike") return { ...base, quads: [{ ...rect, h: Math.max(rect.h, 10) }], opacity: 0.25 };
        if (draft.kind === "note") return { ...base, x: a.x, y: a.y };
        return base;
      })()
    : null;

  if (!annots.length && !drawing && !draft) return null;

  return (
    <>
      <div ref={frameRef} style={frameStyle(page, scale)} className="pointer-events-none">
        <svg width={page.w * scale} height={page.h * scale} viewBox={`0 0 ${page.w} ${page.h}`} className="absolute left-0 top-0 overflow-visible">
          {annots.map((a) => {
            const l = live?.id === a.id ? live : null;
            const selected = sel?.id === a.id;
            const box = bboxPad(l ? moveAnnot(a, l.dx, l.dy) : a, NOTE);
            return (
              <g
                key={a.id}
                data-annot={a.id}
                style={{ pointerEvents: drawing || passive ? "none" : "auto", cursor: ui.commentTool ? "move" : "pointer" }}
                onPointerDown={(e) => startMove(a, e)}
                onDoubleClick={() => setCard(a.id)}
                opacity={a.resolved ? 0.45 : 1}
              >
                <title>{`${a.author}: ${a.text || ""}`.trim()}</title>
                <Shape a={a} dx={l?.dx} dy={l?.dy} ns={NOTE} />
                <g {...hitStyle(a)} style={{ pointerEvents: "stroke" }}>
                  {a.kind === "ink" || a.kind === "line" || a.kind === "arrow" ? (
                    <polyline points={(a.points ?? []).map((p) => `${p.x + (l?.dx ?? 0)},${p.y + (l?.dy ?? 0)}`).join(" ")} fill="none" stroke="transparent" strokeWidth={Math.max(10, a.width + 8)} style={{ pointerEvents: "stroke" }} />
                  ) : (
                    <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="transparent" stroke="none" style={{ pointerEvents: a.kind === "rect" || a.kind === "ellipse" ? "stroke" : "all" }} />
                  )}
                </g>
                {(a.kind === "rect" || a.kind === "ellipse") && (
                  <rect x={a.x + (l?.dx ?? 0)} y={a.y + (l?.dy ?? 0)} width={a.w} height={a.h} fill="none" stroke="transparent" strokeWidth={10} style={{ pointerEvents: "stroke" }} />
                )}
                {selected && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#1473e6" strokeWidth={1} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />}
              </g>
            );
          })}
          {draftAnnot && <Shape a={draftAnnot} preview ns={NOTE} />}
        </svg>
      </div>

      {drawing && (
        <div
          className="absolute inset-0 z-10 touch-none"
          style={{ cursor: tool === "note" ? "copy" : tool === "highlight" || tool === "underline" || tool === "strike" ? "text" : "crosshair" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={(e) => void up(e)}
          onPointerCancel={() => {
            draftRef.current = null;
            setDraft(null);
          }}
        />
      )}

      {cardAnnot && cardEl && createPortal(<Popup anchor={cardEl} onClose={() => setCard(null)}><CommentCard docId={doc.id} pageId={page.id} annot={cardAnnot} list={annots} autoFocus onDeleted={() => setCard(null)} /></Popup>, document.body)}
    </>
  );
}

function Popup({ anchor, onClose, children }: { anchor: HTMLElement; onClose: () => void; children: React.ReactNode }) {
  const r = anchor.getBoundingClientRect();
  const W = 310;
  const left = Math.max(8, Math.min(window.innerWidth - W - 8, r.right + 10 > window.innerWidth - W ? r.left - W - 10 : r.right + 10));
  const top = Math.max(8, Math.min(window.innerHeight - 260, r.top - 8));
  return (
    <div data-annot-card style={{ left, top, width: W }} className="fixed z-[95] rounded-lg border border-[#c8c8c8] bg-white shadow-[0_6px_24px_rgba(0,0,0,0.28)]">
      <button onClick={onClose} className="absolute right-1 top-1 z-10 rounded p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij okno komentarza" title="Zamknij">
        <X size={13} />
      </button>
      <div className="p-3">{children}</div>
    </div>
  );
}
