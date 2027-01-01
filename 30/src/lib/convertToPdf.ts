/* Konwersja do PDF: Word (.docx), Excel (.xlsx), PowerPoint (.pptx), OpenDocument (.odt / .ods), RTF, HTML, Markdown, CSV / TSV, JSON i TXT → PDF.
 * Działa lokalnie (JSZip + DOMParser + pdf-lib): pliki są parsowane do prostego modelu bloków (`DocBlock`) i składane w PDF
 * z wbudowanymi czcionkami (polskie znaki OK). Układ jest UPROSZCZONY – zachowuje tekst, nagłówki, listy, tabele, pogrubienia,
 * kursywę, podkreślenia, obrazy (PNG / JPEG) i podział na strony; nie odwzorowuje pikselowo oryginalnego wyglądu (to robi pełny pakiet Office). */
import JSZip from "jszip";
import { PDFDocument, rgb, type PDFImage, type PDFPage } from "pdf-lib";
import { FontSet, hexToRgb } from "./pdfText";
import { parseDocxModel } from "./docxParse";
import { renderDocx } from "./docxLayout";
import { viteFontLoader } from "./docxFontsVite";
import { OFFICE_ONLY_EXT, OFFICE_EXT, convertViaOffice, officeBridgeAvailable } from "./officeConvert";
import { getPrefs, type ConvMode } from "./prefs";

export interface Inline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  size?: number;
  color?: string;
}

export type DocBlock =
  | { k: "p"; runs: Inline[]; size?: number; align?: "l" | "c" | "r"; heading?: number; list?: "bullet" | "number"; level?: number; mono?: boolean }
  | { k: "table"; rows: string[][]; header?: boolean }
  | { k: "image"; bytes: Uint8Array; mime: string; w?: number; h?: number }
  | { k: "break" };

export interface PageSetup {
  w: number;
  h: number;
  mt: number;
  mb: number;
  ml: number;
  mr: number;
}

const A4: PageSetup = { w: 595.28, h: 841.89, mt: 56.7, mb: 56.7, ml: 56.7, mr: 56.7 };
const A4L: PageSetup = { w: 841.89, h: 595.28, mt: 42.5, mb: 42.5, ml: 42.5, mr: 42.5 };

export interface ConvToPdfResult {
  bytes: Uint8Array;
  name: string;
  info: string;
}

export const TO_PDF_EXT = ["docx", "xlsx", "pptx", "odt", "ods", "rtf", "html", "htm", "md", "markdown", "csv", "tsv", "json", "txt", "xml", ...OFFICE_ONLY_EXT] as const;
export const TO_PDF_ACCEPT = TO_PDF_EXT.map((e) => `.${e}`).join(",");
/** atrybut `accept` okien „Otwórz”: PDF + formaty konwertowane do PDF */
export const OPEN_ACCEPT = `application/pdf,application/x-pdf,application/octet-stream,.pdf,.PDF,${TO_PDF_ACCEPT}`;
export const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();
export const isConvertible = (name: string) => (TO_PDF_EXT as readonly string[]).includes(extOf(name));

/* ------------------------------------------------------------------ */
/* pomocnicze XML                                                       */
/* ------------------------------------------------------------------ */

const parseXml = (xml: string): Document => new DOMParser().parseFromString(xml.replace(/^\uFEFF/, ""), "application/xml");
const kids = (el: Element | null | undefined, local?: string): Element[] => (el ? Array.from(el.children).filter((c) => !local || c.localName === local) : []);
const kid = (el: Element | null | undefined, local: string): Element | undefined => kids(el, local)[0];
const desc = (el: Element | Document, local: string): Element[] => Array.from(el.getElementsByTagNameNS("*", local));
const at = (el: Element | null | undefined, local: string): string => {
  if (!el) return "";
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
  return "";
};
const on = (el: Element | null | undefined) => !!el && at(el, "val") !== "0" && at(el, "val") !== "false" && at(el, "val") !== "off";

async function zipText(z: JSZip, path: string): Promise<string | null> {
  const f = z.file(path);
  return f ? f.async("string") : null;
}

function relMap(xml: string | null): Map<string, string> {
  const m = new Map<string, string>();
  if (!xml) return m;
  for (const r of desc(parseXml(xml), "Relationship")) m.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");
  return m;
}

