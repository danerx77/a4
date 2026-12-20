// Generator ikony PdfForge (czerwona kartka z zagiętym rogiem, biała litera P, niebieski ołówek).
// Czysty Node.js - bez zadnych zaleznosci. Rysuje wektorowo (supersampling) i zapisuje:
//   desktop/icon-master/icon.png, icon.ico (16-256 px), icon.sha256   <- WZORZEC (jedyna dozwolona ikona)
// Pliki binarne nie trafiaja na GitHub, dlatego check-icon.mjs wola ten generator, gdy wzorca brakuje.
// Wynik jest deterministyczny (ta sama suma SHA-256 za kazdym razem).
import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

const rrect = (x, y, x0, y0, x1, y1, r) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return Math.hypot(x - cx, y - cy) <= r && x >= x0 && x <= x1 && y >= y0 && y <= y1;
};

// Ołówek: oś od końcówki T do gumki E
const T = [0.5, 0.93];
const E = [0.93, 0.5];
const L = Math.hypot(E[0] - T[0], E[1] - T[1]);
const D = [(E[0] - T[0]) / L, (E[1] - T[1]) / L];
const N = [-D[1], D[0]];
function pencil(x, y, margin) {
  const u = ((x - T[0]) * D[0] + (y - T[1]) * D[1]) / L; // 0..1 wzdłuż osi
  const v = (x - T[0]) * N[0] + (y - T[1]) * N[1]; // przesunięcie w bok
  const half = 0.068;
  const m = margin;
  if (u < -m / L || u > 1 + m / L) return null;
  const uu = u * L;
  const tipLen = 0.13;
  let w = half;
  if (uu < tipLen) w = (half * uu) / tipLen;
  if (Math.abs(v) > w + m) return null;
  if (margin > 0) return [255, 255, 255];
  if (uu < 0.03) return hex("#2b2b2b"); // grafit
  if (uu < tipLen) return hex("#f3c98b"); // drewno
  if (uu < 0.37) return mix(hex("#1f6fe0"), hex("#3a8bff"), v > 0 ? 0.55 : 0); // korpus
  if (uu < 0.395) return hex("#c9ced6"); // metal
  return hex("#f08aa0"); // gumka
}

function sample(x, y) {
  // zwraca [r,g,b,a] 0..255 dla punktu 0..1
  // tło: biały zaokrąglony kwadrat (jak oryginał)
  let c = null;
  if (rrect(x, y, 0.02, 0.02, 0.98, 0.98, 0.2)) c = [255, 255, 255, 255];
  else return [0, 0, 0, 0];

  const fx0 = 0.17;
  const fx1 = 0.83;
  const fy0 = 0.06;
  const fy1 = 0.94;
  const f = 0.22;
  if (rrect(x, y, fx0, fy0, fx1, fy1, 0.06)) {
    const cut = x - fx1 + f > y - fy0 && x > fx1 - f && y < fy0 + f; // przeciwprostokątna: x - y > fx1 - f - fy0
    const outside = x - y > fx1 - f - fy0 && y < fy0 + f && x > fx1 - f;
    if (outside) {
      // trójkąt wycięty – zostaje tło, ale odgięty róg rysujemy niżej
    } else {
      const t = (y - fy0) / (fy1 - fy0);
      c = [...mix(hex("#e53935"), hex("#c62828"), t), 255];
    }
    void cut;
  }
  // odgięty róg (jaśniejszy trójkąt)
  if (x > 0.83 - 0.22 && y < 0.06 + 0.22 && x - y <= 0.83 - 0.22 - 0.06 && rrect(x, y, 0.61, 0.06, 0.83, 0.28, 0.0) && x - y > 0.83 - 0.22 - 0.06 - 0.22) {
    c = [...hex("#ff9e97"), 255];
  }
  // litera P
  const stem = x >= 0.34 && x <= 0.435 && y >= 0.29 && y <= 0.74;
  const d = Math.hypot((x - 0.5) / 1.0, (y - 0.435) / 1.0);
  const bowl = x >= 0.42 && d <= 0.148 && d >= 0.066;
  const topbar = x >= 0.34 && x <= 0.5 && y >= 0.29 && y <= 0.34;
  const midbar = x >= 0.34 && x <= 0.5 && y >= 0.53 && y <= 0.58;
  if (stem || bowl || topbar || midbar) c = [255, 255, 255, 255];
  // ołówek (z białym obrysem)
  const pe = pencil(x, y, 0.016);
  if (pe) c = [...pe, 255];
  const p = pencil(x, y, 0);
  if (p) c = [...p, 255];
  return c;
}

function render(size) {
  const ss = size >= 128 ? 4 : 6;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const s = sample((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          r += s[0] * s[3];
          g += s[1] * s[3];
          b += s[2] * s[3];
          a += s[3];
        }
      }
      const o = (py * size + px) * 4;
      const n = ss * ss;
      buf[o] = a ? Math.round(r / a) : 0;
      buf[o + 1] = a ? Math.round(g / a) : 0;
      buf[o + 2] = a ? Math.round(b / a) : 0;
      buf[o + 3] = Math.round(a / n);
    }
  }
  return buf;
}

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size) {
  const raw = render(size);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0;
    raw.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function ico(sizes) {
  const imgs = sizes.map((s) => ({ s, data: png(s) }));
  const head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(imgs.length, 4);
  let offset = 6 + 16 * imgs.length;
  const dir = [];
  for (const im of imgs) {
    const e = Buffer.alloc(16);
    e[0] = im.s >= 256 ? 0 : im.s;
    e[1] = im.s >= 256 ? 0 : im.s;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(im.data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += im.data.length;
    dir.push(e);
  }
  return Buffer.concat([head, ...dir, ...imgs.map((i) => i.data)]);
}

/** Zapisuje wzorzec do desktop/icon-master (png 256 + ico + sha256). */
export function writeMaster() {
  const master = path.join(root, "desktop", "icon-master");
  fs.mkdirSync(master, { recursive: true });
  const p = png(256);
  const i = ico([16, 24, 32, 48, 64, 128, 256]);
  fs.writeFileSync(path.join(master, "icon.png"), p);
  fs.writeFileSync(path.join(master, "icon.ico"), i);
  const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
  fs.writeFileSync(path.join(master, "icon.sha256"), `${sha(i)}  icon.ico\n${sha(p)}  icon.png\n`);
  return master;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log("[ikona] wygenerowano wzorzec:", writeMaster());
}
