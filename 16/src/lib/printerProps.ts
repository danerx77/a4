/* Właściwości drukarki (przycisk „Właściwości” w oknie Drukuj) i ustawienia zaawansowane („Zaawansowane”),
 * zapisywane osobno dla każdej drukarki. Dotyczy drukarek systemowych (EXE) i wirtualnej drukarki „PdfCraft PDF”. */
import { PAPERS, type ColorMode, type Orient, type PaperId, type PrintSettings } from "./printEngine";

/** wartość listy drukarek dla wbudowanej, wirtualnej drukarki PDF */
export const PDF_PRINTER = "pdfcraft:pdf";
export const PDF_PRINTER_NAME = "PdfCraft PDF";

export type DuplexKind = "off" | "long" | "short";

export interface PrinterProps {
  /* zakładka „Ustawienia” */
  orient: Orient;
  /** "auto" = papier dobierany do strony; inaczej stały rozmiar */
  paper: PaperId | "auto";
  source: string;
  mediaType: string;
  zoomAuto: boolean;
  zoom: number;
  copies: number;
  collate: boolean;
  /* zakładka „Układ” */
  duplex: DuplexKind;
  nup: PrintSettings["nup"];
  nupOrder: PrintSettings["nupOrder"];
  nupBorder: boolean;
  reverse: boolean;
  /* zakładka „Jakość” */
  dpi: number;
  color: ColorMode;
  saveToner: boolean;
  /* zakładka „Znak wodny” */
  wmOn: boolean;
  wmText: string;
  wmSize: number;
  wmOpacity: number;
  wmAngle: number;
  wmColor: string;
  /* okno „Zaawansowane” */
  negative: boolean;
  mirror: boolean;
  brightness: number;
  contrast: number;
  pageInfo: boolean;
  cropMarks: boolean;
}

export const defaultProps: PrinterProps = {
  orient: "auto",
  paper: "auto",
  source: "Auto",
  mediaType: "Zwykły papier",
  zoomAuto: true,
  zoom: 100,
  copies: 1,
  collate: true,
  duplex: "off",
  nup: 1,
  nupOrder: "h",
  nupBorder: false,
  reverse: false,
  dpi: 300,
  color: "bw",
  saveToner: false,
  wmOn: false,
  wmText: "POUFNE",
  wmSize: 18,
  wmOpacity: 20,
  wmAngle: 45,
  wmColor: "#888888",
  negative: false,
  mirror: false,
  brightness: 100,
  contrast: 100,
  pageInfo: false,
  cropMarks: false,
};

export const SOURCES = ["Auto", "Kaseta 1", "Kaseta 2", "Kaseta 3", "Podajnik ręczny"];
export const MEDIA_TYPES = ["Zwykły papier", "Papier z recyklingu", "Gruby papier", "Papier firmowy", "Folia", "Papier fotograficzny", "Koperta"];
export const DPI_LIST = [150, 200, 300, 600, 1200];

const key = (printer: string) => `pdfcraft.printerProps.v1.${printer || "_system"}`;

