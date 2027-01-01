import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  Bookmark,
  PanelLeft,
  Settings2,
  Wrench,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileText,
  Highlighter,
  Hand,
  MousePointer2,
  Printer,
  Zap,
} from "lucide-react";
import { Menu, type MenuItem } from "./Menu";
import { barMenu, dialog } from "../lib/commands";
import { setViewTool } from "../lib/viewTool";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { PageCanvas, PageFace, Stamps } from "./PageFace";
import { EditsOverlay, TextEditorLayer } from "./TextLayer";
import { ObjectsLayer } from "./ObjectsLayer";
import { SelectLayer } from "./SelectLayer";
import { AnnotLayer } from "./AnnotLayer";
import { DetectedOverlay } from "./DetectedOverlay";
import { AnnotToolbar, ANNOT_KEYS } from "./AnnotToolbar";
import { CommentsPanel } from "./CommentsPanel";
import { BookmarksPanel } from "./BookmarksPanel";
import { SidePanelSettings } from "./SidePanelSettings";
import { ShortcutIcon, ShortcutsPanel, useRunShortcut } from "./ShortcutsPanel";
import { useShortcuts } from "../lib/shortcuts";
import { getPrefs, usePrefs } from "../lib/prefs";

const THUMB_DIMS = { s: { aside: 140, w: 84, h: 116 }, m: { aside: 176, w: 112, h: 150 }, l: { aside: 232, w: 164, h: 220 } } as const;
import { FindBar, FindHighlights } from "./FindBar";
import type { FindHit } from "../lib/find";
import { toggleBar, useLayout } from "../lib/layout";
import { LeftToolbar } from "./LeftToolbar";
import { useViewTool } from "../lib/viewTool";
import { DynZoomIcon } from "./icons";
import { SigMarkers, SignatureBar, useSignatures } from "./SignatureBar";
import { LoupePageFrame, LoupeWindow, SnapPageFrame, SnapshotCard, ToolHint, ToolOverlay } from "./ViewTools";
import { wmApplies } from "../lib/export";
import { stampsFor } from "../lib/headerFooter";
import { pageDims } from "../lib/pdf";

const ZOOMS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const MIN_Z = 0.02;
const MAX_Z = 32;
/** the browser cannot lay out elements much bigger than ~33 million px – keep a safe margin */
const MAX_PX = 8_000_000;
type Zoom = number | "fit" | "page";

function sizeLabel(w: number, h: number) {
  const mw = Math.round((w / 72) * 25.4);
  const mh = Math.round((h / 72) * 25.4);
  const near = (a: number, b: number) => Math.abs(a - b) <= 2;
  const a4 = (near(mw, 210) && near(mh, 297)) || (near(mw, 297) && near(mh, 210));
  return `${mw} × ${mh} mm${a4 ? " · A4" : ""}`;
}

const railBtn =
  "relative flex h-9 w-9 items-center justify-center rounded-md text-[#333] transition-colors hover:bg-[#e4e4e4] disabled:cursor-not-allowed disabled:text-[#b5b5b5] disabled:hover:bg-transparent data-[on=true]:bg-[#d6e6fb] data-[on=true]:text-[#0b4fa8]";

