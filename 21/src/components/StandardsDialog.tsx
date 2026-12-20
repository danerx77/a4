import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileCheck2, Loader2, XCircle } from "lucide-react";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check } from "./printUi";
import { useStore } from "../store";
import { buildPdf, downloadBytes } from "../lib/export";
import { STANDARDS, convertToStandard, inspectPdf, stdById, type Check as Chk, type StdId } from "../lib/pdfStandards";

const ICON = {
  ok: <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#2d9d78]" />,
  warn: <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#d98e00]" />,
  fail: <XCircle size={15} className="mt-0.5 shrink-0 text-[#d7373f]" />,
};

/** Standardy PDF/A i PDF/X: kontrola zgodności otwartego dokumentu i konwersja z zapisem wyniku. */
export function StandardsDialog({ onClose, initial = "pdfa2b" }: { onClose: () => void; initial?: StdId }) {
  const store = useStore();
  const { target } = store;
  const [std, setStd] = useState<StdId>(initial);
  const [checks, setChecks] = useState<Chk[] | null>(null);
  const [declared, setDeclared] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "check" | "convert">("");
  const [err, setErr] = useState("");
  const [openAfter, setOpenAfter] = useState(false);
  const bytesRef = useRef<Uint8Array | null>(null);
  const s = stdById(std);

  // zmiana standardu / dokumentu – raport jest nieaktualny
  useEffect(() => {
    setChecks(null);
    setDone([]);
    setErr("");
  }, [std, target?.id]);

  const current = async () => {
    if (!target) throw new Error("Brak otwartego dokumentu.");
    if (!bytesRef.current) bytesRef.current = await buildPdf(target);
    return bytesRef.current;
  };
  useEffect(() => {
    bytesRef.current = null;
  }, [target]);

  const check = async () => {
    setBusy("check");
    setErr("");
    try {
      const r = await inspectPdf(await current(), std);
      setChecks(r.checks);
      setDeclared(r.declared);
      setDone([]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const convert = async () => {
    if (!target) return;
    setBusy("convert");
    setErr("");
    try {
      const src = await current();
      const res = await convertToStandard(src, std, {});
      const after = await inspectPdf(res.bytes, std);
      setChecks(after.checks);
      setDeclared(after.declared);
      setDone(res.done);
      const base = target.name.replace(/\.pdf$/i, "");
      const name = `${base}_${s.label.replace(/[/:]/g, "").replace(/\s+/g, "")}.pdf`;
      downloadBytes(name, res.bytes);
      if (openAfter) await store.openFiles([new File([res.bytes as BlobPart], name, { type: "application/pdf" })]);
      store.notify(`Zapisano „${name}”. Pełną zgodność potwierdź walidatorem (veraPDF / Preflight).`);
    } catch (e) {
      setErr((e as Error).message || "Konwersja nie powiodła się.");
    } finally {
      setBusy("");
    }
  };

  const fails = checks?.filter((c) => c.level === "fail").length ?? 0;

  return (
    <Modal
      title="Standardy PDF (PDF/A, PDF/X)"
      icon={<FileCheck2 size={18} />}
      onClose={onClose}
      width={720}
      footer={
        <>
          <span className="mr-auto max-w-[260px] truncate text-[12px] text-[#666]">{target ? target.name : ""}</span>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          <button className={ghost + " border border-[#c9c9c9]"} disabled={!target || !!busy} onClick={() => void check()}>
            {busy === "check" ? "Sprawdzam…" : "Sprawdź zgodność"}
          </button>
          <button className={primary} disabled={!target || !!busy} onClick={() => void convert()}>
            {busy === "convert" ? <Loader2 size={14} className="animate-spin" /> : <FileCheck2 size={14} />} Konwertuj i zapisz
          </button>
        </>
      }
    >
      {!target ? (
        <div className="py-6 text-center text-[13px] text-[#777]">Otwórz dokument, aby sprawdzić lub przekonwertować go do standardu PDF/A albo PDF/X.</div>
      ) : (
        <>
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#888]">Archiwizacja – PDF/A</div>
          <div className="mb-3 mt-1 grid grid-cols-3 gap-2">
            {STANDARDS.filter((x) => x.family === "A").map((x) => (
              <button key={x.id} onClick={() => setStd(x.id)} className={`rounded-lg border px-3 py-2 text-left ${std === x.id ? "border-[#1473e6] bg-[#eaf2fe]" : "border-[#d6d6d6] hover:bg-[#f6f8fb]"}`}>
                <div className="text-[13.5px] font-bold">{x.label}</div>
                <div className="mt-0.5 text-[11px] leading-tight text-[#666]">{x.desc}</div>
              </button>
            ))}
          </div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#888]">Druk – PDF/X</div>
          <div className="mb-3 mt-1 grid grid-cols-3 gap-2">
            {STANDARDS.filter((x) => x.family === "X").map((x) => (
              <button key={x.id} onClick={() => setStd(x.id)} className={`rounded-lg border px-3 py-2 text-left ${std === x.id ? "border-[#1473e6] bg-[#eaf2fe]" : "border-[#d6d6d6] hover:bg-[#f6f8fb]"}`}>
                <div className="text-[13.5px] font-bold">{x.label}</div>
                <div className="mt-0.5 text-[11px] leading-tight text-[#666]">{x.desc}</div>
              </button>
            ))}
          </div>
          <Check checked={openAfter} onChange={setOpenAfter}>
            Po zapisaniu otwórz wynik w nowej karcie
          </Check>
          {err && <div className="mt-2 rounded-lg bg-[#fde8e6] px-3 py-2 text-[12.5px] text-[#b3261e]">{err}</div>}
          {checks && (
            <div className="mt-3 rounded-lg border border-[#e3e3e3]">
              <div className="flex items-center justify-between border-b border-[#e3e3e3] bg-[#f4f6fa] px-3 py-1.5 text-[12.5px]">
                <span>
                  Raport dla <b>{s.label}</b> · deklaracja w pliku: <b>{declared}</b>
                </span>
                <span className={`font-semibold ${fails ? "text-[#d7373f]" : "text-[#2d9d78]"}`}>{fails ? `Do poprawy: ${fails}` : "Brak błędów w kontroli"}</span>
              </div>
              <ul className="max-h-[30vh] overflow-auto py-1">
                {checks.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 px-3 py-1 text-[12.5px] text-[#333]">
                    {ICON[c.level]}
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
              {done.length > 0 && (
                <div className="border-t border-[#e3e3e3] bg-[#f3faf6] px-3 py-2 text-[12px] text-[#256b4f]">
                  <b>Wykonane zmiany:</b>
                  <ul className="mt-0.5 list-disc pl-5">
                    {done.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          <p className="mt-3 text-[11.5px] leading-snug text-[#888]">
            Konwersja dopisuje metadane XMP, profil sRGB i OutputIntent oraz usuwa elementy zabronione przez standard. Nie osadza brakujących czcionek i nie zamienia RGB na CMYK. Plik źródłowy nie jest zmieniany – wynik zapisuje się jako nowy plik.
          </p>
        </>
      )}
    </Modal>
  );
}
