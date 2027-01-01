/* Dokładny odczyt strony PDF z listy operatorów pdf.js – baza konwersji PDF → Word (`pdfToDocx.ts`)
 * i wykrywania obrazów w trybie „Edytuj plik PDF”.
 * Zwraca (współrzędne w pt, początek w lewym górnym rogu WIDOCZNEJ strony):
 *   • fragmenty tekstu: pozycja, rozmiar, prawdziwa nazwa czcionki, pogrubienie, kursywa, kolor, obrót,
 *   • obrazy: prostokąt, obrót / odbicie, przycięcie i (na żądanie) piksele,
 *   • grafikę wektorową: linie poziome / pionowe, wypełnione prostokąty, obszary z krzywymi.
 * Działa w przeglądarce i w Node (testy) – nie używa DOM; listę `OPS` dostaje z zewnątrz. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Chunk {
  text: string;
  /** lewa krawędź i linia bazowa */
  x: number;
  base: number;
  w: number;
  size: number;
  font: string;
  bold: boolean;
  italic: boolean;
  color: string;
  /** obrót tekstu w stopniach (0 = poziomy) */
  angle: number;
  invisible: boolean;
}

export interface ImageRef extends Box {
  /** identyfikator obiektu pdf.js albo obraz wbudowany w strumień */
  id: string;
  inline?: unknown;
  /** kolor wypełnienia – dla masek 1-bitowych */
  maskColor?: string;
  /** macierz obrazu w układzie strony: [a b c d] – obrót i odbicia */
  m: [number, number, number, number];
  /** widoczna część po przycięciu (ścieżką clip) */
  clip?: Box;
  /** kolejność rysowania */
  seq: number;
}

export interface HLine {
  x1: number;
  x2: number;
  y: number;
  width: number;
  color: string;
}
export interface VLine {
  y1: number;
  y2: number;
  x: number;
  width: number;
  color: string;
}
export interface Fill extends Box {
  color: string;
  seq: number;
}

export interface PageContent {
  w: number;
  h: number;
  chunks: Chunk[];
  images: ImageRef[];
  hlines: HLine[];
  vlines: VLine[];
  fills: Fill[];
  /** obszary narysowane krzywymi / ukośnymi liniami (wykresy, logotypy wektorowe) */
  curves: Box[];
}

type Mx = [number, number, number, number, number, number];
const IDENTITY: Mx = [1, 0, 0, 1, 0, 0];
/** złożenie: najpierw `m`, potem `n` */
const mul = (m: Mx, n: Mx): Mx => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const pt = (m: Mx, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

function boxOf(points: [number, number][]): Box {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const intersect = (a: Box, b: Box): Box => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
};

const hex = (v: unknown, fallback: string): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.slice(1).toUpperCase() : fallback);

/* ------------------------------------------------------------------ */
/* czcionki                                                            */
/* ------------------------------------------------------------------ */

const FAMILIES: [RegExp, string][] = [
  [/^arial ?narrow/i, "Arial Narrow"],
  [/^(arial|helvetica|nimbussan|liberationsans|arimo|texgyreheros)/i, "Arial"],
  [/^(timesnewroman|times|nimbusrom|liberationserif|tinos|texgyretermes)/i, "Times New Roman"],
  [/^(couriernew|courier|nimbusmon|liberationmono|cousine)/i, "Courier New"],
  [/^carlito/i, "Calibri"],
  [/^caladea/i, "Cambria"],
  [/^calibrilight/i, "Calibri Light"],
  [/^(segoeui)/i, "Segoe UI"],
  [/^(trebuchet)/i, "Trebuchet MS"],
  [/^(comicsans)/i, "Comic Sans MS"],
  [/^(bookantiqua)/i, "Book Antiqua"],
  [/^(centurygothic)/i, "Century Gothic"],
  [/^(cmr|lmroman|cmbx|cmti|sfrm)/i, "Cambria"],
];
const WEIGHT_RX = /(extra|semi|demi|ultra)?(bold|black|heavy|italic|oblique|regular|roman|medium|book|it$)+$/i;

