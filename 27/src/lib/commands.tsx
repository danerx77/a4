import { createElement } from "react";
import { DynZoomIcon } from "../components/icons";
import {
  ArrowLeftRight,
  BadgeCheck,
  Bookmark,
  Camera,
  Clock,
  FolderArchive,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Circle,
  Combine,
  Download,
  Droplets,
  Expand,
  FileArchive,
  FileOutput,
  FilePen,
  FilePlus2,
  FileSignature,
  FolderOpen,
  Globe,
  Hand,
  Highlighter,
  Info,
  KeyRound,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Minus,
  MousePointer2,
  MoveUpRight,
  PanelLeft,
  PanelTop,
  Pencil,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  SaveAll,
  Lock,
  ScanSearch,
  SpellCheck2,
  SlidersHorizontal,
  FileCheck2,
  Search,
  ScanText,
  Scissors,
  ShieldCheck,
  Square,
  Stamp,
  Strikethrough,
  TextCursorInput,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
  Settings,
  Crop,
  Eraser,
  PaintBucket,
  FileText,
  FileSpreadsheet,
  Presentation,
  Zap,
} from "lucide-react";
import type { MenuItem } from "../components/Menu";
import type { useStore } from "../store";
import type { AnnotTool } from "./types";
import { setViewTool, type ViewTool } from "./viewTool";
import { pickFiles } from "./picker";
import { buildPdf } from "./export";
import { baseName, bytesToFile } from "./tools";
import { reversePdf } from "./docTools";
import { toggleDetectShow } from "./detectView";
import { DEFAULT_LEFTBAR, DEFAULT_TOPBAR, resetLayout, setBar, setLayout, toggleBar, toggleBarCommand, resetBar, openCustomizeToolbar, type BarId, type LayoutState } from "./layout";

/**
 * Registry of every command that can be put on the toolbars (like "Dostosuj pasek narzędzi" / "Konfiguruj Szybkie narzędzia"
 * in other viewers). Both the top bar and the left tool bar are lists of command ids kept in `layout.ts`.
 */
export type Ctx = { store: ReturnType<typeof useStore>; vt: ViewTool };

export interface Cmd {
  id: string;
  label: string;
  cat: string;
  icon: LucideIcon;
  /** longer tooltip */
  tip?: string;
  hint?: string;
  /** does not need an open document */
  free?: boolean;
  run: (c: Ctx) => void;
  disabled?: (c: Ctx) => boolean;
  active?: (c: Ctx) => boolean;
  /** related tools – shown in the little menu next to the button (triangle in the corner) */
  sub?: string[];
  /** a click opens the `sub` menu instead of running `run` */
  menuOnClick?: boolean;
}

export const dialog = (id: string) => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: id }));
export const viewAction = (a: string) => window.dispatchEvent(new CustomEvent("pdfforge:view", { detail: a }));

const curPage = (c: Ctx) => (c.store.target ? c.store.target.pages[Math.min(c.store.ui.page, c.store.target.pages.length - 1)] : undefined);
const organize = (c: Ctx) => c.store.ui.mode === "organize";
const commenting = (c: Ctx) => !organize(c) && c.store.ui.commentTool && !c.store.ui.textTool;
const editing = (c: Ctx) => !organize(c) && c.store.ui.textTool;
const navActive = (c: Ctx, t: ViewTool) => !c.store.ui.commentTool && !c.store.ui.textTool && c.vt === t;

function nav(c: Ctx, t: ViewTool) {
  setViewTool(t);
  if (c.store.ui.commentTool || c.store.ui.textTool) c.store.setUI({ commentTool: false, textTool: false, annotTool: "select" });
}
function annot(c: Ctx, tool: AnnotTool) {
  setViewTool("select");
  c.store.setUI({ mode: "view", commentTool: true, textTool: false, annotTool: tool });
}
const annotCmd = (id: string, label: string, icon: LucideIcon, tool: AnnotTool, tip?: string): Cmd => ({
  id,
  label,
  cat: "Dodaj komentarze",
  icon,
  tip,
  run: (c) => annot(c, tool),
  active: (c) => commenting(c) && c.store.ui.annotTool === tool,
});

