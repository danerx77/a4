import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FileCode2, FileOutput, FileSpreadsheet, FileText, FileType2, Loader2, Presentation, Upload, X, BookOpen, Braces, Printer, Table2, FileInput } from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { buildPdf } from "../lib/export";
import { PDFDocument } from "pdf-lib";
import { parseRange } from "../lib/print";
import { baseName, bytesToFile, downloadBlob, fmtSize } from "../lib/tools";
import { CONV_FORMATS, DEFAULT_CONV, convertPdf, type ConvFmt } from "../lib/convertFrom";
import { TO_PDF_ACCEPT, TO_PDF_EXT, convertToPdf, isConvertible } from "../lib/convertToPdf";
import { readFileBytes } from "../lib/fileRead";
import { getPrefs, setPrefs, type ConvMode } from "../lib/prefs";
import { describeOffice, detectOffice, pdfToWordViaOffice, type OfficeInfo } from "../lib/officeConvert";
import { Modal, ghost, primary } from "./AppDialogs";

const inp = "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]";
const lab = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <span className={lab}>{label}</span>
      {children}
    </div>
  );
}

const ICON: Record<ConvFmt, ReactNode> = {
  docx: <FileText size={20} />,
  xlsx: <FileSpreadsheet size={20} />,
  pptx: <Presentation size={20} />,
  html: <FileCode2 size={20} />,
  rtf: <FileType2 size={20} />,
  xml: <FileCode2 size={20} />,
  csv: <Table2 size={20} />,
  md: <FileText size={20} />,
  json: <Braces size={20} />,
  epub: <BookOpen size={20} />,
  ps: <Printer size={20} />,
  eps: <Printer size={20} />,
};
const COLOR: Record<ConvFmt, string> = {
  docx: "#2b579a",
  xlsx: "#217346",
  pptx: "#d24726",
  html: "#e44d26",
  rtf: "#2b579a",
  xml: "#6b7280",
  csv: "#217346",
  md: "#374151",
  json: "#b7791f",
  epub: "#8a3ffc",
  ps: "#1b8a8f",
  eps: "#1b8a8f",
};

/* ------------------------------------------------------------------ */
/* PDF → Word / Excel / PowerPoint / …                                  */
/* ------------------------------------------------------------------ */

