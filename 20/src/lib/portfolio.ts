/* Portfolio PDF: jeden plik PDF z osadzonymi plikami (PDF, obrazy, dokumenty…) i opcjonalną stroną tytułową.
 * Wynik ma w katalogu wpis /Collection, więc czytniki obsługujące portfolia (Acrobat) pokazują listę plików,
 * a pozostałe – stronę tytułową i panel załączników. */
import { PDFDocument, PDFName, PageSizes } from "pdf-lib";
import { FontSet } from "./pdfText";
import { uid } from "./pdf";

export interface PortfolioItem {
  id: string;
  name: string;
  bytes: Uint8Array;
  mime: string;
  note: string;
}

export const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  txt: "text/plain",
  csv: "text/csv",
  html: "text/html",
  json: "application/json",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

export function mimeOf(name: string, fallback = ""): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] || fallback || "application/octet-stream";
}

export async function itemFromFile(file: File): Promise<PortfolioItem> {
  return { id: uid("pf"), name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), mime: mimeOf(file.name, file.type), note: "" };
}

export const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export interface PortfolioOptions {
  title: string;
  author: string;
  /** d = szczegóły (lista), t = kafelki, h = ukryte (tylko strona tytułowa) */
  view: "D" | "T" | "H";
}

export async function buildPortfolio(items: PortfolioItem[], opt: PortfolioOptions): Promise<Uint8Array> {
  if (!items.length) throw new Error("Dodaj co najmniej jeden plik do portfolio.");
  const pdf = await PDFDocument.create();
  const title = opt.title.trim() || "Portfolio PDF";

  // strona tytułowa – lista plików (zawsze jest, żeby plik otwierał się w każdym czytniku)
  const lines: string[] = [title, "", "Ten plik jest portfolio PDF – zawiera osadzone pliki:", ""];
  items.forEach((it, i) => lines.push(`${i + 1}. ${it.name}  (${sizeText(it.bytes.length)})${it.note ? " – " + it.note : ""}`));
  lines.push("", "Pliki znajdziesz w panelu „Załączniki” czytnika PDF (spinacz) albo w widoku portfolio.");
  const fonts = await FontSet.create(pdf, "arial", false, lines);
  const bold = await FontSet.create(pdf, "arial", true, [title]);
  {
    const [W, H] = PageSizes.A4;
    let page = pdf.addPage([W, H]);
    let y = H - 72;
    bold.draw(page, title, 56, y, 22, { r: 0.1, g: 0.1, b: 0.1 });
    y -= 30;
    if (opt.author.trim()) {
      fonts.draw(page, opt.author.trim(), 56, y, 11, { r: 0.4, g: 0.4, b: 0.4 });
      y -= 22;
    }
    for (const ln of lines.slice(1)) {
      if (y < 64) {
        page = pdf.addPage([W, H]);
        y = H - 64;
      }
      fonts.draw(page, ln.length > 96 ? ln.slice(0, 93) + "…" : ln, 56, y, 11, { r: 0.15, g: 0.15, b: 0.15 });
      y -= 17;
    }
  }

  const seen = new Set<string>();
  for (const it of items) {
    let name = it.name;
    let n = 1;
    while (seen.has(name.toLowerCase())) name = it.name.replace(/(\.[^.]*)?$/, ` (${++n})$1`);
    seen.add(name.toLowerCase());
    await pdf.attach(it.bytes, name, { mimeType: it.mime, description: it.note || undefined, creationDate: new Date(), modificationDate: new Date() });
  }

  // wpis /Collection – czytniki z obsługą portfolio pokazują listę plików zamiast strony tytułowej
  const ctx = pdf.context;
  pdf.catalog.set(PDFName.of("Collection"), ctx.obj({ Type: "Collection", View: opt.view === "T" ? "T" : opt.view === "H" ? "H" : "D" }));
  pdf.setTitle(title);
  if (opt.author.trim()) pdf.setAuthor(opt.author.trim());
  pdf.setProducer("PdfForge");
  pdf.setCreator("PdfForge");
  return pdf.save();
}
