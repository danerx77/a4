import type { PDFDocumentProxy } from "pdfjs-dist";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

export type ColorMode = "color" | "gray" | "bw";
export type PaperId = "A0" | "A1" | "A2" | "A3" | "A4" | "A5" | "Letter" | "Legal" | "Tabloid";
export type FitMode = "fit" | "shrink" | "actual" | "custom";
export type Orient = "auto" | "portrait" | "landscape";
export type SidesMode = "simplex" | "duplex" | "from";

const MM = 72 / 25.4;

/** sizes in mm, portrait */
export const PAPERS: Record<PaperId, { label: string; w: number; h: number }> = {
  A0: { label: "A0 (841 × 1189 mm)", w: 841, h: 1189 },
  A1: { label: "A1 (594 × 841 mm)", w: 594, h: 841 },
  A2: { label: "A2 (420 × 594 mm)", w: 420, h: 594 },
  A3: { label: "A3 (297 × 420 mm)", w: 297, h: 420 },
  A4: { label: "A4 (210 × 297 mm)", w: 210, h: 297 },
  A5: { label: "A5 (148 × 210 mm)", w: 148, h: 210 },
  Letter: { label: "Letter (8,5 × 11\")", w: 215.9, h: 279.4 },
  Legal: { label: "Legal (8,5 × 14\")", w: 215.9, h: 355.6 },
  Tabloid: { label: "Tabloid (11 × 17\")", w: 279.4, h: 431.8 },
};
export const PAPER_IDS = Object.keys(PAPERS) as PaperId[];

/** własny rozmiar papieru (przycisk „Dodaj…”): identyfikator zaczyna się od „custom:” */
export interface CustomPaper {
  id: string;
  name: string;
  /** mm, pionowo */
  w: number;
  h: number;
}
export const isCustomPaper = (id: string) => id.startsWith("custom:");
/** dodaje (lub aktualizuje) własny rozmiar w tabeli papierów – dzięki temu działa w całym silniku wydruku i podglądzie */
export function registerPaper(c: CustomPaper) {
  const id = c.id as PaperId;
  (PAPERS as Record<string, { label: string; w: number; h: number }>)[c.id] = {
    label: `${c.name} (${+c.w.toFixed(1)} × ${+c.h.toFixed(1)} mm) – własny`,
    w: c.w,
    h: c.h,
  };
  if (!PAPER_IDS.includes(id)) PAPER_IDS.push(id);
}
export function unregisterPaper(id: string) {
  delete (PAPERS as Record<string, unknown>)[id];
  const i = PAPER_IDS.indexOf(id as PaperId);
  if (i >= 0) PAPER_IDS.splice(i, 1);
}
/** papers considered by the automatic paper choice, smallest first */
export const LADDER: PaperId[] = ["A4", "A3", "A2", "A1", "A0"];

/** Defaults of copy 2, 3… of every page when they differ from copy 1 (copy 1 uses the PrintSettings themselves). */
export interface CopyDefault {
  /** this copy prints like copy N (N < this copy). Missing = own settings below. */
  sameAs?: number;
  color?: ColorMode;
  threshold?: number;
  sides?: SidesMode;
  duplexFrom?: number;
}

export interface PrintSettings {
  copies: number;
  /** how many copies of every page are printed when the page has no own "copies" rule */
  pageCopies: number;
  /** own defaults of copy 2, 3… (a missing key = "same as copy 1") */
  copyDefaults: Record<number, CopyDefault>;
  collate: boolean;
  color: ColorMode;
  /** 0-255, used by the black & white mode */
  threshold: number;
  saveToner: boolean;
  sides: SidesMode;
  /** 1-based page number from which printing is double sided */
  duplexFrom: number;
  /** choose the paper according to the size of every PDF page */
  autoPaper: boolean;
  paper: PaperId;
  /** biggest paper the printer has – bigger pages are scaled down to it */
  maxPaper: PaperId;
  fit: FitMode;
  customScale: number;
  orient: Orient;
  /** extra margin in mm (on top of the unprintable area of the printer) */
  margin: number;
  /** unprintable edge of the printer in mm – the page is scaled to the area inside it */
  hwMargin: number;
  /** draw the unprintable area in the preview */
  showHw: boolean;
  nup: 1 | 2 | 4 | 6 | 9;
  nupOrder: "h" | "v";
  nupBorder: boolean;
  subset: "all" | "odd" | "even";
  reverse: boolean;
  asImage: boolean;
  dpi: number;
  /** komentarze, stemple i pola formularza: "print" = wg flag w pliku (jak zwykłe drukowanie), "display" = wszystko, co widać na ekranie, "none" = sam dokument */
  markup: "print" | "display" | "none";
}

