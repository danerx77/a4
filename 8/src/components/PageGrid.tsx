import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Copy,
  FileInput,
  FilePlus2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Eye,
} from "lucide-react";
import { useStore } from "../store";
import type { DocState, PageItem } from "../lib/types";
import { PageFace } from "./PageFace";
import { stampsFor } from "../lib/headerFooter";
import { pageDims } from "../lib/pdf";
import { Menu, type MenuItem } from "./Menu";
import { srcColor, transferItems } from "../lib/menus";
import { pickFiles } from "../lib/picker";

const DRAG_MIME = "application/x-pdfcraft-pages";

interface DropTarget {
  card: number;
  side: "before" | "after";
  index: number;
  copy: boolean;
}

interface CardApi {
  select: (page: PageItem, idx: number, e: React.MouseEvent) => void;
  dragStart: (e: React.DragEvent, page: PageItem, face: HTMLElement | null) => void;
  dragEnd: () => void;
  context: (e: React.MouseEvent, page: PageItem) => void;
  quick: (kind: "ccw" | "cw" | "dup" | "del", page: PageItem) => void;
  open: (idx: number) => void;
}

function makeDragImage(face: HTMLElement, count: number) {
  const rect = face.getBoundingClientRect();
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;top:-3000px;left:-3000px;pointer-events:none;";
  const box = document.createElement("div");
  box.style.cssText = `position:relative;width:${rect.width + 30}px;height:${rect.height + 30}px;`;
  const layers = Math.min(count, 3);
  for (let k = layers - 1; k >= 0; k--) {
    const c = face.cloneNode(true) as HTMLElement;
    c.style.position = "absolute";
    c.style.left = `${10 + k * 5}px`;
    c.style.top = `${10 - k * 3}px`;
    c.style.transform = `rotate(${k === 0 ? 0 : k % 2 ? 3 : -3}deg)`;
    c.style.boxShadow = "0 3px 10px rgba(0,0,0,.35)";
    c.style.outline = k === 0 ? "2px solid #1473e6" : "none";
    box.appendChild(c);
  }
  if (count > 1) {
    const b = document.createElement("div");
    b.textContent = String(count);
    b.style.cssText =
      "position:absolute;top:0;right:0;min-width:24px;height:24px;padding:0 7px;border-radius:12px;background:#1473e6;color:#fff;font:600 13px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.4);";
    box.appendChild(b);
  }
  wrap.appendChild(box);
  document.body.appendChild(wrap);
  return { el: wrap, x: rect.width / 2 + 10, y: rect.height / 2 + 10 };
}

interface CardProps {
  page: PageItem;
  idx: number;
  doc: DocState;
  W: number;
  frameH: number;
  selected: boolean;
  dim: boolean;
  dropSide: "before" | "after" | null;
  multiSrc: boolean;
  api: MutableRefObject<CardApi>;
}

