/* Silnik układu Word → PDF: składa model z `docxParse.ts` w strony PDF.
 * Zachowuje: czcionki i rozmiary ze stylów, odstępy akapitów, interlinię, wcięcia, tabulatory (z wypełnieniem), justowanie, listy z numeracją,
 * tabele (siatka, scalanie, obramowania, cieniowanie, powtarzanie nagłówka, dzielenie wierszy), obrazy w tekście i zakotwiczone (zawijanie tekstu,
 * kadrowanie), nagłówki / stopki z numerami stron, sekcje (rozmiar, orientacja, kolumny), kontrolę wdów i sierot oraz „zachowaj z następnym”.
 * Współrzędne układu: oś Y rośnie w DÓŁ (jak w Wordzie); przy rysowaniu przeliczane na układ PDF. */
import {
  PDFDocument,
  PDFName,
  PDFString,
  beginText,
  clip,
  endPath,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setCharacterSpacing,
  setCharacterSqueeze,
  setFillingColor,
  setFontAndSize,
  setTextMatrix,
  showText,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { FontPool, chooseFont, type Face, type FontBytesLoader } from "./docxFonts";
import type { Anchor, Block, Border, DocxModel, Img, Item, Para, ParaProps, RunProps, SectProps, Table } from "./docxParse";

/* ------------------------------------------------------------------ */
/* kontekst                                                             */
/* ------------------------------------------------------------------ */

interface Geom {
  pageW: number;
  pageH: number;
  ml: number;
  mr: number;
  mt: number;
  mb: number;
  bodyTop: number;
  bodyBottom: number;
}
interface CItem {
  y: number;
  h: number;
  draw: (page: PDFPage, ox: number, oy: number) => void;
}

const hex = (h: string | undefined, d = "000000") => {
  const v = /^[0-9a-f]{6}$/i.test(h ?? "") ? (h as string) : d;
  const n = parseInt(v, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

async function rasterize(bytes: Uint8Array, mime: string): Promise<Uint8Array | null> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d");
    if (!g) return null;
    g.drawImage(bmp, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

class Ctx {
  pool: FontPool;
  images = new Map<string, PDFImage | null>();
  pageNo = 1;
  total = 1;
  geom!: Geom;
  maxImgH = 700;
  private keys = new WeakMap<PDFPage, Map<PDFFont, PDFName>>();
  constructor(
    readonly pdf: PDFDocument,
    loader: FontBytesLoader,
    readonly model: DocxModel,
  ) {
    this.pool = new FontPool(pdf, loader);
  }

  async embed(img: Img): Promise<PDFImage | null> {
    if (img.shape) return null;
    if (this.images.has(img.key)) return this.images.get(img.key) ?? null;
    let im: PDFImage | null = null;
    try {
      if (img.mime === "image/png") im = await this.pdf.embedPng(img.bytes);
      else if (img.mime === "image/jpeg") im = await this.pdf.embedJpg(img.bytes);
      else {
        const png = await rasterize(img.bytes, img.mime);
        if (png) im = await this.pdf.embedPng(png);
      }
    } catch {
      im = null;
    }
    this.images.set(img.key, im);
    return im;
  }

  fontKey(page: PDFPage, font: PDFFont): PDFName {
    let m = this.keys.get(page);
    if (!m) {
      m = new Map();
      this.keys.set(page, m);
    }
    let k = m.get(font);
    if (!k) {
      k = page.node.newFontDictionary(font.name, font.ref);
      m.set(font, k);
    }
    return k;
  }
}

/* ------------------------------------------------------------------ */
/* atomy tekstu                                                         */
/* ------------------------------------------------------------------ */

interface Atom {
  k: "w" | "s" | "t" | "i" | "b" | "f";
  s: string;
  w: number;
  face?: Face;
  size: number;
  hs: number;
  rp: RunProps;
  asc: number;
  desc: number;
  brk: boolean;
  raise: number;
  img?: Img;
  kind?: "line" | "page" | "col";
  fk?: "page" | "pages";
  link?: string;
  leader?: string;
  fn?: Block[];
}

const WS = /[ \t\r\n\u2000-\u200a\u2028\u3000]+/;
const TOKEN = /[ \t\r\n\u2000-\u200a\u2028\u3000]+|[^ \t\r\n\u2000-\u200a\u2028\u3000\-\u2013\u2014]+[-\u2013\u2014]?|[-\u2013\u2014]/g;

async function textAtoms(ctx: Ctx, s: string, rp: RunProps, link?: string): Promise<Atom[]> {
  const ch = chooseFont(rp.font);
  const face = await ctx.pool.face(ch.fam, !!rp.b, !!rp.i);
  let text = s;
  let size = rp.size ?? 10;
  if (rp.caps) text = text.toUpperCase();
  else if (rp.smallCaps) {
    text = text.toUpperCase();
    size *= 0.82;
  }
  if (rp.vert) size *= 0.65;
  await face.ensure(text);
  const hs = ch.scale * (rp.scale ?? 1);
  const sp = rp.spacing ?? 0;
  const m = face.metrics;
  const out: Atom[] = [];
  for (const tok of text.match(TOKEN) ?? []) {
    const isSp = WS.test(tok[0]);
    out.push({
      k: isSp ? "s" : "w",
      s: isSp ? tok.replace(/[\r\n\u2028]/g, " ") : tok,
      w: (face.width(isSp ? tok.replace(/[\r\n\u2028]/g, " ") : tok, size) + sp * tok.length) * hs,
      face,
      size,
      hs,
      rp,
      asc: (m.asc + m.gap) * size,
      desc: m.desc * size,
      brk: isSp || /[-\u2013\u2014]$/.test(tok),
      raise: rp.vert === "sup" ? (rp.size ?? 10) * 0.33 : rp.vert === "sub" ? -(rp.size ?? 10) * 0.1 : 0,
      link,
    });
  }
  return out;
}

async function makeAtoms(ctx: Ctx, items: Item[], mark: RunProps, label: Para["label"]): Promise<Atom[]> {
  const out: Atom[] = [];
  if (label) {
    const la = await textAtoms(ctx, label.text, label.rp);
    out.push(...la.map((a) => ({ ...a, brk: false })));
    if (label.suff === "tab") out.push(await specialAtom(ctx, "t", label.rp));
    else if (label.suff === "space") out.push(...(await textAtoms(ctx, " ", label.rp)));
  }
  for (const it of items) {
    if (it.t === "txt") {
      const parts = it.s.split("\t");
      for (let pi = 0; pi < parts.length; pi++) {
        if (pi > 0) out.push(await specialAtom(ctx, "t", it.rp));
        if (parts[pi]) {
          const at = await textAtoms(ctx, parts[pi], it.rp, it.link);
          if (pi === 0 && it.fn && at.length) at[0].fn = it.fn;
          out.push(...at);
        }
      }
    } else if (it.t === "tab") out.push(await specialAtom(ctx, "t", it.rp));
    else if (it.t === "br") {
      const a = await specialAtom(ctx, "b", it.rp);
      a.kind = it.kind;
      out.push(a);
    } else if (it.t === "fld") {
      const a = await specialAtom(ctx, "f", it.rp);
      a.fk = it.kind;
      const txt = String(it.kind === "page" ? ctx.pageNo : ctx.total);
      a.w = (a.face!.width(txt, a.size) * a.hs) | 0 || 6;
      out.push(a);
    } else if (it.t === "img") {
      const g = ctx.geom;
      const maxW = g ? g.pageW - g.ml - g.mr : 450;
      let { w, h } = it.img;
      const s = Math.min(1, maxW / w, ctx.maxImgH / h);
      w *= s;
      h *= s;
      out.push({ k: "i", s: "", w, size: h, hs: 1, rp: it.rp, asc: h, desc: 0, brk: true, raise: 0, img: { ...it.img, w, h } });
    }
  }
  if (!out.length) return out;
  void mark;
  return out;
}

async function specialAtom(ctx: Ctx, k: "t" | "b" | "f", rp: RunProps): Promise<Atom> {
  const ch = chooseFont(rp.font);
  const face = await ctx.pool.face(ch.fam, !!rp.b, !!rp.i);
  const size = (rp.size ?? 10) * (rp.vert ? 0.65 : 1);
  const m = face.metrics;
  return { k, s: "", w: 0, face, size, hs: ch.scale * (rp.scale ?? 1), rp, asc: (m.asc + m.gap) * size, desc: m.desc * size, brk: k === "t", raise: 0 };
}

/* ------------------------------------------------------------------ */
/* łamanie wierszy                                                      */
/* ------------------------------------------------------------------ */

interface Line {
  atoms: Atom[];
  xs: number[];
  start: number;
  end: number;
  first: boolean;
  last: boolean;
  h: number;
  base: number;
  startX: number;
  endX: number;
  brKind?: "page" | "col";
  tabsFree: boolean;
}

class ParaLayouter {
  idx = 0;
  firstLine = true;
  constructor(
    readonly atoms: Atom[],
    readonly pp: ParaProps,
    readonly W: number,
    readonly defTab: number,
    readonly markH: { asc: number; desc: number },
  ) {}

  get done() {
    return this.idx >= this.atoms.length;
  }

  rewind(l: Line) {
    this.idx = l.start;
    this.firstLine = l.first;
  }

  private stop(x: number): { pos: number; kind: "l" | "c" | "r" | "d"; leader?: string } {
    const stops = [...(this.pp.tabs ?? [])];
    if ((this.pp.hanging ?? 0) > 0 && this.pp.left) stops.push({ pos: this.pp.left, kind: "l" });
    stops.sort((a, b) => a.pos - b.pos);
    const c = stops.find((s) => s.pos > x + 0.5);
    if (c) return c;
    const n = Math.floor(x / this.defTab + 1e-6) + 1;
    return { pos: n * this.defTab, kind: "l" };
  }

  next(slotL: number, slotR: number): Line | null {
    const A = this.atoms;
    const pp = this.pp;
    const first = this.firstLine;
    const left = pp.left ?? 0;
    const indent = first ? left + (pp.first ?? 0) - (pp.hanging ?? 0) : left;
    // ujemne wcięcie (tekst wysunięty na margines) zostaje jak w Wordzie; obiekt opływany przesuwa tylko, gdy zajmuje lewą stronę
    const startX = slotL > 0 ? Math.max(indent, slotL) : indent;
    const endX = this.W - (pp.right ?? 0) - slotR;
    // pomiń spacje na początku kolejnych wierszy
    let i = this.idx;
    if (!first) while (i < A.length && A[i].k === "s") i++;
    const start = i;
    let x = startX;
    let lastBrk = -1;
    let hasContent = false;
    let brKind: "page" | "col" | undefined;
    let forced = false;
    for (; i < A.length; ) {
      const a = A[i];
      if (a.k === "b") {
        if (a.kind === "page" || a.kind === "col") brKind = a.kind;
        i++;
        forced = true;
        break;
      }
      if (a.k === "t") {
        const st = this.stop(x);
        let content = 0;
        if (st.kind !== "l") {
          for (let j = i + 1; j < A.length && A[j].k !== "t" && A[j].k !== "b"; j++) {
            if (st.kind === "d" && A[j].s.includes(".")) {
              content += A[j].face ? A[j].face!.width(A[j].s.slice(0, A[j].s.indexOf(".")), A[j].size) * A[j].hs : 0;
              break;
            }
            content += A[j].w;
          }
        }
        const target = st.kind === "c" ? st.pos - content / 2 : st.kind === "l" ? st.pos : st.pos - content;
        a.w = Math.max(0, Math.min(target, endX) - x);
        a.leader = st.leader && st.leader !== "none" ? st.leader : undefined;
        x += a.w;
        lastBrk = i;
        hasContent = true;
        i++;
        continue;
      }
      if (a.k === "s") {
        x += a.w;
        lastBrk = i;
        i++;
        continue;
      }
      if (x + a.w > endX + 0.01 && hasContent) {
        if (lastBrk >= 0) {
          i = lastBrk + 1;
          break;
        }
        break;
      }
      if (x + a.w > endX + 0.01 && a.k === "w" && a.s.length > 1) {
        // pojedyncze, zbyt długie słowo – dziel po znakach
        let n = a.s.length;
        while (n > 1 && x + (a.face!.width(a.s.slice(0, n), a.size) + (a.rp.spacing ?? 0) * n) * a.hs > endX + 0.01) n--;
        const p1 = a.s.slice(0, n);
        const p2 = a.s.slice(n);
        const w1 = (a.face!.width(p1, a.size) + (a.rp.spacing ?? 0) * p1.length) * a.hs;
        const w2 = (a.face!.width(p2, a.size) + (a.rp.spacing ?? 0) * p2.length) * a.hs;
        A.splice(i, 1, { ...a, s: p1, w: w1, brk: true }, { ...a, s: p2, w: w2 });
        x += w1;
        hasContent = true;
        i++;
        break;
      }
      x += a.w;
      hasContent = true;
      if (a.brk) lastBrk = i;
      i++;
    }
    if (i === start && !forced) {
      if (i >= A.length) return null;
      i = start + 1;
    }
    const end = i;
    let atoms = A.slice(start, end);
    // spacje na końcu nie liczą się do szerokości
    while (atoms.length && (atoms[atoms.length - 1].k === "s" || atoms[atoms.length - 1].k === "b")) atoms = atoms.slice(0, -1);
    const used = atoms.reduce((s, a) => s + a.w, 0);
    const last = end >= A.length;
    // metryki wiersza
    let asc = 0;
    let desc = 0;
    for (const a of atoms) {
      if (a.k === "s" && !hasContent) continue;
      asc = Math.max(asc, a.asc + Math.max(0, a.raise));
      desc = Math.max(desc, a.desc);
    }
    if (!atoms.length) {
      // pusta linia zakończona ręcznym łamaniem ma wysokość czcionki tego łamania (jak w Wordzie), nie znaku akapitu
      const br = A[end - 1];
      asc = br?.k === "b" ? br.asc : this.markH.asc;
      desc = br?.k === "b" ? br.desc : this.markH.desc;
    }
    const natural = asc + desc;
    let h = natural;
    const ls = pp.line;
    if (ls !== undefined) {
      if (pp.lineRule === "exact") h = ls;
      else if (pp.lineRule === "atLeast") h = Math.max(natural, ls);
      else h = natural * ls;
    }
    const base = pp.lineRule === "exact" ? h - desc - Math.max(0, (h - natural) * 0.2) : h - desc;
    // pozycje x
    const avail = endX - startX;
    let off = 0;
    let extra = 0;
    const jc = pp.jc ?? "l";
    const hasTab = atoms.some((a) => a.k === "t");
    if (jc === "c") off = Math.max(0, (avail - used) / 2);
    else if (jc === "r") off = Math.max(0, avail - used);
    else if (jc === "j" && !last && !forced && !hasTab) {
      const sp = atoms.filter((a) => a.k === "s").length;
      if (sp > 0 && used < avail) extra = (avail - used) / sp;
    }
    const xs: number[] = [];
    let cx = startX + off;
    for (const a of atoms) {
      xs.push(cx);
      cx += a.w + (a.k === "s" ? extra : 0);
    }
    this.idx = end;
    this.firstLine = false;
    return { atoms, xs, start, end, first, last, h, base, startX, endX, brKind, tabsFree: !hasTab };
  }
}

/* ------------------------------------------------------------------ */
/* rysowanie                                                            */
/* ------------------------------------------------------------------ */

const inFlow = (page: PDFPage, y: number) => page.getHeight() - y;

function drawBorderLine(page: PDFPage, x1: number, y1: number, x2: number, y2: number, b: Border) {
  const th = Math.max(0.25, b.sz / 8);
  if (b.val === "double") {
    const o = th * 1.2;
    const vertical = Math.abs(x1 - x2) < 0.01;
    for (const d of [-o, o]) {
      page.drawLine({
        start: { x: x1 + (vertical ? d : 0), y: inFlow(page, y1 + (vertical ? 0 : d)) },
        end: { x: x2 + (vertical ? d : 0), y: inFlow(page, y2 + (vertical ? 0 : d)) },
        thickness: th * 0.7,
        color: hex(b.color),
      });
    }
    return;
  }
  page.drawLine({
    start: { x: x1, y: inFlow(page, y1) },
    end: { x: x2, y: inFlow(page, y2) },
    thickness: th,
    color: hex(b.color),
    dashArray: /dash|dot/i.test(b.val) ? [th * 3, th * 2] : undefined,
  });
}

function drawLine(ctx: Ctx, page: PDFPage, ox: number, oy: number, ln: Line, pp: ParaProps, W: number, imgs: Map<Atom, PDFImage | null>) {
  const baseY = oy + ln.base;
  const L = pp.left ?? 0;
  // cieniowanie i ramki akapitu
  const bl = ox + Math.min(L + (pp.first ?? 0) - (pp.hanging ?? 0), L);
  const br = ox + W - (pp.right ?? 0);
  if (pp.shd) page.drawRectangle({ x: bl, y: inFlow(page, oy + ln.h), width: Math.max(0, br - bl), height: ln.h, color: hex(pp.shd) });
  if (pp.bdr) {
    const b = pp.bdr;
    if (b.l) drawBorderLine(page, bl - (b.l.space || 2), oy, bl - (b.l.space || 2), oy + ln.h, b.l);
    if (b.r) drawBorderLine(page, br + (b.r.space || 2), oy, br + (b.r.space || 2), oy + ln.h, b.r);
    if (b.t && ln.first) drawBorderLine(page, bl - 1, oy, br + 1, oy, b.t);
    if (b.b && ln.last) drawBorderLine(page, bl - 1, oy + ln.h, br + 1, oy + ln.h, b.b);
  }
  // grupy tekstu o tym samym stylu
  let g: { atoms: Atom[]; xs: number[]; x: number; w: number } | null = null;
  const groups: { atoms: Atom[]; xs: number[]; x: number; w: number }[] = [];
  const sameStyle = (a: Atom, b: Atom) =>
    a.face === b.face && a.size === b.size && a.hs === b.hs && a.rp.color === b.rp.color && a.rp.u === b.rp.u && a.rp.strike === b.rp.strike && a.raise === b.raise && a.rp.hl === b.rp.hl && a.rp.shd === b.rp.shd && a.link === b.link && (a.rp.spacing ?? 0) === (b.rp.spacing ?? 0);
  ln.atoms.forEach((a, i) => {
    const x = ox + ln.xs[i];
    if (a.k === "i") {
      const im = imgs.get(a);
      if (a.img) drawImageBox(ctx, page, im ?? null, a.img, x, baseY - a.size, a.img.w, a.img.h);
      g = null;
      return;
    }
    if (a.k === "t") {
      if (a.leader && a.face) {
        const lc = a.leader === "hyphen" ? "-" : a.leader === "underscore" ? "_" : a.leader === "middleDot" ? "\u00b7" : ".";
        const lw = a.face.width(lc, a.size) * a.hs || 3;
        const gap = lw * (lc === "." ? 1.6 : 1);
        const n = Math.max(0, Math.floor((a.w - 2) / gap));
        if (n > 0) {
          const s = lc.repeat(n);
          drawText(ctx, page, a.face, s, x + a.w - n * gap, baseY, a.size, a.hs, hex(a.rp.color), gap - lw);
        }
      }
      g = null;
      return;
    }
    if (a.k === "b") return;
    const text = a.k === "f" ? String(a.fk === "page" ? ctx.pageNo : ctx.total) : a.s;
    const atom = a.k === "f" ? { ...a, s: text } : a;
    if (g && sameStyle(g.atoms[0], atom)) {
      g.atoms.push(atom);
      g.xs.push(x);
      g.w = x + (i + 1 < ln.xs.length ? 0 : 0) + a.w + (a.k === "s" ? extraSp(ln, i) : 0) - g.x;
    } else {
      g = { atoms: [atom], xs: [x], x, w: a.w + (a.k === "s" ? extraSp(ln, i) : 0) };
      groups.push(g);
    }
  });
  for (const gr of groups) {
    const a0 = gr.atoms[0];
    const face = a0.face!;
    const y = baseY - a0.raise;
    const jw = gr.w;
    if (a0.rp.shd || a0.rp.hl) page.drawRectangle({ x: gr.x, y: inFlow(page, y + a0.desc), width: jw, height: a0.asc + a0.desc, color: hex(a0.rp.hl ?? a0.rp.shd) });
    // tekst z rozciągniętymi spacjami (justowanie): rysuj atom po atomie, gdy wiersz jest justowany
    const color = hex(a0.rp.color);
    const justified = pp.jc === "j" && !ln.last && ln.tabsFree;
    if (justified) {
      gr.atoms.forEach((a, k) => {
        if (a.k === "w" || a.k === "f") drawText(ctx, page, face, a.s, gr.xs[k], y, a.size, a.hs, color, a.rp.spacing ?? 0);
      });
    } else {
      const s = gr.atoms.map((a) => a.s).join("");
      drawText(ctx, page, face, s, gr.x, y, a0.size, a0.hs, color, a0.rp.spacing ?? 0);
    }
    if (a0.rp.u) page.drawLine({ start: { x: gr.x, y: inFlow(page, y + a0.size * 0.12) }, end: { x: gr.x + jw, y: inFlow(page, y + a0.size * 0.12) }, thickness: Math.max(0.4, a0.size * 0.05), color });
    if (a0.rp.strike) page.drawLine({ start: { x: gr.x, y: inFlow(page, y - a0.size * 0.28) }, end: { x: gr.x + jw, y: inFlow(page, y - a0.size * 0.28) }, thickness: Math.max(0.4, a0.size * 0.05), color });
    if (a0.link && /^(https?:|mailto:|tel:|ftp:)/i.test(a0.link)) {
      const ref = page.doc.context.register(
        page.doc.context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [gr.x, inFlow(page, y + a0.desc), gr.x + jw, inFlow(page, y - a0.asc)],
          Border: [0, 0, 0],
          A: { Type: "Action", S: "URI", URI: PDFString.of(a0.link) },
        }),
      );
      page.node.addAnnot(ref);
    }
  }
}

/** dodatkowa szerokość spacji w wierszu justowanym (różnica między pozycjami kolejnych atomów a ich szerokością) */
function extraSp(ln: Line, i: number): number {
  if (i + 1 >= ln.xs.length) return 0;
  return Math.max(0, ln.xs[i + 1] - ln.xs[i] - ln.atoms[i].w);
}

function drawText(ctx: Ctx, page: PDFPage, face: Face, text: string, x: number, yTop: number, size: number, hs: number, color: ReturnType<typeof rgb>, spacing: number) {
  let cx = x;
  for (const r of face.runs(text)) {
    const key = ctx.fontKey(page, r.font);
    page.pushOperators(
      pushGraphicsState(),
      beginText(),
      setFillingColor(color),
      setFontAndSize(key, size),
      setCharacterSpacing(spacing),
      setCharacterSqueeze(hs * 100),
      setTextMatrix(1, 0, 0, 1, cx, inFlow(page, yTop)),
      showText(r.font.encodeText(r.str)),
      endText(),
      popGraphicsState(),
    );
    cx += (r.font.widthOfTextAtSize(r.str, size) + spacing * r.str.length) * hs;
  }
}

function drawImageBox(_ctx: Ctx, page: PDFPage, im: PDFImage | null, img: Img, x: number, yTop: number, w: number, h: number) {
  const sh = img.shape;
  if (sh) {
    // kształt Worda (pasek, linia, ramka) rysowany wektorowo – pełna grubość i kolor jak w dokumencie
    const color = (c: string) => {
      const n = parseInt(c, 16) || 0;
      return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    };
    const border = sh.stroke && sh.strokeW > 0 ? { borderColor: color(sh.stroke), borderWidth: sh.strokeW } : {};
    if (sh.geom === "line") {
      const y1 = inFlow(page, sh.flipV ? yTop + h : yTop);
      const y2 = inFlow(page, sh.flipV ? yTop : yTop + h);
      page.drawLine({ start: { x, y: h < 1 ? (y1 + y2) / 2 : y1 }, end: { x: x + (w < 1 ? 0 : w), y: h < 1 ? (y1 + y2) / 2 : y2 }, thickness: sh.strokeW || 0.75, color: color(sh.stroke ?? "000000") });
    } else if (sh.geom === "ellipse") {
      page.drawEllipse({ x: x + w / 2, y: inFlow(page, yTop + h / 2), xScale: w / 2, yScale: h / 2, ...(sh.fill ? { color: color(sh.fill) } : {}), ...border });
    } else {
      page.drawRectangle({ x, y: inFlow(page, yTop + h), width: w, height: h, ...(sh.fill ? { color: color(sh.fill) } : {}), ...border });
    }
    return;
  }
  if (!im) {
    page.drawRectangle({ x, y: inFlow(page, yTop + h), width: w, height: h, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.5 });
    return;
  }
  const c = img.crop;
  if (c) {
    const fw = w / Math.max(0.05, 1 - c.l - c.r);
    const fh = h / Math.max(0.05, 1 - c.t - c.b);
    page.pushOperators(pushGraphicsState(), rectangle(x, inFlow(page, yTop + h), w, h), clip(), endPath());
    page.drawImage(im, { x: x - c.l * fw, y: inFlow(page, yTop - c.t * fh + fh), width: fw, height: fh });
    page.pushOperators(popGraphicsState());
  } else page.drawImage(im, { x, y: inFlow(page, yTop + h), width: w, height: h });
}

/* ------------------------------------------------------------------ */
/* akapit – przygotowanie                                               */
/* ------------------------------------------------------------------ */

interface Prep {
  p: Para;
  atoms: Atom[];
  markH: { asc: number; desc: number };
  imgs: Map<Atom, PDFImage | null>;
}

async function prepPara(ctx: Ctx, p: Para): Promise<Prep> {
  const atoms = await makeAtoms(ctx, p.items, p.mark, p.label);
  const ch = chooseFont(p.mark.font);
  const face = await ctx.pool.face(ch.fam, !!p.mark.b, !!p.mark.i);
  const size = p.mark.size ?? 10;
  const markH = { asc: (face.metrics.asc + face.metrics.gap) * size, desc: face.metrics.desc * size };
  // ręczne łamanie na końcu akapitu: Word dodaje po nim jeszcze jedną (pustą) linię o wysokości znaku akapitu
  const tail = atoms[atoms.length - 1];
  if (tail?.k === "b" && tail.kind === "line") atoms.push({ ...tail, k: "w", s: "", w: 0, size, asc: markH.asc, desc: markH.desc, kind: undefined });
  const imgs = new Map<Atom, PDFImage | null>();
  for (const a of atoms) if (a.k === "i" && a.img) imgs.set(a, await ctx.embed(a.img));
  return { p, atoms, markH, imgs };
}

const layouterFor = (ctx: Ctx, pr: Prep, W: number, clone = false) =>
  new ParaLayouter(clone ? pr.atoms.map((a) => ({ ...a })) : pr.atoms, pr.p.pp, W, ctx.model.defaultTab, pr.markH);

/** liczba wierszy i wysokość akapitu bez zawijania wokół obrazów */
function dryMeasure(ctx: Ctx, pr: Prep, W: number): { n: number; h: number; first: number } {
  const L = layouterFor(ctx, pr, W, true);
  let n = 0;
  let h = 0;
  let first = 0;
  if (!pr.atoms.length) return { n: 1, h: emptyLine(pr).h, first: emptyLine(pr).h };
  for (let guard = 0; guard < 5000; guard++) {
    const ln = L.next(0, 0);
    if (!ln) break;
    if (n === 0) first = ln.h;
    n++;
    h += ln.h;
    if (L.done) break;
  }
  return { n: Math.max(1, n), h, first };
}

function emptyLine(pr: Prep): Line {
  const L = new ParaLayouter([], pr.p.pp, 1000, 36, pr.markH);
  const natural = pr.markH.asc + pr.markH.desc;
  let h = natural;
  const pp = pr.p.pp;
  if (pp.line !== undefined) h = pp.lineRule === "exact" ? pp.line : pp.lineRule === "atLeast" ? Math.max(natural, pp.line) : natural * pp.line;
  void L;
  return { atoms: [], xs: [], start: 0, end: 0, first: true, last: true, h, base: h - pr.markH.desc, startX: 0, endX: 0, tabsFree: true };
}

const spacingBefore = (p: Para, prev?: Para) => (p.pp.contextual && prev && prev.pp.styleId === p.pp.styleId ? 0 : p.pp.before ?? 0);
const spacingAfter = (p: Para, next?: Block) => (p.pp.contextual && next && next.k === "p" && next.pp.styleId === p.pp.styleId ? 0 : p.pp.after ?? 0);

/* ------------------------------------------------------------------ */
/* zakotwiczone obrazy                                                  */
/* ------------------------------------------------------------------ */

function placeFloat(img: Img, a: Anchor, g: Geom, colX: number, colW: number, paraTop: number): { x: number; y: number; w: number; h: number } {
  const { w, h } = img;
  const contentW = g.pageW - g.ml - g.mr;
  let refX = colX;
  let refW = colW;
  if (a.hRel === "page") {
    refX = 0;
    refW = g.pageW;
  } else if (a.hRel === "margin" || a.hRel === "insideMargin" || a.hRel === "outsideMargin") {
    refX = g.ml;
    refW = contentW;
  } else if (a.hRel === "leftMargin") {
    refX = 0;
    refW = g.ml;
  } else if (a.hRel === "rightMargin") {
    refX = g.pageW - g.mr;
    refW = g.mr;
  }
  let x = refX + a.hOff;
  if (a.hAlign === "center") x = refX + (refW - w) / 2;
  else if (a.hAlign === "right" || a.hAlign === "outside") x = refX + refW - w;
  else if (a.hAlign === "left" || a.hAlign === "inside") x = refX;
  let refY = paraTop;
  let refH = g.pageH - g.mt - g.mb;
  if (a.vRel === "page") {
    refY = 0;
    refH = g.pageH;
  } else if (a.vRel === "margin") {
    refY = g.mt;
    refH = g.pageH - g.mt - g.mb;
  } else if (a.vRel === "topMargin") {
    refY = 0;
    refH = g.mt;
  } else if (a.vRel === "bottomMargin") {
    refY = g.pageH - g.mb;
    refH = g.mb;
  }
  let y = refY + a.vOff;
  if (a.vAlign === "center") y = refY + (refH - h) / 2;
  else if (a.vAlign === "bottom" || a.vAlign === "outside") y = refY + refH - h;
  else if (a.vAlign === "top" || a.vAlign === "inside") y = refY;
  x = Math.max(-w * 0.5, Math.min(x, g.pageW - w * 0.5));
  y = Math.max(0, Math.min(y, g.pageH - Math.min(h, g.pageH)));
  return { x, y, w, h };
}

/* ------------------------------------------------------------------ */
/* kontener (komórki tabel, nagłówki, stopki)                           */
/* ------------------------------------------------------------------ */

interface Laid {
  h: number;
  items: CItem[];
}

async function layoutBlocks(ctx: Ctx, blocks: Block[], W: number): Promise<Laid> {
  const items: CItem[] = [];
  let y = 0;
  let prevP: Para | undefined;
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    if (b.k === "p") {
      const pr = await prepPara(ctx, b);
      y += spacingBefore(b, prevP);
      if (b.floats.length) {
        const fl = b.floats;
        const top = y;
        const embedded = await Promise.all(fl.map((f) => ctx.embed(f)));
        items.push({
          y,
          h: 0,
          draw: (page, ox, oy) => {
            fl.forEach((f, i) => {
              const r = placeFloat(f, f.anchor!, ctx.geom, ox, W, oy + top);
              drawImageBox(ctx, page, embedded[i], f, r.x, r.y, r.w, r.h);
            });
          },
        });
      }
      if (!pr.atoms.length) {
        const ln = emptyLine(pr);
        const yy = y;
        items.push({ y: yy, h: ln.h, draw: (page, ox, oy) => drawLine(ctx, page, ox, oy + yy, ln, b.pp, W, pr.imgs) });
        y += ln.h;
      } else {
        const L = layouterFor(ctx, pr, W);
        for (let guard = 0; guard < 5000; guard++) {
          const ln = L.next(0, 0);
          if (!ln) break;
          const yy = y;
          items.push({ y: yy, h: ln.h, draw: (page, ox, oy) => drawLine(ctx, page, ox, oy + yy, ln, b.pp, W, pr.imgs) });
          y += ln.h;
          if (L.done) break;
        }
      }
      y += spacingAfter(b, blocks[bi + 1]);
      prevP = b;
    } else if (b.k === "tbl") {
      const t = await layoutTable(ctx, b, W);
      for (const r of t.rows) {
        const yy = y;
        items.push({ y: yy, h: r.h, draw: (page, ox, oy) => r.draw(page, ox + t.x0, oy + yy, 0, r.h) });
        y += r.h;
      }
      prevP = undefined;
    }
  }
  return { h: y, items };
}

/* ------------------------------------------------------------------ */
/* tabele                                                               */
/* ------------------------------------------------------------------ */

interface RowLayout {
  h: number;
  header: boolean;
  cantSplit: boolean;
  merged: boolean;
  /** pionowe punkty, w których wolno przeciąć wiersz */
  cuts: number[];
  draw: (page: PDFPage, ox: number, oy: number, y0: number, y1: number) => void;
}
interface TableLayout {
  rows: RowLayout[];
  x0: number;
  width: number;
}

async function layoutTable(ctx: Ctx, t: Table, W: number): Promise<TableLayout> {
  let grid = t.grid.slice();
  let total = grid.reduce((a, n) => a + n, 0);
  const target = t.wPct ? W * t.wPct : t.wAbs && t.wAbs < total * 0.98 ? t.wAbs : undefined;
  const maxW = W - Math.max(0, t.ind);
  const want = target ?? (total > maxW + 2 ? maxW : total);
  if (total > 0 && Math.abs(want - total) > 0.5) {
    const k = want / total;
    grid = grid.map((g) => g * k);
    total = want;
  }
  const xs = [0];
  for (const g of grid) xs.push(xs[xs.length - 1] + g);
  const x0 = t.jc === "c" ? (W - total) / 2 : t.jc === "r" ? W - total : t.ind;
  const nrows = t.rows.length;
  // układ komórek
  interface PCell {
    c: Table["rows"][number]["cells"][number];
    col: number;
    laid: Laid;
    mar: { t: number; b: number; l: number; r: number };
    rowSpan: number;
    x: number;
    w: number;
  }
  const rowCells: PCell[][] = [];
  const colStart = (r: number, ci: number) => {
    let c = t.rows[r].gridBefore;
    for (let i = 0; i < ci; i++) c += t.rows[r].cells[i].span;
    return c;
  };
  for (let r = 0; r < nrows; r++) {
    const row = t.rows[r];
    const arr: PCell[] = [];
    for (let ci = 0; ci < row.cells.length; ci++) {
      const c = row.cells[ci];
      if (c.vm === "cont") continue;
      const col = colStart(r, ci);
      const x = xs[Math.min(col, xs.length - 1)];
      const w = xs[Math.min(col + c.span, xs.length - 1)] - x;
      const mar = { t: c.mar?.t ?? t.mar.t, b: c.mar?.b ?? t.mar.b, l: c.mar?.l ?? t.mar.l, r: c.mar?.r ?? t.mar.r };
      let rowSpan = 1;
      if (c.vm === "restart") {
        for (let r2 = r + 1; r2 < nrows; r2++) {
          const below = t.rows[r2].cells.find((_, i) => colStart(r2, i) === col);
          if (below?.vm === "cont") rowSpan++;
          else break;
        }
      }
      const laid = await layoutBlocks(ctx, c.blocks, Math.max(10, w - mar.l - mar.r));
      arr.push({ c, col, laid, mar, rowSpan, x, w });
    }
    rowCells.push(arr);
  }
  // wysokości wierszy
  const hs: number[] = [];
  for (let r = 0; r < nrows; r++) {
    let h = 0;
    for (const pc of rowCells[r]) if (pc.rowSpan === 1) h = Math.max(h, pc.laid.h + pc.mar.t + pc.mar.b);
    const row = t.rows[r];
    if (row.h) h = row.hRule === "exact" ? row.h : Math.max(h, row.h);
    if (!h) h = 6;
    hs.push(h);
  }
  for (let r = 0; r < nrows; r++)
    for (const pc of rowCells[r])
      if (pc.rowSpan > 1) {
        const need = pc.laid.h + pc.mar.t + pc.mar.b;
        const have = hs.slice(r, r + pc.rowSpan).reduce((a, n) => a + n, 0);
        if (need > have) hs[r + pc.rowSpan - 1] += need - have;
      }
  const rows: RowLayout[] = [];
  for (let r = 0; r < nrows; r++) {
    const h = hs[r];
    const cells = rowCells[r];
    const merged = cells.some((pc) => pc.rowSpan > 1) || t.rows[r].cells.some((c) => c.vm === "cont");
    // punkty cięcia: granice elementów w komórkach (żaden element nie może być przecięty)
    const spans: [number, number][] = [];
    for (const pc of cells) for (const it of pc.laid.items) if (it.h > 0) spans.push([pc.mar.t + it.y, pc.mar.t + it.y + it.h]);
    const cands = Array.from(new Set(spans.map((s) => s[1]))).sort((a, b) => a - b);
    const cuts = cands.filter((c) => c < h - 0.5 && !spans.some(([a, b]) => a < c - 0.01 && b > c + 0.01));
    rows.push({
      h,
      header: t.rows[r].header,
      cantSplit: t.rows[r].cantSplit,
      merged,
      cuts,
      draw: (page, ox, oy, y0, y1) => {
        const partial = y0 > 0.01 || y1 < h - 0.01;
        for (const pc of cells) {
          const cellH = hs.slice(r, r + pc.rowSpan).reduce((a, n) => a + n, 0);
          const cx = ox + pc.x;
          if (pc.c.shd) {
            const ty = Math.max(0, y0);
            const by = Math.min(cellH, y1);
            if (by > ty) page.drawRectangle({ x: cx, y: inFlow(page, oy + (by - y0)), width: pc.w, height: by - ty, color: hex(pc.c.shd) });
          }
        }
        for (const pc of cells) {
          const cellH = hs.slice(r, r + pc.rowSpan).reduce((a, n) => a + n, 0);
          const cx = ox + pc.x;
          const top = oy - y0;
          if (pc.laid.items.length) {
            const free = cellH - pc.mar.t - pc.mar.b - pc.laid.h;
            const voff = pc.c.valign === "c" ? Math.max(0, free / 2) : pc.c.valign === "b" ? Math.max(0, free) : 0;
            if (partial) page.pushOperators(pushGraphicsState(), rectangle(cx, inFlow(page, oy + (y1 - y0)), pc.w, y1 - y0), clip(), endPath());
            for (const it of pc.laid.items) it.draw(page, cx + pc.mar.l, top + pc.mar.t + voff);
            if (partial) page.pushOperators(popGraphicsState());
          }
        }
        // obramowania
        for (const pc of cells) {
          const cellH = hs.slice(r, r + pc.rowSpan).reduce((a, n) => a + n, 0);
          const lastRow = r + pc.rowSpan >= nrows;
          const lastCol = pc.col + pc.c.span >= grid.length;
          const bt = pc.c.bdr.t !== undefined ? pc.c.bdr.t : r === 0 ? t.bdr.t : t.bdr.h;
          const bb = pc.c.bdr.b !== undefined ? pc.c.bdr.b : lastRow ? t.bdr.b : t.bdr.h;
          const bl = pc.c.bdr.l !== undefined ? pc.c.bdr.l : pc.col === 0 ? t.bdr.l : t.bdr.v;
          const br = pc.c.bdr.r !== undefined ? pc.c.bdr.r : lastCol ? t.bdr.r : t.bdr.v;
          const x1 = ox + pc.x;
          const x2 = x1 + pc.w;
          const ys = oy;
          const ye = oy + (Math.min(cellH, y1) - y0);
          if (bt && y0 <= 0.01) drawBorderLine(page, x1, ys, x2, ys, bt);
          if (bb && y1 >= cellH - 0.01) drawBorderLine(page, x1, ye, x2, ye, bb);
          if (bl) drawBorderLine(page, x1, ys, x1, ye, bl);
          if (br) drawBorderLine(page, x2, ys, x2, ye, br);
        }
      },
    });
  }
  return { rows, x0, width: total };
}

/* ------------------------------------------------------------------ */
/* przepływ strony                                                      */
/* ------------------------------------------------------------------ */

interface Excl {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  full: boolean;
}

class Flow {
  page!: PDFPage;
  y = 0;
  sect!: SectProps;
  g!: Geom;
  col = 0;
  colX = 0;
  colW = 0;
  excl: Excl[] = [];
  softTop = false;
  pageInSect = 0;
  started = false;
  /** góra łamów na bieżącej stronie (sekcja ciągła zaczyna kolumny w środku kartki) i najniższy punkt poprzednich łamów */
  colTop = 0;
  colBottom = 0;

  constructor(readonly ctx: Ctx) {}

  private setGeom(s: SectProps) {
    this.sect = s;
    this.g = { pageW: s.w, pageH: s.h, ml: s.ml, mr: s.mr, mt: s.mt, mb: s.mb, bodyTop: s.mt, bodyBottom: s.h - s.mb };
    this.ctx.geom = this.g;
    this.ctx.maxImgH = Math.max(100, s.h - s.mt - s.mb - 4);
  }

  private setCols() {
    const s = this.sect;
    const n = Math.max(1, s.cols);
    const cw = s.w - s.ml - s.mr;
    this.colW = n > 1 ? (cw - (n - 1) * s.colSpace) / n : cw;
    this.colX = s.ml + this.col * (this.colW + s.colSpace);
  }

  async startSection(s: SectProps, first: boolean) {
    const newPageNeeded = first || (s.type !== "continuous" && this.started);
    this.setGeom(s);
    this.pageInSect = first || newPageNeeded ? 0 : this.pageInSect;
    if (newPageNeeded || !this.started) {
      this.col = 0;
      await this.newPage(false);
    } else {
      this.col = 0;
      this.setCols();
      this.y = Math.max(this.y, this.colBottom);
      this.colTop = this.colBottom = this.y;
    }
    this.started = true;
  }

  private pickHF(kind: "hdr" | "ftr"): Block[] | undefined {
    const m = this.sect[kind];
    if (this.sect.titlePg && this.pageInSect === 1) return m.first ?? [];
    if (this.ctx.model.evenOdd && this.ctx.pageNo % 2 === 0) return m.even ?? m.default;
    return m.default;
  }

  /** przypisy bieżącej strony – rysowane przy jej zamykaniu, od dolnego marginesu w górę */
  private notes: Laid[] = [];

  flushNotes() {
    if (!this.notes.length) return;
    let y = this.g.bodyBottom + 8;
    const x = this.sect.ml;
    this.page.drawLine({ start: { x, y: this.page.getHeight() - y + 3 }, end: { x: x + 144, y: this.page.getHeight() - y + 3 }, thickness: 0.6 });
    for (const n of this.notes) {
      for (const it of n.items) it.draw(this.page, x, y);
      y += n.h;
    }
    this.notes = [];
  }

  /** rezerwuje miejsce na przypisy z wiersza; wiersz, który się nie zmieści, przejdzie na następną stronę */
  private async layoutNotes(ln: Line): Promise<{ laid: Laid[]; h: number }> {
    const laid: Laid[] = [];
    for (const a of ln.atoms) if (a.fn) laid.push(await layoutBlocks(this.ctx, a.fn, this.sect.w - this.sect.ml - this.sect.mr));
    const h = laid.reduce((s, n) => s + n.h, 0) + (laid.length && !this.notes.length ? 8 : 0);
    return { laid, h };
  }

  async newPage(soft: boolean) {
    this.flushNotes();
    const ctx = this.ctx;
    const s = this.sect;
    this.setGeom(s);
    this.page = ctx.pdf.addPage([s.w, s.h]);
    ctx.pageNo = ctx.pdf.getPageCount();
    this.pageInSect++;
    this.excl = [];
    this.col = 0;
    this.setCols();
    const cw = s.w - s.ml - s.mr;
    let top = s.mt;
    let bottom = s.h - s.mb;
    const hb = this.pickHF("hdr");
    if (hb && hb.length) {
      const L = await layoutBlocks(ctx, hb, cw);
      for (const it of L.items) it.draw(this.page, s.ml, s.hd);
      top = Math.max(top, s.hd + L.h);
    }
    const fb = this.pickHF("ftr");
    if (fb && fb.length) {
      const L = await layoutBlocks(ctx, fb, cw);
      const ft = s.h - s.ft - L.h;
      for (const it of L.items) it.draw(this.page, s.ml, ft);
      bottom = Math.min(bottom, ft);
    }
    this.g.bodyTop = top;
    this.g.bodyBottom = Math.max(top + 40, bottom);
    this.y = top;
    this.colTop = this.colBottom = top;
    this.softTop = soft;
  }

  atTop() {
    return this.y <= this.g.bodyTop + 0.5;
  }

  async newColumn() {
    if (this.col + 1 < Math.max(1, this.sect.cols)) {
      this.col++;
      this.setCols();
      this.colBottom = Math.max(this.colBottom, this.y);
      this.y = this.colTop;
      this.softTop = true;
    } else await this.newPage(true);
  }

  private slots(y: number, h: number): { l: number; r: number; bump?: number } {
    let l = 0;
    let r = 0;
    for (const e of this.excl) {
      if (y < e.y1 && y + h > e.y0) {
        if (e.full) return { l, r, bump: e.y1 };
        const mid = (e.x0 + e.x1) / 2;
        if (mid < this.colX + this.colW / 2) l = Math.max(l, e.x1 - this.colX);
        else r = Math.max(r, this.colX + this.colW - e.x0);
      }
    }
    if (this.colW - l - r < 36) {
      const e = this.excl.filter((q) => y < q.y1 && y + h > q.y0).sort((a, b) => b.y1 - a.y1)[0];
      if (e) return { l, r, bump: e.y1 };
    }
    return { l, r };
  }

  async para(p: Para, prev: Para | undefined, next: Block | undefined) {
    const ctx = this.ctx;
    if (p.pp.pageBreakBefore && !this.atTop()) await this.newPage(false);
    const pr = await prepPara(ctx, p);
    const W = this.colW;
    let before = spacingBefore(p, prev);
    if (this.softTop && this.atTop()) before = 0;
    const after = spacingAfter(p, next);
    const dry = dryMeasure(ctx, pr, W);
    const bodyH = this.g.bodyBottom - this.g.bodyTop;
    // zachowaj z następnym / zachowaj wiersze razem
    if (!this.atTop()) {
      let need = 0;
      if (p.pp.keepLines && dry.h < bodyH) need = before + dry.h;
      if (p.pp.keepNext && next) {
        need = Math.max(need, before + dry.h + after + (await this.firstHeight(next, W)));
      }
      if (need && this.y + need > this.g.bodyBottom + 0.01 && need < bodyH) {
        await this.newPage(true);
        before = 0;
      }
    }
    this.y += before;
    // obrazy zakotwiczone
    for (const f of p.floats) {
      const a = f.anchor!;
      const im = await ctx.embed(f);
      const r = placeFloat(f, a, this.g, this.colX, this.colW, this.y);
      drawImageBox(ctx, this.page, im, f, r.x, r.y, r.w, r.h);
      if (a.wrap === "topBottom" || (a.wrap === "square" && r.w > this.colW * 0.6)) this.excl.push({ y0: r.y - a.dist.t, y1: r.y + r.h + a.dist.b, x0: 0, x1: 9999, full: true });
      else if (a.wrap === "square") this.excl.push({ y0: r.y - a.dist.t, y1: r.y + r.h + a.dist.b, x0: r.x - Math.max(a.dist.l, 3), x1: r.x + r.w + Math.max(a.dist.r, 3), full: false });
    }
    if (!pr.atoms.length) {
      const ln = emptyLine(pr);
      if (this.y + ln.h > this.g.bodyBottom + 0.01 && !this.atTop()) await this.newPage(true);
      drawLine(ctx, this.page, this.colX, this.y, ln, p.pp, W, pr.imgs);
      this.y += ln.h + after;
      this.softTop = false;
      return;
    }
    const L = layouterFor(ctx, pr, W);
    let pending: { ln: Line; y: number }[] = [];
    let flushed = 0;
    const flush = () => {
      for (const q of pending) drawLine(ctx, this.page, this.colX, q.y, q.ln, p.pp, W, pr.imgs);
      flushed += pending.length;
      pending = [];
    };
    for (let guard = 0; guard < 20000; guard++) {
      let ln = L.next(0, 0);
      if (!ln) break;
      for (let tries = 0; tries < 6 && this.excl.length; tries++) {
        const s = this.slots(this.y, ln.h);
        if (s.bump !== undefined && s.bump > this.y) {
          this.y = Math.min(s.bump, this.g.bodyBottom);
          continue;
        }
        if (s.l || s.r) {
          L.rewind(ln);
          ln = L.next(s.l, s.r) ?? ln;
        }
        break;
      }
      const note = await this.layoutNotes(ln);
      if (this.y + ln.h + note.h > this.g.bodyBottom + 0.01 && !(this.atTop() && pending.length === 0)) {
        // przekroczenie strony: wdowy i sieroty
        const k = pending.length;
        const rest = dry.n - (flushed + k);
        if (p.pp.widow !== false && dry.n > 2) {
          if (flushed === 0 && k === 1) {
            L.rewind(pending[0].ln);
            pending = [];
          } else if (rest === 1 && k >= 2) {
            if (flushed + k - 1 >= 2) {
              const q = pending.pop()!;
              L.rewind(q.ln);
            } else {
              L.rewind(pending[0].ln);
              pending = [];
            }
          } else L.rewind(ln);
        } else L.rewind(ln);
        if (pending.length === 0 && flushed === 0) L.idx = 0, (L.firstLine = true);
        flush();
        await this.newColumn();
        continue;
      }
      pending.push({ ln, y: this.y });
      this.y += ln.h;
      if (note.laid.length) {
        this.notes.push(...note.laid);
        this.g.bodyBottom -= note.h;
      }
      if (ln.brKind) {
        flush();
        if (!L.done || true) {
          if (ln.brKind === "col") await this.newColumn();
          else await this.newPage(false);
        }
      }
      if (L.done) break;
    }
    flush();
    this.y += after;
    this.softTop = false;
  }

  /** wysokość pierwszego fragmentu bloku (do „zachowaj z następnym”) */
  private async firstHeight(b: Block, W: number): Promise<number> {
    if (b.k === "p") {
      const pr = await prepPara(this.ctx, b);
      const d = dryMeasure(this.ctx, pr, W);
      return (b.pp.before ?? 0) + d.first + (d.n > 1 ? Math.min(d.h - d.first, d.first) : 0);
    }
    if (b.k === "tbl") {
      const t = await layoutTable(this.ctx, b, W);
      return t.rows[0]?.h ?? 0;
    }
    return 0;
  }

  async table(tb: Table) {
    const ctx = this.ctx;
    const t = await layoutTable(ctx, tb, this.colW);
    const bodyH = this.g.bodyBottom - this.g.bodyTop;
    const headers: RowLayout[] = [];
    for (const r of t.rows) {
      if (r.header && headers.length === t.rows.indexOf(r)) headers.push(r);
      else break;
    }
    const newPageHeaders = async () => {
      await this.newPage(true);
      let hh = 0;
      for (const hr of headers) {
        if (hh + hr.h > bodyH * 0.5) break;
        hr.draw(this.page, this.colX + t.x0, this.y + hh, 0, hr.h);
        hh += hr.h;
      }
      this.y += hh;
    };
    for (let ri = 0; ri < t.rows.length; ri++) {
      const r = t.rows[ri];
      const avail = this.g.bodyBottom - this.y;
      if (r.h <= avail + 0.01) {
        r.draw(this.page, this.colX + t.x0, this.y, 0, r.h);
        this.y += r.h;
        continue;
      }
      if (r.h <= bodyH || r.cantSplit || r.merged) {
        if (!this.atTop()) {
          if (ri > headers.length) await newPageHeaders();
          else await this.newPage(true);
        }
        r.draw(this.page, this.colX + t.x0, this.y, 0, Math.min(r.h, this.g.bodyBottom - this.y));
        this.y += Math.min(r.h, this.g.bodyBottom - this.y);
        continue;
      }
      // wiersz wyższy niż strona: dziel w dozwolonych miejscach
      let off = 0;
      for (let guard = 0; guard < 200 && off < r.h - 0.5; guard++) {
        const av = this.g.bodyBottom - this.y;
        if (r.h - off <= av + 0.01) {
          r.draw(this.page, this.colX + t.x0, this.y, off, r.h);
          this.y += r.h - off;
          off = r.h;
          break;
        }
        const cut = [...r.cuts].filter((c) => c > off + 1 && c - off <= av).pop() ?? (av > 30 ? off + av : undefined);
        if (cut === undefined) {
          await this.newPage(true);
          continue;
        }
        r.draw(this.page, this.colX + t.x0, this.y, off, cut);
        this.y += cut - off;
        off = cut;
        await this.newPage(true);
      }
    }
    this.softTop = false;
  }
}

/* ------------------------------------------------------------------ */
/* wejście                                                              */
/* ------------------------------------------------------------------ */

async function renderOnce(model: DocxModel, loader: FontBytesLoader, total: number): Promise<{ bytes: Uint8Array; pages: number; missingFonts: string[] }> {
  const pdf = await PDFDocument.create();
  const ctx = new Ctx(pdf, loader, model);
  ctx.total = total;
  const flow = new Flow(ctx);
  let first = true;
  for (const sec of model.sections) {
    await flow.startSection(sec.sect, first);
    first = false;
    let prev: Para | undefined;
    for (let i = 0; i < sec.blocks.length; i++) {
      const b = sec.blocks[i];
      if (b.k === "p") {
        await flow.para(b, prev, sec.blocks[i + 1]);
        prev = b;
      } else if (b.k === "tbl") {
        await flow.table(b);
        prev = undefined;
      }
    }
  }
  flow.flushNotes();
  if (pdf.getPageCount() === 0) pdf.addPage();
  pdf.setProducer("PdfForge");
  pdf.setCreator("PdfForge – Word → PDF");
  return { bytes: await pdf.save(), pages: pdf.getPageCount(), missingFonts: [...ctx.pool.missing] };
}

/** składa model dokumentu Word w plik PDF (dwa przebiegi, gdy w dokumencie jest pole NUMPAGES) */
export async function renderDocx(model: DocxModel, loader: FontBytesLoader): Promise<{ bytes: Uint8Array; pages: number; missingFonts: string[] }> {
  const r1 = await renderOnce(model, loader, 1);
  if (!model.hasNumPages) return r1;
  return renderOnce(model, loader, r1.pages);
}