export const defaultPrintSettings: PrintSettings = {
  copies: 1,
  pageCopies: 1,
  copyDefaults: {},
  collate: true,
  color: "bw",
  threshold: 200,
  saveToner: false,
  sides: "simplex",
  duplexFrom: 1,
  autoPaper: true,
  paper: "A4",
  maxPaper: "A3",
  fit: "shrink",
  customScale: 100,
  orient: "auto",
  margin: 0,
  hwMargin: 4.2,
  showHw: true,
  nup: 1,
  nupOrder: "h",
  nupBorder: false,
  subset: "all",
  reverse: false,
  asImage: false,
  markup: "print",
  dpi: 300,
};

/** Overrides of a single page. Missing keys = "use the default of the whole job". */
export interface PageRule {
  color?: ColorMode;
  threshold?: number;
  paper?: PaperId | "auto";
  orient?: Orient;
  fit?: FitMode;
  customScale?: number;
  sides?: "simplex" | "duplex";
  copies?: number;
  skip?: boolean;
  /** Overrides of one particular copy of the page (key = copy number, 1-based). Wins over the keys above. */
  perCopy?: Record<number, CopyRule>;
}
/** Settings that can differ between the copies of one page. */
export type CopyRule = Pick<PageRule, "color" | "threshold" | "paper" | "orient" | "fit" | "customScale" | "sides"> & {
  /** legacy: this copy uses exactly the settings of copy 1 of the page (own keys are ignored) */
  same1?: boolean;
  /** this copy uses exactly the settings of copy N of the page, N < this copy (own keys are ignored) */
  sameAs?: number;
};
/** the copy that `c` points to ("jak kopia N"), or 0 when the copy has its own settings */
export function copyRef(c: CopyRule | undefined, copy: number): number {
  const t = c?.sameAs ?? (c?.same1 ? 1 : 0);
  return t >= 1 && t < copy ? t : 0;
}
/** follows the "like copy N" chain of the document-wide defaults down to the copy that really holds the values */
export function defaultSource(s: PrintSettings, copy: number): number {
  let k = copy;
  for (let g = 0; g < 50 && k > 1; g++) {
    const d = s.copyDefaults?.[k];
    if (!d) return 1;
    const t = d.sameAs ?? 0;
    if (t >= 1 && t < k) k = t;
    else return k;
  }
  return k;
}
export const COPY_KEYS: (keyof CopyRule)[] = ["color", "threshold", "paper", "orient", "fit", "customScale", "sides"];
export type Rules = Record<number, PageRule>;

export interface PrintProfile {
  name: string;
  settings: PrintSettings;
  rules: Rules;
}

export interface PageInfo {
  num: number;
  /** visual size in pt */
  w: number;
  h: number;
}

export interface Effective {
  color: ColorMode;
  threshold: number;
  paper: PaperId | "auto";
  orient: Orient;
  fit: FitMode;
  customScale: number;
  duplex: boolean;
  copies: number;
  skip: boolean;
}

