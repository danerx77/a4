/* Parser DOCX → model z PEŁNYM rozwiązywaniem stylów (docDefaults → styl tabeli → styl akapitu → styl znaku → formatowanie bezpośrednie),
 * numeracją (abstractNum / lvl / startOverride), tabelami (siatka, scalanie, obramowania, cieniowanie, style tabel), obrazami w tekście
 * i zakotwiczonymi (pozycja, zawijanie, kadrowanie), polami (PAGE / NUMPAGES), nagłówkami i stopkami oraz sekcjami (rozmiar, marginesy, kolumny).
 * Wynik trafia do `docxLayout.ts`, który składa strony PDF. */
import JSZip from "jszip";

/* ------------------------------------------------------------------ */
/* model                                                                */
/* ------------------------------------------------------------------ */

export interface RunProps {
  font?: string;
  size?: number;
  b?: boolean;
  i?: boolean;
  u?: boolean;
  strike?: boolean;
  color?: string;
  hl?: string;
  shd?: string;
  vert?: "sup" | "sub";
  caps?: boolean;
  smallCaps?: boolean;
  spacing?: number;
  hidden?: boolean;
  scale?: number;
}
export interface Border {
  val: string;
  sz: number;
  color: string;
  space: number;
}
export interface Tab {
  pos: number;
  kind: "l" | "c" | "r" | "d";
  leader?: string;
}
export interface ParaProps {
  jc?: "l" | "c" | "r" | "j";
  before?: number;
  after?: number;
  line?: number;
  lineRule?: "auto" | "exact" | "atLeast";
  left?: number;
  right?: number;
  first?: number;
  hanging?: number;
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  widow?: boolean;
  shd?: string;
  bdr?: { t?: Border | null; b?: Border | null; l?: Border | null; r?: Border | null };
  tabs?: Tab[];
  numId?: string;
  ilvl?: number;
  contextual?: boolean;
  styleId?: string;
}
export interface Img {
  key: string;
  bytes: Uint8Array;
  mime: string;
  w: number;
  h: number;
  crop?: { l: number; t: number; r: number; b: number };
  anchor?: Anchor;
  /** kształt rysunkowy (linia, pasek, prostokąt, elipsa) zamiast bitmapy */
  shape?: ShapeStyle;
}
export interface ShapeStyle {
  geom: "rect" | "ellipse" | "round" | "line";
  fill?: string;
  stroke?: string;
  strokeW: number;
  flipV?: boolean;
}
export interface Anchor {
  wrap: "none" | "square" | "topBottom" | "behind";
  hRel: string;
  vRel: string;
  hOff: number;
  vOff: number;
  hAlign?: string;
  vAlign?: string;
  dist: { t: number; b: number; l: number; r: number };
}
export type Item =
  | { t: "txt"; s: string; rp: RunProps; link?: string; /** treść przypisu – drukowana na dole strony */ fn?: Block[] }
  | { t: "tab"; rp: RunProps }
  | { t: "br"; kind: "line" | "page" | "col"; rp: RunProps }
  | { t: "img"; img: Img; rp: RunProps }
  | { t: "fld"; kind: "page" | "pages"; rp: RunProps };
export interface Label {
  text: string;
  rp: RunProps;
  suff: "tab" | "space" | "none";
}
export interface Para {
  k: "p";
  pp: ParaProps;
  items: Item[];
  floats: Img[];
  mark: RunProps;
  label?: Label;
}
export interface Cell {
  span: number;
  vm?: "restart" | "cont";
  w: number;
  blocks: Block[];
  shd?: string;
  bdr: { t?: Border | null; b?: Border | null; l?: Border | null; r?: Border | null };
  valign: "t" | "c" | "b";
  mar?: { t?: number; b?: number; l?: number; r?: number };
}
export interface Row {
  cells: Cell[];
  h?: number;
  hRule?: string;
  header: boolean;
  cantSplit: boolean;
  gridBefore: number;
}
export interface Table {
  k: "tbl";
  grid: number[];
  rows: Row[];
  bdr: { t?: Border | null; b?: Border | null; l?: Border | null; r?: Border | null; h?: Border | null; v?: Border | null };
  mar: { t: number; b: number; l: number; r: number };
  jc: "l" | "c" | "r";
  ind: number;
  wPct?: number;
  wAbs?: number;
}
export interface SectProps {
  w: number;
  h: number;
  mt: number;
  mb: number;
  ml: number;
  mr: number;
  hd: number;
  ft: number;
  type: string;
  titlePg: boolean;
  cols: number;
  colSpace: number;
  hdr: { default?: Block[]; first?: Block[]; even?: Block[] };
  ftr: { default?: Block[]; first?: Block[]; even?: Block[] };
}
export type Block = Para | Table | { k: "sect"; sect: SectProps };
export interface DocxModel {
  sections: { sect: SectProps; blocks: Block[] }[];
  evenOdd: boolean;
  defaultTab: number;
  hasNumPages: boolean;
  stats: { paragraphs: number; tables: number; images: number };
}

/* ------------------------------------------------------------------ */
/* pomocnicze XML                                                       */
/* ------------------------------------------------------------------ */

const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** wzór Worda (OMML) → tekst z zachowaniem sensu: ułamki, potęgi, indeksy, pierwiastki, nawiasy, sumy */
function ommlItems(el: Element, rp: RunProps, out: Item[], vert?: "sup" | "sub"): void {
  const put = (s: string) => {
    if (s) out.push({ t: "txt", s, rp: vert ? { ...rp, vert } : rp });
  };
  const child = (e: Element, n: string) => Array.from(e.children).find((c) => c.localName === n);
  const prop = (e: Element, pr: string, n: string) => {
    const p = child(e, pr);
    const c = p && child(p, n);
    return c ? c.getAttribute("m:val") ?? c.getAttribute("val") ?? "" : undefined;
  };
  const part = (n: string, v = vert) => {
    const c = child(el, n);
    if (c) ommlItems(c, rp, out, v);
  };
  const grouped = (n: string) => {
    const c = child(el, n);
    const wrap = (c?.textContent ?? "").length > 1;
    if (wrap) put("(");
    part(n);
    if (wrap) put(")");
  };
  switch (el.localName) {
    case "t":
      put(el.textContent ?? "");
      return;
    case "f":
      grouped("num");
      put("/");
      grouped("den");
      return;
    case "sSup":
    case "sSub":
    case "sSubSup":
      part("e");
      part("sub", "sub");
      part("sup", "sup");
      return;
    case "rad":
      part("deg", "sup");
      put("√(");
      part("e");
      put(")");
      return;
    case "d": {
      put(prop(el, "dPr", "begChr") ?? "(");
      Array.from(el.children)
        .filter((c) => c.localName === "e")
        .forEach((c, i) => {
          if (i) put(prop(el, "dPr", "sepChr") ?? "|");
          ommlItems(c, rp, out, vert);
        });
      put(prop(el, "dPr", "endChr") ?? ")");
      return;
    }
    case "nary":
      put(prop(el, "naryPr", "chr") || "∫");
      part("sub", "sub");
      part("sup", "sup");
      put(" ");
      part("e");
      return;
    case "m":
      put("[");
      Array.from(el.children)
        .filter((c) => c.localName === "mr")
        .forEach((row, i) => {
          if (i) put("; ");
          Array.from(row.children).forEach((c, j) => {
            if (j) put(", ");
            ommlItems(c, rp, out, vert);
          });
        });
      put("]");
      return;
    default:
      for (const c of Array.from(el.children)) if (!c.localName.endsWith("Pr")) ommlItems(c, rp, out, vert);
  }
}

