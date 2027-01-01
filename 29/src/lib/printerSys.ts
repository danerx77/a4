/* Właściwości SYSTEMOWE drukarki (okno „Właściwości” w oknie Drukuj).
 * Wersja EXE odczytuje je z systemu (Windows: PrintCapabilities + UserPrintTicket, Linux/macOS: lpoptions) – dzięki temu
 * listy papierów, tac, rodzajów medium, jakości i dupleksu są takie, jakie ma konkretna drukarka, a nie jedna lista
 * dla wszystkich. Okno nadal pozwala wybrać także zwykłe, standardowe wartości PdfForge (przełącznik „Źródło list”). */
import { PAPERS, PAPER_IDS, type PaperId } from "./printEngine";
import { DPI_LIST, type DuplexKind, type PrinterProps } from "./printerProps";

export type SysFieldId = "orientation" | "paper" | "duplex" | "color" | "collate" | "source" | "media" | "quality" | "resolution" | "staple";

export interface SysChoice {
  value: string;
  label: string;
  wMm?: number;
  hMm?: number;
}
export interface SysField {
  id: SysFieldId;
  label: string;
  choices: SysChoice[];
  current: string;
}
export interface SysModel {
  source: "windows" | "cups";
  name: string;
  /** wiersze „Nazwa: wartość” z informacjami o kolejce */
  info: { label: string; value: string }[];
  fields: SysField[];
  maxCopies: number | null;
  copies: number | null;
}

const PL: Record<SysFieldId, Record<string, string>> = {
  orientation: { Portrait: "Pionowa", Landscape: "Pozioma", ReverseLandscape: "Pozioma (odwrócona)", ReversePortrait: "Pionowa (odwrócona)" },
  duplex: { OneSided: "Jednostronnie", TwoSidedLongEdge: "Dwustronnie – długa krawędź", TwoSidedShortEdge: "Dwustronnie – krótka krawędź" },
  color: { Color: "Kolor", Grayscale: "Skala szarości", Monochrome: "Czarno-biały" },
  collate: { Collated: "Grupuj (kompletami)", Uncollated: "Nie grupuj" },
  source: { AutoSelect: "Automatycznie", Cassette: "Kaseta", Manual: "Podajnik ręczny", Tractor: "Podajnik ciągły", Unknown: "Nieznane" },
  media: {
    Plain: "Zwykły papier",
    Archival: "Archiwalny",
    Photographic: "Papier fotograficzny",
    Transparency: "Folia",
    Envelope: "Koperta",
    Label: "Etykiety",
    Stationery: "Papier firmowy",
    Cardstock: "Gruby karton",
    Recycled: "Papier z recyklingu",
    HeavyWeight: "Gruby papier",
    LightWeight: "Cienki papier",
    Unknown: "Nieznany",
  },
  quality: { Draft: "Szkic", Normal: "Normalna", High: "Wysoka", Fax: "Faks", Text: "Tekst", Photographic: "Fotograficzna", Automatic: "Automatyczna" },
  staple: { None: "Brak", StapleTopLeft: "Zszywka – lewy górny róg", StapleTopRight: "Zszywka – prawy górny róg", StapleDualLeft: "2 zszywki – lewa krawędź", StapleDualTop: "2 zszywki – górna krawędź", SaddleStitch: "Broszura (zeszyt)" },
  paper: {},
  resolution: {},
};

const FIELD_LABEL: Record<SysFieldId, string> = {
  orientation: "Orientacja",
  paper: "Rozmiar papieru",
  duplex: "Druk dwustronny",
  color: "Kolor",
  collate: "Grupowanie",
  source: "Źródło papieru (taca)",
  media: "Rodzaj medium",
  quality: "Jakość wydruku",
  resolution: "Rozdzielczość",
  staple: "Zszywanie",
};

const nice = (id: SysFieldId, v: string) => PL[id]?.[v] ?? v.replace(/([a-z])([A-Z])/g, "$1 $2");
const near = (a: number, b: number) => Math.abs(a - b) <= 2.2;

/** standardowy papier PdfForge odpowiadający wymiarom z systemu (albo null) */
export function paperIdFor(wMm: number, hMm: number): PaperId | null {
  const s = Math.min(wMm, hMm);
  const l = Math.max(wMm, hMm);
  for (const id of PAPER_IDS) {
    const p = PAPERS[id];
    if (near(s, Math.min(p.w, p.h)) && near(l, Math.max(p.w, p.h))) return id;
  }
  return null;
}

const INFO_LABEL: Record<string, string> = {
  FullName: "Nazwa kolejki",
  Driver: "Sterownik",
  Port: "Port",
  Status: "Stan",
  Location: "Lokalizacja",
  Comment: "Komentarz",
  Description: "Opis",
  Shared: "Udostępniona",
  Offline: "Tryb offline",
};

