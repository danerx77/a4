import { rememberRecent } from "./lib/recentFiles";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AnnotTool, Annot, Core, DocState, DragPayload, FormFieldDef, HFSettings, ImageEdit, LinkEdit, PageItem, TextEdit, Watermark } from "./lib/types";
import { loadSource, pageDims, uid, type PdfSource } from "./lib/pdf";
import { OpenCancelled, encryptPdf, openMaybeEncrypted, type EncryptOptions } from "./lib/pdfCrypto";
import { defaultHF } from "./lib/headerFooter";
import { buildPdf } from "./lib/export";
import { registerOrigin, saveWithDialog, writeToOrigin, forgetOrigin, getOrigin, type SaveOutcome } from "./lib/fileIO";
import { getPrefs } from "./lib/prefs";
import { makeSample, type SampleKind } from "./lib/samples";
import { registerUiFonts } from "./lib/pdfText";
import { looksLikePdf, readFileBytes } from "./lib/fileRead";
import { convertToPdf, isConvertible } from "./lib/convertToPdf";

export interface UIState {
  mode: "organize" | "view";
  split: boolean;
  activeId: string | null;
  splitId: string | null;
  focus: 0 | 1;
  /** text editing tool active in the viewer */
  textTool: boolean;
  /** which tool of the "Edytuj PDF" panel is active */
  editTool: "text" | "link";
  /** comment (markup) toolbar active in the viewer */
  commentTool: boolean;
  annotTool: AnnotTool;
  annotColor: string;
  /** annotation selected in the viewer / comments panel */
  selAnnot: string | null;
  /** zero based page currently visible in the viewer */
  page: number;
  /** thumbnail cell width in px */
  thumb: number;
}

interface HistoryEntry {
  label: string;
  core: Core;
}

/** wynik zapisu pokazywany w oknie „Zapisano / Nie udało się zapisać” */
export interface SaveReport {
  docId: string;
  docName: string;
  outcome: SaveOutcome;
  encrypted?: boolean;
}

/** parametry okna „Utwórz pusty PDF” */
export interface NewPdfOptions {
  name?: string;
  /** szerokość / wysokość jednej strony w pt (po uwzględnieniu orientacji) */
  w?: number;
  h?: number;
  pages?: number;
}

interface Toast {
  id: number;
  msg: string;
  action?: { label: string; run: () => void };
}

export interface TransferOpts {
  fromDoc: string;
  ids: string[];
  toDoc: string | "new";
  index: number;
  copy: boolean;
}

interface Store {
  docs: DocState[];
  ui: UIState;
  setUI: (patch: Partial<UIState>) => void;
  active?: DocState;
  second?: DocState;
  target?: DocState;
  showDoc: (id: string) => void;
  getSelection: (docId: string) => string[];
  setSelection: (docId: string, ids: string[]) => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  undo: () => void;
  redo: () => void;
  openFiles: (files: File[], at?: { docId: string; index: number }) => Promise<void>;
  /** downloads a PDF from a link (OneDrive, Google Drive, Dropbox, any https address) through the server proxy */
  openFromUrl: (url: string) => Promise<void>;
  addSample: (kind: SampleKind) => Promise<void>;
  closeDoc: (id: string) => void;
  rotate: (docId: string, ids: string[], delta: number) => void;
  remove: (docId: string, ids: string[]) => void;
  duplicate: (docId: string, ids: string[]) => void;
  insertBlank: (docId: string, index: number) => void;
  transfer: (o: TransferOpts) => string | null;
  extract: (docId: string, ids: string[]) => void;
  reorderEdge: (docId: string, ids: string[], edge: "start" | "end") => void;
  setHF: (docId: string, hf: HFSettings, all: boolean) => void;
  setText: (docId: string, pageId: string, edit: TextEdit) => void;
  removeText: (docId: string, pageId: string, editId: string) => void;
  setPageObjects: (docId: string, pageId: string, patch: { images?: ImageEdit[]; links?: LinkEdit[]; annots?: Annot[]; fields?: FormFieldDef[]; removedFileAnnots?: number[]; removedImages?: PageItem["removedImages"] }, label: string) => void;
  setWatermark: (docId: string, wm: Watermark | undefined) => void;
  /** replaces the whole HF block (used by "remove header and footer") */
  clearHF: (docId: string) => void;
  /** `encrypt` – zapis z ochroną hasłem (RC4 / AES, hasła, uprawnienia) */
  save: (docId: string, asName?: string, encrypt?: EncryptOptions | null, mode?: "auto" | "as") => Promise<void>;
  /** tworzy nowy, pusty dokument (domyślnie 1 × A4) */
  newBlank: (opts?: NewPdfOptions) => void;
  /** ostatni wynik zapisu (okno z komunikatem); null = okno zamknięte */
  saveReport: SaveReport | null;
  dismissSaveReport: () => void;
  mergeDocs: (docIds: string[], name: string) => string | null;
  /** merges an explicit, ordered list of pages (any files) into a new document */
  mergePages: (entries: { docId: string; pageId: string }[], name: string) => string | null;
  closeAll: () => void;
  recent: { name: string; file: File }[];
  busy: string | null;
  toast: Toast | null;
  notify: (msg: string, action?: Toast["action"]) => void;
  drag: DragPayload | null;
  setDrag: (d: DragPayload | null) => void;
  /** page the viewer should scroll to */
  goto: { docId: string; index: number; nonce: number } | null;
  openInViewer: (docId: string, index: number) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("Store missing");
  return s;
}

