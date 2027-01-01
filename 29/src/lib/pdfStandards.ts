/* Standardy PDF: kontrola zgodności i konwersja do PDF/A (1b, 2b, 3b) oraz PDF/X (1a, 3, 4).
 *
 * Co robi konwersja (lokalnie, pdf-lib): metadane XMP z identyfikatorem standardu, profil sRGB ICC + OutputIntent,
 * identyfikator pliku (/ID), daty w Info zgodne z XMP, usunięcie JavaScript / akcji dodatkowych / (A-1, A-2, X) załączników,
 * usunięcie przezroczystości tam, gdzie standard jej zabrania (A-1, X-1a, X-3), TrimBox / BleedBox (X), Trapped (X),
 * nagłówek wersji PDF (1.4 / 1.3) i zapis bez strumieni obiektów.
 * Czego NIE potrafi: osadzić brakujących czcionek, przeliczyć RGB na CMYK (X-1a), naprawić uszkodzonej struktury.
 * Takie problemy są wymieniane w raporcie – pełną zgodność zawsze potwierdź walidatorem (veraPDF, Preflight). */
import { XMP_NS_META, XMP_NS_PDF, XMP_NS_PDFX, XMP_NS_XAP } from "./vendorNames";
import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFStream, PDFString, decodePDFRawStream, type PDFObject } from "pdf-lib";

export type StdId = "pdfa1b" | "pdfa2b" | "pdfa3b" | "pdfx1a" | "pdfx3" | "pdfx4";

export interface StdInfo {
  id: StdId;
  family: "A" | "X";
  label: string;
  /** PDF/A: część; PDF/X: wartość GTS_PDFXVersion */
  part: number;
  conformance: string;
  xVersion: string;
  header: string;
  transparency: boolean;
  attachments: boolean;
  desc: string;
}

export const STANDARDS: StdInfo[] = [
  { id: "pdfa1b", family: "A", label: "PDF/A-1b", part: 1, conformance: "B", xVersion: "", header: "1.4", transparency: false, attachments: false, desc: "Archiwizacja długoterminowa (ISO 19005-1, PDF 1.4). Bez przezroczystości i załączników." },
  { id: "pdfa2b", family: "A", label: "PDF/A-2b", part: 2, conformance: "B", xVersion: "", header: "1.7", transparency: true, attachments: false, desc: "Archiwizacja (ISO 19005-2, PDF 1.7) – dopuszcza przezroczystość i warstwy." },
  { id: "pdfa3b", family: "A", label: "PDF/A-3b", part: 3, conformance: "B", xVersion: "", header: "1.7", transparency: true, attachments: true, desc: "Jak PDF/A-2b, ale pozwala na dowolne załączniki (np. faktury XML, ZUGFeRD)." },
  { id: "pdfx1a", family: "X", label: "PDF/X-1a:2001", part: 1, conformance: "", xVersion: "PDF/X-1a:2001", header: "1.3", transparency: false, attachments: false, desc: "Druk offsetowy – tylko CMYK / kolory dodatkowe, osadzone czcionki, bez przezroczystości." },
  { id: "pdfx3", family: "X", label: "PDF/X-3:2002", part: 3, conformance: "", xVersion: "PDF/X-3:2002", header: "1.3", transparency: false, attachments: false, desc: "Druk z zarządzaniem kolorem (profile ICC), bez przezroczystości." },
  { id: "pdfx4", family: "X", label: "PDF/X-4", part: 4, conformance: "", xVersion: "PDF/X-4", header: "1.6", transparency: true, attachments: false, desc: "Nowoczesny druk – przezroczystość i warstwy dozwolone, kolory ICC." },
];
export const stdById = (id: StdId) => STANDARDS.find((s) => s.id === id)!;

export interface Check {
  level: "ok" | "warn" | "fail";
  text: string;
}

const N = PDFName.of;
const dec = (b: Uint8Array) => new TextDecoder("utf-8").decode(b);