export function effective(s: PrintSettings, num: number, base?: PageRule, copy = 1): Effective {
  let c = base?.perCopy?.[copy];
  let src = copy;
  // "same as copy N" – use everything that copy N uses (the chain may go through several copies)
  for (let g = 0; g < 50 && src > 1; g++) {
    const t = copyRef(c, src);
    if (!t) break;
    src = t;
    c = base?.perCopy?.[src];
  }
  const r: PageRule | undefined = c ? { ...base, ...c } : base;
  // own defaults of this copy (copy 2, 3… of the whole document); copy 1 = the main settings
  const dk = defaultSource(s, src);
  const d = dk > 1 ? s.copyDefaults?.[dk] : undefined;
  const sides = d?.sides ?? s.sides;
  const from = d?.duplexFrom ?? s.duplexFrom;
  return {
    color: r?.color ?? d?.color ?? s.color,
    threshold: r?.threshold ?? d?.threshold ?? s.threshold,
    paper: r?.paper ?? (s.autoPaper ? "auto" : s.paper),
    orient: r?.orient ?? s.orient,
    fit: r?.fit ?? s.fit,
    customScale: r?.customScale ?? s.customScale,
    duplex: r?.sides ? r.sides === "duplex" : sides === "duplex" ? true : sides === "from" ? num >= from : false,
    copies: Math.max(1, Math.min(99, r?.copies ?? s.pageCopies ?? 1)),
    skip: !!r?.skip,
  };
}

export function ruleCount(rules: Rules): number {
  return Object.values(rules).filter((r) => Object.keys(r).length > 0).length;
}

/** true when at least one copy of the page has its own settings */
export function hasPerCopy(r?: PageRule): boolean {
  return !!r?.perCopy && Object.values(r.perCopy).some((c) => c && Object.keys(c).length > 0);
}

/* ------------------------------------------------------------------ */
/* Paper + scaling                                                      */
/* ------------------------------------------------------------------ */

const paperPt = (id: PaperId) => ({ w: PAPERS[id].w * MM, h: PAPERS[id].h * MM });

/** nearest standard size (not larger than maxPaper) that contains the page */
export function pickAutoPaper(pw: number, ph: number, maxPaper: PaperId): PaperId {
  const short = Math.min(pw, ph);
  const long = Math.max(pw, ph);
  const maxIdx = Math.max(0, LADDER.indexOf(maxPaper));
  const ladder = LADDER.includes(maxPaper) ? LADDER.slice(0, maxIdx + 1) : LADDER.slice(0, 2);
  for (const id of ladder) {
    const p = paperPt(id);
    if (short <= p.w * 1.03 && long <= p.h * 1.03) return id;
  }
  return ladder[ladder.length - 1];
}

export function sheetSizeFor(
  pw: number,
  ph: number,
  paper: PaperId | "auto",
  orient: Orient,
  maxPaper: PaperId,
): { id: PaperId; w: number; h: number } {
  const id = paper === "auto" ? pickAutoPaper(pw, ph, maxPaper) : paper;
  const p = paperPt(id);
  const landscape = orient === "auto" ? pw > ph : orient === "landscape";
  return landscape ? { id, w: p.h, h: p.w } : { id, w: p.w, h: p.h };
}

export interface Placement {
  page: number;
  /** content rectangle, pt on the sheet */
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  /** cell the content is clipped to */
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

function placeIn(
  pageNum: number,
  pw: number,
  ph: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  fit: FitMode,
  custom: number,
): Placement {
  const fitScale = Math.min(bw / pw, bh / ph);
  let scale = 1;
  if (fit === "fit") scale = fitScale;
  else if (fit === "shrink") scale = Math.min(1, fitScale);
  else if (fit === "custom") scale = Math.max(0.05, custom / 100);
  const w = pw * scale;
  const h = ph * scale;
  return { page: pageNum, x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h, scale, bx, by, bw, bh };
}

export interface SheetSpec {
  key: string;
  pages: number[];
  pw: number;
  ph: number;
  paperId: PaperId;
  color: ColorMode;
  threshold: number;
  saveToner: boolean;
  border: boolean;
  duplex: boolean;
  placements: Placement[];
  /** unprintable edge of every side of the sheet, pt (the content is clipped to the area inside it) */
  inset: number;
  /** some content sticks out of the printable area and will be cut off */
  clipped: boolean;
  /** which copy of the page this sheet is (1-based) and how many copies the page has */
  copy: number;
  copyOf: number;
}

export interface Face {
  spec: SheetSpec | null;
  w: number;
  h: number;
}

export interface JobPlan {
  faces: Face[];
  /** physical sheets of paper */
  sheets: number;
  blanks: number;
  anyDuplex: boolean;
  mixed: boolean;
  scales: number[];
  clipped: boolean;
}

const NUP_GRID: Record<number, [number, number]> = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3] };

