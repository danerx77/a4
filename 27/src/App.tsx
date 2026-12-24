import { useEffect, useRef, useState } from "react";
import { APP_ICON } from "./lib/appIcon";
import { ArrowLeft, FolderOpen, House, Layers, Loader2, MousePointerSquareDashed, MoveRight, Sparkles } from "lucide-react";
import { StoreProvider, useStore } from "./store";
import { TabBar } from "./components/TabBar";
import { ToolStrip } from "./components/ToolStrip";
import { CustomizeToolbarDialog } from "./components/ToolbarDialog";
import { resetLayout, toggleBar, useLayout } from "./lib/layout";
import { OrganizeView } from "./components/OrganizeView";
import { ViewerView } from "./components/ViewerView";
import { HFDialog } from "./components/HFDialog";
import { PrintDialog } from "./components/PrintDialog";
import { MenuBar, type DialogId } from "./components/MenuBar";
import { ToolDialog, type ToolId } from "./components/ToolDialogs";
import { DocPropsDialog, HelpDialog, SaveAsDialog } from "./components/AppDialogs";
import { PasswordPrompt } from "./components/CryptoDialogs";
import { CommandPalette } from "./components/CommandPalette";
import { MergeView } from "./components/MergeView";
import { EditPanel } from "./components/EditPanel";
import { WatermarkDialog } from "./components/WatermarkDialog";
import { SignaturesDialog, type SignTab } from "./components/SignaturesDialog";
import { registerPicker } from "./lib/picker";
import { UrlDialog } from "./components/UrlDialog";
import { PortfolioDialog } from "./components/PortfolioDialog";
import { AdvancedSearchDialog } from "./components/AdvancedSearchDialog";
import { SpellDialog } from "./components/SpellDialog";
import { AHome, HomeStyleSwitch, useHomeStyle } from "./components/AHome";
import { StandardsDialog } from "./components/StandardsDialog";
import { FormDistributeDialog, FormEditorDialog, FormTrackerDialog } from "./components/FormsDialogs";
import { CommentSummaryDialog } from "./components/CommentsExtras";
import { PropertiesBar } from "./components/PropertiesBar";
import type { StdId } from "./lib/pdfStandards";
import { RecentList } from "./components/RecentList";
import { filesFromTransfer, urlFromTransfer } from "./lib/fileRead";
import { SAMPLE_INFO } from "./lib/samples";
import { setFilePath } from "./lib/recentFiles";
import { SaveResultDialog, NewPdfDialog } from "./components/FileDialogs";
import { PreferencesDialog } from "./components/PreferencesDialog";
import { actionFor, comboOf } from "./lib/keymap";
import { OPEN_ACCEPT } from "./lib/convertToPdf";
import { runShortcut, shortcutForCombo } from "./lib/shortcuts";
import { getViewTool } from "./lib/viewTool";
import { pickPdfFilesWithHandles, rememberFilePath } from "./lib/fileIO";

function Logo() {
  const { docs } = useStore();
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("pdfforge:home"))}
      title="Ekran główny (pliki zostają otwarte – wrócisz do nich z karty)"
      className="flex h-[38px] shrink-0 items-center gap-2 border-b border-[#cdcdcd] bg-[#e3e3e3] pl-3 pr-2 hover:bg-[#d9d9d9]"
    >
      <img src={APP_ICON} alt="" width={24} height={24} className="h-6 w-6 rounded-md" draggable={false} />
      <span className="hidden text-[13px] font-bold tracking-tight text-[#2a2a2a] sm:inline">PdfForge</span>
      {docs.length > 0 && <House size={14} className="text-[#555]" />}
    </button>
  );
}

