import { useState, type ReactNode } from "react";
import { Crop, Eraser, Loader2, PaintBucket, Scissors } from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { buildPdf } from "../lib/export";
import { parseRange } from "../lib/print";
import { baseName, bytesToFile, downloadBlob, makeZip } from "../lib/tools";
import {
  SANITIZE_LABELS,
  addBackground,
  cropPdf,
  planSplit,
  sanitizePdf,
  splitPdf,
  type SanitizeOpts,
  type SplitMode,
} from "../lib/docTools";
import { Modal, ghost, primary } from "./AppDialogs";

export type DocToolId = "split" | "crop" | "sanitize" | "background";

const inp = "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]";
const lab = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]";
const sec = "h-8 rounded-full border border-[#c9c9c9] px-4 text-[13px] font-semibold hover:bg-[#f3f3f3]";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <span className={lab}>{label}</span>
      {children}
    </div>
  );
}

/** zakres stron „1-3, 7” → numery; pusty = wszystkie */
function pagesOf(range: string, total: number): number[] {
  if (!range.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const r = parseRange(range, total);
  if (!r || !r.length) throw new Error("Niepoprawny zakres stron.");
  return r;
}

/* ------------------------------------------------------------------ */
/* Podziel dokument                                                     */
/* ------------------------------------------------------------------ */

function SplitDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { openFiles } = useStore();
  const [mode, setMode] = useState<SplitMode>("every");
  const [n, setN] = useState(1);
  const [ranges, setRanges] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const total = doc.pages.length;

  let preview = "";
  try {
    preview = `Powstanie plików: ${planSplit(total, mode, n, ranges || "1").length}`;
  } catch (e) {
    preview = (e as Error).message;
  }

  const run = async (target: "zip" | "tabs") => {
    setBusy(true);
    setMsg("");
    try {
      const parts = planSplit(total, mode, n, ranges);
      const bytes = await buildPdf(doc);
      const files = await splitPdf(bytes, parts);
      const base = baseName(doc.name);
      if (target === "zip") {
        downloadBlob(`${base} (podzielony).zip`, makeZip(files.map((f) => ({ name: `${base} - ${f.name}`, bytes: f.bytes }))), "application/zip");
        setMsg(`Zapisano archiwum ZIP (${files.length} plików).`);
      } else {
        if (files.length > 12 && !window.confirm(`Otworzyć ${files.length} kart naraz?`)) return;
        await openFiles(files.map((f) => bytesToFile(f.bytes, `${base} - ${f.name}`)));
        onClose();
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Podziel dokument"
      icon={<Scissors size={18} />}
      onClose={onClose}
      footer={
        <>
          {msg && <span className="mr-auto text-[12px] font-semibold text-[#555]">{msg}</span>}
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button className={sec} disabled={busy} onClick={() => void run("tabs")}>
            Otwórz w kartach
          </button>
          <button className={primary} disabled={busy} onClick={() => void run("zip")}>
            {busy && <Loader2 size={14} className="animate-spin" />} Zapisz jako ZIP
          </button>
        </>
      }
    >
      <div className="mb-4 rounded-lg bg-[#f4f6fa] px-3 py-2 text-[13px]">
        Dokument <b>{doc.name}</b> ma <b>{total}</b> str. Bieżące zmiany (kolejność, obroty, edycje) są uwzględnione.
      </div>
      <Row label="Sposób podziału">
        <div className="flex flex-col gap-2 text-[13px]">
          <label className="flex items-center gap-2">
            <input type="radio" className="accent-[#1473e6]" checked={mode === "every"} onChange={() => setMode("every")} />
            Co
            <input type="number" min={1} max={total} value={n} disabled={mode !== "every"} onChange={(e) => setN(Math.max(1, +e.target.value || 1))} className={inp + " w-[70px]"} />
            stron
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" className="accent-[#1473e6]" checked={mode === "single"} onChange={() => setMode("single")} />
            Każda strona osobno
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" className="accent-[#1473e6]" checked={mode === "ranges"} onChange={() => setMode("ranges")} />
            Własne zakresy
            <input value={ranges} disabled={mode !== "ranges"} placeholder="np. 1-3, 4-4, 5-10" onChange={(e) => setRanges(e.target.value)} className={inp + " w-[200px]"} />
          </label>
        </div>
      </Row>
      <div className="text-[12px] text-[#666]">{preview}</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Wynik jako nowy dokument – wspólny szkielet                           */
/* ------------------------------------------------------------------ */

function ResultFooter({ msg, busy, onClose, onRun, res, out, label }: { msg: string; busy: boolean; onClose: () => void; onRun: () => void; res: Uint8Array | null; out: string; label: string }) {
  const { openFiles } = useStore();
  return (
    <>
      {msg && <span className="mr-auto text-[12px] font-semibold text-[#555]">{msg}</span>}
      <button className={ghost} onClick={onClose}>
        Zamknij
      </button>
      {res ? (
        <>
          <button className={sec} onClick={() => downloadBlob(out, res, "application/pdf")}>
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
        <button className={primary} disabled={busy} onClick={onRun}>
          {busy && <Loader2 size={14} className="animate-spin" />} {label}
        </button>
      )}
    </>
  );
}

function useResult(doc: DocState, work: (bytes: Uint8Array) => Promise<{ bytes: Uint8Array; msg?: string }>) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<Uint8Array | null>(null);
  const run = async () => {
    setBusy(true);
    setMsg("");
    try {
      const r = await work(await buildPdf(doc));
      setRes(r.bytes);
      setMsg(r.msg ?? "Gotowe.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, res, run, reset: () => setRes(null) };
}

/* ------------------------------------------------------------------ */
/* Kadruj strony                                                        */
/* ------------------------------------------------------------------ */

function CropDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const [m, setM] = useState({ top: 10, right: 10, bottom: 10, left: 10 });
  const [range, setRange] = useState("");
  const total = doc.pages.length;
  const r = useResult(doc, async (bytes) => {
    const pages = pagesOf(range, total);
    return { bytes: await cropPdf(bytes, pages, m), msg: `Przycięto ${pages.length} str.` };
  });
  const num = (k: keyof typeof m) => (
    <input type="number" min={0} step={1} value={m[k]} onChange={(e) => (setM({ ...m, [k]: Math.max(0, +e.target.value || 0) }), r.reset())} className={inp + " w-[80px]"} />
  );
  return (
    <Modal title="Kadruj strony" icon={<Crop size={18} />} onClose={onClose} footer={<ResultFooter {...r} onClose={onClose} onRun={r.run} out={`${baseName(doc.name)} (przycięty).pdf`} label="Przytnij" />}>
      <Row label="Marginesy do odcięcia (mm)">
        <div className="grid max-w-[300px] grid-cols-2 gap-2 text-[13px]">
          <label className="flex items-center justify-between gap-2">Góra {num("top")}</label>
          <label className="flex items-center justify-between gap-2">Prawa {num("right")}</label>
          <label className="flex items-center justify-between gap-2">Dół {num("bottom")}</label>
          <label className="flex items-center justify-between gap-2">Lewa {num("left")}</label>
        </div>
      </Row>
      <Row label="Strony (puste = wszystkie)">
        <input value={range} onChange={(e) => (setRange(e.target.value), r.reset())} placeholder={`np. 1-3, 7 (z ${total})`} className={inp + " w-[220px]"} />
      </Row>
      <div className="text-[11.5px] text-[#888]">Zmienia widoczny obszar strony (CropBox). Treść poza kadrem nie jest usuwana. Wynik otwiera się jako nowy dokument.</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Tło strony                                                           */
/* ------------------------------------------------------------------ */

function BackgroundDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const [color, setColor] = useState("#fff8dc");
  const [range, setRange] = useState("");
  const total = doc.pages.length;
  const r = useResult(doc, async (bytes) => {
    const pages = pagesOf(range, total);
    return { bytes: await addBackground(bytes, pages, color), msg: `Dodano tło na ${pages.length} str.` };
  });
  return (
    <Modal title="Tło strony" icon={<PaintBucket size={18} />} onClose={onClose} footer={<ResultFooter {...r} onClose={onClose} onRun={r.run} out={`${baseName(doc.name)} (tło).pdf`} label="Dodaj tło" />}>
      <Row label="Kolor tła">
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={(e) => (setColor(e.target.value), r.reset())} className="h-8 w-12 cursor-pointer rounded border border-[#c9c9c9]" />
          <input value={color} onChange={(e) => (setColor(e.target.value), r.reset())} className={inp + " w-[110px]"} />
        </div>
      </Row>
      <Row label="Strony (puste = wszystkie)">
        <input value={range} onChange={(e) => (setRange(e.target.value), r.reset())} placeholder={`np. 1-3, 7 (z ${total})`} className={inp + " w-[220px]"} />
      </Row>
      <div className="text-[11.5px] text-[#888]">Tło leży pod treścią strony. Wynik otwiera się jako nowy dokument.</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Oczyść dokument                                                      */
/* ------------------------------------------------------------------ */

function SanitizeDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const [o, setO] = useState<SanitizeOpts>({ info: true, xmp: true, scripts: true, attachments: true, outline: false, thumbs: true });
  const r = useResult(doc, async (bytes) => {
    const x = await sanitizePdf(bytes, o);
    return { bytes: x.bytes, msg: x.removed.length ? `Usunięto: ${x.removed.join(", ")}.` : "Nie znaleziono nic do usunięcia." };
  });
  return (
    <Modal title="Usuń ukryte informacje" icon={<Eraser size={18} />} onClose={onClose} footer={<ResultFooter {...r} onClose={onClose} onRun={r.run} out={`${baseName(doc.name)} (oczyszczony).pdf`} label="Oczyść" />}>
      <Row label="Co usunąć">
        <div className="flex flex-col gap-1.5 text-[13px]">
          {(Object.keys(SANITIZE_LABELS) as (keyof SanitizeOpts)[]).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" className="accent-[#1473e6]" checked={o[k]} onChange={(e) => (setO({ ...o, [k]: e.target.checked }), r.reset())} />
              {SANITIZE_LABELS[k]}
            </label>
          ))}
        </div>
      </Row>
      <div className="text-[11.5px] text-[#888]">Podpisy cyfrowe nie przetrwają zmian w pliku. Wynik otwiera się jako nowy dokument – bieżący zostaje bez zmian.</div>
    </Modal>
  );
}

export function DocToolDialog({ tool, doc, onClose }: { tool: DocToolId; doc: DocState; onClose: () => void }) {
  if (tool === "split") return <SplitDialog doc={doc} onClose={onClose} />;
  if (tool === "crop") return <CropDialog doc={doc} onClose={onClose} />;
  if (tool === "background") return <BackgroundDialog doc={doc} onClose={onClose} />;
  return <SanitizeDialog doc={doc} onClose={onClose} />;
}
