// Skaner obiektów w pliku PDF – uzupełnia `fileAnnots.ts` o wszystko, co NIE jest zwykłym komentarzem, a wygląda jak
// „stempel”, „tabelka” albo „adnotacja”:
//   • pola formularza (Widget) – tabelki do wypełnienia, pola tekstowe, pola wyboru,
//   • ukryte adnotacje (flagi Hidden / NoView),
//   • elementy WBUDOWANE w treść strony (nie są adnotacjami, więc czytniki nie pokażą ich w panelu komentarzy):
//     znaki wodne, nagłówki / stopki / numery stron (Artifact), tła, warstwy (Optional Content), spłaszczone stemple i tabelki
//     (obiekty Form XObject z tekstem) oraz wklejone obrazy (pieczątki, logo, podpisy graficzne),
//   • adnotacje, których pdf.js nie zwrócił (uszkodzona struktura) – czytane bezpośrednio przez pdf-lib.
// Wszystko działa lokalnie i tylko do odczytu (plik się nie zmienia).
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream } from "pdf-lib";
import { getSource } from "./pdf";

export type ScanKind = "watermark" | "header" | "footer" | "pagenum" | "background" | "layer" | "form" | "image" | "field" | "hidden";

export interface VisBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScanItem {
  key: string;
  srcId: string;
  pageIndex: number;
  kind: ScanKind;
  label: string;
  detail?: string;
  /** prostokąt w układzie widocznej strony (pt, początek w lewym górnym rogu, bez obrotu użytkownika) */
  box?: VisBox;
  table?: boolean;
}

export interface RawAnnot {
  objNum: number;
  subtype: string;
  box?: VisBox;
  rect: number[];
  contents: string;
  author: string;
  flags: number;
}

export interface PageScan {
  items: ScanItem[];
  raw: RawAnnot[];
  links: number;
}

export const KIND_LABEL: Record<ScanKind, string> = {
  watermark: "Znak wodny",
  header: "Nagłówek strony",
  footer: "Stopka strony",
  pagenum: "Numer strony",
  background: "Tło strony",
  layer: "Warstwa",
  form: "Obiekt wbudowany w stronę (np. spłaszczony stempel / tabelka)",
  image: "Obraz na stronie (np. pieczątka, logo, podpis)",
  field: "Pole formularza",
  hidden: "Ukryta adnotacja",
};

/* ------------------------------------------------------------------ */
/* pdf-lib: wspólne funkcje                                           */
/* ------------------------------------------------------------------ */

const docCache = new WeakMap<Uint8Array, Promise<PDFDocument | null>>();

export function loadForAp(bytes: Uint8Array): Promise<PDFDocument | null> {
  let p = docCache.get(bytes);
  if (!p) {
    p = PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false }).catch(() => null);
    docCache.set(bytes, p);
  }
  return p;
}

export function unesc(s: string): string {
  return s.replace(/\\([nrtbf()\\])|\\([0-7]{1,3})/g, (_m, c: string | undefined, o: string | undefined) => {
    if (o) return String.fromCharCode(parseInt(o, 8));
    return c === "n" || c === "r" || c === "t" ? " " : c === "b" || c === "f" ? "" : (c as string);
  });
}

export function streamBytes(stream: PDFStream): Uint8Array | null {
  try {
    if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
    return (stream as unknown as { getContents(): Uint8Array }).getContents();
  } catch {
    return null;
  }
}

export function streamText(stream: PDFStream): { text: string; ops: number } {
  const b = streamBytes(stream);
  if (!b) return { text: "", ops: 0 };
  const raw = new TextDecoder("latin1").decode(b);
  const parts: string[] = [];
  const re = /\(((?:\\.|[^\\()])*)\)\s*Tj|\[([^\]]*)\]\s*TJ/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m[1] !== undefined) parts.push(unesc(m[1]));
    else {
      let s = "";
      for (const t of m[2].matchAll(/\(((?:\\.|[^\\()])*)\)|(-?\d+(?:\.\d+)?)/g)) {
        if (t[1] !== undefined) s += unesc(t[1]);
        else if (parseFloat(t[2]) < -250) s += " ";
      }
      parts.push(s);
    }
  }
  const ops = (raw.match(/\s(re|l)\s/g) ?? []).length;
  return { text: parts.join(" ").replace(/\s+/g, " ").trim(), ops };
}