function Viewer({ doc }: { doc: DocState }) {
  const { goto, rotate, remove, notify, ui, setUI } = useStore();
  const textTool = ui.textTool;
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoomState] = useState<Zoom>("fit");
  const [cw, setCw] = useState(800);
  const [ch, setCh] = useState(600);
  const [current, setCurrent] = useState(0);
  const [input, setInput] = useState("1");
  const prefs = usePrefs();
  const [side, setSide] = useState(() => getPrefs().sideOpenAtStart);
  const [sideSet, setSideSet] = useState(false);
  const [commentsOpen, setCommentsOpenRaw] = useState(false);
  const [bookmarksOpen, setBookmarksOpenRaw] = useState(false);
  const [shortcutsOpen, setShortcutsOpenRaw] = useState(false);
  /** zmienia się przy każdym „Dodaj skrót…” z menu – panel otwiera wtedy okno dodawania */
  const [newShortcut, setNewShortcut] = useState(0);
  const shortcuts = useShortcuts();
  const runShortcutBtn = useRunShortcut();
  // jeden panel po prawej naraz: otwarcie komentarzy zamyka zakładki / skróty i odwrotnie
  const setCommentsOpen = useCallback((v: boolean | ((x: boolean) => boolean)) => {
    setCommentsOpenRaw((x) => {
      const n = typeof v === "function" ? v(x) : v;
      if (n) {
        setBookmarksOpenRaw(false);
        setShortcutsOpenRaw(false);
      }
      return n;
    });
  }, []);
  const setBookmarksOpen = useCallback((v: boolean | ((x: boolean) => boolean)) => {
    setBookmarksOpenRaw((x) => {
      const n = typeof v === "function" ? v(x) : v;
      if (n) {
        setCommentsOpenRaw(false);
        setShortcutsOpenRaw(false);
      }
      return n;
    });
  }, []);
  const setShortcutsOpen = useCallback((v: boolean | ((x: boolean) => boolean)) => {
    setShortcutsOpenRaw((x) => {
      const n = typeof v === "function" ? v(x) : v;
      if (n) {
        setCommentsOpenRaw(false);
        setBookmarksOpenRaw(false);
      }
      return n;
    });
  }, []);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      if (d === "new") {
        setShortcutsOpen(true);
        setNewShortcut((n) => n + 1);
      } else setShortcutsOpen((v) => !v);
    };
    window.addEventListener("pdfforge:shortcuts", on);
    return () => window.removeEventListener("pdfforge:shortcuts", on);
  }, [setShortcutsOpen]);
  const [fitMenu, setFitMenu] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findInit, setFindInit] = useState<{ q: string; matchCase: boolean; wholeWord: boolean } | undefined>(undefined);
  const [findHits, setFindHits] = useState<{ hits: FindHit[]; cur: number }>({ hits: [], cur: 0 });
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const layout = useLayout();
  const viewTool = useViewTool();
  // hand / magnifier only work while no comment or edit tool is active
  const navTool = ui.commentTool || ui.textTool ? "select" : viewTool;
  const navToolRef = useRef(navTool);
  navToolRef.current = navTool;
  const count = doc.pages.length;
  const sigs = useSignatures(doc);
  const commentCount = doc.pages.reduce((n, p) => n + (p.annots?.length ?? 0), 0);

  // latest values for event handlers that are registered once
  const live = useRef({ zoom, cw, ch, current, doc });
  live.current = { zoom, cw, ch, current, doc };
  const anchorRef = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setCw(el.clientWidth);
      setCh(el.clientHeight);
    });
    ro.observe(el);
    setCw(el.clientWidth);
    setCh(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const widthOf = useCallback((vis: { w: number; h: number }, z: Zoom, w: number, h: number) => {
    if (z === "fit") return Math.max(240, Math.min(w - 72, 1400));
    if (z === "page") return Math.max(160, Math.min(w - 72, ((h - 40) * vis.w) / vis.h));
    return Math.round(vis.w * (96 / 72) * z);
  }, []);

  const widthFor = useCallback((p: DocState["pages"][number]) => widthOf(pageDims(p), zoom, cw, ch), [widthOf, zoom, cw, ch]);

  /** css scale of the current page (1 = 96 dpi) */
  const scaleNow = () => {
    const l = live.current;
    const p = l.doc.pages[l.current] ?? l.doc.pages[0];
    if (!p) return 1;
    const vis = pageDims(p);
    return widthOf(vis, l.zoom, l.cw, l.ch) / (vis.w * (96 / 72));
  };

  /** changes the zoom keeping the point under the mouse (or the centre) in place */
  const applyZoom = useCallback((z: Zoom, at?: { x: number; y: number }) => {
    const el = scrollRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const mx = at ? at.x - r.left : el.clientWidth / 2;
      const my = at ? at.y - r.top : el.clientHeight / 2;
      anchorRef.current = { fx: (el.scrollLeft + mx) / Math.max(1, el.scrollWidth), fy: (el.scrollTop + my) / Math.max(1, el.scrollHeight), mx, my };
    }
    let top = MAX_Z;
    for (const p of live.current.doc.pages) {
      const v = pageDims(p);
      top = Math.min(top, MAX_PX / (Math.max(v.w, v.h) * (96 / 72)));
    }
    const nz = typeof z === "number" ? Math.max(MIN_Z, Math.min(Math.max(1, top), z)) : z;
    live.current.zoom = nz;
    setZoomState(nz);
  }, []);

  useLayoutEffect(() => {
    const a = anchorRef.current;
    const el = scrollRef.current;
    if (!a || !el) return;
    anchorRef.current = null;
    el.scrollLeft = a.fx * el.scrollWidth - a.mx;
    el.scrollTop = a.fy * el.scrollHeight - a.my;
  }, [zoom]);

  const scrollTo = useCallback((i: number, smooth = false) => {
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-page-idx="${i}"]`);
    if (!root || !el) return;
    root.scrollTo({ top: el.offsetTop - 20, behavior: smooth ? "smooth" : "auto" });
  }, []);

  /** przewija widok tak, aby trafienie wyszukiwania było widoczne */
  const scrollToHit = useCallback((h: FindHit) => {
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-page-idx="${h.page}"]`);
    const pg = live.current.doc.pages[h.page];
    if (!root || !el || !pg) return;
    const k = el.clientWidth / pageDims(pg).w;
    root.scrollTo({ top: Math.max(0, el.offsetTop + h.y * k - root.clientHeight * 0.3), behavior: "smooth" });
  }, []);

  const updateCurrent = useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    const mid = root.scrollTop + root.clientHeight * 0.35;
    const els = root.querySelectorAll<HTMLElement>("[data-page-idx]");
    let idx = 0;
    els.forEach((el, i) => {
      if (el.offsetTop - 12 <= mid) idx = i;
    });
    setCurrent(idx);
  }, []);

  useEffect(() => {
    setInput(String(current + 1));
    setUI({ page: current });
  }, [current, setUI]);

  useEffect(() => {
    if (goto && goto.docId === doc.id) {
      const t = window.setTimeout(() => scrollTo(Math.min(goto.index, count - 1)), 60);
      return () => window.clearTimeout(t);
    }
  }, [goto, doc.id, count, scrollTo]);

  const go = useCallback(
    (i: number, smooth = true) => {
      const n = Math.max(0, Math.min(live.current.doc.pages.length - 1, i));
      scrollTo(n, smooth);
    },
    [scrollTo],
  );

  const stepZoom = useCallback(
    (dir: 1 | -1) => {
      const cur = scaleNow();
      if (dir > 0) applyZoom(ZOOMS.find((z) => z > cur + 0.01) ?? ZOOMS[ZOOMS.length - 1]);
      else applyZoom([...ZOOMS].reverse().find((z) => z < cur - 0.01) ?? ZOOMS[0]);
    },
    [applyZoom], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // commands from the tool bars / menus (lib/commands.tsx → viewAction)
  useEffect(() => {
    const on = (e: Event) => {
      const a = (e as CustomEvent<string>).detail;
      const last = live.current.doc.pages.length - 1;
      if (a === "first") go(0);
      else if (a === "prev") go(live.current.current - 1);
      else if (a === "next") go(live.current.current + 1);
      else if (a === "last") go(last);
      else if (a === "zoomIn") stepZoom(1);
      else if (a === "zoomOut") stepZoom(-1);
      else if (a === "fit") applyZoom("fit");
      else if (a === "page") applyZoom("page");
      else if (a === "actual") applyZoom(1);
      else if (a === "thumbs") setSide((v) => !v);
      else if (a === "comments") setCommentsOpen((v) => !v);
      else if (a === "bookmarks") setBookmarksOpen((v) => !v);
      else if (a === "find") setFindOpen(true);
    };
    window.addEventListener("pdfforge:view", on);
    return () => window.removeEventListener("pdfforge:view", on);
  }, [go, stepZoom, applyZoom, setCommentsOpen, setBookmarksOpen]);

  // fraza z „Wyszukiwania zaawansowanego” – otwiera pasek Znajdź z podświetleniem trafień
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ q: string; matchCase: boolean; wholeWord: boolean }>).detail;
      if (!d?.q) return;
      setFindInit(d);
      setFindOpen(true);
    };
    window.addEventListener("pdfforge:find-query", on);
    return () => window.removeEventListener("pdfforge:find-query", on);
  }, []);

  // fraza z „Wyszukiwania zaawansowanego” – otwiera pasek Znajdź z podświetleniem trafień
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ q: string; matchCase: boolean; wholeWord: boolean }>).detail;
      if (!d?.q) return;
      setFindInit(d);
      setFindOpen(true);
    };
    window.addEventListener("pdfforge:find-query", on);
    return () => window.removeEventListener("pdfforge:find-query", on);
  }, []);

  // Ctrl + mouse wheel (and trackpad pinch) zoom – works everywhere in the viewer, also in the edit mode
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // narzędzie „Dynamiczne powiększanie”: samo kółko myszy przybliża / oddala
      if (!e.ctrlKey && !e.metaKey && navToolRef.current !== "dynzoom") return;
      e.preventDefault();
      const factor = Math.exp((-e.deltaY * (e.deltaMode === 1 ? 33 : 1)) / 380);
      applyZoom(scaleNow() * factor, { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [applyZoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // hand tool (drag the page) and magnifier (click = zoom in, Shift / Alt + click = zoom out)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || navTool === "select" || navTool === "loupe" || navTool === "snapshot") return;
    let drag: { x: number; y: number; l: number; t: number; id: number } | null = null;
    // dynamic zoom: hold the button and drag down = zoom in, up = zoom out
    let dz: { y: number; s: number; at: { x: number; y: number } } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      // keep the native scroll bars usable
      if (e.offsetX > el.clientWidth || e.offsetY > el.clientHeight) return;
      e.preventDefault();
      e.stopPropagation();
      if (navTool === "zoom") {
        const cur = scaleNow();
        const next = e.shiftKey || e.altKey ? [...ZOOMS].reverse().find((z) => z < cur - 0.01) ?? ZOOMS[0] : ZOOMS.find((z) => z > cur + 0.01) ?? ZOOMS[ZOOMS.length - 1];
        applyZoom(next, { x: e.clientX, y: e.clientY });
        return;
      }
      if (navTool === "dynzoom") {
        dz = { y: e.clientY, s: scaleNow(), at: { x: e.clientX, y: e.clientY } };
        try {
          target.setPointerCapture?.(e.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }
      drag = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, id: e.pointerId };
      try {
        target.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      el.classList.add("pc-grabbing");
    };
    const move = (e: PointerEvent) => {
      if (dz) {
        e.preventDefault();
        applyZoom(dz.s * Math.exp((e.clientY - dz.y) / 160), dz.at);
        return;
      }
      if (!drag) return;
      e.preventDefault();
      el.scrollLeft = drag.l - (e.clientX - drag.x);
      el.scrollTop = drag.t - (e.clientY - drag.y);
    };
    const up = () => {
      drag = null;
      dz = null;
      el.classList.remove("pc-grabbing");
    };
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("mousedown", swallow, true);
    el.addEventListener("click", swallow, true);
    el.addEventListener("dblclick", swallow, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("mousedown", swallow, true);
      el.removeEventListener("click", swallow, true);
      el.removeEventListener("dblclick", swallow, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.classList.remove("pc-grabbing");
    };
  }, [navTool, applyZoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // keyboard shortcuts
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.body.dataset.modal) return;
      const t = e.target as HTMLElement;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key;
      if (mod && !e.altKey) {
        if (k === "+" || k === "=" || k === "Add") {
          e.preventDefault();
          stepZoom(1);
        } else if (k === "-" || k === "_" || k === "Subtract") {
          e.preventDefault();
          stepZoom(-1);
        } else if (k === "0") {
          e.preventDefault();
          applyZoom("page");
        } else if (k === "1") {
          e.preventDefault();
          applyZoom(1);
        } else if (k === "2") {
          e.preventDefault();
          applyZoom("fit");
        } else if (k === "]" || k === "[") {
          const cur = live.current.doc.pages[live.current.current];
          if (cur) {
            e.preventDefault();
            rotate(live.current.doc.id, [cur.id], k === "]" ? 90 : -90);
          }
        } else if (!e.shiftKey && k.toLowerCase() === "f") {
          e.preventDefault();
          setFindOpen(true);
        } else if (e.shiftKey && k.toLowerCase() === "n") {
          e.preventDefault();
          rootRef.current?.querySelector<HTMLInputElement>("input[aria-label='Numer strony']")?.select();
        }
        return;
      }
      if (t.closest("input, textarea, select, [contenteditable='true'], [data-text-editor]")) return;
      const root = scrollRef.current;
      if (!root) return;
      const { current: cur, doc: d } = live.current;
      const st = useStoreRef.current;
      if (st.commentTool && !e.altKey) {
        const tool = ANNOT_KEYS[k.toLowerCase()];
        if (tool && k.length === 1) {
          e.preventDefault();
          setUI({ annotTool: tool });
          return;
        }
        if (k === "Escape") {
          setUI(st.annotTool !== "select" ? { annotTool: "select" } : { selAnnot: null });
          return;
        }
      }
      switch (k) {
        case "PageDown":
          e.preventDefault();
          root.scrollBy({ top: root.clientHeight * 0.9, behavior: "smooth" });
          break;
        case "PageUp":
          e.preventDefault();
          root.scrollBy({ top: -root.clientHeight * 0.9, behavior: "smooth" });
          break;
        case " ":
          e.preventDefault();
          root.scrollBy({ top: (e.shiftKey ? -1 : 1) * root.clientHeight * 0.9, behavior: "smooth" });
          break;
        case "ArrowDown":
          e.preventDefault();
          root.scrollBy({ top: 70 });
          break;
        case "ArrowUp":
          e.preventDefault();
          root.scrollBy({ top: -70 });
          break;
        case "ArrowRight":
          if (root.scrollWidth > root.clientWidth + 4 && !e.shiftKey) root.scrollBy({ left: 70 });
          else go(cur + 1);
          e.preventDefault();
          break;
        case "ArrowLeft":
          if (root.scrollWidth > root.clientWidth + 4 && !e.shiftKey) root.scrollBy({ left: -70 });
          else go(cur - 1);
          e.preventDefault();
          break;
        case "Home":
          e.preventDefault();
          go(0);
          break;
        case "End":
          e.preventDefault();
          go(d.pages.length - 1);
          break;
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [applyZoom, go, rotate, setUI, stepZoom]);

  const useStoreRef = useRef(ui);
  useStoreRef.current = ui;

  const cur = doc.pages[current];
  const iconBtn =
    "flex h-8 w-8 items-center justify-center rounded-md text-[#333] hover:bg-[#ececec] disabled:cursor-not-allowed disabled:text-[#b5b5b5] disabled:hover:bg-transparent";
  const pct = Math.round(scaleNow() * 100);

  /** right-click menu of the document: icon row, copy / paste, comment, snapshot, edit, delete page, export, properties */
  const onDocContext = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, [contenteditable='true'], button")) return;
    if (ui.commentTool || ui.textTool) return; // those tools have their own right-click behaviour
    e.preventDefault();
    const idxAttr = t.closest("[data-page-idx]")?.getAttribute("data-page-idx");
    const page = doc.pages[idxAttr != null ? Number(idxAttr) : current] ?? cur;
    const selected = window.getSelection()?.toString() ?? "";
    const edit = () => setUI({ mode: "view", textTool: true, commentTool: false });
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          iconRow: [
            { icon: <RotateCw size={16} />, title: "Obróć stronę w prawo", disabled: !page, onClick: () => page && rotate(doc.id, [page.id], 90) },
            { icon: <Printer size={16} />, title: "Drukuj (Ctrl+P)", onClick: () => dialog("print") },
            { icon: <MousePointer2 size={16} />, title: "Narzędzie Zaznaczanie", active: viewTool === "select", onClick: () => setViewTool("select") },
            { icon: <Hand size={16} />, title: "Narzędzie Rączka", active: viewTool === "hand", onClick: () => setViewTool("hand") },
            { icon: <DynZoomIcon size={16} />, title: "Dynamiczne powiększanie", active: viewTool === "dynzoom", onClick: () => setViewTool("dynzoom") },
          ],
        },
        {
          label: "Kopiuj",
          hint: "Ctrl+C",
          disabled: !selected,
          onClick: () => {
            if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(selected);
            else document.execCommand("copy");
          },
        },
        { label: "Wklej", hint: "Ctrl+V", onClick: () => notify("Wklej plik PDF lub adres URL klawiszami Ctrl+V – otworzy się w nowej karcie.") },
        { separator: true },
        { label: "Dodaj komentarz", onClick: () => { setViewTool("select"); setUI({ mode: "view", commentTool: true, textTool: false, annotTool: "note" }); } },
        { label: "Zrób migawkę", onClick: () => setViewTool("snapshot") },
        { separator: true },
        { label: "Edytuj ten plik PDF", onClick: edit },
        { label: "Dodaj tekst", onClick: () => setUI({ mode: "view", textTool: true, commentTool: false, editTool: "text" }) },
        { label: "Dodaj obraz", onClick: edit },
        { label: "Usuń stronę", disabled: !page || count < 2, onClick: () => page && remove(doc.id, [page.id]) },
        { label: "Eksportuj ten plik PDF", onClick: () => dialog("tool-export") },
        { separator: true },
        { label: "Obróć stronę w lewo", disabled: !page, onClick: () => page && rotate(doc.id, [page.id], -90) },
        { label: "Właściwości dokumentu…", hint: "Ctrl+D", onClick: () => dialog("props") },
      ],
    });
  };

  /** right-click on the rail: which side panels are shown */
  const onRailContext = (e: React.MouseEvent) => {
    e.preventDefault();
    const soon = (label: string): MenuItem => ({ label, disabled: true, hint: "wkrótce" });
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Komentarz", checked: commentsOpen, keepOpen: false, onClick: () => setCommentsOpen((v) => !v) },
        { label: "Zakładki", checked: bookmarksOpen, onClick: () => setBookmarksOpen((v) => !v) },
        { label: "Strony", checked: side, onClick: () => setSide((v) => !v) },
        { label: "Skróty", checked: shortcutsOpen, onClick: () => setShortcutsOpen((v) => !v) },
        { label: "Dodaj skrót…", onClick: () => window.dispatchEvent(new CustomEvent("pdfforge:shortcuts", { detail: "new" })) },
        { label: "Ustawienia panelu bocznego…", onClick: () => setSideSet(true) },
        { separator: true },
        soon("Artykuły"),
        soon("Drzewo modelu"),
        soon("Kolejność"),
        soon("Miejsca docelowe"),
        { label: "Podpisy", onClick: () => dialog("sign") },
        soon("Warstwy"),
        soon("Załączniki"),
        soon("Zawartość"),
        soon("Znaczniki dostępności"),
        { separator: true },
        { label: "Zresetuj panele boczne", onClick: () => { setSide(true); setCommentsOpen(false); setBookmarksOpen(false); } },
      ],
    });
  };

  /** zoom slider (logarithmic 10 % – 800 %) – "dynamic" zoom without leaving the toolbar */
  const ZMIN = Math.log(0.1);
  const ZMAX = Math.log(8);
  const sliderVal = Math.round(Math.max(0, Math.min(100, ((Math.log(Math.max(0.1, scaleNow())) - ZMIN) / (ZMAX - ZMIN)) * 100)));

  const zoomSelect = (
    <select
      value={typeof zoom === "number" ? (ZOOMS.includes(zoom) ? String(zoom) : "custom") : zoom}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "custom") return;
        applyZoom(v === "fit" || v === "page" ? v : Number(v));
      }}
      className="h-7 rounded-md border border-[#c9c9c9] bg-white px-1.5 text-[12.5px] outline-none focus:border-[#1473e6]"
    >
      <option value="fit">Dopasuj do szerokości</option>
      <option value="page">Dopasuj do strony</option>
      {typeof zoom === "number" && !ZOOMS.includes(zoom) && <option value="custom">{Math.round(zoom * 100)}%</option>}
      {ZOOMS.map((z) => (
        <option key={z} value={z}>
          {Math.round(z * 100)}%
        </option>
      ))}
    </select>
  );

  return (
    <div ref={rootRef} className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      {layout.lefttool && <LeftToolbar />}
      {side && (
        <aside className="shrink-0 overflow-y-auto border-r border-[#d0d0d0] bg-[#f3f3f3] py-3" style={{ width: THUMB_DIMS[prefs.sideThumbSize].aside }}>
          <div className="flex flex-col items-center gap-3">
            {doc.pages.map((p, i) => {
              const vis = pageDims(p);
              const s = Math.min(THUMB_DIMS[prefs.sideThumbSize].w / vis.w, THUMB_DIMS[prefs.sideThumbSize].h / vis.h);
              const sel = i === current;
              return (
                <button key={p.id} onClick={() => go(i)} className="group flex flex-col items-center gap-1 outline-none">
                  <div className={`rounded-sm p-[3px] transition-colors ${sel ? "bg-[#1473e6]" : "bg-transparent group-hover:bg-[#b9d3f5]"}`}>
                    <div className="shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
                      <PageFace page={p} width={vis.w * s} hf={doc.hf} stamps={stampsFor(doc.hf, doc, i)} />
                    </div>
                  </div>
                  {prefs.sideShowNumbers && (
                    <span
                      className={`flex h-[20px] min-w-[24px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold tabular-nums ${
                        sel ? "bg-[#1473e6] text-white" : "text-[#555]"
                      }`}
                    >
                      {i + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>
      )}

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div
          className="flex h-10 shrink-0 items-center gap-1 border-b border-[#d4d4d4] bg-white px-3"
          onContextMenu={(e) => {
            e.preventDefault();
            setCtxMenu({ x: e.clientX, y: e.clientY, items: barMenu("top", layout) });
          }}
        >
          <button className={iconBtn} title="Panel miniatur" onClick={() => setSide((v) => !v)}>
            <PanelLeft size={16} className={side ? "text-[#1473e6]" : ""} />
          </button>
          <button className={iconBtn} title="Lewy pasek narzędzi (F7) – strzałka, rączka, komentarze…" aria-pressed={layout.lefttool} onClick={() => toggleBar("lefttool")}>
            <Wrench size={16} className={layout.lefttool ? "text-[#1473e6]" : ""} />
          </button>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button className={iconBtn} title="Poprzednia strona (←)" disabled={current <= 0} onClick={() => go(current - 1)}>
            <ChevronUp size={17} />
          </button>
          <button className={iconBtn} title="Następna strona (→)" disabled={current >= count - 1} onClick={() => go(current + 1)}>
            <ChevronDown size={17} />
          </button>
          <div className="mx-1 flex items-center gap-1.5 text-[13px] text-[#444]">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") go((parseInt(input, 10) || 1) - 1);
              }}
              onBlur={() => setInput(String(current + 1))}
              className="h-7 w-11 rounded-md border border-[#c9c9c9] bg-white text-center text-[13px] tabular-nums outline-none focus:border-[#1473e6]"
              aria-label="Numer strony"
            />
            <span className="text-[#777]">/ {count}</span>
          </div>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button className={iconBtn} title="Pomniejsz (Ctrl + −)" onClick={() => stepZoom(-1)}>
            <ZoomOut size={16} />
          </button>
          {zoomSelect}
          <button className={iconBtn} title="Powiększ (Ctrl + +)" onClick={() => stepZoom(1)}>
            <ZoomIn size={16} />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={sliderVal}
            onChange={(e) => applyZoom(Math.exp(ZMIN + (Number(e.target.value) / 100) * (ZMAX - ZMIN)))}
            className="mx-1 hidden h-1 w-24 cursor-pointer accent-[#1473e6] lg:block"
            title="Dynamiczne powiększenie – przeciągnij suwak (10 % – 800 %)"
            aria-label="Powiększenie"
          />
          <span className="ml-1 w-11 text-center text-[12px] tabular-nums text-[#777]" title="Ctrl + kółko myszy = przybliżanie">
            {pct}%
          </span>
          <div className="mx-2 h-5 w-px bg-[#dcdcdc]" />
          <button className={iconBtn} title="Obróć bieżącą stronę w prawo (Ctrl + ])" disabled={!cur} onClick={() => cur && rotate(doc.id, [cur.id], 90)}>
            <RotateCw size={16} />
          </button>
        </div>

        {ui.commentTool && !textTool && <AnnotToolbar panelOpen={commentsOpen} onPanel={() => setCommentsOpen((v) => !v)} count={commentCount} />}
        {layout.sigbar && <SignatureBar sigs={sigs} />}

        <div className="relative min-h-0 min-w-0 flex-1">
          <div ref={scrollRef} onScroll={() => requestAnimationFrame(updateCurrent)}
            onContextMenu={onDocContext}
            className={`pc-scroll absolute inset-0 overflow-auto bg-[#d6d6d6] ${navTool === "hand" ? "pc-hand" : navTool === "zoom" ? "pc-zoom" : navTool === "dynzoom" ? "pc-dynzoom" : ""}`}>
            {count === 0 ? (
              <div className="flex h-full items-center justify-center text-[14px] text-[#666]">Ten dokument nie ma stron.</div>
            ) : (
              <div className="flex flex-col items-center gap-4 px-9 py-5" style={{ width: "max-content", minWidth: "100%" }}>
                {doc.pages.map((p, i) => {
                  const w = widthFor(p);
                  const vis = pageDims(p);
                  const h = (vis.h * w) / vis.w;
                  return (
                    <div key={p.id} data-page-idx={i} className="relative shrink-0 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.3)]" style={{ width: w, height: h }}>
                      <PageCanvas page={p} width={w} hideSig />
                      <EditsOverlay
                        page={p}
                        scale={w / vis.w}
                        wm={doc.wm && wmApplies(doc.wm, i, count) ? doc.wm : undefined}
                        showLinks={textTool && ui.editTool !== "link"}
                        hideTexts={textTool && ui.editTool === "text"}
                      />
                      {textTool && ui.editTool === "text" && <TextEditorLayer doc={doc} page={p} width={w} />}
                      <Stamps items={stampsFor(doc.hf, doc, i)} hf={doc.hf} scale={w / vis.w} />
                      {navTool === "select" && !textTool && !(ui.commentTool && ui.annotTool !== "select") && <SelectLayer page={p} width={w} />}
                      <AnnotLayer doc={doc} page={p} width={w} passive={textTool} />
                      <SigMarkers page={p} scale={w / vis.w} sigs={sigs} />
                      <DetectedOverlay page={p} scale={w / vis.w} />
                      {findOpen && p.rotation === 0 && findHits.hits.length > 0 && <FindHighlights hits={findHits.hits} cur={findHits.cur} page={i} scale={w / vis.w} />}
                      {navTool === "loupe" && <LoupePageFrame index={i} scale={w / vis.w} vw={vis.w} vh={vis.h} />}
                      {navTool === "snapshot" && <SnapPageFrame index={i} scale={w / vis.w} />}
                      {textTool && <ObjectsLayer doc={doc} page={p} width={w} tool={ui.editTool} />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {(navTool === "loupe" || navTool === "snapshot") && count > 0 && (
            <>
              <ToolOverlay scrollRef={scrollRef} doc={doc} tool={navTool} />
              <ToolHint tool={navTool} />
            </>
          )}
          {navTool === "loupe" && <LoupeWindow doc={doc} />}
          <SnapshotCard />
          {findOpen && count > 0 && <FindBar key={findInit?.q ?? ""} initial={findInit} doc={doc} onClose={() => setFindOpen(false)} onHits={(hits, cur) => setFindHits({ hits, cur })} onCurrent={scrollToHit} />}

          {cur && (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-[#2b2b2b]/85 px-2.5 py-1 text-[11.5px] text-white shadow-lg">
              {sizeLabel(pageDims(cur).w, pageDims(cur).h)}
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#2b2b2b]/85 px-3 py-1 text-[12px] font-semibold tabular-nums text-white shadow-lg">
            {current + 1} / {count}
          </div>
        </div>
      </div>

      {commentsOpen && <CommentsPanel width={prefs.sideCommentsWidth} doc={doc} onClose={() => setCommentsOpen(false)} />}
      {bookmarksOpen && <BookmarksPanel width={prefs.sideBookmarksWidth} doc={doc} current={current} onGo={(i) => go(i)} onClose={() => setBookmarksOpen(false)} />}
      {shortcutsOpen && <ShortcutsPanel width={prefs.sideCommentsWidth} autoNew={newShortcut} onClose={() => setShortcutsOpen(false)} />}
      {ctxMenu && <Menu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}

      {/* right rail –: panels on top, page navigation and zoom at the bottom */}
      <nav className="flex w-[46px] shrink-0 flex-col items-center border-l border-[#d0d0d0] bg-[#f6f6f6] py-2" aria-label="Panel nawigacji" onContextMenu={onRailContext}>
        <button className={railBtn} data-on={commentsOpen} title="Komentarze" onClick={() => setCommentsOpen((v) => !v)}>
          <MessageSquare size={18} />
          {commentCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-[15px] rounded-full bg-[#e6a000] px-1 text-center text-[9.5px] font-bold leading-[15px] text-white">{commentCount}</span>
          )}
        </button>
        <button className={railBtn} data-on={bookmarksOpen} title="Zakładki" onClick={() => setBookmarksOpen((v) => !v)}>
          <Bookmark size={18} />
        </button>
        <button className={railBtn} data-on={side} title="Miniatury stron" onClick={() => setSide((v) => !v)}>
          <Copy size={17} />
        </button>
        <button
          className={railBtn}
          data-on={ui.commentTool && !textTool}
          title="Narzędzia komentarzy"
          onClick={() => setUI(ui.commentTool ? { commentTool: false, annotTool: "select" } : { commentTool: true, textTool: false })}
        >
          <Highlighter size={17} />
        </button>
        <button className={railBtn} data-on={shortcutsOpen} title="Skróty (własne – dodawanie, edycja, przypinanie)" onClick={() => setShortcutsOpen((v) => !v)}>
          <Zap size={17} />
        </button>
        {shortcuts.some((s) => s.pinned) && <div className="my-1 h-px w-6 bg-[#d6d6d6]" />}
        <div className="flex min-h-0 flex-col items-center overflow-y-auto overflow-x-hidden">
          {shortcuts
            .filter((s) => s.pinned)
            .map((s) => (
              <button key={s.id} className={railBtn} title={`${s.label}${s.combo ? ` (${s.combo})` : ""}`} onClick={() => runShortcutBtn(s)}>
                <ShortcutIcon s={s} size={17} />
              </button>
            ))}
        </div>

        <div className="flex-1" />

        <div className="relative">
          <button className={railBtn} data-on={sideSet} title="Ustawienia panelu bocznego" onClick={() => setSideSet((v) => !v)}>
            <Settings2 size={16} />
          </button>
          {sideSet && <SidePanelSettings onClose={() => setSideSet(false)} />}
        </div>
        <div className="flex flex-col items-center gap-0.5 pb-1">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter") go((parseInt(input, 10) || 1) - 1);
            }}
            onBlur={() => setInput(String(current + 1))}
            className="h-8 w-9 rounded-md border border-[#c9c9c9] bg-white text-center text-[12.5px] tabular-nums outline-none focus:border-[#1473e6]"
            aria-label="Numer strony (panel boczny)"
            title="Przejdź do strony"
          />
          <span className="text-[11px] tabular-nums text-[#777]">{count}</span>
        </div>
        <button className={railBtn} title="Poprzednia strona" disabled={current <= 0} onClick={() => go(current - 1)}>
          <ChevronUp size={17} />
        </button>
        <button className={railBtn} title="Następna strona" disabled={current >= count - 1} onClick={() => go(current + 1)}>
          <ChevronDown size={17} />
        </button>
        <div className="my-1 h-px w-6 bg-[#d6d6d6]" />
        <button className={railBtn} title="Obróć stronę w prawo (Ctrl + ])" disabled={!cur} onClick={() => cur && rotate(doc.id, [cur.id], 90)}>
          <RotateCw size={16} />
        </button>
        <div className="relative">
          <button className={railBtn} data-on={fitMenu} title="Tryb dopasowania" onClick={() => setFitMenu((v) => !v)}>
            <Maximize2 size={16} />
          </button>
          {fitMenu && (
            <>
              <div className="fixed inset-0 z-[80]" onMouseDown={() => setFitMenu(false)} />
              <div className="absolute bottom-0 right-full z-[85] mr-2 w-[200px] overflow-hidden rounded-lg border border-[#d4d4d4] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]">
                {(
                  [
                    ["fit", "Dopasuj do szerokości", "Ctrl+2"],
                    ["page", "Dopasuj do całej strony", "Ctrl+0"],
                    [1, "Rzeczywisty rozmiar (100%)", "Ctrl+1"],
                  ] as [Zoom, string, string][]
                ).map(([z, label, hint]) => (
                  <button
                    key={label}
                    onClick={() => {
                      applyZoom(z);
                      setFitMenu(false);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#e8f0fb]"
                  >
                    <FileText size={13} className="text-[#777]" />
                    <span className="flex-1">{label}</span>
                    <span className="text-[11px] text-[#999]">{hint}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <button className={railBtn} title="Powiększ (Ctrl + +)" onClick={() => stepZoom(1)}>
          <ZoomIn size={17} />
        </button>
        <button className={railBtn} title="Pomniejsz (Ctrl + −)" onClick={() => stepZoom(-1)}>
          <ZoomOut size={17} />
        </button>
        <span className="mt-0.5 text-[10.5px] tabular-nums text-[#777]">{pct}%</span>
      </nav>
    </div>
  );
}

export function ViewerView() {
  const { target } = useStore();
  if (!target) return null;
  return <Viewer key={target.id} doc={target} />;
}
