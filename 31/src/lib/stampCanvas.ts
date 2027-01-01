/**
 * Stempel statusu podpisu: wspólna geometria (używa jej komponent `StampView` na ekranie) i rysowanie na canvasie
 * (używa go Migawka / „Zdjęcie”, żeby na zdjęciu był widoczny ten sam stempel, który widać na stronie).
 */
import { layoutStamp, STAMP_BODY_FONT, STAMP_HEAD_FONT, type StampLayout, type StampPrefs } from "./stampPrefs";
import type { SigStatus } from "./signing";

export const HEADING = {
  valid: "Podpis jest prawidłowy",
  unknown: "Poprawność podpisu jest nieznana",
  invalid: "Podpis jest nieprawidłowy",
} as const;

export const EDGE = { valid: "#2f6fd0", unknown: "#d99a00", invalid: "#b5233a" } as const;
export const RING = { valid: "#2a9d8f", unknown: "#e0a100", invalid: "#c0392b" } as const;
export const BADGE_BG = { valid: "#1a9a3a", unknown: "#d99a00", invalid: "#c0392b" } as const;
export const TICK = "M5 56 L23 38 L39 57 L77 5 L96 18 L42 96 Z";
export const SH = 3.6;
export const X_PATH = "M20 20 L80 80 M80 20 L20 80";
export const Q_PATH = "M31 31 C31 10 69 10 69 31 C69 47 50 48 50 64";

export interface StampGeometry {
  showHeading: boolean;
  showText: boolean;
  lay: StampLayout;
  ring: boolean;
  glyph: number;
  gTop: number;
  badge: number;
  bw: number;
  showBadge: boolean;
}

export function stampGeometry(o: { status: SigStatus; W: number; H: number; prefs: StampPrefs; lines: string[] }): StampGeometry {
  const { status, W, H, prefs, lines } = o;
  const showHeading = prefs.heading && H >= 8 && W >= 24;
  const showText = prefs.details && lines.length > 0 && H >= 9 && W >= 28;
  const lay = layoutStamp({ W, H, heading: HEADING[status], lines, showHeading, showText, textScale: prefs.textScale });
  const ring = prefs.icon === "ring";
  const headH = lay.head.length ? lay.textTop : 0;
  const area = Math.max(2, H - (ring && lay.head.length ? Math.min(headH, H * 0.34) * 0.55 : 0));
  const glyph = ring ? Math.max(2, Math.min(area * 0.98, W * 0.62)) : Math.max(2, Math.min(H * 0.84, W * 0.52));
  const gTop = ring ? Math.max(0, H - glyph - lay.pad * 0.3) : Math.max(0, (H - glyph) * 0.65);
  // mała plakietka w LEWYM DOLNYM rogu pola (jak na zrzutach „program 2”): w stylu Pierścień – mały kontur z ptaszkiem
  const badge = ring ? Math.min(Math.max(8, H * 0.2), 22, W * 0.2, H * 0.4) : Math.min(Math.max(10, H * 0.3), 30, W * 0.26, H * 0.45);
  const bw = Math.max(0.5, Math.min(3.5, H / 55));
  const showBadge = prefs.frame && prefs.badge && badge >= 7 && W > badge * 3;
  return { showHeading, showText, lay, ring, glyph, gTop, badge, bw, showBadge };
}

function wrap(ctx: CanvasRenderingContext2D, line: string, w: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of line.split(" ")) {
    const t = cur ? cur + " " + word : word;
    if (cur && ctx.measureText(t).width > w) {
      out.push(cur);
      cur = word;
    } else cur = t;
  }
  out.push(cur);
  return out;
}

