import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FileArchive, FileOutput, FilePlus2, Loader2, PenTool, ScanText, Stamp } from "lucide-react";
import { useStore } from "../store";
import type { DocState, ImageEdit, PageItem } from "../lib/types";
import { buildPdf } from "../lib/export";
import { getSource, uid } from "../lib/pdf";
import { parseRange } from "../lib/print";
import { PAPER_IDS, PAPERS, type PaperId } from "../lib/printEngine";
import {
  COMPRESS_LEVELS,
  STAMPS,
  baseName,
  bytesToFile,
  canvasToImage,
  compressPdf,
  createBlankPdf,
  createFromImages,
  createFromText,
  downloadBlob,
  extractPages,
  extractText,
  fillFormFields,
  fmtSize,
  listFormFields,
  makeZip,
  ocrPdf,
  renderPagesToImages,
  renderTextImage,
  type CompressLevel,
  type FormFieldInfo,
  type OcrProgress,
} from "../lib/tools";
import { dataUrlToBytes, removeImgStamp, useImgStamps } from "../lib/imgStamps";
import { Modal, ghost, primary } from "./AppDialogs";
import { PageFace } from "./PageFace";
import { openDialog } from "./SignatureBar";
import { DocToolDialog, type DocToolId } from "./DocToolDialogs";
import { ConvertFromDialog, ConvertToDialog } from "./ConvertDialogs";

