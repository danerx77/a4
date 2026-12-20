import { PDFArray, PDFDict, PDFName, PDFNumber, PDFStream } from "pdf-lib";

/**
 * Jak wygląda pole podpisu w pliku:
 *  - "adobe"  – standardowy, warstwowy wygląd Acrobata (FRM → n0 … n4) zawierający TYLKO tekst: to ten typ, który w Adobe
 *               ma żółte „?” / „Signature Not Verified”. Tylko takie pole zastępujemy własnym stemplem statusu.
 *  - "custom" – wygląd własny: obraz, logo, pieczęć (Podpis zaufany, Szafir, eDO App, podpis odręczny, Alior…).
 *               Pokazujemy go BEZ ZMIAN, bez nakładania stempla.
 *  - "none"   – podpis niewidoczny albo pole bez wyglądu: nic nie rysujemy (informuje tylko pasek podpisów).
 */
export type SigLook = "adobe" | "custom" | "none";

const get = (d: PDFDict, k: string) => d.get(PDFName.of(k));

function xobjects(res: unknown): PDFDict | undefined {
  if (!(res instanceof PDFDict)) return undefined;
  return res.lookupMaybe(PDFName.of("XObject"), PDFDict);
}

function resourcesOf(form: PDFStream): PDFDict | undefined {
  return form.dict.lookupMaybe(PDFName.of("Resources"), PDFDict);
}

interface Scan {
  images: number;
  layered: boolean;
  forms: number;
}

function scanForm(form: PDFStream, depth: number, out: Scan) {
  if (depth > 5) return;
  const xo = xobjects(resourcesOf(form));
  if (!xo) return;
  const names = xo.keys().map((k) => k.decodeText());
  if (names.includes("n0") && names.includes("n2")) out.layered = true;
  for (const k of xo.keys()) {
    const o = xo.lookup(k);
    if (!(o instanceof PDFStream)) continue;
    const sub = o.dict.get(PDFName.of("Subtype"))?.toString();
    if (sub === "/Image") out.images++;
    else if (sub === "/Form") {
      out.forms++;
      scanForm(o, depth + 1, out);
    }
  }
}

/** Classifies the widget of a signature field (see `SigLook`). */
export function classifyWidget(widget: PDFDict): SigLook {
  try {
    const rect = widget.lookupMaybe(PDFName.of("Rect"), PDFArray);
    if (rect) {
      const r = [0, 1, 2, 3].map((i) => (rect.lookup(i) instanceof PDFNumber ? (rect.lookup(i) as PDFNumber).asNumber() : 0));
      if (Math.abs(r[2] - r[0]) <= 3 || Math.abs(r[3] - r[1]) <= 3) return "none";
    } else return "none";
    const flags = widget.lookupMaybe(PDFName.of("F"), PDFNumber)?.asNumber() ?? 0;
    if (flags & 2 || flags & 32) return "none"; // Hidden / NoView
    const ap = widget.lookupMaybe(PDFName.of("AP"), PDFDict);
    if (!ap) return "none";
    let n = ap.lookup(PDFName.of("N"));
    if (n instanceof PDFDict && !(n instanceof PDFStream)) {
      // a dictionary of states – take the first stream
      const first = n.keys().map((k) => (n as PDFDict).lookup(k)).find((v) => v instanceof PDFStream);
      n = first;
    }
    if (!(n instanceof PDFStream)) return "none";
    const sc: Scan = { images: 0, layered: false, forms: 0 };
    scanForm(n, 0, sc);
    if (get(n.dict, "Subtype")?.toString() === "/Image") sc.images++;
    return sc.layered && sc.images === 0 ? "adobe" : "custom";
  } catch {
    return "custom";
  }
}