function buildSheet(group: PageInfo[], s: PrintSettings, rules: Rules, copy = 1): SheetSpec {
  const first = group[0];
  const e = effective(s, first.num, rules[first.num], copy);
  // the printable area: sheet minus the unprintable edge of the printer (or the user margin when it is bigger)
  const margin = Math.max(0, s.hwMargin ?? 0, s.margin) * MM;
  let pw: number;
  let ph: number;
  let paperId: PaperId;
  const placements: Placement[] = [];

  if (s.nup === 1) {
    const sz = sheetSizeFor(first.w, first.h, e.paper, e.orient, s.maxPaper);
    pw = sz.w;
    ph = sz.h;
    paperId = sz.id;
    const bx = margin;
    const by = margin;
    const bw = Math.max(10, pw - 2 * margin);
    const bh = Math.max(10, ph - 2 * margin);
    placements.push(placeIn(first.num, first.w, first.h, bx, by, bw, bh, e.fit, e.customScale));
  } else {
    const [cols0, rows0] = NUP_GRID[s.nup];
    const id: PaperId = e.paper === "auto" ? "A4" : e.paper;
    const p = paperPt(id);
    const gap = 8;
    const layout = (landscape: boolean) => {
      const W = landscape ? p.h : p.w;
      const H = landscape ? p.w : p.h;
      const cols = landscape || s.nup === 4 || s.nup === 9 ? cols0 : rows0;
      const rows = landscape || s.nup === 4 || s.nup === 9 ? rows0 : cols0;
      const cw = (W - 2 * margin - gap * (cols - 1)) / cols;
      const ch = (H - 2 * margin - gap * (rows - 1)) / rows;
      return { W, H, cols, rows, cw, ch, k: Math.min(cw / first.w, ch / first.h) };
    };
    const a = layout(false);
    const b = layout(true);
    const pick = e.orient === "portrait" ? a : e.orient === "landscape" ? b : a.k >= b.k ? a : b;
    pw = pick.W;
    ph = pick.H;
    paperId = id;
    group.forEach((pg, i) => {
      const c = s.nupOrder === "h" ? i % pick.cols : Math.floor(i / pick.rows);
      const r = s.nupOrder === "h" ? Math.floor(i / pick.cols) : i % pick.rows;
      const bx = margin + c * (pick.cw + gap);
      const by = margin + r * (pick.ch + gap);
      placements.push(placeIn(pg.num, pg.w, pg.h, bx, by, pick.cw, pick.ch, e.fit === "fit" ? "fit" : "shrink", e.customScale));
    });
  }

  const r = (n: number) => Math.round(n * 10) / 10;
  const key = JSON.stringify([
    group.map((g) => g.num),
    r(pw),
    r(ph),
    e.color,
    e.threshold,
    s.saveToner,
    s.nupBorder,
    placements.map((p) => [r(p.x), r(p.y), Math.round(p.scale * 1000)]),
    r(margin),
  ]);
  return {
    key,
    pages: group.map((g) => g.num),
    pw,
    ph,
    paperId,
    color: e.color,
    threshold: e.threshold,
    saveToner: s.saveToner,
    border: s.nup > 1 && s.nupBorder,
    duplex: e.duplex,
    placements,
    inset: margin,
    clipped: placements.some((p) => p.w > p.bw + 0.6 || p.h > p.bh + 0.6),
    copy,
    copyOf: e.copies,
  };
}

