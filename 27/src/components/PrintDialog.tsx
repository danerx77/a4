import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { AlertTriangle, Info, Layers, Loader2, Lock, Printer, RefreshCw } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocState } from "../lib/types";
import { buildPrintPdf } from "../lib/printStamps";
import { defaultEncrypt, encryptPdf, loadEncryptPrefs, saveEncryptPrefs, type EncryptOptions } from "../lib/pdfCrypto";
import { PREVIEW_BG_CLASS, SECTION_WEIGHT, loadLayout, normalizeSections, storeLayout, type PrintLayout, type SectionId, type SectionPrefs } from "../lib/printLayout";
import { FitPane, HiddenSectionsBar, PSection } from "./PrintSections";
import { registerUiFonts } from "../lib/pdfText";
import { destroyPdf, openPdfBytes, pageDims, type PrintImage } from "../lib/pdf";
import { parseRange, printImages } from "../lib/print";
import {
  PAPERS,
  PAPER_IDS,
  LADDER,
  loadLast,
  planJob,
  renderSheet,
  renderIntent,
  MARKUP_LABEL,
  ruleCount,
  storeLast,
  type ColorMode,
  type FitMode,
  type Orient,
  type PageInfo,
  type PaperId,
  type PrintProfile,
  type PrintSettings,
  type Rules,
  type SheetSpec,
} from "../lib/printEngine";
import { Check, ProfileBar, Seg, inputCls, selectCls } from "./printUi";
import { adaptToPrinter } from "../lib/printerAdapt";
import { useStore } from "../store";
import { getPrefs, usePrefs } from "../lib/prefs";
import { loadRules, saveRules } from "../lib/printMemory";
import { PrinterAdvancedDialog, PrinterPropsDialog } from "./PrinterDialogs";
import {
  PDF_PRINTER,
  PDF_PRINTER_NAME,
  applyProps,
  defaultProps,
  loadProps,
  needsPost,
  postProcess,
  propsFromSettings,
  saveProps,
  type PrinterProps,
} from "../lib/printerProps";
import { deliverPdf, loadPdfPrinter, recodeSheet, sheetsToPdf, storePdfPrinter, type PdfPrinterSettings } from "../lib/pdfPrinter";
import { planToVectorPdf, rasterReason } from "../lib/vectorPdf";
import { addInvisibleText } from "../lib/textLayer";
import { collectOutline } from "../lib/bookmarks";
import { PrintPagesDialog } from "./PrintPagesDialog";
import { PreviewViewer, SheetNav } from "./PrintPreviewTools";
import { ResizableWindow } from "./ResizableWindow";
import { PrintLayoutMenu } from "./PrintLayoutMenu";
import { EncryptFields } from "./CryptoDialogs";

type Scope = "all" | "current" | "selected" | "range";

const MM = 72 / 25.4;
let tokenCounter = 0;

