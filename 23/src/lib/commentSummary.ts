// Podsumowanie komentarzy (jak „Podsumowanie komentarzy” w Acrobacie): lista wszystkich komentarzy programu
// oraz adnotacji zapisanych w pliku (stemple, tabelki, pola tekstowe…) – do podglądu, kopiowania, TXT i PDF.
import { PDFDocument } from "pdf-lib";
import type { DocState } from "./types";
import { KIND_LABEL, fmtTs } from "./annotUtil";
import { FontSet } from "./pdfText";
import type { FileAnnot } from "./fileAnnots";

export interface SummaryRow {
  /** numer strony w dokumencie (1-based) */
  page: number;
  type: string;
  author: string;
  ts?: number;
  text: string;
  status?: string;
  origin: "program" | "plik";
  replies: { author: string; ts?: number; text: string }[];
}

export type SummarySort = "page" | "author" | "date" | "type";

export interface SummaryOptions {
  program: boolean;
  file: boolean;
  sort: SummarySort;
  replies: boolean;
  /** pomijaj komentarze rozwiązane */
  hideResolved: boolean;
}

export function buildSummaryRows(doc: DocState, file: { pagePos: number; a: FileAnnot }[], o: SummaryOptions): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (o.program) {
    doc.pages.forEach((p, i) => {
      for (const a of p.annots ?? []) {
        if (o.hideResolved && a.resolved) continue;
        rows.push({
          page: i + 1,
          type: KIND_LABEL[a.kind],
          author: a.author,
          ts: a.ts,
          text: a.text,
          status: a.resolved ? "rozwiązany" : undefined,
          origin: "program",
          replies: o.replies ? (a.replies ?? []).map((r) => ({ author: r.author, ts: r.ts, text: r.text })) : [],
        });
      }
    });
  }
  if (o.file) {
    const byObj = new Map<string, SummaryRow>();
    const pending: { a: FileAnnot; pagePos: number }[] = [];
    for (const { pagePos, a } of file) {
      if (a.replyTo) {
        pending.push({ a, pagePos });
        continue;
      }
      const type = a.stampName ? `${a.label}: ${a.stampName}` : a.label;
      const extra = [a.apText && !a.contents ? `Tekst z wyglądu: ${a.apText}` : "", a.apTable ? "(zawiera tabelę / ramkę)" : "", a.subject ? `Temat: ${a.subject}` : ""].filter(Boolean).join(" ");
      const row: SummaryRow = {
        page: pagePos + 1,
        type,
        author: a.author,
        ts: a.modified ?? a.created,
        text: [a.contents, extra].filter(Boolean).join("\n"),
        status: a.status,
        origin: "plik",
        replies: [],
      };
      rows.push(row);
      byObj.set(`${pagePos}:${a.key.split(":").pop()}`, row);
    }
    for (const { a, pagePos } of pending) {
      const parent = byObj.get(`${pagePos}:${a.replyTo}`);
      const reply = { author: a.author, ts: a.modified ?? a.created, text: a.contents || a.status || "" };
      if (parent && o.replies) parent.replies.push(reply);
      else if (!parent) rows.push({ page: pagePos + 1, type: "Odpowiedź", author: a.author, ts: reply.ts, text: reply.text, origin: "plik", replies: [] });
    }
  }
  const cmp: Record<SummarySort, (x: SummaryRow, y: SummaryRow) => number> = {
    page: (x, y) => x.page - y.page,
    author: (x, y) => x.author.localeCompare(y.author, "pl") || x.page - y.page,
    date: (x, y) => (y.ts ?? 0) - (x.ts ?? 0),
    type: (x, y) => x.type.localeCompare(y.type, "pl") || x.page - y.page,
  };
  return rows.sort(cmp[o.sort]);
}

export function summaryText(doc: DocState, rows: SummaryRow[]): string {
  const head = `Podsumowanie komentarzy – ${doc.name}\nWygenerowano: ${fmtTs(Date.now())} · pozycji: ${rows.length}\n`;
  const body = rows.map((r, i) => {
    const rep = r.replies.map((x) => `      ↳ ${x.author}${x.ts ? ` (${fmtTs(x.ts)})` : ""}: ${x.text}`).join("\n");
    return `${i + 1}. Strona ${r.page} · ${r.type}${r.origin === "plik" ? " · z pliku" : ""}${r.status ? ` · ${r.status}` : ""}\n   ${r.author}${r.ts ? ` (${fmtTs(r.ts)})` : ""}: ${r.text || "—"}${rep ? "\n" + rep : ""}`;
  });
  return head + "\n" + body.join("\n\n") + "\n";
}