const num = (o: unknown): number | undefined => (o instanceof PDFNumber ? o.asNumber() : undefined);

function textOf(o: unknown): string {
  try {
    if (o instanceof PDFString || o instanceof PDFHexString) return o.decodeText();
    if (o instanceof PDFName) return o.decodeText();
  } catch {
    /* ignore */
  }
  return "";
}

function numsOf(o: unknown, n: number): number[] | undefined {
  if (!(o instanceof PDFArray) || o.size() < n) return undefined;
  const r: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = num(o.lookup(i));
    if (v === undefined) return undefined;
    r.push(v);
  }
  return r;
}

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m1: M, m2: M): M => [
  m1[0] * m2[0] + m1[1] * m2[2],
  m1[0] * m2[1] + m1[1] * m2[3],
  m1[2] * m2[0] + m1[3] * m2[2],
  m1[2] * m2[1] + m1[3] * m2[3],
  m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
  m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

function aabb(m: M, x0: number, y0: number, x1: number, y1: number): number[] {
  const p = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)];
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const union = (a: number[] | undefined, b: number[]): number[] => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b);

/* ------------------------------------------------------------------ */
/* skan strony                                                        */
/* ------------------------------------------------------------------ */

const cache = new Map<string, Promise<PageScan>>();

export function clearScanCache(srcId?: string) {
  for (const k of [...cache.keys()]) if (!srcId || k.startsWith(srcId + ":")) cache.delete(k);
}

const EMPTY: PageScan = { items: [], raw: [], links: 0 };