export function loadProps(printer: string): PrinterProps | null {
  try {
    const raw = localStorage.getItem(key(printer));
    return raw ? { ...defaultProps, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}
export function saveProps(printer: string, p: PrinterProps) {
  try {
    localStorage.setItem(key(printer), JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
export function resetProps(printer: string) {
  try {
    localStorage.removeItem(key(printer));
  } catch {
    /* ignore */
  }
}

/** odczyt bieżących ustawień wydruku jako właściwości (wartości wspólne z oknem Drukuj) + zapisane dodatki drukarki */
export function propsFromSettings(s: PrintSettings, saved: PrinterProps | null): PrinterProps {
  const base = saved ?? defaultProps;
  return {
    ...base,
    orient: s.orient,
    paper: s.autoPaper ? "auto" : s.paper,
    zoomAuto: s.fit !== "custom",
    zoom: s.customScale,
    copies: s.copies,
    collate: s.collate,
    duplex: s.sides === "simplex" ? "off" : base.duplex === "off" ? "long" : base.duplex,
    nup: s.nup,
    nupOrder: s.nupOrder,
    nupBorder: s.nupBorder,
    reverse: s.reverse,
    dpi: s.dpi,
    color: s.color,
    saveToner: s.saveToner,
  };
}

/** przeniesienie właściwości do ustawień okna Drukuj */
export function applyProps(s: PrintSettings, p: PrinterProps): PrintSettings {
  const paperOk = p.paper !== "auto" && p.paper in PAPERS;
  return {
    ...s,
    orient: p.orient,
    autoPaper: !paperOk,
    paper: paperOk ? (p.paper as PaperId) : s.paper,
    fit: p.zoomAuto ? (s.fit === "custom" ? "shrink" : s.fit) : "custom",
    customScale: Math.min(400, Math.max(10, p.zoom || 100)),
    copies: Math.min(99, Math.max(1, Math.round(p.copies || 1))),
    collate: p.collate,
    sides: p.duplex === "off" ? "simplex" : s.sides === "simplex" ? "duplex" : s.sides,
    nup: p.nup,
    nupOrder: p.nupOrder,
    nupBorder: p.nupBorder,
    reverse: p.reverse,
    dpi: p.dpi,
    color: p.color,
    saveToner: p.saveToner,
  };
}

/** czy trzeba przetworzyć gotowy arkusz (znak wodny, negatyw, lustro…) */
export function needsPost(p: PrinterProps): boolean {
  return (
    (p.wmOn && p.wmText.trim() !== "") ||
    p.negative ||
    p.mirror ||
    p.brightness !== 100 ||
    p.contrast !== 100 ||
    p.pageInfo ||
    p.cropMarks
  );
}

/** nakłada na gotowy arkusz (bitmapę) znak wodny, znaczniki, negatyw, lustro, jasność i kontrast */
export async function postProcess(blob: Blob, p: PrinterProps, ctxInfo: { title: string; hwMm: number; dpi: number }): Promise<Blob> {
  if (!needsPost(p)) return blob;
  const bmp = await createImageBitmap(blob);
  const W = bmp.width;
  const H = bmp.height;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return blob;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.save();
  if (p.mirror) {
    g.translate(W, 0);
    g.scale(-1, 1);
  }
  const f: string[] = [];
  if (p.brightness !== 100) f.push(`brightness(${p.brightness}%)`);
  if (p.contrast !== 100) f.push(`contrast(${p.contrast}%)`);
  if (p.negative) f.push("invert(1)");
  if (f.length) g.filter = f.join(" ");
  g.drawImage(bmp, 0, 0);
  g.restore();
  g.filter = "none";
  bmp.close();

  if (p.wmOn && p.wmText.trim()) {
    g.save();
    g.globalAlpha = Math.min(1, Math.max(0.02, p.wmOpacity / 100));
    g.fillStyle = p.wmColor;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const size = (Math.min(W, H) * p.wmSize) / 100;
    g.font = `bold ${size}px Arial, Helvetica, sans-serif`;
    g.translate(W / 2, H / 2);
    g.rotate((-p.wmAngle * Math.PI) / 180);
    // tekst nie może wyjść poza arkusz
    const tw = g.measureText(p.wmText).width;
    const maxW = Math.hypot(W, H) * 0.92;
    if (tw > maxW) g.font = `bold ${(size * maxW) / tw}px Arial, Helvetica, sans-serif`;
    g.fillText(p.wmText, 0, 0);
    g.restore();
  }

  // mm → piksele przy rzeczywistej rozdzielczości arkusza
  const D = ctxInfo.dpi || p.dpi;
  const px = (mm: number) => (mm * D) / 25.4;
  if (p.cropMarks) {
    const inset = Math.max(ctxInfo.hwMm, 3) * (D / 25.4);
    const len = px(5);
    g.save();
    g.strokeStyle = "#000";
    g.lineWidth = Math.max(1, D / 300);
    g.beginPath();
    for (const [x, y, dx, dy] of [
      [inset, inset, 1, 1],
      [W - inset, inset, -1, 1],
      [inset, H - inset, 1, -1],
      [W - inset, H - inset, -1, -1],
    ] as const) {
      g.moveTo(x, y);
      g.lineTo(x + dx * len, y);
      g.moveTo(x, y);
      g.lineTo(x, y + dy * len);
    }
    g.stroke();
    g.restore();
  }
  if (p.pageInfo) {
    g.save();
    g.fillStyle = "#000";
    g.font = `${px(2.6)}px Arial, Helvetica, sans-serif`;
    g.textBaseline = "alphabetic";
    g.fillText(`${ctxInfo.title} · ${new Date().toLocaleString("pl-PL")} · PdfCraft`, Math.max(ctxInfo.hwMm, 3) * (D / 25.4) + px(7), H - Math.max(ctxInfo.hwMm, 3) * (D / 25.4) + px(1.5));
    g.restore();
  }

  const type = blob.type === "image/png" ? "image/png" : "image/jpeg";
  const out = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.98));
  c.width = c.height = 0;
  return out ?? blob;
}