/** order of the categories in the dialog and in the "Pokaż narzędzia …" menus */
export const CATEGORIES = [
  "Plik",
  "Edycja",
  "Nawigacja strony",
  "Wyświetlanie strony",
  "Zaznacz i powiększ",
  "Dodaj komentarze",
  "Edytuj plik PDF",
  "Organizuj strony",
  "Eksportuj i przekształcaj",
  "Wypełnij i podpisz",
  "Użyj certyfikatu",
] as const;

export const COMMANDS: Cmd[] = [
  // ───── Plik
  { id: "open", label: "Otwórz…", cat: "Plik", icon: FolderOpen, hint: "Ctrl+O", free: true, run: () => pickFiles() },
  { id: "openurl", label: "Otwórz z adresu URL…", cat: "Plik", icon: Globe, hint: "Ctrl+Shift+O", free: true, run: () => window.dispatchEvent(new CustomEvent("pdfforge:open-url")) },
  { id: "newblank", label: "Utwórz pusty plik PDF…", cat: "Plik", icon: FilePlus2, free: true, run: () => dialog("newpdf") },
  { id: "prefs", label: "Preferencje…", cat: "Plik", icon: Settings, free: true, run: () => dialog("prefs") },
  { id: "save", label: "Zapisz", cat: "Plik", icon: Download, hint: "Ctrl+S", tip: "Zapisz plik PDF z wszystkimi zmianami", run: (c) => c.store.target && void c.store.save(c.store.target.id) },
  { id: "saveas", label: "Zapisz jako…", cat: "Plik", icon: SaveAll, hint: "Ctrl+Shift+S", run: () => dialog("saveas") },
  { id: "secure", label: "Zabezpiecz hasłem…", cat: "Plik", icon: Lock, tip: "Zapisz plik z szyfrowaniem (RC4 / AES-256) i hasłami", run: () => dialog("secure") },
  { id: "print", label: "Drukuj", cat: "Plik", icon: Printer, hint: "Ctrl+P", tip: "Drukuj (Ctrl+P)", run: () => dialog("print") },
  { id: "portfolio", label: "Portfolio PDF…", cat: "Plik", icon: FolderArchive, free: true, tip: "Utwórz portfolio PDF z wielu plików albo zobacz załączniki otwartego pliku", run: () => dialog("portfolio") },
  { id: "recent", label: "Ostatnio otwierane", cat: "Plik", icon: Clock, free: true, tip: "Ekran główny z listą ostatnio otwieranych plików", run: () => window.dispatchEvent(new CustomEvent("pdfforge:home")) },
  { id: "merge", label: "Połącz pliki…", cat: "Plik", icon: Combine, free: true, run: () => dialog("merge") },
  { id: "props", label: "Właściwości dokumentu…", cat: "Plik", icon: Info, hint: "Ctrl+D", run: () => dialog("props") },
  { id: "close", label: "Zamknij plik", cat: "Plik", icon: X, hint: "Ctrl+W", run: (c) => c.store.target && c.store.closeDoc(c.store.target.id) },
  {
    id: "save-tool",
    label: "Zapisz / Zapisz jako",
    cat: "Plik",
    icon: Save,
    tip: "Zapisz (Ctrl+S) – strzałka: Zapisz jako…",
    run: (c) => c.store.target && void c.store.save(c.store.target.id),
    sub: ["save", "saveas"],
  },

  // ───── Edycja
  { id: "undo", label: "Cofnij", cat: "Edycja", icon: Undo2, hint: "Ctrl+Z", run: (c) => c.store.undo(), disabled: (c) => !c.store.canUndo, free: true },
  { id: "redo", label: "Ponów", cat: "Edycja", icon: Redo2, hint: "Ctrl+Y", run: (c) => c.store.redo(), disabled: (c) => !c.store.canRedo, free: true },
  { id: "find", label: "Znajdź tekst", cat: "Edycja", icon: Search, hint: "Ctrl+F", tip: "Znajdź – szukaj tekstu we wszystkich stronach dokumentu", run: () => viewAction("find"), disabled: (c) => !c.store.target || organize(c) },
  { id: "advsearch", label: "Wyszukiwanie zaawansowane", cat: "Edycja", icon: Search, hint: "Ctrl+Shift+F", tip: "Szukaj w wielu plikach, w zakładkach i komentarzach, całe słowa, wyrażenia regularne", run: () => dialog("advsearch"), free: true },
  { id: "spell", label: "Sprawdzanie pisowni", cat: "Edycja", icon: SpellCheck2, hint: "Shift+F7", tip: "Sprawdź pisownię (polski i angielski, offline)", run: () => dialog("spell"), disabled: (c) => !c.store.target },
  { id: "propbar", label: "Pasek właściwości", cat: "Widok", icon: SlidersHorizontal, hint: "Ctrl+E", tip: "Pokaż / ukryj pasek właściwości komentarza", run: () => toggleBar("propbar"), free: true },
  { id: "detect", label: "Pokaż wykryte obiekty (adnotacje, stemple, pola)", cat: "Widok", icon: ScanSearch, tip: "Rysuje ramki wokół adnotacji, pól formularza, znaków wodnych, spłaszczonych stempli i obrazów w pliku", run: () => toggleDetectShow(), disabled: (c) => !c.store.target },
  { id: "standards", label: "PDF/A i PDF/X", cat: "Plik", icon: FileCheck2, tip: "Sprawdź zgodność i konwertuj do PDF/A lub PDF/X", run: () => dialog("standards"), disabled: (c) => !c.store.target },
  { id: "snapshot", label: "Zrób zdjęcie", cat: "Edycja", icon: Camera, tip: "Zdjęcie – zaznacz obszar i skopiuj go do schowka jako obraz", run: (c) => nav(c, "snapshot"), active: (c) => navActive(c, "snapshot") },

  // ───── Nawigacja strony
  { id: "p-first", label: "Pierwsza strona", cat: "Nawigacja strony", icon: ChevronsUp, hint: "Home", run: () => viewAction("first") },
  { id: "p-prev", label: "Poprzednia strona", cat: "Nawigacja strony", icon: ChevronUp, run: () => viewAction("prev") },
  { id: "p-next", label: "Następna strona", cat: "Nawigacja strony", icon: ChevronDown, run: () => viewAction("next") },
  { id: "p-last", label: "Ostatnia strona", cat: "Nawigacja strony", icon: ChevronsDown, hint: "End", run: () => viewAction("last") },

  // ───── Wyświetlanie strony
  { id: "fit-width", label: "Dopasuj do szerokości", cat: "Wyświetlanie strony", icon: ArrowLeftRight, hint: "Ctrl+2", run: () => viewAction("fit") },
  { id: "fit-page", label: "Dopasuj do całej strony", cat: "Wyświetlanie strony", icon: Maximize2, hint: "Ctrl+0", run: () => viewAction("page") },
  { id: "actual", label: "Rzeczywisty rozmiar (100%)", cat: "Wyświetlanie strony", icon: Expand, hint: "Ctrl+1", run: () => viewAction("actual") },
  { id: "rot-cw", label: "Obróć stronę w prawo", cat: "Wyświetlanie strony", icon: RotateCw, hint: "Ctrl+]", run: (c) => { const p = curPage(c); if (p && c.store.target) c.store.rotate(c.store.target.id, [p.id], 90); } },
  { id: "rot-ccw", label: "Obróć stronę w lewo", cat: "Wyświetlanie strony", icon: RotateCcw, hint: "Ctrl+[", run: (c) => { const p = curPage(c); if (p && c.store.target) c.store.rotate(c.store.target.id, [p.id], -90); } },
  { id: "bookmarks-panel", label: "Panel zakładek", cat: "Wyświetlanie strony", icon: Bookmark, tip: "Zakładki z pliku i własne zakładki do stron", run: () => viewAction("bookmarks"), disabled: (c) => !c.store.target || organize(c) },
  { id: "thumbs-panel", label: "Panel miniatur stron", cat: "Wyświetlanie strony", icon: PanelLeft, run: () => viewAction("thumbs") },
  { id: "fullscreen", label: "Tryb pełnego ekranu", cat: "Wyświetlanie strony", icon: Expand, hint: "Ctrl+L", free: true, run: () => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.()) },
  { id: "organize", label: "Organizuj strony (siatka)", cat: "Wyświetlanie strony", icon: LayoutGrid, run: (c) => c.store.setUI({ mode: organize(c) ? "view" : "organize", textTool: false, commentTool: false }), active: (c) => organize(c) },

  // ───── Zaznacz i powiększ
  {
    id: "select",
    label: "Narzędzie Zaznaczanie",
    cat: "Zaznacz i powiększ",
    icon: MousePointer2,
    free: true,
    tip: "Strzałka – zaznaczanie tekstu i obiektów",
    run: (c) => nav(c, "select"),
    active: (c) => navActive(c, "select"),
    sub: ["select", "hand", "zoomtool", "dynzoom", "loupe", "snapshot"],
  },
  { id: "hand", label: "Narzędzie Rączka", cat: "Zaznacz i powiększ", icon: Hand, tip: "Rączka – przeciągnij, aby przesuwać stronę", run: (c) => nav(c, "hand"), active: (c) => navActive(c, "hand") },
  { id: "zoomtool", label: "Powiększanie kliknięciem", cat: "Zaznacz i powiększ", icon: ZoomIn, tip: "Powiększanie – kliknij, aby przybliżyć (Shift/Alt + klik – oddal)", run: (c) => nav(c, "zoom"), active: (c) => navActive(c, "zoom") },
  { id: "dynzoom", label: "Dynamiczne powiększanie", cat: "Zaznacz i powiększ", icon: DynZoomIcon, tip: "Dynamiczne powiększanie – przytrzymaj przycisk myszy i przeciągnij w dół (przybliż) lub w górę (oddal)", run: (c) => nav(c, "dynzoom"), active: (c) => navActive(c, "dynzoom") },
  { id: "loupe", label: "Narzędzie Lupka", cat: "Zaznacz i powiększ", icon: ScanSearch, tip: "Lupa – okno z powiększonym fragmentem (kółko myszy nad czerwoną ramką zmienia powiększenie)", run: (c) => nav(c, "loupe"), active: (c) => navActive(c, "loupe") },
  { id: "zoom-in", label: "Powiększ", cat: "Zaznacz i powiększ", icon: ZoomIn, hint: "Ctrl + +", run: () => viewAction("zoomIn") },
  { id: "zoom-out", label: "Zmniejsz", cat: "Zaznacz i powiększ", icon: ZoomOut, hint: "Ctrl + −", run: () => viewAction("zoomOut") },

  // ───── Dodaj komentarze
  {
    id: "comment",
    label: "Komentarz",
    cat: "Dodaj komentarze",
    icon: MessageSquare,
    tip: "Komentarze: notatki, zakreślenia, strzałki, rysunki",
    run: (c) => c.store.setUI(commenting(c) ? { commentTool: false, annotTool: "select" } : { mode: "view", commentTool: true, textTool: false }),
    active: commenting,
  },
  {
    id: "comment-tools",
    label: "Dodaj komentarz (menu narzędzi)",
    cat: "Dodaj komentarze",
    icon: MessageSquare,
    tip: "Dodaj komentarz (notatka, zakreślenie, strzałka…)",
    run: (c) => (commenting(c) && c.store.ui.annotTool !== "ink" ? c.store.setUI({ commentTool: false, annotTool: "select" }) : annot(c, "note")),
    active: (c) => commenting(c) && c.store.ui.annotTool !== "ink",
    sub: ["a-note", "a-highlight", "a-underline", "a-strike", "a-rect", "a-ellipse", "a-line", "a-arrow", "draw", "tool-stamp"],
  },
  annotCmd("a-note", "Dodaj komentarz", MessageSquare, "note"),
  annotCmd("a-highlight", "Podświetlenie", Highlighter, "highlight"),
  annotCmd("a-underline", "Podkreślenie", Underline, "underline"),
  annotCmd("a-strike", "Przekreślenie", Strikethrough, "strike"),
  annotCmd("a-rect", "Prostokąt", Square, "rect"),
  annotCmd("a-ellipse", "Okrąg", Circle, "ellipse"),
  annotCmd("a-line", "Wiersz", Minus, "line"),
  annotCmd("a-arrow", "Strzałka", MoveUpRight, "arrow"),
  annotCmd("draw", "Rysuj", Pencil, "ink", "Rysuj odręcznie"),
  { id: "tool-stamp", label: "Stemple…", cat: "Dodaj komentarze", icon: Stamp, tip: "Dodaj stempel", run: () => dialog("tool-stamp") },

  // ───── Edytuj plik PDF
  {
    id: "edit",
    label: "Edytuj PDF",
    cat: "Edytuj plik PDF",
    icon: Type,
    tip: "Edytuj PDF: tekst, obrazy, łącza, znak wodny",
    run: (c) => {
      setViewTool("select");
      c.store.setUI(editing(c) ? { textTool: false } : { mode: "view", textTool: true, commentTool: false });
    },
    active: editing,
  },
  { id: "add-text", label: "Dodaj tekst", cat: "Edytuj plik PDF", icon: TextCursorInput, run: (c) => c.store.setUI({ mode: "view", textTool: true, commentTool: false, editTool: "text" }) },
  { id: "add-link", label: "Łącze", cat: "Edytuj plik PDF", icon: Globe, run: (c) => c.store.setUI({ mode: "view", textTool: true, commentTool: false, editTool: "link" }) },
  { id: "hf", label: "Nagłówek i stopka", cat: "Edytuj plik PDF", icon: PanelTop, tip: "Nagłówek, stopka i numeracja stron", run: () => dialog("hf"), active: (c) => !!c.store.target?.hf.enabled },
  { id: "watermark", label: "Znak wodny", cat: "Edytuj plik PDF", icon: Droplets, run: () => dialog("watermark") },

  // ───── Organizuj strony
  { id: "pg-delete", label: "Usuń bieżącą stronę", cat: "Organizuj strony", icon: Trash2, run: (c) => { const p = curPage(c); if (p && c.store.target) c.store.remove(c.store.target.id, [p.id]); } },
  { id: "pg-blank", label: "Wstaw pustą stronę", cat: "Organizuj strony", icon: FilePlus2, run: (c) => c.store.target && c.store.insertBlank(c.store.target.id, c.store.ui.page + 1) },
  { id: "pg-extract", label: "Wyodrębnij bieżącą stronę", cat: "Organizuj strony", icon: Scissors, run: (c) => { const p = curPage(c); if (p && c.store.target) c.store.extract(c.store.target.id, [p.id]); } },

  // ───── Eksportuj i przekształcaj
  { id: "tool-export", label: "Eksportuj plik PDF…", cat: "Eksportuj i przekształcaj", icon: FileOutput, run: () => dialog("tool-export") },
  { id: "tool-convert", label: "Konwertuj PDF na Word / Excel / PowerPoint…", cat: "Eksportuj i przekształcaj", icon: FileOutput, tip: "Eksport PDF do Word, Excel, PowerPoint, HTML, RTF, XML, CSV, Markdown, EPUB, PostScript", run: () => dialog("tool-convert") },
  { id: "tool-convert-docx", label: "PDF → Word (.docx)…", cat: "Eksportuj i przekształcaj", icon: FileText, run: () => dialog("tool-convert:docx") },
  { id: "tool-convert-xlsx", label: "PDF → Excel (.xlsx)…", cat: "Eksportuj i przekształcaj", icon: FileSpreadsheet, run: () => dialog("tool-convert:xlsx") },
  { id: "tool-convert-pptx", label: "PDF → PowerPoint (.pptx)…", cat: "Eksportuj i przekształcaj", icon: Presentation, run: () => dialog("tool-convert:pptx") },
  {
    id: "tool-reverse",
    label: "Odwróć kolejność stron (nowa karta)",
    cat: "Organizuj strony",
    icon: ArrowLeftRight,
    tip: "Tworzy kopię dokumentu z odwróconą kolejnością stron i otwiera ją w nowej karcie",
    run: (c) => {
      const d = c.store.target;
      if (!d) return;
      void (async () => {
        try {
          const out = await reversePdf(await buildPdf(d));
          await c.store.openFiles([bytesToFile(out, `${baseName(d.name)} (odwrócony).pdf`)]);
        } catch (e) {
          c.store.notify((e as Error).message);
        }
      })();
    },
  },
  { id: "tool-split", label: "Podziel dokument…", cat: "Organizuj strony", icon: Scissors, run: () => dialog("tool-split") },
  { id: "tool-crop", label: "Kadruj strony…", cat: "Organizuj strony", icon: Crop, run: () => dialog("tool-crop") },
  { id: "tool-background", label: "Tło strony…", cat: "Edytuj plik PDF", icon: PaintBucket, run: () => dialog("tool-background") },
  { id: "tool-sanitize", label: "Usuń ukryte informacje…", cat: "Eksportuj i przekształcaj", icon: Eraser, run: () => dialog("tool-sanitize") },
  { id: "shortcuts-panel", label: "Panel skrótów (własne skróty)", cat: "Wyświetlanie strony", icon: Zap, tip: "Panel boczny z własnymi skrótami – dodawanie, edycja, przypinanie", run: () => window.dispatchEvent(new CustomEvent("pdfforge:shortcuts", { detail: "toggle" })) },
  { id: "tool-toPdf", label: "Konwertuj Word / Excel / PowerPoint na PDF…", cat: "Eksportuj i przekształcaj", icon: FilePlus2, free: true, run: () => dialog("tool-toPdf") },
  { id: "tool-create", label: "Utwórz plik PDF…", cat: "Eksportuj i przekształcaj", icon: FilePlus2, free: true, run: () => dialog("tool-create") },
  { id: "tool-compress", label: "Kompresuj plik PDF…", cat: "Eksportuj i przekształcaj", icon: FileArchive, run: () => dialog("tool-compress") },
  { id: "tool-ocr", label: "Skanuj i wykonaj OCR…", cat: "Eksportuj i przekształcaj", icon: ScanText, run: () => dialog("tool-ocr") },

  // ───── Wypełnij i podpisz
  { id: "tool-fill", label: "Wypełnij i podpisz…", cat: "Wypełnij i podpisz", icon: FileSignature, run: () => dialog("tool-fill") },
  {
    id: "sign",
    label: "Podpis cyfrowy",
    cat: "Wypełnij i podpisz",
    icon: FilePen,
    free: true,
    tip: "Podpis cyfrowy",
    run: () => dialog("sign-do"),
    menuOnClick: true,
    sub: ["sign-do", "sign-check", "sign-ids", "sign-trust"],
  },

  // ───── Użyj certyfikatu
  { id: "sign-do", label: "Podpisz cyfrowo dokument…", cat: "Użyj certyfikatu", icon: FilePen, run: () => dialog("sign-do") },
  { id: "sign-check", label: "Sprawdź podpisy w dokumencie…", cat: "Użyj certyfikatu", icon: BadgeCheck, free: true, run: () => dialog("sign") },
  { id: "sign-ids", label: "Moje certyfikaty…", cat: "Użyj certyfikatu", icon: KeyRound, free: true, run: () => dialog("sign-ids") },
  { id: "sign-trust", label: "Zaufane certyfikaty…", cat: "Użyj certyfikatu", icon: ShieldCheck, free: true, run: () => dialog("sign-trust") },
];

