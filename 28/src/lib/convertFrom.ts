/* Konwersja PDF → inne formaty (menu Plik → Eksportuj → Word / Excel / PowerPoint / HTML / RTF / XML / CSV / Markdown / JSON / EPUB / PostScript / EPS).
 * Wszystko lokalnie: struktura z `pdfStructure.ts`, pakiety OOXML składane przez JSZip, DOCX przez bibliotekę `docx`.
 * Wynik jest EDYTOWALNY (tekst, nagłówki, listy, tabele), a nie obrazem strony – wyjątki: PPTX w trybie „obraz”, PS / EPS (rastrowe). */
import JSZip from "jszip";
import {
  AlignmentType,
  Document as DocxDocument,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { extractStructure, type Block, type DocStruct, type PageStruct, type ParaBlock, type Run } from "./pdfStructure";
import { renderPagesToImages } from "./tools";

export type ConvFmt = "docx" | "xlsx" | "pptx" | "html" | "rtf" | "xml" | "csv" | "md" | "json" | "epub" | "ps" | "eps";

export interface ConvFormat {
  id: ConvFmt;
  label: string;
  ext: string;
  mime: string;
  group: "Office" | "Tekst i dane" | "E-book i druk";
  desc: string;
}

export const CONV_FORMATS: ConvFormat[] = [
  { id: "docx", label: "Word (.docx)", ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", group: "Office", desc: "Edytowalny dokument: akapity, nagłówki, listy, tabele, pogrubienia; strony zachowują rozmiar." },
  { id: "xlsx", label: "Excel (.xlsx)", ext: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", group: "Office", desc: "Wykryte tabele trafiają do arkuszy (liczby jako liczby); tekst poza tabelami – jako wiersze." },
  { id: "pptx", label: "PowerPoint (.pptx)", ext: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", group: "Office", desc: "Każda strona = slajd. Tryb „tekst”: pola tekstowe w oryginalnych miejscach; tryb „obraz”: zrzut strony." },
  { id: "html", label: "HTML (.html)", ext: "html", mime: "text/html", group: "Tekst i dane", desc: "Samodzielna strona WWW z nagłówkami, listami i tabelami." },
  { id: "rtf", label: "RTF (.rtf)", ext: "rtf", mime: "application/rtf", group: "Tekst i dane", desc: "Rich Text Format – otwiera się w każdym edytorze tekstu (Word, LibreOffice, WordPad)." },
  { id: "xml", label: "XML (.xml)", ext: "xml", mime: "application/xml", group: "Tekst i dane", desc: "Strukturalny XML: strony, nagłówki, akapity, tabele." },
  { id: "csv", label: "CSV (.csv)", ext: "csv", mime: "text/csv", group: "Tekst i dane", desc: "Tabele z dokumentu jako wartości rozdzielane (do Excela, baz danych)." },
  { id: "md", label: "Markdown (.md)", ext: "md", mime: "text/markdown", group: "Tekst i dane", desc: "Nagłówki #, listy, tabele – do notatek i dokumentacji." },
  { id: "json", label: "JSON (.json)", ext: "json", mime: "application/json", group: "Tekst i dane", desc: "Tekst, struktura i współrzędne wierszy – do dalszego przetwarzania." },
  { id: "epub", label: "E-book (.epub)", ext: "epub", mime: "application/epub+zip", group: "E-book i druk", desc: "E-book z jednym rozdziałem na stronę i spisem treści." },
  { id: "ps", label: "PostScript (.ps)", ext: "ps", mime: "application/postscript", group: "E-book i druk", desc: "Wielostronicowy PostScript Level 2 (strony jako obrazy JPEG) – do drukarek i RIP-ów." },
  { id: "eps", label: "EPS (.eps)", ext: "eps", mime: "application/postscript", group: "E-book i druk", desc: "Encapsulated PostScript pierwszej wybranej strony – do DTP." },
];

export interface ConvOptions {
  /** numery stron (1-based) */
  pages: number[];
  /** nazwa bazowa pliku */
  name: string;
  /** DOCX / HTML / RTF: zachowaj podział na strony */
  keepPages: boolean;
  /** PPTX: tekst w oryginalnych miejscach albo zrzut strony */
  pptxMode: "text" | "image";
  /** CSV: separator */
  csvSep: string;
  /** XLSX: arkusz na stronę albo jeden arkusz */
  sheetMode: "page" | "all";
  /** rozdzielczość zrzutów (PPTX obraz, PS, EPS) */
  dpi: number;
  onProgress?: (msg: string) => void;
}

export const DEFAULT_CONV: Omit<ConvOptions, "pages" | "name"> = { keepPages: true, pptxMode: "text", csvSep: ";", sheetMode: "page", dpi: 150 };

export interface ConvResult {
  name: string;
  bytes: Uint8Array;
  mime: string;
  /** krótkie podsumowanie do pokazania użytkownikowi */
  info: string;
}

/* ------------------------------------------------------------------ */
/* wspólne                                                              */
/* ------------------------------------------------------------------ */

const esc = (s: string) =>
  s
    // znaki sterujące niedozwolone w XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const enc = new TextEncoder();
const utf8 = (s: string) => enc.encode(s);
const toBytes = async (z: JSZip) => z.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });

const NS_DECL = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function allBlocks(doc: DocStruct): Block[] {
  return doc.pages.flatMap((p) => p.blocks);
}

function tablesOf(doc: DocStruct): { page: number; rows: string[][] }[] {
  const out: { page: number; rows: string[][] }[] = [];
  for (const p of doc.pages) for (const b of p.blocks) if (b.t === "table") out.push({ page: p.n, rows: b.rows });
  return out;
}

const NUM_CELL = /^[-+−]?\d{1,3}([ \u00a0]\d{3})*([.,]\d+)?%?$|^[-+−]?\d+([.,]\d+)?%?$/;
function parseNum(s: string): number | null {
  const t = s.trim();
  if (!NUM_CELL.test(t) || t.endsWith("%")) return null;
  const n = Number(t.replace(/[ \u00a0]/g, "").replace("−", "-").replace(",", "."));
  return Number.isFinite(n) && Math.abs(n) < 1e15 && !/^0\d/.test(t) ? n : null;
}

const hex6 = "000000";

/* ------------------------------------------------------------------ */
/* DOCX                                                                 */
/* ------------------------------------------------------------------ */

function docxRuns(runs: Run[], forceBold = false, sizeOverride?: number): TextRun[] {
  return runs
    .filter((r) => r.text)
    .map((r) => new TextRun({ text: r.text, bold: forceBold || r.bold, italics: r.italic, size: Math.round((sizeOverride ?? r.size) * 2) || undefined, font: "Arial" }));
}

function docxBlock(b: Block): (Paragraph | Table)[] {
  if (b.t === "table") {
    const cols = Math.max(...b.rows.map((r) => r.length), 1);
    return [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: b.rows.map(
          (r) =>
            new TableRow({
              children: Array.from({ length: cols }, (_, i) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: r[i] ?? "", font: "Arial", size: 20 })] })] })),
            }),
        ),
      }),
      new Paragraph({ children: [] }),
    ];
  }
  const level = b.heading === 1 ? HeadingLevel.HEADING_1 : b.heading === 2 ? HeadingLevel.HEADING_2 : b.heading === 3 ? HeadingLevel.HEADING_3 : undefined;
  const base = { heading: level, alignment: b.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: b.heading ? 120 : 100 } };
  if (b.list === "bullet") return [new Paragraph({ ...base, bullet: { level: 0 }, children: docxRuns(b.runs) })];
  if (b.list === "number") return [new Paragraph({ ...base, numbering: { reference: "pf-num", level: 0 }, children: docxRuns(b.runs.map((r, i) => (i === 0 ? { ...r, text: r.text.replace(/^\(?[0-9a-zA-Z]{1,3}[.)]\s+/, "") } : r))) })];
  return [new Paragraph({ ...base, children: docxRuns(b.runs, b.heading > 0 && b.runs.every((r) => r.bold)) })];
}