/** zamienia surową odpowiedź z procesu głównego na jednolity model */
export function normalizeSys(raw: PrinterSysProps): SysModel | null {
  if (!raw.ok) return null;
  if (raw.source === "cups") {
    const KEYS: [SysFieldId, RegExp][] = [
      ["paper", /^PageSize$/i],
      ["duplex", /^Duplex$/i],
      ["source", /^InputSlot$/i],
      ["media", /^MediaType$/i],
      ["resolution", /^Resolution$/i],
      ["color", /^(ColorModel|ColorMode|PrintoutMode)$/i],
      ["quality", /^(OutputMode|PrintQuality|Quality)$/i],
    ];
    const fields: SysField[] = [];
    for (const [id, re] of KEYS) {
      const o = raw.options?.find((x) => re.test(x.key));
      if (!o) continue;
      fields.push({ id, label: o.label || FIELD_LABEL[id], choices: o.choices.map((c) => ({ value: c, label: c })), current: o.current });
    }
    return { source: "cups", name: raw.name ?? "", info: [], fields, maxCopies: null, copies: null };
  }
  const info = Object.entries(raw.info ?? {})
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => ({ label: INFO_LABEL[k] ?? k, value: typeof v === "boolean" ? (v ? "tak" : "nie") : String(v) }));
  const fields: SysField[] = [];
  const cur = raw.cur ?? {};
  const lists = raw.lists ?? {};
  // papiery: nazwa zrozumiała dla człowieka (A4 / Letter…) + wymiary
  if (raw.sizes?.length) {
    const seen = new Set<string>();
    const choices: SysChoice[] = [];
    for (const s of raw.sizes) {
      const id = paperIdFor(s.w, s.h);
      const label = `${id ? `${id} – ` : ""}${s.n.replace(/^ISO|^NA|^JIS/, (m) => `${m} `).replace(/([a-z])([A-Z0-9])/g, "$1 $2").trim()} (${s.w} × ${s.h} mm)`;
      const value = `${s.n}|${s.w}|${s.h}`;
      if (seen.has(value)) continue;
      seen.add(value);
      choices.push({ value, label, wMm: s.w, hMm: s.h });
    }
    const w = Number(cur.paperW);
    const h = Number(cur.paperH);
    const curChoice = choices.find((c) => near(c.wMm ?? 0, w) && near(c.hMm ?? 0, h));
    fields.push({ id: "paper", label: FIELD_LABEL.paper, choices, current: curChoice?.value ?? choices[0]?.value ?? "" });
  }
  const simple: [SysFieldId, string][] = [
    ["orientation", "orientation"],
    ["duplex", "duplex"],
    ["color", "color"],
    ["collate", "collate"],
    ["source", "source"],
    ["media", "media"],
    ["quality", "quality"],
    ["staple", "staple"],
  ];
  for (const [id, key] of simple) {
    const list = lists[key] ?? [];
    if (!list.length) continue;
    const c = cur[key];
    fields.push({ id, label: FIELD_LABEL[id], choices: list.map((v) => ({ value: v, label: nice(id, v) })), current: c !== undefined && c !== null && list.includes(String(c)) ? String(c) : list[0] });
  }
  if (raw.res?.length) {
    const seen = new Set<string>();
    const choices: SysChoice[] = [];
    for (const r of raw.res) {
      if (!r.x || !r.y) continue;
      const v = `${r.x}x${r.y}`;
      if (seen.has(v)) continue;
      seen.add(v);
      choices.push({ value: v, label: r.x === r.y ? `${r.x} dpi` : `${r.x} × ${r.y} dpi` });
    }
    if (choices.length) {
      const cv = cur.resX && cur.resY ? `${cur.resX}x${cur.resY}` : "";
      fields.push({ id: "resolution", label: FIELD_LABEL.resolution, choices, current: choices.some((c) => c.value === cv) ? cv : choices[0].value });
    }
  }
  return { source: "windows", name: raw.name ?? "", info, fields, maxCopies: raw.maxCopies ?? null, copies: typeof cur.copies === "number" ? cur.copies : null };
}

export const sysField = (m: SysModel | null, id: SysFieldId) => m?.fields.find((f) => f.id === id);

const nearestDpi = (v: number) => DPI_LIST.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), DPI_LIST[0]);

/** przenosi wybrane wartości systemowe do właściwości (pola, które mają odpowiednik w PdfForge) */
export function applySys(p: PrinterProps, m: SysModel, pick: Partial<Record<SysFieldId, string>> = {}): PrinterProps {
  const next = { ...p };
  const val = (id: SysFieldId) => pick[id] ?? sysField(m, id)?.current;
  const label = (id: SysFieldId, v?: string) => sysField(m, id)?.choices.find((c) => c.value === v)?.label ?? v;

  const orient = val("orientation");
  if (orient) next.orient = /landscape|poziom/i.test(orient) ? "landscape" : "portrait";

  const paper = val("paper");
  if (paper) {
    const c = sysField(m, "paper")?.choices.find((x) => x.value === paper);
    const id = c?.wMm && c.hMm ? paperIdFor(c.wMm, c.hMm) : /^A[0-5]$|^Letter$|^Legal$|^Tabloid$/i.test(paper) ? (paper.toUpperCase() === paper ? (paper as PaperId) : null) : null;
    if (id) next.paper = id;
  }

  const duplex = val("duplex");
  if (duplex) {
    let d: DuplexKind = "off";
    if (/LongEdge|NoTumble/i.test(duplex)) d = "long";
    else if (/ShortEdge|^DuplexTumble$/i.test(duplex)) d = "short";
    next.duplex = d;
  }

  const color = val("color");
  if (color) {
    if (/^Color$|RGB|Color/i.test(color) && !/Gray|Mono/i.test(color)) next.color = "color";
    else if (/Monochrome|Mono|Black|BW/i.test(color)) next.color = "bw";
    else next.color = "gray";
  }
  const collate = val("collate");
  if (collate) next.collate = /^Collated$/i.test(collate) || /collat/i.test(collate) ? !/Uncollated/i.test(collate) : next.collate;
  if (m.copies && m.copies > 0) next.copies = Math.min(99, m.copies);

  const src = val("source");
  if (src) next.source = label("source", src) ?? src;
  const media = val("media");
  if (media) next.mediaType = label("media", media) ?? media;

  const res = val("resolution");
  if (res) {
    const n = parseInt(res, 10);
    if (n > 0) next.dpi = nearestDpi(n);
  }
  return next;
}