/** „BCDEEE+TimesNewRomanPS-BoldItalicMT” → „Times New Roman” */
export function wordFontName(raw: string, fallback = "Calibri"): string {
  let n = raw.replace(/^[A-Z]{6}\+/, "");
  if (!n || /^g_d\d|^f\d+$/i.test(n)) return fallback;
  n = n.split(",")[0];
  const dash = n.indexOf("-");
  if (dash > 2) n = n.slice(0, dash);
  n = n.replace(/(PSMT|PS|MT)+$/, "").replace(WEIGHT_RX, "").replace(/(PSMT|PS|MT)+$/, "").trim();
  if (!n) return fallback;
  const compact = n.replace(/[\s_]/g, "");
  if (/^calibrilight/i.test(compact)) return "Calibri Light";
  for (const [re, fam] of FAMILIES) if (re.test(compact)) return fam;
  return n.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

interface FontInfo {
  name: string;
  bold: boolean;
  italic: boolean;
  /** jednostki glifów → em */
  scale: number;
}

/* ------------------------------------------------------------------ */
/* odczyt strony                                                       */
/* ------------------------------------------------------------------ */

interface GState {
  ctm: Mx;
  fill: string;
  stroke: string;
  lineWidth: number;
  clip: Box | null;
  fontId: string;
  size: number;
  charSp: number;
  wordSp: number;
  hscale: number;
  leading: number;
  rise: number;
  render: number;
}

interface Glyph {
  unicode?: string;
  width: number;
  isSpace?: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function extractPage(page: any, OPS: Record<string, number>): Promise<PageContent> {
  const vp = page.getViewport({ scale: 1 });
  const base = vp.transform as Mx;
  const opl = await page.getOperatorList();
  const out: PageContent = { w: vp.width, h: vp.height, chunks: [], images: [], hlines: [], vlines: [], fills: [], curves: [] };
  const pageBox: Box = { x: 0, y: 0, w: vp.width, h: vp.height };

  const fontCache = new Map<string, FontInfo>();
  const font = (id: string): FontInfo => {
    let f = fontCache.get(id);
    if (!f) {
      let o: any;
      try {
        o = page.commonObjs.has(id) ? page.commonObjs.get(id) : undefined;
      } catch {
        o = undefined;
      }
      const raw: string = o?.name ?? "";
      const fallback = o?.isSerifFont ? "Times New Roman" : o?.isMonospace ? "Courier New" : "Calibri";
      f = {
        name: wordFontName(raw, fallback),
        bold: !!(o?.bold || o?.black) || /bold|black|heavy|semibold|demi/i.test(raw),
        italic: !!o?.italic || /italic|oblique|-it$|,it/i.test(raw),
        scale: o?.fontMatrix?.[0] ?? 0.001,
      };
      fontCache.set(id, f);
    }
    return f;
  };

  let gs: GState = { ctm: IDENTITY, fill: "000000", stroke: "000000", lineWidth: 1, clip: null, fontId: "", size: 0, charSp: 0, wordSp: 0, hscale: 1, leading: 0, rise: 0, render: 0 };
  const stack: GState[] = [];
  let tm: Mx = IDENTITY;
  let tx = 0;
  let ty = 0;
  let lx = 0;
  let ly = 0;
  let pendingClip = false;
  let seq = 0;

  const moveText = (x: number, y: number) => {
    lx += x;
    ly += y;
    tx = lx;
    ty = ly;
  };

  const showText = (glyphs: (Glyph | number)[]) => {
    const f = font(gs.fontId);
    const size = Math.abs(gs.size);
    const dir = gs.size < 0 ? -1 : 1;
    const full = mul(mul(tm, gs.ctm), base);
    const ux = Math.hypot(full[0], full[1]) || 1;
    const uy = Math.hypot(full[2], full[3]) || 1;
    // kąt w układzie widocznej strony (zgodnie z ruchem wskazówek zegara)
    const angle = (Math.atan2(full[1], full[0]) * 180) / Math.PI;
    let text = "";
    let startX = tx;
    let endX = tx;
    const flush = () => {
      // „miękki myślnik” narysowany w PDF jest zwykłym, widocznym myślnikiem (inaczej Word go ukrywa)
      const t = text.replace(/\u0000/g, "").replace(/\u00ad/g, "-");
      if (t.trim()) {
        const [x, y] = pt(full, startX, ty + gs.rise);
        out.chunks.push({
          text: t,
          x,
          base: y,
          w: Math.abs(endX - startX) * ux,
          size: size * uy,
          font: f.name,
          bold: f.bold || gs.render === 2,
          // pochylenie = oś y glifu nie jest prostopadła do osi x (niezależnie od obrotu tekstu)
          italic: f.italic || Math.abs((full[0] * full[2] + full[1] * full[3]) / (ux * uy)) > 0.15,
          color: gs.render === 1 ? gs.stroke : gs.fill,
          angle,
          invisible: gs.render === 3,
        });
      }
      text = "";
    };
    for (const g of glyphs) {
      if (typeof g === "number") {
        const d = (-g / 1000) * size * gs.hscale * dir;
        // duży skok = kolumna / tabulator → osobny fragment; mniejszy = spacja
        if (d > size * 1.1) {
          flush();
          tx += d;
          startX = endX = tx;
        } else {
          if (d > size * 0.17 && text && !text.endsWith(" ")) text += " ";
          tx += d;
        }
        continue;
      }
      if (!g) continue;
      const adv = (g.width * f.scale * size + gs.charSp + (g.isSpace ? gs.wordSp : 0)) * gs.hscale * dir;
      const u = g.unicode ?? "";
      if (!text) startX = tx;
      text += u;
      tx += adv;
      if (u.trim()) endX = tx;
    }
    flush();
  };

  const addImage = (id: string, inline?: unknown, maskColor?: string, local: Mx = IDENTITY) => {
    const m = mul(mul(local, gs.ctm), base);
    const b = boxOf([pt(m, 0, 0), pt(m, 1, 0), pt(m, 0, 1), pt(m, 1, 1)]);
    if (b.w < 1 || b.h < 1) return;
    const clip = gs.clip ? intersect(b, gs.clip) : b;
    const vis = intersect(clip, pageBox);
    if (vis.w < 1 || vis.h < 1) return;
    const cropped = Math.abs(vis.w - b.w) > 0.8 || Math.abs(vis.h - b.h) > 0.8;
    out.images.push({ ...b, id, inline, maskColor, m: [m[0], m[1], m[2], m[3]], clip: cropped ? vis : undefined, seq: seq++ });
  };

  const handlePath = (paint: number, data: ArrayLike<number> | null) => {
    if (!data) return;
    const m = mul(gs.ctm, base);
    const subs: { pts: [number, number][]; curved: boolean; closed: boolean }[] = [];
    let cur: { pts: [number, number][]; curved: boolean; closed: boolean } | null = null;
    for (let i = 0; i < data.length; ) {
      const op = data[i++];
      if (op === 0) {
        cur = { pts: [pt(m, data[i], data[i + 1])], curved: false, closed: false };
        subs.push(cur);
        i += 2;
      } else if (op === 1) {
        cur?.pts.push(pt(m, data[i], data[i + 1]));
        i += 2;
      } else if (op === 2 || op === 3) {
        const n = op === 2 ? 3 : 2;
        for (let k = 0; k < n; k++) cur?.pts.push(pt(m, data[i + k * 2], data[i + k * 2 + 1]));
        if (cur) cur.curved = true;
        i += n * 2;
      } else if (op === 4) {
        if (cur) cur.closed = true;
      } else break;
    }
    const all = subs.flatMap((s) => s.pts);
    if (pendingClip && all.length) {
      const c = boxOf(all);
      gs.clip = gs.clip ? intersect(gs.clip, c) : c;
      pendingClip = false;
    }
    if (paint === OPS.endPath) return;
    const stroked = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(paint);
    const filled = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(paint);
    const lw = Math.max(0.25, gs.lineWidth * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])));
    for (const s of subs) {
      if (s.pts.length < 2) continue;
      const b = boxOf(s.pts);
      if (gs.clip && intersect({ ...b, w: Math.max(b.w, 0.5), h: Math.max(b.h, 0.5) }, gs.clip).w <= 0) continue;
      const slanted = s.pts.some((p, i) => i > 0 && Math.abs(p[0] - s.pts[i - 1][0]) > 0.8 && Math.abs(p[1] - s.pts[i - 1][1]) > 0.8);
      if (s.curved || slanted) {
        if (b.w > 2 && b.h > 2) out.curves.push(b);
        continue;
      }
      if (filled) {
        if (b.h <= 2.2 && b.w > 3) out.hlines.push({ x1: b.x, x2: b.x + b.w, y: b.y + b.h / 2, width: Math.max(0.25, b.h), color: gs.fill });
        else if (b.w <= 2.2 && b.h > 3) out.vlines.push({ y1: b.y, y2: b.y + b.h, x: b.x + b.w / 2, width: Math.max(0.25, b.w), color: gs.fill });
        else if (b.w > 2 && b.h > 2) {
          const f = intersect(b, gs.clip ?? pageBox);
          if (f.w > 1 && f.h > 1) out.fills.push({ ...f, color: gs.fill, seq: seq++ });
        }
      }
      if (stroked) {
        const pts = s.closed || paint === OPS.closeStroke ? [...s.pts, s.pts[0]] : s.pts;
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1];
          const [bx, by] = pts[i];
          if (Math.abs(ay - by) <= 0.8 && Math.abs(ax - bx) > 2) out.hlines.push({ x1: Math.min(ax, bx), x2: Math.max(ax, bx), y: (ay + by) / 2, width: lw, color: gs.stroke });
          else if (Math.abs(ax - bx) <= 0.8 && Math.abs(ay - by) > 2) out.vlines.push({ y1: Math.min(ay, by), y2: Math.max(ay, by), x: (ax + bx) / 2, width: lw, color: gs.stroke });
        }
      }
    }
  };

  const { fnArray, argsArray } = opl;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const a = argsArray[i] as any;
    switch (fn) {
      case OPS.save:
        stack.push({ ...gs });
        break;
      case OPS.restore:
        gs = stack.pop() ?? gs;
        break;
      case OPS.transform:
        gs.ctm = mul(a as unknown as Mx, gs.ctm);
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...gs });
        if (a?.[0]) gs.ctm = mul(Array.from(a[0] as ArrayLike<number>) as Mx, gs.ctm);
        break;
      case OPS.paintFormXObjectEnd:
        gs = stack.pop() ?? gs;
        break;
      case OPS.beginAnnotation:
        // wyglądy adnotacji / pól formularza: a = [id, rect, transform, matrix, hasOwnCanvas]
        stack.push({ ...gs });
        if (a?.[2]) gs.ctm = mul(Array.from(a[2] as ArrayLike<number>) as Mx, IDENTITY);
        if (a?.[3]) gs.ctm = mul(Array.from(a[3] as ArrayLike<number>) as Mx, gs.ctm);
        break;
      case OPS.endAnnotation:
        gs = stack.pop() ?? gs;
        break;
      case OPS.setLineWidth:
        gs.lineWidth = a[0];
        break;
      case OPS.setFillRGBColor:
        gs.fill = hex(a[0], gs.fill);
        break;
      case OPS.setStrokeRGBColor:
        gs.stroke = hex(a[0], gs.stroke);
        break;
      case OPS.clip:
      case OPS.eoClip:
        pendingClip = true;
        break;
      case OPS.constructPath:
        handlePath(a[0], (a[1]?.[0] as ArrayLike<number>) ?? null);
        break;
      case OPS.beginText:
        tm = IDENTITY;
        tx = ty = lx = ly = 0;
        break;
      case OPS.setTextMatrix:
        tm = Array.from((a.length === 1 ? a[0] : a) as ArrayLike<number>) as Mx;
        tx = ty = lx = ly = 0;
        break;
      case OPS.setFont:
        gs.fontId = a[0];
        gs.size = a[1];
        break;
      case OPS.setCharSpacing:
        gs.charSp = a[0];
        break;
      case OPS.setWordSpacing:
        gs.wordSp = a[0];
        break;
      case OPS.setHScale:
        gs.hscale = a[0] / 100;
        break;
      case OPS.setLeading:
        gs.leading = -a[0];
        break;
      case OPS.setTextRise:
        gs.rise = a[0];
        break;
      case OPS.setTextRenderingMode:
        gs.render = a[0];
        break;
      case OPS.moveText:
        moveText(a[0], a[1]);
        break;
      case OPS.setLeadingMoveText:
        gs.leading = a[1];
        moveText(a[0], a[1]);
        break;
      case OPS.nextLine:
        moveText(0, gs.leading);
        break;
      case OPS.showText:
        showText(a[0]);
        break;
      case OPS.paintImageXObject:
        addImage(a[0]);
        break;
      case OPS.paintImageXObjectRepeat: {
        const [id, sx, sy, positions] = a;
        for (let k = 0; k < positions.length; k += 2) addImage(id, undefined, undefined, [sx, 0, 0, sy, positions[k], positions[k + 1]]);
        break;
      }
      case OPS.paintInlineImageXObject:
        addImage(`inline-${i}`, a[0]);
        break;
      case OPS.paintImageMaskXObject:
        addImage(typeof a[0]?.data === "string" ? a[0].data : `mask-${i}`, a[0], gs.fill);
        break;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* piksele obrazów                                                     */
