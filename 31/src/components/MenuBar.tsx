import { useEffect, useRef, useState, type ReactNode } from "react";
import { Accessibility, BadgeCheck, Check, ChevronRight, ClipboardList, Combine, FileArchive, FileOutput, FilePen, FilePlus2, FileSignature, FolderArchive, Film, GitCompare, LayoutGrid, Lock, MessageSquare, PenTool, Printer, Ruler, ScanText, Send, Stamp, Eraser, Sparkles, Code2, ListChecks, X, Scissors, Crop, PaintBucket, FileCheck2, SpellCheck2, Search } from "lucide-react";
import { useStore } from "../store";
import { pickFiles } from "../lib/picker";
import { buildPdf } from "../lib/export";
import { hintFor } from "../lib/keymap";
import { openPreferences } from "../lib/prefs";
import { SAMPLE_INFO } from "../lib/samples";
import { viewAction } from "../lib/commands";
import { clearRecent, recentLimit, useRecent } from "../lib/recentFiles";
import { useOpenRecent } from "./RecentList";
import { setViewTool } from "../lib/viewTool";
import { toggleDetectShow, useDetect } from "../lib/detectView";
import { openCustomizeToolbar, resetLayout, resetToolbar, toggleBar, useLayout } from "../lib/layout";
import { rowPad, sepMargin, useMenuFit } from "../lib/menuFit";

export type ToolDialogId = "tool-export" | "tool-create" | "tool-compress" | "tool-fill" | "tool-stamp" | "tool-ocr" | "tool-split" | "tool-crop" | "tool-sanitize" | "tool-background" | "tool-convert" | "tool-toPdf" | `tool-convert:${string}`;
export type DialogId = "comment-summary" | "forms-edit" | "forms-dist" | "forms-track" | "advsearch" | "spell" | "standards" | "portfolio" | "print" | "hf" | "merge" | "saveas" | "newpdf" | "prefs" | "secure" | "props" | "help" | "sign" | "sign-do" | "sign-ids" | "sign-trust" | ToolDialogId | null;

interface Item {
  label?: string;
  hint?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick?: () => void;
  sep?: boolean;
  sub?: Item[];
}

const SEP: Item = { sep: true };