function pagesFromSource(src: PdfSource): PageItem[] {
  return src.sizes.map((s, i) => ({ id: uid("p"), src: src.id, index: i, rotation: 0, w: s.w, h: s.h }));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [hist, setHist] = useState<{ present: Core; past: HistoryEntry[]; future: HistoryEntry[] }>({
    present: { docs: [] },
    past: [],
    future: [],
  });
  const [ui, setUi] = useState<UIState>({
    mode: "organize",
    split: false,
    activeId: null,
    splitId: null,
    focus: 0,
    textTool: false,
    editTool: "text",
    commentTool: false,
    annotTool: "select",
    annotColor: "#7048e8",
    selAnnot: null,
    page: 0,
    thumb: getPrefs().thumbOrganize,
  });
  const [saveReport, setSaveReport] = useState<SaveReport | null>(null);
  const [selection, setSelectionState] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [drag, setDragState] = useState<DragPayload | null>(null);
  const [goto, setGoto] = useState<Store["goto"]>(null);
  const [recent, setRecent] = useState<{ name: string; file: File }[]>([]);
  const newDocCounter = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    registerUiFonts();
  }, []);

  const docs = hist.present.docs;

  const active = docs.find((d) => d.id === ui.activeId) ?? docs[0];
  const second = ui.split ? (docs.find((d) => d.id === ui.splitId && d.id !== active?.id) ?? docs.find((d) => d.id !== active?.id)) : undefined;
  const target = ui.split && ui.focus === 1 && second ? second : active;

  const setUI = useCallback((patch: Partial<UIState>) => setUi((u) => ({ ...u, ...patch })), []);

  const notify = useCallback((msg: string, action?: Toast["action"]) => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), msg, action });
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 6000 : 3500);
  }, []);

  const commit = useCallback((label: string, fn: (c: Core) => Core) => {
    setHist((h) => {
      const next = fn(h.present);
      if (next === h.present) return h;
      return { present: next, past: [...h.past.slice(-99), { label, core: h.present }], future: [] };
    });
  }, []);

  const showDoc = useCallback((id: string) => {
    setUi((u) => {
      if (u.split && u.focus === 1) return { ...u, splitId: id };
      return { ...u, activeId: id };
    });
  }, []);

  const setSelection = useCallback((docId: string, ids: string[]) => {
    setSelectionState((s) => ({ ...s, [docId]: ids }));
  }, []);

  const getSelection = useCallback(
    (docId: string) => {
      const doc = docs.find((d) => d.id === docId);
      if (!doc) return [];
      const set = new Set(selection[docId] ?? []);
      return doc.pages.filter((p) => set.has(p.id)).map((p) => p.id);
    },
    [docs, selection],
  );

  const undo = useCallback(() => {
    setHist((h) => {
      const last = h.past[h.past.length - 1];
      if (!last) return h;
      return {
        present: last.core,
        past: h.past.slice(0, -1),
        future: [{ label: last.label, core: h.present }, ...h.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHist((h) => {
      const first = h.future[0];
      if (!first) return h;
      return {
        present: first.core,
        past: [...h.past, { label: first.label, core: h.present }],
        future: h.future.slice(1),
      };
    });
  }, []);

  const updateDoc = (core: Core, docId: string, fn: (d: DocState) => DocState): Core => {
    let changed = false;
    const next = core.docs.map((d) => {
      if (d.id !== docId) return d;
      changed = true;
      return fn(d);
    });
    return changed ? { docs: next } : core;
  };

  const makeDoc = (name: string, pages: PageItem[]): DocState => ({
    id: uid("d"),
    name,
    pages,
    hf: defaultHF(),
    dirty: false,
  });

  const openFiles = useCallback<Store["openFiles"]>(
    async (files, at) => {
      if (!files.length) {
        notify("Nie udało się odczytać plików – spróbuj użyć przycisku „Otwórz” albo skopiuj plik z telefonu na dysk.");
        return;
      }
      let first = true;
      let offset = 0;
      let opened = 0;
      for (const file0 of files) {
        let file = file0;
        setBusy(`Wczytywanie „${file.name}”…`);
        try {
          // files from phones (MTP), USB sticks or cloud folders often have no MIME type / extension – the header decides
          let bytes = await readFileBytes(file);
          if (!looksLikePdf(bytes)) {
            if (!isConvertible(file.name)) {
              notify(`„${file.name}” nie jest dokumentem PDF.`);
              continue;
            }
            // Word / Excel / PowerPoint / RTF / HTML / Markdown / CSV… → PDF (lokalnie, `lib/convertToPdf.ts`)
            setBusy(`Konwertowanie „${file.name}” na PDF…`);
            const conv = await convertToPdf(file.name, bytes);
            bytes = conv.bytes;
            file = new File([conv.bytes as BlobPart], conv.name, { type: "application/pdf" });
            notify(conv.info);
          }
          const name = /\.pdf$/i.test(file.name) ? file.name : `${file.name || "dokument"}.pdf`;
          // plik z hasłem: pytamy o hasło i dalej pracujemy na odszyfrowanej kopii (zapis może zaszyfrować go ponownie)
          const prep = await openMaybeEncrypted(name, bytes);
          const src = await loadSource(name, prep.bytes, { encrypted: prep.encrypted });
          const pages = pagesFromSource(src);
          opened++;
          setRecent((r) => [{ name, file }, ...r.filter((x) => x.name !== name)].slice(0, 8));
          if (!at) rememberRecent(file, name, pages.length, src.id);
          if (at) {
            const insertAt = at.index + offset;
            offset += pages.length;
            commit(`Wstaw strony z „${name}”`, (c) =>
              updateDoc(c, at.docId, (d) => {
                const list = d.pages.slice();
                list.splice(Math.min(insertAt, list.length), 0, ...pages);
                return { ...d, pages: list, dirty: true };
              }),
            );
            setSelection(at.docId, pages.map((p) => p.id));
            notify(`Wstawiono ${pages.length} str. z „${name}”`);
          } else {
            const doc = makeDoc(name, pages);
            registerOrigin(doc.id, file);
            commit(`Otwórz „${name}”`, (c) => ({ docs: [...c.docs, doc] }));
            if (first) {
              showDoc(doc.id);
              const sv = getPrefs().startView;
              if (sv !== "home") setUi((u) => ({ ...u, mode: sv }));
            }
            first = false;
          }
        } catch (e) {
          notify(e instanceof OpenCancelled ? e.message : (e as Error).message);
        }
      }
      void opened;
      setBusy(null);
    },
    [commit, notify, setSelection, showDoc],
  );

  const openFromUrl = useCallback<Store["openFromUrl"]>(
    async (url) => {
      const clean = url.trim();
      if (!clean) return;
      setBusy("Pobieranie pliku z adresu…");
      try {
        let name = "z-internetu.pdf";
        let buf: Uint8Array;
        if (window.pdfforge?.fetchUrl) {
          // wersja EXE: pobieranie w procesie głównym (bez CORS, z ochroną SSRF)
          const r = await window.pdfforge.fetchUrl(clean);
          if (!r.ok || !r.data) throw new Error(r.error ?? "Nie udało się pobrać pliku.");
          name = r.name || name;
          buf = new Uint8Array(r.data);
        } else {
          // przeglądarka: bezpośrednie pobranie (działa tylko dla serwerów z CORS)
          let res: Response;
          try {
            res = await fetch(clean);
          } catch {
            throw new Error("Przeglądarka zablokowała pobranie (CORS). W wersji EXE (PdfForge.exe) pobieranie z adresu działa dla każdego linku.");
          }
          if (!res.ok) throw new Error(`Nie udało się pobrać pliku (HTTP ${res.status}).`);
          name = decodeURIComponent(clean.split("?")[0].split("/").filter(Boolean).pop() ?? "") || name;
          if (!/\.pdf$/i.test(name)) name += ".pdf";
          buf = new Uint8Array(await res.arrayBuffer());
        }
        await openFiles([new File([buf as BlobPart], name, { type: "application/pdf" })]);
      } catch (e) {
        notify((e as Error).message || "Nie udało się pobrać pliku.");
      } finally {
        setBusy(null);
      }
    },
    [notify, openFiles],
  );

  const addSample = useCallback<Store["addSample"]>(
    async (kind) => {
      setBusy("Generowanie przykładowego PDF…");
      try {
        const { name, bytes } = await makeSample(kind);
        const src = await loadSource(name, bytes);
        const doc = makeDoc(name, pagesFromSource(src));
        commit(`Otwórz „${name}”`, (c) => ({ docs: [...c.docs, doc] }));
        showDoc(doc.id);
      } catch (e) {
        notify((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [commit, notify, showDoc],
  );

  const closeDoc = useCallback(
    (id: string) => {
      const doc = docs.find((d) => d.id === id);
      if (!doc) return;
      if (doc.dirty && getPrefs().confirmClose && !window.confirm(`„${doc.name}” ma niezapisane zmiany. Zamknąć mimo to?`)) return;
      forgetOrigin(id);
      commit(`Zamknij „${doc.name}”`, (c) => ({ docs: c.docs.filter((d) => d.id !== id) }));
    },
    [commit, docs],
  );

  const rotate = useCallback<Store["rotate"]>(
    (docId, ids, delta) => {
      if (!ids.length) return;
      const set = new Set(ids);
      commit(delta > 0 ? "Obróć strony w prawo" : "Obróć strony w lewo", (c) =>
        updateDoc(c, docId, (d) => ({
          ...d,
          dirty: true,
          pages: d.pages.map((p) => (set.has(p.id) ? { ...p, rotation: (((p.rotation + delta) % 360) + 360) % 360 } : p)),
        })),
      );
    },
    [commit],
  );

  const remove = useCallback<Store["remove"]>(
    (docId, ids) => {
      if (!ids.length) return;
      const set = new Set(ids);
      commit(ids.length > 1 ? "Usuń strony" : "Usuń stronę", (c) =>
        updateDoc(c, docId, (d) => ({ ...d, dirty: true, pages: d.pages.filter((p) => !set.has(p.id)) })),
      );
      setSelectionState((s) => ({ ...s, [docId]: (s[docId] ?? []).filter((id) => !set.has(id)) }));
    },
    [commit],
  );

  const duplicate = useCallback<Store["duplicate"]>(
    (docId, ids) => {
      if (!ids.length) return;
      const set = new Set(ids);
      const doc = docs.find((d) => d.id === docId);
      if (!doc) return;
      const copies = new Map(ids.map((id) => [id, uid("p")]));
      commit("Duplikuj strony", (c) =>
        updateDoc(c, docId, (d) => {
          const list: PageItem[] = [];
          for (const p of d.pages) {
            list.push(p);
            if (set.has(p.id)) list.push({ ...p, id: copies.get(p.id)! });
          }
          return { ...d, dirty: true, pages: list };
        }),
      );
      setSelection(docId, Array.from(copies.values()));
    },
    [commit, docs, setSelection],
  );

  const insertBlank = useCallback<Store["insertBlank"]>(
    (docId, index) => {
      const id = uid("p");
      commit("Wstaw pustą stronę", (c) =>
        updateDoc(c, docId, (d) => {
          const nb = d.pages[Math.max(0, Math.min(index - 1, d.pages.length - 1))] ?? d.pages[0];
          const dims = nb ? pageDims(nb) : { w: 595, h: 842 };
          const blank: PageItem = { id, src: null, index: 0, rotation: 0, w: dims.w, h: dims.h };
          const list = d.pages.slice();
          list.splice(Math.max(0, Math.min(index, list.length)), 0, blank);
          return { ...d, dirty: true, pages: list };
        }),
      );
      setSelection(docId, [id]);
    },
    [commit, setSelection],
  );

  const transfer = useCallback<Store["transfer"]>(
    (o) => {
      if (!o.ids.length) return null;
      const idSet = new Set(o.ids);
      const toId = o.toDoc === "new" ? uid("d") : o.toDoc;
      const sameDoc = toId === o.fromDoc;
      // Pages sent to ANOTHER file are always copied – the original file stays untouched.
      // Inside one file the pages are re-ordered (or copied when requested).
      const copy = sameDoc ? o.copy : true;
      const idMap = new Map(o.ids.map((id) => [id, copy ? uid("p") : id]));
      let newName = "";
      const label = sameDoc ? (copy ? "Kopiuj strony" : "Zmień kolejność stron") : "Kopiuj strony do innego pliku";
      newDocCounter.current += o.toDoc === "new" ? 1 : 0;
      const counter = newDocCounter.current;

      commit(label, (core) => {
        const from = core.docs.find((d) => d.id === o.fromDoc);
        if (!from) return core;
        const moving = from.pages.filter((p) => idSet.has(p.id));
        if (!moving.length) return core;
        const placed = moving.map((p) => ({ ...p, id: idMap.get(p.id)! }));

        if (sameDoc) {
          let pages: PageItem[];
          if (copy) {
            pages = from.pages.slice();
            pages.splice(o.index, 0, ...placed);
          } else {
            const before = from.pages.slice(0, o.index).filter((p) => idSet.has(p.id)).length;
            const rest = from.pages.filter((p) => !idSet.has(p.id));
            pages = rest.slice();
            pages.splice(o.index - before, 0, ...placed);
            if (pages.every((p, i) => p.id === from.pages[i].id)) return core;
          }
          return updateDoc(core, from.id, (d) => ({ ...d, pages, dirty: true }));
        }

        if (o.toDoc === "new") {
          newName = `Nowy dokument ${counter}.pdf`;
          return { docs: [...core.docs, { id: toId, name: newName, pages: placed, hf: defaultHF(), dirty: true }] };
        }
        return updateDoc(core, toId, (d) => {
          const pages = d.pages.slice();
          pages.splice(Math.max(0, Math.min(o.index, pages.length)), 0, ...placed);
          return { ...d, dirty: true, pages };
        });
      });

      setSelectionState((s) => ({ ...s, [toId]: Array.from(idMap.values()) }));
      return toId;
    },
    [commit],
  );

  const extract = useCallback<Store["extract"]>(
    (docId, ids) => {
      if (!ids.length) return;
      const toId = transfer({ fromDoc: docId, ids, toDoc: "new", index: 0, copy: true });
      if (toId) {
        notify(`Wyodrębniono ${ids.length} str. do nowego pliku`, { label: "Pokaż", run: () => showDoc(toId) });
      }
    },
    [notify, showDoc, transfer],
  );

  const reorderEdge = useCallback<Store["reorderEdge"]>(
    (docId, ids, edge) => {
      const doc = docs.find((d) => d.id === docId);
      if (!doc || !ids.length) return;
      transfer({ fromDoc: docId, ids, toDoc: docId, index: edge === "start" ? 0 : doc.pages.length, copy: false });
    },
    [docs, transfer],
  );

  const setHF = useCallback<Store["setHF"]>(
    (docId, hf, all) => {
      commit("Nagłówek i stopka", (c) => ({
        docs: c.docs.map((d) => (all || d.id === docId ? { ...d, hf, dirty: true } : d)),
      }));
    },
    [commit],
  );

  const setText = useCallback(
    (docId: string, pageId: string, edit: TextEdit) => {
      commit("Edytuj tekst", (c) =>
        updateDoc(c, docId, (d) => ({
          ...d,
          dirty: true,
          pages: d.pages.map((p) => {
            if (p.id !== pageId) return p;
            const list = p.texts ?? [];
            const has = list.some((t) => t.id === edit.id);
            return { ...p, texts: has ? list.map((t) => (t.id === edit.id ? edit : t)) : [...list, edit] };
          }),
        })),
      );
    },
    [commit],
  );

  const removeText = useCallback(
    (docId: string, pageId: string, editId: string) => {
      commit("Usuń tekst", (c) =>
        updateDoc(c, docId, (d) => ({
          ...d,
          dirty: true,
          pages: d.pages.map((p) => (p.id === pageId ? { ...p, texts: (p.texts ?? []).filter((t) => t.id !== editId) } : p)),
        })),
      );
    },
    [commit],
  );

  const setPageObjects = useCallback<Store["setPageObjects"]>(
    (docId, pageId, patch, label) => {
      commit(label, (c) =>
        updateDoc(c, docId, (d) => ({ ...d, dirty: true, pages: d.pages.map((p) => (p.id === pageId ? { ...p, ...patch } : p)) })),
      );
    },
    [commit],
  );

  const setWatermark = useCallback<Store["setWatermark"]>(
    (docId, wm) => {
      commit(wm ? "Znak wodny" : "Usuń znak wodny", (c) => updateDoc(c, docId, (d) => ({ ...d, wm, dirty: true })));
    },
    [commit],
  );

  const clearHF = useCallback<Store["clearHF"]>(
    (docId) => {
      commit("Usuń nagłówek i stopkę", (c) => updateDoc(c, docId, (d) => ({ ...d, hf: defaultHF(), dirty: true })));
    },
    [commit],
  );

  const save = useCallback<Store["save"]>(
    async (docId, asName, encrypt, mode) => {
      const found = docs.find((d) => d.id === docId);
      if (!found) return;
      const doc = asName ? { ...found, name: /\.pdf$/i.test(asName) ? asName : `${asName}.pdf` } : found;
      if (!doc.pages.length) {
        notify("Dokument nie zawiera stron.");
        return;
      }
      const prefs = getPrefs();
      const origin = getOrigin(docId);
      // „Zapisz” (bez nazwy) nadpisuje plik źródłowy; bez znanego miejsca – otwiera okno „Zapisz jako”
      const overwrite = !asName && mode !== "as" && !!origin;
      if (overwrite && prefs.confirmOverwrite && !window.confirm(`Nadpisać istniejący plik „${found.name}”?`)) return;
      setBusy(`Zapisywanie „${doc.name}”…`);
      let outcome: SaveOutcome;
      try {
        await registerUiFonts();
        let bytes = await buildPdf(doc);
        if (encrypt) {
          setBusy(`Szyfrowanie „${doc.name}”…`);
          bytes = await encryptPdf(bytes, encrypt);
        }
        setBusy(overwrite ? `Zapisywanie „${doc.name}”…` : "Wybierz miejsce zapisu…");
        outcome = (overwrite ? await writeToOrigin(docId, bytes) : null) ?? (await saveWithDialog(docId, doc.name, bytes));
      } catch (e) {
        outcome = { ok: false, code: "OTHER", title: "Nie udało się przygotować pliku do zapisu", message: (e as Error).message || "Nieznany błąd.", name: doc.name };
      } finally {
        setBusy(null);
      }
      if (!outcome.ok) {
        if (outcome.canceled) {
          notify("Zapis anulowany.");
          return;
        }
        setSaveReport({ docId, docName: doc.name, outcome, encrypted: !!encrypt });
        return;
      }
      setHist((h) => ({
        ...h,
        present: { docs: h.present.docs.map((d) => (d.id === docId ? { ...d, name: outcome.ok && outcome.how !== "download" ? outcome.name : doc.name, dirty: false } : d)) },
      }));
      if (prefs.showSaveDialog) setSaveReport({ docId, docName: doc.name, outcome, encrypted: !!encrypt });
      else notify(encrypt ? `Zapisano „${outcome.name}” – chroniony hasłem` : `Zapisano „${outcome.name}”`);
    },
    [docs, notify],
  );

  const dismissSaveReport = useCallback(() => setSaveReport(null), []);

  const newBlank = useCallback<Store["newBlank"]>(
    (opts) => {
      newDocCounter.current += 1;
      const w = opts?.w ?? 595.28;
      const h = opts?.h ?? 841.89;
      const n = Math.max(1, Math.min(500, Math.round(opts?.pages ?? 1)));
      const pages: PageItem[] = Array.from({ length: n }, () => ({ id: uid("p"), src: null, index: 0, rotation: 0, w, h }));
      const raw = (opts?.name ?? "").trim().replace(/[\\/:*?"<>|]+/g, "_");
      const doc = makeDoc(raw ? (/\.pdf$/i.test(raw) ? raw : `${raw}.pdf`) : `Nowy dokument ${newDocCounter.current}.pdf`, pages);
      doc.dirty = true;
      commit("Nowy pusty PDF", (c) => ({ docs: [...c.docs, doc] }));
      showDoc(doc.id);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [commit, showDoc],
  );

  const mergeDocs = useCallback<Store["mergeDocs"]>(
    (docIds, name) => {
      const parts = docIds.map((id) => docs.find((d) => d.id === id)).filter((d): d is DocState => !!d);
      const pages = parts.flatMap((d) => d.pages.map((p) => ({ ...p, id: uid("p") })));
      if (!pages.length) return null;
      const fileName = /\.pdf$/i.test(name.trim()) ? name.trim() : `${name.trim() || "Połączony dokument"}.pdf`;
      const doc = makeDoc(fileName, pages);
      doc.dirty = true;
      commit("Połącz pliki", (c) => ({ docs: [...c.docs, doc] }));
      showDoc(doc.id);
      setUi((u) => ({ ...u, mode: "organize", split: false, focus: 0, activeId: doc.id }));
      setSelectionState((s) => ({ ...s, [doc.id]: [] }));
      return doc.id;
    },
    [commit, docs, showDoc],
  );

  const mergePages = useCallback<Store["mergePages"]>(
    (entries, name) => {
      const pages: PageItem[] = [];
      for (const e of entries) {
        const p = docs.find((d) => d.id === e.docId)?.pages.find((x) => x.id === e.pageId);
        if (p) pages.push({ ...p, id: uid("p") });
      }
      if (!pages.length) return null;
      const fileName = /\.pdf$/i.test(name.trim()) ? name.trim() : `${name.trim() || "Połączony dokument"}.pdf`;
      const doc = makeDoc(fileName, pages);
      doc.dirty = true;
      commit("Połącz pliki", (c) => ({ docs: [...c.docs, doc] }));
      setUi((u) => ({ ...u, mode: "organize", split: false, focus: 0, activeId: doc.id }));
      setSelectionState((s) => ({ ...s, [doc.id]: [] }));
      return doc.id;
    },
    [commit, docs],
  );

  const closeAll = useCallback(() => {
    if (!docs.length) return;
    const dirty = docs.filter((d) => d.dirty).length;
    if (dirty && !window.confirm(`Niezapisane zmiany w plikach: ${dirty}. Zamknąć wszystkie mimo to?`)) return;
    commit("Zamknij wszystkie pliki", () => ({ docs: [] }));
  }, [commit, docs]);

  const setDrag = useCallback((d: DragPayload | null) => setDragState(d), []);

  const openInViewer = useCallback((docId: string, index: number) => {
    setGoto({ docId, index, nonce: Date.now() });
    setUi((u) => ({ ...u, mode: "view", ...(u.split && u.focus === 1 ? { splitId: docId } : { activeId: docId }) }));
  }, []);

  const value: Store = useMemo(
    () => ({
      docs,
      ui,
      setUI,
      active,
      second,
      target,
      showDoc,
      getSelection,
      setSelection,
      canUndo: hist.past.length > 0,
      canRedo: hist.future.length > 0,
      undoLabel: hist.past[hist.past.length - 1]?.label,
      redoLabel: hist.future[0]?.label,
      undo,
      redo,
      openFiles,
      addSample,
      closeDoc,
      rotate,
      remove,
      duplicate,
      insertBlank,
      transfer,
      extract,
      reorderEdge,
      setHF,
      setText,
      removeText,
      setPageObjects,
      openFromUrl,
      setWatermark,
      clearHF,
      save,
      newBlank,
      saveReport,
      dismissSaveReport,
      mergeDocs,
      mergePages,
      closeAll,
      recent,
      busy,
      toast,
      notify,
      drag,
      setDrag,
      goto,
      openInViewer,
    }),
    [
      docs,
      ui,
      setUI,
      active,
      second,
      target,
      showDoc,
      getSelection,
      setSelection,
      hist.past,
      hist.future,
      undo,
      redo,
      openFiles,
      openFromUrl,
      addSample,
      closeDoc,
      rotate,
      remove,
      duplicate,
      insertBlank,
      transfer,
      extract,
      reorderEdge,
      setHF,
      setText,
      removeText,
      setPageObjects,
      setWatermark,
      clearHF,
      save,
      newBlank,
      saveReport,
      dismissSaveReport,
      mergeDocs,
      mergePages,
      closeAll,
      recent,
      busy,
      toast,
      notify,
      drag,
      setDrag,
      goto,
      openInViewer,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