function resolvePath(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

const mimeOfName = (n: string) => (/\.png$/i.test(n) ? "image/png" : /\.jpe?g$/i.test(n) ? "image/jpeg" : "");

/* ------------------------------------------------------------------ */
/* DOCX                                                                 */
/* ------------------------------------------------------------------ */

async function parseDocx(z: JSZip): Promise<{ blocks: DocBlock[]; page: PageSetup }> {
  const docXml = await zipText(z, "word/document.xml");
  if (!docXml) throw new Error("To nie jest poprawny plik Word (brak word/document.xml).");
  const doc = parseXml(docXml);
  const rels = relMap(await zipText(z, "word/_rels/document.xml.rels"));
  // style → nagłówek
  const styleName = new Map<string, string>();
  const stylesXml = await zipText(z, "word/styles.xml");
  if (stylesXml) for (const s of desc(parseXml(stylesXml), "style")) styleName.set(at(s, "styleId"), at(kid(s, "name"), "val").toLowerCase());
  // numeracja
  const numFmt = new Map<string, string>();
  const numXml = await zipText(z, "word/numbering.xml");
  if (numXml) {
    const nd = parseXml(numXml);
    const abs = new Map<string, Map<string, string>>();
    for (const a of desc(nd, "abstractNum")) {
      const lv = new Map<string, string>();
      for (const l of kids(a, "lvl")) lv.set(at(l, "ilvl"), at(kid(l, "numFmt"), "val"));
      abs.set(at(a, "abstractNumId"), lv);
    }
    for (const n of desc(nd, "num")) {
      const lv = abs.get(at(kid(n, "abstractNumId"), "val"));
      if (lv) for (const [k, v] of lv) numFmt.set(`${at(n, "numId")}:${k}`, v);
    }
  }
  const body = desc(doc, "body")[0];
  const blocks: DocBlock[] = [];
  const page: PageSetup = { ...A4 };
  const sect = desc(doc, "sectPr").pop();
  if (sect) {
    const sz = kid(sect, "pgSz");
    const mar = kid(sect, "pgMar");
    const tw = (v: string, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) / 20 : d);
    if (sz) {
      page.w = tw(at(sz, "w"), page.w);
      page.h = tw(at(sz, "h"), page.h);
    }
    if (mar) {
      page.mt = Math.min(tw(at(mar, "top"), page.mt), 120);
      page.mb = Math.min(tw(at(mar, "bottom"), page.mb), 120);
      page.ml = Math.min(tw(at(mar, "left"), page.ml), 120);
      page.mr = Math.min(tw(at(mar, "right"), page.mr), 120);
    }
  }

  const imageOf = async (el: Element): Promise<DocBlock | null> => {
    const blip = desc(el, "blip")[0];
    if (!blip) return null;
    const id = blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") || at(blip, "embed");
    const target = rels.get(id);
    if (!target) return null;
    const path = resolvePath("word/document.xml", target);
    const mime = mimeOfName(path);
    const f = z.file(path);
    if (!mime || !f) return null;
    const ext = desc(el, "extent")[0];
    const cx = Number(at(ext, "cx")) / 12700;
    const cy = Number(at(ext, "cy")) / 12700;
    return { k: "image", bytes: await f.async("uint8array"), mime, w: cx || undefined, h: cy || undefined };
  };

  const paragraph = async (p: Element, out: DocBlock[]) => {
    const ppr = kid(p, "pPr");
    const sid = at(kid(ppr, "pStyle"), "val");
    const sname = styleName.get(sid) ?? sid.toLowerCase();
    let heading = 0;
    const hm = /(?:heading|nag[łl]?[óo]?wek|nagwek)\s*(\d)/i.exec(sname);
    if (hm) heading = Math.min(6, Number(hm[1]));
    else if (/^(title|tytu)/i.test(sname)) heading = 1;
    const jc = at(kid(ppr, "jc"), "val");
    const numPr = kid(ppr, "numPr");
    let list: "bullet" | "number" | undefined;
    let level = 0;
    if (numPr) {
      level = Number(at(kid(numPr, "ilvl"), "val")) || 0;
      const fmt = numFmt.get(`${at(kid(numPr, "numId"), "val")}:${level}`);
      if (at(kid(numPr, "numId"), "val") !== "0") list = fmt === "bullet" || !fmt ? "bullet" : "number";
    } else if (/list|lista/.test(sname)) list = /number|numer/.test(sname) ? "number" : "bullet";
    const runs: Inline[] = [];
    let pageBreak = false;
    const walk = async (el: Element) => {
      for (const c of Array.from(el.children)) {
        if (c.localName === "r") {
          const rpr = kid(c, "rPr");
          const sz = Number(at(kid(rpr, "sz"), "val"));
          const color = at(kid(rpr, "color"), "val");
          const style = {
            bold: on(kid(rpr, "b")),
            italic: on(kid(rpr, "i")),
            underline: !!kid(rpr, "u") && at(kid(rpr, "u"), "val") !== "none",
            size: sz ? sz / 2 : undefined,
            color: /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : undefined,
          };
          for (const rc of Array.from(c.children)) {
            if (rc.localName === "t") runs.push({ text: rc.textContent ?? "", ...style });
            else if (rc.localName === "tab") runs.push({ text: "    ", ...style });
            else if (rc.localName === "br") {
              if (at(rc, "type") === "page") pageBreak = true;
              else runs.push({ text: "\n", ...style });
            } else if (rc.localName === "drawing" || rc.localName === "pict") {
              const img = await imageOf(rc);
              if (img) out.push(img);
            }
          }
        } else if (c.localName === "hyperlink" || c.localName === "smartTag" || c.localName === "sdt" || c.localName === "sdtContent" || c.localName === "ins") await walk(c);
      }
    };
    await walk(p);
    if (runs.some((r) => r.text.trim()) || list) out.push({ k: "p", runs, heading: heading || undefined, align: jc === "center" ? "c" : jc === "right" ? "r" : "l", list, level });
    else if (!out.length || out[out.length - 1].k !== "break") out.push({ k: "p", runs: [{ text: " " }], size: 6 });
    if (pageBreak) out.push({ k: "break" });
  };

  const table = (t: Element): DocBlock => {
    const rows: string[][] = [];
    for (const tr of kids(t, "tr")) {
      rows.push(kids(tr, "tc").map((tc) => desc(tc, "p").map((p) => desc(p, "t").map((x) => x.textContent ?? "").join("")).filter(Boolean).join("\n")));
    }
    return { k: "table", rows, header: true };
  };

  const walkBody = async (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.localName === "p") await paragraph(c, blocks);
      else if (c.localName === "tbl") blocks.push(table(c));
      else if (c.localName === "sdt") {
        const content = kid(c, "sdtContent");
        if (content) await walkBody(content);
      }
    }
  };
  if (body) await walkBody(body);
  return { blocks, page };
}

/* ------------------------------------------------------------------ */
/* XLSX                                                                 */
/* ------------------------------------------------------------------ */