export type ToolId = "export" | "create" | "compress" | "fill" | "stamp" | "ocr" | "toPdf" | `convert${string}` | DocToolId;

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

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="mb-4 inline-flex rounded-lg bg-[#efefef] p-0.5">
      {items.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`h-7 rounded-md px-3 text-[12.5px] font-semibold ${value === v ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** which pages: all / current / range */
function usePageScope(total: number, current: number) {
  const [mode, setMode] = useState<"all" | "cur" | "range">("all");
  const [range, setRange] = useState("");
  const pages = useMemo(() => {
    if (mode === "all") return Array.from({ length: total }, (_, i) => i + 1);
    if (mode === "cur") return [Math.min(total, current + 1)];
    return parseRange(range, total) ?? [];
  }, [mode, range, total, current]);
  const ui = (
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
            <input type="radio" className="accent-[#1473e6]" checked={mode === v} onChange={() => setMode(v)} /> {l}
          </label>
        ))}
        {mode === "range" && <input value={range} onChange={(e) => setRange(e.target.value)} placeholder="np. 1-3, 7" className={`${inp} w-32`} />}
      </div>
      {mode === "range" && !pages.length && <div className="mt-1 text-[12px] text-[#c0392b]">Niepoprawny zakres stron.</div>}
    </Row>
  );
  return { pages, ui };
}

/** unrotated page preview; click sets the centre of the placed object (fractions 0-1) */
function PlaceBox({ page, pos, onPos, img, width = 340 }: { page: PageItem; pos: { x: number; y: number }; onPos: (p: { x: number; y: number }) => void; img?: { url: string; w: number; h: number } | null; width?: number }) {
  const flat = useMemo(() => ({ ...page, rotation: 0 }), [page]);
  const h = (page.h * width) / page.w;
  return (
    <div
      className="relative cursor-crosshair select-none overflow-hidden bg-white shadow-[0_1px_6px_rgba(0,0,0,0.35)]"
      style={{ width, height: h }}
      onMouseDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onPos({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) });
      }}
    >
      <PageFace page={flat} width={width} />
      {img && (
        <img
          src={img.url}
          alt=""
          draggable={false}
          className="pointer-events-none absolute"
          style={{ width: (img.w / page.w) * width, left: pos.x * width - ((img.w / page.w) * width) / 2, top: pos.y * h - (((img.h / page.h) * h)) / 2, outline: "1px dashed #1473e6" }}
        />
      )}
      {!img && <div className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1473e6]" style={{ left: pos.x * width, top: pos.y * h }} />}
    </div>
  );
}

function PosGrid({ onPos }: { onPos: (p: { x: number; y: number }) => void }) {
  const pts = [0.15, 0.5, 0.85];
  return (
    <div className="inline-grid grid-cols-3 gap-1" title="Szybkie położenie">
      {pts.flatMap((y) => pts.map((x) => <button key={`${x}${y}`} onClick={() => onPos({ x, y })} className="h-5 w-5 rounded border border-[#c9c9c9] bg-white hover:bg-[#e7f0fd]" aria-label="Ustaw położenie" />))}
    </div>
  );
}

/** adds the same image to the chosen pages; position = centre as fractions of the page */
function useAddImages() {
  const { setPageObjects } = useStore();
  return (doc: DocState, pages: number[], img: { bytes: Uint8Array; w: number; h: number; url: string }, pos: { x: number; y: number }, label: string, opacity = 1) => {
    for (const n of pages) {
      const p = doc.pages[n - 1];
      if (!p) continue;
      const item: ImageEdit = {
        id: uid("im"),
        x: Math.max(0, pos.x * p.w - img.w / 2),
        y: Math.max(0, pos.y * p.h - img.h / 2),
        w: img.w,
        h: img.h,
        bytes: img.bytes,
        mime: "image/png",
        url: img.url,
        opacity,
      };
      setPageObjects(doc.id, p.id, { images: [...(p.images ?? []), item] }, label);
    }
  };
}

/* ------------------------------------------------------------------ */
/* Eksportuj plik PDF                                                   */
/* ------------------------------------------------------------------ */

function ExportDialog({ doc, current, onClose }: { doc: DocState; current: number; onClose: () => void }) {
  const [fmt, setFmt] = useState<"pdf" | "png" | "jpeg" | "txt">("pdf");
  const [dpi, setDpi] = useState(150);
  const [name, setName] = useState(baseName(doc.name));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const scope = usePageScope(doc.pages.length, current);

  const run = async () => {
    setBusy(true);
    setMsg("Przygotowywanie dokumentu…");
    try {
      const bytes = await buildPdf(doc);
      const pages = scope.pages;
      if (fmt === "pdf") {
        const out = pages.length === doc.pages.length ? bytes : await extractPages(bytes, pages);
        downloadBlob(`${name}.pdf`, out, "application/pdf");
        setMsg(`Zapisano PDF (${fmtSize(out.length)}, stron: ${pages.length}).`);
      } else if (fmt === "txt") {
        const text = await extractText(bytes, pages);
        downloadBlob(`${name}.txt`, new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" }));
        setMsg("Zapisano tekst dokumentu.");
      } else {
        const files = await renderPagesToImages(bytes, pages, dpi, fmt, name, (d, t) => setMsg(`Renderowanie stron: ${d} z ${t}…`));
        if (files.length === 1) downloadBlob(files[0].name, files[0].bytes, fmt === "png" ? "image/png" : "image/jpeg");
        else downloadBlob(`${name}.zip`, makeZip(files), "application/zip");
        setMsg(files.length === 1 ? "Zapisano obraz strony." : `Zapisano archiwum ZIP z ${files.length} obrazami.`);
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Eksportuj plik PDF"
      icon={<FileOutput size={18} />}
      onClose={onClose}
      footer={
        <>
          {msg ? <span className="mr-auto text-[12px] font-semibold text-[#2d7a5a]">{msg}</span> : <button className={`${ghost} mr-auto !text-[#1473e6]`} onClick={() => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: "tool-convert" }))}>Word, Excel, PowerPoint i inne formaty…</button>}
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button className={primary} onClick={run} disabled={busy || !scope.pages.length}>
            {busy && <Loader2 size={14} className="animate-spin" />} Eksportuj
          </button>
        </>
      }
    >
      <Row label="Format">
        <Tabs
          value={fmt}
          onChange={setFmt}
          items={[
            ["pdf", "PDF"],
            ["png", "Obrazy PNG"],
            ["jpeg", "Obrazy JPEG"],
            ["txt", "Tekst (TXT)"],
          ]}
        />
        <div className="text-[12px] text-[#777]">
          {fmt === "pdf" && "Zapisuje kopię dokumentu z wprowadzonymi zmianami (także tylko wybrane strony)."}
          {(fmt === "png" || fmt === "jpeg") && "Każda strona jako osobny obraz; przy wielu stronach powstaje archiwum ZIP."}
          {fmt === "txt" && "Wyciąga tekst ze stron (dokumenty skanowane najpierw przepuść przez „Skanuj i wykonaj OCR”)."}
        </div>
      </Row>
      {scope.ui}
      {(fmt === "png" || fmt === "jpeg") && (
        <Row label="Rozdzielczość">
          <select className={inp} value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
            {[72, 100, 150, 200, 300, 600].map((d) => (
              <option key={d} value={d}>
                {d} dpi
              </option>
            ))}
          </select>
        </Row>
      )}
      <Row label="Nazwa pliku">
        <input value={name} onChange={(e) => setName(e.target.value)} className={`${inp} w-full`} />
      </Row>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Utwórz plik PDF                                                      */
/* ------------------------------------------------------------------ */

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { openFiles, notify } = useStore();
  const [src, setSrc] = useState<"blank" | "images" | "text">("blank");
  const [paper, setPaper] = useState<PaperId>("A4");
  const [land, setLand] = useState<"auto" | "p" | "l">("p");
  const [count, setCount] = useState(1);
  const [files, setFiles] = useState<File[]>([]);
  const [fit, setFit] = useState<"fit" | "image">("fit");
  const [text, setText] = useState("");
  const [fontSize, setFontSize] = useState(11);
  const [font, setFont] = useState<"arial" | "times" | "courier">("arial");
  const [name, setName] = useState("Nowy dokument");
  const [download, setDownload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async () => {
    setBusy(true);
    setMsg("");
    try {
      let bytes: Uint8Array;
      if (src === "blank") bytes = await createBlankPdf(paper, land === "l", Math.max(1, Math.min(500, count)));
      else if (src === "images") {
        if (!files.length) throw new Error("Wybierz co najmniej jeden obraz.");
        bytes = await createFromImages(files, fit, paper, land === "auto" ? "auto" : land === "l", 10);
      } else {
        if (!text.trim()) throw new Error("Wpisz lub wklej tekst dokumentu.");
        bytes = await createFromText(text, paper, fontSize, font);
      }
      const file = bytesToFile(bytes, name || "Nowy dokument");
      await openFiles([file]);
      if (download) downloadBlob(file.name, bytes, "application/pdf");
      notify(`Utworzono „${file.name}”.`);
      onClose();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Utwórz plik PDF"
      icon={<FilePlus2 size={18} />}
      onClose={onClose}
      footer={
        <>
          {msg && <span className="mr-auto text-[12px] font-semibold text-[#c0392b]">{msg}</span>}
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} onClick={run} disabled={busy}>
            {busy && <Loader2 size={14} className="animate-spin" />} Utwórz
          </button>
        </>
      }
    >
      <Tabs
        value={src}
        onChange={setSrc}
        items={[
          ["blank", "Pusty dokument"],
          ["images", "Z obrazów"],
          ["text", "Z tekstu"],
        ]}
      />
      <div className="grid grid-cols-2 gap-x-4">
        <Row label="Papier">
          <select className={`${inp} w-full`} value={paper} onChange={(e) => setPaper(e.target.value as PaperId)}>
            {PAPER_IDS.map((id) => (
              <option key={id} value={id}>
                {PAPERS[id].label}
              </option>
            ))}
          </select>
        </Row>
        {src !== "text" && (
          <Row label="Orientacja">
            <select className={`${inp} w-full`} value={land} onChange={(e) => setLand(e.target.value as "auto" | "p" | "l")}>
              {src === "images" && <option value="auto">Automatycznie</option>}
              <option value="p">Pionowo</option>
              <option value="l">Poziomo</option>
            </select>
          </Row>
        )}
      </div>
      {src === "blank" && (
        <Row label="Liczba stron">
          <input type="number" min={1} max={500} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} className={`${inp} w-24`} />
        </Row>
      )}
      {src === "images" && (
        <>
          <Row label="Obrazy (PNG, JPEG, GIF, BMP, WebP)">
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
            <button className="h-8 rounded-md border border-[#c9c9c9] px-3 text-[13px] font-semibold hover:bg-[#f3f3f3]" onClick={() => fileRef.current?.click()}>
              Wybierz obrazy…
            </button>
            <span className="ml-3 text-[12.5px] text-[#666]">{files.length ? `${files.length} plik(ów)` : "nie wybrano"}</span>
          </Row>
          <Row label="Rozmiar strony">
            <select className={`${inp} w-full`} value={fit} onChange={(e) => setFit(e.target.value as "fit" | "image")}>
              <option value="fit">Dopasuj obraz do wybranego papieru</option>
              <option value="image">Strona wielkości obrazu</option>
            </select>
          </Row>
        </>
      )}
      {src === "text" && (
        <>
          <Row label="Tekst dokumentu">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} className="w-full rounded-md border border-[#c9c9c9] p-2 text-[13px] outline-none focus:border-[#1473e6]" placeholder="Wklej lub wpisz tekst…" />
            <button
              className="mt-1 text-[12px] text-[#1473e6] underline"
              onClick={() => {
                const i = document.createElement("input");
                i.type = "file";
                i.accept = ".txt,text/plain";
                i.onchange = async () => i.files?.[0] && setText(await i.files[0].text());
                i.click();
              }}
            >
              Wczytaj z pliku .txt…
            </button>
          </Row>
          <div className="grid grid-cols-2 gap-x-4">
            <Row label="Czcionka">
              <select className={`${inp} w-full`} value={font} onChange={(e) => setFont(e.target.value as "arial" | "times" | "courier")}>
                <option value="arial">Arial</option>
                <option value="times">Times New Roman</option>
                <option value="courier">Courier New</option>
              </select>
            </Row>
            <Row label="Rozmiar (pt)">
              <input type="number" min={6} max={48} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value) || 11)} className={`${inp} w-24`} />
            </Row>
          </div>
        </>
      )}
      <Row label="Nazwa pliku">
        <input value={name} onChange={(e) => setName(e.target.value)} className={`${inp} w-full`} />
      </Row>
      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input type="checkbox" className="accent-[#1473e6]" checked={download} onChange={(e) => setDownload(e.target.checked)} /> Zapisz też na dysku
      </label>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Kompresuj plik PDF                                                   */