/* ------------------------------------------------------------------ */

export interface Pixels {
  width: number;
  height: number;
  /** RGBA */
  data: Uint8Array;
  /** obraz źródłowy przeglądarki (gdy pdf.js zwrócił ImageBitmap) */
  alpha: boolean;
}

function getObj(page: any, id: string): Promise<any> {
  const store = id.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 8000);
    try {
      store.get(id, (o: unknown) => {
        clearTimeout(t);
        resolve(o);
      });
    } catch {
      clearTimeout(t);
      resolve(null);
    }
  });
}

function toRgba(img: any, maskColor?: string): Pixels | null {
  const w: number = img?.width;
  const h: number = img?.height;
  if (!w || !h) return null;
  if (img.bitmap && typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext("2d")!;
    g.drawImage(img.bitmap, 0, 0);
    const d = g.getImageData(0, 0, w, h).data;
    const data = new Uint8Array(d.buffer.slice(0));
    let alpha = false;
    for (let i = 3; i < data.length; i += 4)
      if (data[i] < 250) {
        alpha = true;
        break;
      }
    if (maskColor) tint(data, maskColor);
    return { width: w, height: h, data, alpha: alpha || !!maskColor };
  }
  const src: Uint8Array | undefined = img.data;
  if (!src || typeof src === "string") return null;
  const data = new Uint8Array(w * h * 4);
  let alpha = false;
  if (maskColor) {
    // maska: bity 0 = rysuj kolorem wypełnienia
    const row = (w + 7) >> 3;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const bit = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1;
        data[(y * w + x) * 4 + 3] = bit ? 0 : 255;
      }
    tint(data, maskColor);
    return { width: w, height: h, data, alpha: true };
  }
  if (img.kind === 3 || src.length >= w * h * 4) {
    data.set(src.subarray(0, w * h * 4));
    for (let i = 3; i < data.length; i += 4)
      if (data[i] < 250) {
        alpha = true;
        break;
      }
  } else if (img.kind === 2 || src.length >= w * h * 3) {
    for (let i = 0, j = 0; i < w * h; i++, j += 3) {
      data[i * 4] = src[j];
      data[i * 4 + 1] = src[j + 1];
      data[i * 4 + 2] = src[j + 2];
      data[i * 4 + 3] = 255;
    }
  } else {
    const row = (w + 7) >> 3;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
        const o = (y * w + x) * 4;
        data[o] = data[o + 1] = data[o + 2] = v;
        data[o + 3] = 255;
      }
  }
  return { width: w, height: h, data, alpha };
}