const PageCard = memo(function PageCard({ page, idx, doc, W, frameH, selected, dim, dropSide, multiSrc, api }: CardProps) {
  const faceRef = useRef<HTMLDivElement>(null);
  const vis = pageDims(page);
  const s = Math.min((W - 22) / vis.w, (frameH - 22) / vis.h);
  const dw = vis.w * s;
  const stamps = stampsFor(doc.hf, doc, idx);
  const srcName = page.src ? "" : "Pusta strona";
  const btn =
    "flex h-6 w-6 items-center justify-center rounded text-[#444] hover:bg-[#e3eefc] hover:text-[#1473e6]";

  return (
    <div
      data-card
      data-id={page.id}
      draggable
      onDragStart={(e) => api.current.dragStart(e, page, faceRef.current)}
      onDragEnd={() => api.current.dragEnd()}
      onClick={(e) => api.current.select(page, idx, e)}
      onDoubleClick={() => api.current.open(idx)}
      onContextMenu={(e) => api.current.context(e, page)}
      className={`group relative flex select-none flex-col items-center transition-opacity ${dim ? "opacity-40" : ""}`}
      style={{ width: W }}
      title={`Strona ${idx + 1}${srcName ? ` · ${srcName}` : ""}`}
    >
      {dropSide === "before" && <DropBar side="left" h={frameH} />}
      {dropSide === "after" && <DropBar side="right" h={frameH} />}
      <div
        className={`relative flex items-center justify-center rounded-lg transition-colors ${
          selected ? "bg-[#d6e6fb] ring-2 ring-[#1473e6]" : "hover:bg-black/[0.045]"
        }`}
        style={{ width: W, height: frameH }}
      >
        <div
          ref={faceRef}
          className={`overflow-hidden ${selected ? "shadow-[0_2px_8px_rgba(20,115,230,0.35)]" : "shadow-[0_1px_4px_rgba(0,0,0,0.28)]"}`}
          style={{ width: dw }}
        >
          <PageFace page={page} width={dw} hf={doc.hf} stamps={stamps} />
        </div>
        <div
          className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-md bg-white/95 p-0.5 opacity-0 shadow-[0_1px_6px_rgba(0,0,0,0.3)] transition-opacity group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button className={btn} title="Obróć w lewo" onClick={() => api.current.quick("ccw", page)}>
            <RotateCcw size={14} />
          </button>
          <button className={btn} title="Obróć w prawo" onClick={() => api.current.quick("cw", page)}>
            <RotateCw size={14} />
          </button>
          <button className={btn} title="Duplikuj" onClick={() => api.current.quick("dup", page)}>
            <Copy size={14} />
          </button>
          <button
            className={`${btn} hover:!bg-[#fdecec] hover:!text-[#d7373f]`}
            title="Usuń"
            onClick={() => api.current.quick("del", page)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        {multiSrc && (
          <span
            className="h-[7px] w-[7px] rounded-full"
            style={{ background: srcColor(page.src) }}
            aria-hidden
          />
        )}
        <span
          className={`flex h-[22px] min-w-[26px] items-center justify-center rounded-full px-2 text-[12px] font-semibold tabular-nums ${
            selected ? "bg-[#1473e6] text-white" : "text-[#505050]"
          }`}
        >
          {idx + 1}
        </span>
      </div>
    </div>
  );
});

function DropBar({ side, h }: { side: "left" | "right"; h: number }) {
  return (
    <div
      className="pointer-events-none absolute top-0 z-20 w-1 rounded-full bg-[#1473e6] shadow-[0_0_0_3px_rgba(20,115,230,0.22)]"
      style={{ height: h, [side === "left" ? "left" : "right"]: -14 }}
    >
      <span className="absolute -left-[3px] -top-1 h-2.5 w-2.5 rounded-full bg-[#1473e6]" />
      <span className="absolute -bottom-1 -left-[3px] h-2.5 w-2.5 rounded-full bg-[#1473e6]" />
    </div>
  );
}

export function PageGrid({ doc, side }: { doc: DocState; side: 0 | 1 }) {
  const store = useStore();
  const { ui, drag, setDrag, getSelection, setSelection } = store;
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const selIds = getSelection(doc.id);
  const selected = useMemo(() => new Set(selIds), [selIds]);
  const W = ui.thumb;
  const frameH = Math.round(W * 1.32);
  const multiSrc = useMemo(() => new Set(doc.pages.map((p) => p.src)).size > 1, [doc.pages]);

  /* ---------------------------- drop location --------------------------- */
  const locate = (cx: number, cy: number) => {
    const root = scrollRef.current;
    if (!root) return { index: 0, card: -1, side: "before" as const };
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-card]"));
    if (!cards.length) return { index: 0, card: -1, side: "before" as const };
    const rects = cards.map((c) => c.getBoundingClientRect());
    let best = 0;
    let bestD = Infinity;
    rects.forEach((r, i) => {
      const dy = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
      if (dy < bestD - 0.5) {
        bestD = dy;
        best = i;
      }
    });
    const rowTop = rects[best].top;
    const row = rects.map((r, i) => ({ r, i })).filter(({ r }) => Math.abs(r.top - rowTop) < 10);
    for (const { r, i } of row) {
      if (cx < r.left + r.width / 2) return { index: i, card: i, side: "before" as const };
    }
    const last = row[row.length - 1].i;
    return { index: last + 1, card: last, side: "after" as const };
  };

  const onDragOver = (e: React.DragEvent) => {
    const hasFiles = e.dataTransfer.types.includes("Files");
    if (!drag && !hasFiles) return;
    e.preventDefault();
    e.stopPropagation();
    const mod = e.ctrlKey || e.altKey;
    const cross = !!drag && drag.docId !== doc.id;
    // between files pages are always copied, inside one file Ctrl/Alt copies instead of re-ordering
    const copy = !drag ? false : cross ? true : mod;
    e.dataTransfer.dropEffect = copy ? "copy" : "move";
    const loc = locate(e.clientX, e.clientY);
    setDrop((prev) =>
      prev && prev.card === loc.card && prev.side === loc.side && prev.copy === copy ? prev : { ...loc, copy },
    );
    const root = scrollRef.current;
    if (root) {
      const r = root.getBoundingClientRect();
      if (e.clientY < r.top + 56) root.scrollTop -= 16;
      else if (e.clientY > r.bottom - 56) root.scrollTop += 16;
    }
    if (ui.split && ui.focus !== side) store.setUI({ focus: side });
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
  };

  const onDrop = (e: React.DragEvent) => {
    const hasFiles = e.dataTransfer.types.includes("Files");
    if (!drag && !hasFiles) return;
    e.preventDefault();
    e.stopPropagation();
    const loc = locate(e.clientX, e.clientY);
    const index = loc.index;
    setDrop(null);
    if (!drag) {
      void store.openFiles(Array.from(e.dataTransfer.files), { docId: doc.id, index });
      return;
    }
    const mod = e.ctrlKey || e.altKey;
    const cross = drag.docId !== doc.id;
    const copy = cross ? true : mod;
    const ids = drag.ids;
    const to = store.transfer({ fromDoc: drag.docId, ids, toDoc: doc.id, index, copy });
    setDrag(null);
    if (to && cross) {
      const from = store.docs.find((d) => d.id === drag.docId)?.name;
      store.notify(`Skopiowano ${ids.length} str. z „${from}” do „${doc.name}”`);
    }
  };

  /* ------------------------------ card api ------------------------------ */
  const apiRef = useRef<CardApi>(null as unknown as CardApi);
  apiRef.current = {
    select: (page, idx, e) => {
      const cur = getSelection(doc.id);
      if (e.shiftKey && anchor.current !== null) {
        const a = Math.min(anchor.current, idx);
        const b = Math.max(anchor.current, idx);
        setSelection(doc.id, doc.pages.slice(a, b + 1).map((p) => p.id));
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        setSelection(doc.id, cur.includes(page.id) ? cur.filter((x) => x !== page.id) : [...cur, page.id]);
      } else {
        setSelection(doc.id, [page.id]);
      }
      anchor.current = idx;
    },
    dragStart: (e, page, face) => {
      const cur = getSelection(doc.id);
      const ids = cur.includes(page.id) ? cur : [page.id];
      if (!cur.includes(page.id)) setSelection(doc.id, [page.id]);
      const ordered = doc.pages.filter((p) => ids.includes(p.id)).map((p) => p.id);
      e.dataTransfer.effectAllowed = "copyMove";
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ docId: doc.id, ids: ordered }));
      e.dataTransfer.setData("text/plain", `${ordered.length} str. z ${doc.name}`);
      if (face) {
        const img = makeDragImage(face, ordered.length);
        e.dataTransfer.setDragImage(img.el, img.x, img.y);
        setTimeout(() => img.el.remove(), 0);
      }
      const payload = { docId: doc.id, ids: ordered };
      // defer: changing the DOM synchronously inside dragstart can cancel the drag in Chromium
      setTimeout(() => setDrag(payload), 0);
    },
    dragEnd: () => {
      setDrag(null);
      setDrop(null);
    },
    context: (e, page) => {
      e.preventDefault();
      let ids = getSelection(doc.id);
      if (!ids.includes(page.id)) {
        ids = [page.id];
        setSelection(doc.id, ids);
      }
      const idx = doc.pages.findIndex((p) => p.id === page.id);
      const last = doc.pages.findIndex((p) => p.id === ids[ids.length - 1]);
      const n = ids.length;
      const items: MenuItem[] = [
        { label: "Obróć w lewo", icon: <RotateCcw size={14} />, onClick: () => store.rotate(doc.id, ids, -90) },
        { label: "Obróć w prawo", icon: <RotateCw size={14} />, onClick: () => store.rotate(doc.id, ids, 90) },
        { separator: true },
        { label: n > 1 ? `Duplikuj strony (${n})` : "Duplikuj stronę", icon: <Copy size={14} />, onClick: () => store.duplicate(doc.id, ids) },
        { label: "Wstaw pustą stronę przed", icon: <FilePlus2 size={14} />, onClick: () => store.insertBlank(doc.id, idx) },
        { label: "Wstaw pustą stronę po", icon: <FilePlus2 size={14} />, onClick: () => store.insertBlank(doc.id, last + 1) },
        { label: "Wstaw strony z pliku…", icon: <FileInput size={14} />, onClick: () => pickFiles({ docId: doc.id, index: last + 1 }) },
        { separator: true },
        { label: "Przesuń na początek", icon: <ArrowLeftToLine size={14} />, onClick: () => store.reorderEdge(doc.id, ids, "start") },
        { label: "Przesuń na koniec", icon: <ArrowRightToLine size={14} />, onClick: () => store.reorderEdge(doc.id, ids, "end") },
        { label: "Podgląd strony", icon: <Eye size={14} />, onClick: () => store.openInViewer(doc.id, idx) },
        { separator: true },
        ...transferItems(store, doc.id, ids),
        { separator: true },
        { label: "Wyodrębnij do nowego pliku", icon: <Scissors size={14} />, onClick: () => store.extract(doc.id, ids) },
        { label: n > 1 ? `Usuń strony (${n})` : "Usuń stronę", icon: <Trash2 size={14} />, danger: true, onClick: () => store.remove(doc.id, ids) },
      ];
      setMenu({ x: e.clientX, y: e.clientY, items });
    },
    quick: (kind, page) => {
      const cur = getSelection(doc.id);
      const ids = cur.includes(page.id) ? cur : [page.id];
      if (kind === "ccw") store.rotate(doc.id, ids, -90);
      else if (kind === "cw") store.rotate(doc.id, ids, 90);
      else if (kind === "dup") store.duplicate(doc.id, ids);
      else store.remove(doc.id, ids);
    },
    open: (idx) => store.openInViewer(doc.id, idx),
  };

  /* ------------------------------- marquee ------------------------------ */
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (ui.split && ui.focus !== side) store.setUI({ focus: side });
    if ((e.target as HTMLElement).closest("[data-card]")) return;
    const root = scrollRef.current;
    if (!root) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const base = additive ? getSelection(doc.id) : [];
    let moved = false;
    const move = (ev: MouseEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      moved = true;
      setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY });
      const l = Math.min(startX, ev.clientX);
      const r = Math.max(startX, ev.clientX);
      const t = Math.min(startY, ev.clientY);
      const b = Math.max(startY, ev.clientY);
      const hit: string[] = [];
      root.querySelectorAll<HTMLElement>("[data-card]").forEach((c) => {
        const frame = (c.firstElementChild as HTMLElement | null) ?? c;
        const rc = frame.getBoundingClientRect();
        if (rc.right >= l && rc.left <= r && rc.bottom >= t && rc.top <= b) hit.push(c.dataset.id!);
      });
      setSelection(doc.id, Array.from(new Set([...base, ...hit])));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setMarquee(null);
      if (!moved && !additive) setSelection(doc.id, []);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  useEffect(() => {
    if (!drag) setDrop(null);
  }, [drag]);

  const dragIds = drag && drag.docId === doc.id ? new Set(drag.ids) : null;
  const copyHint = drop?.copy;

  return (
    <div
      className="relative min-h-0 flex-1"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div ref={scrollRef} className="h-full overflow-y-auto overflow-x-hidden" onMouseDown={onMouseDown}>
        {doc.pages.length === 0 ? (
          <div className="flex h-full min-h-[260px] items-center justify-center p-8">
            <div
              className={`flex w-full max-w-md flex-col items-center gap-2 rounded-xl border-2 border-dashed px-8 py-12 text-center transition-colors ${
                drop ? "border-[#1473e6] bg-[#e8f1fd] text-[#1473e6]" : "border-[#c8c8c8] text-[#777]"
              }`}
            >
              <FilePlus2 size={34} strokeWidth={1.5} />
              <div className="text-[15px] font-semibold">Ten dokument nie ma stron</div>
              <div className="text-[13px]">Przeciągnij tutaj strony z innego pliku albo upuść plik PDF.</div>
            </div>
          </div>
        ) : (
          <div
            className="grid content-start justify-center px-8 pb-24 pt-7"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${W + 26}px, 1fr))`,
              rowGap: 26,
              columnGap: 12,
              justifyItems: "center",
              minHeight: "100%",
            }}
          >
            {doc.pages.map((p, i) => (
              <PageCard
                key={p.id}
                page={p}
                idx={i}
                doc={doc}
                W={W}
                frameH={frameH}
                selected={selected.has(p.id)}
                dim={!!dragIds?.has(p.id)}
                dropSide={drop && drop.card === i ? drop.side : null}
                multiSrc={multiSrc}
                api={apiRef}
              />
            ))}
          </div>
        )}
      </div>

      {drop && drag && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-[#1473e6] px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-lg">
          {copyHint ? "Kopiuj" : "Przenieś"} {drag.ids.length} str. {drag.docId !== doc.id ? `do „${doc.name}”` : "w to miejsce"}
          {drag.docId === doc.id && <span className="ml-2 font-normal opacity-80">Ctrl = {copyHint ? "przenieś" : "kopiuj"}</span>}
        </div>
      )}
      {drop && !drag && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-[#1473e6] px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-lg">
          Wstaw strony z pliku w to miejsce
        </div>
      )}
      {marquee && (
        <div
          className="pointer-events-none fixed z-40 border border-[#1473e6] bg-[#1473e6]/10"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}
      {menu && <Menu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