/** Turns the page selection + settings + per-page rules into the list of faces that are sent to the printer. */
export function planJob(pages: PageInfo[], nums: number[], s: PrintSettings, rules: Rules): JobPlan {
  const byNum = new Map(pages.map((p) => [p.num, p]));
  let list = nums.filter((n) => byNum.has(n) && !rules[n]?.skip);
  if (s.subset === "odd") list = list.filter((n) => n % 2 === 1);
  if (s.subset === "even") list = list.filter((n) => n % 2 === 0);
  if (s.reverse) list = list.slice().reverse();

  const groups: PageInfo[][] = [];
  for (let i = 0; i < list.length; i += s.nup) groups.push(list.slice(i, i + s.nup).map((n) => byNum.get(n)!));

  // one spec per physical copy of every sheet (copies of a page may have different settings)
  const copyCounts = groups.map((g) => effective(s, g[0].num, rules[g[0].num]).copies);
  const perGroup: SheetSpec[][] = groups.map((g, i) => {
    return Array.from({ length: copyCounts[i] }, (_, k) => buildSheet(g, s, rules, k + 1));
  });
  const flat = perGroup.flat();
  const anyDuplex = flat.some((x) => x.duplex);
  const anySimplex = flat.some((x) => !x.duplex);

  const blank = (x: SheetSpec): Face => ({ spec: null, w: x.pw, h: x.ph });
  const face = (x: SheetSpec): Face => ({ spec: x, w: x.pw, h: x.ph });
  const pairUp = (seq: SheetSpec[]): Face[] => {
    const out: Face[] = [];
    let i = 0;
    while (i < seq.length) {
      const a = seq[i];
      const b = seq[i + 1];
      if (!anyDuplex) {
        out.push(face(a));
        i++;
      } else if (!a.duplex) {
        out.push(face(a), blank(a));
        i++;
      } else if (b && b.duplex && Math.abs(b.pw - a.pw) < 1 && Math.abs(b.ph - a.ph) < 1) {
        out.push(face(a), face(b));
        i += 2;
      } else {
        out.push(face(a), blank(a));
        i++;
      }
    }
    return out;
  };

  const copies = Math.max(1, s.copies);
  const rep = <T,>(arr: T[], n: number) => Array.from({ length: n }, () => arr).flat();
  const set: SheetSpec[] = flat;
  const faces = s.collate ? rep(pairUp(set), copies) : pairUp(set.flatMap((x) => rep([x], copies)));

  const blanks = faces.filter((f) => !f.spec).length;
  return {
    faces,
    sheets: anyDuplex ? Math.ceil(faces.length / 2) : faces.length,
    blanks,
    anyDuplex,
    mixed: anyDuplex && anySimplex,
    scales: flat.flatMap((x) => x.placements.map((p) => p.scale)),
    clipped: flat.some((x) => x.clipped),
  };
}

/* ------------------------------------------------------------------ */
/* Rendering                                                            */
/* ------------------------------------------------------------------ */

function processPixels(canvas: HTMLCanvasElement, color: ColorMode, threshold: number, toner: boolean) {
  if (color === "color" && !toner) return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const strip = 256;
  for (let y = 0; y < canvas.height; y += strip) {
    const h = Math.min(strip, canvas.height - y);
    const img = ctx.getImageData(0, y, canvas.width, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (color === "bw") {
        const v = 0.299 * r + 0.587 * g + 0.114 * b;
        const o = v < threshold ? 0 : 255;
        d[i] = d[i + 1] = d[i + 2] = o;
      } else if (color === "gray") {
        let v = 0.299 * r + 0.587 * g + 0.114 * b;
        if (toner) v = 255 - (255 - v) * 0.55;
        d[i] = d[i + 1] = d[i + 2] = v;
      } else {
        d[i] = 255 - (255 - r) * 0.55;
        d[i + 1] = 255 - (255 - g) * 0.55;
        d[i + 2] = 255 - (255 - b) * 0.55;
      }
    }
    ctx.putImageData(img, 0, y);
  }
}

/**
 * Renders one sheet to an image. `intent: "display"` draws the page exactly as it looks on screen
 * (every visible layer), `"print"` honours the print flags of PDF layers.
 */