function drawGlyph(ctx: CanvasRenderingContext2D, status: SigStatus, ring: boolean) {
  // układ 100 × 100
  if (ring) {
    const c = RING[status];
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (status === "unknown") {
      ctx.lineWidth = 8;
      const t = new Path2D("M50 9 L93 86 L7 86 Z");
      ctx.fillStyle = "rgba(255,236,170,0.3)";
      ctx.fill(t);
      ctx.stroke(t);
      ctx.lineWidth = 9;
      ctx.stroke(new Path2D("M50 38 V61"));
      ctx.beginPath();
      ctx.arc(50, 74, 5, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    } else {
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(50, 50, 43, 0, Math.PI * 2);
      ctx.stroke();
      ctx.stroke(new Path2D(status === "valid" ? "M28 52 L44 68 L73 34" : "M32 32 L68 68 M68 32 L32 68"));
    }
    return;
  }
  const shadow = (fn: () => void) => {
    ctx.save();
    ctx.translate(SH, SH);
    fn();
    ctx.restore();
  };
  ctx.lineJoin = "round";
  if (status === "valid") {
    const p = new Path2D(TICK);
    shadow(() => {
      ctx.fillStyle = "#000";
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2.4;
      ctx.fill(p);
      ctx.stroke(p);
    });
    ctx.fillStyle = "#18b53c";
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2.4;
    ctx.fill(p);
    ctx.stroke(p);
  } else if (status === "invalid") {
    const p = new Path2D(X_PATH);
    ctx.lineCap = "butt";
    shadow(() => {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 19;
      ctx.stroke(p);
    });
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 19;
    ctx.stroke(p);
    ctx.strokeStyle = "#ee2a2f";
    ctx.lineWidth = 14.5;
    ctx.stroke(p);
  } else {
    const q = new Path2D(Q_PATH);
    const dot = (r: number, fill: string) => {
      ctx.beginPath();
      ctx.arc(50, 86, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.lineCap = "butt";
    shadow(() => {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 21;
      ctx.stroke(q);
      dot(10.5, "#000");
    });
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 21;
    ctx.stroke(q);
    dot(10.5, "#000");
    ctx.strokeStyle = "#f7ea4f";
    ctx.lineWidth = 15.5;
    ctx.stroke(q);
    dot(7.6, "#f7ea4f");
  }
}

function drawBadge(ctx: CanvasRenderingContext2D, status: SigStatus, size: number, ring: boolean) {
  const r = size / 2;
  ctx.save();
  ctx.translate(r, r);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const col = ring ? RING[status] : "#fff";
  if (ring) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(0.6, size / 9);
    ctx.stroke();
  } else {
    const bwid = Math.max(0.4, size / 11);
    ctx.fillStyle = BADGE_BG[status];
    ctx.beginPath();
    ctx.arc(0, 0, r - bwid / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = bwid;
    ctx.stroke();
  }
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = Math.max(0.7, size / 8.5);
  const u = r * 0.45;
  if (status === "valid") {
    ctx.beginPath();
    ctx.moveTo(-u, 0);
    ctx.lineTo(-u * 0.3, u * 0.75);
    ctx.lineTo(u, -u * 0.7);
    ctx.stroke();
  } else if (status === "invalid") {
    ctx.beginPath();
    ctx.moveTo(-u * 0.8, -u * 0.8);
    ctx.lineTo(u * 0.8, u * 0.8);
    ctx.moveTo(u * 0.8, -u * 0.8);
    ctx.lineTo(-u * 0.8, u * 0.8);
    ctx.stroke();
  } else {
    ctx.font = `bold ${size * 0.66}px Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, size * 0.04);
  }
  ctx.restore();
}

/**
 * Rysuje stempel na canvasie. (px, py) – lewy górny róg pola w pikselach canvasa, k – pikseli na 1 pt, W × H – rozmiar pola w pt.
 */
export function drawStampCanvas(ctx: CanvasRenderingContext2D, o: { px: number; py: number; k: number; W: number; H: number; status: SigStatus; prefs: StampPrefs; lines: string[] }) {
  const { W, H, status, prefs, lines } = o;
  const g = stampGeometry({ status, W, H, prefs, lines });
  const { pad, hs, ts, textTop, head } = g.lay;
  ctx.save();
  ctx.translate(o.px, o.py);
  ctx.scale(o.k, o.k);
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  if (prefs.frame) {
    ctx.fillStyle = "rgba(222,234,252,0.94)";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = EDGE[status];
    ctx.lineWidth = g.bw * 2; // połowa obrysu jest poza polem (przycięta) – wygląda jak inset
    ctx.strokeRect(0, 0, W, H);
  }
  // warstwa 1: ikona
  ctx.save();
  ctx.globalAlpha = g.ring ? 0.92 : 1;
  ctx.translate((W - g.glyph) / 2, g.gTop);
  ctx.scale(g.glyph / 100, g.glyph / 100);
  drawGlyph(ctx, status, g.ring);
  ctx.restore();
  // warstwa 2: tekst podpisującego
  if (g.showText && ts > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad * 1.5, textTop, W - pad * 3, Math.max(0, H - textTop - pad * 0.5));
    ctx.clip();
    ctx.fillStyle = "#111";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `${ts}px ${STAMP_BODY_FONT}`;
    let y = textTop;
    for (const l of lines) for (const row of wrap(ctx, l, W - pad * 3)) {
      ctx.fillText(row, pad * 1.5, y + ts * 0.6);
      y += ts * 1.2;
    }
    ctx.restore();
  }
  // warstwa 3: nagłówek
  if (head.length) {
    ctx.fillStyle = "#111";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `${hs}px ${STAMP_HEAD_FONT}`;
    head.forEach((l, i) => ctx.fillText(l, pad * 1.5, pad + hs * 1.25 * i + hs * 0.625));
  }
  // plakietka w lewym dolnym rogu
  if (g.showBadge) {
    ctx.save();
    ctx.translate(pad * 1.2, H - pad * 1.2 - g.badge);
    drawBadge(ctx, status, g.badge, g.ring);
    ctx.restore();
  }
  ctx.restore();
}