async function buildDocx(doc: DocStruct, o: ConvOptions): Promise<Uint8Array> {
  const first = doc.pages[0];
  const margin = 1134; // 2 cm
  const sizeOf = (p: PageStruct) => ({ width: Math.round(p.w * 20), height: Math.round(p.h * 20) });
  const sections = o.keepPages
    ? doc.pages.map((p) => ({
        properties: { page: { size: sizeOf(p), margin: { top: margin, bottom: margin, left: margin, right: margin } } },
        children: (p.blocks.length ? p.blocks : []).flatMap(docxBlock).concat(p.blocks.length ? [] : [new Paragraph({ children: [] })]),
      }))
    : [
        {
          properties: { page: { size: sizeOf(first), margin: { top: margin, bottom: margin, left: margin, right: margin } } },
          children: allBlocks(doc).flatMap(docxBlock),
        },
      ];
  const d = new DocxDocument({
    creator: "PdfForge",
    title: doc.title || o.name,
    description: "Utworzone w PdfForge (konwersja z PDF)",
    numbering: { config: [{ reference: "pf-num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START }] }] },
    sections,
  });
  const blob = await Packer.toBlob(d);
  return new Uint8Array(await blob.arrayBuffer());
}

/* ------------------------------------------------------------------ */
/* XLSX                                                                 */
/* ------------------------------------------------------------------ */

function colName(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sheetXml(rows: string[][], headerRow: boolean): string {
  const width = Math.max(1, ...rows.map((r) => r.length));
  const colW = Array.from({ length: width }, (_, c) => Math.min(60, Math.max(8, ...rows.map((r) => (r[c] ?? "").length)) + 2));
  const body = rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          if (v === "") return "";
          const ref = `${colName(ci)}${ri + 1}`;
          const n = parseNum(v);
          if (n !== null) return `<c r="${ref}"><v>${n}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${headerRow && ri === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols>${colW
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")}</cols><sheetData>${body}</sheetData></worksheet>`;
}

async function buildXlsx(doc: DocStruct, o: ConvOptions): Promise<{ bytes: Uint8Array; info: string }> {
  const sheets: { name: string; rows: string[][] }[] = [];
  if (o.sheetMode === "all") {
    const rows: string[][] = [];
    let tcount = 0;
    for (const t of tablesOf(doc)) {
      if (rows.length) rows.push([]);
      rows.push(...t.rows);
      tcount++;
    }
    if (!tcount) for (const b of allBlocks(doc)) if (b.t === "p") rows.push([b.text]);
    sheets.push({ name: "Dane", rows });
  } else {
    for (const p of doc.pages) {
      const rows: string[][] = [];
      let hasTable = false;
      for (const b of p.blocks) {
        if (b.t === "table") {
          hasTable = true;
          if (rows.length) rows.push([]);
          rows.push(...b.rows);
        }
      }
      if (!hasTable) for (const b of p.blocks) if (b.t === "p") rows.push([b.text]);
      sheets.push({ name: `Strona ${p.n}`, rows });
    }
  }
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join("")}</Types>`,
  );
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
      .map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
  );
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows, true)));
  const nt = tablesOf(doc).length;
  return { bytes: await toBytes(zip), info: `${sheets.length} arkuszy, wykryte tabele: ${nt}${nt ? "" : " (brak – tekst zapisano jako wiersze)"}` };
}

/* ------------------------------------------------------------------ */
/* PPTX                                                                 */
/* ------------------------------------------------------------------ */

const EMU = 12700;
const THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PdfForge"><a:themeElements><a:clrScheme name="PdfForge"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="1473E6"/></a:accent1><a:accent2><a:srgbClr val="D7373F"/></a:accent2><a:accent3><a:srgbClr val="2D9D78"/></a:accent3><a:accent4><a:srgbClr val="E6A000"/></a:accent4><a:accent5><a:srgbClr val="8A3FFC"/></a:accent5><a:accent6><a:srgbClr val="1B8A8F"/></a:accent6><a:hlink><a:srgbClr val="1473E6"/></a:hlink><a:folHlink><a:srgbClr val="8A3FFC"/></a:folHlink></a:clrScheme><a:fontScheme name="PdfForge"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="PdfForge"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
const GRP = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

function pptRuns(runs: Run[], fallbackSize: number, forceBold: boolean): string {
  const rs = runs.filter((r) => r.text);
  if (!rs.length) return `<a:endParaRPr lang="pl-PL" sz="${Math.round(fallbackSize * 100)}"/>`;
  return rs
    .map(
      (r) =>
        `<a:r><a:rPr lang="pl-PL" sz="${Math.max(600, Math.round(r.size * 100))}" b="${forceBold || r.bold ? 1 : 0}" i="${r.italic ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${hex6}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${esc(r.text)}</a:t></a:r>`,
    )
    .join("");
}

function slideText(p: PageStruct): string {
  let id = 2;
  const shapes: string[] = [];
  for (const b of p.blocks) {
    if (b.t === "p") {
      const x = Math.max(0, b.x);
      const w = Math.min(p.w - x, Math.max(b.x2 - b.x + b.size * 2, 40));
      const top = Math.max(0, b.y - b.size * 1.05);
      const h = Math.max(b.size * 1.4, b.y2 - b.y + b.size * 1.5);
      const prefix = b.list === "bullet" ? "• " : "";
      const runs = prefix ? [{ text: prefix, bold: false, italic: false, size: b.size }, ...b.runs] : b.runs;
      shapes.push(
        `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Tekst ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x * EMU)}" y="${Math.round(top * EMU)}"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${b.center ? "ctr" : "l"}"/>${pptRuns(runs, b.size, b.heading > 0 && b.runs.every((r) => r.bold))}</a:p></p:txBody></p:sp>`,
      );
    } else {
      const cols = Math.max(...b.rows.map((r) => r.length), 1);
      const tw = Math.max(100, p.w - 2 * Math.max(0, b.x));
      const rowH = 18;
      const x = Math.max(0, b.x);
      shapes.push(
        `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tabela ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${Math.round(x * EMU)}" y="${Math.round(Math.max(0, b.y - 12) * EMU)}"/><a:ext cx="${Math.round(tw * EMU)}" cy="${Math.round(rowH * b.rows.length * EMU)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${Math.round((tw / cols) * EMU)}"/>`).join("")}</a:tblGrid>${b.rows
          .map(
            (r) =>
              `<a:tr h="${rowH * EMU}">${Array.from({ length: cols }, (_, i) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pl-PL" sz="1000" dirty="0"><a:solidFill><a:srgbClr val="${hex6}"/></a:solidFill></a:rPr><a:t>${esc(r[i] ?? "")}</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>`).join("")}</a:tr>`,
          )
          .join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
      );
    }
    id++;
  }
  return shapes.join("");
}

async function buildPptx(doc: DocStruct, o: ConvOptions, bytes: Uint8Array): Promise<Uint8Array> {
  const first = doc.pages[0];
  const cx = Math.min(51206400, Math.round(first.w * EMU));
  const cy = Math.min(51206400, Math.round(first.h * EMU));
  let images: { name: string; bytes: Uint8Array }[] = [];
  if (o.pptxMode === "image") {
    images = await renderPagesToImages(bytes, o.pages, o.dpi, "jpeg", "slide", (d, t) => o.onProgress?.(`Renderowanie slajdów: ${d} z ${t}…`));
  }
  const zip = new JSZip();
  const n = doc.pages.length;
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${Array.from(
      { length: n },
      (_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    ).join("")}</Types>`,
  );
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`);
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS_DECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${Array.from({ length: n }, (_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${Array.from(
      { length: n },
      (_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    ).join("")}<Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>`,
  );
  zip.file("ppt/theme/theme1.xml", THEME_XML);
  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ${NS_DECL}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
  );
  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`,
  );
  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ${NS_DECL} type="blank" preserve="1"><p:cSld name="Pusty"><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
  );
  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`,
  );
  doc.pages.forEach((p, i) => {
    let content = "";
    let rels = `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`;
    if (o.pptxMode === "image" && images[i]) {
      zip.file(`ppt/media/slide${i + 1}.jpg`, images[i].bytes);
      rels += `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/slide${i + 1}.jpg"/>`;
      content = `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Strona ${p.n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(p.w * EMU)}" cy="${Math.round(p.h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    } else content = slideText(p);
    zip.file(`ppt/slides/slide${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS_DECL}><p:cSld><p:spTree>${GRP}${content}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
  });
  return toBytes(zip);
}