export async function renderSheet(
  pdf: PDFDocumentProxy,
  spec: SheetSpec,
  dpi: number,
  intent: "print" | "display" | "none",
  maxPx = 110e6,
): Promise<{ blob: Blob; dpi: number }> {
  let d = dpi;
  if ((spec.pw / 72) * d * ((spec.ph / 72) * d) > maxPx) d = 72 * Math.sqrt(maxPx / (spec.pw * spec.ph));
  const k = d / 72;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(spec.pw * k));
  canvas.height = Math.max(1, Math.round(spec.ph * k));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const pl of spec.placements) {
    const page = await pdf.getPage(pl.page);
    const vp = page.getViewport({ scale: pl.scale * k });
    const tmp = document.createElement("canvas");
    tmp.width = Math.max(1, Math.ceil(vp.width));
    tmp.height = Math.max(1, Math.ceil(vp.height));
    await page.render(intent === "none" ? { canvas: tmp, viewport: vp, intent: "print", annotationMode: 0 } : { canvas: tmp, viewport: vp, intent }).promise;
    ctx.save();
    ctx.beginPath();
    ctx.rect(Math.round(pl.bx * k), Math.round(pl.by * k), Math.round(pl.bw * k), Math.round(pl.bh * k));
    ctx.clip();
    ctx.drawImage(tmp, Math.round(pl.x * k), Math.round(pl.y * k));
    ctx.restore();
    if (spec.border) {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = Math.max(1, k * 0.5);
      ctx.strokeRect(Math.round(pl.x * k), Math.round(pl.y * k), Math.round(pl.w * k), Math.round(pl.h * k));
    }
    tmp.width = tmp.height = 0;
    page.cleanup();
  }

  processPixels(canvas, spec.color, spec.threshold, spec.saveToner);
  const type = spec.color === "bw" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.98));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Nie udało się przygotować arkusza do druku.");
  return { blob, dpi: d };
}

/* ------------------------------------------------------------------ */
/* Profiles (saved settings)                                            */
/* ------------------------------------------------------------------ */

const KEY_PROFILES = "pdfforge.printProfiles.v1";
const KEY_LAST = "pdfforge.printLast.v1";

export function loadProfiles(): PrintProfile[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_PROFILES) ?? "[]");
    return Array.isArray(raw)
      ? raw
          .filter((p) => p && typeof p.name === "string" && p.settings)
          .map((p) => ({ name: p.name, settings: { ...defaultPrintSettings, ...p.settings, copyDefaults: p.settings.copyDefaults ?? {} }, rules: p.rules ?? {} }))
      : [];
  } catch {
    return [];
  }
}

export function storeProfiles(list: PrintProfile[]) {
  try {
    localStorage.setItem(KEY_PROFILES, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

export function loadLast(): PrintSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_LAST) ?? "null");
    return raw ? { ...defaultPrintSettings, ...raw, copies: 1, copyDefaults: raw.copyDefaults ?? {} } : { ...defaultPrintSettings };
  } catch {
    return { ...defaultPrintSettings };
  }
}

export function storeLast(s: PrintSettings) {
  try {
    localStorage.setItem(KEY_LAST, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Parses a profile file – returns null when it is not valid. */
export function parseProfile(text: string): PrintProfile | null {
  try {
    const p = JSON.parse(text);
    if (!p || typeof p !== "object" || !p.settings) return null;
    return {
      name: typeof p.name === "string" && p.name ? p.name : "Zaimportowane",
      settings: { ...defaultPrintSettings, ...p.settings, copyDefaults: p.settings.copyDefaults ?? {} },
      rules: p.rules && typeof p.rules === "object" ? p.rules : {},
    };
  } catch {
    return null;
  }
}

/** tryb renderowania zależny od ustawień (obraz = zawsze jak na ekranie) */
export const renderIntent = (s: Pick<PrintSettings, "asImage" | "markup">): "print" | "display" | "none" => (s.markup === "none" ? "none" : s.asImage || s.markup === "display" ? "display" : "print");

export const MARKUP_LABEL: Record<PrintSettings["markup"], string> = {
  print: "Dokument i znaczniki (wg pliku)",
  display: "Wszystko jak na ekranie",
  none: "Sam dokument (bez adnotacji)",
};

export const COLOR_LABEL: Record<ColorMode, string> = {
  color: "Kolor",
  gray: "Skala szarości",
  bw: "Czarno-biały",
};