function tint(data: Uint8Array, color: string) {
  const r = parseInt(color.slice(0, 2), 16);
  const g = parseInt(color.slice(2, 4), 16);
  const b = parseInt(color.slice(4, 6), 16);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

/** Piksele obrazu tak, jak widać go na stronie: obrót / odbicie zastosowane, przycięcie wycięte. */
export async function imagePixels(page: any, ref: ImageRef): Promise<{ px: Pixels; box: Box } | null> {
  const raw: any = ref.inline && typeof (ref.inline as any).data !== "string" ? ref.inline : await getObj(page, ref.id);
  let px = toRgba(raw, ref.maskColor);
  if (!px) return null;
  px = orient(px, ref.m);
  let box: Box = { x: ref.x, y: ref.y, w: ref.w, h: ref.h };
  if (ref.clip) {
    const c = ref.clip;
    const sx = px.width / ref.w;
    const sy = px.height / ref.h;
    const x0 = Math.max(0, Math.round((c.x - ref.x) * sx));
    const y0 = Math.max(0, Math.round((c.y - ref.y) * sy));
    const cw = Math.max(1, Math.min(px.width - x0, Math.round(c.w * sx)));
    const ch = Math.max(1, Math.min(px.height - y0, Math.round(c.h * sy)));
    const data = new Uint8Array(cw * ch * 4);
    for (let y = 0; y < ch; y++) data.set(px.data.subarray(((y0 + y) * px.width + x0) * 4, ((y0 + y) * px.width + x0 + cw) * 4), y * cw * 4);
    px = { width: cw, height: ch, data, alpha: px.alpha };
    box = c;
  }
  return { px, box };
}

/** m = [a b c d] w układzie strony (oś y w dół); obraz „prosto” ma a>0, d<0 */
function orient(px: Pixels, m: [number, number, number, number]): Pixels {
  const [a, b, c, d] = m;
  const swap = Math.abs(b) > Math.abs(a);
  const straight = !swap && a > 0 && d < 0;
  if (straight) return px;
  const W = swap ? px.height : px.width;
  const H = swap ? px.width : px.height;
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // (u, v) – współrzędne w źródle: u w prawo, v w dół obrazu
      let u: number;
      let v: number;
      if (!swap) {
        u = a > 0 ? x : px.width - 1 - x;
        v = d < 0 ? y : px.height - 1 - y;
      } else {
        // oś u obrazu biegnie pionowo na stronie, oś „w górę” obrazu – poziomo
        u = b > 0 ? y : px.width - 1 - y;
        v = c > 0 ? px.height - 1 - x : x;
      }
      const s = (v * px.width + u) * 4;
      const t = (y * W + x) * 4;
      out[t] = px.data[s];
      out[t + 1] = px.data[s + 1];
      out[t + 2] = px.data[s + 2];
      out[t + 3] = px.data[s + 3];
    }
  return { width: W, height: H, data: out, alpha: px.alpha };
}

