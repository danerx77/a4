import { LADDER, PAPERS, PAPER_IDS, type PaperId, type PrintSettings } from "./printEngine";

// `PrinterCaps` is declared globally in vite-env.d.ts

/** What the desktop (EXE) version can read from the system about a printer (see `pdfcraft:printer-caps`). */
export type PrinterCapsInfo = PrinterCaps;

export interface Adapted {
  settings: PrintSettings;
  /** human readable list of what was matched to the printer */
  notes: string[];
  /** unprintable edge in mm that was applied (null when the printer driver does not tell) */
  margin: number | null;
  papers: PaperId[];
}

const near = (a: number, b: number) => Math.abs(a - b) <= 2.2;

/** the standard papers (A0…A5, Letter…) that appear in the list of paper sizes of the printer */
export function supportedPapers(caps: PrinterCaps): PaperId[] {
  const list = caps.papers ?? [];
  return PAPER_IDS.filter((id) => {
    const p = PAPERS[id];
    return list.some((q) => (near(q.wMm, p.w) && near(q.hMm, p.h)) || (near(q.wMm, p.h) && near(q.hMm, p.w)));
  });
}

const fmt = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 1 });

/**
 * Adjusts the print settings to the printer: the unprintable area (the page is scaled into what is left),
 * the biggest paper it has, colour and duplex support. Everything stays editable afterwards.
 */
export function adaptToPrinter(s: PrintSettings, caps: PrinterCaps): Adapted {
  const next: PrintSettings = { ...s };
  const notes: string[] = [];
  let margin: number | null = null;

  if (typeof caps.hardMarginMm === "number" && isFinite(caps.hardMarginMm)) {
    margin = Math.max(0, Math.min(20, Math.round(caps.hardMarginMm * 10) / 10));
    next.hwMargin = margin;
    notes.push(`obszar druku: ${fmt(margin)} mm od brzegu`);
  }

  const papers = supportedPapers(caps);
  if (papers.length) {
    const ladder = LADDER.filter((id) => papers.includes(id));
    if (ladder.length) {
      next.maxPaper = ladder[ladder.length - 1];
      notes.push(`największy papier: ${next.maxPaper}`);
    }
    if (!papers.includes(next.paper)) next.paper = papers.includes("A4") ? "A4" : papers[0];
    // the preferred "auto paper" only makes sense when the printer has at least one standard size of the ladder
    if (!ladder.length) next.autoPaper = false;
  }

  if (caps.duplex === false) {
    if (next.sides !== "simplex") notes.push("drukarka nie ma druku dwustronnego – ustawiono jednostronny");
    next.sides = "simplex";
  } else if (caps.duplex) {
    notes.push("druk dwustronny: tak");
  }

  if (caps.color === false) {
    if (next.color === "color") {
      next.color = "gray";
      notes.push("drukarka czarno-biała – ustawiono skalę szarości");
    } else notes.push("drukarka czarno-biała");
  } else if (caps.color) {
    notes.push("kolor: tak");
  }

  return { settings: next, notes, margin, papers };
}