export function ConvertFromDialog({ doc, current, initial, onClose }: { doc: DocState; current: number; initial?: string; onClose: () => void }) {
  const [fmt, setFmt] = useState<ConvFmt>((CONV_FORMATS.find((f) => f.id === initial)?.id ?? "docx") as ConvFmt);
  const [name, setName] = useState(baseName(doc.name));
  const [scope, setScope] = useState<"all" | "cur" | "range">("all");
  const [range, setRange] = useState("");
  const [keepPages, setKeepPages] = useState(DEFAULT_CONV.keepPages);
  const [docxMode, setDocxMode] = useState(DEFAULT_CONV.docxMode);
  const [docxEngine, setDocxEngine] = useState<"builtin" | "word">("builtin");
  const [hasWord, setHasWord] = useState(false);
  useEffect(() => {
    let alive = true;
    void detectOffice().then((i) => alive && setHasWord(!!i?.word));
    return () => {
      alive = false;
    };
  }, []);
  const [pptxMode, setPptxMode] = useState(DEFAULT_CONV.pptxMode);
  const [csvSep, setCsvSep] = useState(DEFAULT_CONV.csvSep);
  const [sheetMode, setSheetMode] = useState(DEFAULT_CONV.sheetMode);
  const [dpi, setDpi] = useState(DEFAULT_CONV.dpi);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const total = doc.pages.length;
  const pages = useMemo(() => {
    if (scope === "all") return Array.from({ length: total }, (_, i) => i + 1);
    if (scope === "cur") return [Math.min(total, current + 1)];
    return parseRange(range, total) ?? [];
  }, [scope, range, total, current]);
  const f = CONV_FORMATS.find((x) => x.id === fmt)!;

  const run = async () => {
    setBusy(true);
    setErr("");
    setMsg("Przygotowywanie dokumentu…");
    try {
      const bytes = await buildPdf(doc);
      const base = name.trim() || "dokument";
      if (fmt === "docx" && docxEngine === "word") {
        setMsg("Microsoft Word otwiera PDF – to może potrwać…");
        let input = bytes;
        if (pages.length !== total) {
          const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
          const out = await PDFDocument.create();
          for (const p of await out.copyPages(src, pages.map((n) => n - 1))) out.addPage(p);
          input = await out.save();
        }
        const docx = await pdfToWordViaOffice(input);
        downloadBlob(`${base}.docx`, docx, f.mime);
        setMsg(`Zapisano „${base}.docx” (${fmtSize(docx.length)}). Konwersja przez Microsoft Word.`);
        return;
      }
      const res = await convertPdf(bytes, fmt, { pages, name: base, keepPages, docxMode, pptxMode, csvSep, sheetMode, dpi, onProgress: setMsg });
      downloadBlob(res.name, res.bytes, res.mime);
      setMsg(`Zapisano „${res.name}” (${fmtSize(res.bytes.length)}). ${res.info}`);
    } catch (e) {
      setMsg("");
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const groups = ["Office", "Tekst i dane", "E-book i druk"] as const;
  return (
    <Modal
      title="Konwertuj / eksportuj PDF do innego formatu"
      icon={<FileOutput size={18} />}
      width={720}
      onClose={onClose}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button className={primary} onClick={run} disabled={busy || !pages.length}>
            {busy && <Loader2 size={14} className="animate-spin" />} Konwertuj
          </button>
        </>
      }
    >
      {groups.map((g) => (
        <div key={g} className="mb-3">
          <span className={lab}>{g}</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CONV_FORMATS.filter((x) => x.group === g).map((x) => (
              <button
                key={x.id}
                onClick={() => setFmt(x.id)}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12.5px] font-semibold ${fmt === x.id ? "border-[#1473e6] bg-[#e8f0fb] text-[#1473e6]" : "border-[#d9d9d9] text-[#333] hover:bg-[#f5f5f5]"}`}
              >
                <span style={{ color: COLOR[x.id] }}>{ICON[x.id]}</span>
                {x.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="mb-3 rounded-lg bg-[#f4f7fb] px-3 py-2 text-[12.5px] text-[#455]">{f.desc}</div>

      <Row label="Strony">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          {(
            [
              ["all", `Wszystkie (${total})`],
              ["cur", `Bieżąca (${Math.min(total, current + 1)})`],
              ["range", "Zakres"],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" className="accent-[#1473e6]" checked={scope === v} onChange={() => setScope(v)} /> {l}
            </label>
          ))}
          {scope === "range" && <input value={range} onChange={(e) => setRange(e.target.value)} placeholder="np. 1-3, 7" className={`${inp} w-32`} />}
        </div>
        {scope === "range" && !pages.length && <div className="mt-1 text-[12px] text-[#c0392b]">Niepoprawny zakres stron.</div>}
      </Row>

      {fmt === "docx" && (
        <>
          {hasWord && (
            <Row label="Silnik konwersji">
              <select className={inp} value={docxEngine} onChange={(e) => setDocxEngine(e.target.value as "builtin" | "word")}>
                <option value="builtin">PdfForge – zachowuje układ strony (zalecane)</option>
                <option value="word">Microsoft Word (zainstalowany na komputerze)</option>
              </select>
            </Row>
          )}
          {docxEngine === "builtin" && (
            <Row label="Tekst">
              <div className="flex flex-wrap gap-4 text-[13px]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="radio" className="accent-[#1473e6]" checked={docxMode === "exact"} onChange={() => setDocxMode("exact")} /> Wiersze jak w PDF (sztywne łamanie)
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="radio" className="accent-[#1473e6]" checked={docxMode === "flow"} onChange={() => setDocxMode("flow")} /> Płynne akapity (zalecane – wierny układ i łatwa edycja)
                </label>
              </div>
            </Row>
          )}
        </>
      )}
      {(fmt === "html" || fmt === "rtf") && (
        <label className="mb-3 flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" className="accent-[#1473e6]" checked={keepPages} onChange={(e) => setKeepPages(e.target.checked)} />
          Zachowaj podział na strony
        </label>
      )}
      {fmt === "pptx" && (
        <Row label="Zawartość slajdów">
          <div className="flex gap-4 text-[13px]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" className="accent-[#1473e6]" checked={pptxMode === "text"} onChange={() => setPptxMode("text")} /> Edytowalny tekst i tabele
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" className="accent-[#1473e6]" checked={pptxMode === "image"} onChange={() => setPptxMode("image")} /> Obraz strony
            </label>
          </div>
        </Row>
      )}
      {fmt === "xlsx" && (
        <Row label="Arkusze">
          <select className={inp} value={sheetMode} onChange={(e) => setSheetMode(e.target.value as "page" | "all")}>
            <option value="page">Osobny arkusz dla każdej strony</option>
            <option value="all">Wszystkie tabele w jednym arkuszu</option>
          </select>
        </Row>
      )}
      {fmt === "csv" && (
        <Row label="Separator">
          <select className={inp} value={csvSep} onChange={(e) => setCsvSep(e.target.value)}>
            <option value=";">Średnik ( ; ) – polski Excel</option>
            <option value=",">Przecinek ( , )</option>
            <option value="\t">Tabulator</option>
          </select>
        </Row>
      )}
      {(fmt === "ps" || fmt === "eps" || (fmt === "pptx" && pptxMode === "image")) && (
        <Row label="Rozdzielczość obrazów">
          <select className={inp} value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
            {[96, 150, 200, 300].map((d) => (
              <option key={d} value={d}>
                {d} dpi
              </option>
            ))}
          </select>
        </Row>
      )}
      <Row label="Nazwa pliku">
        <div className="flex items-center gap-1">
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${inp} min-w-0 flex-1`} />
          <span className="text-[13px] text-[#777]">.{f.ext}</span>
        </div>
      </Row>
      {busy && msg && <div className="text-[12.5px] text-[#555]">{msg}</div>}
      {!busy && msg && <div className="rounded-lg bg-[#eaf7ee] px-3 py-2 text-[12.5px] font-semibold text-[#17562b]">{msg}</div>}
      {err && <div className="rounded-lg bg-[#fdeceb] px-3 py-2 text-[12.5px] text-[#8a1f14]">{err}</div>}
      <div className="mt-3 text-[11.5px] leading-snug text-[#888]">
        Konwersja działa lokalnie – plik nie opuszcza komputera. Word: przenoszone są tekst z czcionkami i kolorami, zdjęcia, tabele i kolumny w tych samych miejscach. Pozostałe formaty odtwarzają strukturę (akapity, listy, tabele). Skany najpierw przepuść przez OCR.
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Word / Excel / PowerPoint / … → PDF                                  */
/* ------------------------------------------------------------------ */

export function ConvertToDialog({ onClose }: { onClose: () => void }) {
  const { openFiles, notify } = useStore();
  const [files, setFiles] = useState<File[]>([]);
  const [open, setOpen] = useState(true);
  const [download, setDownload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ConvMode>(getPrefs().convMode);
  const [officeInfo, setOfficeInfo] = useState<OfficeInfo | null>(null);
  useEffect(() => {
    void detectOffice().then(setOfficeInfo);
  }, []);
  const [log, setLog] = useState<{ name: string; ok: boolean; text: string }[]>([]);
  const ref = useRef<HTMLInputElement>(null);

  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    setFiles((f) => [...f, ...Array.from(list)]);
  };

  const run = async () => {
    setBusy(true);
    setLog([]);
    const done: File[] = [];
    for (const f of files) {
      try {
        if (!isConvertible(f.name)) throw new Error("Nieobsługiwany format.");
        const res = await convertToPdf(f.name, await readFileBytes(f), { mode });
        setLog((l) => [...l, { name: f.name, ok: true, text: `${res.info} (${fmtSize(res.bytes.length)})` }]);
        if (download) downloadBlob(res.name, res.bytes, "application/pdf");
        done.push(bytesToFile(res.bytes, res.name));
      } catch (e) {
        setLog((l) => [...l, { name: f.name, ok: false, text: (e as Error).message }]);
      }
    }
    setBusy(false);
    if (open && done.length) {
      await openFiles(done);
      notify(`Skonwertowano i otwarto: ${done.length}`);
      if (done.length === files.length) onClose();
    }
  };

  return (
    <Modal
      title="Konwertuj na PDF (Word, Excel, PowerPoint i inne)"
      icon={<FileInput size={18} />}
      width={620}
      onClose={onClose}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button className={primary} onClick={run} disabled={busy || !files.length}>
            {busy && <Loader2 size={14} className="animate-spin" />} Konwertuj ({files.length})
          </button>
        </>
      }
    >
      <input ref={ref} type="file" multiple hidden accept={TO_PDF_ACCEPT} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <div
        className="mb-3 flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-[#b8c9e6] bg-[#f6f9fe] px-4 py-6 text-center text-[13px] text-[#456]"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          add(e.dataTransfer.files);
        }}
      >
        <Upload size={22} className="text-[#1473e6]" />
        <b>Wybierz pliki lub upuść je tutaj</b>
        <span className="text-[12px] text-[#789]">{TO_PDF_EXT.map((e) => `.${e}`).join("  ")}</span>
      </div>
      {files.length > 0 && (
        <ul className="mb-3 max-h-40 space-y-1 overflow-auto">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-2 rounded-md bg-[#f3f3f3] px-2.5 py-1.5 text-[12.5px]">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-[#888]">{fmtSize(f.size)}</span>
              <button className="rounded p-0.5 text-[#777] hover:bg-[#ddd]" onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} aria-label="Usuń">
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mb-2 space-y-1.5 text-[13px]">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" className="accent-[#1473e6]" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Otwórz wyniki w nowych kartach
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" className="accent-[#1473e6]" checked={download} onChange={(e) => setDownload(e.target.checked)} /> Zapisz też pliki PDF na dysku (pobieranie)
        </label>
      </div>
      <div className="mb-2 mt-1 rounded-md border border-[#e3e3e3] bg-[#fafafa] p-2.5">
        <label className={lab}>Metoda konwersji</label>
        <select
          className={`${inp} w-full`}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as ConvMode);
            setPrefs({ convMode: e.target.value as ConvMode });
          }}
        >
          <option value="builtin">Wbudowana (PdfForge) – działa wszędzie</option>
          <option value="office">Microsoft Office / LibreOffice – jak w czytnikach PDF (EXE)</option>
          <option value="auto">Automatycznie (Office, a gdy go brak – wbudowana)</option>
        </select>
        <div className="mt-1 text-[11.5px] text-[#777]">{describeOffice(officeInfo)} Ustawienie zapisuje się w Preferencjach.</div>
      </div>
      {log.map((l, i) => (
        <div key={i} className={`mb-1 rounded-md px-2.5 py-1.5 text-[12.5px] ${l.ok ? "bg-[#eaf7ee] text-[#17562b]" : "bg-[#fdeceb] text-[#8a1f14]"}`}>
          <b>{l.name}</b> – {l.text}
        </div>
      ))}
      <div className="mt-3 text-[11.5px] leading-snug text-[#888]">
        Pliki Office można też po prostu otworzyć (Ctrl+O) lub przeciągnąć do okna programu – zostaną automatycznie skonwertowane. Konwersja jest uproszczona (tekst, nagłówki, listy, tabele, obrazy PNG / JPEG, podział na strony); zaawansowane formatowanie, wykresy i kształty nie są odwzorowywane.
      </div>
    </Modal>
  );
}