export function scanPage(srcId: string, pageIndex: number): Promise<PageScan> {
  const key = `${srcId}:${pageIndex}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = doScan(srcId, pageIndex).catch((e) => {
    console.warn("skan obiektów strony – błąd", e);
    return EMPTY;
  });
  cache.set(key, job);
  return job;
}

type LibPage = ReturnType<PDFDocument["getPages"]>[number];
type Push = (it: Omit<ScanItem, "key" | "srcId" | "pageIndex">) => void;

async function doScan(srcId: string, pageIndex: number): Promise<PageScan> {
  const src = getSource(srcId);
  if (!src) return EMPTY;
  const pdf = await loadForAp(src.bytes);
  if (!pdf) return EMPTY;
  const page = pdf.getPages()[pageIndex];
  if (!page) return EMPTY;
  const jsPage = await src.doc.getPage(pageIndex + 1);
  const vp = jsPage.getViewport({ scale: 1 });
  jsPage.cleanup();
  const PW = vp.width;
  const PH = vp.height;
  const T = vp.transform as unknown as M;
  const vis = (r: number[]): VisBox => {
    const c = aabb(T, Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3]));
    return { x: c[0], y: c[1], w: c[2] - c[0], h: c[3] - c[1] };
  };

  const items: ScanItem[] = [];
  const raw: RawAnnot[] = [];
  let links = 0;
  const push: Push = (it) => {
    const bx = it.box ? `${Math.round(it.box.x)},${Math.round(it.box.y)},${Math.round(it.box.w)},${Math.round(it.box.h)}` : "-";
    const key = `${srcId}:${pageIndex}:${it.kind}:${it.label}:${bx}`;
    if (items.some((x) => x.key === key)) return;
    items.push({ ...it, key, srcId, pageIndex });
  };

  /* ---- adnotacje (pdf-lib) ---- */
  const annots = page.node.Annots();
  if (annots) {
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i);
      const a = annots.lookupMaybe(i, PDFDict);
      if (!a) continue;
      const subtype = textOf(a.get(PDFName.of("Subtype"))).replace(/^\//, "") || "?";
      const rect = numsOf(a.lookup(PDFName.of("Rect")), 4);
      const flags = num(a.lookup(PDFName.of("F"))) ?? 0;
      const objNum = ref instanceof PDFRef ? ref.objectNumber : -1;
      const box = rect ? vis(rect) : undefined;
      raw.push({
        objNum,
        subtype,
        box,
        rect: rect ?? [0, 0, 0, 0],
        contents: textOf(a.lookup(PDFName.of("Contents"))).trim(),
        author: textOf(a.lookup(PDFName.of("T"))).trim(),
        flags,
      });
      if (subtype === "Link") links++;
      if (subtype === "Widget") {
        const parent = a.lookupMaybe(PDFName.of("Parent"), PDFDict);
        const ft = textOf(a.get(PDFName.of("FT")) ?? parent?.get(PDFName.of("FT"))).replace(/^\//, "");
        if (ft === "Sig") continue; // podpisy mają własny panel
        const name = [parent ? textOf(parent.lookup(PDFName.of("T"))) : "", textOf(a.lookup(PDFName.of("T")))].filter(Boolean).join(".");
        const v = textOf(a.lookup(PDFName.of("V")) ?? parent?.lookup(PDFName.of("V")));
        const ff = num(a.lookup(PDFName.of("Ff")) ?? parent?.lookup(PDFName.of("Ff"))) ?? 0;
        const type = ft === "Tx" ? "tekstowe" : ft === "Btn" ? (ff & 65536 ? "przycisk" : "pole wyboru / opcja") : ft === "Ch" ? "lista rozwijana" : "";
        push({ kind: "field", label: `Pole formularza${type ? ` (${type})` : ""}${name ? `: ${name}` : ""}`, detail: v ? `Wartość: ${v}` : undefined, box });
      }
      // ukryte adnotacje: Hidden (2) albo NoView (32) – nie widać ich na ekranie, ale są w pliku
      if (subtype !== "Popup" && subtype !== "Link" && (flags & 2 || flags & 32)) {
        const kind = flags & 2 ? "Ukryta" : "Niewidoczna na ekranie";
        push({ kind: "hidden", label: `${kind} adnotacja: ${subtype}`, detail: textOf(a.lookup(PDFName.of("Contents"))).trim() || undefined, box });
      }
    }
  }

  /* ---- treść strony ---- */
  try {
    scanContent(page, vis, PW, PH, push);
  } catch (e) {
    console.warn("skan treści strony", e);
  }
  return { items, raw, links };
}

function pageContentText(page: LibPage): string {
  const c = page.node.lookup(PDFName.of("Contents"));
  const streams: PDFStream[] = [];
  const collect = (o: unknown, depth: number) => {
    if (o instanceof PDFStream) streams.push(o);
    else if (o instanceof PDFArray && depth < 3) for (let i = 0; i < o.size(); i++) collect(o.lookup(i), depth + 1); // także zagnieżdżone tablice (niezgodne ze specyfikacją, ale spotykane)
  };
  collect(c, 0);
  const dec = new TextDecoder("latin1");
  let total = 0;
  const out: string[] = [];
  for (const s of streams) {
    const b = streamBytes(s);
    if (!b) continue;
    total += b.length;
    if (total > 8_000_000) break;
    out.push(dec.decode(b));
  }
  return out.join("\n");
}

interface MC {
  kind: ScanKind | "other";
  label: string;
  box?: number[];
  text: string[];
}

function scanContent(page: LibPage, vis: (r: number[]) => VisBox, PW: number, PH: number, push: Push) {
  const content = pageContentText(page);
  if (!content) return;
  const res = page.node.Resources();
  const xobjs = res?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  const props = res?.lookupMaybe(PDFName.of("Properties"), PDFDict);
  const off = offLayers(page);

  const re = /%[^\r\n]*|\((?:\\.|[^\\()])*\)|<<|>>|<[0-9A-Fa-f\s]*>|\/[^\s/[\]()<>{}%]*|[-+]?(?:\d+\.?\d*|\.\d+)|\[|\]|[A-Za-z'"*]+/g;
  let ctm: M = I;
  const stack: M[] = [];
  const mcs: MC[] = [];
  let ops: string[] = [];
  let tm: M = I;
  let tlm: M = I;
  let fontSize = 10;
  const nameOf = (t: string) => t.slice(1).replace(/#([0-9a-fA-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
  const nums = (n: number) => ops.slice(-n).map((t) => parseFloat(t));
  const touch = (bx: number[]) => {
    for (const mc of mcs) mc.box = union(mc.box, bx);
  };
  const pageArea = Math.max(1, PW * PH);
  const seenDo = new Set<string>();

  const reportImage = (bx: number[], detail: string, nm: string | undefined) => {
    const w = bx[2] - bx[0];
    const h = bx[3] - bx[1];
    if (w * h > pageArea * 0.6 || w < 6 || h < 6) return; // skan całej strony albo drobiazg
    push({ kind: "image", label: KIND_LABEL.image, detail: [nm ? `/${nm}` : "", detail].filter(Boolean).join(" · ") || undefined, box: vis(bx) });
  };

  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = re.exec(content))) {
    if (++guard > 1_500_000) break;
    const t = m[0];
    const c = t.charCodeAt(0);
    if (c === 0x25 /* % */) continue;
    // operandy: liczby, nazwy, napisy, nawiasy tablic i słowników
    if (c === 0x2f || c === 0x28 || c === 0x5b || c === 0x5d || c === 0x3c || c === 0x3e || c === 0x2d || c === 0x2b || c === 0x2e || (c >= 0x30 && c <= 0x39) || t === "true" || t === "false" || t === "null") {
      ops.push(t);
      if (ops.length > 400) ops = ops.slice(-200);
      continue;
    }
    switch (t) {
      case "q":
        stack.push(ctm);
        break;
      case "Q":
        ctm = stack.pop() ?? ctm;
        break;
      case "cm": {
        const v = nums(6);
        if (v.length === 6 && v.every(Number.isFinite)) ctm = mul(v as M, ctm);
        break;
      }
      case "BT":
        tm = I;
        tlm = I;
        break;
      case "Tf":
        fontSize = Math.abs(parseFloat(ops[ops.length - 1])) || fontSize;
        break;
      case "Tm": {
        const v = nums(6);
        if (v.length === 6 && v.every(Number.isFinite)) {
          tm = v as M;
          tlm = tm;
        }
        break;
      }
      case "Td":
      case "TD": {
        const v = nums(2);
        if (v.length === 2 && v.every(Number.isFinite)) {
          tlm = mul([1, 0, 0, 1, v[0], v[1]], tlm);
          tm = tlm;
        }
        break;
      }
      case "T*":
        tlm = mul([1, 0, 0, 1, 0, -fontSize * 1.2], tlm);
        tm = tlm;
        break;
      case "Tj":
      case "TJ":
      case "'":
      case '"': {
        let chars = 0;
        let txt = "";
        for (const o of ops) {
          if (o[0] === "(") {
            const s = unesc(o.slice(1, -1));
            chars += s.length;
            txt += s;
          } else if (o[0] === "<" && o !== "<<") chars += Math.ceil(o.replace(/[^0-9A-Fa-f]/g, "").length / 2);
        }
        if (chars > 0 && mcs.length) {
          const w = chars * fontSize * 0.5 || 1;
          touch(aabb(mul(tm, ctm), 0, -0.2 * fontSize, w, 0.85 * fontSize));
          for (const mc of mcs) mc.text.push(txt);
          tm = mul([1, 0, 0, 1, w, 0], tm);
        }
        break;
      }
      case "BMC":
        mcs.push({ kind: "other", label: "", text: [] });
        break;
      case "BDC": {
        const tagIdx = (() => {
          for (let i = ops.length - 1; i >= 0; i--) if (ops[i] === "/Artifact" || ops[i] === "/OC") return i;
          return -1;
        })();
        const mc: MC = { kind: "other", label: "", text: [] };
        if (tagIdx >= 0) {
          const tag = ops[tagIdx];
          const rest = ops.slice(tagIdx + 1);
          if (tag === "/OC") {
            const nm = rest[0] && rest[0][0] === "/" ? nameOf(rest[0]) : "";
            const ocg = nm ? props?.get(PDFName.of(nm)) : undefined;
            const ocgDict = nm ? props?.lookupMaybe(PDFName.of(nm), PDFDict) : undefined;
            const title = ocgDict ? textOf(ocgDict.lookup(PDFName.of("Name"))) : "";
            const isOff = ocg instanceof PDFRef && off.has(ocg.toString());
            mc.kind = "layer";
            mc.label = `Warstwa: ${title || nm || "bez nazwy"}${isOff ? " (wyłączona)" : ""}`;
          } else {
            const get = (k: string) => {
              const i = rest.indexOf(k);
              return i >= 0 && rest[i + 1] && rest[i + 1][0] === "/" ? nameOf(rest[i + 1]) : "";
            };
            const type = get("/Type");
            const sub = get("/Subtype");
            if (sub === "Watermark") {
              mc.kind = "watermark";
              mc.label = KIND_LABEL.watermark;
            } else if (type === "Background" || sub === "Background") {
              mc.kind = "background";
              mc.label = KIND_LABEL.background;
            } else if (type === "Pagination" || sub === "Header" || sub === "Footer" || sub === "PageNum") {
              mc.kind = sub === "Footer" ? "footer" : sub === "PageNum" ? "pagenum" : "header";
              mc.label = sub === "Footer" ? KIND_LABEL.footer : sub === "PageNum" ? KIND_LABEL.pagenum : sub === "Header" ? KIND_LABEL.header : "Nagłówek / stopka strony";
            }
          }
        }
        mcs.push(mc);
        break;
      }
      case "EMC": {
        const mc = mcs.pop();
        if (mc && mc.kind !== "other") {
          const txt = mc.text.join(" ").replace(/\s+/g, " ").trim();
          push({ kind: mc.kind, label: mc.label, detail: txt ? txt.slice(0, 200) : undefined, box: mc.box ? vis(mc.box) : undefined });
        }
        break;
      }
      case "BI": {
        // obraz wbudowany w strumień – pomijamy dane aż do EI
        const idx = content.slice(re.lastIndex).search(/\sEI(?=\s|$)/);
        if (idx >= 0) re.lastIndex += idx + 3;
        const bx = aabb(ctm, 0, 0, 1, 1);
        touch(bx);
        reportImage(bx, "obraz wbudowany w treść", undefined);
        break;
      }
      case "Do": {
        const last = ops[ops.length - 1];
        const nm = last && last[0] === "/" ? nameOf(last) : "";
        if (!nm || !xobjs) break;
        const xo = xobjs.lookup(PDFName.of(nm));
        if (!(xo instanceof PDFStream)) break;
        const sub = textOf(xo.dict.lookup(PDFName.of("Subtype"))).replace(/^\//, "");
        if (sub === "Image") {
          const bx = aabb(ctm, 0, 0, 1, 1);
          touch(bx);
          const w = num(xo.dict.lookup(PDFName.of("Width")));
          const h = num(xo.dict.lookup(PDFName.of("Height")));
          reportImage(bx, w && h ? `${w} × ${h} px` : "", nm);
        } else if (sub === "Form") {
          const bb = numsOf(xo.dict.lookup(PDFName.of("BBox")), 4);
          const fm = numsOf(xo.dict.lookup(PDFName.of("Matrix")), 6);
          if (!bb) break;
          const mat: M = fm ? (fm as M) : I;
          const bx = aabb(mul(mat, ctm), Math.min(bb[0], bb[2]), Math.min(bb[1], bb[3]), Math.max(bb[0], bb[2]), Math.max(bb[1], bb[3]));
          touch(bx);
          const area = (bx[2] - bx[0]) * (bx[3] - bx[1]);
          if (area > pageArea * 0.5 || area < 4) break; // opakowanie całej strony – to nie jest osobny obiekt
          const info = streamText(xo);
          let text = info.text;
          let ops2 = info.ops;
          const sx = xo.dict.lookupMaybe(PDFName.of("Resources"), PDFDict)?.lookupMaybe(PDFName.of("XObject"), PDFDict);
          if (sx) {
            for (const k of sx.keys()) {
              const v = sx.lookup(k);
              if (v instanceof PDFStream) {
                const r = streamText(v);
                if (r.text) text = (text + " " + r.text).trim();
                ops2 += r.ops;
              }
            }
          }
          const printable = text.replace(/[^\p{L}\p{N}\s.,:;()\-/%@]/gu, "");
          const useful = printable.length >= Math.max(2, text.length * 0.6) ? printable.trim() : "";
          const special = !!xo.dict.get(PDFName.of("OC")) || !!xo.dict.get(PDFName.of("PieceInfo"));
          if (!useful && ops2 < 8 && !special) break; // pusty / dekoracyjny element
          const sig = `${nm}:${Math.round(bx[0])}:${Math.round(bx[1])}`;
          if (seenDo.has(sig)) break;
          seenDo.add(sig);
          push({
            kind: "form",
            label: ops2 >= 8 ? "Wbudowana tabelka / ramka (spłaszczony obiekt)" : "Wbudowany tekst / stempel (spłaszczony obiekt)",
            detail: useful ? useful.slice(0, 200) : undefined,
            box: vis(bx),
            table: ops2 >= 8,
          });
        }
        break;
      }
      default:
        break;
    }
    ops = [];
  }
}

function offLayers(page: LibPage): Set<string> {
  const out = new Set<string>();
  try {
    const ocp = page.doc.catalog.lookupMaybe(PDFName.of("OCProperties"), PDFDict);
    const offArr = ocp?.lookupMaybe(PDFName.of("D"), PDFDict)?.lookupMaybe(PDFName.of("OFF"), PDFArray);
    if (offArr) for (let i = 0; i < offArr.size(); i++) out.add(offArr.get(i).toString());
  } catch {
    /* ignore */
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* skan dokumentu: warstwy, XFA, liczba pól                            */
/* ------------------------------------------------------------------ */

export interface DocScan {
  layers: { name: string; off: boolean }[];
  xfa: boolean;
  fields: number;
}

const docScans = new Map<string, Promise<DocScan>>();

export function scanDocument(srcId: string): Promise<DocScan> {
  const hit = docScans.get(srcId);
  if (hit) return hit;
  const job = (async (): Promise<DocScan> => {
    const out: DocScan = { layers: [], xfa: false, fields: 0 };
    const src = getSource(srcId);
    if (!src) return out;
    const pdf = await loadForAp(src.bytes);
    if (!pdf) return out;
    try {
      const cat = pdf.catalog;
      const ocp = cat.lookupMaybe(PDFName.of("OCProperties"), PDFDict);
      const ocgs = ocp?.lookupMaybe(PDFName.of("OCGs"), PDFArray);
      const offArr = ocp?.lookupMaybe(PDFName.of("D"), PDFDict)?.lookupMaybe(PDFName.of("OFF"), PDFArray);
      const off = new Set<string>();
      if (offArr) for (let i = 0; i < offArr.size(); i++) off.add(offArr.get(i).toString());
      if (ocgs) {
        for (let i = 0; i < ocgs.size(); i++) {
          const d = ocgs.lookupMaybe(i, PDFDict);
          out.layers.push({ name: textOf(d?.lookup(PDFName.of("Name"))) || `Warstwa ${i + 1}`, off: off.has(ocgs.get(i).toString()) });
        }
      }
      const af = cat.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
      if (af) {
        out.xfa = !!af.get(PDFName.of("XFA"));
        out.fields = af.lookupMaybe(PDFName.of("Fields"), PDFArray)?.size() ?? 0;
      }
    } catch {
      /* ignore */
    }
    return out;
  })().catch(() => ({ layers: [], xfa: false, fields: 0 }));
  docScans.set(srcId, job);
  return job;
}

export function clearDocScan(srcId?: string) {
  for (const k of [...docScans.keys()]) if (!srcId || k === srcId) docScans.delete(k);
}