export function PrintDialog({
  doc,
  selected: selectedProp,
  current: currentProp,
  onClose,
}: {
  doc: DocState;
  /** 1-based numbers of the selected pages */
  selected: number[];
  /** 1-based number of the page currently visible */
  current: number;
  onClose: () => void;
}) {
  const total = doc.pages.length;
  const store = useStore();
  // snapshot taken when the dialog opens, so the preview does not restart on unrelated re-renders
  const [selected] = useState(selectedProp);
  const [current] = useState(currentProp);
  const [s, setS] = useState<PrintSettings>(() => loadLast());
  // ustawienia „strona po stronie” są pamiętane dla dokumentu (pod identyfikatorami stron) – przeżywają zamknięcie okna i zmiany w „Organizuj strony”
  const [rules, setRules] = useState<Rules>(() => loadRules(doc));
  const prefs = usePrefs();
  useEffect(() => {
    saveRules(doc, rules);
  }, [doc, rules]);
  const [scope, setScope] = useState<Scope>(selected.length ? "selected" : "all");
  const [range, setRange] = useState(`1-${total}`);
  const [tab, setTab] = useState<"size" | "multi">("size");
  const [subOpen, setSubOpen] = useState(false);
  const [run, setRun] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [layout, setLayoutState] = useState<PrintLayout>(() => loadLayout());
  const setLayout = (l: PrintLayout) => {
    setLayoutState(l);
    storeLayout(l);
  };
  /* stemple podpisów cyfrowych wstawione do wydruku */
  const [stampCount, setStampCount] = useState(0);
  const rangeRef = useRef<HTMLInputElement>(null);
  /* ochrona hasłem pliku z drukarki „PdfForge PDF” */
  const [cryptOn, setCryptOn] = useState(false);
  const [crypt, setCrypt] = useState<EncryptOptions>(() => ({ ...defaultEncrypt, ...loadEncryptPrefs() }));
  const [cryptOk, setCryptOk] = useState(false);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [faceIdx, setFaceIdx] = useState(0);
  /* powiększenie podglądu (1 = dopasuj do okna) i osobne, duże okno podglądu */
  const [pvZoom, setPvZoom] = useState(1);
  const [bigZoom, setBigZoom] = useState(1);
  const [bigView, setBigView] = useState(false);
  /** mnożnik rozdzielczości renderowanego arkusza – im większe przybliżenie, tym ostrzejszy podgląd */
  const resMul = (() => {
    const z = bigView ? bigZoom * 1.6 : pvZoom;
    return z <= 1.3 ? 1 : z <= 2.6 ? 2 : 3;
  })();
  const [preview, setPreview] = useState<{ url: string; busy: boolean }>({ url: "", busy: true });

  /* printer choice – the list is available in the desktop (EXE) version; a browser only offers its own print window */
  const desktop = window.pdfforge;
  const [printers, setPrinters] = useState<{ name: string; displayName: string; isDefault: boolean }[]>([]);
  const [printer, setPrinter] = useState<string>(() => {
    const v = localStorage.getItem("pdfforge.printer") ?? "";
    return window.pdfforge?.listPrinters || v === PDF_PRINTER ? v : "";
  });
  /* właściwości drukarki (przycisk „Właściwości”), ustawienia zaawansowane i wirtualna drukarka PdfForge PDF */
  const [props, setProps] = useState<PrinterProps>(() => loadProps(localStorage.getItem("pdfforge.printer") ?? "") ?? defaultProps);
  const [pdfCfg, setPdfCfg] = useState<PdfPrinterSettings>(() => loadPdfPrinter());
  const updatePdfCfg = (patch: Partial<PdfPrinterSettings>) => {
    const n = { ...pdfCfg, ...patch };
    setPdfCfg(n);
    storePdfPrinter(n);
  };
  const [propsOpen, setPropsOpen] = useState(false);
  const [askProps, setAskProps] = useState<null | "props" | "adv">(null);
  /** „Właściwości”: okno systemowe sterownika (EXE) albo okno PdfForge – według Preferencje → Drukowanie */
  const openSystemDriver = async (kind: "preferences" | "properties") => {
    const r = await desktop?.openDriverDialog?.(printer, kind);
    setNote(r?.ok ? "Otwarto okno systemowe drukarki. Po zmianach zamknij je i wróć tutaj – ustawienia sterownika obowiązują przy druku." : `Nie udało się otworzyć okna systemowego${r?.error ? `: ${r.error}` : ""}. Otwieram okno PdfForge.`);
    if (!r?.ok) setPropsOpen(true);
  };
  const canSystem = () => !!desktop?.openDriverDialog && !!printer && printer !== PDF_PRINTER;
  const openProps = async () => {
    const mode = getPrefs().propsMode;
    if (!canSystem() || mode === "app") return setPropsOpen(true);
    if (mode === "ask") return setAskProps("props");
    await openSystemDriver("preferences");
  };
  const openAdvanced = async () => {
    if (canSystem() && getPrefs().advancedSystem) return openSystemDriver("properties");
    setAdvOpen(true);
  };
  const [advOpen, setAdvOpen] = useState(false);
  const printerLabel = printer === PDF_PRINTER ? PDF_PRINTER_NAME : printer || "Drukarka systemowa";
  const rasterWhy = printer === PDF_PRINTER ? rasterReason(s, props, pdfCfg) : null;
  const [printersBusy, setPrintersBusy] = useState(false);
  const loadPrinters = async () => {
    if (!desktop?.listPrinters) return;
    setPrintersBusy(true);
    try {
      const list = await desktop.listPrinters();
      setPrinters(list);
      setPrinter((cur) => (cur && (cur === PDF_PRINTER || list.some((p) => p.name === cur)) ? cur : ""));
    } finally {
      setPrintersBusy(false);
    }
  };
  useEffect(() => {
    void loadPrinters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("pdfforge.printer", printer);
    } catch {
      /* ignore */
    }
  }, [printer]);

  /* po zmianie drukarki wracają jej zapisane właściwości (osobne dla każdej drukarki) */
  useEffect(() => {
    const saved = loadProps(printer);
    setProps(saved ?? defaultProps);
    if (printer === PDF_PRINTER) {
      setS((cur) => ({ ...(saved ? applyProps(cur, saved) : cur), dpi: pdfCfg.dpi, ...(pdfCfg.paper !== "auto" ? { autoPaper: false, paper: pdfCfg.paper } : {}) }));
    } else if (saved) {
      setS((cur) => applyProps(cur, saved));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);

  /* automatic adjustment to the chosen printer (EXE: reads the unprintable area, papers, duplex and colour from the system) */
  const [autoAdapt, setAutoAdapt] = useState(() => localStorage.getItem("pdfforge.printerAuto") !== "0");
  const [adapt, setAdapt] = useState<{ state: "idle" | "busy" | "ok" | "fail"; notes: string[]; error?: string }>({ state: "idle", notes: [] });
  useEffect(() => {
    try {
      localStorage.setItem("pdfforge.printerAuto", autoAdapt ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [autoAdapt]);
  useEffect(() => {
    if (!printer || printer === PDF_PRINTER || !desktop?.printerCaps) {
      setAdapt({ state: "idle", notes: [] });
      return;
    }
    let alive = true;
    setAdapt({ state: "busy", notes: [] });
    desktop
      .printerCaps(printer)
      .then((caps) => {
        if (!alive) return;
        if (!caps.ok) {
          setAdapt({ state: "fail", notes: [], error: caps.error });
          return;
        }
        const r = adaptToPrinter(s, caps);
        if (autoAdapt) setS((cur) => adaptToPrinter(cur, caps).settings);
        setAdapt({ state: "ok", notes: r.notes });
      })
      .catch((e: Error) => alive && setAdapt({ state: "fail", notes: [], error: e.message }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer, autoAdapt]);

  const set = <K extends keyof PrintSettings>(k: K, v: PrintSettings[K]) => setS((cur) => ({ ...cur, [k]: v }));

  const infos: PageInfo[] = useMemo(
    () =>
      doc.pages.map((p, i) => {
        const d = pageDims(p);
        return { num: i + 1, w: d.w, h: d.h };
      }),
    [doc.pages],
  );

  const nums = useMemo(() => {
    switch (scope) {
      case "all":
        return infos.map((i) => i.num);
      case "current":
        return [current];
      case "selected":
        return selected;
      default:
        return parseRange(range, total);
    }
  }, [scope, range, infos, current, selected, total]);

  /* liczby stron z uwzględnieniem „Wydruk strona po stronie”: pominięte strony nie są liczone jako „do wydruku” */
  const isSkipped = (n: number) => !!rules[n]?.skip;
  const skippedTotal = infos.filter((i) => isSkipped(i.num)).length;
  const printableAll = total - skippedTotal;
  const printableSel = selected.filter((n) => !isSkipped(n)).length;
  const printableNums = (nums ?? []).filter((n) => !isSkipped(n));
  /** zdejmuje „pomiń” ze wszystkich stron (klucz usuwany, żeby strona nie liczyła się jako „z własnymi ustawieniami”) */
  const restoreSkipped = () =>
    setRules((cur) => {
      const out: Rules = {};
      for (const [k, v] of Object.entries(cur)) {
        const { skip, ...rest } = v;
        void skip;
        if (Object.keys(rest).length) out[Number(k)] = rest;
      }
      return out;
    });
  const plan = useMemo(() => (nums?.length ? planJob(infos, nums, s, rules) : null), [infos, nums, s, rules]);

  /* build the PDF once – used for the preview and for the job */
  useEffect(() => {
    let alive = true;
    let handle: PDFDocumentProxy | null = null;
    (async () => {
      try {
        await registerUiFonts();
        const built = await buildPrintPdf(doc);
        if (alive) setStampCount(built.stamps);
        const d = await openPdfBytes(built.bytes);
        if (!alive) {
          void destroyPdf(d);
          return;
        }
        handle = d;
        setPdf(d);
      } catch (e) {
        if (alive) setError((e as Error).message || "Nie udało się przygotować dokumentu.");
      }
    })();
    return () => {
      alive = false;
      void destroyPdf(handle);
    };
  }, [doc]);

  useEffect(() => {
    if (plan && faceIdx >= plan.faces.length) setFaceIdx(Math.max(0, plan.faces.length - 1));
  }, [plan, faceIdx]);

  const face = plan?.faces[Math.min(faceIdx, (plan?.faces.length ?? 1) - 1)];

  /* podgląd na żywo – gotowe arkusze są pamiętane (zmiana arkusza i powrót są natychmiastowe), a następny arkusz renderuje się „na zapas” */
  const cacheRef = useRef(new Map<string, string>());
  const pdfTok = useMemo(() => ++tokenCounter, [pdf]);
  const previewDpi = (spec: SheetSpec) => {
    const q = prefs.previewQuality;
    const mul = resMul;
    const top = (q === "high" ? 150 : 110) * mul;
    if (!prefs.fastLargePages && q === "normal") return 110 * mul;
    // rozdzielczość dopasowana do wielkości podglądu na ekranie: A3 i większe nie są renderowane „na zapas” w 110 dpi;
    // przy przybliżeniu podglądu rozdzielczość rośnie (x2, x3), żeby szczegóły były ostre
    const longPx = (q === "fast" ? 700 : q === "high" ? 1800 : 1250) * mul;
    return Math.max(40, Math.min(top, longPx / (Math.max(spec.pw, spec.ph) / 72)));
  };
  const previewKey = (sp: SheetSpec) => `${pdfTok}|${sp.key}|${renderIntent(s)}|${prefs.previewQuality}|${prefs.fastLargePages}|x${resMul}`;
  useEffect(() => {
    let alive = true;
    if (!pdf || !face) return;
    if (!face.spec) {
      setPreview({ url: "", busy: false });
      return;
    }
    const spec = face.spec;
    const nextSpec = plan?.faces[Math.min(faceIdx, plan.faces.length - 1) + 1]?.spec;
    const cache = cacheRef.current;
    const render = async (sp: SheetSpec) => {
      const k = previewKey(sp);
      const hit = cache.get(k);
      if (hit) return hit;
      const { blob } = await renderSheet(pdf, sp, previewDpi(sp), renderIntent(s), 14e6);
      const url = URL.createObjectURL(blob);
      cache.set(k, url);
      if (cache.size > 16) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) {
          URL.revokeObjectURL(cache.get(oldest)!);
          cache.delete(oldest);
        }
      }
      return url;
    };
    const cached = cache.get(previewKey(spec));
    if (cached) setPreview({ url: cached, busy: false });
    else setPreview((p) => ({ ...p, busy: true }));
    const t = window.setTimeout(
      async () => {
        try {
          const url = await render(spec);
          if (!alive) return;
          setPreview({ url, busy: false });
          if (nextSpec) await render(nextSpec).catch(() => undefined);
        } catch {
          if (alive) setPreview((p) => ({ ...p, busy: false }));
        }
      },
      cached ? 0 : 120,
    );
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, face, s.asImage, s.markup, prefs.previewQuality, prefs.fastLargePages, resMul]);

  useEffect(
    () => () => {
      cacheRef.current.forEach((u) => URL.revokeObjectURL(u));
      cacheRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !run && !subOpen && !propsOpen && !advOpen && !bigView) onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, run, subOpen, propsOpen, advOpen, bigView]);

  const applyProfile = (p: PrintProfile) => {
    setS((cur) => ({ ...p.settings, copies: cur.copies }));
    setRules(p.rules);
  };

  const start = async () => {
    if (!plan || !pdf || !plan.faces.length) return;
    setError("");
    storeLast(s);
    const specs = new Map<string, (typeof plan.faces)[number]["spec"]>();
    plan.faces.forEach((f) => f.spec && specs.set(f.spec.key, f.spec));
    const urls = new Map<string, string>();
    const blobs = new Map<string, Blob>();
    try {
      // inteligentna drukarka PdfForge PDF: wynik wektorowy – tekst zostaje tekstem, bez rastrowania arkuszy
      if (printer === PDF_PRINTER && !rasterReason(s, props, pdfCfg)) {
        let vec: Awaited<ReturnType<typeof planToVectorPdf>> | null = null;
        try {
          setRun({ done: 0, total: plan.faces.length });
          const built = await buildPrintPdf(doc);
          const outline = await collectOutline(doc).catch(() => []);
          vec = await planToVectorPdf({
            outline,
            srcBytes: built.bytes,
            plan,
            intent: renderIntent(s),
            props,
            title: doc.name.replace(/\.pdf$/i, ""),
            hwMm: s.hwMargin,
            cfg: pdfCfg,
            onProgress: (d, t) => setRun({ done: d, total: t }),
          });
        } catch (e) {
          console.warn("Tryb wektorowy drukarki PDF nie powiódł się – używam arkuszy rastrowych:", e);
          vec = null;
        }
        if (vec) {
          let out = vec.bytes;
          const title = doc.name.replace(/\.pdf$/i, "");
          if (cryptOn) {
            saveEncryptPrefs(crypt);
            out = await encryptPdf(out, crypt);
          }
          const fileName = `${title} – wydruk${cryptOn ? " (chroniony)" : ""}.pdf`;
          const res = await deliverPdf(out, fileName, pdfCfg);
          if (res.canceled) {
            setRun(null);
            return;
          }
          if (!res.ok) throw new Error(res.error || "Nie udało się zapisać pliku PDF.");
          if (pdfCfg.showResult) await store.openFiles([new File([out as BlobPart], fileName, { type: "application/pdf" })]);
          onClose();
          return;
        }
      }
      let done = 0;
      setRun({ done, total: specs.size });
      for (const [key, spec] of specs) {
        const r0 = await renderSheet(pdf, spec!, s.dpi, renderIntent(s));
        // znak wodny, negatyw, lustro, jasność, znaczniki… (Właściwości / Zaawansowane)
        const blob = needsPost(props) ? await postProcess(r0.blob, props, { title: doc.name.replace(/\.pdf$/i, ""), hwMm: s.hwMargin, dpi: r0.dpi }) : r0.blob;
        blobs.set(key, blob);
        urls.set(key, URL.createObjectURL(blob));
        setRun({ done: ++done, total: specs.size });
      }
      // wirtualna drukarka PdfForge PDF – wynik to nowy plik PDF
      if (printer === PDF_PRINTER) {
        const title = doc.name.replace(/\.pdf$/i, "");
        const raw = await Promise.all(
          plan.faces.map(async (f) => ({
            w: f.w,
            h: f.h,
            mime: blobs.get(f.spec?.key ?? "")?.type || "image/jpeg",
            bytes: f.spec ? new Uint8Array(await blobs.get(f.spec.key)!.arrayBuffer()) : null,
            key: f.spec?.key,
          })),
        );
        let out = await sheetsToPdf(
          raw,
          pdfCfg,
          { title },
          (sh) => recodeSheet(sh, pdfCfg),
          // arkusze jako obrazy + niewidoczny tekst z pliku (zaznaczanie, szukanie)
          pdfCfg.textLayer === false || !pdf ? undefined : async (outDoc) => void (await addInvisibleText(outDoc, pdf, plan, { mirror: props.mirror })),
        );
        if (cryptOn) {
          saveEncryptPrefs(crypt);
          out = await encryptPdf(out, crypt);
        }
        urls.forEach((u) => URL.revokeObjectURL(u));
        const fileName = `${title} – wydruk${cryptOn ? " (chroniony)" : ""}.pdf`;
        const res = await deliverPdf(out, fileName, pdfCfg);
        if (res.canceled) {
          setRun(null);
          return;
        }
        if (!res.ok) throw new Error(res.error || "Nie udało się zapisać pliku PDF.");
        if (pdfCfg.showResult) await store.openFiles([new File([out as BlobPart], fileName, { type: "application/pdf" })]);
        onClose();
        return;
      }
      // a printer chosen from the list (desktop version) – print straight to it, no system dialog
      if (printer && desktop?.printSheets) {
        const sheets = await Promise.all(
          plan.faces.map(async (f) => ({
            w: f.w,
            h: f.h,
            mime: f.spec ? blobs.get(f.spec.key)?.type || (f.spec.color !== "bw" ? "image/jpeg" : "image/png") : "image/png",
            bytes: f.spec ? new Uint8Array(await blobs.get(f.spec.key)!.arrayBuffer()) : null,
          })),
        );
        const res = await desktop.printSheets({
          deviceName: printer,
          title: doc.name.replace(/\.pdf$/i, ""),
          duplex: plan.anyDuplex,
          duplexEdge: props.duplex === "short" ? "short" : "long",
          color: plan.faces.some((f) => f.spec && f.spec.color === "color"),
          dpi: s.dpi,
          sheets,
        });
        urls.forEach((u) => URL.revokeObjectURL(u));
        if (!res.ok) throw new Error(res.error || "Nie udało się wysłać wydruku do drukarki.");
        onClose();
        return;
      }
      const images: PrintImage[] = plan.faces.map((f) => ({
        url: f.spec ? urls.get(f.spec.key)! : "",
        w: f.w,
        h: f.h,
      }));
      await printImages(images, doc.name.replace(/\.pdf$/i, ""));
      onClose();
    } catch (e) {
      urls.forEach((u) => URL.revokeObjectURL(u));
      setError((e as Error).message || "Nie udało się przygotować wydruku.");
      setRun(null);
    }
  };

  const radio = (value: Scope, label: ReactNode, disabled = false) => (
    <label className={`flex items-center gap-2 py-0.5 text-[13px] ${disabled ? "text-[#aaa]" : "cursor-pointer text-[#222]"}`}>
      <input type="radio" name="scope" className="shrink-0 accent-[#1473e6]" checked={scope === value} disabled={disabled} onChange={() => setScope(value)} />
      {label}
    </label>
  );

  const fitRadio = (v: FitMode, label: string) => (
    <label className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px] text-[#222]">
      <input type="radio" name="fit" className="shrink-0 accent-[#1473e6]" checked={s.fit === v} onChange={() => set("fit", v)} />
      {label}
    </label>
  );

  const rc = ruleCount(rules);
  const firstPl = face?.spec?.placements[0];
  const busy = !!run;

  /* wspólne elementy podglądu (małego i dużego okna): nakładka obszaru poza zasięgiem drukarki, legenda, opis arkusza */
  const hwOverlay =
    s.showHw && face?.spec && face.spec.inset > 0
      ? (() => {
          const ix = (face.spec.inset / face.w) * 100;
          const iy = (face.spec.inset / face.h) * 100;
          const band = "absolute bg-[repeating-linear-gradient(45deg,rgba(215,55,63,0.22)_0,rgba(215,55,63,0.22)_3px,rgba(215,55,63,0.07)_3px,rgba(215,55,63,0.07)_6px)]";
          return (
            <>
              <div className={band} style={{ left: 0, top: 0, right: 0, height: `${iy}%` }} />
              <div className={band} style={{ left: 0, bottom: 0, right: 0, height: `${iy}%` }} />
              <div className={band} style={{ left: 0, top: `${iy}%`, bottom: `${iy}%`, width: `${ix}%` }} />
              <div className={band} style={{ right: 0, top: `${iy}%`, bottom: `${iy}%`, width: `${ix}%` }} />
              <div className="absolute border border-dashed border-[#d7373f]/80" style={{ left: `${ix}%`, right: `${ix}%`, top: `${iy}%`, bottom: `${iy}%` }} />
            </>
          );
        })()
      : null;
  const hwLegend =
    s.showHw && face?.spec && face.spec.inset > 0 ? (
      <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-[#a12a31]">
        <span className="inline-block h-2.5 w-4 shrink-0 rounded-sm border border-[#d7373f]/70 bg-[repeating-linear-gradient(45deg,rgba(215,55,63,0.35)_0,rgba(215,55,63,0.35)_2px,transparent_2px,transparent_4px)]" />
        Obszar poza zasięgiem drukarki ({(face.spec.inset / MM).toFixed(1)} mm z każdej strony) – tam nic się nie wydrukuje.
      </div>
    ) : null;
  const faceInfo =
    plan && face ? (
      <>
        <div className="mt-2 text-[12.5px] leading-relaxed text-[#444]">
          {face.spec && face.spec.pages.length === 1 && firstPl && (
            <>
              <b>skala PDF: {(firstPl.scale * 100).toFixed(1)}%</b> ·{" "}
            </>
          )}
          {face.spec && <>{face.spec.color === "bw" ? "czarno-biały" : face.spec.color === "gray" ? "skala szarości" : "kolor"}</>}
          {face.spec && face.spec.pages.length > 0 && <> · str. {face.spec.pages.join(", ")}</>}
          {face.spec && face.spec.copyOf > 1 && <span className="ml-1 rounded bg-[#c2185b] px-1.5 py-[1px] text-[11px] font-bold text-white">kopia {face.spec.copy} z {face.spec.copyOf}</span>}
        </div>
        <div className="mt-1 text-[12px] text-[#666]">
          Do wydrukowania: {plan.faces.length - plan.blanks} str. · {plan.sheets} {plan.anyDuplex ? "kartek" : "arkuszy"}
          {plan.blanks > 0 && ` (w tym ${plan.blanks} pustych stron wstawionych automatycznie)`}
        </div>
      </>
    ) : null;

  const footerEl = (
    <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#e3e3e3] bg-white px-5 py-3">
          <button onClick={onClose} disabled={busy} className="h-9 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee] disabled:opacity-40">
            Anuluj
          </button>
          <button
            onClick={start}
            disabled={!plan?.faces.length || !pdf || busy || (printer === PDF_PRINTER && cryptOn && !cryptOk)}
            className="flex h-9 items-center gap-2 rounded-full bg-[#1473e6] px-7 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]"
          >
            {run ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Przygotowanie {run.done}/{run.total}
              </>
            ) : (
              <>
                <Printer size={14} /> Drukuj
              </>
            )}
          </button>
    </div>
  );

  /* ---------- układ: ustawienia + podgląd (obok siebie, jedno pod drugim albo sam panel ustawień) ---------- */
  const body = (size: { w: number; h: number }) => {
    const narrow = size.w < 760;
    const side = narrow && layout.showPreview ? "bottom" : layout.side;
    const horizontal = side === "left" || side === "right";
    const previewOn = layout.showPreview;
    const fixedPrev = layout.previewW > 0 && horizontal && previewOn;
    const panelW = fixedPrev ? Math.max(300, size.w - Math.max(220, layout.previewW)) : Math.max(300, Math.min(layout.panelW, size.w - 280));
    const previewH = Math.max(150, Math.min(layout.previewH, size.h - 240));
    const zoom = layout.zoom;
    /* Układ „płaski” (minimalistyczny): etykieta ma szerokość tekstu, pole zajmuje resztę kolumny i nic nie wychodzi poza panel. */
    const F = layout.flat;
    const g2 = F ? "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5" : "grid grid-cols-[110px_1fr] items-center gap-x-4 gap-y-3";

    const startSplit = (e: RPointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const x0 = e.clientX;
      const y0 = e.clientY;
      const w0 = panelW;
      const h0 = previewH;
      const move = (ev: PointerEvent) => {
        if (horizontal) {
          const dx = ev.clientX - x0;
          setLayoutState((l) => ({ ...l, preset: "custom", previewW: l.previewW > 0 ? Math.round(Math.max(220, Math.min(size.w - 300, size.w - (side === "right" ? w0 + dx : w0 - dx)))) : 0, panelW: Math.round(Math.max(300, Math.min(size.w - 280, side === "right" ? w0 + dx : w0 - dx))) }));
        } else {
          const dy = ev.clientY - y0;
          setLayoutState((l) => ({ ...l, preset: "custom", previewH: Math.round(Math.max(150, Math.min(size.h - 240, side === "bottom" ? h0 - dy : h0 + dy))) }));
        }
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setLayoutState((l) => {
          storeLayout(l);
          return l;
        });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };

    /* ── sekcje panelu ustawień: kolejność, ukrywanie i zwijanie (lib/printLayout.ts → SectionPrefs) ── */
    const sec = normalizeSections(layout.sections);
    const patchSec = (fn: (x: SectionPrefs) => SectionPrefs) => setLayout({ ...layout, sections: fn(normalizeSections(layout.sections)) });
    const toggleSec = (id: SectionId) => patchSec((x) => ({ ...x, collapsed: x.collapsed.includes(id) ? x.collapsed.filter((k) => k !== id) : [...x.collapsed, id] }));
    const hideSec = (id: SectionId) => patchSec((x) => ({ ...x, hidden: [...x.hidden.filter((k) => k !== id), id] }));
    const showSec = (id: SectionId) => patchSec((x) => ({ ...x, hidden: x.hidden.filter((k) => k !== id) }));
    const moveSec = (id: SectionId, dir: -1 | 1) =>
      patchSec((x) => {
        const vis = x.order.filter((k) => !x.hidden.includes(k));
        const i = vis.indexOf(id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= vis.length) return x;
        const order = x.order.slice();
        const a = order.indexOf(id);
        const b = order.indexOf(vis[j]);
        order[a] = vis[j];
        order[b] = id;
        return { ...x, order };
      });
    const scopeLabel = scope === "range" ? `Strony ${range}` : scope === "selected" ? "Zaznaczone strony" : scope === "current" ? "Bieżąca strona" : `Wszystkie (${printableAll})`;
    const summaries: Partial<Record<SectionId, string>> = {
      printer: printerLabel,
      copies: `${s.copies} ${s.copies === 1 ? "kopia" : "kopie"}${s.collate ? ", sortowane" : ""}`,
      color: s.color === "bw" ? "Czarno-biały" : s.color === "gray" ? "Skala szarości" : "Kolor",
      sides: s.sides === "simplex" ? "Jednostronnie" : s.sides === "duplex" ? "Dwustronnie" : `Dwustronnie od str. ${s.duplexFrom}`,
      paper: s.autoPaper ? "Według rozmiaru strony" : PAPERS[s.paper].label,
      pages: s.markup === "print" ? scopeLabel : `${scopeLabel} · ${MARKUP_LABEL[s.markup]}`,
      perpage: rc > 0 ? `${rc} str. z własnymi ustawieniami` : "Brak",
      size: tab === "size" ? "Rozmiar" : `Wiele: ${s.nup} na arkuszu`,
      orient: s.orient === "auto" ? "Orientacja automatyczna" : s.orient === "portrait" ? "Pionowa" : "Pozioma",
      advanced: s.asImage ? `Jako obraz, ${s.dpi} dpi` : "Wyłączone",
      after: pdfCfg.showResult ? "Otwórz wynik po zapisie" : "Nie otwieraj wyniku",
    };
    const secBody: Record<SectionId, ReactNode> = {
      profile: (
        <div className="rounded-lg bg-[#f4f6fa] p-2">
                <ProfileBar settings={s} rules={rules} onApply={applyProfile} onMessage={setNote} />
                {note && <div className="mt-1.5 text-[12px] font-semibold text-[#2d9d78]">{note}</div>}
        </div>
      ),
      printer: (
        <div className={g2}>
                <label className="self-start pt-1.5 text-[13px] font-semibold text-[#333]">Drukarka:</label>
                <div>
                  <div className="flex items-center gap-2">
                    <select
                      value={printer}
                      onChange={(e) => setPrinter(e.target.value)}
                      className={`${selectCls} min-w-0 flex-1`}
                      aria-label="Drukarka"
                    >
                      <option value="">Wybierz w oknie drukowania systemu…</option>
                      <option value={PDF_PRINTER}>{PDF_PRINTER_NAME} (wirtualna drukarka – zapis do PDF)</option>
                      {printers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.displayName}
                          {p.isDefault ? " (domyślna)" : ""}
                        </option>
                      ))}
                    </select>
                    {desktop?.listPrinters && (
                      <button
                        onClick={() => void loadPrinters()}
                        disabled={printersBusy}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#c9c9c9] bg-white text-[#444] hover:bg-[#f3f3f3] disabled:opacity-50"
                        title="Odśwież listę drukarek"
                        aria-label="Odśwież listę drukarek"
                      >
                        <RefreshCw size={14} className={printersBusy ? "animate-spin" : ""} />
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void openProps()}
                      className="h-8 shrink-0 rounded-md border border-[#adadad] bg-[#f3f3f3] px-3 text-[12.5px] font-semibold text-[#222] hover:border-[#1473e6] hover:bg-[#eaf2fd]"
                      title="Właściwości drukarki: orientacja, papier, układ, jakość, znak wodny"
                    >
                      Właściwości
                    </button>
                    <button
                      onClick={() => void openAdvanced()}
                      className="h-8 shrink-0 rounded-md border border-[#adadad] bg-[#f3f3f3] px-3 text-[12.5px] font-semibold text-[#222] hover:border-[#1473e6] hover:bg-[#eaf2fd]"
                      title="Zaawansowane: wyjście, znaczniki, kolory"
                    >
                      Zaawansowane
                    </button>
                  </div>
                  <div className="mt-1 text-[11.5px] leading-snug text-[#888]">
                    {printer === PDF_PRINTER
                      ? "Wydruk zostanie zapisany jako nowy plik PDF. Ustawienia pliku: Właściwości."
                      : printer
                      ? "Wydruk pójdzie od razu na tę drukarkę (bez dodatkowego okna)."
                      : desktop?.listPrinters
                        ? printers.length
                          ? "Wybierz drukarkę z listy albo zostaw wybór w oknie systemowym (tam jest też „Zapisz jako PDF”)."
                          : "Nie znaleziono drukarek – wybierzesz je w oknie systemowym."
                        : "Przeglądarka nie udostępnia listy drukarek – drukarkę (lub „Zapisz jako PDF”) wybierzesz w oknie systemowym. Lista pojawia się w wersji EXE."}
                  </div>
                  {desktop?.printerCaps && printer && printer !== PDF_PRINTER && (
                    <div className="mt-2 rounded-lg border border-[#dbe6f5] bg-[#f3f8fe] px-3 py-2">
                      <Check checked={autoAdapt} onChange={setAutoAdapt}>
                        <b>Dopasuj ustawienia automatycznie do drukarki</b>
                      </Check>
                      <div className="ml-6 text-[11.5px] leading-snug text-[#4a6a95]">
                        {adapt.state === "busy" && "Odczytuję ustawienia drukarki…"}
                        {adapt.state === "ok" &&
                          (adapt.notes.length
                            ? (autoAdapt ? "Dopasowano: " : "Drukarka podaje: ") + adapt.notes.join(" · ") + "."
                            : "Sterownik drukarki nie podał dodatkowych informacji – ustaw obszar drukarki ręcznie.")}
                        {adapt.state === "fail" && `Nie udało się odczytać ustawień drukarki${adapt.error ? ` (${adapt.error})` : ""}. Ustaw obszar drukarki ręcznie.`}
                        {adapt.state === "idle" && "Obszar druku, największy papier, dupleks i kolor zostaną odczytane z drukarki."}
                      </div>
                    </div>
                  )}
                  {printer === PDF_PRINTER && (
                    <div className={`mt-2 rounded-lg border px-3 py-2 text-[12px] leading-snug ${rasterWhy ? "border-[#f0dfb0] bg-[#fff9e8] text-[#7a5b00]" : "border-[#cfe8d4] bg-[#f2faf4] text-[#2d6a3e]"}`}>
                      <div className="flex items-start gap-1.5">
                        <Info size={14} className="mt-0.5 shrink-0" />
                        <div>
                          {rasterWhy ? (
                            <>
                              <b>Wynik jako obraz.</b> {rasterWhy}
                            </>
                          ) : (
                            <>
                              <b>Inteligentna drukarka – wynik wektorowy.</b> Tekst i grafika zostają w PDF-ie (zaznaczanie, szukanie, mały plik).{s.color === "bw" ? " Czarno-biały zapisze się jako odcienie szarości." : ""}
                            </>
                          )}{" "}
                          <button type="button" className="underline" onClick={() => updatePdfCfg({ smart: pdfCfg.smart === false })}>
                            {pdfCfg.smart === false ? "Włącz tryb inteligentny" : "Wyłącz (zapisuj jako obrazy)"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {printer === PDF_PRINTER && (
                    <div className="mt-2 rounded-lg border border-[#e3e3e3] bg-white px-3 py-2">
                      <Check checked={cryptOn} onChange={setCryptOn}>
                        <Lock size={13} className="text-[#1473e6]" /> <b>Zabezpiecz plik PDF hasłem (szyfrowanie)</b>
                      </Check>
                      {cryptOn ? (
                        <div className="mt-1">
                          <EncryptFields value={crypt} onChange={setCrypt} compact onValid={setCryptOk} />
                        </div>
                      ) : (
                        <div className="ml-6 text-[11.5px] leading-snug text-[#888]">RC4 40/128 bit, AES 128 / AES 256, hasło do otwierania i hasło właściciela, uprawnienia (drukowanie, kopiowanie, zmiany).</div>
                      )}
                    </div>
                  )}
                </div>
        </div>
      ),
      copies: (
        <div className={g2}>
                <label className="text-[13px] font-semibold text-[#333]">Kopie:</label>
                <div className="flex flex-wrap items-center gap-4">
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={s.copies}
                    onChange={(e) => set("copies", Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                    className={`${inputCls} w-20`}
                  />
                  <Check checked={s.collate} onChange={(v) => set("collate", v)}>
                    Sortuj kopie
                  </Check>
                </div>
  
        </div>
      ),
      color: (
        <div className={g2}>
                <label className="text-[13px] font-semibold text-[#333]">Kolor:</label>
                <div className="flex flex-wrap items-center gap-3">
                  <Seg<ColorMode>
                    value={s.color}
                    options={[
                      { v: "bw", label: "Czarno-biały", title: "Wszystko co nie jest białe → czarne (próg)" },
                      { v: "gray", label: "Skala szarości" },
                      { v: "color", label: "Kolor" },
                    ]}
                    onChange={(v) => set("color", v)}
                  />
                  <Check checked={s.saveToner} onChange={(v) => set("saveToner", v)} disabled={s.color === "bw"}>
                    Oszczędzaj toner
                  </Check>
                </div>
  
                {s.color === "bw" && (
                  <>
                    <label className="text-[13px] text-[#555]">Próg czerni:</label>
                    <div className="flex items-center gap-3">
                      <input type="range" min={60} max={250} value={s.threshold} onChange={(e) => set("threshold", Number(e.target.value))} className="w-48 accent-[#1473e6]" />
                      <span className="w-8 text-[12px] text-[#666]">{s.threshold}</span>
                    </div>
                  </>
                )}
        </div>
      ),
      sides: (
        <div className={g2}>
                <label className="text-[13px] font-semibold text-[#333]">Strony arkusza:</label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={s.sides}
                    onChange={(e) => set("sides", e.target.value as PrintSettings["sides"])}
                    className={`${selectCls} !w-[230px]`}
                  >
                    <option value="simplex">Jednostronnie</option>
                    <option value="duplex">Dwustronnie (wszystkie strony)</option>
                    <option value="from">Dwustronnie od strony…</option>
                  </select>
                  {s.sides === "from" && (
                    <input
                      type="number"
                      min={1}
                      max={total}
                      value={s.duplexFrom}
                      onChange={(e) => set("duplexFrom", Math.max(1, Math.min(total, Number(e.target.value) || 1)))}
                      className={`${inputCls} w-20`}
                    />
                  )}
                </div>
  
        </div>
      ),
      paper: (
        <div>
          <div className={g2}>
                <label className="text-[13px] font-semibold text-[#333]">Papier:</label>
                <div>
                  <select
                    value={s.paper}
                    disabled={s.autoPaper}
                    onChange={(e) => set("paper", e.target.value as PaperId)}
                    className={`${selectCls} !w-[230px]`}
                  >
                    {PAPER_IDS.map((id) => (
                      <option key={id} value={id}>
                        {PAPERS[id].label}
                      </option>
                    ))}
                  </select>
                </div>
          </div>
              <div className="mt-1 rounded-lg border border-[#e3e3e3] p-3">
                <Check checked={s.autoPaper} onChange={(v) => set("autoPaper", v)}>
                  <b>Wybierz źródło papieru według rozmiaru strony PDF</b>
                </Check>
                <div className="ml-6 text-[11.5px] leading-snug text-[#777]">
                  Każda strona trafi na najmniejszy pasujący papier (A4, A3, A2…), więc w projekcie z A4 i A3 nie musisz nic wybierać ręcznie.
                </div>
                <div className="ml-6 mt-2 flex items-center gap-2 text-[12.5px] text-[#444]">
                  Największy papier w drukarce:
                  <select
                    value={s.maxPaper}
                    disabled={!s.autoPaper}
                    onChange={(e) => set("maxPaper", e.target.value as PaperId)}
                    className={`${selectCls} !w-[90px]`}
                  >
                    {LADDER.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ml-6 mt-1 text-[11.5px] leading-snug text-[#777]">Większe strony (np. A2 przy limicie A3) zostaną zmniejszone do tego papieru.</div>
              </div>
        </div>
      ),
      pages: (
        <div>
                {radio(
                  "all",
                  <>
                    Wszystkie ({printableAll})
                    {skippedTotal > 0 && <span className="ml-1.5 text-[11.5px] font-normal text-[#a15c00]">z {total} · {skippedTotal} pominięto w „strona po stronie”</span>}
                  </>,
                )}
                {radio("current", `Bieżąca strona (${current})${isSkipped(current) ? " – pominięta" : ""}`)}
                {radio("selected", `Zaznaczone strony (${printableSel})`, selected.length === 0)}
                <div className="flex items-center gap-2">
                  {radio("range", "Strony:")}
                  <input
                    ref={rangeRef}
                    value={range}
                    readOnly={scope !== "range"}
                    onMouseDown={() => scope !== "range" && setScope("range")}
                    onFocus={() => scope !== "range" && setScope("range")}
                    onChange={(e) => setRange(e.target.value)}
                    placeholder="np. 1-3, 5, 8-"
                    aria-label="Zakres stron do wydruku"
                    className={`h-7 w-[150px] min-w-0 rounded border px-2 text-[13px] outline-none transition-colors ${
                      scope !== "range"
                        ? "cursor-pointer border-[#d3d3d3] bg-[#ececec] text-[#9a9a9a]"
                        : nums
                          ? "border-[#1473e6] bg-white text-[#111] ring-2 ring-[#1473e6]/25"
                          : "border-[#d7373f] bg-white text-[#111] ring-2 ring-[#d7373f]/20"
                    }`}
                  />
                </div>
                {scope === "range" && !nums && <div className="mb-1 ml-6 text-[11.5px] text-[#d7373f]">Niepoprawny zakres (strony 1–{total}).</div>}
                {scope === "range" && nums && printableNums.length !== nums.length && <div className="mb-1 ml-6 text-[11.5px] text-[#a15c00]">W zakresie do wydruku: {printableNums.length} z {nums.length} (reszta pominięta w „strona po stronie”).</div>}
                {skippedTotal > 0 && (
                  <button
                    type="button"
                    onClick={restoreSkipped}
                    className="mb-0.5 ml-6 mt-0.5 text-[11.5px] font-semibold text-[#1473e6] hover:underline"
                  >
                    Przywróć pominięte strony ({skippedTotal})
                  </button>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-4">
                  <select value={s.subset} onChange={(e) => set("subset", e.target.value as PrintSettings["subset"])} className={`${selectCls} !w-[210px]`}>
                    <option value="all">Wszystkie strony w zakresie</option>
                    <option value="odd">Tylko nieparzyste</option>
                    <option value="even">Tylko parzyste</option>
                  </select>
                  <Check checked={s.reverse} onChange={(v) => set("reverse", v)}>
                    Odwróć kolejność stron
                  </Check>
                </div>
                <div className={`mt-2 ${F ? "flex flex-wrap items-center gap-x-2 gap-y-1" : "grid grid-cols-[130px_1fr] items-center gap-x-3"} text-[12.5px] text-[#444]`}>
                  <span className="font-semibold">Komentarze i formularze:</span>
                  <select value={s.markup} onChange={(e) => set("markup", e.target.value as PrintSettings["markup"])} className={`${selectCls} !w-[230px]`} title="Dokument i znaczniki: stemple, komentarze i pola formularza drukują się według flag w pliku. Wszystko jak na ekranie: także te bez flagi „drukuj”. Sam dokument: bez adnotacji.">
                    {(Object.keys(MARKUP_LABEL) as PrintSettings["markup"][]).map((k) => (
                      <option key={k} value={k}>
                        {MARKUP_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </div>
        </div>
      ),
      perpage: (
        <div>
              <button
                onClick={() => setSubOpen(true)}
                disabled={!pdf}
                className="flex w-full items-center gap-3 rounded-xl border border-[#1473e6]/40 bg-[#eef5fe] px-4 py-3 text-left transition-colors hover:bg-[#e1eefc] disabled:opacity-50"
              >
                <Layers size={20} className="shrink-0 text-[#1473e6]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-bold text-[#0b4fa8]">Wydruk strona po stronie…</span>
                  <span className="block text-[11.5px] leading-snug text-[#4a6a95]">
                    Osobne ustawienia dla wybranych stron: kolor / czarno-biały, papier, dwustronnie, skala oraz liczba kopii – z innymi ustawieniami dla każdej kopii (np. kopia 1 w kolorze na A3, kopia 2 czarno-biała na A4).
                  </span>
                </span>
                {rc > 0 && <span className="shrink-0 rounded-full bg-[#1473e6] px-2.5 py-1 text-[11.5px] font-bold text-white">{rc} str. z własnymi</span>}
              </button>
        </div>
      ),
      size: (
        <div>
                <div className="mb-3 inline-flex rounded-lg bg-[#efefef] p-0.5">
                  {(
                    [
                      ["size", "Rozmiar"],
                      ["multi", "Wiele stron"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      onClick={() => {
                        setTab(v);
                        if (v === "size") set("nup", 1);
                        else if (s.nup === 1) set("nup", 2);
                      }}
                      className={`h-7 rounded-md px-4 text-[12.5px] font-semibold ${tab === v ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555] hover:text-[#222]"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
  
                {tab === "size" ? (
                  <div>
                    {fitRadio("fit", "Dopasuj")}
                    {fitRadio("actual", "Rzeczywisty rozmiar")}
                    {fitRadio("shrink", "Zmniejsz zbyt duże strony")}
                    <div className="flex items-center gap-2">
                      {fitRadio("custom", "Własna skala:")}
                      <input
                        type="number"
                        min={10}
                        max={400}
                        disabled={s.fit !== "custom"}
                        value={s.customScale}
                        onChange={(e) => set("customScale", Math.max(10, Math.min(400, Number(e.target.value) || 100)))}
                        className={`${inputCls} !h-7 w-20`}
                      />
                      <span className="text-[13px] text-[#555]">%</span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[130px_1fr] items-center gap-x-3 gap-y-2.5">
                    <span className="text-[13px] text-[#333]">Stron na arkuszu:</span>
                    <select value={s.nup} onChange={(e) => set("nup", Number(e.target.value) as PrintSettings["nup"])} className={`${selectCls} !w-[120px]`}>
                      {[2, 4, 6, 9].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <span className="text-[13px] text-[#333]">Kolejność:</span>
                    <select value={s.nupOrder} onChange={(e) => set("nupOrder", e.target.value as "h" | "v")} className={`${selectCls} !w-[200px]`}>
                      <option value="h">Poziomo (wierszami)</option>
                      <option value="v">Pionowo (kolumnami)</option>
                    </select>
                    <span />
                    <Check checked={s.nupBorder} onChange={(v) => set("nupBorder", v)}>
                      Rysuj ramkę wokół stron
                    </Check>
                    <span />
                    <span className="text-[11.5px] leading-snug text-[#777]">W tym trybie papier i kolor arkusza wynikają z pierwszej strony na arkuszu.</span>
                  </div>
                )}
  
        </div>
      ),
      orient: (
                <div className={F ? g2 : "grid grid-cols-[124px_1fr] items-center gap-x-3 gap-y-2.5"}>
                  <span className="text-[13px] font-semibold text-[#333]">Orientacja:</span>
                  <Seg<Orient>
                    value={s.orient}
                    options={[
                      { v: "auto", label: "Automatycznie" },
                      { v: "portrait", label: "Pionowa" },
                      { v: "landscape", label: "Pozioma" },
                    ]}
                    onChange={(v) => set("orient", v)}
                  />
                  <span className="text-[13px] font-semibold text-[#333]">Obszar drukarki:</span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#555]">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.1}
                      value={s.hwMargin}
                      onChange={(e) => set("hwMargin", Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                      className={`${inputCls} w-[72px] shrink-0`}
                      aria-label="Obszar drukarki w milimetrach"
                    />
                    mm
                    <select
                      value=""
                      onChange={(e) => e.target.value !== "" && set("hwMargin", Number(e.target.value))}
                      className={`${selectCls} !w-[190px] min-w-0 max-w-full`}
                      aria-label="Gotowe ustawienia obszaru drukarki"
                    >
                      <option value="">Gotowe ustawienia…</option>
                      <option value="4.2">Laser / kopiarka (4,2 mm)</option>
                      <option value="3">Atramentowa (3 mm)</option>
                      <option value="6.35">Starsze drukarki (6,35 mm)</option>
                      <option value="0">Bez marginesu / PDF (0 mm)</option>
                    </select>
                  </div>
                  <span />
                  <div>
                    <Check checked={s.showHw} onChange={(v) => set("showHw", v)}>
                      Pokaż w podglądzie
                    </Check>
                    <div className="ml-6 mt-0.5 text-[11.5px] leading-snug text-[#888]">
                      Brzeg, którego drukarka nie wydrukuje – strona jest skalowana do obszaru w środku.
                    </div>
                  </div>
                  <span className="text-[13px] font-semibold text-[#333]">Margines:</span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#555]">
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      value={s.margin}
                      onChange={(e) => set("margin", Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                      className={`${inputCls} w-[72px] shrink-0`}
                    />
                    mm <span className="min-w-0 text-[11.5px] leading-snug text-[#888]">(dodatkowy, jeśli większy niż obszar drukarki)</span>
                  </div>
                </div>
      ),
      advanced: (
        <div>
                <Check checked={s.asImage} onChange={(v) => set("asImage", v)}>
                  <b>Drukuj jako obraz</b>
                </Check>
                <div className="ml-6 text-[11.5px] leading-snug text-[#777]">
                  Strona jest rysowana dokładnie tak, jak widać ją na ekranie (wszystkie widoczne warstwy, z kolorami) i wysyłana do drukarki jako bitmapa. Użyj, gdy
                  rysunek z CAD (DWG → PDF) drukuje jakąś warstwę na czarno, choć na ekranie jest szara lub kolorowa, albo gdy drukarka pomija cienkie linie,
                  przezroczystość lub cieniowanie.
                </div>
                <div className="mt-2 flex items-center gap-2 text-[12.5px] text-[#444]">
                  Jakość wydruku (rozdzielczość bitmapy):
                  <select value={s.dpi} onChange={(e) => set("dpi", Number(e.target.value))} className={`${selectCls} !w-[260px]`}>
                    <option value={150}>150 dpi (szkic)</option>
                    <option value={200}>200 dpi</option>
                    <option value={300}>300 dpi (zalecane)</option>
                    <option value={600}>600 dpi (bardzo dobra)</option>
                    <option value={1200}>1200 dpi (maksymalna – duże pliki)</option>
                  </select>
                </div>
                <div className="ml-0 mt-1 text-[11.5px] text-[#888]">Przy dużych formatach (A1, A0) rozdzielczość jest automatycznie ograniczana do rozsądnego rozmiaru bitmapy.</div>
        </div>
      ),
      after: (
        <div className="space-y-1">
          <Check checked={pdfCfg.showResult} onChange={(v) => updatePdfCfg({ showResult: v })}>
            <b>Otwórz wynik w programie po zapisaniu pliku PDF</b>
          </Check>
          <div className="ml-6 text-[11.5px] leading-snug text-[#777]">
            Dotyczy drukarki „{PDF_PRINTER_NAME}”. Wyłączone = plik zostaje tylko zapisany na dysku i nie otwiera się automatycznie w nowej karcie.
          </div>
          {desktop?.savePdf && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[12.5px] text-[#444]">
              Gdzie zapisać:
              <Seg<PdfPrinterSettings["output"]>
                value={pdfCfg.output}
                options={[
                  { v: "ask", label: "Pytaj o nazwę pliku" },
                  { v: "documents", label: "Od razu do Dokumenty" },
                ]}
                onChange={(v) => updatePdfCfg({ output: v })}
              />
            </div>
          )}
        </div>
      ),
    };
    const visible = sec.order.filter((id) => !sec.hidden.includes(id));
    const paneW = previewOn && horizontal ? panelW : size.w;
    const twoCols = layout.cols === 2 && paneW / (layout.autoFit ? Math.min(zoom, 0.85) : zoom) >= 600;
    const renderSec = (id: SectionId) => {
      const i = visible.indexOf(id);
      return (
        <PSection
          key={id}
          id={id}
          summary={summaries[id]}
          collapsed={sec.collapsed.includes(id)}
          dense={layout.dense}
          flat={layout.flat}
          first={i === 0}
          last={i === visible.length - 1}
          onToggle={() => toggleSec(id)}
          onMove={(d) => moveSec(id, d)}
          onHide={() => hideSec(id)}
        >
          {secBody[id]}
        </PSection>
      );
    };
    /* dwie kolumny: sekcje dzielone według przybliżonej wysokości, z zachowaniem kolejności (lewa kolumna = pierwsze sekcje) */
    const colSplit = (() => {
      const wt = (id: SectionId) => (sec.collapsed.includes(id) ? 0.6 : SECTION_WEIGHT[id]);
      const total = visible.reduce((a2, id) => a2 + wt(id), 0);
      const left: SectionId[] = [];
      const right: SectionId[] = [];
      let acc = 0;
      for (const id of visible) {
        if (right.length === 0 && (left.length === 0 || acc + wt(id) / 2 <= total / 2)) {
          left.push(id);
          acc += wt(id);
        } else right.push(id);
      }
      return { left, right };
    })();
    const settingsPane = (
      <FitPane
        zoom={zoom}
        fit={layout.autoFit}
        className={`pd-pane min-h-0 overflow-y-auto overflow-x-hidden ${layout.flat ? "pd-flat" : ""} ${previewOn ? (horizontal ? `shrink-0 ${side === "right" ? "border-r" : "border-l"} border-[#e3e3e3]` : "min-h-[140px] flex-1") : "flex-1"}`}
        style={previewOn && horizontal ? { width: panelW } : undefined}
        innerClassName={layout.flat ? "px-2.5 py-2" : "px-5 py-4"}
      >
        {note && sec.hidden.includes("profile") && <div className="mb-2 text-[12px] font-semibold text-[#2d9d78]">{note}</div>}
        {twoCols ? (
          <div className="grid grid-cols-2 items-start gap-x-2">
            <div className="min-w-0">{colSplit.left.map(renderSec)}</div>
            <div className="min-w-0">{colSplit.right.map(renderSec)}</div>
          </div>
        ) : (
          visible.map(renderSec)
        )}
        <HiddenSectionsBar hidden={sec.hidden} onShow={showSec} onShowAll={() => patchSec((x) => ({ ...x, hidden: [] }))} />
      </FitPane>
    );
    const splitter = (
      <div
        onPointerDown={startSplit}
        className={`group relative shrink-0 ${horizontal ? "w-1.5 cursor-col-resize" : "h-1.5 cursor-row-resize"} bg-transparent hover:bg-[#1473e6]/30`}
        title="Przeciągnij, aby zmienić podział"
        style={{ touchAction: "none", margin: horizontal ? (side === "right" ? "0 0 0 -3px" : "0 -3px 0 0") : undefined }}
      />
    );
    const previewPane = (
      <div className={`flex min-h-0 min-w-0 flex-col bg-[#f2f2f2] ${layout.flat ? "p-3" : "p-5"}`} style={horizontal ? { flex: 1 } : { height: previewH, flex: "none" }}>
        {plan && face && (
          <div className="mb-2 flex items-baseline justify-between text-[12.5px] text-[#444]">
            <span>
              Skaluj: <b className="text-[#111]">{face.spec && face.spec.placements.length === 1 && firstPl ? `${Math.round(firstPl.scale * 100)}%` : face.spec ? "wiele stron" : "—"}</b>
            </span>
            <span className="text-[#666]">
              {(face.w / MM).toFixed(0)} × {(face.h / MM).toFixed(0)} mm{face.spec ? ` · ${face.spec.paperId}` : ""}
            </span>
          </div>
        )}
        <div className="flex min-h-[170px] flex-1 flex-col">
          <PreviewViewer
            url={preview.url}
            busy={preview.busy}
            faceW={face?.w ?? 595}
            faceH={face?.h ?? 842}
            blank={face?.spec === null}
            empty={!plan || !face}
            bgClass={PREVIEW_BG_CLASS[layout.previewBg]}
            zoom={pvZoom}
            onZoom={setPvZoom}
            onExpand={() => setBigView((v) => !v)}
            expanded={bigView}
            small={horizontal && size.w - panelW < 420}
          >
            {hwOverlay}
          </PreviewViewer>
        </div>
        <div className="max-h-[52%] shrink-0 overflow-y-auto pr-0.5">
          {hwLegend}
          {plan && face && (
            <>
              <SheetNav index={Math.min(faceIdx, plan.faces.length - 1)} count={plan.faces.length} onChange={(i) => setFaceIdx(Math.max(0, Math.min(plan.faces.length - 1, i)))} label={plan.anyDuplex ? "Strona kartki" : "Arkusz"} />
              {faceInfo}
              {plan.anyDuplex && (
                <div className="mt-2 flex gap-2 rounded-lg bg-[#fff6e0] px-3 py-2 text-[12px] leading-snug text-[#7a5a00]">
                  <Info size={15} className="mt-0.5 shrink-0" />
                  <span>
                    W oknie drukarki włącz druk dwustronny (długa krawędź).
                    {plan.mixed && " Strony jednostronne dostają pustą stronę z tyłu, dzięki czemu dalsze strony dwustronne zaczynają się na nowej kartce."}
                  </span>
                </div>
              )}
              {plan.clipped && (
                <div className="mt-2 flex gap-2 rounded-lg bg-[#fdecec] px-3 py-2 text-[12px] leading-snug text-[#8a1f14]">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>Część zawartości wystaje poza obszar druku drukarki i zostanie obcięta. Wybierz „Dopasuj” lub „Zmniejsz zbyt duże strony”, aby zawartość zmieściła się na kartce.</span>
                </div>
              )}
              {prefs.printNoteScale && (s.fit === "fit" || s.fit === "shrink") && plan.scales.some((x) => x < 0.97) && (
                <div className="mt-2 flex gap-2 rounded-lg bg-[#eef5fe] px-3 py-2 text-[12px] leading-snug text-[#27508a]">
                  <Info size={15} className="mt-0.5 shrink-0" />
                  <span>Część stron jest zmniejszana, aby zmieściła się w obszarze druku drukarki. Do planów w pełnej skali użyj „Rzeczywisty rozmiar” i odpowiedniego papieru.</span>
                </div>
              )}
            </>
          )}
          {prefs.printNoteSign && stampCount > 0 && (
            <div className="mt-2 flex gap-2 rounded-lg bg-[#eaf7ee] px-3 py-2 text-[12px] leading-snug text-[#17562b]">
              <Info size={15} className="mt-0.5 shrink-0" />
              <span>
                Podpisy cyfrowe: {stampCount} {stampCount === 1 ? "stempel" : "stempli"} podpisu zostanie wydrukowane (status, ptaszek i dane podpisującego – tak jak na ekranie). Sam podpis kryptograficzny nie może zostać
                przeniesiony na papier ani do przetworzonego pliku PDF.
              </span>
            </div>
          )}
          <p className="mt-2 text-[11.5px] leading-snug text-[#888]">Wydruk zawiera Twoje zmiany: kolejność i obrót stron, edytowany tekst, nagłówek, stopkę i numerację. W oknie drukarki wybierz drukarkę lub „Zapisz jako PDF”.</p>
          {error && (
            <div className="mt-2 flex gap-2 rounded-md bg-[#fdecec] px-3 py-2 text-[12.5px] text-[#b3261e]">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}
        </div>
      </div>
    );
    if (!previewOn) return <div className="flex h-full min-h-0">{settingsPane}</div>;
    return (
      <div className={`flex h-full min-h-0 ${horizontal ? "flex-row" : "flex-col"}`}>
        {side === "right" && (
          <>
            {settingsPane}
            {splitter}
            {previewPane}
          </>
        )}
        {side === "left" && (
          <>
            {previewPane}
            {splitter}
            {settingsPane}
          </>
        )}
        {side === "bottom" && (
          <>
            {settingsPane}
            {splitter}
            {previewPane}
          </>
        )}
        {side === "top" && (
          <>
            {previewPane}
            {splitter}
            {settingsPane}
          </>
        )}
      </div>
    );
  };

  return (
    <>
      <ResizableWindow
        storageKey="print"
        title="Drukuj"
        subtitle={`${doc.name} · ${total} str.`}
        icon={<Printer size={18} className="text-[#1473e6]" />}
        defaultSize={{ w: 1120, h: Math.round(window.innerHeight * 0.92) }}
        minSize={{ w: 340, h: 420 }}
        onClose={onClose}
        closeDisabled={busy}
        escClose={false}
        headerExtra={<PrintLayoutMenu layout={layout} onChange={setLayout} />}
        footer={footerEl}
      >
        {body}
      </ResizableWindow>

      {bigView && plan && face && (
        <ResizableWindow
          storageKey="printbig"
          title="Podgląd wydruku"
          subtitle={`${doc.name} · ${plan.anyDuplex ? "strona kartki" : "arkusz"} ${Math.min(faceIdx, plan.faces.length - 1) + 1} z ${plan.faces.length}`}
          icon={<Printer size={18} className="text-[#1473e6]" />}
          defaultSize={{ w: Math.round(window.innerWidth * 0.9), h: Math.round(window.innerHeight * 0.92) }}
          minSize={{ w: 420, h: 380 }}
          z={160}
          onClose={() => setBigView(false)}
        >
          <div className="flex h-full min-h-0 flex-col bg-[#f2f2f2] p-3">
            <PreviewViewer
              url={preview.url}
              busy={preview.busy}
              faceW={face.w}
              faceH={face.h}
              blank={face.spec === null}
              bgClass={PREVIEW_BG_CLASS[layout.previewBg]}
              zoom={bigZoom}
              onZoom={setBigZoom}
              onExpand={() => setBigView(false)}
              expanded
            >
              {hwOverlay}
            </PreviewViewer>
            <div className="mx-auto w-full max-w-[720px] shrink-0">
              {hwLegend}
              <SheetNav index={Math.min(faceIdx, plan.faces.length - 1)} count={plan.faces.length} onChange={(i) => setFaceIdx(Math.max(0, Math.min(plan.faces.length - 1, i)))} label={plan.anyDuplex ? "Strona kartki" : "Arkusz"} />
              {faceInfo}
            </div>
          </div>
        </ResizableWindow>
      )}

      {askProps && (
        <div className="fixed inset-0 z-[170] flex items-center justify-center bg-black/35 p-4" onMouseDown={() => setAskProps(null)}>
          <div className="w-[420px] max-w-full rounded-2xl bg-white p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <div className="text-[15px] font-bold text-[#222]">Właściwości drukarki</div>
            <div className="mt-1 text-[12.5px] leading-relaxed text-[#555]">Którego okna użyć dla drukarki „{printerLabel}”?</div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                className="h-9 rounded-full bg-[#1473e6] text-[13px] font-semibold text-white hover:bg-[#0d66d0]"
                onClick={() => {
                  setAskProps(null);
                  void openSystemDriver("preferences");
                }}
              >
                Okno systemowe sterownika (Windows)
              </button>
              <button
                className="h-9 rounded-full border border-[#c9c9c9] text-[13px] font-semibold hover:bg-[#f3f3f3]"
                onClick={() => {
                  setAskProps(null);
                  setPropsOpen(true);
                }}
              >
                Okno PdfForge
              </button>
            </div>
            <div className="mt-3 text-[11.5px] text-[#777]">Wybór na stałe: Preferencje → Drukowanie → Przycisk „Właściwości”.</div>
          </div>
        </div>
      )}

      {propsOpen && (
        <PrinterPropsDialog
          printer={printer}
          label={printerLabel}
          initial={propsFromSettings(s, props)}
          pdfCfg={pdfCfg}
          onClose={() => setPropsOpen(false)}
          onApply={(np, pc) => {
            setProps(np);
            saveProps(printer, np);
            setPdfCfg(pc);
            storePdfPrinter(pc);
            setS((cur) => applyProps(cur, np));
            setPropsOpen(false);
            setNote(`Zapisano właściwości: ${printerLabel}`);
          }}
        />
      )}
      {advOpen && (
        <PrinterAdvancedDialog
          label={printerLabel}
          initial={propsFromSettings(s, props)}
          onClose={() => setAdvOpen(false)}
          onApply={(np) => {
            setProps(np);
            saveProps(printer, np);
            setS((cur) => applyProps(cur, np));
            setAdvOpen(false);
            setNote(`Zapisano ustawienia zaawansowane: ${printerLabel}`);
          }}
        />
      )}
      {subOpen && (
        <PrintPagesDialog
          doc={doc}
          settings={s}
          rules={rules}
          onSettings={setS}
          onRules={setRules}
          onApplyProfile={applyProfile}
          onClose={() => setSubOpen(false)}
        />
      )}
    </>
  );
}