const colIndex = (ref: string) => {
  const m = /^([A-Z]+)/i.exec(ref);
  let n = 0;
  for (const ch of (m?.[1] ?? "A").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function parseXlsx(z: JSZip): Promise<{ blocks: DocBlock[]; page: PageSetup }> {
  const wbXml = await zipText(z, "xl/workbook.xml");
  if (!wbXml) throw new Error("To nie jest poprawny plik Excel (brak xl/workbook.xml).");
  const wb = parseXml(wbXml);
  const rels = relMap(await zipText(z, "xl/_rels/workbook.xml.rels"));
  const shared: string[] = [];
  const ssXml = await zipText(z, "xl/sharedStrings.xml");
  if (ssXml) for (const si of desc(parseXml(ssXml), "si")) shared.push(desc(si, "t").map((t) => t.textContent ?? "").join(""));
  const blocks: DocBlock[] = [];
  let maxCols = 0;
  let first = true;
  for (const sh of desc(wb, "sheet")) {
    const rid = sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || at(sh, "id");
    const target = rels.get(rid);
    if (!target) continue;
    const xml = await zipText(z, resolvePath("xl/workbook.xml", target));
    if (!xml) continue;
    const rows: string[][] = [];
    for (const row of desc(parseXml(xml), "row")) {
      const cells: string[] = [];
      for (const c of kids(row, "c")) {
        const idx = colIndex(c.getAttribute("r") ?? "A1");
        const t = c.getAttribute("t");
        let v = kid(c, "v")?.textContent ?? "";
        if (t === "s") v = shared[Number(v)] ?? "";
        else if (t === "inlineStr") v = desc(c, "t").map((x) => x.textContent ?? "").join("");
        else if (t === "b") v = v === "1" ? "PRAWDA" : "FAŁSZ";
        else if (v && !t) {
          const n = Number(v);
          if (Number.isFinite(n)) v = String(Math.round(n * 1e10) / 1e10).replace(".", ",");
        }
        while (cells.length < idx) cells.push("");
        cells[idx] = v;
      }
      rows.push(cells);
    }
    while (rows.length && rows[rows.length - 1].every((c) => !c)) rows.pop();
    if (!rows.length) continue;
    maxCols = Math.max(maxCols, ...rows.map((r) => r.length));
    if (!first) blocks.push({ k: "break" });
    first = false;
    blocks.push({ k: "p", runs: [{ text: at(sh, "name") || "Arkusz", bold: true }], heading: 2 });
    blocks.push({ k: "table", rows, header: true });
  }
  if (!blocks.length) throw new Error("Skoroszyt jest pusty.");
  return { blocks, page: maxCols > 6 ? A4L : A4 };
}

/* ------------------------------------------------------------------ */
/* OpenDocument (ODT / ODS)                                             */
/* ------------------------------------------------------------------ */

async function parseOdf(z: JSZip): Promise<{ blocks: DocBlock[]; page: PageSetup }> {
  const xml = await zipText(z, "content.xml");
  if (!xml) throw new Error("To nie jest poprawny plik OpenDocument (brak content.xml).");
  const doc = parseXml(xml);
  const blocks: DocBlock[] = [];
  const textOf = (el: Element): string => {
    let s = "";
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) s += n.textContent;
      else if (n.nodeType === 1) {
        const e = n as Element;
        if (e.localName === "tab") s += "    ";
        else if (e.localName === "line-break") s += "\n";
        else if (e.localName === "s") s += " ".repeat(Number(at(e, "c")) || 1);
        else s += textOf(e);
      }
    }
    return s;
  };
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.localName === "h") blocks.push({ k: "p", runs: [{ text: textOf(c), bold: true }], heading: Number(at(c, "outline-level")) || 1 });
      else if (c.localName === "p") blocks.push({ k: "p", runs: [{ text: textOf(c) || " " }] });
      else if (c.localName === "list") {
        for (const li of desc(c, "list-item")) for (const p of desc(li, "p")) blocks.push({ k: "p", runs: [{ text: textOf(p) }], list: "bullet" });
      } else if (c.localName === "table") {
        const rows: string[][] = [];
        for (const tr of desc(c, "table-row")) {
          const cells: string[] = [];
          for (const tc of kids(tr, "table-cell")) {
            const rep = Math.min(Number(at(tc, "number-columns-repeated")) || 1, 30);
            const txt = desc(tc, "p").map(textOf).join("\n");
            for (let i = 0; i < rep; i++) cells.push(txt);
          }
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length) blocks.push({ k: "table", rows, header: true });
      } else if (["section", "text", "body", "spreadsheet", "document-content", "office:text"].includes(c.localName)) walk(c);
    }
  };
  const root = desc(doc, "body")[0];
  if (root) walk(root);
  const wide = blocks.some((b) => b.k === "table" && b.rows.some((r) => r.length > 6));
  return { blocks, page: wide ? A4L : A4 };
}

/* ------------------------------------------------------------------ */
/* PPTX – slajdy rysowane w pozycjach z pliku                           */
/* ------------------------------------------------------------------ */

interface SlideShape {
  kind: "text" | "image" | "table";
  x: number;
  y: number;
  w: number;
  h: number;
  paras?: { runs: Inline[]; align: "l" | "c" | "r"; bullet: boolean }[];
  img?: { bytes: Uint8Array; mime: string };
  rows?: string[][];
}
interface Slide {
  shapes: SlideShape[];
}

async function parsePptx(z: JSZip): Promise<{ slides: Slide[]; w: number; h: number }> {
  const preXml = await zipText(z, "ppt/presentation.xml");
  if (!preXml) throw new Error("To nie jest poprawny plik PowerPoint (brak ppt/presentation.xml).");
  const pre = parseXml(preXml);
  const sz = desc(pre, "sldSz")[0];
  const W = (Number(at(sz, "cx")) || 9144000) / 12700;
  const H = (Number(at(sz, "cy")) || 6858000) / 12700;
  const rels = relMap(await zipText(z, "ppt/_rels/presentation.xml.rels"));
  const slides: Slide[] = [];
  for (const sid of desc(pre, "sldId")) {
    const rid = sid.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || at(sid, "id");
    const target = rels.get(rid);
    if (!target) continue;
    const spath = resolvePath("ppt/presentation.xml", target);
    const sxml = await zipText(z, spath);
    if (!sxml) continue;
    const srels = relMap(await zipText(z, spath.replace(/([^/]+)$/, "_rels/$1.rels")));
    const sd = parseXml(sxml);
    const shapes: SlideShape[] = [];
    let bodyY = H * 0.24;
    const frame = (el: Element) => {
      const x = desc(el, "off")[0];
      const e = desc(el, "ext")[0];
      return x && e ? { x: Number(at(x, "x")) / 12700, y: Number(at(x, "y")) / 12700, w: Number(at(e, "cx")) / 12700, h: Number(at(e, "cy")) / 12700 } : null;
    };
    const tree = desc(sd, "spTree")[0];
    const handle = async (el: Element) => {
      for (const c of Array.from(el.children)) {
        if (c.localName === "grpSp") await handle(c);
        else if (c.localName === "sp") {
          const tx = kid(c, "txBody");
          if (!tx) continue;
          const ph = desc(c, "ph")[0];
          const phType = at(ph, "type");
          const isTitle = phType === "title" || phType === "ctrTitle";
          const spPr = kid(c, "spPr");
          let fr = spPr ? frame(spPr) : null;
          const paras = kids(tx, "p").map((p) => {
            const ppr = kid(p, "pPr");
            const algn = at(ppr, "algn");
            const runs: Inline[] = [];
            for (const r of Array.from(p.children)) {
              if (r.localName === "r" || r.localName === "fld") {
                const rp = kid(r, "rPr");
                const s = Number(at(rp, "sz"));
                runs.push({ text: kid(r, "t")?.textContent ?? "", bold: at(rp, "b") === "1" || isTitle, italic: at(rp, "i") === "1", underline: !!at(rp, "u") && at(rp, "u") !== "none", size: s ? s / 100 : isTitle ? 32 : phType === "subTitle" ? 22 : 18 });
              } else if (r.localName === "br") runs.push({ text: "\n" });
            }
            return { runs, align: (algn === "ctr" ? "c" : algn === "r" ? "r" : "l") as "l" | "c" | "r", bullet: !!kid(ppr, "buChar") || (!!ph && !isTitle && phType !== "subTitle" && !kid(ppr, "buNone") && phType !== "ctrTitle") };
          });
          if (!paras.some((p) => p.runs.some((r) => r.text.trim()))) continue;
          if (!fr || !fr.w || !fr.h) {
            fr = isTitle ? { x: W * 0.06, y: H * 0.05, w: W * 0.88, h: H * 0.16 } : { x: W * 0.06, y: bodyY, w: W * 0.88, h: H * 0.66 };
            if (!isTitle) bodyY += H * 0.1;
          }
          shapes.push({ kind: "text", ...fr, paras });
        } else if (c.localName === "pic") {
          const blip = desc(c, "blip")[0];
          const rid = blip?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") || at(blip, "embed");
          const t = srels.get(rid);
          const fr = frame(kid(c, "spPr") ?? c);
          if (!t || !fr) continue;
          const ipath = resolvePath(spath, t);
          const mime = mimeOfName(ipath);
          const f = z.file(ipath);
          if (mime && f) shapes.push({ kind: "image", ...fr, img: { bytes: await f.async("uint8array"), mime } });
        } else if (c.localName === "graphicFrame") {
          const tbl = desc(c, "tbl")[0];
          const fr = frame(c);
          if (!tbl || !fr) continue;
          const rows = kids(tbl, "tr").map((tr) => kids(tr, "tc").map((tc) => desc(tc, "t").map((t) => t.textContent ?? "").join(" ")));
          shapes.push({ kind: "table", ...fr, rows });
        }
      }
    };
    if (tree) await handle(tree);
    slides.push({ shapes });
  }
  if (!slides.length) throw new Error("Prezentacja nie zawiera slajdów.");
  return { slides, w: W, h: H };
}