const BY_ID = new Map<string, Cmd>();
for (const c of COMMANDS) if (!BY_ID.has(c.id)) BY_ID.set(c.id, c);
export const getCmd = (id: string) => BY_ID.get(id);

/** commands that are listed in the catalog (every id once, sub-menu helpers included) */
export const CATALOG = Array.from(BY_ID.values());

export const cmdDisabled = (c: Cmd, ctx: Ctx) => (!c.free && !ctx.store.target) || !!c.disabled?.(ctx);

export const DEFAULTS: Record<BarId, string[]> = { top: DEFAULT_TOPBAR, left: DEFAULT_LEFTBAR };

/**
 * Context menu of a tool bar – the same idea as the right-click menu of "Szybkie narzędzia":
 * "Pokaż narzędzia <grupa>" ▸ (tick list), "Konfiguruj…", hide the bar, menu bar (F9), reset (Alt+F8).
 */
export function barMenu(which: BarId, layout: LayoutState): MenuItem[] {
  const list = which === "top" ? layout.topbar : layout.leftbar;
  const groups = CATEGORIES.map((cat): MenuItem => {
    const cmds = CATALOG.filter((c) => c.cat === cat);
    return {
      label: `Pokaż narzędzia ${cat}`,
      sub: [
        ...cmds.map(
          (c): MenuItem => ({
            label: c.label,
            icon: createElement(c.icon, { size: 14 }),
            checked: list.includes(c.id),
            hint: c.hint,
            keepOpen: true,
            onClick: () => toggleBarCommand(which, c.id),
          }),
        ),
        { separator: true },
        { label: `Pokaż wszystkie narzędzia ${cat}`, onClick: () => setBar(which, Array.from(new Set([...list, ...cmds.map((c) => c.id)]))) },
        {
          label: `Resetuj wszystkie narzędzia ${cat}`,
          onClick: () => {
            const def = new Set(DEFAULTS[which]);
            const ids = new Set(cmds.map((c) => c.id));
            setBar(which, [...list.filter((id) => !ids.has(id) || def.has(id)), ...DEFAULTS[which].filter((id) => ids.has(id) && !list.includes(id))]);
          },
        },
      ],
    };
  });
  return [
    ...groups,
    { separator: true },
    { label: which === "top" ? "Konfiguruj Szybkie narzędzia…" : "Dostosuj pasek narzędzi…", icon: createElement(PanelTop, { size: 14 }), onClick: () => openCustomizeToolbar(which) },
    which === "top"
      ? { label: "Ukryj Szybkie narzędzia", onClick: () => toggleBar("toolstrip") }
      : { label: "Ukryj lewy pasek narzędzi", hint: "F7", onClick: () => toggleBar("lefttool") },
    { label: "Zresetuj ten pasek", onClick: () => resetBar(which) },
    ...(which === "top"
      ? ([
          { separator: true },
          { label: "Napisy przy ikonach: automatycznie", checked: layout.labelMode === "auto", onClick: () => setLayout({ labelMode: "auto" }) },
          { label: "Napisy przy ikonach: zawsze", checked: layout.labelMode === "always", onClick: () => setLayout({ labelMode: "always" }) },
          { label: "Napisy przy ikonach: wyłączone (same ikony)", checked: layout.labelMode === "never", onClick: () => setLayout({ labelMode: "never" }) },
        ] as MenuItem[])
      : []),
    { separator: true },
    { label: "Pasek menu", hint: "F9", checked: layout.menubar, onClick: () => toggleBar("menubar") },
    { label: "Pasek kart", checked: layout.tabbar, onClick: () => toggleBar("tabbar") },
    { label: "Pasek narzędzi", hint: "F8", checked: layout.toolstrip, onClick: () => toggleBar("toolstrip") },
    { label: "Lewy pasek narzędzi", hint: "F7", checked: layout.lefttool, onClick: () => toggleBar("lefttool") },
    { label: "Pasek podpisów", checked: layout.sigbar, onClick: () => toggleBar("sigbar") },
    { separator: true },
    { label: "Wyzeruj paski narzędziowe", hint: "Alt+F8", onClick: resetLayout },
  ];
}