/* ------------------------------------------------------------------ */
/* HTML / EPUB                                                          */
/* ------------------------------------------------------------------ */

function runsHtml(runs: Run[]): string {
  return runs
    .filter((r) => r.text)
    .map((r) => {
      let s = esc(r.text);
      if (r.bold) s = `<strong>${s}</strong>`;
      if (r.italic) s = `<em>${s}</em>`;
      return s;
    })
    .join("");
}

function blocksHtml(blocks: Block[]): string {
  const out: string[] = [];
  let list: "" | "ul" | "ol" = "";
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = "";
  };
  for (const b of blocks) {
    if (b.t === "p" && b.list) {
      const want = b.list === "bullet" ? "ul" : "ol";
      if (list !== want) {
        close();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${runsHtml(b.runs)}</li>`);
      continue;
    }
    close();
    if (b.t === "table") {
      out.push(`<table>${b.rows.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`).join("")}</table>`);
    } else if (b.heading) out.push(`<h${b.heading}${b.center ? ' style="text-align:center"' : ""}>${esc(b.text)}</h${b.heading}>`);
    else out.push(`<p${b.center ? ' style="text-align:center"' : ""}>${runsHtml(b.runs)}</p>`);
  }
  close();
  return out.join("\n");
}

const CSS = `body{font-family:Arial,Helvetica,sans-serif;line-height:1.5;color:#222;max-width:880px;margin:24px auto;padding:0 16px}h1,h2,h3{line-height:1.25}table{border-collapse:collapse;margin:12px 0;width:100%}td,th{border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f1f1f1}section.page{border-bottom:2px dashed #ccc;padding-bottom:16px;margin-bottom:24px}.pg{color:#888;font-size:12px}`;