const parseXml = (xml: string): Document => new DOMParser().parseFromString(xml.replace(/^\uFEFF/, ""), "application/xml");
const kids = (el: Element | null | undefined, local?: string): Element[] => (el ? Array.from(el.children).filter((c) => !local || c.localName === local) : []);
const kid = (el: Element | null | undefined, local: string): Element | undefined => kids(el, local)[0];
const desc = (el: Element | Document, local: string): Element[] => Array.from(el.getElementsByTagNameNS("*", local));
const at = (el: Element | null | undefined, local: string): string => {
  if (!el) return "";
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
  return "";
};
const num = (v: string | undefined): number | undefined => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
/** element przełącznika (np. <w:b/>, <w:b w:val="0"/>): undefined = brak elementu */
const tog = (el: Element | null | undefined): boolean | undefined => {
  if (!el) return undefined;
  const v = at(el, "val").toLowerCase();
  return !(v === "0" || v === "false" || v === "off" || v === "none");
};
const tw = (v: string | undefined): number | undefined => {
  const n = num(v);
  return n === undefined ? undefined : n / 20;
};

function relMap(xml: string | null): Map<string, string> {
  const m = new Map<string, string>();
  if (!xml) return m;
  for (const r of desc(parseXml(xml), "Relationship")) {
    m.set(r.getAttribute("Id") ?? "", (r.getAttribute("TargetMode") === "External" ? "ext:" : "") + (r.getAttribute("Target") ?? ""));
  }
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

const mimeOf = (n: string) => {
  const e = (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? "").toLowerCase();
  return e === "png" ? "image/png" : e === "jpg" || e === "jpeg" || e === "jpe" ? "image/jpeg" : e === "gif" ? "image/gif" : e === "bmp" || e === "dib" ? "image/bmp" : e === "webp" ? "image/webp" : e === "svg" ? "image/svg+xml" : e === "tif" || e === "tiff" ? "image/tiff" : "";
};

const HL: Record<string, string> = {
  yellow: "FFFF00",
  green: "00FF00",
  cyan: "00FFFF",
  magenta: "FF00FF",
  blue: "0000FF",
  red: "FF0000",
  darkBlue: "000080",
  darkCyan: "008080",
  darkGreen: "008000",
  darkMagenta: "800080",
  darkRed: "800000",
  darkYellow: "808000",
  darkGray: "808080",
  lightGray: "C0C0C0",
  black: "000000",
  white: "FFFFFF",
};

/* ------------------------------------------------------------------ */
/* parser                                                               */
/* ------------------------------------------------------------------ */

interface StyleDef {
  id: string;
  type: string;
  name: string;
  basedOn?: string;
  isDefault: boolean;
  rp: RunProps;
  pp: ParaProps;
  el: Element;
}
interface TblStyleParts {
  rp: RunProps;
  pp: ParaProps;
  shd?: string;
  bdr?: Cell["bdr"];
}
interface TblStyle {
  bdr: Table["bdr"];
  mar: Partial<Table["mar"]>;
  whole: TblStyleParts;
  cond: Record<string, TblStyleParts>;
}
interface LvlDef {
  start: number;
  fmt: string;
  text: string;
  suff: "tab" | "space" | "none";
  pp: ParaProps;
  rp: RunProps;
}
interface Part {
  path: string;
  rels: Map<string, string>;
}

const mergeRp = (a: RunProps, b: RunProps): RunProps => {
  const o: RunProps = { ...a };
  for (const [k, v] of Object.entries(b)) if (v !== undefined) (o as Record<string, unknown>)[k] = v;
  return o;
};
const mergePp = (a: ParaProps, b: ParaProps): ParaProps => {
  const o: ParaProps = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === undefined) continue;
    if (k === "tabs") {
      const m = new Map<number, Tab>();
      for (const t of [...(a.tabs ?? []), ...(b.tabs ?? [])]) m.set(t.pos, t);
      o.tabs = Array.from(m.values()).sort((x, y) => x.pos - y.pos);
    } else if (k === "bdr") o.bdr = { ...(a.bdr ?? {}), ...(b.bdr ?? {}) };
    else (o as Record<string, unknown>)[k] = v;
  }
  return o;
};