/* ------------------------------------------------------------------ */
/* PNG (bez DOM – działa też w Node)                                   */
/* ------------------------------------------------------------------ */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 0xff] ^ (c >>> 8);
  dv.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}

export async function encodePng(px: Pixels): Promise<Uint8Array> {
  const ch = px.alpha ? 4 : 3;
  const raw = new Uint8Array((px.width * ch + 1) * px.height);
  let o = 0;
  for (let y = 0; y < px.height; y++) {
    raw[o++] = 0;
    for (let x = 0; x < px.width; x++) {
      const s = (y * px.width + x) * 4;
      raw[o++] = px.data[s];
      raw[o++] = px.data[s + 1];
      raw[o++] = px.data[s + 2];
      if (ch === 4) raw[o++] = px.data[s + 3];
    }
  }
  const zipped = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, px.width);
  dv.setUint32(4, px.height);
  ihdr[8] = 8;
  ihdr[9] = px.alpha ? 6 : 2;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zipped), pngChunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}

/** duże zdjęcia bez przezroczystości → JPEG (mniejszy plik; tylko w przeglądarce), reszta → PNG */
export async function encodeImage(px: Pixels): Promise<{ bytes: Uint8Array; ext: "png" | "jpeg" }> {
  if (!px.alpha && px.width * px.height > 250_000 && typeof OffscreenCanvas !== "undefined") {
    try {
      const c = new OffscreenCanvas(px.width, px.height);
      c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer, px.data.byteOffset, px.data.length), px.width, px.height), 0, 0);
      const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
      return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: "jpeg" };
    } catch {
      /* PNG poniżej */
    }
  }
  return { bytes: await encodePng(px), ext: "png" };
}
