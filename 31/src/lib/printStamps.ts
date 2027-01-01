/* Wydruk i „drukarka PdfForge PDF”: stemple podpisów cyfrowych.
 * Na ekranie stempel („Podpis jest prawidłowy”, ptaszek, dane podpisującego) jest rysowany przez program NAD stroną – w samym pliku
 * jest tylko oryginalny, prosty wygląd pola („Digitally signed by …”). Dlatego wcześniejszy wydruk i wydruk do PDF zawierał tylko
 * ten oryginał, bez stempla. `buildPrintPdf` robi z dokumentu plik do druku, w którym stempel jest już wstawiony w miejsce
 * standardowego wyglądu pola (podpisy z własnym wyglądem – logo, pieczęć, odręczny – zostają bez zmian). */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, degrees } from "pdf-lib";
import type { DocState } from "./types";
import { buildPdf } from "./export";
import { getSource } from "./pdf";
import { classifyWidget } from "./sigAppearance";
import { hasByteRange } from "./sigMarks";
import { loadTrusted, scanSignatures, type SigReport } from "./signing";
import { loadStamp } from "./stampPrefs";
import { drawStampCanvas } from "./stampCanvas";
import { stampLines } from "../components/SignatureBar";

export interface PrintBuild {
  bytes: Uint8Array;
  /** ile pól podpisu dostało stempel */
  stamps: number;
}

async function stampPng(o: { W: number; H: number; rep: SigReport }): Promise<Uint8Array | null> {
  const k = Math.max(1.5, Math.min(4, 3200 / Math.max(o.W, o.H)));
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.ceil(o.W * k));
  c.height = Math.max(2, Math.ceil(o.H * k));
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  drawStampCanvas(ctx, { px: 0, py: 0, k, W: o.W, H: o.H, status: o.rep.status, prefs: loadStamp(), lines: stampLines(o.rep) });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  c.width = c.height = 0;
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Dokument bez żadnych zmian (jeden plik, ta sama kolejność i obrót, brak edycji, nagłówka, znaku wodnego i podpisów) –
 *  do wydruku wystarczą bajty pliku źródłowego, bez składania całego PDF-a od nowa (dla dużych plików i stron A3 to największa oszczędność czasu). */
function pristineBytes(doc: DocState): Uint8Array | null {
  if (doc.hf.enabled || doc.wm || !doc.pages.length) return null;
  const first = doc.pages[0].src;
  if (!first) return null;
  const src = getSource(first);
  if (!src || src.sizes.length !== doc.pages.length || hasByteRange(src.bytes)) return null;
  for (let i = 0; i < doc.pages.length; i++) {
    const p = doc.pages[i];
    if (p.src !== first || p.index !== i || p.rotation !== 0) return null;
    if (p.texts?.length || p.images?.length || p.links?.length || p.annots?.length || p.fields?.length || p.removedFileAnnots?.length || p.removedImages?.length) return null;
  }
  return src.bytes;
}

const buildCache = new WeakMap<DocState, Promise<PrintBuild>>();

/** PDF dokumentu z wbudowanymi stemplami podpisów (do podglądu wydruku, drukowania i zapisu przez drukarkę PDF).
 *  Wynik jest pamiętany dla danego stanu dokumentu – ponowne otwarcie okna Drukuj bez zmian w pliku jest natychmiastowe. */
export function buildPrintPdf(doc: DocState): Promise<PrintBuild> {
  let p = buildCache.get(doc);
  if (!p) {
    p = buildPrintPdfRaw(doc);
    p.catch(() => buildCache.delete(doc));
    buildCache.set(doc, p);
  }
  return p;
}

async function buildPrintPdfRaw(doc: DocState): Promise<PrintBuild> {
  const quick = pristineBytes(doc);
  if (quick) return { bytes: quick, stamps: 0 };
  const bytes = await buildPdf(doc);
  const reports = new Map<string, SigReport>();
  const trusted = loadTrusted();
  const ids = [...new Set(doc.pages.map((p) => p.src).filter((x): x is string => !!x))];
  for (const id of ids) {
    const s = getSource(id);
    if (!s || !hasByteRange(s.bytes)) continue;
    try {
      for (const r of scanSignatures(s.bytes, trusted)) if (!r.timestamp) reports.set(`${id}:${r.gapStart}`, r);
    } catch {
      /* nieczytelny podpis – drukujemy oryginał */
    }
  }
  if (!reports.size) return { bytes, stamps: 0 };

  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
    const pages = pdf.getPages();
    let stamps = 0;
    for (let i = 0; i < pages.length; i++) {
      const item = doc.pages[i];
      if (!item?.src) continue;
      const page = pages[i];
      const annots = page.node.Annots();
      if (!annots) continue;
      const Rf = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
      for (let j = 0; j < annots.size(); j++) {
        const a = annots.lookupMaybe(j, PDFDict);
        if (!a) continue;
        const ft = (a.get(PDFName.of("FT")) ?? a.lookupMaybe(PDFName.of("Parent"), PDFDict)?.get(PDFName.of("FT"))) as PDFName | undefined;
        if (ft?.toString() !== "/Sig") continue;
        const v = a.lookupMaybe(PDFName.of("V"), PDFDict) ?? a.lookupMaybe(PDFName.of("Parent"), PDFDict)?.lookupMaybe(PDFName.of("V"), PDFDict);
        const br = v?.lookupMaybe(PDFName.of("ByteRange"), PDFArray);
        const rect = a.lookupMaybe(PDFName.of("Rect"), PDFArray);
        if (!br || !rect) continue;
        const rep = reports.get(`${item.src}:${(br.lookup(1) as PDFNumber).asNumber()}`);
        if (!rep) continue;
        const r = [0, 1, 2, 3].map((k) => (rect.lookup(k) as PDFNumber).asNumber());
        const ux0 = Math.min(r[0], r[2]);
        const ux1 = Math.max(r[0], r[2]);
        const uy0 = Math.min(r[1], r[3]);
        const uy1 = Math.max(r[1], r[3]);
        const vertical = Rf === 90 || Rf === 270;
        const W = vertical ? uy1 - uy0 : ux1 - ux0;
        const H = vertical ? ux1 - ux0 : uy1 - uy0;
        if (W <= 3 || H <= 3) continue;
        if (classifyWidget(a) !== "std") continue; // własny wygląd (logo, pieczęć, odręczny) zostaje taki, jaki jest w pliku
        const png = await stampPng({ W, H, rep });
        if (!png) continue;
        const img = await pdf.embedPng(png);
        // lewy dolny róg WIDOCZNEGO prostokąta pola, w układzie strony (przed obrotem)
        const [x, y] = Rf === 90 ? [ux1, uy0] : Rf === 180 ? [ux1, uy1] : Rf === 270 ? [ux0, uy1] : [ux0, uy0];
        a.delete(PDFName.of("AP")); // standardowy wygląd („Digitally signed by…”) nie ma prześwitywać spod stempla
        page.drawImage(img, { x, y, width: W, height: H, rotate: degrees(Rf) });
        stamps++;
      }
    }
    if (!stamps) return { bytes, stamps: 0 };
    return { bytes: await pdf.save({ useObjectStreams: false }), stamps };
  } catch (e) {
    console.warn("Nie udało się wstawić stempli podpisów do wydruku:", e);
    return { bytes, stamps: 0 };
  }
}