function EmptyState({ onBack }: { onBack?: () => void }) {
  const { addSample, openFiles } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-h-0 flex-1 overflow-auto bg-[#ececec] p-4 sm:p-8">
      <div className="m-auto w-full max-w-[860px]">
        {onBack && (
          <button onClick={onBack} className="mb-4 flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-[#1473e6] shadow-sm hover:bg-[#eaf2fe]">
            <ArrowLeft size={14} /> Wróć do otwartego dokumentu
          </button>
        )}
        <div className="mb-4 flex justify-end">
          <HomeStyleSwitch />
        </div>
        <div className="mb-8 text-center">
          <img src={APP_ICON} alt="PdfForge" className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg shadow-red-300/50" draggable={false} />
          <h1 className="text-[28px] font-bold tracking-tight text-[#1f1f1f]">PdfForge – organizuj, edytuj i drukuj pliki PDF</h1>
          <p className="mx-auto mt-2 max-w-[560px] text-[14px] leading-relaxed text-[#666]">
            Otwórz kilka plików, przeciągaj strony między kartami, łącz i dziel dokumenty, dodawaj numerację, nagłówek i stopkę,
            podpisuj i drukuj — z podglądem na żywo. Pliki nie opuszczają Twojego komputera.
          </p>
        </div>

        <div className="mb-4">
          <RecentList />
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_1.1fr]">
          <button
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            className="group flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#bdbdbd] bg-white px-8 py-12 text-center transition-colors hover:border-[#1473e6] hover:bg-[#f4f8fe]"
          >
            <FolderOpen size={38} strokeWidth={1.4} className="text-[#1473e6]" />
            <div className="text-[16px] font-semibold text-[#222]">Otwórz plik PDF</div>
            <div className="text-[12.5px] text-[#777]">kliknij lub upuść pliki tutaj – także z telefonu, pendrive’a lub chmury</div>
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent("pdfforge:open-url"));
              }}
              className="mt-1 rounded-full border border-[#1473e6] px-3 py-1 text-[12px] font-semibold text-[#1473e6] hover:bg-[#e8f0fb]"
            >
              Otwórz z adresu URL (OneDrive, Dysk Google…)
            </span>
            <input
              ref={inputRef}
              type="file"
              accept={OPEN_ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void openFiles(files);
              }}
            />
          </button>

          <div className="rounded-2xl border border-[#d6d6d6] bg-white p-5">
            <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-[#333]">
              <Sparkles size={15} className="text-[#1473e6]" /> Wypróbuj na przykładowych plikach
            </div>
            <div className="flex max-h-[min(52vh,420px)] flex-col gap-1.5 overflow-y-auto pr-1">
              {SAMPLE_INFO.map((s) => (
                <button
                  key={s.kind}
                  onClick={() => addSample(s.kind)}
                  className="flex shrink-0 items-center gap-2.5 rounded-lg border border-[#e2e2e2] px-2.5 py-1.5 text-left transition-colors hover:border-[#1473e6] hover:bg-[#f4f8fe]"
                >
                  <span className="flex h-8 w-6 shrink-0 items-center justify-center rounded-[3px] shadow-sm" style={{ background: s.color }}>
                    <span className="h-4 w-3 rounded-[1px] bg-white/90" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold leading-tight text-[#222]">{s.title}</span>
                    <span className="block text-[11px] leading-tight text-[#777]">{s.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-4 text-[12.5px] text-[#555] md:grid-cols-3">
          {[
            { icon: <Layers size={18} />, t: "Karty plików", d: "Każdy PDF ma własną kartę. Upuść strony na kartę, aby skopiować je do innego pliku – oryginał zostaje nienaruszony." },
            { icon: <MoveRight size={18} />, t: "Dwa pliki obok siebie", d: "Włącz „Dwa pliki” i przeciągaj strony między oknami. Ctrl/Alt kopiuje zamiast przenosić." },
            { icon: <MousePointerSquareDashed size={18} />, t: "Zaznaczanie stron", d: "Kliknij, Ctrl/Shift lub obrysuj prostokątem. Wiele stron przeciągniesz naraz." },
          ].map((f) => (
            <div key={f.t} className="flex gap-3 rounded-xl bg-white/60 p-4">
              <span className="mt-0.5 text-[#1473e6]">{f.icon}</span>
              <span>
                <b className="mb-0.5 block text-[13px] text-[#222]">{f.t}</b>
                {f.d}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const store = useStore();
  const { docs, ui, target, busy, toast, setUI } = store;
  const [hfOpen, setHfOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [dlg, setDlg] = useState<Exclude<DialogId, "print" | "hf" | null> | null>(null);
  const [stdInit, setStdInit] = useState<StdId>("pdfa2b");
  const [wmOpen, setWmOpen] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [custOpen, setCustOpen] = useState<null | "top" | "left">(null);
  const [home, setHome] = useState(false);
  const [prefsPage, setPrefsPage] = useState<string | undefined>(undefined);
  const homeStyle = useHomeStyle();
  const layout = useLayout();
  const fileRef = useRef<HTMLInputElement>(null);
  const pending = useRef<{ docId: string; index: number } | undefined>(undefined);
  const storeRef = useRef(store);
  storeRef.current = store;
  const dlgRef = useRef(dlg);
  dlgRef.current = dlg;
  const hfRef = useRef(hfOpen);
  hfRef.current = hfOpen || printOpen || wmOpen || urlOpen || !!custOpen || dlg !== null;

  // lets keyboard handlers elsewhere know that a dialog is open
  useEffect(() => {
    if (hfRef.current) document.body.dataset.modal = "1";
    else delete document.body.dataset.modal;
  });

  useEffect(() => {
    const onDialog = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id === "standards-x") {
        setStdInit("pdfx4");
        if (storeRef.current.target) setDlg("standards");
      } else if (id === "standards") {
        setStdInit("pdfa2b");
        if (storeRef.current.target) setDlg("standards");
      } else if (id === "advsearch" || id === "spell") {
        if (id === "advsearch" ? storeRef.current.docs.length : storeRef.current.target) setDlg(id);
      } else if (id === "comment-summary" || id === "forms-edit" || id === "forms-dist") {
        if (storeRef.current.target) setDlg(id);
      } else if (id === "forms-track") {
        setDlg("forms-track");
      } else if (id === "prefs" || (typeof id === "string" && id.startsWith("prefs:"))) {
        setPrefsPage(id === "prefs" ? undefined : id.slice(6));
        setDlg("prefs");
      } else if (id === "newpdf") {
        setDlg("newpdf");
      } else if (id === "portfolio" || id === "sign" || id === "sign-do" || id === "sign-ids" || id === "sign-trust" || id === "saveas" || id === "secure" || id === "props" || id === "help" || id === "merge" || (typeof id === "string" && id.startsWith("tool-"))) setDlg(id as never);
      else if (id === "print") {
        if (storeRef.current.target) setPrintOpen(true);
      } else if (id === "hf") {
        if (storeRef.current.target) setHfOpen(true);
      } else if (id === "watermark") {
        if (storeRef.current.target) setWmOpen(true);
      }
    };
    const onUrl = () => setUrlOpen(true);
    const onHome = () => setHome(true);
    window.addEventListener("pdfforge:home", onHome);
    const onCust = (e: Event) => setCustOpen(((e as CustomEvent<string>).detail === "left" ? "left" : "top"));
    window.addEventListener("pdfforge:customize-toolbar", onCust);
    window.addEventListener("pdfforge:dialog", onDialog);
    window.addEventListener("pdfforge:open-url", onUrl);
    return () => {
      window.removeEventListener("pdfforge:home", onHome);
      window.removeEventListener("pdfforge:customize-toolbar", onCust);
      window.removeEventListener("pdfforge:dialog", onDialog);
      window.removeEventListener("pdfforge:open-url", onUrl);
    };
  }, []);

  // wybór karty / otwarcie pliku zamyka ekran główny
  useEffect(() => setHome(false), [docs.length, store.active?.id]);

  // paste a PDF (Ctrl+V) or a link to one
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable='true']") || hfRef.current) return;
      const dt = e.clipboardData;
      if (!dt) return;
      void (async () => {
        const files = await filesFromTransfer(dt);
        if (files.length) {
          e.preventDefault();
          void storeRef.current.openFiles(files);
          return;
        }
        const url = urlFromTransfer(dt);
        if (url) {
          e.preventDefault();
          void storeRef.current.openFromUrl(url);
        }
      })();
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  // okno wyboru plików: Chrome / Edge – z uchwytami (dzięki temu „Zapisz” nadpisze plik), inaczej zwykłe pole plików
  const openPicker = (at?: { docId: string; index: number }) => {
    void (async () => {
      const files = await pickPdfFilesWithHandles();
      if (files === null) {
        pending.current = at;
        fileRef.current?.click();
      } else if (files.length) void storeRef.current.openFiles(files, at);
    })();
  };
  const openPickerRef = useRef(openPicker);
  openPickerRef.current = openPicker;

  useEffect(() => {
    registerPicker((at) => openPickerRef.current(at));
    return () => registerPicker(null);
  }, []);

  // desktop (Electron) app: PDFs passed from the system ("Open with…", drag onto the EXE)
  useEffect(() => {
    const bridge = window.pdfforge;
    if (!bridge) return;
    const toFiles = (list: { name: string; data: Uint8Array; path?: string }[]) =>
      list.map((f) => {
        const file = new File([f.data as BlobPart], f.name, { type: "application/pdf" });
        setFilePath(file, f.path);
        rememberFilePath(file, f.path);
        return file;
      });
    let off: (() => void) | undefined;
    bridge
      .takeInitialFiles()
      .then((list) => list.length && void storeRef.current.openFiles(toFiles(list)))
      .catch(() => undefined);
    off = bridge.onOpenFiles((list) => void storeRef.current.openFiles(toFiles(list)));
    return () => off?.();
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const s = storeRef.current;
      const t = s.target;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === "F8" && e.altKey) {
        e.preventDefault();
        resetLayout();
        return;
      }
      // skróty z tabeli `lib/keymap.ts` (zmieniane w Preferencje → Skróty klawiaturowe)
      const combo = comboOf(e);
      const act = combo ? actionFor(combo) : null;
      const typing = !!el.closest("input, textarea, select");
      if (act && (act.global || (!typing && !hfRef.current))) {
        const blocked = hfRef.current;
        let handled = true;
        switch (act.id) {
          case "bar-toolstrip":
            toggleBar("toolstrip");
            break;
          case "bar-lefttool":
            toggleBar("lefttool");
            break;
          case "bar-menubar":
            toggleBar("menubar");
            break;
          case "bar-propbar":
            toggleBar("propbar");
            break;
          case "advsearch":
            if (s.docs.length && !blocked) setDlg("advsearch");
            break;
          case "spell":
            if (t && !blocked) setDlg("spell");
            break;
          case "print":
            if (t && !blocked) setPrintOpen(true);
            break;
          case "prefs":
            if (!blocked || dlgRef.current === "prefs") setDlg((d) => (d === "prefs" ? null : "prefs"));
            if (!blocked) setPrefsPage(undefined);
            break;
          case "palette":
            return; // obsługuje CommandPalette
          case "open":
            pending.current = undefined;
            openPickerRef.current();
            break;
          case "openUrl":
            setUrlOpen(true);
            break;
          case "new":
            setDlg("newpdf");
            break;
          case "save":
            if (t) void s.save(t.id);
            break;
          case "saveAs":
            if (t) setDlg("saveas");
            break;
          case "props":
            if (t) setDlg("props");
            break;
          case "close":
            if (t) s.closeDoc(t.id);
            break;
          case "closeAll":
            s.closeAll();
            break;
          case "undo":
            s.undo();
            break;
          case "redo":
          case "redo2":
            s.redo();
            break;
          default:
            handled = false;
        }
        if (handled) {
          e.preventDefault();
          return;
        }
      }
      // własne skróty użytkownika (panel boczny „Skróty”, `lib/shortcuts.ts`)
      if (combo && !act && !typing && !hfRef.current) {
        const us = shortcutForCombo(combo);
        if (us) {
          e.preventDefault();
          const err = runShortcut(us, { store: s, vt: getViewTool() });
          if (err) s.notify(err);
          return;
        }
      }
      if (typing || hfRef.current) return;
      if (s.ui.mode === "organize" && t) {
        if (mod && k === "a") {
          e.preventDefault();
          s.setSelection(t.id, t.pages.map((p) => p.id));
        } else if (e.key === "Delete" || e.key === "Backspace") {
          const ids = s.getSelection(t.id);
          if (ids.length) {
            e.preventDefault();
            s.remove(t.id, ids);
          }
        } else if (e.key === "Escape") {
          s.setSelection(t.id, []);
        }
      }
    };
    const clearDrag = () => storeRef.current.drag && storeRef.current.setDrag(null);
    const move = (e: MouseEvent) => {
      if (e.buttons === 0) clearDrag();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("dragend", clearDrag);
    window.addEventListener("drop", clearDrag);
    window.addEventListener("mousemove", move);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("dragend", clearDrag);
      window.removeEventListener("drop", clearDrag);
      window.removeEventListener("mousemove", move);
    };
  }, []);

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#ececec] text-[13px] text-[#2c2c2c]"
      onDragOver={(e) => {
        const t = e.dataTransfer.types;
        if (t.includes("Files") || t.includes("text/uri-list")) e.preventDefault();
      }}
      onDrop={(e) => {
        const dt = e.dataTransfer;
        if (!dt.types.includes("Files") && !dt.types.includes("text/uri-list")) return;
        e.preventDefault();
        const url = urlFromTransfer(dt);
        void filesFromTransfer(dt).then((files) => {
          if (files.length) void store.openFiles(files);
          else if (url) void store.openFromUrl(url);
          else store.notify("Nie udało się odczytać upuszczonych plików. Użyj przycisku „Otwórz” albo „Otwórz z adresu URL…”.");
        });
      }}
    >
      {layout.tabbar && (
        <div className="flex shrink-0">
          <Logo />
          <div className="min-w-0 flex-1">
            <TabBar />
          </div>
        </div>
      )}

      {layout.menubar ? (
        <MenuBar
          onDialog={(d) => {
            if (d === "print") setPrintOpen(true);
            else if (d === "hf") setHfOpen(true);
            else setDlg(d);
          }}
        />
      ) : (
        <button
          onClick={() => toggleBar("menubar")}
          title="Pokaż pasek menu (F9)"
          className="absolute left-1/2 top-0 z-[70] h-[6px] w-24 -translate-x-1/2 rounded-b-full bg-[#1473e6]/60 hover:h-[10px] hover:bg-[#1473e6]"
          aria-label="Pokaż pasek menu"
        />
      )}

      {docs.length > 0 && !home && layout.toolstrip && <ToolStrip onHF={() => setHfOpen(true)} onPrint={() => setPrintOpen(true)} />}
      {docs.length > 0 && !home && layout.propbar && ui.mode !== "organize" && <PropertiesBar />}

      {docs.length === 0 || home ? (
        homeStyle === "a" ? <AHome onBack={docs.length > 0 ? () => setHome(false) : undefined} /> : <EmptyState onBack={docs.length > 0 ? () => setHome(false) : undefined} />
      ) : ui.mode === "organize" ? (
        <OrganizeView />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 overflow-hidden">
            <ViewerView />
          </div>
          {ui.textTool && target && (
            <EditPanel
              doc={target}
              onClose={() => setUI({ textTool: false })}
              onHF={() => setHfOpen(true)}
              onWatermark={() => setWmOpen(true)}
              onMerge={() => setDlg("merge")}
              onPrint={() => setPrintOpen(true)}
            />
          )}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept={OPEN_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          const at = pending.current;
          pending.current = undefined;
          if (files.length) void store.openFiles(files, at);
        }}
      />

      {custOpen && <CustomizeToolbarDialog which={custOpen} onClose={() => setCustOpen(null)} />}

      {hfOpen && target && <HFDialog key={target.id} doc={target} onClose={() => setHfOpen(false)} />}

      {printOpen && target && (
        <PrintDialog
          key={target.id}
          doc={target}
          selected={target.pages.map((p, i) => (store.getSelection(target.id).includes(p.id) ? i + 1 : 0)).filter(Boolean)}
          current={Math.min(ui.page, target.pages.length - 1) + 1}
          onClose={() => setPrintOpen(false)}
        />
      )}

      {urlOpen && <UrlDialog onClose={() => setUrlOpen(false)} />}
      {dlg === "merge" && <MergeView onClose={() => setDlg(null)} />}
      {dlg === "portfolio" && <PortfolioDialog onClose={() => setDlg(null)} />}
      {dlg === "advsearch" && <AdvancedSearchDialog onClose={() => setDlg(null)} />}
      {dlg === "comment-summary" && target && <CommentSummaryDialog key={target.id} doc={target} onClose={() => setDlg(null)} />}
      {dlg === "forms-edit" && target && <FormEditorDialog key={target.id} doc={target} onClose={() => setDlg(null)} />}
      {dlg === "forms-dist" && target && <FormDistributeDialog key={target.id} doc={target} onClose={() => setDlg(null)} onTrack={() => setDlg("forms-track")} />}
      {dlg === "forms-track" && <FormTrackerDialog onClose={() => setDlg(null)} />}
      {dlg === "spell" && target && <SpellDialog key={target.id} onClose={() => setDlg(null)} />}
      {dlg === "standards" && target && <StandardsDialog key={`${target.id}-${stdInit}`} initial={stdInit} onClose={() => setDlg(null)} />}
      {wmOpen && target && <WatermarkDialog key={target.id} doc={target} onClose={() => setWmOpen(false)} />}
      {dlg === "newpdf" && <NewPdfDialog onClose={() => setDlg(null)} />}
      {dlg === "prefs" && <PreferencesDialog initial={prefsPage} onClose={() => setDlg(null)} />}
      <SaveResultDialog />
      {dlg === "saveas" && target && <SaveAsDialog key={target.id} doc={target} onClose={() => setDlg(null)} />}
      {dlg === "secure" && target && <SaveAsDialog key={`sec-${target.id}`} doc={target} secure onClose={() => setDlg(null)} />}
      <PasswordPrompt />
      <CommandPalette />
      {dlg === "props" && target && <DocPropsDialog key={target.id} doc={target} onClose={() => setDlg(null)} />}
      {dlg === "help" && <HelpDialog onClose={() => setDlg(null)} />}
      {typeof dlg === "string" && dlg.startsWith("tool-") && <ToolDialog tool={dlg.slice(5) as ToolId} onClose={() => setDlg(null)} />}
      {(dlg === "sign" || dlg === "sign-do" || dlg === "sign-ids" || dlg === "sign-trust") && (
        <SignaturesDialog
          key={`${dlg}-${target?.id ?? ""}`}
          doc={target ?? null}
          initialTab={({ sign: "verify", "sign-do": "sign", "sign-ids": "ids", "sign-trust": "trust" } as Record<string, SignTab>)[dlg]}
          onClose={() => setDlg(null)}
        />
      )}

      {busy && (
        <div className="fixed left-1/2 top-14 z-[120] flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#2b2b2b] px-4 py-2 text-[12.5px] font-medium text-white shadow-xl">
          <Loader2 size={15} className="animate-spin" /> {busy}
        </div>
      )}
      {toast && (
        <div
          key={toast.id}
          className="fixed bottom-6 left-1/2 z-[120] flex -translate-x-1/2 items-center gap-4 rounded-lg bg-[#2b2b2b] px-4 py-2.5 text-[13px] text-white shadow-xl"
        >
          <span>{toast.msg}</span>
          {toast.action && (
            <button
              className="font-semibold text-[#7db7ff] hover:text-white"
              onClick={() => {
                toast.action!.run();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