function Dropdown({ items, onPick, sub }: { items: Item[]; onPick: () => void; sub?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // dopasowanie do wysokości okna: zwarte odstępy, a w ostateczności przewijanie (podmenu są „fixed”, więc nie są ucinane)
  const fit = useMenuFit(ref, sub ? "sub" : "below", items.length);
  return (
    <div
      ref={ref}
      className={`z-[90] min-w-[250px] overflow-y-auto overscroll-contain rounded-lg border border-[#d0d0d0] bg-white shadow-[0_6px_24px_rgba(0,0,0,0.22)] ${fit.dens === 2 ? "py-0.5" : "py-1"} ${
        sub ? "fixed w-max" : "absolute left-0 top-full mt-px"
      }`}
      style={{
        maxHeight: fit.maxH,
        ...(sub ? (fit.pos ? { left: fit.pos.left, top: fit.pos.top } : { left: 0, top: 0, visibility: "hidden" as const }) : null),
      }}
      onMouseLeave={() => setOpen(null)}
    >
      {items.map((it, i) =>
        it.sep ? (
          <div key={i} className={`mx-3 h-px bg-[#e3e3e3] ${sepMargin(fit.dens)}`} />
        ) : (
          <div key={i} className="relative" onMouseEnter={() => setOpen(it.sub && !it.disabled ? i : null)}>
            <button
              disabled={it.disabled}
              title={it.disabled ? "Ta funkcja będzie dostępna wkrótce lub wymaga otwartego dokumentu" : undefined}
              onClick={() => {
                if (it.sub) return;
                onPick();
                it.onClick?.();
              }}
              className={`flex w-full items-center gap-2 px-4 text-left ${rowPad(fit.dens, "dropdown")} ${
                it.disabled ? "cursor-default text-[#a4a4a4]" : "text-[#1f1f1f] hover:bg-[#e8f0fb]"
              }`}
            >
              <span className="w-3.5 shrink-0">{it.checked && <Check size={13} />}</span>
              <span className="max-w-[340px] flex-1 truncate whitespace-nowrap">{it.label}</span>
              {it.hint && <span className="ml-8 whitespace-nowrap text-[12px] text-[#777]">{it.hint}</span>}
              {it.sub && <ChevronRight size={13} className="text-[#777]" />}
            </button>
            {it.sub && open === i && <Dropdown items={it.sub} onPick={onPick} sub />}
          </div>
        ),
      )}
    </div>
  );
}

const TOOL_ICON = (c: string, n: ReactNode) => <span style={{ color: c }}>{n}</span>;

export function MenuBar({ onDialog }: { onDialog: (d: DialogId) => void }) {
  const store = useStore();
  const { docs, target, ui, setUI } = store;
  const [open, setOpen] = useState<string | null>(null);
  const [tools, setTools] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const layout = useLayout();
  const detect = useDetect();
  const root = useRef<HTMLDivElement>(null);
  const recent = useRecent();
  const openRecent = useOpenRecent();

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) {
        setOpen(null);
        setTools(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setTools(false);
      }
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const has = !!target;
  const organize = ui.mode === "organize";
  const sel = target ? store.getSelection(target.id) : [];
  const docId = target?.id ?? "";

  const insertIndex = () => {
    if (!target) return 0;
    if (!sel.length) return target.pages.length;
    return Math.max(...sel.map((id) => target.pages.findIndex((p) => p.id === id))) + 1;
  };

  const menus: Record<string, Item[]> = {
    // Menu „Plik” – układ jak w popularnych czytnikach PDF (Otwórz, Utwórz, Zapisz, Eksportuj, Drukuj, Szukaj, Widok, Okno, Pomoc, Preferencje…)
    Plik: [
      { label: "Otwórz…", hint: hintFor("open"), onClick: () => pickFiles() },
      { label: "Otwórz z adresu URL (chmura, OneDrive)…", hint: hintFor("openUrl"), onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:open-url")) },
      {
        label: "Otwórz ostatnie pliki",
        disabled: recent.length === 0,
        sub: [
          ...recent.slice(0, recentLimit()).map((r) => ({ label: `${r.pinned ? "📌 " : ""}${r.name}`, hint: `${r.pages} str.`, onClick: () => void openRecent(r) })),
          SEP,
          { label: "Pokaż wszystkie na ekranie głównym", onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:home")) },
          { label: "Wyczyść listę ostatnich", onClick: () => clearRecent(true) },
        ],
      },
      {
        label: "Utwórz",
        sub: [
          { label: "Pusty plik PDF…", hint: hintFor("new"), onClick: () => onDialog("newpdf") },
          { label: "Z obrazów lub tekstu…", onClick: () => onDialog("tool-create") },
          { label: "Z Worda, Excela, PowerPointa i innych…", onClick: () => onDialog("tool-toPdf") },
          { label: "Połącz pliki w jeden PDF…", onClick: () => onDialog("merge") },
          { label: "Portfolio PDF…", onClick: () => onDialog("portfolio") },
          SEP,
          ...SAMPLE_INFO.map((s) => ({ label: `Przykład: ${s.title}`, onClick: () => void store.addSample(s.kind) })),
        ],
      },
      { label: "Połącz pliki…", onClick: () => onDialog("merge") },
      SEP,
      { label: "Zapisz", hint: hintFor("save"), disabled: !has, onClick: () => target && void store.save(target.id) },
      { label: "Zapisz jako…", hint: hintFor("saveAs"), disabled: !has, onClick: () => onDialog("saveas") },
      {
        label: "Zapisz jako inny",
        disabled: !has,
        sub: [
          { label: "Plik PDF…", onClick: () => onDialog("tool-export") },
          { label: "Zabezpiecz hasłem (szyfrowanie)…", onClick: () => onDialog("secure") },
          { label: "PDF o mniejszej wielkości…", onClick: () => onDialog("tool-compress") },
          { label: "Obrazy (PNG / JPEG)…", onClick: () => onDialog("tool-export") },
          { label: "Tekst (TXT)…", onClick: () => onDialog("tool-export") },
          SEP,
          { label: "Dokument Word (.docx)…", onClick: () => onDialog("tool-convert:docx") },
          { label: "Arkusz Excel (.xlsx)…", onClick: () => onDialog("tool-convert:xlsx") },
          { label: "Prezentacja PowerPoint (.pptx)…", onClick: () => onDialog("tool-convert:pptx") },
          { label: "HTML, RTF, XML, CSV i inne…", onClick: () => onDialog("tool-convert") },
          SEP,
          { label: "PDF/A – archiwizacja (A-1b, A-2b, A-3b)…", onClick: () => onDialog("standards") },
          { label: "PDF/X – druk (X-1a, X-3, X-4)…", onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: "standards-x" })) },
        ],
      },
      {
        label: "Eksportuj plik PDF",
        disabled: !has,
        sub: [
          { label: "Do obrazów, tekstu i innych formatów…", onClick: () => onDialog("tool-export") },
          SEP,
          { label: "Do Worda (.docx)…", onClick: () => onDialog("tool-convert:docx") },
          { label: "Do Excela (.xlsx)…", onClick: () => onDialog("tool-convert:xlsx") },
          { label: "Do PowerPointa (.pptx)…", onClick: () => onDialog("tool-convert:pptx") },
          { label: "Do HTML…", onClick: () => onDialog("tool-convert:html") },
          { label: "Do RTF…", onClick: () => onDialog("tool-convert:rtf") },
          { label: "Do XML…", onClick: () => onDialog("tool-convert:xml") },
          { label: "Do CSV (tabele)…", onClick: () => onDialog("tool-convert:csv") },
          { label: "Do Markdown / JSON / EPUB…", onClick: () => onDialog("tool-convert:md") },
          { label: "Do PostScript / EPS…", onClick: () => onDialog("tool-convert:ps") },
          SEP,
          { label: "Podziel dokument…", onClick: () => onDialog("tool-split") },
          { label: "Portfolio PDF…", onClick: () => onDialog("portfolio") },
        ],
      },
      { label: "Zabezpiecz hasłem", disabled: !has, onClick: () => onDialog("secure") },
      SEP,
      { label: "Poproś o podpisy elektroniczne", disabled: !has, onClick: () => onDialog("sign-do") },
      {
        label: "Udostępnij plik",
        disabled: !has,
        onClick: () => {
          if (!target) return;
          void (async () => {
            try {
              const bytes = await buildPdf(target);
              const file = new File([bytes as BlobPart], target.name, { type: "application/pdf" });
              const nav = navigator as Navigator & { canShare?: (d: object) => boolean };
              if (nav.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: target.name });
              else store.notify("To urządzenie nie obsługuje udostępniania plików. Zapisz plik („Zapisz jako…”) i wyślij go samodzielnie.");
            } catch (e) {
              if ((e as Error).name !== "AbortError") store.notify(`Nie udało się udostępnić pliku: ${(e as Error).message}`);
            }
          })();
        },
      },
      { label: "Drukuj…", hint: hintFor("print"), disabled: !has, onClick: () => onDialog("print") },
      {
        label: "Szukaj",
        sub: [
          { label: "Znajdź tekst…", hint: "Ctrl+F", disabled: !has || organize, onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:view", { detail: "find" })) },
          { label: "Wyszukiwanie zaawansowane…", hint: hintFor("advsearch"), disabled: !docs.length, onClick: () => onDialog("advsearch") },
        ],
      },
      SEP,
      { label: "Wytnij", hint: "Ctrl+X", disabled: true },
      { label: "Kopiuj", hint: "Ctrl+C", disabled: !has || organize, onClick: () => void document.execCommand("copy") },
      {
        label: "Wklej",
        hint: "Ctrl+V",
        onClick: () => {
          void (async () => {
            try {
              const items = await navigator.clipboard.read();
              for (const it of items) {
                if (it.types.includes("application/pdf")) {
                  const blob = await it.getType("application/pdf");
                  return void store.openFiles([new File([blob], "Ze schowka.pdf", { type: "application/pdf" })]);
                }
              }
              const txt = (await navigator.clipboard.readText()).trim();
              if (/^https?:\/\//i.test(txt)) return void store.openFromUrl(txt);
              store.notify("W schowku nie ma pliku PDF ani adresu do pliku PDF.");
            } catch {
              store.notify("Przeglądarka nie dała dostępu do schowka – użyj skrótu Ctrl+V.");
            }
          })();
        },
      },
      {
        label: "Cofanie, ponawianie operacji itp.",
        sub: [
          { label: store.undoLabel ? `Cofnij: ${store.undoLabel}` : "Cofnij", hint: hintFor("undo"), disabled: !store.canUndo, onClick: store.undo },
          { label: store.redoLabel ? `Ponów: ${store.redoLabel}` : "Ponów", hint: hintFor("redo"), disabled: !store.canRedo, onClick: store.redo },
        ],
      },
      SEP,
      {
        label: "Opcje formularza",
        disabled: !has,
        sub: [
          { label: "Edytor formularzy (tworzenie pól)…", onClick: () => onDialog("forms-edit") },
          { label: "Rozpowszechnij formularz…", onClick: () => onDialog("forms-dist") },
          { label: "Śledzenie formularzy…", onClick: () => onDialog("forms-track") },
          { label: "Wypełnij i podpisz…", onClick: () => onDialog("tool-fill") },
        ],
      },
      { label: "Widok", sub: [] },
      {
        label: "Narzędzia pliku",
        disabled: !has,
        sub: [
          { label: "Zmniejsz rozmiar / optymalizuj PDF…", onClick: () => onDialog("tool-compress") },
          { label: "Skanuj i wykonaj OCR…", onClick: () => onDialog("tool-ocr") },
          { label: "Dodaj stempel…", onClick: () => onDialog("tool-stamp") },
          { label: "Podsumowanie komentarzy…", onClick: () => onDialog("comment-summary") },
          SEP,
          { label: "Podziel dokument…", onClick: () => onDialog("tool-split") },
          { label: "Kadruj strony…", onClick: () => onDialog("tool-crop") },
          { label: "Tło strony…", onClick: () => onDialog("tool-background") },
          { label: "Usuń ukryte informacje…", onClick: () => onDialog("tool-sanitize") },
          SEP,
          { label: "Standardy PDF/A i PDF/X – sprawdź i konwertuj…", onClick: () => onDialog("standards") },
        ],
      },
      { label: "Okno", sub: [] },
      { label: "Pomoc", sub: [] },
      SEP,
      { label: "Preferencje…", hint: hintFor("prefs"), onClick: () => openPreferences() },
      {
        label: "Ochrona",
        sub: [
          { label: "Zabezpiecz hasłem (szyfrowanie)…", disabled: !has, onClick: () => onDialog("secure") },
          { label: "Sprawdź podpisy w dokumencie…", onClick: () => onDialog("sign") },
          { label: "Zaufane certyfikaty…", onClick: () => onDialog("sign-trust") },
          { label: "Usuń ukryte informacje…", disabled: !has, onClick: () => onDialog("tool-sanitize") },
        ],
      },
      { label: "Właściwości dokumentu…", hint: hintFor("props"), disabled: !has, onClick: () => onDialog("props") },
      SEP,
      { label: "Ekran główny", onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:home")) },
      { label: "Zamknij plik", hint: hintFor("close"), disabled: !has, onClick: () => target && store.closeDoc(target.id) },
      { label: "Zamknij wszystkie", hint: hintFor("closeAll"), disabled: !docs.length, onClick: store.closeAll },
      {
        label: "Zamknij aplikację",
        hint: "Ctrl+Q",
        onClick: () => {
          window.close();
          store.notify("Przeglądarka nie pozwala zamknąć tej karty – zamknij ją ręcznie.");
        },
      },
    ],
    Edycja: [
      { label: "Cofnij", hint: "Ctrl+Z", disabled: !store.canUndo, onClick: store.undo },
      { label: "Ponów", hint: "Ctrl+Y", disabled: !store.canRedo, onClick: store.redo },
      { label: "Znajdź tekst…", hint: "Ctrl+F", disabled: !has || organize, onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:view", { detail: "find" })) },
      { label: "Wyszukiwanie zaawansowane…", hint: "Ctrl+Shift+F", disabled: !docs.length, onClick: () => onDialog("advsearch") },
      { label: "Sprawdzanie pisowni…", hint: "Shift+F7", disabled: !has, onClick: () => onDialog("spell") },
      { label: "Podsumowanie komentarzy…", disabled: !has, onClick: () => onDialog("comment-summary") },
      { label: "Edytor formularzy…", disabled: !has, onClick: () => onDialog("forms-edit") },
      SEP,
      {
        label: "Zaznacz wszystkie strony",
        hint: "Ctrl+A",
        disabled: !has || !organize,
        onClick: () => target && store.setSelection(target.id, target.pages.map((p) => p.id)),
      },
      { label: "Obróć w lewo", disabled: !sel.length, onClick: () => store.rotate(docId, sel, -90) },
      { label: "Obróć w prawo", disabled: !sel.length, onClick: () => store.rotate(docId, sel, 90) },
      { label: "Duplikuj strony", disabled: !sel.length, onClick: () => store.duplicate(docId, sel) },
      { label: "Usuń strony", hint: "Delete", disabled: !sel.length, onClick: () => store.remove(docId, sel) },
      { label: "Wstaw pustą stronę", disabled: !has, onClick: () => store.insertBlank(docId, insertIndex()) },
      { label: "Wstaw strony z pliku…", disabled: !has, onClick: () => pickFiles({ docId, index: insertIndex() }) },
      SEP,
      {
        label: "Edytuj PDF",
        disabled: !has,
        checked: !organize && ui.textTool,
        onClick: () => setUI({ mode: "view", textTool: true, commentTool: false }),
      },
      {
        label: "Dodaj komentarze",
        disabled: !has,
        checked: !organize && ui.commentTool,
        onClick: () => setUI({ mode: "view", commentTool: true, textTool: false }),
      },
      { label: "Nagłówek i stopka…", disabled: !has, onClick: () => onDialog("hf") },
      SEP,
      { label: "Preferencje…", hint: hintFor("prefs"), onClick: () => openPreferences() },
    ],
    Widok: [
      { label: "Wyświetl dokument", checked: !organize, disabled: !has, onClick: () => setUI({ mode: "view" }) },
      { label: "Organizuj strony", checked: organize, disabled: !has, onClick: () => setUI({ mode: "organize", textTool: false, commentTool: false }) },
      SEP,
      { label: "Dwa pliki obok siebie", checked: ui.split, disabled: !has || !organize, onClick: () => setUI({ split: !ui.split, focus: 0 }) },
      { label: "Panel zakładek", disabled: !has || organize, onClick: () => viewAction("bookmarks") },
      { label: "Pasek właściwości", hint: "Ctrl+E", checked: layout.propbar, onClick: () => toggleBar("propbar") },
      { label: "Pokaż wykryte obiekty (adnotacje, stemple, pola)", checked: detect.show, disabled: !has || organize, onClick: () => toggleDetectShow() },
      { label: "Pokaż komentarze", checked: ui.commentTool, disabled: !has || organize, onClick: () => setUI({ commentTool: !ui.commentTool, textTool: false, annotTool: "select" }) },
      SEP,
      { label: "Powiększ", hint: "Ctrl + +", disabled: !has || organize, onClick: () => viewAction("zoomIn") },
      { label: "Pomniejsz", hint: "Ctrl + −", disabled: !has || organize, onClick: () => viewAction("zoomOut") },
      { label: "Dopasuj do szerokości", hint: "Ctrl+2", disabled: !has || organize, onClick: () => viewAction("fit") },
      { label: "Dopasuj do strony", hint: "Ctrl+0", disabled: !has || organize, onClick: () => viewAction("page") },
      { label: "Rzeczywisty rozmiar", hint: "Ctrl+1", disabled: !has || organize, onClick: () => viewAction("actual") },
      { label: "Dynamiczne powiększanie (przeciągnij myszą)", disabled: !has || organize, onClick: () => setViewTool("dynzoom") },
      { label: "Tryb pełnego ekranu", hint: "Ctrl+L", onClick: () => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.()) },
      SEP,
      { label: "Pasek menu", hint: "F9", checked: layout.menubar, onClick: () => toggleBar("menubar") },
      { label: "Pasek narzędzi", hint: "F8", checked: layout.toolstrip, onClick: () => toggleBar("toolstrip") },
      { label: "Lewy pasek narzędzi (strzałka, rączka…)", hint: "F7", checked: layout.lefttool, onClick: () => toggleBar("lefttool") },
      { label: "Pasek kart (zakładki plików)", checked: layout.tabbar, onClick: () => toggleBar("tabbar") },
      { label: "Pasek stanu podpisów", checked: layout.sigbar, onClick: () => toggleBar("sigbar") },
      { label: "Dostosuj górny pasek narzędzi…", onClick: () => openCustomizeToolbar("top") },
      { label: "Dostosuj lewy pasek narzędzi…", onClick: () => openCustomizeToolbar("left") },
      { label: "Zresetuj paski narzędzi", onClick: resetToolbar },
      { label: "Przywróć domyślny układ okna", onClick: resetLayout },
      SEP,
      { label: "Większe miniatury", disabled: !organize, onClick: () => setUI({ thumb: Math.min(300, ui.thumb + 30) }) },
      { label: "Mniejsze miniatury", disabled: !organize, onClick: () => setUI({ thumb: Math.max(110, ui.thumb - 30) }) },
    ],
    Podpisz: [
      { label: "Podpisz cyfrowo dokument… (PKCS#7 / PAdES, certyfikujący, znacznik czasu)", disabled: !has, onClick: () => onDialog("sign-do") },
      { label: "Sprawdź podpisy w dokumencie…", onClick: () => onDialog("sign") },
      SEP,
      { label: "Moje certyfikaty…", onClick: () => onDialog("sign-ids") },
      { label: "Zaufane certyfikaty…", onClick: () => onDialog("sign-trust") },
      SEP,
      { label: "Wypełnij i podpisz…", disabled: !has, onClick: () => onDialog("tool-fill") },
      { label: "Poproś o podpisy elektroniczne", disabled: true },
    ],
    Okno: [
      ...docs.map((d) => ({ label: d.name, checked: d.id === target?.id, onClick: () => store.showDoc(d.id) })),
      ...(docs.length ? [SEP] : []),
      { label: "Zamknij wszystkie", disabled: !docs.length, onClick: store.closeAll },
    ],
    Pomoc: [
      { label: "Skróty klawiszowe i pomoc…", onClick: () => onDialog("help") },
      { label: "Zmień skróty klawiaturowe…", onClick: () => openPreferences("keys") },
      { label: "Preferencje…", hint: hintFor("prefs"), onClick: () => openPreferences() },
      { label: "O programie PdfForge", onClick: () => onDialog("help") },
    ],
  };

  // podmenu „Widok / Okno / Pomoc” w menu Plik to te same listy, co w głównych menu
  for (const it of menus.Plik) {
    if (it.label === "Widok") it.sub = menus.Widok;
    if (it.label === "Okno") it.sub = menus.Okno.length ? menus.Okno : [{ label: "Brak otwartych plików", disabled: true }];
    if (it.label === "Pomoc") it.sub = menus.Pomoc;
  }

  const toolList: { icon: ReactNode; label: string; color: string; run?: () => void; active?: boolean }[] = [
    { icon: <FileOutput size={18} />, label: "Eksportuj plik PDF", color: "#1b8a8f", run: () => onDialog("tool-export") },
    {
      icon: <FilePen size={18} />,
      label: "Edytuj plik PDF",
      color: "#d4366a",
      active: !organize && ui.textTool,
      run: () => has && setUI({ mode: "view", textTool: true, commentTool: false }),
    },
    { icon: <FilePlus2 size={18} />, label: "Utwórz plik PDF", color: "#d7373f", run: () => onDialog("tool-create") },
    { icon: <FolderArchive size={18} />, label: "Portfolio PDF", color: "#5b5fc7", run: () => onDialog("portfolio") },
    { icon: <FileCheck2 size={18} />, label: "Standardy PDF/A i PDF/X", color: "#2d7d9a", run: () => has && onDialog("standards") },
    { icon: <SpellCheck2 size={18} />, label: "Sprawdzanie pisowni", color: "#c2410c", run: () => has && onDialog("spell") },
    { icon: <Search size={18} />, label: "Wyszukiwanie zaawansowane", color: "#0f766e", run: () => onDialog("advsearch") },
    { icon: <Combine size={18} />, label: "Połącz pliki", color: "#5b5fc7", run: () => onDialog("merge") },
    { icon: <LayoutGrid size={18} />, label: "Organizuj strony", color: "#59a52c", active: organize, run: () => has && setUI({ mode: "organize", textTool: false, commentTool: false }) },
    { icon: <MessageSquare size={18} />, label: "Dodaj komentarze", color: "#e6a000", active: !organize && ui.commentTool, run: () => has && setUI({ mode: "view", commentTool: true, textTool: false }) },
    { icon: <FileSignature size={18} />, label: "Poproś o podpisy elektroniczne", color: "#8a3ffc", run: () => has && onDialog("sign-do") },
    { icon: <ClipboardList size={18} />, label: "Podsumowanie komentarzy", color: "#e6a000", run: () => has && onDialog("comment-summary") },
    { icon: <Send size={18} />, label: "Rozpowszechnij i śledź formularze", color: "#5b5fc7", run: () => has && onDialog("forms-dist") },
    { icon: <ScanText size={18} />, label: "Skanuj i wykonaj OCR", color: "#2d9d78", run: () => onDialog("tool-ocr") },
    { icon: <Lock size={18} />, label: "Chroń plik PDF", color: "#1f5fa8" },
    { icon: <Eraser size={18} />, label: "Redaguj plik PDF", color: "#d7373f" },
    { icon: <Scissors size={18} />, label: "Podziel dokument", color: "#d7373f", run: () => onDialog("tool-split") },
    { icon: <Crop size={18} />, label: "Kadruj strony", color: "#1b8a8f", run: () => onDialog("tool-crop") },
    { icon: <PaintBucket size={18} />, label: "Tło strony", color: "#e6a000", run: () => onDialog("tool-background") },
    { icon: <Eraser size={18} />, label: "Usuń ukryte informacje", color: "#c2185b", run: () => onDialog("tool-sanitize") },
    { icon: <FileArchive size={18} />, label: "Kompresuj plik PDF", color: "#d7373f", run: () => onDialog("tool-compress") },
    { icon: <ClipboardList size={18} />, label: "Przygotuj formularz", color: "#5b5fc7", run: () => has && onDialog("forms-edit") },
    { icon: <PenTool size={18} />, label: "Wypełnij i podpisz", color: "#8a3ffc", run: () => onDialog("tool-fill") },
    { icon: <FileOutput size={18} />, label: "Konwertuj na PDF (Word, Excel, PowerPoint…)", color: "#d7373f", run: () => onDialog("tool-toPdf") },
    { icon: <FileOutput size={18} />, label: "Konwertuj PDF na Word, Excel, PowerPoint…", color: "#2b579a", run: () => has && onDialog("tool-convert") },
    { icon: <Stamp size={18} />, label: "Dodaj stempel", color: "#8a3ffc", run: () => onDialog("tool-stamp") },
    { icon: <BadgeCheck size={18} />, label: "Użyj certyfikatu", color: "#1b8a8f", run: () => onDialog("sign-do") },
    { icon: <Printer size={18} />, label: "Korzystanie z drukowania", color: "#8a3ffc" },
    { icon: <Ruler size={18} />, label: "Mierzenie obiektów", color: "#c2185b" },
    { icon: <GitCompare size={18} />, label: "Porównaj pliki", color: "#c2185b" },
    { icon: <Film size={18} />, label: "Dodaj Rich Media", color: "#1b8a8f" },
    { icon: <Send size={18} />, label: "Wyślij do komentowania", color: "#e6a000" },
    { icon: <ListChecks size={18} />, label: "Użyj zalecanych czynności", color: "#5b5fc7" },
    { icon: <Accessibility size={18} />, label: "Przygotuj na dostępność", color: "#5b5fc7" },
    { icon: <Sparkles size={18} />, label: "Zastosuj standardy PDF", color: "#d7373f" },
    { icon: <Code2 size={18} />, label: "Użyj języka JavaScript", color: "#5b5fc7" },
  ];

  return (
    <div ref={root} className="relative z-[60] flex h-[34px] shrink-0 items-center gap-0.5 border-b border-[#d4d4d4] bg-white px-2">
      {Object.entries(menus).map(([name, items]) => (
        <div key={name} className="relative">
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setTools(false);
              setOpen(open === name ? null : name);
            }}
            onMouseEnter={() => open && setOpen(name)}
            className={`h-[26px] rounded-md px-3 text-[13px] ${open === name ? "bg-[#1473e6] text-white" : "text-[#222] hover:bg-[#ececec]"}`}
          >
            {name}
          </button>
          {open === name && <Dropdown items={items} onPick={() => setOpen(null)} />}
        </div>
      ))}

      <div className="mx-3 h-4 w-px bg-[#d8d8d8]" />

      <div className="flex h-full items-stretch gap-5 text-[13px]">
        <button
          onClick={() => {
            setOpen(null);
            setTools((v) => !v);
          }}
          className={`border-b-2 px-0.5 font-medium ${tools ? "border-[#1473e6] text-[#1473e6]" : "border-transparent text-[#222] hover:border-[#bbb]"}`}
        >
          Wszystkie narzędzia
        </button>
        <button
          disabled={!has}
          onClick={() => {
            setTools(false);
            setUI({ mode: "view", textTool: true, commentTool: false });
          }}
          className={`border-b-2 px-0.5 ${!organize && ui.textTool ? "border-[#222] font-medium text-[#222]" : "border-transparent text-[#555] hover:border-[#bbb]"} disabled:text-[#aaa] disabled:hover:border-transparent`}
        >
          Edycja
        </button>
        <button
          disabled={!has}
          onClick={() => {
            setTools(false);
            setUI({ mode: "view", commentTool: true, textTool: false });
          }}
          className={`border-b-2 px-0.5 ${!organize && ui.commentTool ? "border-[#222] font-medium text-[#222]" : "border-transparent text-[#555] hover:border-[#bbb]"} disabled:text-[#aaa] disabled:hover:border-transparent`}
        >
          Komentarze
        </button>
        <div className="relative flex self-stretch">
          <button
            onClick={() => {
              setTools(false);
              setConvertOpen((v) => !v);
            }}
            className={`border-b-2 px-0.5 ${convertOpen ? "border-[#222] font-medium text-[#222]" : "border-transparent text-[#555] hover:border-[#bbb]"}`}
            title="Konwertuj PDF na inny format albo pliki na PDF"
            aria-haspopup="menu"
            aria-expanded={convertOpen}
          >
            Konwertuj
          </button>
          {convertOpen && (
            <>
              <div className="fixed inset-0 z-[89]" onClick={() => setConvertOpen(false)} />
              <div role="menu" className="absolute left-0 top-full z-[90] mt-px w-[290px] rounded-lg border border-[#d0d0d0] bg-white py-1 text-[13px] shadow-[0_8px_28px_rgba(0,0,0,0.25)]">
                {[
                  { id: "tool-convert" as const, label: "PDF na Word, Excel, PowerPoint…", off: !has },
                  { id: "tool-toPdf" as const, label: "Word, Excel, PowerPoint… na PDF", off: false },
                ].map((i) => (
                  <button
                    key={i.id}
                    role="menuitem"
                    disabled={i.off}
                    title={i.off ? "Otwórz najpierw plik PDF" : undefined}
                    onClick={() => {
                      setConvertOpen(false);
                      onDialog(i.id);
                    }}
                    className="block w-full px-4 py-2 text-left text-[#222] hover:bg-[#f0f0f0] disabled:text-[#aaa] disabled:hover:bg-transparent"
                  >
                    {i.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <button
          onClick={() => {
            setTools(false);
            onDialog("sign");
          }}
          className="border-b-2 border-transparent px-0.5 text-[#555] hover:border-[#bbb]"
          title="Podpisy cyfrowe i certyfikaty"
        >
          Podpis elektroniczny
        </button>
      </div>

      {tools && (
        <div className="absolute left-2 top-full z-[90] mt-px flex max-h-[calc(100vh-110px)] w-[320px] flex-col rounded-lg border border-[#d0d0d0] bg-white shadow-[0_8px_28px_rgba(0,0,0,0.25)]">
          <div className="flex items-center justify-between px-4 py-3">
            <b className="text-[14px] text-[#111]">Wszystkie narzędzia</b>
            <button onClick={() => setTools(false)} className="rounded p-0.5 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel">
              <X size={15} />
            </button>
          </div>
          <div className="overflow-auto pb-2">
            {toolList.map((t) => {
              const enabled = !!t.run && (t.label === "Połącz pliki" || t.label === "Portfolio PDF" || t.label === "Utwórz plik PDF" || t.label.startsWith("Konwertuj na PDF") || has);
              return (
                <button
                  key={t.label}
                  disabled={!enabled}
                  onClick={() => {
                    setTools(false);
                    t.run?.();
                  }}
                  title={enabled ? undefined : t.run ? "Otwórz najpierw plik PDF" : "Wkrótce"}
                  className={`flex w-full items-center gap-3 px-5 py-[9px] text-left text-[13.5px] ${
                    enabled ? (t.active ? "bg-[#e8f0fb] font-semibold text-[#111]" : "text-[#222] hover:bg-[#f0f0f0]") : t.run ? "text-[#999]" : "cursor-default text-[#222] opacity-45"
                  }`}
                >
                  {TOOL_ICON(t.color, t.icon)}
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
