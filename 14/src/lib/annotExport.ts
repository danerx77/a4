import { PDFHexString, PDFName, PDFString, type PDFDocument, type PDFPage, type PDFRef } from "pdf-lib";
import type { Annot } from "./types";

type R = 0 | 90 | 180 | 270;

function toUser(R: number, uw: number, uh: number, vx: number, vy: number): [number, number] {
  switch (R) {
    case 90:
      return [uw - vy, vx];
    case 180:
      return [uw - vx, uh - vy];
    case 270:
      return [vy, uh - vx];
    default:
      return [vx, vy];
  }
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

function rgb01(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1], 16) : 0xf5c400;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

const bounds = (pts: [number, number][]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** Writes the comments of a page as real PDF annotations (with appearance streams) – they show up in Acrobat & co. */
export function addAnnots(out: PDFDocument, page: PDFPage, annots: Annot[]) {
  const ctx = out.context;
  const box = page.getCropBox();
  const Rot = (((page.getRotation().angle % 360) + 360) % 360) as R;
  const uw = box.width;
  const uh = box.height;
  const vh = Rot === 90 || Rot === 270 ? uw : uh;
  const U = (x: number, y: number): [number, number] => {
    const [ux, uy] = toUser(Rot, uw, uh, x, vh - y);
    return [box.x + ux, box.y + uy];
  };

  const refs = new Map<string, PDFRef>();

  const stream = (content: string, bbox: number[], op: number, blend: "Multiply" | "Normal") =>
    ctx.register(
      ctx.stream(content, {
        Type: "XObject",
        Subtype: "Form",
        BBox: bbox,
        Resources: { ExtGState: { GS: { Type: "ExtGState", ca: op, CA: op, BM: blend } } },
      }),
    );

  for (const a of annots) {
    const [r, g, b] = rgb01(a.color);
    const col = `${n(r)} ${n(g)} ${n(b)}`;
    const op = Math.max(0.05, Math.min(1, a.opacity || 1));
    const bw = Math.max(0.5, a.width || 1.5);
    const base: Record<string, unknown> = {
      Type: "Annot",
      F: 4,
      C: [r, g, b],
      CA: op,
      Contents: PDFHexString.fromText(a.text ?? ""),
      T: PDFHexString.fromText(a.author || "PdfCraft"),
      M: PDFString.fromDate(new Date(a.ts || Date.now())),
      CreationDate: PDFString.fromDate(new Date(a.ts || Date.now())),
      NM: PDFString.of(a.id),
      P: page.ref,
    };
    let dict: Record<string, unknown> | null = null;

    if (a.kind === "highlight" || a.kind === "underline" || a.kind === "strike") {
      const qs = a.quads?.length ? a.quads : [{ x: a.x, y: a.y, w: a.w, h: a.h }];
      const all: [number, number][] = [];
      const quadPoints: number[] = [];
      let c = "/GS gs\n";
      if (a.kind === "highlight") c += `${col} rg\n`;
      else c += `${col} RG ${n(bw)} w\n`;
      for (const q of qs) {
        const TL = U(q.x, q.y);
        const TR = U(q.x + q.w, q.y);
        const BL = U(q.x, q.y + q.h);
        const BR = U(q.x + q.w, q.y + q.h);
        all.push(TL, TR, BL, BR);
        quadPoints.push(TL[0], TL[1], TR[0], TR[1], BL[0], BL[1], BR[0], BR[1]);
        if (a.kind === "highlight") c += `${n(TL[0])} ${n(TL[1])} m ${n(TR[0])} ${n(TR[1])} l ${n(BR[0])} ${n(BR[1])} l ${n(BL[0])} ${n(BL[1])} l h f\n`;
        else {
          const f = a.kind === "underline" ? 0.9 : 0.55;
          const p1 = U(q.x, q.y + q.h * f);
          const p2 = U(q.x + q.w, q.y + q.h * f);
          c += `${n(p1[0])} ${n(p1[1])} m ${n(p2[0])} ${n(p2[1])} l S\n`;
        }
      }
      const rect = bounds(all).map((v, i) => (i < 2 ? v - bw : v + bw));
      dict = {
        ...base,
        Subtype: a.kind === "highlight" ? "Highlight" : a.kind === "underline" ? "Underline" : "StrikeOut",
        Rect: rect,
        QuadPoints: quadPoints,
        AP: { N: stream(c, rect, op, a.kind === "highlight" ? "Multiply" : "Normal") },
      };
    } else if (a.kind === "rect" || a.kind === "ellipse") {
      const p1 = U(a.x, a.y);
      const p2 = U(a.x + a.w, a.y + a.h);
      const [x0, y0, x1, y1] = bounds([p1, p2]);
      const h = bw / 2;
      const rect = [x0 - h, y0 - h, x1 + h, y1 + h];
      let c = `/GS gs\n${col} RG ${n(bw)} w\n`;
      if (a.kind === "rect") c += `${n(x0)} ${n(y0)} ${n(x1 - x0)} ${n(y1 - y0)} re S\n`;
      else {
        const k = 0.5522847498;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const rx = (x1 - x0) / 2;
        const ry = (y1 - y0) / 2;
        c +=
          `${n(cx + rx)} ${n(cy)} m ` +
          `${n(cx + rx)} ${n(cy + ry * k)} ${n(cx + rx * k)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)} c ` +
          `${n(cx - rx * k)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + ry * k)} ${n(cx - rx)} ${n(cy)} c ` +
          `${n(cx - rx)} ${n(cy - ry * k)} ${n(cx - rx * k)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)} c ` +
          `${n(cx + rx * k)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - ry * k)} ${n(cx + rx)} ${n(cy)} c S\n`;
      }
      dict = {
        ...base,
        Subtype: a.kind === "rect" ? "Square" : "Circle",
        Rect: rect,
        RD: [h, h, h, h],
        BS: { W: bw, S: "S" },
        AP: { N: stream(c, rect, op, "Normal") },
      };
    } else if ((a.kind === "line" || a.kind === "arrow") && a.points && a.points.length >= 2) {
      const [pa, pb] = [a.points[0], a.points[a.points.length - 1]];
      const A = U(pa.x, pa.y);
      const B = U(pb.x, pb.y);
      const head = a.kind === "arrow" ? 5 + bw * 2.2 : 0;
      const pad = bw + head;
      const [x0, y0, x1, y1] = bounds([A, B]);
      const rect = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
      let c = `/GS gs\n${col} RG ${n(bw)} w 1 J 1 j\n${n(A[0])} ${n(A[1])} m ${n(B[0])} ${n(B[1])} l S\n`;
      if (head) {
        const ang = Math.atan2(A[1] - B[1], A[0] - B[0]);
        const w1: [number, number] = [B[0] + head * Math.cos(ang + 0.45), B[1] + head * Math.sin(ang + 0.45)];
        const w2: [number, number] = [B[0] + head * Math.cos(ang - 0.45), B[1] + head * Math.sin(ang - 0.45)];
        c += `${n(w1[0])} ${n(w1[1])} m ${n(B[0])} ${n(B[1])} l ${n(w2[0])} ${n(w2[1])} l S\n`;
      }
      dict = {
        ...base,
        Subtype: "Line",
        Rect: rect,
        L: [A[0], A[1], B[0], B[1]],
        LE: ["None", a.kind === "arrow" ? "OpenArrow" : "None"],
        BS: { W: bw, S: "S" },
        AP: { N: stream(c, rect, op, "Normal") },
      };
    } else if (a.kind === "ink" && a.points && a.points.length >= 2) {
      const pts = a.points.map((p) => U(p.x, p.y));
      const rect = bounds(pts).map((v, i) => (i < 2 ? v - bw : v + bw));
      let c = `/GS gs\n${col} RG ${n(bw)} w 1 J 1 j\n`;
      pts.forEach((p, i) => (c += `${n(p[0])} ${n(p[1])} ${i ? "l" : "m"} `));
      c += "S\n";
      dict = {
        ...base,
        Subtype: "Ink",
        Rect: rect,
        InkList: [pts.flatMap((p) => [p[0], p[1]])],
        BS: { W: bw, S: "S" },
        AP: { N: stream(c, rect, op, "Normal") },
      };
    } else if (a.kind === "note") {
      const p1 = U(a.x, a.y);
      const p2 = U(a.x + 20, a.y + 20);
      const [x0, y0, x1, y1] = bounds([p1, p2]);
      const rect = [x0, y0, x1, y1];
      const w = x1 - x0;
      const h = y1 - y0;
      // speech bubble (like the sticky note of Acrobat): body + tail at the bottom left, three dots
      const bx = x0 + w * 0.06;
      const bw = w * 0.88;
      const by = y0 + h * 0.26;
      const bh = h * 0.7;
      const c =
        `/GS gs\n${col} rg 1 1 1 RG 0.9 w\n` +
        `${n(bx)} ${n(by)} ${n(bw)} ${n(bh)} re B\n` +
        `${col} rg 1 1 1 RG 0.9 w\n${n(x0 + w * 0.22)} ${n(by + 0.5)} m ${n(x0 + w * 0.22)} ${n(y0 + h * 0.03)} l ${n(x0 + w * 0.46)} ${n(by + 0.5)} l f\n` +
        `1 1 1 rg\n` +
        [0.28, 0.5, 0.72].map((f) => `${n(x0 + w * f)} ${n(by + bh * 0.5 - 0.8)} 1.6 1.6 re f\n`).join("");
      dict = { ...base, Subtype: "Text", Rect: rect, Name: "Comment", Open: false, AP: { N: stream(c, rect, 1, "Normal") } };
    }
    if (!dict) continue;

    const ref = ctx.register(ctx.obj(dict as never));
    page.node.addAnnot(ref);
    refs.set(a.id, ref);
    const rectArr = dict.Rect as number[];

    // replies appear as a thread in Acrobat (in reply to the markup)
    for (const rp of a.replies ?? []) {
      const rd = ctx.obj({
        Type: "Annot",
        Subtype: "Text",
        Rect: [rectArr[0], rectArr[1], rectArr[0] + 18, rectArr[1] + 18],
        Contents: PDFHexString.fromText(rp.text),
        T: PDFHexString.fromText(rp.author || "PdfCraft"),
        M: PDFString.fromDate(new Date(rp.ts || Date.now())),
        NM: PDFString.of(rp.id),
        IRT: ref,
        RT: PDFName.of("R"),
        F: 28,
        P: page.ref,
        Name: "Comment",
      } as never);
      page.node.addAnnot(ctx.register(rd));
    }
    if (a.resolved) {
      const d = ctx.lookup(ref) as unknown as { set: (k: PDFName, v: unknown) => void };
      d.set(PDFName.of("State"), PDFString.of("Completed"));
      d.set(PDFName.of("StateModel"), PDFString.of("Review"));
    }
  }
}