/* ------------------------------------------------------------------ */
/* RTF                                                                  */
/* ------------------------------------------------------------------ */

function parseRtf(src: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  let runs: Inline[] = [];
  let cur = "";
  const state = { b: false, i: false, u: false, skip: 0, size: 0 };
  const stack: (typeof state)[] = [];
  const SKIP = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "footnote", "generator", "listtable", "listoverridetable", "rsidtbl", "themedata", "datastore", "latentstyles", "xmlnstbl"]);
  const pushRun = () => {
    if (cur) runs.push({ text: cur, bold: state.b, italic: state.i, underline: state.u, size: state.size || undefined });
    cur = "";
  };
  const endPara = () => {
    pushRun();
    if (runs.some((r) => r.text.trim())) blocks.push({ k: "p", runs });
    runs = [];
  };
  let tableRow: string[] = [];
  let tableRows: string[][] = [];
  let cell = "";
  let inTable = false;
  let i = 0;
  let skipUnicode = 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "{") {
      stack.push({ ...state });
      i++;
      if (src[i] === "\\" && src[i + 1] === "*") state.skip++;
    } else if (ch === "}") {
      pushRun();
      const p = stack.pop();
      if (p) Object.assign(state, p);
      i++;
    } else if (ch === "\\") {
      i++;
      const n = src[i];
      if (n === "'") {
        const code = parseInt(src.slice(i + 1, i + 3), 16);
        i += 3;
        if (!state.skip) cur += new TextDecoder("windows-1250").decode(new Uint8Array([code]));
      } else if (n === "\\" || n === "{" || n === "}") {
        if (!state.skip) cur += n;
        i++;
      } else if (n === "~") {
        if (!state.skip) cur += "\u00a0";
        i++;
      } else if (n === "*") i++;
      else if (/[a-zA-Z]/.test(n)) {
        let j = i;
        while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
        const word = src.slice(i, j);
        let k = j;
        if (src[k] === "-") k++;
        while (k < src.length && /[0-9]/.test(src[k])) k++;
        const param = k > j ? Number(src.slice(j, k)) : undefined;
        i = k;
        if (src[i] === " ") i++;
        if (SKIP.has(word)) state.skip++;
        if (state.skip) continue;
        if (word === "par" || word === "line" || word === "sect") {
          if (inTable) cell += "\n";
          else if (word === "line") cur += "\n";
          else endPara();
        } else if (word === "page") {
          endPara();
          blocks.push({ k: "break" });
        } else if (word === "tab") cur += "    ";
        else if (word === "bullet") cur += "•";
        else if (word === "b") {
          pushRun();
          state.b = param !== 0;
        } else if (word === "i") {
          pushRun();
          state.i = param !== 0;
        } else if (word === "ul") {
          pushRun();
          state.u = param !== 0;
        } else if (word === "ulnone") {
          pushRun();
          state.u = false;
        } else if (word === "fs" && param) {
          pushRun();
          state.size = param / 2;
        } else if (word === "pard") {
          /* nowy akapit */
        } else if (word === "uc" && param !== undefined) skipUnicode = param;
        else if (word === "u" && param !== undefined) {
          const cp = param < 0 ? param + 65536 : param;
          if (inTable) cell += String.fromCharCode(cp);
          else cur += String.fromCharCode(cp);
          // pomiń znak zastępczy po \uN
          for (let s = 0; s < skipUnicode; s++) {
            if (src[i] === "\\" && src[i + 1] === "'") i += 4;
            else if (src[i] && src[i] !== "\\" && src[i] !== "{" && src[i] !== "}") i++;
          }
        } else if (word === "intbl") inTable = true;
        else if (word === "cell") {
          tableRow.push(cell.trim());
          cell = "";
        } else if (word === "row") {
          tableRows.push(tableRow);
          tableRow = [];
        } else if (word === "trowd") {
          if (!inTable && tableRows.length === 0) endPara();
        }
        if (inTable && word === "pard") inTable = false;
        if (!inTable && tableRows.length && word !== "intbl" && word !== "trowd" && word !== "cell" && word !== "row" && !/^(cellx|clb|brd|trgaph|clvert|trleft|trrh|trbrdr|clmgf|clmrg|cl|tr)/.test(word) && word !== "pard") {
          blocks.push({ k: "table", rows: tableRows, header: true });
          tableRows = [];
        }
      } else i++;
    } else {
      if (ch !== "\r" && ch !== "\n" && !state.skip) {
        if (inTable) cell += ch;
        else cur += ch;
      }
      i++;
    }
  }
  if (tableRows.length) blocks.push({ k: "table", rows: tableRows, header: true });
  endPara();
  return blocks;
}

