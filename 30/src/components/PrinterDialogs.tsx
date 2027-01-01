import { useEffect, useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { FileText, Info, Printer } from "lucide-react";
import { Check, Seg, inputCls, selectCls } from "./printUi";
import { PAPERS, PAPER_IDS, isCustomPaper, registerPaper, unregisterPaper, type ColorMode, type Orient, type PaperId } from "../lib/printEngine";
import {
  DPI_LIST,
  MEDIA_TYPES,
  PDF_PRINTER,
  PDF_PRINTER_NAME,
  SOURCES,
  defaultProps,
  type DuplexKind,
  type PrinterProps,
} from "../lib/printerProps";
import { PRESETS, PRESET_LABELS, type PdfPreset, type PdfPrinterSettings } from "../lib/pdfPrinter";
import { applySys, normalizeSys, sysField, type SysFieldId, type SysModel } from "../lib/printerSys";
import { ResizableWindow } from "./ResizableWindow";

/* Okna „Właściwości” i „Zaawansowane” z okna Drukuj – odpowiedniki okien sterownika drukarki. */

const btn = "h-8 rounded-md border border-[#adadad] bg-[#e1e1e1] px-5 text-[13px] text-[#111] hover:border-[#0078d4] hover:bg-[#e5f1fb] disabled:opacity-50";
const btnPrimary = "h-8 rounded-md border border-[#0078d4] bg-[#e5f1fb] px-6 text-[13px] text-[#111] hover:bg-[#cce4f7]";

function Shell({ title, width, onClose, children, footer }: { title: string; width: number; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <ResizableWindow
      storageKey={`pdfforge.win.${title.split(":")[0].trim()}`}
      title={title}
      icon={<Printer size={15} className="text-[#444]" />}
      defaultSize={{ w: width, h: 620 }}
      minSize={{ w: 420, h: 320 }}
      z={130}
      theme="classic"
      onClose={onClose}
      footer={<div className="flex flex-wrap items-center justify-end gap-2 bg-[#f0f0f0] px-3 py-2">{footer}</div>}
    >
      <div className="h-full overflow-auto bg-[#f0f0f0] p-3">{children}</div>
    </ResizableWindow>
  );
}

/* Drukarka systemowa „PdfForge PDF” – widoczna w innych programach (tylko EXE w Windows). */
function SystemPrinterBox() {
  const api = window.pdfforge?.systemPrinter;
  const [st, setSt] = useState<{ installed?: boolean; driver?: boolean; busy?: boolean; msg?: string; err?: boolean }>({});
  useEffect(() => {
    if (!api) return;
    let live = true;
    void api("status").then((r) => live && setSt(r.ok ? { installed: r.installed, driver: r.driver } : { msg: r.error, err: true }));
    return () => {
      live = false;
    };
  }, [api]);
  const run = async (action: "install" | "remove") => {
    if (!api) return;
    setSt((x) => ({ ...x, busy: true, msg: undefined }));
    const r = await api(action);
    setSt((x) => ({
      ...x,
      busy: false,
      installed: r.ok ? r.installed : x.installed,
      msg: r.ok ? (action === "install" ? "Dodano drukarkę „PdfForge PDF” – widać ją teraz w innych programach." : "Usunięto drukarkę systemową.") : r.error,
      err: !r.ok,
    }));
  };
  return (
    <div className="mb-2 ml-[182px] rounded-md border border-[#c9c9c9] bg-[#f7f7f7] p-2.5 text-[12.5px]">
      <div className="mb-1 font-semibold">Drukarka systemowa (widoczna w innych programach)</div>
      {!api ? (
        <div className="text-[#777]">Dostępne w wersji EXE (Windows). Drukarka powstaje na sterowniku „Microsoft Print to PDF” – wydruk z dowolnego programu zapisuje plik PDF, który otworzysz tutaj.</div>
      ) : (
        <>
          <div className="mb-1.5 text-[#555]">
            Stan: <b>{st.installed ? "zainstalowana" : "nie zainstalowana"}</b>
            {st.driver === false && <span className="text-[#c0392b]"> · brak sterownika „Microsoft Print to PDF” (włącz w Funkcjach systemu Windows)</span>}
          </div>
          <button className={btn + " !px-3"} disabled={st.busy || st.installed} onClick={() => void run("install")}>
            Zainstaluj drukarkę
          </button>
          <button className={btn + " ml-1 !px-3"} disabled={st.busy || !st.installed} onClick={() => void run("remove")}>
            Usuń drukarkę
          </button>
          {st.msg && <div className={"mt-1 " + (st.err ? "text-[#c0392b]" : "text-[#1b7a3d]")}>{st.msg}</div>}
        </>
      )}
    </div>
  );
}

/** lista wartości z zachowaniem bieżącego wyboru (nawet gdy nie występuje na liście) */
function withCurrent(list: string[], cur: string): string[] {
  return cur && !list.includes(cur) ? [cur, ...list] : list;
}

function Row({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`grid items-center gap-x-3 gap-y-1 py-1 ${wide ? "grid-cols-[170px_1fr]" : "grid-cols-[140px_1fr]"}`}>
      <div className="text-right text-[12.5px] text-[#222]">{label}</div>
      <div>{children}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded border border-[#d0d0d0] px-3 pb-2 pt-1">
      <legend className="px-1 text-[12.5px] text-[#222]">{title}</legend>
      {children}
    </fieldset>
  );
}

function SheetPreview({ p, paperLabel }: { p: PrinterProps; paperLabel: string }) {
  const land = p.orient === "landscape";
  return (
    <div className="flex w-[170px] shrink-0 flex-col gap-2">
      <div className="rounded bg-[#9a9a9a] p-3">
        <div className="mb-1 text-[11px] text-white">{paperLabel}</div>
        <div className={`mx-auto flex items-start justify-center bg-white shadow ${land ? "h-[90px] w-[128px]" : "h-[140px] w-[100px]"}`}>
          <div className="mt-2 w-[80%] space-y-[3px]">
            {Array.from({ length: land ? 7 : 11 }).map((_, i) => (
              <div key={i} className="h-[2px] bg-[#bbb]" />
            ))}
          </div>
        </div>
        <div className="mt-1 text-right text-[11px] text-white">×{p.copies}</div>
      </div>
      <div className="rounded border border-[#ccc] bg-white p-2 text-[11px] leading-snug text-[#555]">
        {p.duplex === "off" ? "Jednostronnie" : p.duplex === "long" ? "Dwustronnie (długa krawędź)" : "Dwustronnie (krótka krawędź)"}
        <br />
        {p.color === "color" ? "Kolor" : p.color === "gray" ? "Skala szarości" : "Czerń i biel"} · {p.dpi} dpi
        <br />
        {p.nup > 1 ? `${p.nup} stron na arkuszu` : "1 strona na arkuszu"}
      </div>
    </div>
  );
}

type Tab = "sys" | "set" | "layout" | "quality" | "wm" | "pdf" | "about";

export function PrinterPropsDialog({
  printer,
  label,
  initial,
  pdfCfg,
  onApply,
  onClose,
}: {
  printer: string;
  label: string;
  initial: PrinterProps;
  pdfCfg: PdfPrinterSettings;
  onApply: (p: PrinterProps, pdf: PdfPrinterSettings) => void;
  onClose: () => void;
}) {
  const isPdf = printer === PDF_PRINTER;
  const desktop = window.pdfforge;
  const [p, setP] = useState<PrinterProps>(initial);
  const [pc, setPc] = useState<PdfPrinterSettings>(pdfCfg);
  const [addPaper, setAddPaper] = useState<{ name: string; w: string; h: string; err?: string } | null>(null);
  const [tab, setTab] = useState<Tab>(isPdf ? "pdf" : desktop?.printerProps ? "sys" : "set");
  const [editPdf, setEditPdf] = useState(false);
  const [msg, setMsg] = useState("");
  /* właściwości systemowe drukarki (EXE) */
  const canSys = !isPdf && !!desktop?.printerProps;
  const [sys, setSys] = useState<SysModel | null>(null);
  const [sysState, setSysState] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  const [sysErr, setSysErr] = useState("");
  const [useSys, setUseSys] = useState(() => localStorage.getItem("pdfforge.propsSource") !== "std");
  const loadSys = async () => {
    if (!canSys) return;
    setSysState("busy");
    setSysErr("");
    try {
      const raw = await desktop!.printerProps!(printer);
      const m = normalizeSys(raw);
      if (!m) {
        setSysState("fail");
        setSysErr(raw.error || "Nie udało się odczytać właściwości drukarki.");
        return;
      }
      setSys(m);
      setSysState("ok");
    } catch (e) {
      setSysState("fail");
      setSysErr((e as Error).message);
    }
  };
  useEffect(() => {
    void loadSys();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);
  useEffect(() => {
    try {
      localStorage.setItem("pdfforge.propsSource", useSys ? "sys" : "std");
    } catch {
      /* ignore */
    }
  }, [useSys]);
  const sysOn = canSys && useSys && !!sys;
  const [sysPick, setSysPick] = useState<Partial<Record<SysFieldId, string>>>({});
  const up = <K extends keyof PrinterProps>(k: K, v: PrinterProps[K]) => setP((c) => ({ ...c, [k]: v }));
  const upc = <K extends keyof PdfPrinterSettings>(k: K, v: PdfPrinterSettings[K]) => setPc((c) => ({ ...c, [k]: v }));
  const paperLabel = p.paper === "auto" ? "Papier dobierany do strony" : PAPERS[p.paper].label;

  const tabs: { id: Tab; label: string }[] = [
    ...(isPdf ? [{ id: "pdf" as Tab, label: `Ustawienia ${PDF_PRINTER_NAME}` }] : []),
    ...(!isPdf ? [{ id: "sys" as Tab, label: "Systemowe" }] : []),
    { id: "set", label: "Ustawienia" },
    { id: "layout", label: "Układ" },
    { id: "quality", label: "Jakość" },
    { id: "wm", label: "Znak wodny" },
    { id: "about", label: "O…" },
  ];

  const ok = () => {
    let np = p;
    if (isPdf) {
      np = { ...p, dpi: pc.dpi, color: pc.gray && p.color === "color" ? "gray" : p.color, paper: pc.paper };
    }
    onApply(np, pc);
  };

  const openDriver = async (kind: "preferences" | "properties") => {
    const r = await desktop?.openDriverDialog?.(printer, kind);
    setMsg(r?.ok ? "Otwarto okno sterownika drukarki w Windows (zmiany zapisuje sterownik)." : `Nie udało się otworzyć okna sterownika${r?.error ? `: ${r.error}` : ""}.`);
  };

  return (
    <Shell
      title={`Właściwości: ${label}${isPdf ? " – Dokument" : ""}`}
      width={760}
      onClose={onClose}
      footer={
        <>
          {!isPdf && desktop?.openDriverDialog && (
            <button className={`${btn} mr-auto`} onClick={() => void openDriver("preferences")} title="Prawdziwe okno sterownika (zakładki producenta, np. wykańczanie, zszywanie, taca)">
              Okno sterownika Windows…
            </button>
          )}
          <button className={`${btn}`} onClick={() => setP({ ...defaultProps })} title="Przywróć ustawienia fabryczne">
            Domyślne
          </button>
          <button className={btnPrimary} onClick={ok}>
            OK
          </button>
          <button className={btn} onClick={onClose}>
            Anuluj
          </button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap gap-0.5 border-b border-[#d0d0d0]">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px rounded-t border border-b-0 px-3 py-1 text-[12.5px] ${tab === t.id ? "border-[#d0d0d0] bg-white font-semibold text-[#111]" : "border-transparent text-[#444] hover:bg-[#e5e5e5]"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex gap-3">
        <SheetPreview p={p} paperLabel={paperLabel} />
        <div className="min-w-0 flex-1 rounded border border-[#d0d0d0] bg-white p-3">
          {tab === "sys" && (
            <div className="space-y-3 text-[12.5px] text-[#222]">
              {!canSys ? (
                <div className="rounded-md bg-[#fff8e1] p-3 text-[12.5px] leading-relaxed text-[#6d4a00]">
                  Właściwości systemowe drukarki (papiery, tace, rodzaje medium, dupleks, jakość) odczytuje wersja <b>EXE</b> (PdfForge.exe / debuguj-exe.bat). Przeglądarka nie ma dostępu do sterownika drukarki – możesz za to używać zakładek obok
                  („Ustawienia”, „Układ”, „Jakość”…) ze standardowymi wartościami.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <b>Odczytane z systemu:</b> <span className="truncate text-[#555]">{label}</span>
                    <button className={`${btn} !h-7 !px-3 ml-auto flex items-center gap-1.5`} onClick={() => void loadSys()} disabled={sysState === "busy"}>
                      {sysState === "busy" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Wczytaj ponownie
                    </button>
                  </div>
                  {sysState === "busy" && !sys && <div className="text-[#777]">Odczytuję właściwości drukarki z systemu…</div>}
                  {sysState === "fail" && <div className="rounded-md bg-[#fdecec] p-2 text-[#b3261e]">{sysErr} Pozostają standardowe wartości (zakładki obok).</div>}
                  {sys && (
                    <>
                      {sys.info.length > 0 && (
                        <div className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-0.5 rounded border border-[#e3e3e3] bg-[#fafafa] p-2">
                          {sys.info.map((r) => (
                            <div key={r.label} className="contents">
                              <div className="text-right text-[#777]">{r.label}:</div>
                              <div className="break-words">{r.value}</div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="text-[11.5px] text-[#777]">
                        Poniżej lista tego, co ta konkretna drukarka potrafi (może się różnić od ustawień ogólnych). Wybierz wartości i kliknij „Zastosuj do ustawień wydruku” – trafią do zakładek Ustawienia / Układ / Jakość.
                      </div>
                      <div className="grid grid-cols-[150px_1fr] items-center gap-x-3 gap-y-1.5">
                        {sys.fields.map((f) => (
                          <div key={f.id} className="contents">
                            <div className="text-right text-[#222]">{f.label}:</div>
                            <select className={`${selectCls} min-w-0`} value={sysPick[f.id] ?? f.current} onChange={(e) => setSysPick((c) => ({ ...c, [f.id]: e.target.value }))}>
                              {f.choices.map((c) => (
                                <option key={c.value} value={c.value}>
                                  {c.label}
                                  {c.value === f.current ? "  (domyślnie w systemie)" : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                        {sys.maxCopies ? (
                          <div className="contents">
                            <div className="text-right text-[#222]">Maks. liczba kopii:</div>
                            <div>{sys.maxCopies}</div>
                          </div>
                        ) : null}
                      </div>
                      {sys.fields.length === 0 && <div className="text-[#777]">Sterownik nie podał żadnych opcji.</div>}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          className={btnPrimary}
                          onClick={() => {
                            setP((c) => applySys(c, sys, sysPick));
                            setMsg("Zastosowano właściwości systemowe do ustawień wydruku (kliknij OK, aby zapisać).");
                          }}
                        >
                          Zastosuj do ustawień wydruku
                        </button>
                        {desktop?.openDriverDialog && (
                          <button className={btn} onClick={() => void openDriver("properties")}>
                            Okno właściwości Windows…
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {tab === "pdf" && (
            <div>
              <div className="mb-2 flex items-start gap-2 rounded bg-[#f6f8fb] p-2 text-[12px] leading-snug text-[#445]">
                <Info size={15} className="mt-0.5 shrink-0 text-[#e8b100]" />
                <span>
                  Drukarka <b>{PDF_PRINTER_NAME}</b> tworzy plik PDF zamiast wydruku na papierze – ze wszystkimi ustawieniami okna Drukuj (zakres, skala, kolor, kilka stron na arkuszu, wydruk
                  strona po stronie, znak wodny). Wynik można od razu otworzyć w nowej karcie programu.
                </span>
              </div>
              <Row label="Ustawienia domyślne:" wide>
                <div className="flex gap-2">
                  <select
                    className={selectCls}
                    value={pc.preset}
                    onChange={(e) => {
                      const id = e.target.value as PdfPreset;
                      setPc((c) => ({ ...c, preset: id, ...PRESETS[id] }));
                    }}
                  >
                    {(Object.keys(PRESET_LABELS) as PdfPreset[]).map((id) => (
                      <option key={id} value={id}>
                        {PRESET_LABELS[id]}
                      </option>
                    ))}
                  </select>
                  <button className={btn} onClick={() => setEditPdf(true)}>
                    Edycja…
                  </button>
                </div>
              </Row>
              <Row label="Tryb wyniku:" wide>
                <label className="flex cursor-pointer items-start gap-2 text-[12.5px]">
                  <input type="checkbox" className="mt-0.5" checked={pc.smart !== false} onChange={(e) => upc("smart", e.target.checked)} />
                  <span>
                    <b>Inteligentny (wektorowy)</b> – tekst, czcionki i grafika zostają takie, jak w pliku (zaznaczanie, szukanie, mały plik).
                    <span className="block text-[11px] text-[#888]">Wyłączone: każdy arkusz jest zapisywany jako obraz (ustawienia „Obrazy” poniżej).</span>
                  </span>
                </label>
                <label className="mt-1.5 flex cursor-pointer items-start gap-2 text-[12.5px]">
                  <input type="checkbox" className="mt-0.5" checked={pc.textLayer !== false} onChange={(e) => upc("textLayer", e.target.checked)} />
                  <span>
                    Gdy arkusz musi być obrazem – dodaj <b>niewidoczną warstwę tekstu</b> z pliku (szukanie i kopiowanie tekstu nadal działa).
                  </span>
                </label>
              </Row>
              <Row label="Ochrona PDF:" wide>
                <div className="flex gap-2">
                  <select className={selectCls} value="none" disabled>
                    <option value="none">Brak</option>
                  </select>
                  <button className={btn} disabled>
                    Edycja…
                  </button>
                </div>
                <div className="mt-0.5 text-[11px] text-[#888]">Szyfrowanie hasłem nie jest jeszcze dostępne (patrz lista.md).</div>
              </Row>
              <Row label="Folder wyjściowy:" wide>
                <select className={selectCls} value={pc.output} onChange={(e) => upc("output", e.target.value as PdfPrinterSettings["output"])}>
                  <option value="ask">Pytaj o nazwę pliku PDF</option>
                  <option value="documents">Dokumenty\PdfForge PDF (bez pytania)</option>
                </select>
              </Row>
              <Row label="Rozmiar strony PDF:" wide>
                <select className={selectCls} value={pc.paper} onChange={(e) => upc("paper", e.target.value as PaperId | "auto")}>
                  <option value="auto">Automatycznie (według dokumentu)</option>
                  {PAPER_IDS.map((id) => (
                    <option key={id} value={id}>
                      {PAPERS[id].label}
                    </option>
                  ))}
                </select>
                <button className={btn + " ml-2 !px-3"} onClick={() => setAddPaper({ name: "", w: "210", h: "297" })}>
                  Dodaj…
                </button>
                <button
                  className={btn + " ml-1 !px-3"}
                  disabled={!isCustomPaper(String(pc.paper))}
                  onClick={() => {
                    const id = String(pc.paper);
                    unregisterPaper(id);
                    setPc((c) => ({ ...c, paper: "auto", customPapers: c.customPapers.filter((x) => x.id !== id) }));
                  }}
                >
                  Usuń
                </button>
              </Row>
              {addPaper && (
                <div className="mb-2 ml-[182px] rounded-md border border-[#c9c9c9] bg-[#f7f7f7] p-2.5 text-[12.5px]">
                  <div className="mb-1.5 font-semibold">Nowy rozmiar papieru (pionowo)</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input className={inputCls + " w-[150px]"} placeholder="Nazwa, np. Plakat" value={addPaper.name} onChange={(e) => setAddPaper({ ...addPaper, name: e.target.value })} />
                    <input className={inputCls + " w-[70px]"} inputMode="decimal" value={addPaper.w} onChange={(e) => setAddPaper({ ...addPaper, w: e.target.value })} />
                    <span>×</span>
                    <input className={inputCls + " w-[70px]"} inputMode="decimal" value={addPaper.h} onChange={(e) => setAddPaper({ ...addPaper, h: e.target.value })} />
                    <span>mm</span>
                    <button
                      className={btn + " !px-3"}
                      onClick={() => {
                        const w = parseFloat(addPaper.w.replace(",", "."));
                        const h = parseFloat(addPaper.h.replace(",", "."));
                        if (!(w >= 20 && w <= 5000 && h >= 20 && h <= 5000)) {
                          setAddPaper({ ...addPaper, err: "Wymiary muszą mieścić się w zakresie 20–5000 mm." });
                          return;
                        }
                        const name = addPaper.name.trim() || `${+w.toFixed(1)} × ${+h.toFixed(1)}`;
                        const c = { id: `custom:${name}`, name, w, h };
                        registerPaper(c);
                        setPc((x) => ({ ...x, paper: c.id as PaperId, customPapers: [...x.customPapers.filter((y) => y.id !== c.id), c] }));
                        setAddPaper(null);
                      }}
                    >
                      Dodaj
                    </button>
                    <button className={btn + " !px-3"} onClick={() => setAddPaper(null)}>
                      Anuluj
                    </button>
                  </div>
                  {addPaper.err && <div className="mt-1 text-[#c0392b]">{addPaper.err}</div>}
                </div>
              )}
              <SystemPrinterBox />
              <Row label="Zastąp istniejący plik:" wide>
                <select className={selectCls} value={pc.replace ? "yes" : "no"} disabled={pc.output === "ask"} onChange={(e) => upc("replace", e.target.value === "yes")}>
                  <option value="no">Nigdy (dodaj numer)</option>
                  <option value="yes">Zawsze</option>
                </select>
              </Row>
              <div className="mt-1 pl-[182px]">
                <Check checked={pc.showResult} onChange={(v) => upc("showResult", v)}>
                  Wyświetlaj wyniki w PdfForge
                </Check>
                <Check checked={pc.addInfo} onChange={(v) => upc("addInfo", v)}>
                  Dodaj informacje o dokumencie (tytuł, autor, data)
                </Check>
              </div>
            </div>
          )}

          {tab === "set" && canSys && (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-[#dbe6f5] bg-[#f3f8fe] px-2 py-1.5 text-[12px] text-[#355]">
              <span className="font-semibold">Źródło list (taca, medium):</span>
              <Seg<"sys" | "std">
                value={useSys ? "sys" : "std"}
                onChange={(v) => setUseSys(v === "sys")}
                options={[
                  { v: "sys", label: "Z drukarki (system)", title: "Wartości odczytane z systemu dla tej drukarki" },
                  { v: "std", label: "Standardowe", title: "Ogólne wartości PdfForge" },
                ]}
              />
              {sysState === "busy" && <Loader2 size={13} className="animate-spin" />}
              {sysState === "fail" && <span className="text-[#b3261e]">Nie odczytano: używane są wartości standardowe.</span>}
            </div>
          )}
          {tab === "set" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Group title="Orientacja">
                  <Seg<Orient>
                    value={p.orient}
                    onChange={(v) => up("orient", v)}
                    options={[
                      { v: "auto", label: "Auto" },
                      { v: "portrait", label: "Pionowa" },
                      { v: "landscape", label: "Pozioma" },
                    ]}
                  />
                </Group>
                <div>
                  <div className="mb-0.5 text-[12.5px] text-[#222]">Rozmiar papieru:</div>
                  <select className={selectCls} value={p.paper} onChange={(e) => up("paper", e.target.value as PaperId | "auto")}>
                    <option value="auto">Automatycznie (według strony)</option>
                    {PAPER_IDS.map((id) => (
                      <option key={id} value={id}>
                        {PAPERS[id].label}
                      </option>
                    ))}
                  </select>
                </div>
                <Group title="Powiększenie">
                  <label className="flex items-center gap-2 py-0.5 text-[13px]">
                    <input type="radio" className="accent-[#1473e6]" checked={p.zoomAuto} onChange={() => up("zoomAuto", true)} /> Auto (dopasowanie z okna Drukuj)
                  </label>
                  <label className="flex items-center gap-2 py-0.5 text-[13px]">
                    <input type="radio" className="accent-[#1473e6]" checked={!p.zoomAuto} onChange={() => up("zoomAuto", false)} /> Własne
                    <input type="number" min={10} max={400} disabled={p.zoomAuto} value={p.zoom} onChange={(e) => up("zoom", Number(e.target.value))} className={`${inputCls} w-[72px]`} /> %
                  </label>
                </Group>
              </div>
              <div className="space-y-2">
                <Row label="Kopie [1–99]:">
                  <input type="number" min={1} max={99} value={p.copies} onChange={(e) => up("copies", Number(e.target.value))} className={`${inputCls} w-[80px]`} />
                </Row>
                <Check checked={p.collate} onChange={(v) => up("collate", v)}>
                  Grupowanie (kompletami)
                </Check>
                <div>
                  <div className="mb-0.5 text-[12.5px] text-[#222]">Źródło papieru:</div>
                  <select className={selectCls} value={p.source} onChange={(e) => up("source", e.target.value)}>
                    {withCurrent(sysOn && sysField(sys, "source") ? sysField(sys, "source")!.choices.map((c) => c.label) : SOURCES, p.source).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="mb-0.5 text-[12.5px] text-[#222]">Rodzaj medium:</div>
                  <select className={selectCls} value={p.mediaType} onChange={(e) => up("mediaType", e.target.value)}>
                    {withCurrent(sysOn && sysField(sys, "media") ? sysField(sys, "media")!.choices.map((c) => c.label) : MEDIA_TYPES, p.mediaType).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div className="text-[11px] leading-snug text-[#888]">
                  Źródło papieru i rodzaj medium (taca, gramatura) ustawisz w prawdziwym oknie sterownika Windows – przycisk „Okno sterownika Windows…” u dołu. Tutaj są zapamiętywane jako notatka profilu.
                </div>
              </div>
            </div>
          )}

          {tab === "layout" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Group title="Druk dwustronny">
                  <Seg<DuplexKind>
                    value={p.duplex}
                    onChange={(v) => up("duplex", v)}
                    options={[
                      { v: "off", label: "Wył." },
                      { v: "long", label: "Długa krawędź" },
                      { v: "short", label: "Krótka krawędź" },
                    ]}
                  />
                  <div className="mt-1 text-[11px] text-[#888]">Szczegóły (od której strony) – w oknie Drukuj: „Więcej opcji”.</div>
                </Group>
                <Check checked={p.reverse} onChange={(v) => up("reverse", v)}>
                  Odwróć kolejność stron
                </Check>
              </div>
              <div className="space-y-2">
                <Group title="Stron na arkuszu">
                  <select className={selectCls} value={p.nup} onChange={(e) => up("nup", Number(e.target.value) as PrinterProps["nup"])}>
                    {[1, 2, 4, 6, 9].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1">
                    <Seg<"h" | "v">
                      value={p.nupOrder}
                      onChange={(v) => up("nupOrder", v)}
                      small
                      options={[
                        { v: "h", label: "Poziomo" },
                        { v: "v", label: "Pionowo" },
                      ]}
                    />
                  </div>
                  <Check checked={p.nupBorder} onChange={(v) => up("nupBorder", v)}>
                    Ramka wokół stron
                  </Check>
                </Group>
              </div>
            </div>
          )}

          {tab === "quality" && (
            <div className="space-y-3">
              <Row label="Rozdzielczość:" wide>
                <select className={`${selectCls} w-[200px]`} value={p.dpi} onChange={(e) => up("dpi", Number(e.target.value))} disabled={isPdf}>
                  {DPI_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}×{d} dpi
                    </option>
                  ))}
                </select>
                {isPdf && <div className="mt-0.5 text-[11px] text-[#888]">Dla drukarki PDF rozdzielczość wybierasz w „Edycja…” ustawień PDF.</div>}
              </Row>
              <Row label="Kolor:" wide>
                <Seg<ColorMode>
                  value={p.color}
                  onChange={(v) => up("color", v)}
                  options={[
                    { v: "color", label: "Kolor" },
                    { v: "gray", label: "Skala szarości" },
                    { v: "bw", label: "Czerń i biel" },
                  ]}
                />
              </Row>
              <div className="pl-[182px]">
                <Check checked={p.saveToner} onChange={(v) => up("saveToner", v)} disabled={p.color === "bw"}>
                  Oszczędzaj tusz / toner
                </Check>
              </div>
            </div>
          )}

          {tab === "wm" && (
            <div className="space-y-2">
              <Check checked={p.wmOn} onChange={(v) => up("wmOn", v)}>
                Drukuj znak wodny na każdym arkuszu
              </Check>
              <Row label="Tekst:" wide>
                <input className={`${inputCls} w-full`} value={p.wmText} disabled={!p.wmOn} onChange={(e) => up("wmText", e.target.value)} />
              </Row>
              <Row label="Rozmiar (% arkusza):" wide>
                <input type="range" min={5} max={40} value={p.wmSize} disabled={!p.wmOn} onChange={(e) => up("wmSize", Number(e.target.value))} /> <span className="text-[12px]">{p.wmSize}</span>
              </Row>
              <Row label="Przezroczystość (krycie %):" wide>
                <input type="range" min={5} max={100} value={p.wmOpacity} disabled={!p.wmOn} onChange={(e) => up("wmOpacity", Number(e.target.value))} /> <span className="text-[12px]">{p.wmOpacity}</span>
              </Row>
              <Row label="Kąt (°):" wide>
                <input type="range" min={0} max={90} value={p.wmAngle} disabled={!p.wmOn} onChange={(e) => up("wmAngle", Number(e.target.value))} /> <span className="text-[12px]">{p.wmAngle}</span>
              </Row>
              <Row label="Kolor:" wide>
                <input type="color" value={p.wmColor} disabled={!p.wmOn} onChange={(e) => up("wmColor", e.target.value)} />
              </Row>
            </div>
          )}

          {tab === "about" && (
            <div className="space-y-1 text-[12.5px] leading-relaxed text-[#333]">
              <div>
                <b>{label}</b>
              </div>
              <div>{isPdf ? "Wbudowana, wirtualna drukarka PdfForge – zapisuje wydruk jako plik PDF." : "Drukarka systemowa – wydruk wysyłany bezpośrednio (bez okna systemowego) w wersji EXE."}</div>
              <div className="text-[#777]">Ustawienia zapisują się osobno dla każdej drukarki i wracają przy kolejnym otwarciu okna Drukuj.</div>
              {!isPdf && desktop?.openDriverDialog && (
                <div className="pt-2">
                  <button className={btn} onClick={() => void openDriver("properties")}>
                    Właściwości drukarki Windows…
                  </button>
                </div>
              )}
              {msg && <div className="pt-1 text-[12px] text-[#2d9d78]">{msg}</div>}
            </div>
          )}
        </div>
      </div>
      {msg && tab !== "about" && <div className="mt-2 text-[12px] font-semibold text-[#2d9d78]">{msg}</div>}
      {editPdf && <PdfSettingsEdit cfg={pc} onSave={(c) => { setPc(c); setEditPdf(false); }} onClose={() => setEditPdf(false)} />}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/* „<ustawienia> – Ustawienia PdfForge PDF” (ustawienia wirtualnej drukarki PDF)                            */
/* ------------------------------------------------------------------ */

type EditSec = "general" | "images" | "color" | "adv";

function PdfSettingsEdit({ cfg, onSave, onClose }: { cfg: PdfPrinterSettings; onSave: (c: PdfPrinterSettings) => void; onClose: () => void }) {
  const [c, setC] = useState<PdfPrinterSettings>(cfg);
  const [sec, setSec] = useState<EditSec>("general");
  const up = <K extends keyof PdfPrinterSettings>(k: K, v: PdfPrinterSettings[K]) => setC((x) => ({ ...x, [k]: v }));
  const secs: { id: EditSec; label: string }[] = [
    { id: "general", label: "Ogólny" },
    { id: "images", label: "Obrazy" },
    { id: "color", label: "Kolor" },
    { id: "adv", label: "Zaawansowane" },
  ];
  return (
    <Shell
      title={`${PRESET_LABELS[c.preset]} – Ustawienia ${PDF_PRINTER_NAME}`}
      width={640}
      onClose={onClose}
      footer={
        <>
          <button className={btn} onClick={() => setC({ ...c, ...PRESETS[c.preset] })}>
            Wartości ustawienia
          </button>
          <button className={btnPrimary} onClick={() => onSave(c)}>
            OK
          </button>
          <button className={btn} onClick={onClose}>
            Anuluj
          </button>
        </>
      }
    >
      <div className="flex gap-3">
        <div className="w-[150px] shrink-0 rounded border border-[#d0d0d0] bg-white p-1">
          {secs.map((s) => (
            <button key={s.id} onClick={() => setSec(s.id)} className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[12.5px] ${sec === s.id ? "bg-[#0078d4] text-white" : "text-[#222] hover:bg-[#eee]"}`}>
              <FileText size={13} /> {s.label}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 rounded border border-[#d0d0d0] bg-white p-3">
          {sec === "general" && (
            <div className="space-y-1 text-[12.5px] text-[#333]">
              <div className="mb-2 rounded border border-[#e3e3e3] bg-[#fafafa] p-2 text-[12px] leading-snug">
                Ustawienia „{PRESET_LABELS[c.preset]}” – wszystkie strony wg ustawień okna Drukuj. {c.smart !== false ? "Tryb inteligentny: wynik jest wektorowy (tekst pozostaje tekstem); poniższe ustawienia obrazów dotyczą tylko arkuszy, które trzeba zapisać jako obraz (jasność / kontrast, „Drukuj jako obraz”)." : "Wynik to plik PDF z arkuszami jako obrazami w wybranej rozdzielczości."}
              </div>
              <Row label="Zgodność:" wide>
                <select className={selectCls} value="1.7" disabled>
                  <option value="1.7">PDF 1.7</option>
                </select>
              </Row>
              <Row label="Optymalizacja:" wide>
                <span className="text-[12px] text-[#555]">Strumienie obiektów skompresowane (szybki podgląd w internecie)</span>
              </Row>
            </div>
          )}
          {sec === "images" && (
            <div>
              <Row label="Rozdzielczość:" wide>
                <select className={`${selectCls} w-[180px]`} value={c.dpi} onChange={(e) => up("dpi", Number(e.target.value))}>
                  {DPI_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d} dpi
                    </option>
                  ))}
                </select>
              </Row>
              <Row label="Format obrazów:" wide>
                <Seg<"jpeg" | "png">
                  value={c.format}
                  onChange={(v) => up("format", v)}
                  options={[
                    { v: "jpeg", label: "JPEG (mały plik)" },
                    { v: "png", label: "PNG (bezstratny)" },
                  ]}
                />
              </Row>
              <Row label="Jakość JPEG:" wide>
                <input type="range" min={40} max={100} value={c.quality} disabled={c.format !== "jpeg"} onChange={(e) => up("quality", Number(e.target.value))} /> <span className="text-[12px]">{c.quality}%</span>
              </Row>
            </div>
          )}
          {sec === "color" && (
            <div>
              <Check checked={c.gray} onChange={(v) => up("gray", v)}>
                Zapisz cały dokument w skali szarości
              </Check>
              <div className="mt-1 text-[11.5px] text-[#777]">Kolor lub czerń i biel wybierasz w oknie Drukuj / zakładce „Jakość”.</div>
            </div>
          )}
          {sec === "adv" && (
            <div>
              <Row label="Tytuł PDF:" wide>
                <input className={`${inputCls} w-full`} placeholder="(nazwa dokumentu)" value={c.title} onChange={(e) => up("title", e.target.value)} />
              </Row>
              <Row label="Autor:" wide>
                <input className={`${inputCls} w-full`} value={c.author} onChange={(e) => up("author", e.target.value)} />
              </Row>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/* „Zaawansowane” – Zaawansowana konfiguracja drukowania                                                      */
/* ------------------------------------------------------------------ */

type AdvSec = "out" | "marks" | "ps" | "color";

export function PrinterAdvancedDialog({
  label,
  initial,
  onApply,
  onClose,
}: {
  label: string;
  initial: PrinterProps;
  onApply: (p: PrinterProps) => void;
  onClose: () => void;
}) {
  const [p, setP] = useState<PrinterProps>(initial);
  const [sec, setSec] = useState<AdvSec>("out");
  const up = <K extends keyof PrinterProps>(k: K, v: PrinterProps[K]) => setP((c) => ({ ...c, [k]: v }));
  const secs: { id: AdvSec; label: string }[] = [
    { id: "out", label: "Wyjście" },
    { id: "marks", label: "Znaczniki i spady" },
    { id: "ps", label: "Opcje PostScript" },
    { id: "color", label: "Zarządzanie kolorami" },
  ];
  return (
    <Shell
      title="Zaawansowana konfiguracja drukowania"
      width={720}
      onClose={onClose}
      footer={
        <>
          <button className={btn} onClick={() => setP((c) => ({ ...c, negative: false, mirror: false, brightness: 100, contrast: 100, pageInfo: false, cropMarks: false }))}>
            Ustawienia domyślne
          </button>
          <button className={btnPrimary} onClick={() => onApply(p)}>
            OK
          </button>
          <button className={btn} onClick={onClose}>
            Anuluj
          </button>
        </>
      }
    >
      <div className="mb-2 text-[12.5px] text-[#222]">
        Drukarka: <b>{label}</b>
      </div>
      <div className="flex gap-3">
        <div className="w-[170px] shrink-0 rounded border border-[#d0d0d0] bg-white p-1">
          {secs.map((s) => (
            <button key={s.id} onClick={() => setSec(s.id)} className={`block w-full rounded px-2 py-1 text-left text-[12.5px] ${sec === s.id ? "bg-[#0078d4] text-white" : "text-[#222] hover:bg-[#eee]"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="min-h-[260px] min-w-0 flex-1 rounded border border-[#d0d0d0] bg-white p-3">
          {sec === "out" && (
            <div className="space-y-1">
              <Row label="Kolor:" wide>
                <Seg<ColorMode>
                  value={p.color}
                  onChange={(v) => up("color", v)}
                  options={[
                    { v: "color", label: "Kompozytowy" },
                    { v: "gray", label: "Skala szarości" },
                    { v: "bw", label: "Czerń i biel" },
                  ]}
                />
              </Row>
              <Row label="Rozdzielczość rasteryzacji:" wide>
                <select className={`${selectCls} w-[160px]`} value={p.dpi} onChange={(e) => up("dpi", Number(e.target.value))}>
                  {DPI_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d} dpi
                    </option>
                  ))}
                </select>
              </Row>
              <div className="pl-[182px]">
                <Check checked={p.negative} onChange={(v) => up("negative", v)}>
                  Negatyw
                </Check>
                <Check checked={p.mirror} onChange={(v) => up("mirror", v)}>
                  Odbicie lustrzane (do kalki, folii)
                </Check>
              </div>
            </div>
          )}
          {sec === "marks" && (
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-[#222]">Znaczniki</div>
              <Check checked={p.cropMarks} onChange={(v) => up("cropMarks", v)}>
                Znaczniki przycięcia (narożniki obszaru druku)
              </Check>
              <Check checked={p.pageInfo} onChange={(v) => up("pageInfo", v)}>
                Informacje o stronie (nazwa pliku, data, program) u dołu arkusza
              </Check>
              <div className="mt-2 text-[11.5px] leading-snug text-[#777]">Znaczniki rysowane są na krawędzi obszaru, który drukarka faktycznie drukuje (patrz „Obszar drukarki” w oknie Drukuj).</div>
            </div>
          )}
          {sec === "ps" && (
            <div className="text-[12.5px] leading-relaxed text-[#555]">
              <b>Opcje PostScript</b> nie mają zastosowania: PdfForge wysyła do drukarki gotowe arkusze (bitmapy) przez sterownik systemowy, a nie program PostScript. Dla drukarki „PdfForge PDF”
              powstaje plik PDF.
            </div>
          )}
          {sec === "color" && (
            <div className="space-y-1">
              <div className="mb-1 text-[12.5px] text-[#555]">Korekta kolorów arkusza (przed wysłaniem do drukarki):</div>
              <Row label="Jasność (%):" wide>
                <input type="range" min={50} max={150} value={p.brightness} onChange={(e) => up("brightness", Number(e.target.value))} /> <span className="text-[12px]">{p.brightness}</span>
              </Row>
              <Row label="Kontrast (%):" wide>
                <input type="range" min={50} max={200} value={p.contrast} onChange={(e) => up("contrast", Number(e.target.value))} /> <span className="text-[12px]">{p.contrast}</span>
              </Row>
              <div className="pl-[182px]">
                <Check checked={p.saveToner} onChange={(v) => up("saveToner", v)} disabled={p.color === "bw"}>
                  Oszczędzaj tusz / toner
                </Check>
              </div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