/** PDF z podsumowaniem (A4, czcionka Noto Sans – polskie litery) */
export async function summaryPdf(doc: DocState, rows: SummaryRow[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const all = [doc.name, "Podsumowanie komentarzy", ...rows.flatMap((r) => [r.type, r.author, r.text, r.status ?? "", ...r.replies.flatMap((x) => [x.author, x.text])])];
  const reg = await FontSet.create(out, "noto", false, all);
  const bold = await FontSet.create(out, "noto", true, all);
  const W = 595.28;
  const H = 841.89;
  const M = 48;
  let page = out.addPage([W, H]);
  let y = H - M;
  const ink = { r: 0.1, g: 0.1, b: 0.1 };
  const grey = { r: 0.4, g: 0.4, b: 0.4 };
  const blue = { r: 0.08, g: 0.45, b: 0.9 };

  const ensure = (need: number) => {
    if (y - need < M) {
      page = out.addPage([W, H]);
      y = H - M;
    }
  };
  const wrap = (fs: FontSet, text: string, size: number, width: number): string[] => {
    const lines: string[] = [];
    for (const para of text.split(/\r?\n/)) {
      let cur = "";
      for (const word of para.split(/\s+/)) {
        const t = cur ? cur + " " + word : word;
        if (fs.width(t, size) <= width) cur = t;
        else {
          if (cur) lines.push(cur);
          let w = word;
          while (fs.width(w, size) > width && w.length > 1) {
            let k = w.length - 1;
            while (k > 1 && fs.width(w.slice(0, k), size) > width) k--;
            lines.push(w.slice(0, k));
            w = w.slice(k);
          }
          cur = w;
        }
      }
      lines.push(cur);
    }
    return lines;
  };
  const line = (fs: FontSet, t: string, x: number, size: number, color: { r: number; g: number; b: number }, lh = size * 1.35) => {
    ensure(lh);
    y -= lh;
    fs.draw(page, t, x, y + size * 0.28, size, color);
  };

  line(bold, "Podsumowanie komentarzy", M, 18, ink, 26);
  line(reg, doc.name, M, 10.5, grey);
  line(reg, `Wygenerowano: ${fmtTs(Date.now())} · pozycji: ${rows.length} · stron w dokumencie: ${doc.pages.length}`, M, 9.5, grey);
  y -= 8;
  const files = rows.filter((r) => r.origin === "plik").length;
  if (files) line(reg, `W tym adnotacje zapisane w pliku (stemple, pola tekstowe, rysunki…): ${files}`, M, 9.5, grey);
  y -= 6;

  rows.forEach((r, i) => {
    ensure(48);
    page.drawLine({ start: { x: M, y: y - 2 }, end: { x: W - M, y: y - 2 }, thickness: 0.5, color: undefined });
    y -= 6;
    line(bold, `${i + 1}. Strona ${r.page} · ${r.type}${r.origin === "plik" ? " · z pliku" : ""}${r.status ? ` · ${r.status}` : ""}`, M, 11, blue);
    line(reg, `${r.author}${r.ts ? ` · ${fmtTs(r.ts)}` : ""}`, M + 12, 9, grey);
    for (const l of wrap(reg, r.text || "—", 10.5, W - 2 * M - 12)) line(reg, l, M + 12, 10.5, ink);
    for (const x of r.replies) {
      line(bold, `↳ ${x.author}${x.ts ? ` · ${fmtTs(x.ts)}` : ""}`, M + 28, 9, grey);
      for (const l of wrap(reg, x.text, 10, W - 2 * M - 28)) line(reg, l, M + 28, 10, ink);
    }
    y -= 6;
  });
  if (!rows.length) line(reg, "Dokument nie zawiera komentarzy ani adnotacji.", M, 11, ink);

  out.setTitle(`Podsumowanie komentarzy – ${doc.name}`);
  out.setProducer("PdfForge");
  return out.save();
}