export async function parseDocxModel(z: JSZip): Promise<DocxModel> {
  const docXml = await zText(z, "word/document.xml");
  if (!docXml) throw new Error("To nie jest poprawny plik Word (brak word/document.xml).");
  const doc = parseXml(docXml);
  const docRels = relMap(await zText(z, "word/_rels/document.xml.rels"));
  const stats = { paragraphs: 0, tables: 0, images: 0 };
  let hasNumPages = false;
  let footNo = 0;
  let shapeNo = 0;
  let endNo = 0;
  let noteNo = 0;

  /* ---- motyw (czcionki i kolory) ---- */
  const themeFonts: Record<string, string> = {};
  const themeColors: Record<string, string> = {};
  const themeXml = await zText(z, "word/theme/theme1.xml");
  if (themeXml) {
    const th = parseXml(themeXml);
    const mj = desc(th, "majorFont")[0];
    const mn = desc(th, "minorFont")[0];
    themeFonts.major = at(kid(mj, "latin"), "typeface");
    themeFonts.minor = at(kid(mn, "latin"), "typeface");
    const cs = desc(th, "clrScheme")[0];
    for (const c of kids(cs)) {
      const v = kid(c, "srgbClr") ? at(kid(c, "srgbClr"), "val") : at(kid(c, "sysClr"), "lastClr");
      if (v) themeColors[c.localName] = v;
    }
  }
  const themeColor = (name: string): string | undefined => {
    const map: Record<string, string> = { text1: "dk1", background1: "lt1", text2: "dk2", background2: "lt2", dark1: "dk1", light1: "lt1", dark2: "dk2", light2: "lt2", hyperlink: "hlink", followedHyperlink: "folHlink" };
    return themeColors[map[name] ?? name];
  };

  /* ---- ustawienia ---- */
  const setXml = await zText(z, "word/settings.xml");
  let defaultTab = 36;
  let evenOdd = false;
  if (setXml) {
    const s = parseXml(setXml);
    defaultTab = tw(at(desc(s, "defaultTabStop")[0], "val")) ?? 36;
    evenOdd = !!desc(s, "evenAndOddHeaders")[0];
  }

  /* ---- właściwości znaków / akapitów ---- */
  const colorOf = (el: Element | undefined): string | undefined => {
    if (!el) return undefined;
    const v = at(el, "val");
    if (/^[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
    const tc = at(el, "themeColor");
    return tc ? themeColor(tc) : undefined;
  };
  const fillOf = (shd: Element | undefined): string | undefined => {
    if (!shd) return undefined;
    const f = at(shd, "fill");
    if (/^[0-9a-f]{6}$/i.test(f)) return f.toUpperCase();
    const tf = at(shd, "themeFill");
    if (tf) return themeColor(tf);
    return undefined;
  };
  const fontOf = (rf: Element | undefined): string | undefined => {
    if (!rf) return undefined;
    const th = at(rf, "asciiTheme") || at(rf, "hAnsiTheme");
    if (th) return /major/i.test(th) ? themeFonts.major : themeFonts.minor;
    return at(rf, "ascii") || at(rf, "hAnsi") || at(rf, "cs") || undefined;
  };
  const rPrOf = (el: Element | undefined): RunProps => {
    const rp: RunProps = {};
    if (!el) return rp;
    const f = fontOf(kid(el, "rFonts"));
    if (f) rp.font = f;
    const sz = num(at(kid(el, "sz"), "val"));
    if (sz) rp.size = sz / 2;
    rp.b = tog(kid(el, "b"));
    rp.i = tog(kid(el, "i"));
    const u = kid(el, "u");
    if (u) rp.u = at(u, "val") !== "none" && at(u, "val") !== "0";
    const st = tog(kid(el, "strike")) ?? tog(kid(el, "dstrike"));
    if (st !== undefined) rp.strike = st;
    const c = kid(el, "color");
    if (c) {
      if (at(c, "val") === "auto" && !at(c, "themeColor")) rp.color = "000000";
      else rp.color = colorOf(c);
    }
    const hl = at(kid(el, "highlight"), "val");
    if (hl && hl !== "none") rp.hl = HL[hl] ?? undefined;
    const sh = fillOf(kid(el, "shd"));
    if (sh) rp.shd = sh;
    const va = at(kid(el, "vertAlign"), "val");
    if (va === "superscript") rp.vert = "sup";
    else if (va === "subscript") rp.vert = "sub";
    else if (va === "baseline") rp.vert = undefined;
    rp.caps = tog(kid(el, "caps"));
    rp.smallCaps = tog(kid(el, "smallCaps"));
    const sp = tw(at(kid(el, "spacing"), "val"));
    if (sp !== undefined) rp.spacing = sp;
    rp.hidden = tog(kid(el, "vanish"));
    const w = num(at(kid(el, "w"), "val"));
    if (w) rp.scale = w / 100;
    return rp;
  };
  const borderOf = (el: Element | undefined): Border | null | undefined => {
    if (!el) return undefined;
    const val = at(el, "val");
    if (!val || val === "nil" || val === "none") return null;
    const col = at(el, "color");
    return { val, sz: num(at(el, "sz")) ?? 4, color: /^[0-9a-f]{6}$/i.test(col) ? col.toUpperCase() : colorOf(el) ?? "000000", space: num(at(el, "space")) ?? 0 };
  };
  const bordersOf = (el: Element | undefined, names: [string, string, string, string]) => {
    const o: { t?: Border | null; b?: Border | null; l?: Border | null; r?: Border | null } = {};
    if (!el) return o;
    const get = (n: string, n2: string) => borderOf(kid(el, n) ?? kid(el, n2));
    o.t = get(names[0], names[0]);
    o.b = get(names[1], names[1]);
    o.l = get(names[2], "start");
    o.r = get(names[3], "end");
    return o;
  };
  const pPrOf = (el: Element | undefined): ParaProps => {
    const pp: ParaProps = {};
    if (!el) return pp;
    const jc = at(kid(el, "jc"), "val");
    if (jc) pp.jc = jc === "center" ? "c" : jc === "right" || jc === "end" ? "r" : jc === "both" || jc === "distribute" || jc === "justify" ? "j" : "l";
    const sp = kid(el, "spacing");
    if (sp) {
      pp.before = tw(at(sp, "before"));
      pp.after = tw(at(sp, "after"));
      const ln = num(at(sp, "line"));
      if (ln !== undefined) {
        const rule = at(sp, "lineRule");
        pp.lineRule = rule === "exact" ? "exact" : rule === "atLeast" ? "atLeast" : "auto";
        pp.line = pp.lineRule === "auto" ? ln / 240 : ln / 20;
      }
      if (at(sp, "beforeAutospacing") === "1" && pp.before === undefined) pp.before = 14;
      if (at(sp, "afterAutospacing") === "1" && pp.after === undefined) pp.after = 14;
    }
    const ind = kid(el, "ind");
    if (ind) {
      pp.left = tw(at(ind, "left") || at(ind, "start"));
      pp.right = tw(at(ind, "right") || at(ind, "end"));
      pp.first = tw(at(ind, "firstLine"));
      pp.hanging = tw(at(ind, "hanging"));
      if (pp.hanging !== undefined) pp.first = undefined;
      else if (pp.first !== undefined) pp.hanging = 0;
    }
    pp.keepNext = tog(kid(el, "keepNext"));
    pp.keepLines = tog(kid(el, "keepLines"));
    pp.pageBreakBefore = tog(kid(el, "pageBreakBefore"));
    pp.widow = tog(kid(el, "widowControl"));
    pp.contextual = tog(kid(el, "contextualSpacing"));
    const sh = fillOf(kid(el, "shd"));
    if (sh) pp.shd = sh;
    const pb = kid(el, "pBdr");
    if (pb) pp.bdr = bordersOf(pb, ["top", "bottom", "left", "right"]);
    const tabs = kid(el, "tabs");
    if (tabs) {
      pp.tabs = [];
      for (const t of kids(tabs, "tab")) {
        const v = at(t, "val");
        const pos = tw(at(t, "pos"));
        if (pos === undefined || v === "clear") continue;
        pp.tabs.push({ pos, kind: v === "center" ? "c" : v === "right" || v === "end" ? "r" : v === "decimal" ? "d" : "l", leader: at(t, "leader") || undefined });
      }
    }
    const np = kid(el, "numPr");
    if (np) {
      const id = at(kid(np, "numId"), "val");
      if (id) pp.numId = id;
      const lv = num(at(kid(np, "ilvl"), "val"));
      if (lv !== undefined) pp.ilvl = lv;
    }
    return pp;
  };

  /* ---- style ---- */
  const styles = new Map<string, StyleDef>();
  let defRp: RunProps = {};
  let defPp: ParaProps = {};
  const stylesXml = await zText(z, "word/styles.xml");
  let stylesDoc: Document | null = null;
  if (stylesXml) {
    stylesDoc = parseXml(stylesXml);
    const dd = desc(stylesDoc, "docDefaults")[0];
    defRp = rPrOf(kid(kid(dd, "rPrDefault"), "rPr"));
    defPp = pPrOf(kid(kid(dd, "pPrDefault"), "pPr"));
    for (const s of desc(stylesDoc, "style")) {
      const id = at(s, "styleId");
      styles.set(id, {
        id,
        type: at(s, "type"),
        name: at(kid(s, "name"), "val"),
        basedOn: at(kid(s, "basedOn"), "val") || undefined,
        isDefault: at(s, "default") === "1",
        rp: rPrOf(kid(s, "rPr")),
        pp: pPrOf(kid(s, "pPr")),
        el: s,
      });
    }
  }
  const chainCache = new Map<string, { rp: RunProps; pp: ParaProps }>();
  const styleChain = (id: string | undefined): { rp: RunProps; pp: ParaProps } => {
    if (!id) return { rp: {}, pp: {} };
    const hit = chainCache.get(id);
    if (hit) return hit;
    const s = styles.get(id);
    if (!s) return { rp: {}, pp: {} };
    chainCache.set(id, { rp: {}, pp: {} });
    const base = styleChain(s.basedOn);
    const r = { rp: mergeRp(base.rp, s.rp), pp: mergePp(base.pp, s.pp) };
    chainCache.set(id, r);
    return r;
  };
  const defaultStyleId = (type: string) => Array.from(styles.values()).find((s) => s.type === type && s.isDefault)?.id;
  const defParaStyle = defaultStyleId("paragraph");

  /* ---- style tabel ---- */
  const tblStyleCache = new Map<string, TblStyle>();
  const tblStyleOf = (id: string | undefined): TblStyle => {
    const empty: TblStyle = { bdr: {}, mar: {}, whole: { rp: {}, pp: {} }, cond: {} };
    if (!id) return empty;
    const hit = tblStyleCache.get(id);
    if (hit) return hit;
    const s = styles.get(id);
    if (!s) return empty;
    tblStyleCache.set(id, empty);
    const base = s.basedOn ? tblStyleOf(s.basedOn) : empty;
    const out: TblStyle = { bdr: { ...base.bdr }, mar: { ...base.mar }, whole: { ...base.whole }, cond: { ...base.cond } };
    const tpr = kid(s.el, "tblPr");
    const tb = kid(tpr, "tblBorders");
    if (tb) {
      const b = bordersOf(tb, ["top", "bottom", "left", "right"]);
      Object.assign(out.bdr, b);
      out.bdr.h = borderOf(kid(tb, "insideH")) ?? out.bdr.h;
      out.bdr.v = borderOf(kid(tb, "insideV")) ?? out.bdr.v;
    }
    const cm = kid(tpr, "tblCellMar");
    if (cm) {
      out.mar = { ...out.mar, t: tw(at(kid(cm, "top"), "w")) ?? out.mar.t, b: tw(at(kid(cm, "bottom"), "w")) ?? out.mar.b, l: tw(at(kid(cm, "left") ?? kid(cm, "start"), "w")) ?? out.mar.l, r: tw(at(kid(cm, "right") ?? kid(cm, "end"), "w")) ?? out.mar.r };
    }
    const parts = (el: Element, prev?: TblStyleParts): TblStyleParts => {
      const tcp = kid(el, "tcPr");
      return {
        rp: mergeRp(prev?.rp ?? {}, rPrOf(kid(el, "rPr"))),
        pp: mergePp(prev?.pp ?? {}, pPrOf(kid(el, "pPr"))),
        shd: fillOf(kid(tcp, "shd")) ?? prev?.shd,
        bdr: kid(tcp, "tcBorders") ? { ...(prev?.bdr ?? {}), ...bordersOf(kid(tcp, "tcBorders"), ["top", "bottom", "left", "right"]) } : prev?.bdr,
      };
    };
    out.whole = parts(s.el, base.whole);
    // tcPr bezpośrednio w stylu (cieniowanie całej tabeli)
    for (const c of kids(s.el, "tblStylePr")) out.cond[at(c, "type")] = parts(c, base.cond[at(c, "type")]);
    tblStyleCache.set(id, out);
    return out;
  };

  /* ---- numeracja ---- */
  const absLvls = new Map<string, Map<number, LvlDef>>();
  const numMap = new Map<string, { abs: string; over: Map<number, LvlDef>; startOver: Map<number, number> }>();
  const numXml = await zText(z, "word/numbering.xml");
  const lvlOf = (l: Element): LvlDef => ({
    start: num(at(kid(l, "start"), "val")) ?? 1,
    fmt: at(kid(l, "numFmt"), "val") || "decimal",
    text: at(kid(l, "lvlText"), "val"),
    suff: at(kid(l, "suff"), "val") === "space" ? "space" : at(kid(l, "suff"), "val") === "nothing" ? "none" : "tab",
    pp: pPrOf(kid(l, "pPr")),
    rp: rPrOf(kid(l, "rPr")),
  });
  if (numXml) {
    const nd = parseXml(numXml);
    for (const a of desc(nd, "abstractNum")) {
      const lv = new Map<number, LvlDef>();
      for (const l of kids(a, "lvl")) lv.set(Number(at(l, "ilvl")) || 0, lvlOf(l));
      absLvls.set(at(a, "abstractNumId"), lv);
    }
    for (const n of desc(nd, "num")) {
      const over = new Map<number, LvlDef>();
      const startOver = new Map<number, number>();
      for (const o of kids(n, "lvlOverride")) {
        const il = Number(at(o, "ilvl")) || 0;
        const so = num(at(kid(o, "startOverride"), "val"));
        if (so !== undefined) startOver.set(il, so);
        if (kid(o, "lvl")) over.set(il, lvlOf(kid(o, "lvl")!));
      }
      numMap.set(at(n, "numId"), { abs: at(kid(n, "abstractNumId"), "val"), over, startOver });
    }
  }
  const counters = new Map<string, number[]>();
  const fmtNum = (n: number, fmt: string): string => {
    switch (fmt) {
      case "lowerLetter":
      case "upperLetter": {
        let s = "";
        let v = n;
        while (v > 0) {
          s = String.fromCharCode(97 + ((v - 1) % 26)) + s;
          v = Math.floor((v - 1) / 26);
        }
        return fmt === "upperLetter" ? s.toUpperCase() : s;
      }
      case "lowerRoman":
      case "upperRoman": {
        const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
        let s = "";
        let v = n;
        for (const [k, r] of t) while (v >= k) {
          s += r;
          v -= k;
        }
        return fmt === "upperRoman" ? s.toUpperCase() : s;
      }
      case "decimalZero":
        return n < 10 ? `0${n}` : String(n);
      case "ordinal":
        return `${n}.`;
      case "none":
        return "";
      default:
        return String(n);
    }
  };
  const lvlDef = (numId: string, il: number): LvlDef | undefined => {
    const n = numMap.get(numId);
    if (!n) return undefined;
    return n.over.get(il) ?? absLvls.get(n.abs)?.get(il);
  };
  const bulletChar = (t: string, rpFont: string | undefined): string => {
    if (!t) return "\u2022";
    const c = t.codePointAt(0)!;
    if (c >= 0xf000 && c <= 0xf0ff) {
      const low = c & 0xff;
      if (low === 0xb7 || low === 0x76 || low === 0xa8) return "\u2022";
      if (low === 0xa7 || low === 0xfc) return "\u25AA";
      if (low === 0xd8) return ">";
      return "\u2022";
    }
    if (/wingdings|symbol/i.test(rpFont ?? "") && c < 0x100 && c !== 0x6f) return "\u2022";
    return t;
  };
  const labelFor = (numId: string, il: number, markRp: RunProps): Label | undefined => {
    const n = numMap.get(numId);
    const d = lvlDef(numId, il);
    if (!n || !d) return undefined;
    const key = n.abs;
    let c = counters.get(key);
    if (!c) {
      c = [];
      counters.set(key, c);
    }
    const startOf = (l: number) => n.startOver.get(l) ?? lvlDef(numId, l)?.start ?? 1;
    if (c[il] === undefined) c[il] = startOf(il) - 1;
    for (let l = 0; l < il; l++) if (c[l] === undefined) c[l] = startOf(l);
    c[il] += 1;
    for (let l = il + 1; l < 9; l++) c[l] = undefined as unknown as number;
    const rp = mergeRp(markRp, d.rp);
    let text: string;
    if (d.fmt === "bullet") text = bulletChar(d.text, d.rp.font);
    else
      text = d.text.replace(/%([1-9])/g, (_m, g: string) => {
        const l = Number(g) - 1;
        const ld = lvlDef(numId, l);
        const v = c![l] ?? startOf(l);
        return fmtNum(v, l === il ? d.fmt : ld?.fmt ?? "decimal");
      });
    if (d.fmt === "bullet" && /^[a-z]$/i.test(text) && d.rp.font && /courier/i.test(d.rp.font)) text = "o";
    return { text, rp, suff: d.suff };
  };

  /* ---- obrazy ---- */
  const imgCache = new Map<string, Img>();
  const loadImage = async (part: Part, rid: string): Promise<Omit<Img, "w" | "h"> | null> => {
    const target = part.rels.get(rid);
    if (!target || target.startsWith("ext:")) return null;
    const path = resolvePath(part.path, target);
    const mime = mimeOf(path);
    const f = z.file(path);
    if (!mime || !f) return null;
    const hit = imgCache.get(path);
    if (hit) return { key: path, bytes: hit.bytes, mime };
    const bytes = await f.async("uint8array");
    imgCache.set(path, { key: path, bytes, mime, w: 0, h: 0 });
    return { key: path, bytes, mime };
  };

  /* ---- sekcje i nagłówki / stopki ---- */
  const hfCache = new Map<string, Block[]>();
  const hfBlocks = async (rid: string): Promise<Block[] | undefined> => {
    const target = docRels.get(rid);
    if (!target) return undefined;
    const path = resolvePath("word/document.xml", target);
    const hit = hfCache.get(path);
    if (hit) return hit;
    const xml = await zText(z, path);
    if (!xml) return undefined;
    const part: Part = { path, rels: relMap(await zText(z, path.replace(/([^/]+)$/, "_rels/$1.rels"))) };
    const root = parseXml(xml).documentElement;
    const blocks = await parseBlocks(root, part, undefined);
    hfCache.set(path, blocks);
    return blocks;
  };
  const sectOf = async (sp: Element, prev: SectProps | undefined): Promise<SectProps> => {
    const sz = kid(sp, "pgSz");
    const mar = kid(sp, "pgMar");
    const cols = kid(sp, "cols");
    const s: SectProps = {
      w: tw(at(sz, "w")) ?? prev?.w ?? 595.3,
      h: tw(at(sz, "h")) ?? prev?.h ?? 841.9,
      mt: tw(at(mar, "top")) ?? prev?.mt ?? 72,
      mb: tw(at(mar, "bottom")) ?? prev?.mb ?? 72,
      ml: tw(at(mar, "left")) ?? prev?.ml ?? 72,
      mr: tw(at(mar, "right")) ?? prev?.mr ?? 72,
      hd: tw(at(mar, "header")) ?? prev?.hd ?? 36,
      ft: tw(at(mar, "footer")) ?? prev?.ft ?? 36,
      type: at(kid(sp, "type"), "val") || "nextPage",
      titlePg: !!kid(sp, "titlePg"),
      cols: cols ? num(at(cols, "num")) ?? 1 : 1,
      colSpace: cols ? tw(at(cols, "space")) ?? 36 : 36,
      hdr: { ...(prev?.hdr ?? {}) },
      ftr: { ...(prev?.ftr ?? {}) },
    };
    if (at(sz, "orient") === "landscape" && s.w < s.h) [s.w, s.h] = [s.h, s.w];
    s.ml += tw(at(mar, "gutter")) ?? 0;
    for (const hr of kids(sp, "headerReference")) {
      const t = at(hr, "type") || "default";
      const b = await hfBlocks(at(hr, "id"));
      if (b) s.hdr[t as "default"] = b;
    }
    for (const fr of kids(sp, "footerReference")) {
      const t = at(fr, "type") || "default";
      const b = await hfBlocks(at(fr, "id"));
      if (b) s.ftr[t as "default"] = b;
    }
    return s;
  };

  /* ---- akapity ---- */
  const emu = (v: string) => (num(v) ?? 0) / 12700;
  const vmlLen = (style: string, prop: string): number | undefined => {
    const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([-0-9.]+)\\s*(pt|px|in|cm|mm)?`, "i").exec(style);
    if (!m) return undefined;
    const v = Number(m[1]);
    const u = (m[2] ?? "pt").toLowerCase();
    return u === "pt" ? v : u === "px" ? v * 0.75 : u === "in" ? v * 72 : u === "cm" ? (v * 72) / 2.54 : (v * 72) / 25.4;
  };

  const parseParagraph = async (p: Element, part: Part, tbl: TblStyleParts | undefined, out: Block[]): Promise<void> => {
    stats.paragraphs++;
    const ppr = kid(p, "pPr");
    const direct = pPrOf(ppr);
    const sid = at(kid(ppr, "pStyle"), "val") || defParaStyle;
    const st = styleChain(sid);
    let pp = mergePp(mergePp(defPp, tbl?.pp ?? {}), st.pp);
    let baseRp: RunProps = mergeRp(mergeRp(defRp, tbl?.rp ?? {}), st.rp);
    const mark = mergeRp(baseRp, rPrOf(kid(ppr, "rPr")));
    // numeracja: bezpośrednia lub ze stylu
    const numId = direct.numId ?? pp.numId;
    const il = direct.ilvl ?? pp.ilvl ?? 0;
    let label: Label | undefined;
    if (numId && numId !== "0") {
      const d = lvlDef(numId, il);
      if (d) {
        pp = mergePp(pp, { left: d.pp.left, hanging: d.pp.hanging, first: d.pp.first, tabs: d.pp.tabs });
        label = labelFor(numId, il, mark);
      }
    }
    pp = mergePp(pp, direct);
    pp.styleId = sid;
    baseRp = mergeRp(baseRp, {});
    const items: Item[] = [];
    const floats: Img[] = [];
    const extra: Block[] = [];
    // pola złożone
    const fstack: { instr: string; phase: "instr" | "res"; skip: boolean }[] = [];
    const skipping = () => fstack.some((f) => f.phase === "res" && f.skip);

    const addImage = async (el: Element, rp: RunProps) => {
      const blip = desc(el, "blip")[0];
      const imd = desc(el, "imagedata")[0];
      const rid = blip ? blip.getAttributeNS(NS_R, "embed") || at(blip, "embed") : imd ? imd.getAttributeNS(NS_R, "id") || at(imd, "id") : "";
      if (!rid) {
        addShapes(el, rp);
        return;
      }
      const li = await loadImage(part, rid);
      if (!li) return;
      let w = 0;
      let h = 0;
      const ext = desc(el, "extent")[0];
      if (ext) {
        w = emu(at(ext, "cx"));
        h = emu(at(ext, "cy"));
      } else {
        const shape = desc(el, "shape")[0];
        const style = at(shape, "style");
        w = vmlLen(style, "width") ?? 0;
        h = vmlLen(style, "height") ?? 0;
      }
      if (!(w > 0 && h > 0)) return;
      const img: Img = { ...li, w, h };
      const sr = desc(el, "srcRect")[0];
      if (sr) {
        const f = (n: string) => (num(at(sr, n)) ?? 0) / 100000;
        const c = { l: f("l"), t: f("t"), r: f("r"), b: f("b") };
        if (c.l || c.t || c.r || c.b) img.crop = c;
      }
      stats.images++;
      const anc = desc(el, "anchor")[0];
      if (anc) {
        img.anchor = anchorOf(anc);
        floats.push(img);
      } else items.push({ t: "img", img, rp });
    };

    const anchorOf = (anc: Element): Anchor => {
      const ph = kid(anc, "positionH");
      const pv = kid(anc, "positionV");
      const wn = kids(anc).find((c) => c.localName.startsWith("wrap"))?.localName ?? "wrapNone";
      return {
        wrap: at(anc, "behindDoc") === "1" ? "behind" : wn === "wrapTopAndBottom" ? "topBottom" : wn === "wrapNone" ? "none" : "square",
        hRel: at(ph, "relativeFrom") || "column",
        vRel: at(pv, "relativeFrom") || "paragraph",
        hOff: emu(kid(ph, "posOffset")?.textContent ?? "0"),
        vOff: emu(kid(pv, "posOffset")?.textContent ?? "0"),
        hAlign: kid(ph, "align")?.textContent ?? undefined,
        vAlign: kid(pv, "align")?.textContent ?? undefined,
        dist: { t: emu(at(anc, "distT")), b: emu(at(anc, "distB")), l: emu(at(anc, "distL")), r: emu(at(anc, "distR")) },
      };
    };

    /** kształty bez bitmapy: paski i linie rozdzielające, prostokąty, elipsy (DrawingML, także w grupach, oraz stary VML) */
    const addShapes = (el: Element, rp: RunProps) => {
      const push = (w: number, h: number, shape: ShapeStyle, anchor: Anchor | undefined, dx = 0, dy = 0) => {
        if (!shape.fill && !shape.stroke) return;
        const img: Img = { key: `shape${++shapeNo}`, bytes: new Uint8Array(), mime: "shape", w: Math.max(0.25, w), h: Math.max(0.25, h), shape };
        if (anchor) {
          img.anchor = { ...anchor, wrap: anchor.wrap === "behind" ? "behind" : "none", hOff: anchor.hOff + dx, vOff: anchor.vOff + dy };
          floats.push(img);
        } else items.push({ t: "img", img, rp });
      };
      const colorIn = (holder: Element | undefined): string | undefined => {
        const c = kids(holder).find((k) => /Clr$/.test(k.localName));
        if (!c) return undefined;
        if (c.localName === "srgbClr") return at(c, "val");
        if (c.localName === "sysClr") return at(c, "lastClr") || "000000";
        if (c.localName === "prstClr") return at(c, "val") === "white" ? "FFFFFF" : "000000";
        return themeColor(at(c, "val")) ?? "000000";
      };
      const anc = desc(el, "anchor")[0];
      const anchor = anc ? anchorOf(anc) : undefined;
      const shapes = desc(el, "wsp");
      for (const sp of shapes) {
        const spPr = kid(sp, "spPr");
        const style = kid(sp, "style");
        const xfrm = kid(spPr, "xfrm");
        const off = kid(xfrm, "off");
        const ext = kid(xfrm, "ext");
        let w = emu(at(ext, "cx"));
        let h = emu(at(ext, "cy"));
        let dx = 0;
        let dy = 0;
        // grupy: pozycja i skala dziecka względem układu współrzędnych grupy
        for (let g = sp.parentElement; g && g !== el; g = g.parentElement) {
          if (g.localName !== "wgp" && g.localName !== "grpSp") continue;
          const gx = kid(kid(g, "grpSpPr"), "xfrm");
          const chOff = kid(gx, "chOff");
          const chExt = kid(gx, "chExt");
          const gExt = kid(gx, "ext");
          const sx = emu(at(gExt, "cx")) / (emu(at(chExt, "cx")) || 1) || 1;
          const sy = emu(at(gExt, "cy")) / (emu(at(chExt, "cy")) || 1) || 1;
          const nested = g.parentElement?.localName === "wgp" || g.parentElement?.localName === "grpSp";
          const x = (dx || emu(at(off, "x"))) - emu(at(chOff, "x"));
          const y = (dy || emu(at(off, "y"))) - emu(at(chOff, "y"));
          dx = x * sx + (nested ? emu(at(kid(gx, "off"), "x")) : 0);
          dy = y * sy + (nested ? emu(at(kid(gx, "off"), "y")) : 0);
          w *= sx;
          h *= sy;
        }
        if (shapes.length === 1 && anc) {
          const e = kid(anc, "extent");
          w = w || emu(at(e, "cx"));
          h = h || emu(at(e, "cy"));
        }
        const prst = at(kid(spPr, "prstGeom"), "prst") || "rect";
        const line = /line|connector/i.test(prst);
        const ln = kid(spPr, "ln");
        const fill = line || kid(spPr, "noFill") ? undefined : kid(spPr, "solidFill") ? colorIn(kid(spPr, "solidFill")) : kid(spPr, "gradFill") ? colorIn(desc(kid(spPr, "gradFill")!, "gs")[0]) : colorIn(kid(style, "fillRef"));
        const stroke = kid(ln, "noFill") ? undefined : kid(ln, "solidFill") ? colorIn(kid(ln, "solidFill")) : at(kid(style, "lnRef"), "idx") !== "0" || line ? colorIn(kid(style, "lnRef")) : undefined;
        // pole tekstowe bez ramki i tła – sam tekst obsługują akapity
        const strokeW = emu(at(ln, "w")) || (stroke ? 0.75 : 0);
        push(w, h, { geom: line ? "line" : prst === "ellipse" ? "ellipse" : prst === "roundRect" ? "round" : "rect", fill, stroke, strokeW, flipV: at(xfrm, "flipV") === "1" }, anchor, dx, dy);
      }
      if (shapes.length) return;
      for (const name of ["rect", "line", "oval", "roundrect", "shape"]) {
        for (const v of desc(el, name)) {
          if (desc(v, "imagedata").length || (name === "shape" && !at(v, "fillcolor"))) continue;
          const st = at(v, "style");
          const color = (c: string, d: string) => (/^#?[0-9a-f]{6}/i.test(c) ? c.replace("#", "").slice(0, 6) : c.startsWith("white") ? "FFFFFF" : d);
          let w = vmlLen(st, "width") ?? 0;
          let h = vmlLen(st, "height") ?? 0;
          let x = vmlLen(st, "margin-left") ?? 0;
          let y = vmlLen(st, "margin-top") ?? 0;
          if (name === "line") {
            const pt = (a: string) => at(v, a).split(",").map((q) => vmlLen(`x:${q.trim()}`, "x") ?? 0);
            const [x1 = 0, y1 = 0] = pt("from");
            const [x2 = 0, y2 = 0] = pt("to");
            x = Math.min(x1, x2);
            y = Math.min(y1, y2);
            w = Math.abs(x2 - x1);
            h = Math.abs(y2 - y1);
          }
          const filled = name !== "line" && !/^(f|false)$/.test(at(v, "filled"));
          const stroked = !/^(f|false)$/.test(at(v, "stroked"));
          const abs = /position:\s*absolute/.test(st);
          push(
            w,
            h,
            { geom: name === "line" ? "line" : name === "oval" ? "ellipse" : name === "roundrect" ? "round" : "rect", fill: filled ? color(at(v, "fillcolor"), "FFFFFF") : undefined, stroke: stroked ? color(at(v, "strokecolor"), "000000") : undefined, strokeW: stroked ? vmlLen(`x:${at(v, "strokeweight") || "0.75pt"}`, "x") ?? 0.75 : 0 },
            abs ? { wrap: "none", hRel: /mso-position-horizontal-relative:page/.test(st) ? "page" : "column", vRel: /mso-position-vertical-relative:page/.test(st) ? "page" : "paragraph", hOff: x, vOff: y, dist: { t: 0, b: 0, l: 0, r: 0 } } : undefined,
          );
        }
      }
    };

    const walk = async (el: Element, link?: string): Promise<void> => {
      for (const c of Array.from(el.children)) {
        const ln = c.localName;
        if (ln === "r") await walkRun(c, link);
        else if (ln === "hyperlink") {
          const rid = c.getAttributeNS(NS_R, "id") || at(c, "id");
          const t = rid ? part.rels.get(rid) : undefined;
          await walk(c, t?.startsWith("ext:") ? t.slice(4) : at(c, "anchor") ? `#${at(c, "anchor")}` : link);
        } else if (ln === "fldSimple") {
          const instr = at(c, "instr").trim().toUpperCase();
          const rp = mergeRp(baseRp, rPrOf(kid(kid(c, "r"), "rPr")));
          if (/^PAGE\b/.test(instr)) items.push({ t: "fld", kind: "page", rp });
          else if (/^NUMPAGES\b/.test(instr)) {
            hasNumPages = true;
            items.push({ t: "fld", kind: "pages", rp });
          } else await walk(c, link);
        } else if (["smartTag", "sdt", "sdtContent", "ins", "moveTo", "customXml", "bdo", "dir"].includes(ln)) await walk(c, link);
        else if (ln === "AlternateContent") {
          const ch = kid(c, "Choice") ?? kid(c, "Fallback");
          if (ch) await walk(ch, link);
        } else if (ln === "oMath" || ln === "oMathPara") {
          ommlItems(c, baseRp, items);
        }
      }
    };

    const walkRun = async (r: Element, link?: string) => {
      const rstyle = at(kid(kid(r, "rPr"), "rStyle"), "val");
      const rp = mergeRp(mergeRp(baseRp, rstyle ? styleChain(rstyle).rp : {}), rPrOf(kid(r, "rPr")));
      for (const rc of Array.from(r.children)) {
        const ln = rc.localName;
        if (ln === "fldChar") {
          const ty = at(rc, "fldCharType");
          if (ty === "begin") fstack.push({ instr: "", phase: "instr", skip: false });
          else if (ty === "separate") {
            const f = fstack[fstack.length - 1];
            if (f) {
              f.phase = "res";
              const ins = f.instr.trim().toUpperCase();
              if (/^PAGE\b/.test(ins)) {
                items.push({ t: "fld", kind: "page", rp });
                f.skip = true;
              } else if (/^NUMPAGES\b/.test(ins)) {
                hasNumPages = true;
                items.push({ t: "fld", kind: "pages", rp });
                f.skip = true;
              }
            }
          } else if (ty === "end") fstack.pop();
          continue;
        }
        if (ln === "instrText") {
          const f = fstack[fstack.length - 1];
          if (f && f.phase === "instr") f.instr += rc.textContent ?? "";
          continue;
        }
        if (skipping() || fstack.some((f) => f.phase === "instr")) continue;
        if (rp.hidden) continue;
        if (ln === "t") items.push({ t: "txt", s: rc.textContent ?? "", rp, link });
        else if (ln === "tab" || ln === "ptab") items.push({ t: "tab", rp });
        else if (ln === "br") {
          const ty = at(rc, "type");
          items.push({ t: "br", kind: ty === "page" ? "page" : ty === "column" ? "col" : "line", rp });
        } else if (ln === "cr") items.push({ t: "br", kind: "line", rp });
        else if (ln === "noBreakHyphen") items.push({ t: "txt", s: "-", rp, link });
        else if (ln === "sym") {
          const ch = at(rc, "char");
          items.push({ t: "txt", s: ch && /wingdings|symbol/i.test(at(rc, "font")) ? "\u2022" : ch ? String.fromCharCode(parseInt(ch, 16) & 0xf0ff & 0xffff) : "", rp });
        } else if (ln === "footnoteReference" || ln === "endnoteReference") {
          const end = ln === "endnoteReference";
          const no = end ? ++endNo : ++footNo;
          const blocks = await noteBlocks(end ? "endnote" : "footnote", at(rc, "id"), no);
          items.push({ t: "txt", s: String(no), rp: { ...rp, vert: "sup" }, fn: blocks.length ? blocks : undefined });
        } else if (ln === "footnoteRef" || ln === "endnoteRef") items.push({ t: "txt", s: String(noteNo), rp: { ...rp, vert: "sup" } });
        else if (ln === "drawing" || ln === "pict" || ln === "object") {
          await addImage(rc, rp);
          // pola tekstowe: treść akapitów zachowujemy (bez ramki)
          for (const tb of desc(rc, "txbxContent")) {
            if (tb.parentElement && desc(tb, "txbxContent").length > 1) continue;
            const inner = await parseBlocks(tb, part, undefined);
            extra.push(...inner.filter((b) => b.k !== "sect"));
          }
        } else if (ln === "AlternateContent") {
          const ch = kid(rc, "Choice") ?? kid(rc, "Fallback");
          if (ch) for (const dr of kids(ch)) if (dr.localName === "drawing" || dr.localName === "pict") {
            await addImage(dr, rp);
            for (const tb of desc(dr, "txbxContent")) {
              const inner = await parseBlocks(tb, part, undefined);
              extra.push(...inner.filter((b) => b.k !== "sect"));
            }
          }
        }
      }
    };

    await walk(p);
    const sp = kid(ppr, "sectPr");
    // pusty akapit, który tylko niesie podział sekcji, nie zajmuje miejsca (jak w Wordzie)
    const onlyBreak = !!sp && !items.length && !floats.length && !label && !extra.length && out[out.length - 1]?.k === "p";
    if (!onlyBreak) out.push({ k: "p", pp, items, floats, mark, label });
    out.push(...extra);
    if (sp) out.push({ k: "sect", sect: await sectOf(sp, lastSect) });
    if (sp) lastSect = (out[out.length - 1] as { sect: SectProps }).sect;
  };

  /* ---- tabele ---- */
  const parseTable = async (t: Element, part: Part, out: Block[]): Promise<void> => {
    stats.tables++;
    const tpr = kid(t, "tblPr");
    const style = tblStyleOf(at(kid(tpr, "tblStyle"), "val") || defaultStyleId("table"));
    const bdr: Table["bdr"] = { ...style.bdr };
    const tb = kid(tpr, "tblBorders");
    if (tb) {
      Object.assign(bdr, bordersOf(tb, ["top", "bottom", "left", "right"]));
      const h = borderOf(kid(tb, "insideH"));
      const v = borderOf(kid(tb, "insideV"));
      if (h !== undefined) bdr.h = h;
      if (v !== undefined) bdr.v = v;
    }
    const mar = { t: style.mar.t ?? 0, b: style.mar.b ?? 0, l: style.mar.l ?? 5.4, r: style.mar.r ?? 5.4 };
    const cm = kid(tpr, "tblCellMar");
    if (cm) {
      mar.t = tw(at(kid(cm, "top"), "w")) ?? mar.t;
      mar.b = tw(at(kid(cm, "bottom"), "w")) ?? mar.b;
      mar.l = tw(at(kid(cm, "left") ?? kid(cm, "start"), "w")) ?? mar.l;
      mar.r = tw(at(kid(cm, "right") ?? kid(cm, "end"), "w")) ?? mar.r;
    }
    const grid = kids(kid(t, "tblGrid"), "gridCol").map((g) => tw(at(g, "w")) ?? 50);
    const tw0 = kid(tpr, "tblW");
    const wType = at(tw0, "type");
    const wv = num(at(tw0, "w"));
    const jcv = at(kid(tpr, "jc"), "val");
    const look = kid(tpr, "tblLook");
    const lookVal = parseInt(at(look, "val") || "04A0", 16) || 0;
    const flag = (name: string, bit: number) => {
      const a = at(look, name);
      return a !== "" ? a === "1" || a === "true" : (lookVal & bit) !== 0;
    };
    const firstRow = flag("firstRow", 0x20);
    const lastRow = flag("lastRow", 0x40);
    const firstCol = flag("firstColumn", 0x80);
    const noHBand = flag("noHBand", 0x200);
    const trs = kids(t, "tr");
    const rows: Row[] = [];
    for (let ri = 0; ri < trs.length; ri++) {
      const tr = trs[ri];
      const trp = kid(tr, "trPr");
      const row: Row = {
        cells: [],
        h: tw(at(kid(trp, "trHeight"), "val")),
        hRule: at(kid(trp, "trHeight"), "hRule") || undefined,
        header: !!kid(trp, "tblHeader"),
        cantSplit: !!kid(trp, "cantSplit"),
        gridBefore: num(at(kid(trp, "gridBefore"), "val")) ?? 0,
      };
      let col = row.gridBefore;
      const tcs = kids(tr, "tc");
      for (let ci = 0; ci < tcs.length; ci++) {
        const tc = tcs[ci];
        const tcp = kid(tc, "tcPr");
        const span = num(at(kid(tcp, "gridSpan"), "val")) ?? 1;
        const vmEl = kid(tcp, "vMerge");
        const vm = vmEl ? (at(vmEl, "val") === "restart" ? "restart" : "cont") : undefined;
        const w = grid.slice(col, col + span).reduce((a, n) => a + n, 0) || tw(at(kid(tcp, "tcW"), "w")) || 50;
        // style warunkowe
        let parts: TblStyleParts = style.whole;
        const apply = (k: string) => {
          const c = style.cond[k];
          if (c) parts = { rp: mergeRp(parts.rp, c.rp), pp: mergePp(parts.pp, c.pp), shd: c.shd ?? parts.shd, bdr: { ...(parts.bdr ?? {}), ...(c.bdr ?? {}) } };
        };
        if (!noHBand) apply(((ri - (firstRow ? 1 : 0)) & 1) === 0 ? "band1Horz" : "band2Horz");
        if (firstCol && ci === 0) apply("firstCol");
        if (lastRow && ri === trs.length - 1) apply("lastRow");
        if (firstRow && ri === 0) apply("firstRow");
        const cbdr = kid(tcp, "tcBorders") ? bordersOf(kid(tcp, "tcBorders"), ["top", "bottom", "left", "right"]) : {};
        const cmar = kid(tcp, "tcMar");
        const blocks = await parseBlocks(tc, part, parts);
        row.cells.push({
          span,
          vm,
          w,
          blocks,
          shd: fillOf(kid(tcp, "shd")) ?? parts.shd,
          bdr: { ...(parts.bdr ?? {}), ...cbdr },
          valign: at(kid(tcp, "vAlign"), "val") === "center" ? "c" : at(kid(tcp, "vAlign"), "val") === "bottom" ? "b" : "t",
          mar: cmar ? { t: tw(at(kid(cmar, "top"), "w")), b: tw(at(kid(cmar, "bottom"), "w")), l: tw(at(kid(cmar, "left") ?? kid(cmar, "start"), "w")), r: tw(at(kid(cmar, "right") ?? kid(cmar, "end"), "w")) } : undefined,
        });
        col += span;
      }
      rows.push(row);
    }
    if (!grid.length && rows.length) {
      const n = Math.max(...rows.map((r) => r.gridBefore + r.cells.reduce((a, c) => a + c.span, 0)));
      for (let i = 0; i < n; i++) grid.push(100);
    }
    out.push({
      k: "tbl",
      grid,
      rows,
      bdr,
      mar,
      jc: jcv === "center" ? "c" : jcv === "right" || jcv === "end" ? "r" : "l",
      ind: tw(at(kid(tpr, "tblInd"), "w")) ?? 0,
      wPct: wType === "pct" && wv ? (wv > 100 ? wv / 5000 : wv / 100) : undefined,
      wAbs: wType === "dxa" && wv ? wv / 20 : undefined,
    });
  };

  async function parseBlocks(container: Element, part: Part, tbl: TblStyleParts | undefined): Promise<Block[]> {
    const out: Block[] = [];
    const walkB = async (el: Element) => {
      for (const c of Array.from(el.children)) {
        if (c.localName === "p") await parseParagraph(c, part, tbl, out);
        else if (c.localName === "tbl") await parseTable(c, part, out);
        else if (c.localName === "sdt") {
          const content = kid(c, "sdtContent");
          if (content) await walkB(content);
        } else if (c.localName === "AlternateContent") {
          const ch = kid(c, "Choice");
          if (ch) await walkB(ch);
        } else if (["ins", "customXml", "smartTag"].includes(c.localName)) await walkB(c);
      }
    };
    await walkB(container);
    return out;
  }

  /* ---- przypisy dolne i końcowe ---- */
  async function noteBlocks(kind: "footnote" | "endnote", id: string, no: number): Promise<Block[]> {
    const path = `word/${kind}s.xml`;
    const xml = await zText(z, path);
    if (!xml) return [];
    const el = desc(parseXml(xml), kind).find((n) => at(n, "id") === id);
    if (!el) return [];
    const part: Part = { path, rels: relMap(await zText(z, `word/_rels/${kind}s.xml.rels`)) };
    const prev = noteNo;
    noteNo = no;
    const blocks = await parseBlocks(el, part, undefined);
    noteNo = prev;
    return blocks.filter((b) => b.k !== "sect");
  }

  /* ---- całość ---- */
  let lastSect: SectProps | undefined;
  const mainPart: Part = { path: "word/document.xml", rels: docRels };
  const body = desc(doc, "body")[0];
  const all = await parseBlocks(body, mainPart, undefined);
  const finalEl = kids(body, "sectPr")[0];
  const finalSect = finalEl ? await sectOf(finalEl, lastSect) : await sectOf(parseXml("<x/>").documentElement, lastSect);
  const sections: DocxModel["sections"] = [];
  let cur: Block[] = [];
  for (const b of all) {
    if (b.k === "sect") {
      sections.push({ sect: b.sect, blocks: cur });
      cur = [];
    } else cur.push(b);
  }
  sections.push({ sect: finalSect, blocks: cur });
  return { sections, evenOdd, defaultTab, hasNumPages, stats };
}

async function zText(z: JSZip, path: string): Promise<string | null> {
  const f = z.file(path);
  return f ? f.async("string") : null;
}