/* ------------------------------------------------------------------ */
/* HTML / Markdown / tekst / CSV / JSON                                 */
/* ------------------------------------------------------------------ */

function parseHtml(html: string): DocBlock[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,head,noscript").forEach((e) => e.remove());
  const blocks: DocBlock[] = [];
  let runs: Inline[] = [];
  const flush = (extra?: Partial<Extract<DocBlock, { k: "p" }>>) => {
    if (runs.some((r) => r.text.trim())) blocks.push({ k: "p", runs, ...extra });
    runs = [];
  };
  const inline = (n: Node, st: { b?: boolean; i?: boolean; u?: boolean; mono?: boolean }) => {
    if (n.nodeType === 3) {
      const t = (n.textContent ?? "").replace(/[\t\r\n ]+/g, " ");
      if (t) runs.push({ text: t, bold: st.b, italic: st.i, underline: st.u });
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as HTMLElement;
    const tag = e.tagName.toLowerCase();
    const ns = { ...st };
    if (tag === "b" || tag === "strong") ns.b = true;
    if (tag === "i" || tag === "em") ns.i = true;
    if (tag === "u" || tag === "a") ns.u = tag === "u" ? true : st.u;
    if (tag === "br") runs.push({ text: "\n" });
    else for (const c of Array.from(e.childNodes)) inline(c, ns);
  };
  const block = (e: Element, listType?: "bullet" | "number", level = 0) => {
    const tag = e.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      flush();
      inline(e, { b: true });
      flush({ heading: Number(tag[1]) });
    } else if (tag === "p" || tag === "div" || tag === "section" || tag === "article" || tag === "body" || tag === "main" || tag === "header" || tag === "footer" || tag === "blockquote" || tag === "figure") {
      const hasBlockChild = Array.from(e.children).some((c) => /^(p|div|h[1-6]|ul|ol|table|pre|section|article|blockquote)$/i.test(c.tagName));
      if (hasBlockChild) {
        flush();
        for (const n of Array.from(e.childNodes)) {
          if (n.nodeType === 1) block(n as Element, listType, level);
          else inline(n, {});
        }
        flush();
      } else {
        flush();
        inline(e, {});
        flush();
      }
    } else if (tag === "ul" || tag === "ol") {
      flush();
      for (const li of Array.from(e.children)) {
        if (li.tagName.toLowerCase() !== "li") continue;
        for (const n of Array.from(li.childNodes)) {
          if (n.nodeType === 1 && /^(ul|ol)$/i.test((n as Element).tagName)) {
            flush({ list: tag === "ul" ? "bullet" : "number", level });
            block(n as Element, undefined, level + 1);
          } else inline(n, {});
        }
        flush({ list: tag === "ul" ? "bullet" : "number", level });
      }
    } else if (tag === "table") {
      flush();
      const rows = Array.from(e.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()));
      if (rows.length) blocks.push({ k: "table", rows, header: !!e.querySelector("th") || true });
    } else if (tag === "pre") {
      flush();
      for (const l of (e.textContent ?? "").replace(/\t/g, "    ").split("\n")) blocks.push({ k: "p", runs: [{ text: l || " " }], mono: true, size: 9 });
    } else if (tag === "hr") {
      flush();
    } else if (tag === "img") {
      const src = (e as HTMLImageElement).getAttribute("src") ?? "";
      const m = /^data:(image\/(?:png|jpeg));base64,(.+)$/i.exec(src);
      if (m) {
        flush();
        const bin = atob(m[2]);
        const bytes = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
        blocks.push({ k: "image", bytes, mime: m[1].toLowerCase() });
      }
    } else inline(e, {});
  };
  block(doc.body);
  flush();
  return blocks;
}

function inlineMd(s: string): Inline[] {
  const out: Inline[] = [];
  const rx = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  for (const m of s.matchAll(rx)) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index) });
    const t = m[0];
    if (t.startsWith("**") || t.startsWith("__")) out.push({ text: t.slice(2, -2), bold: true });
    else if (t.startsWith("`")) out.push({ text: t.slice(1, -1) });
    else if (t.startsWith("[")) {
      const mm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      out.push({ text: mm[1], underline: true, color: "#1473e6" });
    } else out.push({ text: t.slice(1, -1), italic: true });
    last = m.index! + t.length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

function parseMarkdown(src: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const lines = src.replace(/\r/g, "").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ k: "p", runs: inlineMd(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m: RegExpExecArray | null;
    if (/^```/.test(l)) {
      flush();
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) {
        blocks.push({ k: "p", runs: [{ text: lines[i].replace(/\t/g, "    ") || " " }], mono: true, size: 9 });
        i++;
      }
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) {
      flush();
      blocks.push({ k: "p", runs: inlineMd(m[2]).map((r) => ({ ...r, bold: true })), heading: m[1].length });
    } else if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(l))) {
      flush();
      blocks.push({ k: "p", runs: inlineMd(m[2]), list: "bullet", level: Math.floor(m[1].length / 2) });
    } else if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(l))) {
      flush();
      blocks.push({ k: "p", runs: inlineMd(m[2]), list: "number", level: Math.floor(m[1].length / 2) });
    } else if (/^\s*\|.*\|\s*$/.test(l)) {
      flush();
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*|`/g, "")));
        i++;
      }
      i--;
      blocks.push({ k: "table", rows, header: true });
    } else if (/^\s*([-*_]\s*){3,}$/.test(l)) {
      flush();
      blocks.push({ k: "break" });
    } else if (!l.trim()) flush();
    else para.push(l.trim());
  }
  flush();
  return blocks;
}

function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function parsePlain(text: string, mono = false): DocBlock[] {
  const blocks: DocBlock[] = [];
  for (const l of text.replace(/\r/g, "").replace(/\t/g, "    ").split("\n")) blocks.push({ k: "p", runs: [{ text: l || " " }], mono, size: mono ? 9.5 : undefined });
  return blocks;
}

