import type { DocState, FontId, HFPageRule, HFSettings, NumStyle } from "./types";

/** points per inch */
export const IN = 72;

export interface FontInfo {
  id: FontId;
  label: string;
  /** distance from the top of a 1em line box (line-height: 1) to the baseline */
  baseline: number;
}

/** Fonts are metric compatible with the classic Windows ones (Arimo = Arial, Tinos = Times New Roman, Cousine = Courier New). */
export const FONTS: FontInfo[] = [
  { id: "arial", label: "Arial", baseline: 0.8467 },
  { id: "times", label: "Times New Roman", baseline: 0.8374 },
  { id: "courier", label: "Courier New", baseline: 0.7661 },
  { id: "noto", label: "Noto Sans", baseline: 0.888 },
];

export const fontInfo = (id: FontId): FontInfo => FONTS.find((f) => f.id === id) ?? FONTS[0];

export const FONT_SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];

export function defaultHF(): HFSettings {
  return {
    enabled: false,
    header: { l: "", c: "", r: "" },
    footer: { l: "", c: "", r: "" },
    font: "arial",
    bold: false,
    underline: false,
    size: 10,
    color: "#000000",
    opacity: 1,
    marginTop: 0.5,
    marginBottom: 0.5,
    marginLeft: 1,
    marginRight: 1,
    start: 1,
    numStyle: "arabic",
    dateFormat: "dmy",
    rangeFrom: 0,
    rangeTo: 0,
    subset: "all",
    pageRules: {},
  };
}

export function hasContent(hf: HFSettings) {
  return [hf.header.l, hf.header.c, hf.header.r, hf.footer.l, hf.footer.c, hf.footer.r].some(
    (t) => t.trim().length > 0,
  );
}

function toRoman(n: number): string {
  if (n <= 0 || n >= 4000) return String(n);
  const map: [number, string][] = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let out = "";
  for (const [v, s] of map) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
}