/* ------------------------------------------------------------------ */

function CompressDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { openFiles } = useStore();
  const [level, setLevel] = useState<CompressLevel>("medium");
  const [orig, setOrig] = useState<Uint8Array | null>(null);
  const [res, setRes] = useState<Uint8Array | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    buildPdf(doc)
      .then((b) => alive && setOrig(b))
      .catch((e) => alive && setMsg((e as Error).message));
    return () => {
      alive = false;
    };
  }, [doc]);
  useEffect(() => setRes(null), [level]);

  const run = async () => {
    if (!orig) return;
    setBusy(true);
    setMsg("");
    try {
      setRes(await compressPdf(orig, level, (d, t) => setMsg(`Strona ${d} z ${t}…`)));
      setMsg("");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const out = `${baseName(doc.name)} (mniejszy).pdf`;
  const saved = orig && res ? Math.round((1 - res.length / orig.length) * 100) : 0;

  return (
    <Modal
      title="Kompresuj plik PDF"
      icon={<FileArchive size={18} />}
      onClose={onClose}
      footer={
        <>
          {msg && <span className="mr-auto text-[12px] font-semibold text-[#555]">{msg}</span>}
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          {res ? (
            <>
              <button className="h-8 rounded-full border border-[#c9c9c9] px-4 text-[13px] font-semibold hover:bg-[#f3f3f3]" onClick={() => downloadBlob(out, res, "application/pdf")}>
                Zapisz plik
              </button>
              <button
                className={primary}
                onClick={async () => {
                  await openFiles([bytesToFile(res, out)]);
                  onClose();
                }}
              >
                Otwórz w nowej karcie
              </button>
            </>
          ) : (
            <button className={primary} onClick={run} disabled={busy || !orig}>
              {busy && <Loader2 size={14} className="animate-spin" />} Kompresuj
            </button>
          )}
        </>
      }
    >
      <div className="mb-4 rounded-lg bg-[#f4f6fa] px-3 py-2 text-[13px]">
        Rozmiar obecnego dokumentu: <b>{orig ? fmtSize(orig.length) : "…"}</b>
        {res && orig && (
          <>
            {" "}
            → po kompresji: <b className="text-[#1a8f3c]">{fmtSize(res.length)}</b> ({saved >= 0 ? `−${saved}%` : `+${-saved}%`})
          </>
        )}
      </div>
      <Row label="Poziom kompresji">
        <div className="flex flex-col gap-2">
          {(Object.keys(COMPRESS_LEVELS) as CompressLevel[]).map((k) => (
            <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-lg border-2 p-2.5 ${level === k ? "border-[#1473e6] bg-[#eaf2fe]" : "border-[#e3e3e3]"}`}>
              <input type="radio" className="mt-1 accent-[#1473e6]" checked={level === k} onChange={() => setLevel(k)} />
              <span>
                <span className="block text-[13px] font-bold">{COMPRESS_LEVELS[k].label}</span>
                <span className="block text-[12px] text-[#666]">{COMPRESS_LEVELS[k].desc}</span>
              </span>
            </label>
          ))}
        </div>
      </Row>
      <div className="text-[11.5px] text-[#888]">Wynik otwiera się jako nowy dokument – bieżący pozostaje bez zmian. Podpisy cyfrowe nie przetrwają kompresji.</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Wypełnij i podpisz                                                   */
/* ------------------------------------------------------------------ */

type FillKind = "text" | "date" | "tick" | "cross" | "typed" | "draw";

function SignPad({ onChange }: { onChange: (c: HTMLCanvasElement | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const pt = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * ref.current!.width, y: ((e.clientY - r.top) / r.height) * ref.current!.height };
  };
  return (
    <div>
      <canvas
        ref={ref}
        width={560}
        height={180}
        className="w-full touch-none rounded-md border border-dashed border-[#9bb] bg-white"
        style={{ cursor: "crosshair" }}
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const c = ref.current!.getContext("2d")!;
          const p = pt(e);
          c.lineWidth = 4;
          c.lineCap = "round";
          c.lineJoin = "round";
          c.strokeStyle = "#0b2f63";
          c.beginPath();
          c.moveTo(p.x, p.y);
          c.lineTo(p.x + 0.1, p.y + 0.1);
          c.stroke();
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const c = ref.current!.getContext("2d")!;
          const p = pt(e);
          c.lineTo(p.x, p.y);
          c.stroke();
          dirty.current = true;
        }}
        onPointerUp={() => {
          drawing.current = false;
          if (dirty.current) onChange(ref.current);
        }}
      />
      <button
        className="mt-1 text-[12px] text-[#1473e6] underline"
        onClick={() => {
          const c = ref.current!;
          c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
          dirty.current = false;
          onChange(null);
        }}
      >
        Wyczyść podpis
      </button>
    </div>
  );
}

function FillSignDialog({ doc, current, onClose }: { doc: DocState; current: number; onClose: () => void }) {
  const { openFiles, notify } = useStore();
  const add = useAddImages();
  const [tab, setTab] = useState<"add" | "form">("add");

  // form fields
  const formBytes = useMemo(() => {
    const ids = [...new Set(doc.pages.map((p) => p.src))];
    return ids.length === 1 && ids[0] ? getSource(ids[0])?.bytes : undefined;
  }, [doc.pages]);
  const [fields, setFields] = useState<FormFieldInfo[] | null>(null);
  const [vals, setVals] = useState<Record<string, string | boolean>>({});
  const [flatten, setFlatten] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (tab !== "form" || fields || !formBytes) return;
    listFormFields(formBytes)
      .then((f) => {
        setFields(f);
        setVals(Object.fromEntries(f.map((x) => [x.name, x.value])));
      })
      .catch(() => setFields([]));
  }, [tab, fields, formBytes]);

  // objects
  const [kind, setKind] = useState<FillKind>("text");
  const [text, setText] = useState("");
  const [size, setSize] = useState(14);
  const [color, setColor] = useState("#0b2f63");
  const [pageNo, setPageNo] = useState(Math.min(doc.pages.length, current + 1));
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [pad, setPad] = useState<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<{ bytes: Uint8Array; w: number; h: number; url: string } | null>(null);
  const page = doc.pages[pageNo - 1];

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = new Date().toLocaleDateString("pl-PL");
      let r: typeof img = null;
      if (kind === "text") r = text.trim() ? await renderTextImage({ lines: text.split("\n"), color, size, align: "left" }) : null;
      else if (kind === "date") r = await renderTextImage({ lines: [text.trim() || today], color, size, align: "left" });
      else if (kind === "tick") r = await renderTextImage({ lines: ["✔"], color, size: size * 1.2, font: '"Segoe UI Symbol", "Noto Sans Symbols2", Arial, sans-serif' });
      else if (kind === "cross") r = await renderTextImage({ lines: ["✘"], color, size: size * 1.2, font: '"Segoe UI Symbol", "Noto Sans Symbols2", Arial, sans-serif' });
      else if (kind === "typed") r = text.trim() ? await renderTextImage({ lines: [text], color, size: size * 2, italic: true, font: '"Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive' }) : null;
      else if (kind === "draw") r = pad ? await canvasToImage(pad, 150) : null;
      if (alive) setImg(r);
    })();
    return () => {
      alive = false;
    };
  }, [kind, text, size, color, pad]);

  const place = () => {
    if (!img || !page) return;
    add(doc, [pageNo], img, pos, kind === "draw" || kind === "typed" ? "Dodaj podpis" : "Wypełnij i podpisz");
    notify("Dodano do strony – możesz przesunąć obiekt w trybie „Edytuj plik PDF”.");
  };
  const applyForm = async () => {
    if (!formBytes) return;
    try {
      const out = await fillFormFields(formBytes, vals, flatten);
      await openFiles([bytesToFile(out, `${baseName(doc.name)} (wypełniony).pdf`)]);
      onClose();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const kinds: [FillKind, string][] = [
    ["text", "Tekst"],
    ["date", "Data"],
    ["tick", "✔"],
    ["cross", "✘"],
    ["typed", "Podpis wpisany"],
    ["draw", "Podpis odręczny"],
  ];

  return (
    <Modal
      title="Wypełnij i podpisz"
      icon={<PenTool size={18} />}
      width={760}
      onClose={onClose}
      footer={
        <>
          {msg && <span className="mr-auto text-[12px] font-semibold text-[#c0392b]">{msg}</span>}
          <button className="mr-auto h-8 rounded-full border border-[#c9c9c9] px-4 text-[13px] font-semibold hover:bg-[#f3f3f3]" onClick={() => (onClose(), openDialog("sign-do"))}>
            Podpisz certyfikatem…
          </button>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          {tab === "add" ? (
            <button className={primary} onClick={place} disabled={!img}>
              Dodaj na stronę {pageNo}
            </button>
          ) : (
            <button className={primary} onClick={applyForm} disabled={!fields?.length}>
              Zastosuj i otwórz
            </button>
          )}
        </>
      }
    >
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ["add", "Dodaj tekst i podpis"],
          ["form", "Pola formularza"],
        ]}
      />
      {tab === "add" ? (
        <div className="flex gap-5">
          <div className="min-w-0 flex-1">
            <Row label="Co dodać">
              <div className="flex flex-wrap gap-1">
                {kinds.map(([k, l]) => (
                  <button key={k} onClick={() => setKind(k)} className={`h-8 rounded-md border px-3 text-[13px] font-semibold ${kind === k ? "border-[#1473e6] bg-[#eaf2fe] text-[#1473e6]" : "border-[#c9c9c9] hover:bg-[#f3f3f3]"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </Row>
            {(kind === "text" || kind === "typed" || kind === "date") && (
              <Row label={kind === "typed" ? "Imię i nazwisko" : kind === "date" ? "Data (puste = dzisiejsza)" : "Tekst"}>
                {kind === "text" ? <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-md border border-[#c9c9c9] p-2 text-[13px] outline-none focus:border-[#1473e6]" /> : <input value={text} onChange={(e) => setText(e.target.value)} className={`${inp} w-full`} />}
              </Row>
            )}
            {kind === "draw" && (
              <Row label="Narysuj podpis myszą lub rysikiem">
                <SignPad onChange={setPad} />
              </Row>
            )}
            {kind !== "draw" && (
              <div className="grid grid-cols-2 gap-x-4">
                <Row label="Rozmiar (pt)">
                  <input type="number" min={6} max={96} value={size} onChange={(e) => setSize(Number(e.target.value) || 14)} className={`${inp} w-24`} />
                </Row>
                <Row label="Kolor">
                  <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-[#c9c9c9] p-0.5" />
                </Row>
              </div>
            )}
            <Row label="Strona">
              <input type="number" min={1} max={doc.pages.length} value={pageNo} onChange={(e) => setPageNo(Math.max(1, Math.min(doc.pages.length, Number(e.target.value) || 1)))} className={`${inp} w-24`} /> <span className="text-[12px] text-[#777]">z {doc.pages.length}</span>
            </Row>
            <div className="flex items-center gap-3 text-[12px] text-[#666]">
              <PosGrid onPos={setPos} /> Kliknij na podglądzie, aby wskazać miejsce.
            </div>
          </div>
          {page && (
            <div className="shrink-0">
              <PlaceBox page={page} pos={pos} onPos={setPos} img={img} width={300} />
            </div>
          )}
        </div>
      ) : !formBytes ? (
        <div className="text-[13px] text-[#777]">Pola formularza są dostępne dla dokumentów pochodzących z jednego pliku PDF.</div>
      ) : !fields ? (
        <div className="flex items-center gap-2 text-[13px] text-[#777]">
          <Loader2 size={15} className="animate-spin" /> Szukanie pól formularza…
        </div>
      ) : !fields.length ? (
        <div className="text-[13px] text-[#777]">Ten dokument nie zawiera pól formularza. Użyj karty „Dodaj tekst i podpis”, aby wpisać dane bezpośrednio na stronie.</div>
      ) : (
        <>
          <div className="flex max-h-[46vh] flex-col gap-2 overflow-auto pr-1">
            {fields.map((f) => (
              <label key={f.name} className="grid grid-cols-[200px_1fr] items-center gap-3 text-[13px]">
                <span className="truncate font-semibold text-[#444]" title={f.name}>
                  {f.name}
                </span>
                {f.kind === "check" ? (
                  <input type="checkbox" className="h-4 w-4 justify-self-start accent-[#1473e6]" checked={!!vals[f.name]} onChange={(e) => setVals({ ...vals, [f.name]: e.target.checked })} />
                ) : f.kind === "choice" ? (
                  <select className={inp} value={String(vals[f.name] ?? "")} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}>
                    <option value="">—</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : f.multiline ? (
                  <textarea rows={3} className="rounded-md border border-[#c9c9c9] p-2 outline-none focus:border-[#1473e6]" value={String(vals[f.name] ?? "")} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} />
                ) : (
                  <input className={inp} value={String(vals[f.name] ?? "")} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} />
                )}
              </label>
            ))}
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" className="accent-[#1473e6]" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /> Spłaszcz formularz (pól nie będzie można już edytować)
          </label>
        </>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Dodaj stempel                                                        */
/* ------------------------------------------------------------------ */

function ImgStampPicker({ current, onPick }: { current: string; onPick: (id: string, s: { bytes: Uint8Array; w: number; h: number; url: string }) => void }) {
  const list = useImgStamps();
  if (!list.length) {
    return <div className="mb-3 rounded-md bg-[#f6f8fb] px-3 py-2 text-[11.5px] text-[#667]">Własne stemple ze zdjęć: użyj narzędzia „Zdjęcie” (lewy pasek) i przycisku „Nowy stempel” – stempel pojawi się tutaj.</div>;
  }
  return (
    <Row label="Własne stemple ze zdjęć">
      <div className="flex flex-wrap gap-1.5">
        {list.map((st) => (
          <div key={st.id} className={`group relative h-12 w-16 overflow-hidden rounded-md border-2 bg-[#f4f4f4] ${current === "img:" + st.id ? "border-[#1473e6]" : "border-[#e0e0e0]"}`}>
            <button
              className="flex h-full w-full items-center justify-center"
              title={st.name}
              onClick={() => {
                const k = Math.min(1, 180 / Math.max(st.w, st.h));
                onPick("img:" + st.id, { bytes: dataUrlToBytes(st.dataUrl), w: Math.round(st.w * k), h: Math.round(st.h * k), url: st.dataUrl });
              }}
            >
              <img src={st.dataUrl} alt={st.name} className="max-h-full max-w-full object-contain" />
            </button>
            <button className="absolute right-0 top-0 hidden rounded-bl bg-white/90 px-1 text-[11px] font-bold text-[#c0392b] group-hover:block" title="Usuń stempel" onClick={() => removeImgStamp(st.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </Row>
  );
}

function StampDialog({ doc, current, onClose }: { doc: DocState; current: number; onClose: () => void }) {
  const add = useAddImages();
  const { notify } = useStore();
  const [preset, setPreset] = useState("approved");
  const [custom, setCustom] = useState("");
  const [color, setColor] = useState(STAMPS[0].color);
  const [size, setSize] = useState(28);
  const [rotate, setRotate] = useState(-15);
  const [opacity, setOpacity] = useState(0.85);
  const [border, setBorder] = useState(true);
  const [withDate, setWithDate] = useState(false);
  const [user, setUser] = useState("");
  const [pos, setPos] = useState({ x: 0.75, y: 0.12 });
  const [img, setImg] = useState<{ bytes: Uint8Array; w: number; h: number; url: string } | null>(null);
  const [previewNo, setPreviewNo] = useState(Math.min(doc.pages.length, current + 1));
  const scope = usePageScope(doc.pages.length, current);
  const page = doc.pages[previewNo - 1];

  const lines = useMemo(() => {
    const base = preset === "custom" ? custom.split("\n").filter(Boolean) : (STAMPS.find((s) => s.id === preset)?.lines ?? []);
    const extra: string[] = [];
    if (withDate) extra.push(new Date().toLocaleDateString("pl-PL"));
    if (user.trim()) extra.push(user.trim());
    return [...base, ...extra];
  }, [preset, custom, withDate, user]);

  useEffect(() => {
    let alive = true;
    if (preset.startsWith("img:")) return;
    if (!lines.length) {
      setImg(null);
      return;
    }
    renderTextImage({ lines, color, size, bold: true, border, rotate, opacity: 1, font: "Arial, Helvetica, sans-serif" }).then((r) => alive && setImg(r));
    return () => {
      alive = false;
    };
  }, [lines, color, size, border, rotate, preset]);

  const choose = (id: string) => {
    setPreset(id);
    const s = STAMPS.find((x) => x.id === id);
    if (s) setColor(s.color);
  };

  return (
    <Modal
      title="Dodaj stempel"
      icon={<Stamp size={18} />}
      width={780}
      onClose={onClose}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button
            className={primary}
            disabled={!img || !scope.pages.length}
            onClick={() => {
              if (!img) return;
              add(doc, scope.pages, img, pos, "Dodaj stempel", opacity);
              notify(`Dodano stempel na ${scope.pages.length === 1 ? "stronę " + scope.pages[0] : scope.pages.length + " stron"}. Możesz go przesunąć w trybie „Edytuj plik PDF”.`);
              onClose();
            }}
          >
            Dodaj stempel
          </button>
        </>
      }
    >
      <div className="flex gap-5">
        <div className="min-w-0 flex-1">
          <ImgStampPicker
            current={preset}
            onPick={(id, im) => {
              setPreset(id);
              setImg(im);
            }}
          />
          <Row label="Stempel">
            <div className="grid grid-cols-3 gap-1.5">
              {STAMPS.map((s) => (
                <button key={s.id} onClick={() => choose(s.id)} className={`h-8 truncate rounded-md border-2 px-1 text-[11px] font-extrabold ${preset === s.id ? "bg-[#f4f8ff]" : "bg-white hover:bg-[#f7f7f7]"}`} style={{ color: s.color, borderColor: preset === s.id ? s.color : "#e0e0e0" }}>
                  {s.label}
                </button>
              ))}
              <button onClick={() => setPreset("custom")} className={`h-8 rounded-md border-2 px-1 text-[11px] font-bold ${preset === "custom" ? "border-[#1473e6] bg-[#f4f8ff] text-[#1473e6]" : "border-[#e0e0e0] text-[#555]"}`}>
                Własny tekst
              </button>
            </div>
          </Row>
          {preset === "custom" && (
            <Row label="Tekst stempla (każda linia osobno)">
              <textarea rows={2} value={custom} onChange={(e) => setCustom(e.target.value)} className="w-full rounded-md border border-[#c9c9c9] p-2 text-[13px] font-bold outline-none focus:border-[#1473e6]" />
            </Row>
          )}
          <div className="grid grid-cols-3 gap-x-3">
            <Row label="Kolor">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-full cursor-pointer rounded border border-[#c9c9c9] p-0.5" />
            </Row>
            <Row label="Rozmiar">
              <input type="number" min={8} max={120} value={size} onChange={(e) => setSize(Number(e.target.value) || 28)} className={`${inp} w-full`} />
            </Row>
            <Row label="Obrót">
              <select className={`${inp} w-full`} value={rotate} onChange={(e) => setRotate(Number(e.target.value))}>
                {[0, 15, -15, 30, -30, 45, -45, 90].map((r) => (
                  <option key={r} value={r}>
                    {r}°
                  </option>
                ))}
              </select>
            </Row>
          </div>
          <Row label={`Przezroczystość: ${Math.round(opacity * 100)}%`}>
            <input type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-full accent-[#1473e6]" />
          </Row>
          <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" className="accent-[#1473e6]" checked={border} onChange={(e) => setBorder(e.target.checked)} /> Ramka
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" className="accent-[#1473e6]" checked={withDate} onChange={(e) => setWithDate(e.target.checked)} /> Dzisiejsza data
            </label>
          </div>
          <Row label="Podpis pod stemplem (opcjonalnie)">
            <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="np. Jan Kowalski" className={`${inp} w-full`} />
          </Row>
          {scope.ui}
          <div className="flex items-center gap-3 text-[12px] text-[#666]">
            <PosGrid onPos={setPos} /> Kliknij na podglądzie, aby wskazać miejsce.
          </div>
        </div>
        {page && (
          <div className="shrink-0">
            <PlaceBox page={page} pos={pos} onPos={setPos} img={img ? { ...img } : null} width={290} />
            <div className="mt-2 flex items-center gap-2 text-[12px] text-[#666]">
              Podgląd strony:
              <input type="number" min={1} max={doc.pages.length} value={previewNo} onChange={(e) => setPreviewNo(Math.max(1, Math.min(doc.pages.length, Number(e.target.value) || 1)))} className={`${inp} !h-7 w-16`} />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Skanuj i wykonaj OCR                                                 */
/* ------------------------------------------------------------------ */

const OCR_LANGS: [string, string][] = [
  ["pol+eng", "Polski + angielski"],
  ["pol", "Polski"],
  ["eng", "Angielski"],
  ["deu+eng", "Niemiecki + angielski"],
  ["fra+eng", "Francuski + angielski"],
  ["rus+eng", "Rosyjski + angielski"],
];

function OcrDialog({ doc, current, onClose }: { doc: DocState; current: number; onClose: () => void }) {
  const { openFiles } = useStore();
  const [lang, setLang] = useState("pol+eng");
  const [dpi, setDpi] = useState(200);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<OcrProgress | null>(null);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<{ bytes: Uint8Array; words: number } | null>(null);
  const cancel = useRef(false);
  const scope = usePageScope(doc.pages.length, current);
  useEffect(
    () => () => {
      cancel.current = true;
    },
    [],
  );

  const run = async () => {
    setBusy(true);
    setErr("");
    setRes(null);
    cancel.current = false;
    try {
      const bytes = await buildPdf(doc);
      setRes(await ocrPdf(bytes, scope.pages, lang, dpi, setProg, () => cancel.current));
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      setErr(/fetch|network|load|Failed|NetworkError/i.test(m) ? `Nie udało się pobrać danych języka (potrzebne jest połączenie z internetem przy pierwszym użyciu). ${m}` : m);
    } finally {
      setBusy(false);
    }
  };
  const out = `${baseName(doc.name)} (OCR).pdf`;
  const pct = prog ? Math.round(((Math.max(0, prog.page - 1) + prog.p) / Math.max(1, prog.total)) * 100) : 0;

  return (
    <Modal
      title="Skanuj i wykonaj OCR"
      icon={<ScanText size={18} />}
      onClose={() => {
        cancel.current = true;
        onClose();
      }}
      footer={
        <>
          <button
            className={ghost}
            onClick={() => {
              cancel.current = true;
              onClose();
            }}
          >
            {busy ? "Przerwij" : "Zamknij"}
          </button>
          {res ? (
            <>
              <button className="h-8 rounded-full border border-[#c9c9c9] px-4 text-[13px] font-semibold hover:bg-[#f3f3f3]" onClick={() => downloadBlob(out, res.bytes, "application/pdf")}>
                Zapisz plik
              </button>
              <button
                className={primary}
                onClick={async () => {
                  await openFiles([bytesToFile(res.bytes, out)]);
                  onClose();
                }}
              >
                Otwórz w nowej karcie
              </button>
            </>
          ) : (
            <button className={primary} onClick={run} disabled={busy || !scope.pages.length}>
              {busy && <Loader2 size={14} className="animate-spin" />} Rozpoznaj tekst
            </button>
          )}
        </>
      }
    >
      <p className="mb-4 text-[12.5px] leading-snug text-[#666]">
        OCR rozpoznaje tekst na zeskanowanych stronach i dodaje go jako niewidoczną warstwę – dokument staje się przeszukiwalny, a tekst da się zaznaczyć i skopiować. Wygląd stron się nie zmienia. Wynik otwiera się jako nowy dokument.
      </p>
      {scope.ui}
      <div className="grid grid-cols-2 gap-x-4">
        <Row label="Język dokumentu">
          <select className={`${inp} w-full`} value={lang} onChange={(e) => setLang(e.target.value)} disabled={busy}>
            {OCR_LANGS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Rozdzielczość analizy">
          <select className={`${inp} w-full`} value={dpi} onChange={(e) => setDpi(Number(e.target.value))} disabled={busy}>
            <option value={150}>150 dpi (szybko)</option>
            <option value={200}>200 dpi</option>
            <option value={300}>300 dpi (dokładnie)</option>
          </select>
        </Row>
      </div>
      {busy && prog && (
        <div className="mb-2">
          <div className="mb-1 text-[12.5px] text-[#555]">
            {prog.status} {prog.page > 0 && `(strona ${prog.page} z ${prog.total})`}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#e5e5e5]">
            <div className="h-full bg-[#2d9d78] transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {res && <div className="rounded-lg bg-[#eaf7ee] px-3 py-2 text-[13px] font-semibold text-[#17562b]">Gotowe – rozpoznano słów: {res.words}.</div>}
      {err && <div className="rounded-lg bg-[#fdeceb] px-3 py-2 text-[12.5px] text-[#8a1f14]">{err}</div>}
      <div className="mt-3 text-[11.5px] text-[#888]">Przy pierwszym użyciu dane języka są pobierane z internetu (kilka MB) i zapamiętywane w przeglądarce.</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

export function ToolDialog({ tool, onClose }: { tool: ToolId; onClose: () => void }) {
  const { target, ui } = useStore();
  const current = Math.min(ui.page, Math.max(0, (target?.pages.length ?? 1) - 1));
  if (tool === "create") return <CreateDialog onClose={onClose} />;
  if (tool === "toPdf") return <ConvertToDialog onClose={onClose} />;
  if (!target || !target.pages.length) {
    return (
      <Modal title="Brak dokumentu" icon={<FileOutput size={18} />} onClose={onClose} footer={<button className={ghost} onClick={onClose}>Zamknij</button>}>
        <div className="text-[13px] text-[#555]">Otwórz najpierw plik PDF, aby użyć tego narzędzia.</div>
      </Modal>
    );
  }
  const key = target.id;
  if (tool === "export") return <ExportDialog key={key} doc={target} current={current} onClose={onClose} />;
  if (tool.startsWith("convert")) return <ConvertFromDialog key={key + tool} doc={target} current={current} initial={tool.slice(8)} onClose={onClose} />;
  if (tool === "compress") return <CompressDialog key={key} doc={target} onClose={onClose} />;
  if (tool === "split" || tool === "crop" || tool === "sanitize" || tool === "background") return <DocToolDialog key={key} tool={tool} doc={target} onClose={onClose} />;
  if (tool === "fill") return <FillSignDialog key={key} doc={target} current={current} onClose={onClose} />;
  if (tool === "stamp") return <StampDialog key={key} doc={target} current={current} onClose={onClose} />;
  return <OcrDialog key={key} doc={target} current={current} onClose={onClose} />;
}