function buildHtml(doc: DocStruct, o: ConvOptions): string {
  const body = doc.pages
    .map((p) => (o.keepPages ? `<section class="page"><div class="pg">Strona ${p.n}</div>\n${blocksHtml(p.blocks)}</section>` : blocksHtml(p.blocks)))
    .join("\n");
  return `<!DOCTYPE html>\n<html lang="pl"><head><meta charset="utf-8"><meta name="generator" content="PdfForge"><title>${esc(doc.title || o.name)}</title><style>${CSS}</style></head><body>\n${body}\n</body></html>`;
}

async function buildEpub(doc: DocStruct, o: ConvOptions): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  const title = doc.title || o.name;
  const chapters = doc.pages.map((p, i) => {
    const h = p.blocks.find((b): b is ParaBlock => b.t === "p" && b.heading > 0);
    return { file: `p${i + 1}.xhtml`, id: `p${i + 1}`, title: h ? h.text.slice(0, 80) : `Strona ${p.n}`, page: p };
  });
  const xhtml = (t: string, inner: string) => `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pl"><head><meta charset="utf-8"/><title>${esc(t)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${inner}</body></html>`;
  zip.file("OEBPS/style.css", "body{font-family:serif;line-height:1.45}table{border-collapse:collapse}td,th{border:1px solid #888;padding:2px 6px}");
  chapters.forEach((c) => zip.file(`OEBPS/${c.file}`, xhtml(c.title, blocksHtml(c.page.blocks).replace(/<br>/g, "<br/>") || "<p></p>")));
  zip.file(
    "OEBPS/nav.xhtml",
    xhtml("Spis treści", `<nav epub:type="toc"><h1>Spis treści</h1><ol>${chapters.map((c) => `<li><a href="${c.file}">${esc(c.title)}</a></li>`).join("")}</ol></nav>`),
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bid">urn:uuid:pdfforge-${Date.now()}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>pl</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${chapters
      .map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`)
      .join("")}</manifest><spine>${chapters.map((c) => `<itemref idref="${c.id}"/>`).join("")}</spine></package>`,
  );
  return toBytes(zip);
}

