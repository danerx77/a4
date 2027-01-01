import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ClipboardList, Copy, Download, Droplets, FileText, Image as ImageIcon, Layers, MessageSquareText, Paperclip, PenLine, Shapes, Stamp, Table2, TextCursorInput, Trash2, Type } from "lucide-react";
import { Modal } from "./AppDialogs";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { GROUP_LABEL, annotSizeText, collectFileAnnots, type FileAnnot, type FileAnnotGroup } from "../lib/fileAnnots";
import { scanDocument, scanPage, type ScanItem } from "../lib/pageScan";
import { focusDetected, setDetectShow, useDetect } from "../lib/detectView";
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

type Cat = "annot" | "field" | "embedded";
interface Row {
  key: string;
  pagePos: number;
  cat: Cat;
  group: string;
  icon: typeof Stamp;
  title: string;
  sub: string;
  text: string;
  details: string[];
  annot?: FileAnnot;
}

const CAT_COLOR: Record<Cat, string> = { annot: "#a2530a", field: "#1473e6", embedded: "#a23bd1" };
const GROUP_FIELDS = "Pola formularza";
const GROUP_EMBEDDED = "Wbudowane w stronę";

/** wyniki skanera (pola formularza, elementy wbudowane w stronę) dla bieżącego układu stron dokumentu */
function useScan(doc: DocState) {
  const [items, setItems] = useState<{ pagePos: number; s: ScanItem }[]>([]);
  const [info, setInfo] = useState<{ layers: { name: string; off: boolean }[]; xfa: boolean; fields: number; links: number }>({ layers: [], xfa: false, fields: 0, links: 0 });
  const [loading, setLoading] = useState(true);
  const sig = doc.pages.map((p) => `${p.id}:${p.src}:${p.index}`).join("|");
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      const out: { pagePos: number; s: ScanItem }[] = [];
      let links = 0;
      const srcs = new Set<string>();
      for (let i = 0; i < doc.pages.length; i++) {
        const p = doc.pages[i];
        if (!p.src) continue;
        srcs.add(p.src);
        const r = await scanPage(p.src, p.index);
        links += r.links;
        for (const s of r.items) out.push({ pagePos: i, s });
      }
      const layers: { name: string; off: boolean }[] = [];
      let xfa = false;
      let fields = 0;
      for (const id of srcs) {
        const d = await scanDocument(id);
        for (const l of d.layers) if (!layers.some((x) => x.name === l.name)) layers.push(l);
        xfa = xfa || d.xfa;
        fields += d.fields;
      }
      if (alive) {
        setItems(out);
        setInfo({ layers, xfa, fields, links });
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return { items, info, loading };
}

/** sekcja panelu komentarzy: wszystko, co jest zapisane w samym pliku – adnotacje (stemple, tabelki, pola tekstowe…), pola formularza
 *  i elementy wbudowane w stronę (znaki wodne, spłaszczone stemple, obrazy-pieczątki, warstwy). Zawsze widoczna, żeby było jasne, co wykryto. */
export function FileAnnotsSection({ doc }: { doc: DocState }) {
  const { openInViewer, setPageObjects, notify } = useStore();
  const { items, loading } = useFileAnnots(doc);
  const scan = useScan(doc);
  const det = useDetect();
  const [open, setOpen] = useState(true);
  const [group, setGroup] = useState<string>("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  useEffect(() => () => focusDetected(null), []);

  const rows = useMemo<Row[]>(() => {
    const r: Row[] = [];
    for (const { pagePos, a } of items) {
      const text = a.contents || a.apText || "";
      const details = [
        a.subject && `Temat: ${a.subject}`,
        a.status,
        `Rozmiar: ${annotSizeText(a.rect)}${a.hasAppearance ? " · ma własny wygląd" : ""}`,
        a.apText && a.contents ? `Tekst w wyglądzie: ${a.apText}` : "",
        a.hidden ? "Adnotacja jest ukryta (nie widać jej na ekranie)." : "",
        a.fallback ? "Odczytana bezpośrednio ze struktury pliku (pdf.js jej nie zwrócił)." : "",
        `Typ w pliku: /${a.subtype}`,
      ].filter(Boolean) as string[];
      r.push({
        key: a.key,
        pagePos,
        cat: "annot",
        group: GROUP_LABEL[a.group],
        icon: a.apTable ? Table2 : ICON[a.group],
        title: `${a.label}${a.stampName ? `: ${a.stampName}` : ""}${a.apTable ? " · tabela" : ""}${a.hidden ? " · ukryta" : ""}`,
        sub: `Strona ${pagePos + 1} · ${a.author}${a.modified || a.created ? ` · ${fmtShort((a.modified ?? a.created)!)}` : ""}`,
        text,
        details,
        annot: a,
      });
    }
    for (const { pagePos, s } of scan.items) {
      if (s.kind === "hidden") continue;
      const isField = s.kind === "field";
      r.push({
        key: s.key,
        pagePos,
        cat: isField ? "field" : "embedded",
        group: isField ? GROUP_FIELDS : GROUP_EMBEDDED,
        icon: isField ? TextCursorInput : s.table ? Table2 : s.kind === "image" ? ImageIcon : s.kind === "layer" ? Layers : s.kind === "form" ? Stamp : Droplets,
        title: s.label,
        sub: `Strona ${pagePos + 1}${s.box ? ` · ${annotSizeText([0, 0, s.box.w, s.box.h])}` : ""}`,
        text: s.detail ?? "",
        details: isField ? ["Pole formularza zapisane w pliku (wypełnianie: „Wypełnij i podpisz”)."] : ["Ten element jest częścią treści strony (nie jest komentarzem), dlatego czytniki nie pokazują go w panelu komentarzy. Nie można go usunąć jak adnotacji."],
      });
    }
    return r;
  }, [items, scan.items]);

  const groups = useMemo(() => [...new Set(rows.map((x) => x.group))], [rows]);
  const list = rows.filter((x) => group === "all" || x.group === group);
  const cnt = (c: Cat) => rows.filter((x) => x.cat === c).length;
  const hiddenCount = items.filter((i) => i.a.hidden).length;
  const busy = loading || scan.loading;

  const remove = (pagePos: number, a: FileAnnot) => {
    const page = doc.pages[pagePos];
    if (!page || a.objNum < 0) return notify("Tej adnotacji nie można usunąć.");
    setPageObjects(doc.id, page.id, { removedFileAnnots: [...(page.removedFileAnnots ?? []), a.objNum] }, "Usuń adnotację z pliku");
    notify("Adnotacja zostanie pominięta w zapisanym pliku (Cofnij przywraca).");
  };

  if (!doc.pages.some((p) => p.src)) return null;
  const chip = (id: string, label: string, n?: number) => (
    <button key={id} onClick={() => setGroup(id)} className={`rounded-full border px-2 py-0.5 text-[11.5px] ${group === id ? "border-[#1473e6] bg-[#e1ecfb] text-[#0b4fa8]" : "border-[#ccc] text-[#444] hover:bg-[#eee]"}`}>
      {label}
      {n !== undefined ? ` (${n})` : ""}
    </button>
  );

  return (
    <div className="border-t-2 border-[#e3e8f0] bg-[#fafbfd]">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[13px] font-bold text-[#222] hover:bg-[#f0f3f8]" aria-expanded={open}>
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        Wykryte obiekty w pliku
        <span className="ml-auto tabular-nums text-[#444]">{busy && !rows.length ? "…" : rows.length}</span>
      </button>
      {open && (
        <>
          <div className="px-3 pb-1.5 text-[11.5px] leading-snug text-[#666]">
            Adnotacje (stemple, tabelki, pola tekstowe), pola formularza oraz elementy wbudowane w stronę (znaki wodne, spłaszczone stemple, obrazy-pieczątki, warstwy).
          </div>
          <div className="mx-3 mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#e0e5ee] bg-white px-2 py-1.5 text-[11.5px] text-[#444]">
            <span style={{ color: CAT_COLOR.annot }}>● Adnotacje: <b>{cnt("annot")}</b></span>
            <span style={{ color: CAT_COLOR.field }}>● Pola formularza: <b>{cnt("field")}</b></span>
            <span style={{ color: CAT_COLOR.embedded }}>● Wbudowane w stronę: <b>{cnt("embedded")}</b></span>
            {hiddenCount > 0 && <span className="text-[#d7373f]">Ukryte: <b>{hiddenCount}</b></span>}
            {scan.info.links > 0 && <span>Łącza: <b>{scan.info.links}</b></span>}
            {scan.info.layers.length > 0 && <span>Warstwy: <b>{scan.info.layers.length}</b></span>}
          </div>
          <label className="mx-3 mb-2 flex cursor-pointer items-center gap-2 text-[12px] text-[#333]">
            <input type="checkbox" checked={det.show} onChange={(e) => setDetectShow(e.target.checked)} />
            Pokaż ramki wykrytych obiektów na stronach
          </label>
          {scan.info.layers.length > 0 && (
            <div className="mx-3 mb-2 text-[11.5px] leading-snug text-[#555]">
              <b>Warstwy:</b> {scan.info.layers.map((l) => `${l.name}${l.off ? " (wyłączona)" : ""}`).join(", ")}
            </div>
          )}
          {scan.info.xfa && <div className="mx-3 mb-2 rounded bg-[#fff6e0] px-2 py-1 text-[11.5px] text-[#7a5200]">Formularz dynamiczny XFA – jego pola nie są zwykłymi adnotacjami i mogą nie być widoczne w żadnym czytniku bez obsługi XFA.</div>}
          {!rows.length && !busy && (
            <div className="mx-3 mb-3 rounded-md border border-dashed border-[#ccd3df] bg-white px-2.5 py-2 text-[12px] leading-snug text-[#555]">
              <b>Nie wykryto adnotacji ani osobnych obiektów.</b> Jeśli na stronie widać stempel lub tabelkę, najpewniej jest to <b>zwykła treść strony</b> (np. wydrukowana do PDF albo spłaszczona – tekst i linie lub obraz bez osobnego obiektu). Takiego elementu nie da się wykryć jako komentarza; można go zmienić narzędziem „Edytuj PDF”. Włącz „Pokaż ramki…”, żeby sprawdzić strony.
            </div>
          )}
          {rows.length > 0 && (
            <div className="flex flex-wrap gap-1 px-3 pb-2">
              {chip("all", "Wszystkie")}
              {groups.map((g) => chip(g, g, rows.filter((x) => x.group === g).length))}
            </div>
          )}
          {list.map((row) => {
            const Icon = row.icon;
            const isOpen = openKey === row.key;
            return (
              <div key={row.key} className="border-t border-[#eceff4] px-3 py-2 hover:bg-[#f3f6fb]">
                <div className="flex items-start gap-2">
                  <Icon size={16} className="mt-0.5 shrink-0" style={{ color: CAT_COLOR[row.cat] }} />
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setOpenKey(isOpen ? null : row.key);
                      focusDetected(isOpen ? null : row.key);
                      openInViewer(doc.id, row.pagePos);
                    }}
                  >
                    <div className={`text-[12.5px] font-semibold text-[#222] ${isOpen ? "" : "truncate"}`}>{row.title}</div>
                    <div className="truncate text-[11.5px] text-[#666]">{row.sub}</div>
                    {row.text && <div className={`mt-0.5 text-[12px] text-[#333] ${isOpen ? "whitespace-pre-wrap" : "line-clamp-2"}`}>{row.text}</div>}
                    {isOpen && (
                      <div className="mt-1 space-y-0.5 text-[11.5px] text-[#666]">
                        {row.details.map((d, i) => (
                          <div key={i}>{d}</div>
                        ))}
                      </div>
                    )}
                  </button>
                  {row.annot && (
                    <button onClick={() => remove(row.pagePos, row.annot!)} className="rounded p-1 text-[#888] hover:bg-[#fde8e8] hover:text-[#c62828]" title="Usuń z zapisanego pliku" aria-label="Usuń adnotację z pliku">
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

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