/* ------------------------------------------------------------------ */
/* renderer                                                             */
/* ------------------------------------------------------------------ */

interface Word {
  text: string;
  w: number;
  st: Inline;
  space: number;
}
interface Line {
  words: Word[];
  width: number;
  size: number;
}

class Writer {
  pdf!: PDFDocument;
  reg!: FontSet;
  bold!: FontSet;
  mono!: FontSet;
  images = new Map<Uint8Array, PDFImage>();

  static async create(allText: string): Promise<Writer> {
    const w = new Writer();
    w.pdf = await PDFDocument.create();
    w.reg = await FontSet.create(w.pdf, "arial", false, [allText]);
    w.bold = await FontSet.create(w.pdf, "arial", true, [allText]);
    w.mono = await FontSet.create(w.pdf, "courier", false, [allText]);
    w.pdf.setProducer("PdfForge");
    w.pdf.setCreator("PdfForge");
    return w;
  }

  fontFor(st: Inline, mono?: boolean): FontSet {
    return mono ? this.mono : st.bold ? this.bold : this.reg;
  }

  /** zawija tekst w linie o szerokości `maxW` */
  layout(runs: Inline[], size: number, maxW: number, mono?: boolean): Line[] {
    const lines: Line[] = [];
    let cur: Line = { words: [], width: 0, size };
    const newLine = () => {
      lines.push(cur);
      cur = { words: [], width: 0, size };
    };
    for (const r of runs) {
      const rs = r.size ?? size;
      const parts = r.text.split("\n");
      parts.forEach((part, pi) => {
        if (pi > 0) newLine();
        for (const tok of part.split(/(\s+)/)) {
          if (!tok) continue;
          const fs = this.fontFor(r, mono);
          const isSpace = /^\s+$/.test(tok);
          const t = isSpace ? " " : tok;
          const w = fs.width(t, rs);
          if (isSpace) {
            if (cur.words.length) {
              cur.words.push({ text: " ", w, st: r, space: 1 });
              cur.width += w;
            }
            continue;
          }
          if (cur.width + w > maxW && cur.words.length) {
            while (cur.words.length && cur.words[cur.words.length - 1].space) cur.width -= cur.words.pop()!.w;
            newLine();
          }
          // bardzo długie słowo – łamiemy znakami
          if (w > maxW) {
            let chunk = "";
            for (const ch of Array.from(t)) {
              if (fs.width(chunk + ch, rs) > maxW - cur.width && chunk) {
                const cw = fs.width(chunk, rs);
                cur.words.push({ text: chunk, w: cw, st: { ...r, size: rs }, space: 0 });
                cur.width += cw;
                newLine();
                chunk = "";
              }
              chunk += ch;
            }
            if (chunk) {
              const cw = fs.width(chunk, rs);
              cur.words.push({ text: chunk, w: cw, st: { ...r, size: rs }, space: 0 });
              cur.width += cw;
            }
            continue;
          }
          cur.words.push({ text: t, w, st: { ...r, size: rs }, space: 0 });
          cur.width += w;
          cur.size = Math.max(cur.size, rs);
        }
      });
    }
    while (cur.words.length && cur.words[cur.words.length - 1].space) cur.width -= cur.words.pop()!.w;
    if (cur.words.length || !lines.length) lines.push(cur);
    return lines;
  }

  drawLine(page: PDFPage, ln: Line, x: number, baseY: number, boxW: number, align: "l" | "c" | "r", mono?: boolean) {
    let cx = x + (align === "c" ? (boxW - ln.width) / 2 : align === "r" ? boxW - ln.width : 0);
    // łączymy sąsiednie słowa o tym samym stylu w jeden napis
    let buf = "";
    let bst: Inline | null = null;
    let bx = cx;
    const same = (a: Inline, b: Inline) => !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && a.color === b.color && (a.size ?? 0) === (b.size ?? 0);
    const flush = () => {
      if (buf && bst) {
        const fs = this.fontFor(bst, mono);
        fs.drawStyled(page, buf, bx, baseY, bst.size ?? ln.size, bst.color ? hexToRgb(bst.color) : { r: 0, g: 0, b: 0 }, 0, { italic: bst.italic, underline: bst.underline });
      }
      buf = "";
      bst = null;
    };
    for (const w of ln.words) {
      if (!bst || !same(bst, w.st)) {
        flush();
        bst = w.st;
        bx = cx;
      }
      buf += w.text;
      cx += w.w;
    }
    flush();
  }

  async image(b: { bytes: Uint8Array; mime: string }): Promise<PDFImage | null> {
    let im = this.images.get(b.bytes);
    if (im) return im;
    try {
      im = b.mime === "image/png" ? await this.pdf.embedPng(b.bytes) : await this.pdf.embedJpg(b.bytes);
      this.images.set(b.bytes, im);
      return im;
    } catch {
      return null;
    }
  }
}

const HEAD_SIZE = [0, 22, 18, 15, 13, 12, 11];

