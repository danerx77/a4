import { useEffect, useState } from "react";
import type { PageItem } from "../lib/types";
import { getFileAnnots, type FileAnnot } from "../lib/fileAnnots";
import { scanPage, type ScanItem, type VisBox } from "../lib/pageScan";
import { useDetect } from "../lib/detectView";
import { frameStyle } from "./TextLayer";

interface Box {
  key: string;
  box: VisBox;
  label: string;
  title: string;
  color: string;
}

const COLOR = { annot: "#e08a00", field: "#1473e6", embedded: "#a23bd1", hidden: "#d7373f" };

/** Ramki wykrytych obiektów na stronie (adnotacje z pliku, pola formularza, elementy wbudowane w stronę). */
export function DetectedOverlay({ page, scale }: { page: PageItem; scale: number }) {
  const d = useDetect();
  const active = d.show || d.focus !== null;
  const [boxes, setBoxes] = useState<Box[]>([]);
  const removed = (page.removedFileAnnots ?? []).join(",");
  useEffect(() => {
    if (!active || !page.src) {
      setBoxes([]);
      return;
    }
    let alive = true;
    const src = page.src;
    void Promise.all([getFileAnnots(src, page.index), scanPage(src, page.index)]).then(([annots, sc]) => {
      if (!alive) return;
      const gone = new Set(page.removedFileAnnots ?? []);
      const out: Box[] = [];
      for (const a of annots as FileAnnot[]) {
        if (!a.box || gone.has(a.objNum)) continue;
        out.push({
          key: a.key,
          box: a.box,
          label: a.label + (a.stampName ? `: ${a.stampName}` : ""),
          title: [a.label, a.contents || a.apText, a.author !== "—" ? `Autor: ${a.author}` : "", a.hidden ? "(ukryta)" : ""].filter(Boolean).join("\n"),
          color: a.hidden ? COLOR.hidden : COLOR.annot,
        });
      }
      for (const it of sc.items as ScanItem[]) {
        if (!it.box) continue;
        out.push({
          key: it.key,
          box: it.box,
          label: it.label.replace(/ \(.*?\)/, ""),
          title: [it.label, it.detail].filter(Boolean).join("\n"),
          color: it.kind === "field" ? COLOR.field : it.kind === "hidden" ? COLOR.hidden : COLOR.embedded,
        });
      }
      setBoxes(out);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, page.src, page.index, removed]);

  if (!active || !boxes.length) return null;
  const list = d.show ? boxes : boxes.filter((b) => b.key === d.focus);
  if (!list.length) return null;
  return (
    <div style={frameStyle(page, scale)} className="pointer-events-none" aria-hidden>
      {list.map((b) => {
        const focus = b.key === d.focus;
        const w = Math.max(b.box.w * scale, 14);
        const h = Math.max(b.box.h * scale, 14);
        return (
          <div
            key={b.key}
            className={`absolute ${focus ? "animate-pulse" : ""}`}
            style={{
              left: b.box.x * scale,
              top: b.box.y * scale,
              width: w,
              height: h,
              border: `${focus ? 3 : 1.5}px dashed ${b.color}`,
              background: `${b.color}${focus ? "2e" : "14"}`,
              borderRadius: 2,
            }}
          >
            <span
              title={b.title}
              className="pointer-events-auto absolute left-[-1px] top-0 max-w-[220px] -translate-y-full truncate rounded-t px-1 text-[10px] font-semibold leading-[14px] text-white"
              style={{ background: b.color }}
            >
              {b.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
