import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ClipboardList, Copy, Download, FileText, MessageSquareText, Paperclip, PenLine, Shapes, Stamp, Table2, Trash2, Type } from "lucide-react";
import { Modal } from "./AppDialogs";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { GROUP_LABEL, annotSizeText, collectFileAnnots, type FileAnnot, type FileAnnotGroup } from "../lib/fileAnnots";
import { buildSummaryRows, summaryPdf, summaryText, type SummaryOptions, type SummarySort } from "../lib/commentSummary";
import { fmtShort } from "../lib/annotUtil";
import { downloadBlob } from "../lib/tools";
import { Check, selectCls } from "./printUi";

/** adnotacje z pliku PDF dla bieżącego układu stron dokumentu */
export function useFileAnnots(doc: DocState) {
  const [items, setItems] = useState<{ pagePos: number; a: FileAnnot }[]>([]);
  const [loading, setLoading] = useState(true);
  const sig = doc.pages.map((p) => `${p.id}:${p.src}:${p.index}:${(p.removedFileAnnots ?? []).join(",")}`).join("|");
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void collectFileAnnots(doc).then((r) => {
      if (alive) {
        setItems(r);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return { items, loading };
}

const ICON: Record<FileAnnotGroup, typeof Stamp> = { stamp: Stamp, text: Type, markup: PenLine, shape: Shapes, ink: PenLine, attach: Paperclip, other: FileText };

/** sekcja panelu komentarzy: adnotacje zapisane w samym pliku (stemple, tabelki, pola tekstowe…) – jak w Acrobacie */
export function FileAnnotsSection({ doc }: { doc: DocState }) {
  const { openInViewer, setPageObjects, notify } = useStore();
  const { items, loading } = useFileAnnots(doc);
  const [open, setOpen] = useState(true);
  const [group, setGroup] = useState<FileAnnotGroup | "all">("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const groups = useMemo(() => [...new Set(items.map((i) => i.a.group))], [items]);
  const list = items.filter((i) => group === "all" || i.a.group === group);
  if (loading && !items.length) return null;
  if (!items.length) return null;

  const remove = (pagePos: number, a: FileAnnot) => {
    const page = doc.pages[pagePos];
    if (!page || a.objNum < 0) return notify("Tej adnotacji nie można usunąć.");
    setPageObjects(doc.id, page.id, { removedFileAnnots: [...(page.removedFileAnnots ?? []), a.objNum] }, "Usuń adnotację z pliku");
    notify("Adnotacja zostanie pominięta w zapisanym pliku (Cofnij przywraca).");
  };

  return (
    <div className="border-t-2 border-[#e3e8f0] bg-[#fafbfd]">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[13px] font-bold text-[#222] hover:bg-[#f0f3f8]" aria-expanded={open}>
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        Adnotacje w pliku
        <span className="ml-auto tabular-nums text-[#444]">{items.length}</span>
      </button>
      {open && (
        <>
          <div className="px-3 pb-1.5 text-[11.5px] leading-snug text-[#666]">Stemple, tabelki, pola tekstowe i inne obiekty zapisane w PDF przez inne programy – Acrobat pokazuje je jako komentarze.</div>
          <div className="flex flex-wrap gap-1 px-3 pb-2">
            <button onClick={() => setGroup("all")} className={`rounded-full border px-2 py-0.5 text-[11.5px] ${group === "all" ? "border-[#1473e6] bg-[#e1ecfb] text-[#0b4fa8]" : "border-[#ccc] text-[#444] hover:bg-[#eee]"}`}>
              Wszystkie
            </button>
            {groups.map((g) => (
              <button key={g} onClick={() => setGroup(g)} className={`rounded-full border px-2 py-0.5 text-[11.5px] ${group === g ? "border-[#1473e6] bg-[#e1ecfb] text-[#0b4fa8]" : "border-[#ccc] text-[#444] hover:bg-[#eee]"}`}>
                {GROUP_LABEL[g]} ({items.filter((i) => i.a.group === g).length})
              </button>
            ))}
          </div>
          {list.map(({ pagePos, a }) => {
            const Icon = a.apTable ? Table2 : ICON[a.group];
            const isOpen = openKey === a.key;
            const text = a.contents || a.apText || "";
            return (
              <div key={a.key} className="border-t border-[#eceff4] px-3 py-2 hover:bg-[#f3f6fb]">
                <div className="flex items-start gap-2">
                  <Icon size={16} className="mt-0.5 shrink-0 text-[#a2530a]" />
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setOpenKey(isOpen ? null : a.key);
                      openInViewer(doc.id, pagePos);
                    }}
                  >
                    <div className="truncate text-[12.5px] font-semibold text-[#222]">
                      {a.label}
                      {a.stampName ? `: ${a.stampName}` : ""}
                      {a.apTable ? " · tabela" : ""}
                    </div>
                    <div className="truncate text-[11.5px] text-[#666]">
                      Strona {pagePos + 1} · {a.author}
                      {a.modified || a.created ? ` · ${fmtShort((a.modified ?? a.created)!)}` : ""}
                    </div>
                    {text && <div className={`mt-0.5 text-[12px] text-[#333] ${isOpen ? "whitespace-pre-wrap" : "line-clamp-2"}`}>{text}</div>}
                    {isOpen && (
                      <div className="mt-1 space-y-0.5 text-[11.5px] text-[#666]">
                        {a.subject && <div>Temat: {a.subject}</div>}
                        {a.status && <div>{a.status}</div>}
                        <div>Rozmiar: {annotSizeText(a.rect)}{a.hasAppearance ? " · ma własny wygląd" : ""}</div>
                        {a.apText && a.contents && <div>Tekst w wyglądzie: {a.apText}</div>}
                      </div>
                    )}
                  </button>
                  <button onClick={() => remove(pagePos, a)} className="rounded p-1 text-[#888] hover:bg-[#fde8e8] hover:text-[#c62828]" title="Usuń z zapisanego pliku" aria-label="Usuń adnotację z pliku">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

/** okno „Podsumowanie komentarzy” */
export function CommentSummaryDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const { openFiles, notify } = useStore();
  const { items } = useFileAnnots(doc);
  const [o, setO] = useState<SummaryOptions>({ program: true, file: true, sort: "page", replies: true, hideResolved: false });
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => buildSummaryRows(doc, items, o), [doc, items, o]);
  const base = doc.name.replace(/\.pdf$/i, "");

  const makePdf = async () => {
    setBusy(true);
    try {
      return await summaryPdf(doc, rows);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Podsumowanie komentarzy"
      icon={<ClipboardList size={18} />}
      onClose={onClose}
      width={760}
      footer={
        <>
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Zamknij
          </button>
          <button
            className="h-8 rounded-full border border-[#bbb] px-4 text-[13px] font-semibold text-[#333] hover:bg-[#f0f0f0]"
            onClick={() => {
              void navigator.clipboard?.writeText(summaryText(doc, rows)).then(() => notify("Skopiowano podsumowanie do schowka."));
            }}
          >
            <Copy size={13} className="mr-1 inline" /> Kopiuj
          </button>
          <button
            className="h-8 rounded-full border border-[#bbb] px-4 text-[13px] font-semibold text-[#333] hover:bg-[#f0f0f0]"
            onClick={() => downloadBlob(`${base} – podsumowanie komentarzy.txt`, new Blob(["\ufeff" + summaryText(doc, rows)], { type: "text/plain;charset=utf-8" }))}
          >
            <Download size={13} className="mr-1 inline" /> TXT
          </button>
          <button
            disabled={busy}
            className="h-8 rounded-full border border-[#bbb] px-4 text-[13px] font-semibold text-[#333] hover:bg-[#f0f0f0] disabled:opacity-50"
            onClick={async () => {
              const bytes = await makePdf();
              void openFiles([new File([bytes as BlobPart], `${base} – podsumowanie komentarzy.pdf`, { type: "application/pdf" })]);
              onClose();
            }}
          >
            <FileText size={13} className="mr-1 inline" /> Otwórz jako PDF (do wydruku)
          </button>
          <button
            disabled={busy}
            className="h-8 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]"
            onClick={async () => {
              const bytes = await makePdf();
              downloadBlob(`${base} – podsumowanie komentarzy.pdf`, new Blob([bytes as BlobPart], { type: "application/pdf" }), "application/pdf");
            }}
          >
            <Download size={13} className="mr-1 inline" /> Zapisz PDF
          </button>
        </>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
        <Check checked={o.program} onChange={(v) => setO({ ...o, program: v })}>Komentarze programu (notatki, zakreślenia, rysunki)</Check>
        <Check checked={o.file} onChange={(v) => setO({ ...o, file: v })}>Adnotacje zapisane w pliku (stemple, tabelki, pola)</Check>
        <Check checked={o.replies} onChange={(v) => setO({ ...o, replies: v })}>Dołącz odpowiedzi</Check>
        <Check checked={o.hideResolved} onChange={(v) => setO({ ...o, hideResolved: v })}>Pomiń rozwiązane</Check>
        <label className="col-span-2 flex items-center gap-2 text-[12.5px] text-[#444]">
          Sortuj według
          <select className={`${selectCls} w-48`} value={o.sort} onChange={(e) => setO({ ...o, sort: e.target.value as SummarySort })}>
            <option value="page">numeru strony</option>
            <option value="author">autora</option>
            <option value="date">daty (najnowsze)</option>
            <option value="type">typu</option>
          </select>
          <b className="ml-auto text-[#222]">Pozycji: {rows.length}</b>
        </label>
      </div>
      <div className="max-h-[46vh] overflow-y-auto rounded-lg border border-[#d9dee7]">
        {rows.length === 0 ? (
          <div className="px-6 py-10 text-center text-[13px] text-[#777]">
            <MessageSquareText className="mx-auto mb-2 text-[#aaa]" /> Brak komentarzy i adnotacji do pokazania.
          </div>
        ) : (
          rows.map((r, i) => (
            <div key={i} className="border-b border-[#eceff4] px-3 py-2 last:border-b-0">
              <div className="flex flex-wrap items-center gap-x-2 text-[12.5px]">
                <b className="text-[#0b4fa8]">
                  {i + 1}. Strona {r.page}
                </b>
                <span className="font-semibold text-[#222]">{r.type}</span>
                {r.origin === "plik" && <span className="rounded bg-[#fff1dc] px-1.5 text-[11px] text-[#9a5a00]">z pliku</span>}
                {r.status && <span className="rounded bg-[#e7f6ec] px-1.5 text-[11px] text-[#1a7f37]">{r.status}</span>}
                <span className="ml-auto text-[11.5px] text-[#777]">
                  {r.author}
                  {r.ts ? ` · ${fmtShort(r.ts)}` : ""}
                </span>
              </div>
              <div className="mt-0.5 whitespace-pre-wrap text-[12.5px] text-[#333]">{r.text || "—"}</div>
              {r.replies.map((x, k) => (
                <div key={k} className="ml-5 mt-1 border-l-2 border-[#cfe0f7] pl-2 text-[12px] text-[#444]">
                  <b>{x.author}</b> {x.ts ? `(${fmtShort(x.ts)})` : ""}: {x.text}
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