async function renderFlow(blocks: DocBlock[], pg: PageSetup, baseSize = 11): Promise<Uint8Array> {
  const texts: string[] = [];
  for (const b of blocks) {
    if (b.k === "p") texts.push(b.runs.map((r) => r.text).join(""));
    else if (b.k === "table") texts.push(b.rows.map((r) => r.join(" ")).join(" "));
  }
  const W = await Writer.create(texts.join("\n") + "•–—„”“‘’…");
  let page = W.pdf.addPage([pg.w, pg.h]);
  let y = pg.h - pg.mt;
  const contentW = pg.w - pg.ml - pg.mr;
  const bottom = pg.mb;
  let numCounter = 0;
  const newPage = () => {
    page = W.pdf.addPage([pg.w, pg.h]);
    y = pg.h - pg.mt;
  };
  const ensure = (h: number) => {
    if (y - h < bottom) newPage();
  };
  let pageHasContent = false;

  for (const b of blocks) {
    if (b.k === "break") {
      if (pageHasContent) newPage();
      pageHasContent = false;
      numCounter = 0;
      continue;
    }
    if (b.k === "image") {
      const im = await W.image(b);
      if (!im) continue;
      let w = b.w ?? im.width * 0.75;
      let h = b.h ?? im.height * 0.75;
      const maxH = pg.h - pg.mt - pg.mb;
      const s = Math.min(1, contentW / w, maxH / h);
      w *= s;
      h *= s;
      ensure(h + 6);
      page.drawImage(im, { x: pg.ml, y: y - h, width: w, height: h });
      y -= h + 8;
      pageHasContent = true;
      numCounter = 0;
      continue;
    }
    if (b.k === "table") {
      numCounter = 0;
      pageHasContent = true;
      const cols = Math.max(1, ...b.rows.map((r) => r.length));
      const pad = 3;
      const fs = baseSize - 1.5;
      // szerokości kolumn proporcjonalnie do treści
      const nat = Array.from({ length: cols }, (_, c) => Math.max(24, ...b.rows.map((r) => Math.min(260, W.reg.width((r[c] ?? "").split("\n")[0].slice(0, 60), fs) + 2 * pad))));
      const sum = nat.reduce((a, n) => a + n, 0);
      const k = contentW / sum;
      const widths = nat.map((n) => Math.max(20, n * k));
      const tw = widths.reduce((a, n) => a + n, 0);
      for (let ri = 0; ri < b.rows.length; ri++) {
        const r = b.rows[ri];
        const isHead = !!b.header && ri === 0;
        const cellLines = widths.map((cw, c) => W.layout([{ text: r[c] ?? "", bold: isHead }], fs, cw - 2 * pad));
        const lh = fs * 1.25;
        let rowH = Math.max(...cellLines.map((l) => l.length)) * lh + 2 * pad;
        const maxRowH = pg.h - pg.mt - pg.mb;
        if (rowH > maxRowH) {
          const keep = Math.floor((maxRowH - 2 * pad) / lh);
          cellLines.forEach((l) => l.splice(keep));
          rowH = maxRowH;
        }
        ensure(rowH);
        let x = pg.ml;
        widths.forEach((cw, c) => {
          if (isHead) page.drawRectangle({ x, y: y - rowH, width: cw, height: rowH, color: rgbGray(0.93) });
          cellLines[c].forEach((ln, li) => W.drawLine(page, ln, x + pad, y - pad - fs - li * lh + fs * 0.1, cw - 2 * pad, "l"));
          x += cw;
        });
        // ramki
        page.drawRectangle({ x: pg.ml, y: y - rowH, width: tw, height: rowH, borderColor: rgbGray(0.6), borderWidth: 0.5 });
        let lx = pg.ml;
        for (let c = 0; c < widths.length - 1; c++) {
          lx += widths[c];
          page.drawLine({ start: { x: lx, y }, end: { x: lx, y: y - rowH }, thickness: 0.5, color: rgbGray(0.6) });
        }
        y -= rowH;
      }
      y -= 10;
      continue;
    }
    // akapit
    const isHead = !!b.heading;
    const size = b.size ?? (isHead ? HEAD_SIZE[Math.min(6, b.heading!)] : baseSize);
    const indent = b.list ? 16 + (b.level ?? 0) * 16 : 0;
    const runs = isHead ? b.runs.map((r) => ({ ...r, bold: true, size: r.size && r.size > size ? r.size : size })) : b.runs;
    const lines = W.layout(runs, size, contentW - indent, b.mono);
    const lh = size * (b.mono ? 1.2 : 1.3);
    if (isHead) {
      y -= size * 0.5;
      ensure(lh * Math.min(lines.length, 2) + size);
    }
    if (b.list === "number") numCounter++;
    else numCounter = 0;
    const marker = b.list === "bullet" ? "•" : b.list === "number" ? `${numCounter}.` : "";
    lines.forEach((ln, li) => {
      ensure(lh);
      y -= Math.max(ln.size, size) * 1.0;
      if (li === 0 && marker) W.reg.drawStyled(page, marker, pg.ml + indent - 14, y, size, { r: 0, g: 0, b: 0 }, 0, {});
      W.drawLine(page, ln, pg.ml + indent, y, contentW - indent, b.align ?? "l", b.mono);
      y -= lh - Math.max(ln.size, size);
    });
    y -= isHead ? size * 0.35 : b.list ? 2 : b.mono ? 0 : 5;
    if (lines.some((l) => l.words.length)) pageHasContent = true;
  }
  return W.pdf.save();
}

const rgbGray = (v: number) => rgb(v, v, v);

async function renderSlides(slides: Slide[], w: number, h: number): Promise<Uint8Array> {
  const texts: string[] = [];
  for (const s of slides)
    for (const sh of s.shapes) {
      if (sh.paras) for (const p of sh.paras) texts.push(p.runs.map((r) => r.text).join(""));
      if (sh.rows) texts.push(sh.rows.map((r) => r.join(" ")).join(" "));
    }
  const W = await Writer.create(texts.join("\n") + "•–—„”“‘’…");
  for (const s of slides) {
    const page = W.pdf.addPage([w, h]);
    for (const sh of s.shapes) {
      const top = h - sh.y;
      if (sh.kind === "image" && sh.img) {
        const im = await W.image(sh.img);
        if (im) page.drawImage(im, { x: sh.x, y: top - sh.h, width: sh.w, height: sh.h });
      } else if (sh.kind === "text" && sh.paras) {
        let y = top;
        for (const p of sh.paras) {
          const runs = p.bullet ? [{ text: "• ", size: p.runs[0]?.size }, ...p.runs] : p.runs;
          const size = Math.max(6, Math.min(...p.runs.map((r) => r.size ?? 18), 60));
          for (const ln of W.layout(runs, size, sh.w)) {
            y -= ln.size * 1.15;
            if (y < top - sh.h - 400) break;
            W.drawLine(page, ln, sh.x, y, sh.w, p.align);
            y -= ln.size * 0.1;
          }
          y -= size * 0.35;
        }
      } else if (sh.kind === "table" && sh.rows?.length) {
        const cols = Math.max(...sh.rows.map((r) => r.length), 1);
        const cw = sh.w / cols;
        let y = top;
        for (const r of sh.rows) {
          const fs = 11;
          const cl = Array.from({ length: cols }, (_, c) => W.layout([{ text: r[c] ?? "" }], fs, cw - 6));
          const rh = Math.max(...cl.map((l) => l.length)) * fs * 1.25 + 6;
          cl.forEach((lines, c) => lines.forEach((ln, li) => W.drawLine(page, ln, sh.x + c * cw + 3, y - 3 - fs - li * fs * 1.25, cw - 6, "l")));
          page.drawRectangle({ x: sh.x, y: y - rh, width: sh.w, height: rh, borderColor: rgbGray(0.6), borderWidth: 0.5 });
          y -= rh;
        }
      }
    }
  }
  return W.pdf.save();
}

