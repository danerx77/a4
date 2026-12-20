import { useEffect, useMemo, useState } from "react";
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFDocument } from "pdf-lib";
import type { DocState } from "./types";
import { getSource } from "./pdf";
import { classifyWidget, type SigLook } from "./sigAppearance";
import { loadTrusted, scanSignatures, subscribeTrusted, type SigReport, type SigStatus, type TrustedCert } from "./signing";

/** live list of trusted certificates – re-renders when a certificate is trusted / removed anywhere in the app */
export function useTrusted(): TrustedCert[] {
  const [list, setList] = useState<TrustedCert[]>(() => loadTrusted());
  useEffect(() => {
    setList(loadTrusted());
    return subscribeTrusted(() => setList(loadTrusted()));
  }, []);
  return list;
}

export interface SigWidget {
  /** zero based page of the source file */
  pageIndex: number;
  /** field rectangle in the visual page space (rotation 0 of the page, pt, origin top-left) */
  x: number;
  y: number;
  w: number;
  h: number;
  gapStart: number;
  /** kind of the appearance: "std" = we draw our status stamp, "custom" = original look is shown untouched, "none" = nothing */
  look: SigLook;
}

const widgetCache = new Map<string, Promise<SigWidget[]>>();

/** Finds the signature fields (widgets) of a file together with the position of the signature they hold. */
export function findSigWidgets(srcId: string): Promise<SigWidget[]> {
  let p = widgetCache.get(srcId);
  if (!p) {
    p = (async () => {
      const src = getSource(srcId);
      if (!src) return [];
      const out: SigWidget[] = [];
      try {
        const pdf = await PDFDocument.load(src.bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
        const pages = pdf.getPages();
        pages.forEach((page, pageIndex) => {
          const annots = page.node.Annots();
          if (!annots) return;
          for (let i = 0; i < annots.size(); i++) {
            const a = annots.lookupMaybe(i, PDFDict);
            if (!a) continue;
            const ftName = (a.get(PDFName.of("FT")) ?? a.lookupMaybe(PDFName.of("Parent"), PDFDict)?.get(PDFName.of("FT"))) as PDFName | undefined;
            if (ftName?.toString() !== "/Sig") continue;
            const v = a.lookupMaybe(PDFName.of("V"), PDFDict) ?? a.lookupMaybe(PDFName.of("Parent"), PDFDict)?.lookupMaybe(PDFName.of("V"), PDFDict);
            const br = v?.lookupMaybe(PDFName.of("ByteRange"), PDFArray);
            const rect = a.lookupMaybe(PDFName.of("Rect"), PDFArray);
            if (!br || !rect) continue;
            const gapStart = (br.lookup(1) as PDFNumber).asNumber();
            const r = [0, 1, 2, 3].map((k) => (rect.lookup(k) as PDFNumber).asNumber());
            const ux0 = Math.min(r[0], r[2]);
            const ux1 = Math.max(r[0], r[2]);
            const uy0 = Math.min(r[1], r[3]);
            const uy1 = Math.max(r[1], r[3]);
            const box = page.getCropBox();
            const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
            const uw = box.width;
            const uh = box.height;
            const vh = R === 90 || R === 270 ? uw : uh;
            // user space -> visual space (y up)
            const map = (ux: number, uy: number): [number, number] => {
              const x = ux - box.x;
              const y = uy - box.y;
              switch (R) {
                case 90:
                  return [y, uw - x];
                case 180:
                  return [uw - x, uh - y];
                case 270:
                  return [uh - y, x];
                default:
                  return [x, y];
              }
            };
            const c1 = map(ux0, uy0);
            const c2 = map(ux1, uy1);
            const vx0 = Math.min(c1[0], c2[0]);
            const vx1 = Math.max(c1[0], c2[0]);
            const vy0 = Math.min(c1[1], c2[1]);
            const vy1 = Math.max(c1[1], c2[1]);
            out.push({ pageIndex, x: vx0, y: vh - vy1, w: vx1 - vx0, h: vy1 - vy0, gapStart, look: classifyWidget(a) });
          }
        });
      } catch {
        /* unreadable file – no markers */
      }
      return out;
    })();
    widgetCache.set(srcId, p);
  }
  return p;
}

export interface DocSignatures {
  /** every signature of every source file of the document */
  all: { srcId: string; fileName: string; report: SigReport }[];
  status: SigStatus | null;
  counts: { valid: number; unknown: number; invalid: number };
  /** statuses by "srcId:gapStart" */
  byKey: Map<string, SigReport>;
  widgets: Map<string, SigWidget[]>;
}

/** Signatures of the files a document is made of, re-evaluated when the trusted certificates change. */
export function useDocSignatures(doc: DocState | undefined): DocSignatures {
  const trusted = useTrusted();
  const srcIds = useMemo(() => {
    const ids: string[] = [];
    doc?.pages.forEach((p) => p.src && !ids.includes(p.src) && ids.push(p.src));
    return ids;
  }, [doc?.pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = srcIds.join("|");

  const all = useMemo(() => {
    const out: DocSignatures["all"] = [];
    for (const id of srcIds) {
      const s = getSource(id);
      if (!s) continue;
      // cheap pre-check – most files have no signatures at all
      if (!hasByteRange(s.bytes)) continue;
      try {
        for (const report of scanSignatures(s.bytes, trusted)) out.push({ srcId: id, fileName: s.name, report });
      } catch {
        /* ignore */
      }
    }
    return out;
  }, [key, trusted]); // eslint-disable-line react-hooks/exhaustive-deps

  const [widgets, setWidgets] = useState<Map<string, SigWidget[]>>(new Map());
  const sigKey = [...new Set(all.map((a) => a.srcId))].join("|");
  useEffect(() => {
    let alive = true;
    const ids = sigKey ? sigKey.split("|") : [];
    Promise.all(ids.map(async (id) => [id, await findSigWidgets(id)] as const)).then((rows) => alive && setWidgets(new Map(rows)));
    return () => {
      alive = false;
    };
  }, [sigKey]);

  return useMemo(() => {
    const counts = { valid: 0, unknown: 0, invalid: 0 };
    const byKey = new Map<string, SigReport>();
    for (const a of all) {
      if (a.report.timestamp) continue; // a time stamp is not a signature of a person – it does not change the status
      counts[a.report.status]++;
      byKey.set(`${a.srcId}:${a.report.gapStart}`, a.report);
    }
    const status: SigStatus | null = !(counts.valid + counts.unknown + counts.invalid) ? null : counts.invalid ? "invalid" : counts.unknown ? "unknown" : "valid";
    return { all, status, counts, byKey, widgets };
  }, [all, widgets]);
}

const needle = [0x42, 0x79, 0x74, 0x65, 0x52, 0x61, 0x6e, 0x67, 0x65]; // "ByteRange"
export function hasByteRange(bytes: Uint8Array): boolean {
  const n = bytes.length - needle.length;
  for (let i = 0; i < n; i++) {
    if (bytes[i] !== 0x42) continue;
    let k = 1;
    while (k < needle.length && bytes[i + k] === needle[k]) k++;
    if (k === needle.length) return true;
  }
  return false;
}