function toAlpha(n: number): string {
  if (n <= 0) return String(n);
  let out = "";
  while (n > 0) {
    n--;
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

export function formatNumber(n: number, style: NumStyle): string {
  switch (style) {
    case "roman":
      return toRoman(n);
    case "ROMAN":
      return toRoman(n).toUpperCase();
    case "alpha":
      return toAlpha(n);
    case "ALPHA":
      return toAlpha(n).toUpperCase();
    default:
      return String(n);
  }
}

export function formatDate(d: Date, f: HFSettings["dateFormat"]): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  if (f === "iso") return `${d.getFullYear()}-${mm}-${dd}`;
  if (f === "long") return d.toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
  return `${dd}.${mm}.${d.getFullYear()}`;
}

export interface StampItem {
  zone: "header" | "footer";
  align: "l" | "c" | "r";
  text: string;
  /** own size / colour of this item (page by page numbering) */
  size?: number;
  color?: string;
  /** own margins (inches), font, weight, underline, opacity of this item (page by page numbering) */
  marginV?: number;
  marginH?: number;
  font?: FontId;
  bold?: boolean;
  underline?: boolean;
  opacity?: number;
}

/** Visual overrides of a page rule that are copied into every stamp of the page. */
function ruleLook(rule: HFPageRule | undefined): Partial<StampItem> {
  if (!rule) return {};
  const o: Partial<StampItem> = {};
  if (rule.size !== undefined) o.size = rule.size;
  if (rule.color) o.color = rule.color;
  if (rule.marginV !== undefined) o.marginV = rule.marginV;
  if (rule.marginH !== undefined) o.marginH = rule.marginH;
  if (rule.font) o.font = rule.font;
  if (rule.bold !== undefined) o.bold = rule.bold;
  if (rule.underline !== undefined) o.underline = rule.underline;
  if (rule.opacity !== undefined) o.opacity = rule.opacity;
  return o;
}

/** Does the header/footer apply to the page at (0-based) position `pos`? */
export function appliesTo(hf: HFSettings, pos: number, count: number): boolean {
  const p = pos + 1;
  const from = hf.rangeFrom > 0 ? hf.rangeFrom : 1;
  const to = hf.rangeTo > 0 ? Math.min(hf.rangeTo, count) : count;
  if (p < from || p > to) return false;
  if (hf.subset === "odd" && p % 2 === 0) return false;
  if (hf.subset === "even" && p % 2 === 1) return false;
  return true;
}

export function resolveText(tpl: string, hf: HFSettings, pos: number, count: number, fileName: string, numOverride?: number): string {
  const n = numOverride ?? hf.start + pos;
  const total = hf.start + count - 1;
  const today = formatDate(new Date(), hf.dateFormat);
  // numeracja Batesa: <<bates>> = 000001 (6 cyfr), <<bates:8>> = 00000001 (od 1 do 12 cyfr); prefiks piszemy zwykłym tekstem, np. „AKTA-<<bates>>”
  tpl = tpl.replace(/<<\s*bates(?::(\d{1,2}))?\s*>>/gi, (_m, d?: string) => String(n).padStart(Math.min(12, Math.max(1, d ? parseInt(d, 10) : 6)), "0"));
  return tpl.replace(/<<\s*(1|N|data|plik)\s*>>/gi, (_m, key: string) => {
    switch (key.toLowerCase()) {
      case "1":
        return formatNumber(n, hf.numStyle);
      case "n":
        return formatNumber(total, hf.numStyle);
      case "data":
        return today;
      default:
        return fileName.replace(/\.pdf$/i, "");
    }
  });
}

const NUM_TOKEN = /<<\s*(1|bates(?::\d{1,2})?)\s*>>/i;

export function ruleCount(hf: HFSettings): number {
  return Object.values(hf.pageRules ?? {}).filter((r) => r && Object.keys(r).length > 0).length;
}

/** Short description of what a page-rule changes (badges in the page by page dialog). */
export function ruleBadges(r: HFPageRule | undefined): string[] {
  if (!r) return [];
  const out: string[] = [];
  if (r.hide) out.push("bez numeru");
  if (r.show) out.push("wymuszony");
  if (r.number !== undefined) out.push(`nr ${r.number}`);
  if (r.numStyle) out.push(NUM_STYLES.find((x) => x.id === r.numStyle)?.label ?? r.numStyle);
  if (r.fmt) out.push("format");
  if (r.zone || r.align) out.push("pozycja");
  if (r.size || r.color || r.font || r.bold !== undefined || r.underline !== undefined || r.opacity !== undefined) out.push("wygląd");
  if (r.marginV !== undefined || r.marginH !== undefined) out.push("margines");
  return out;
}

export function stampsFor(hf: HFSettings, doc: Pick<DocState, "name" | "pages">, pos: number): StampItem[] {
  if (!hf.enabled) return [];
  const count = doc.pages.length;
  const rule = hf.pageRules?.[pos + 1];
  if (rule?.hide) return [];
  if (!appliesTo(hf, pos, count) && !rule?.show) return [];
  const h: HFSettings = rule?.numStyle ? { ...hf, numStyle: rule.numStyle } : hf;
  const out: StampItem[] = [];
  let firstNum: { zone: "header" | "footer"; align: "l" | "c" | "r"; raw: string } | null = null;
  const moving = !!(rule && (rule.fmt || rule.zone || rule.align));
  (["header", "footer"] as const).forEach((zone) => {
    (["l", "c", "r"] as const).forEach((align) => {
      const raw = hf[zone][align];
      if (!raw.trim()) return;
      if (moving && NUM_TOKEN.test(raw)) {
        firstNum = firstNum ?? { zone, align, raw };
        return; // the number of this page is placed by the page rule below
      }
      const text = resolveText(raw, h, pos, count, doc.name, rule?.number);
      if (text) out.push({ zone, align, text, ...ruleLook(rule) });
    });
  });
  if (moving && rule) {
    const f = firstNum as { zone: "header" | "footer"; align: "l" | "c" | "r"; raw: string } | null;
    const tpl = rule.fmt || f?.raw || "<<1>>";
    const text = resolveText(tpl, h, pos, count, doc.name, rule.number);
    if (text) out.push({ zone: rule.zone ?? f?.zone ?? "footer", align: rule.align ?? f?.align ?? "c", text, ...ruleLook(rule) });
  }
  return out;
}

export const NUMBER_FORMATS = [
  { id: "n", label: "1", tpl: "<<1>>" },
  { id: "page", label: "Strona 1", tpl: "Strona <<1>>" },
  { id: "of", label: "1 z N", tpl: "<<1>> z <<N>>" },
  { id: "pageof", label: "Strona 1 z N", tpl: "Strona <<1>> z <<N>>" },
  { id: "dash", label: "– 1 –", tpl: "– <<1>> –" },
  { id: "bates", label: "Bates 000001", tpl: "<<bates>>" },
  { id: "bates-p", label: "Bates AKTA-000001", tpl: "AKTA-<<bates>>" },
] as const;

export const NUM_STYLES: { id: NumStyle; label: string }[] = [
  { id: "arabic", label: "1, 2, 3" },
  { id: "roman", label: "i, ii, iii" },
  { id: "ROMAN", label: "I, II, III" },
  { id: "alpha", label: "a, b, c" },
  { id: "ALPHA", label: "A, B, C" },
];