/* ------------------------------------------------------------------ */
/* wejście                                                              */
/* ------------------------------------------------------------------ */

const decodeText = (bytes: Uint8Array): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
};

export interface ConvertOptions {
  /** wymusza metodę (domyślnie z Preferencji) */
  mode?: ConvMode;
}

/** Word → PDF wysokiej wierności (`docxParse.ts` + `docxLayout.ts`); przy błędzie – uproszczony silnik starszej wersji */
async function docxHighFidelity(data: Uint8Array): Promise<{ bytes: Uint8Array; info: string }> {
  try {
    const model = await parseDocxModel(await JSZip.loadAsync(data));
    const r = await renderDocx(model, viteFontLoader);
    return { bytes: r.bytes, info: `Word → PDF (silnik wbudowany): ${r.pages} str., ${model.stats.paragraphs} akapitów, ${model.stats.tables} tabel, ${model.stats.images} obrazów.${r.missingFonts.length ? ` UWAGA: brak plików czcionek ${r.missingFonts.join(", ")} (folder src/fonts) – użyto zamienników, łamanie może się różnić.` : ""}` };
  } catch (e) {
    console.warn("[PdfForge] Silnik Word → PDF zawiódł, używam uproszczonego:", e);
    const r = await parseDocx(await JSZip.loadAsync(data));
    return { bytes: await renderFlow(r.blocks, r.page), info: `UWAGA: silnik dokładny zgłosił błąd (${(e as Error).message.slice(0, 120)}) – użyto uproszczonego, układ może się różnić. Word → PDF: ${r.blocks.length} bloków.` };
  }
}

/** Konwersja z wyborem metody: wbudowany silnik / Microsoft Office i LibreOffice (jak w czytnikach PDF) / automatycznie */
export async function convertToPdf(fileName: string, data: Uint8Array, opts: ConvertOptions = {}): Promise<ConvToPdfResult> {
  const ext = extOf(fileName);
  const base = fileName.replace(/\.[^.]+$/, "") || "dokument";
  const prefs = getPrefs();
  const mode = opts.mode ?? prefs.convMode;
  const officeable = (OFFICE_EXT as readonly string[]).includes(ext);
  let officeError = "";
  if (mode !== "builtin" && officeable && officeBridgeAvailable()) {
    try {
      const r = await convertViaOffice(fileName, data);
      return { bytes: r.bytes, name: `${base}.pdf`, info: `Konwersja przez ${r.engine}.` };
    } catch (e) {
      officeError = (e as Error).message;
      if (mode === "office" && !prefs.convFallback) throw e;
    }
  } else if (mode === "office" && officeable && !officeBridgeAvailable() && !prefs.convFallback) {
    throw new Error("Konwersja przez Office / LibreOffice jest dostępna tylko w wersji EXE.");
  }
  if ((OFFICE_ONLY_EXT as readonly string[]).includes(ext)) {
    throw new Error(`Format „.${ext}” wymaga Microsoft Office lub LibreOffice (włącz je w Preferencje → Ogólne → Konwersja do PDF; tylko wersja EXE).${officeError ? ` Szczegóły: ${officeError}` : ""}`);
  }
  const res = await convertBuiltin(ext, base, data);
  if (officeError) res.info += ` (Office / LibreOffice niedostępny – użyto silnika wbudowanego: ${officeError.slice(0, 140)})`;
  return res;
}

async function convertBuiltin(ext: string, base: string, data: Uint8Array): Promise<ConvToPdfResult> {
  const out = (bytes: Uint8Array, info: string): ConvToPdfResult => ({ bytes, name: `${base}.pdf`, info });
  switch (ext) {
    case "docx": {
      const r = await docxHighFidelity(data);
      return out(r.bytes, r.info);
    }
    case "xlsx": {
      const r = await parseXlsx(await JSZip.loadAsync(data));
      return out(await renderFlow(r.blocks, r.page, 10), `Excel → PDF: ${r.blocks.filter((b) => b.k === "table").length} arkuszy.`);
    }
    case "odt":
    case "ods": {
      const r = await parseOdf(await JSZip.loadAsync(data));
      return out(await renderFlow(r.blocks, r.page, ext === "ods" ? 10 : 11), `OpenDocument → PDF: ${r.blocks.length} bloków.`);
    }
    case "pptx": {
      const r = await parsePptx(await JSZip.loadAsync(data));
      return out(await renderSlides(r.slides, r.w, r.h), `PowerPoint → PDF: ${r.slides.length} slajdów.`);
    }
    case "rtf":
      return out(await renderFlow(parseRtf(decodeText(data)), A4), "RTF → PDF.");
    case "html":
    case "htm":
      return out(await renderFlow(parseHtml(decodeText(data)), A4), "HTML → PDF.");
    case "md":
    case "markdown":
      return out(await renderFlow(parseMarkdown(decodeText(data)), A4), "Markdown → PDF.");
    case "csv":
    case "tsv": {
      const text = decodeText(data).replace(/^\uFEFF/, "");
      const first = text.split("\n")[0] ?? "";
      const sep = ext === "tsv" ? "\t" : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
      const rows = parseDelimited(text, sep);
      const wide = Math.max(0, ...rows.map((r) => r.length)) > 6;
      return out(await renderFlow([{ k: "table", rows, header: true }], wide ? A4L : A4, 10), `CSV → PDF: ${rows.length} wierszy.`);
    }
    case "json": {
      let t = decodeText(data);
      try {
        t = JSON.stringify(JSON.parse(t), null, 2);
      } catch {
        /* zostaw jak jest */
      }
      return out(await renderFlow(parsePlain(t, true), A4), "JSON → PDF.");
    }
    case "xml":
    case "txt":
      return out(await renderFlow(parsePlain(decodeText(data), ext === "xml"), A4), `${ext.toUpperCase()} → PDF.`);
    default:
      throw new Error(`Nieobsługiwany format „.${ext}”. Obsługiwane: ${TO_PDF_EXT.join(", ")}.`);
  }
}