/* ------------------------------------------------------------------ */
/* RTF                                                                  */
/* ------------------------------------------------------------------ */

function rtfEsc(s: string): string {
  let o = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "\\" || ch === "{" || ch === "}") o += "\\" + ch;
    else if (ch === "\n") o += "\\line ";
    else if (c < 32) o += "";
    else if (c < 128) o += ch;
    else if (c > 0xffff) {
      const u = c - 0x10000;
      for (const w of [0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff)]) o += `\\u${w > 32767 ? w - 65536 : w}?`;
    } else o += `\\u${c > 32767 ? c - 65536 : c}?`;
  }
  return o;
}

function buildRtf(doc: DocStruct, o: ConvOptions): string {
  const out: string[] = [`{\\rtf1\\ansi\\ansicpg1250\\deff0\\deflang1045{\\fonttbl{\\f0\\fswiss\\fcharset238 Arial;}}{\\info{\\title ${rtfEsc(doc.title || o.name)}}{\\creator PdfForge}}\\viewkind4\\uc1`];
  doc.pages.forEach((p, pi) => {
    if (pi > 0 && o.keepPages) out.push("\\page ");
    for (const b of p.blocks) {
      if (b.t === "table") {
        const cols = Math.max(...b.rows.map((r) => r.length), 1);
        const cw = Math.floor(9000 / cols);
        for (const r of b.rows) {
          let row = "\\trowd\\trgaph80";
          for (let i = 0; i < cols; i++) row += `\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx${cw * (i + 1)}`;
          for (let i = 0; i < cols; i++) row += `\\pard\\intbl\\f0\\fs20 ${rtfEsc(r[i] ?? "")}\\cell`;
          out.push(row + "\\row");
        }
        out.push("\\pard\\par");
        continue;
      }
      const fs = Math.round((b.heading ? Math.max(b.size, 14) : b.size) * 2);
      const runs = b.runs
        .filter((r) => r.text)
        .map((r) => `{${r.bold || b.heading ? "\\b" : ""}${r.italic ? "\\i" : ""} ${rtfEsc(r.text)}}`)
        .join("");
      const prefix = b.list === "bullet" ? "\\bullet\\tab " : "";
      out.push(`\\pard${b.center ? "\\qc" : ""}${b.list ? "\\li360\\fi-360" : ""}\\sa120\\f0\\fs${fs} ${prefix}${runs}\\par`);
    }
  });
  out.push("}");
  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* XML / CSV / Markdown / JSON                                          */
/* ------------------------------------------------------------------ */

function buildXml(doc: DocStruct, o: ConvOptions): string {
  const pages = doc.pages
    .map((p) => {
      const inner = p.blocks
        .map((b) => {
          if (b.t === "table") return `    <table>\n${b.rows.map((r) => `      <row>${r.map((c) => `<cell>${esc(c)}</cell>`).join("")}</row>`).join("\n")}\n    </table>`;
          if (b.heading) return `    <heading level="${b.heading}">${esc(b.text)}</heading>`;
          if (b.list) return `    <listitem type="${b.list}">${esc(b.text)}</listitem>`;
          return `    <paragraph>${esc(b.text)}</paragraph>`;
        })
        .join("\n");
      return `  <page number="${p.n}" width="${p.w.toFixed(1)}" height="${p.h.toFixed(1)}">\n${inner}\n  </page>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<document title="${esc(doc.title || o.name)}" pages="${doc.pages.length}" generator="PdfForge">\n${pages}\n</document>\n`;
}

const csvCell = (v: string, sep: string) => (v.includes(sep) || /["\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function buildCsv(doc: DocStruct, o: ConvOptions): { text: string; tables: number } {
  const lines: string[] = [];
  const tabs = tablesOf(doc);
  if (tabs.length) {
    tabs.forEach((t, i) => {
      if (i > 0) lines.push("");
      if (tabs.length > 1) lines.push(csvCell(`# Tabela ${i + 1} (strona ${t.page})`, o.csvSep));
      for (const r of t.rows) lines.push(r.map((c) => csvCell(c, o.csvSep)).join(o.csvSep));
    });
  } else for (const b of allBlocks(doc)) if (b.t === "p") lines.push(csvCell(b.text, o.csvSep));
  return { text: lines.join("\r\n") + "\r\n", tables: tabs.length };
}

function buildMarkdown(doc: DocStruct, o: ConvOptions): string {
  const out: string[] = [];
  const md = (s: string) => s.replace(/([*_`|])/g, "\\$1");
  doc.pages.forEach((p, pi) => {
    if (pi > 0) out.push("\n---\n");
    for (const b of p.blocks) {
      if (b.t === "table") {
        const w = Math.max(...b.rows.map((r) => r.length), 1);
        const row = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => md(r[i] ?? "")).join(" | ")} |`;
        if (out.length && out[out.length - 1] !== "") out.push("");
        out.push(row(b.rows[0]), `| ${Array.from({ length: w }, () => "---").join(" | ")} |`, ...b.rows.slice(1).map(row), "");
      } else if (b.heading) out.push(`${"#".repeat(b.heading)} ${b.text}`, "");
      else if (b.list === "bullet") out.push(`- ${b.text}`);
      else if (b.list === "number") out.push(`1. ${b.text.replace(/^\(?[0-9a-zA-Z]{1,3}[.)]\s+/, "")}`);
      else {
        const t = b.runs.map((r) => (r.bold && r.text.trim() ? `**${r.text.trim()}** ` : r.italic && r.text.trim() ? `*${r.text.trim()}* ` : r.text)).join("");
        out.push(t.replace(/\s+/g, " ").trim(), "");
      }
    }
  });
  return `<!-- ${o.name} – PdfForge -->\n\n${out.join("\n")}\n`;
}

function buildJson(doc: DocStruct, o: ConvOptions): string {
  return JSON.stringify(
    {
      title: doc.title || o.name,
      generator: "PdfForge",
      pages: doc.pages.map((p) => ({
        number: p.n,
        width: Math.round(p.w * 10) / 10,
        height: Math.round(p.h * 10) / 10,
        blocks: p.blocks.map((b) =>
          b.t === "table"
            ? { type: "table", rows: b.rows }
            : { type: b.heading ? "heading" : b.list ? "list-item" : "paragraph", level: b.heading || undefined, text: b.text, fontSize: Math.round(b.size * 10) / 10, bold: b.runs.some((r) => r.bold), x: Math.round(b.x), y: Math.round(b.y) },
        ),
        lines: p.lines.map((l) => ({ text: l.text.replace(/\t/g, " "), x: Math.round(l.x), y: Math.round(l.y), size: Math.round(l.size * 10) / 10 })),
      })),
    },
    null,
    2,
  );
}

/* ------------------------------------------------------------------ */
/* PostScript / EPS (strony jako JPEG, ASCII85 + DCTDecode)             */
/* ------------------------------------------------------------------ */

function jpegSize(b: Uint8Array): { w: number; h: number; comps: number } {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9] };
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return { w: 1, h: 1, comps: 3 };
}

function ascii85(b: Uint8Array): string {
  const out: string[] = [];
  let line = "";
  const push = (s: string) => {
    line += s;
    if (line.length >= 72) {
      out.push(line);
      line = "";
    }
  };
  for (let i = 0; i < b.length; i += 4) {
    const n = Math.min(4, b.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? b[i + k] : 0);
    if (n === 4 && v === 0) {
      push("z");
      continue;
    }
    const c = new Array<number>(5);
    for (let k = 4; k >= 0; k--) {
      c[k] = v % 85;
      v = Math.floor(v / 85);
    }
    push(c.slice(0, n + 1).map((x) => String.fromCharCode(33 + x)).join(""));
  }
  if (line) out.push(line);
  return out.join("\n") + "\n~>\n";
}

async function buildPs(bytes: Uint8Array, o: ConvOptions, eps: boolean): Promise<string> {
  const pages = eps ? o.pages.slice(0, 1) : o.pages;
  const imgs = await renderPagesToImages(bytes, pages, o.dpi, "jpeg", "p", (d, t) => o.onProgress?.(`Renderowanie stron: ${d} z ${t}…`));
  const parts: string[] = [];
  const dims = imgs.map((im) => {
    const s = jpegSize(im.bytes);
    return { ...s, ptW: (s.w * 72) / o.dpi, ptH: (s.h * 72) / o.dpi };
  });
  const maxW = Math.ceil(Math.max(...dims.map((d) => d.ptW)));
  const maxH = Math.ceil(Math.max(...dims.map((d) => d.ptH)));
  parts.push(eps ? "%!PS-Adobe-3.0 EPSF-3.0" : "%!PS-Adobe-3.0");
  parts.push(`%%Creator: PdfForge`, `%%Title: ${o.name.replace(/[^\x20-\x7e]/g, "?")}`, `%%LanguageLevel: 2`);
  parts.push(eps ? `%%BoundingBox: 0 0 ${Math.ceil(dims[0].ptW)} ${Math.ceil(dims[0].ptH)}` : `%%BoundingBox: 0 0 ${maxW} ${maxH}`);
  if (!eps) parts.push(`%%Pages: ${imgs.length}`, "%%PageOrder: Ascend");
  parts.push("%%EndComments");
  imgs.forEach((im, i) => {
    const d = dims[i];
    const cs = d.comps === 1 ? "/DeviceGray" : "/DeviceRGB";
    const dec = d.comps === 1 ? "0 1" : "0 1 0 1 0 1";
    if (!eps) parts.push(`%%Page: ${i + 1} ${i + 1}`, `<< /PageSize [${Math.ceil(d.ptW)} ${Math.ceil(d.ptH)}] >> setpagedevice`);
    parts.push(
      "gsave",
      `${d.ptW.toFixed(2)} ${d.ptH.toFixed(2)} scale`,
      `${cs} setcolorspace`,
      `<< /ImageType 1 /Width ${d.w} /Height ${d.h} /BitsPerComponent 8 /Decode [${dec}] /ImageMatrix [${d.w} 0 0 -${d.h} 0 ${d.h}] /DataSource currentfile /ASCII85Decode filter /DCTDecode filter >> image`,
      ascii85(im.bytes).trimEnd(),
      "grestore",
    );
    if (!eps) parts.push("showpage");
  });
  parts.push("%%EOF", "");
  return parts.join("\n");
}

/* ------------------------------------------------------------------ */
/* wejście                                                              */
/* ------------------------------------------------------------------ */

export async function convertPdf(bytes: Uint8Array, fmt: ConvFmt, o: ConvOptions): Promise<ConvResult> {
  const f = CONV_FORMATS.find((x) => x.id === fmt)!;
  const name = `${o.name}.${f.ext}`;
  const done = (data: Uint8Array | string, info: string, bom = false): ConvResult => ({
    name,
    mime: f.mime,
    bytes: typeof data === "string" ? utf8((bom ? "\ufeff" : "") + data) : data,
    info,
  });
  if (fmt === "ps" || fmt === "eps") {
    const text = await buildPs(bytes, o, fmt === "eps");
    return done(text, fmt === "eps" ? "EPS: pierwsza wybrana strona." : `PostScript: ${o.pages.length} stron.`);
  }
  o.onProgress?.("Analiza struktury dokumentu…");
  const doc = await extractStructure(bytes, o.pages, (d, t) => o.onProgress?.(`Analiza stron: ${d} z ${t}…`));
  const blocks = allBlocks(doc);
  const nt = blocks.filter((b) => b.t === "table").length;
  const chars = blocks.reduce((a, b) => a + (b.t === "p" ? b.text.length : 0), 0);
  const stat = `stron: ${doc.pages.length}, bloków: ${blocks.length}, tabel: ${nt}`;
  if (chars === 0 && nt === 0 && fmt !== "pptx") {
    throw new Error("W wybranych stronach nie znaleziono tekstu – to prawdopodobnie skan. Najpierw użyj „Skanuj i wykonaj OCR”.");
  }
  o.onProgress?.("Tworzenie pliku…");
  switch (fmt) {
    case "docx":
      return done(await buildDocx(doc, o), `Word: ${stat}.`);
    case "xlsx": {
      const x = await buildXlsx(doc, o);
      return done(x.bytes, `Excel: ${x.info}.`);
    }
    case "pptx":
      return done(await buildPptx(doc, o, bytes), `PowerPoint: ${doc.pages.length} slajdów (${o.pptxMode === "image" ? "obrazy stron" : "edytowalny tekst"}).`);
    case "html":
      return done(buildHtml(doc, o), `HTML: ${stat}.`);
    case "rtf":
      return done(buildRtf(doc, o), `RTF: ${stat}.`);
    case "xml":
      return done(buildXml(doc, o), `XML: ${stat}.`);
    case "csv": {
      const c = buildCsv(doc, o);
      return done(c.text, c.tables ? `CSV: tabel: ${c.tables}.` : "CSV: nie wykryto tabel – zapisano tekst wierszami.", true);
    }
    case "md":
      return done(buildMarkdown(doc, o), `Markdown: ${stat}.`);
    case "json":
      return done(buildJson(doc, o), `JSON: ${stat}.`);
    case "epub":
      return done(await buildEpub(doc, o), `E-book: ${doc.pages.length} rozdziałów.`);
  }
}