function streamText(obj: PDFObject | undefined): string {
  try {
    if (obj instanceof PDFRawStream) return dec(decodePDFRawStream(obj).decode());
    if (obj instanceof PDFStream) return dec(obj.getContents());
  } catch {
    /* ignore */
  }
  return "";
}

function allDicts(doc: PDFDocument): PDFDict[] {
  const out: PDFDict[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict) out.push(obj);
    else if (obj instanceof PDFStream) out.push(obj.dict);
  }
  return out;
}

const nameOf = (d: PDFDict, k: string) => (d.lookup(N(k)) as PDFName | undefined)?.toString() ?? "";

function fontStats(doc: PDFDocument) {
  const missing: string[] = [];
  let total = 0;
  const embeddedIn = (d: PDFDict | undefined) => {
    const fd = d?.lookupMaybe(N("FontDescriptor"), PDFDict);
    return !!fd && (fd.has(N("FontFile")) || fd.has(N("FontFile2")) || fd.has(N("FontFile3")));
  };
  for (const d of allDicts(doc)) {
    if (nameOf(d, "Type") !== "/Font") continue;
    const st = nameOf(d, "Subtype");
    if (!["/Type1", "/TrueType", "/MMType1", "/Type0"].includes(st)) continue;
    total++;
    let ok = false;
    if (st === "/Type0") {
      const arr = d.lookupMaybe(N("DescendantFonts"), PDFArray);
      const d0 = arr?.lookupMaybe(0, PDFDict);
      ok = embeddedIn(d0);
    } else ok = embeddedIn(d);
    if (!ok) missing.push((nameOf(d, "BaseFont") || "(bez nazwy)").replace(/^\//, ""));
  }
  return { total, missing: [...new Set(missing)] };
}

function usesTransparency(doc: PDFDocument): number {
  let n = 0;
  for (const d of allDicts(doc)) {
    const ca = d.lookup(N("ca"));
    const CA = d.lookup(N("CA"));
    if ((ca instanceof PDFNumber && ca.asNumber() < 1) || (CA instanceof PDFNumber && CA.asNumber() < 1)) n++;
    const sm = d.lookup(N("SMask"));
    if (sm && !(sm instanceof PDFName && sm.toString() === "/None") && (sm instanceof PDFDict || sm instanceof PDFStream) && nameOf(d, "Type") === "/ExtGState") n++;
    const bm = d.lookup(N("BM"));
    if (bm instanceof PDFName && bm.toString() !== "/Normal" && bm.toString() !== "/Compatible") n++;
  }
  return n;
}

function jsCount(doc: PDFDocument): number {
  let n = 0;
  for (const d of allDicts(doc)) if (nameOf(d, "S") === "/JavaScript") n++;
  const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
  if (names?.has(N("JavaScript"))) n++;
  return n;
}

function pageBoxes(doc: PDFDocument): { pages: number; withBox: number } {
  const pages = doc.getPages();
  let withBox = 0;
  for (const p of pages) if (p.node.has(N("TrimBox")) || p.node.has(N("ArtBox"))) withBox++;
  return { pages: pages.length, withBox };
}

const attachCount = (doc: PDFDocument) => {
  const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
  return names?.has(N("EmbeddedFiles")) ? 1 : 0;
};

function xmpOf(doc: PDFDocument): string {
  return streamText(doc.catalog.lookup(N("Metadata")));
}

/** Rozpoznaje deklarowany standard (z XMP / Info) i sprawdza zgodność z wybranym standardem. */
export async function inspectPdf(bytes: Uint8Array, std: StdId): Promise<{ declared: string; checks: Check[] }> {
  const s = stdById(std);
  const checks: Check[] = [];
  const add = (level: Check["level"], text: string) => checks.push({ level, text });
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (e) {
    throw new Error("Nie można odczytać pliku: " + (e as Error).message);
  }
  const xmp = xmpOf(doc);
  const part = xmp.match(/pdfaid:part(?:>|="?)\s*(\d)/)?.[1];
  const conf = xmp.match(/pdfaid:conformance(?:>|="?)\s*([AB-U])/i)?.[1];
  const xv = xmp.match(/GTS_PDFXVersion(?:>|="?)\s*([^<"]+)/)?.[1];
  const info = doc.context.trailerInfo.Info ? doc.context.lookup(doc.context.trailerInfo.Info, PDFDict) : undefined;
  const infoX = (info?.lookup(N("GTS_PDFXVersion")) as PDFString | undefined)?.decodeText?.();
  const declared = [part ? `PDF/A-${part}${(conf ?? "").toLowerCase()}` : "", xv || infoX ? String(xv || infoX).trim() : ""].filter(Boolean).join(", ") || "brak deklaracji standardu";

  if (doc.context.trailerInfo.Encrypt) add("fail", "Plik jest zaszyfrowany – standard tego zabrania.");
  else add("ok", "Brak szyfrowania.");

  const fonts = fontStats(doc);
  if (fonts.missing.length) add("fail", `Czcionki nieosadzone (${fonts.missing.length} z ${fonts.total}): ${fonts.missing.slice(0, 5).join(", ")}${fonts.missing.length > 5 ? "…" : ""}. Konwersja tego nie naprawi – osadź czcionki w programie źródłowym.`);
  else add("ok", fonts.total ? `Wszystkie czcionki są osadzone (${fonts.total}).` : "Dokument nie używa czcionek.");

  const js = jsCount(doc);
  if (js) add("fail", `Znaleziono JavaScript / akcje (${js}) – zostaną usunięte przy konwersji.`);
  else add("ok", "Brak JavaScript.");

  const tr = usesTransparency(doc);
  if (!s.transparency) {
    if (tr) add("fail", `Przezroczystość (${tr} miejsc) – niedozwolona w ${s.label}; konwersja ją usunie (wygląd półprzezroczystych elementów się zmieni).`);
    else add("ok", "Brak przezroczystości.");
  } else add("ok", tr ? "Przezroczystość jest dozwolona w tym standardzie." : "Brak przezroczystości.");

  if (attachCount(doc) && !s.attachments) add("fail", "Plik ma załączniki – niedozwolone w tym standardzie (zostaną usunięte przy konwersji).");
  else if (attachCount(doc)) add("ok", "Załączniki są dozwolone (PDF/A-3).");

  const oi = doc.catalog.lookupMaybe(N("OutputIntents"), PDFArray);
  const want = s.family === "A" ? "/GTS_PDFA1" : "/GTS_PDFX";
  const hasOi = !!oi && Array.from({ length: oi.size() }).some((_, i) => nameOf(oi.lookup(i, PDFDict), "S") === want);
  if (hasOi) add("ok", "Jest OutputIntent z profilem kolorów.");
  else add("fail", "Brak OutputIntent (profil kolorów) – konwersja doda profil sRGB.");

  if (!xmp) add("fail", "Brak metadanych XMP – konwersja je doda.");
  else if (s.family === "A") {
    if (part === String(s.part) && conf?.toUpperCase() === s.conformance) add("ok", `Metadane XMP deklarują ${s.label}.`);
    else add("fail", `Metadane XMP nie deklarują ${s.label} (obecnie: ${declared}).`);
  } else if ((xv || infoX || "").toString().includes(s.xVersion.split(":")[0])) add("ok", `Dokument deklaruje ${s.xVersion}.`);
  else add("fail", `Brak deklaracji ${s.xVersion} (obecnie: ${declared}).`);

  if (!doc.context.trailerInfo.ID) add("warn", "Brak identyfikatora pliku (/ID) – konwersja go doda.");

  const head = dec(bytes.slice(0, 8));
  const ver = parseFloat(head.replace("%PDF-", "")) || 0;
  if (ver > parseFloat(s.header) + 0.001 && !s.transparency) add("warn", `Nagłówek wersji ${head.replace("%PDF-", "")} – ${s.label} wymaga ${s.header}; konwersja go zmieni.`);

  if (s.family === "X") {
    const b = pageBoxes(doc);
    if (b.withBox < b.pages) add("fail", `TrimBox / ArtBox jest tylko na ${b.withBox} z ${b.pages} stron – konwersja ustawi TrimBox = MediaBox.`);
    else add("ok", "Wszystkie strony mają TrimBox / ArtBox.");
    const trapped = info?.lookup(N("Trapped"));
    if (!trapped) add("fail", "Brak klucza Trapped w Info – konwersja ustawi Trapped = False.");
    if (s.id === "pdfx1a") add("warn", "PDF/X-1a wymaga wyłącznie CMYK / kolorów dodatkowych. Program NIE przelicza kolorów RGB na CMYK – zrób to w programie DTP albo w RIP-ie.");
  }
  if (s.family === "A") add("warn", "Strukturę i profile kolorów w pełni potwierdza dopiero walidator (veraPDF / Preflight).");
  return { declared, checks };
}

/* ---------------- profil sRGB ICC (generowany programowo, ~1 kB) ---------------- */

function s15(n: number): number {
  return Math.round(n * 65536) | 0;
}

export function srgbProfile(): Uint8Array {
  const tags: { sig: string; data: Uint8Array }[] = [];
  const w32 = (v: DataView, o: number, n: number) => v.setUint32(o, n >>> 0, false);
  const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));
  const desc = "sRGB IEC61966-2.1";
  {
    const b = new Uint8Array(12 + desc.length + 1 + 4 + 4 + 2 + 1 + 67);
    const v = new DataView(b.buffer);
    b.set(ascii("desc"), 0);
    w32(v, 8, desc.length + 1);
    b.set(ascii(desc), 12);
    tags.push({ sig: "desc", data: b });
  }
  {
    const t = "Public Domain";
    const b = new Uint8Array(8 + t.length + 1);
    b.set(ascii("text"), 0);
    b.set(ascii(t), 8);
    tags.push({ sig: "cprt", data: b });
  }
  const xyz = (x: number, y: number, z: number) => {
    const b = new Uint8Array(20);
    const v = new DataView(b.buffer);
    b.set(ascii("XYZ "), 0);
    w32(v, 8, s15(x));
    w32(v, 12, s15(y));
    w32(v, 16, s15(z));
    return b;
  };
  tags.push({ sig: "wtpt", data: xyz(0.9642, 1.0, 0.8249) });
  tags.push({ sig: "rXYZ", data: xyz(0.4360747, 0.2225045, 0.0139322) });
  tags.push({ sig: "gXYZ", data: xyz(0.3850649, 0.7168786, 0.0971045) });
  tags.push({ sig: "bXYZ", data: xyz(0.1430804, 0.0606169, 0.7141733) });
  const curve = new Uint8Array(12 + 256 * 2);
  {
    const v = new DataView(curve.buffer);
    curve.set(ascii("curv"), 0);
    w32(v, 8, 256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      const lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      v.setUint16(12 + i * 2, Math.round(lin * 65535), false);
    }
  }
  for (const s of ["rTRC", "gTRC", "bTRC"]) tags.push({ sig: s, data: curve });

  // układ: nagłówek 128 B + tablica tagów + dane (wyrównane do 4 B; identyczne dane TRC współdzielą offset)
  const table = 4 + tags.length * 12;
  let off = 128 + table;
  const place: { off: number; len: number }[] = [];
  const seen = new Map<Uint8Array, { off: number; len: number }>();
  for (const t of tags) {
    const prev = seen.get(t.data);
    if (prev) {
      place.push(prev);
      continue;
    }
    const p = { off, len: t.data.length };
    place.push(p);
    seen.set(t.data, p);
    off += (t.data.length + 3) & ~3;
  }
  const out = new Uint8Array(off);
  const v = new DataView(out.buffer);
  w32(v, 0, off);
  w32(v, 8, 0x02100000); // v2.1
  out.set(ascii("mntr"), 12);
  out.set(ascii("RGB "), 16);
  out.set(ascii("XYZ "), 20);
  v.setUint16(24, 2015, false);
  v.setUint16(26, 1, false);
  v.setUint16(28, 1, false);
  out.set(ascii("acsp"), 36);
  w32(v, 68, s15(0.9642));
  w32(v, 72, s15(1.0));
  w32(v, 76, s15(0.8249));
  w32(v, 128, tags.length);
  tags.forEach((t, i) => {
    const o = 132 + i * 12;
    out.set(ascii(t.sig), o);
    w32(v, o + 4, place[i].off);
    w32(v, o + 8, place[i].len);
  });
  const written = new Set<number>();
  tags.forEach((t, i) => {
    if (written.has(place[i].off)) return;
    written.add(place[i].off);
    out.set(t.data, place[i].off);
  });
  return out;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function buildXmp(s: StdInfo, title: string, author: string, producer: string, iso: string): string {
  const id =
    s.family === "A"
      ? `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>${s.part}</pdfaid:part><pdfaid:conformance>${s.conformance}</pdfaid:conformance></rdf:Description>`
      : s.id === "pdfx4"
        ? `<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/"><pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion></rdf:Description>`
        : `<rdf:Description rdf:about="" xmlns:pdfx="${XMP_NS_PDFX}"><pdfx:GTS_PDFXVersion>${s.xVersion}</pdfx:GTS_PDFXVersion><pdfx:GTS_PDFXConformance>${s.id === "pdfx1a" ? "PDF/X-1a:2001" : "PDF/X-3:2002"}</pdfx:GTS_PDFXConformance></rdf:Description>`;
  return (
    `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="${XMP_NS_META}"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(title)}</rdf:li></rdf:Alt></dc:title>${author ? `<dc:creator><rdf:Seq><rdf:li>${xml(author)}</rdf:li></rdf:Seq></dc:creator>` : ""}</rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:pdf="${XMP_NS_PDF}"><pdf:Producer>${xml(producer)}</pdf:Producer></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:xmp="${XMP_NS_XAP}"><xmp:CreatorTool>${xml(producer)}</xmp:CreatorTool><xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate></rdf:Description>` +
    id +
    `</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>`
  );
}

/** Konwertuje plik do wybranego standardu. Zwraca nowe bajty oraz listę wykonanych zmian. */
export async function convertToStandard(bytes: Uint8Array, std: StdId, opts: { title?: string; author?: string } = {}): Promise<{ bytes: Uint8Array; done: string[] }> {
  const s = stdById(std);
  const done: string[] = [];
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const ctx = doc.context;
  const now = new Date();
  const iso = now.toISOString().replace(/\.\d+Z$/, "Z");
  const producer = "PdfForge 20";
  const title = (opts.title || doc.getTitle() || "Dokument").trim();
  const author = (opts.author ?? doc.getAuthor() ?? "").trim();

  // JavaScript i akcje dodatkowe
  let removed = 0;
  for (const d of allDicts(doc)) {
    if (d.has(N("AA"))) {
      d.delete(N("AA"));
      removed++;
    }
    const a = d.lookup(N("A"));
    if (a instanceof PDFDict && nameOf(a, "S") === "/JavaScript") {
      d.delete(N("A"));
      removed++;
    }
  }
  const open = doc.catalog.lookup(N("OpenAction"));
  if (open instanceof PDFDict && nameOf(open, "S") === "/JavaScript") {
    doc.catalog.delete(N("OpenAction"));
    removed++;
  }
  const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
  if (names?.has(N("JavaScript"))) {
    names.delete(N("JavaScript"));
    removed++;
  }
  if (removed) done.push(`Usunięto JavaScript i akcje dodatkowe (${removed}).`);

  // załączniki
  if (!s.attachments && names?.has(N("EmbeddedFiles"))) {
    names.delete(N("EmbeddedFiles"));
    doc.catalog.delete(N("Collection"));
    done.push("Usunięto załączniki (standard ich nie dopuszcza).");
  }

  // przezroczystość
  if (!s.transparency) {
    let n = 0;
    for (const d of allDicts(doc)) {
      const ca = d.lookup(N("ca"));
      const CA = d.lookup(N("CA"));
      if (ca instanceof PDFNumber && ca.asNumber() < 1) (d.set(N("ca"), PDFNumber.of(1)), n++);
      if (CA instanceof PDFNumber && CA.asNumber() < 1) (d.set(N("CA"), PDFNumber.of(1)), n++);
      if (nameOf(d, "Type") === "/ExtGState" && d.has(N("SMask")) && nameOf(d, "SMask") !== "/None") (d.set(N("SMask"), N("None")), n++);
      const bm = d.lookup(N("BM"));
      if (bm instanceof PDFName && bm.toString() !== "/Normal" && bm.toString() !== "/Compatible") (d.set(N("BM"), N("Normal")), n++);
    }
    if (n) done.push(`Usunięto przezroczystość (${n} ustawień) – półprzezroczyste elementy staną się pełne.`);
  }

  // OutputIntent + profil sRGB
  const icc = srgbProfile();
  const iccRef = ctx.register(ctx.flateStream(icc, { N: PDFNumber.of(3), Alternate: N("DeviceRGB") }));
  const oi = ctx.obj({
    Type: "OutputIntent",
    S: s.family === "A" ? "GTS_PDFA1" : "GTS_PDFX",
    OutputConditionIdentifier: PDFString.of("sRGB IEC61966-2.1"),
    Info: PDFString.of("sRGB IEC61966-2.1"),
    RegistryName: PDFString.of("http://www.color.org"),
    DestOutputProfile: iccRef,
  });
  doc.catalog.set(N("OutputIntents"), ctx.obj([ctx.register(oi)]));
  done.push("Dodano OutputIntent z profilem sRGB IEC61966-2.1 (ICC osadzony w pliku).");

  // Info + XMP
  doc.setTitle(title);
  if (author) doc.setAuthor(author);
  doc.setProducer(producer);
  doc.setCreator(producer);
  const created = doc.getCreationDate() ?? now;
  doc.setCreationDate(created);
  doc.setModificationDate(now);
  const info = (doc as unknown as { getInfoDict(): PDFDict }).getInfoDict();
  if (s.family === "X") {
    info.set(N("GTS_PDFXVersion"), PDFString.of(s.xVersion));
    info.set(N("Trapped"), N("False"));
    if (s.id !== "pdfx4") info.set(N("GTS_PDFXConformance"), PDFString.of(s.xVersion));
    for (const p of doc.getPages()) {
      const mb = p.getMediaBox();
      if (!p.node.has(N("TrimBox"))) p.setTrimBox(mb.x, mb.y, mb.width, mb.height);
      if (!p.node.has(N("BleedBox"))) p.setBleedBox(mb.x, mb.y, mb.width, mb.height);
    }
    done.push("Ustawiono Trapped = False oraz TrimBox / BleedBox (= MediaBox, gdy ich brakowało).");
  }
  const xmp = ctx.stream(buildXmp(s, title, author, producer, iso), { Type: N("Metadata"), Subtype: N("XML") });
  doc.catalog.set(N("Metadata"), ctx.register(xmp));
  done.push(`Zapisano metadane XMP z identyfikatorem ${s.label}.`);

  // identyfikator pliku
  const rnd = () => PDFHexString.of(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const id = rnd();
  ctx.trailerInfo.ID = ctx.obj([id, id]);

  // MarkInfo (dokument oznaczony jako zgodny strukturalnie – tylko deklaracja Marked=false)
  if (s.family === "A" && !doc.catalog.has(N("MarkInfo"))) doc.catalog.set(N("MarkInfo"), ctx.obj({ Marked: PDFBool.False }));

  const out = await doc.save({ useObjectStreams: false, updateFieldAppearances: false });
  // nagłówek wersji (ta sama długość, więc przesunięcia xref się nie zmieniają)
  const head = dec(out.slice(0, 8));
  if (/^%PDF-1\.\d$/.test(head) && parseFloat(s.header) < parseFloat(head.slice(5))) {
    const patched = new Uint8Array(out);
    patched.set(Array.from(`%PDF-${s.header}`).map((c) => c.charCodeAt(0)), 0);
    done.push(`Ustawiono nagłówek wersji PDF ${s.header}.`);
    return { bytes: patched, done };
  }
  return { bytes: out, done };
}

