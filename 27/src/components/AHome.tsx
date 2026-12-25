import { pickFiles } from "../lib/picker";
import { OPEN_ACCEPT } from "../lib/convertToPdf";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Combine, FileArchive, FileSignature, FileText, FolderOpen, Globe, Home, LayoutDashboard, LayoutGrid, List, MessageSquare, Monitor, Pin, ScanText, Share2, Star, Trash2 } from "lucide-react";
import { useStore } from "../store";
import { useOpenRecent } from "./RecentList";
import { clearRecent, formatSize, formatWhen, removeRecent, togglePinRecent, useRecent, type RecentEntry } from "../lib/recentFiles";
import { SAMPLE_INFO } from "../lib/samples";

/* ------------------------------------------------------------------ */
/* Wybór wyglądu ekranu głównego: klasyczny PdfForge / jak A   */
/* ------------------------------------------------------------------ */

export type HomeStyle = "classic" | "a";
const KEY = "pdfforge.homeStyle";
const listeners = new Set<() => void>();

export function getHomeStyle(): HomeStyle {
  try {
    return localStorage.getItem(KEY) === "a" ? "a" : "classic";
  } catch {
    return "classic";
  }
}

export function setHomeStyle(s: HomeStyle) {
  try {
    localStorage.setItem(KEY, s);
  } catch {
    /* ignoruj */
  }
  listeners.forEach((f) => f());
}

export function useHomeStyle(): HomeStyle {
  const [s, set] = useState<HomeStyle>(getHomeStyle);
  useEffect(() => {
    const f = () => set(getHomeStyle());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return s;
}

export function HomeStyleSwitch({ className = "" }: { className?: string }) {
  const style = useHomeStyle();
  const b = (id: HomeStyle, label: string, icon: React.ReactNode) => (
    <button onClick={() => setHomeStyle(id)} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${style === id ? "bg-[#1473e6] text-white" : "text-[#444] hover:bg-[#e6e6e6]"}`}>
      {icon} {label}
    </button>
  );
  return (
    <div className={`inline-flex items-center gap-0.5 rounded-full border border-[#cfcfcf] bg-white p-0.5 ${className}`} title="Wygląd ekranu głównego">
      {b("classic", "Klasyczny", <LayoutDashboard size={13} />)}
      {b("a", "Jak A", <Home size={13} />)}
    </div>
  );
}

const dialog = (id: string) => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: id }));

type Section = "recent" | "starred" | "contracts";

/** Ekran główny w stylu A: panel boczny, szybkie akcje i lista „Ostatnio używane” (lista / kafelki). */
export function AHome({ onBack }: { onBack?: () => void }) {
  const { openFiles, addSample } = useStore();
  const list = useRecent();
  const open = useOpenRecent();
  const [section, setSection] = useState<Section>("recent");
  const [view, setView] = useState<"list" | "grid">(() => (localStorage.getItem("pdfforge.homeView") === "grid" ? "grid" : "list"));
  const inputRef = useRef<HTMLInputElement>(null);
  const setV = (v: "list" | "grid") => {
    setView(v);
    localStorage.setItem("pdfforge.homeView", v);
  };

  const items: RecentEntry[] = section === "starred" ? list.filter((e) => e.pinned) : section === "contracts" ? list.filter((e) => /umow|podpis|sign|contract/i.test(e.name)) : list;
  const title = section === "starred" ? "Z gwiazdką" : section === "contracts" ? "Umowy" : "Ostatnio używane";

  const side = (id: Section | null, label: string, onClick?: () => void, icon?: React.ReactNode) => (
    <button
      onClick={() => (id ? setSection(id) : onClick?.())}
      className={`flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-[13px] ${id && section === id ? "bg-[#e6e6e6] font-semibold text-[#111]" : "text-[#222] hover:bg-[#eeeeee]"}`}
    >
      {icon}
      {label}
    </button>
  );
  const head = (t: string) => <div className="px-3 pb-1 pt-4 text-[12.5px] font-bold text-[#111]">{t}</div>;

  const quick: { icon: React.ReactNode; label: string; run: () => void; color: string }[] = [
    { icon: <Combine size={20} />, label: "Połącz pliki", color: "#5b5fc7", run: () => dialog("merge") },
    { icon: <FileSignature size={20} />, label: "Podpisz cyfrowo (PAdES, znacznik czasu)", color: "#8a3ffc", run: () => dialog("sign-do") },
    { icon: <Share2 size={20} />, label: "Eksportuj / udostępnij", color: "#1473e6", run: () => dialog("tool-export") },
    { icon: <MessageSquare size={20} />, label: "Dodaj komentarze", color: "#e6a000", run: () => pickFiles() },
    { icon: <FileArchive size={20} />, label: "Kompresuj plik PDF", color: "#d7373f", run: () => dialog("tool-compress") },
    { icon: <Share2 size={20} />, label: "Konwertuj PDF na Word, Excel, PowerPoint…", color: "#2b579a", run: () => dialog("tool-convert") },
    { icon: <FileArchive size={20} />, label: "Konwertuj Word / Excel / PowerPoint na PDF", color: "#217346", run: () => dialog("tool-toPdf") },
  ];

  return (
    <div className="flex min-h-0 flex-1 bg-[#fafafa] text-[#222]">
      <input ref={inputRef} type="file" accept={OPEN_ACCEPT} multiple hidden onChange={(e) => e.target.files && void openFiles(Array.from(e.target.files))} />
      <aside className="hidden w-[232px] shrink-0 overflow-y-auto border-r border-[#e6e6e6] bg-[#fafafa] p-2.5 md:block">
        {onBack && (
          <button onClick={onBack} className="mb-2 flex w-full items-center gap-1.5 rounded-md px-3 py-1.5 text-left text-[12.5px] font-semibold text-[#1473e6] hover:bg-[#eaf2fe]">
            <ArrowLeft size={14} /> Wróć do dokumentu
          </button>
        )}
        {side("recent", "Ostatnio używane")}
        {side("starred", "Z gwiazdką")}
        {head("Pliki")}
        {side(null, "Twoje dokumenty", () => pickFiles())}
        {side(null, "Skany (OCR)", () => dialog("tool-ocr"))}
        {side(null, "Utwórz plik PDF", () => dialog("tool-create"))}
        {head("Inna lokalizacja plików")}
        {side(null, "Twój komputer", () => pickFiles(), <Monitor size={14} className="text-[#555]" />)}
        <button onClick={() => window.dispatchEvent(new CustomEvent("pdfforge:open-url"))} className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-[13px] text-[#1473e6] hover:bg-[#eaf2fe]">
          <Globe size={14} /> Otwórz z adresu URL…
        </button>
        {head("Umowy")}
        {side("contracts", "Wszystkie umowy")}
        <div className="px-3 pt-4 text-[11.5px] leading-snug text-[#777]">Przykłady do wypróbowania:</div>
        {SAMPLE_INFO.slice(0, 4).map((s) => (
          <button key={s.kind} onClick={() => void addSample(s.kind)} className="block w-full truncate rounded-md px-3 py-1 text-left text-[12px] text-[#1473e6] hover:bg-[#eaf2fe]">
            {s.title}
          </button>
        ))}
        <div className="px-3 pt-4">
          <HomeStyleSwitch />
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto p-5 sm:p-7">
        <div className="mb-6 flex flex-wrap items-center gap-1 rounded-xl border border-[#e0e0e0] bg-white px-3 py-2.5 shadow-sm">
          {quick.map((q) => (
            <button key={q.label} onClick={q.run} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#222] hover:bg-[#f2f2f2]">
              <span style={{ color: q.color }}>{q.icon}</span>
              {q.label}
            </button>
          ))}
          <button onClick={() => pickFiles()} className="ml-auto flex items-center gap-2 rounded-full bg-[#1473e6] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
            <FolderOpen size={15} /> Otwórz plik
          </button>
        </div>

        <div className="mb-2 flex items-center">
          <h2 className="text-[18px] font-bold text-[#111]">{title}</h2>
          <div className="ml-auto flex items-center gap-2">
            <div className="md:hidden">
              <HomeStyleSwitch />
            </div>
            <div className="flex overflow-hidden rounded-md border border-[#cfcfcf] bg-white">
              <button onClick={() => setV("list")} className={`p-1.5 ${view === "list" ? "bg-[#2b2b2b] text-white" : "text-[#444] hover:bg-[#eee]"}`} aria-label="Widok listy" title="Lista">
                <List size={16} />
              </button>
              <button onClick={() => setV("grid")} className={`p-1.5 ${view === "grid" ? "bg-[#2b2b2b] text-white" : "text-[#444] hover:bg-[#eee]"}`} aria-label="Widok kafelków" title="Kafelki">
                <LayoutGrid size={16} />
              </button>
            </div>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-[#cfcfcf] bg-white px-6 py-14 text-center">
            <FileText className="mx-auto mb-2 text-[#aaa]" size={34} />
            <div className="text-[14px] font-semibold">{section === "recent" ? "Brak ostatnio używanych plików" : "Brak plików w tej sekcji"}</div>
            <div className="mt-1 text-[12.5px] text-[#777]">Otwórz plik PDF (Ctrl+O) albo przeciągnij go na to okno.</div>
            <button onClick={() => pickFiles()} className="mt-4 rounded-full bg-[#1473e6] px-5 py-2 text-[13px] font-semibold text-white hover:bg-[#0d66d0]">
              Otwórz plik
            </button>
          </div>
        ) : view === "list" ? (
          <div className="overflow-hidden rounded-lg bg-white">
            <div className="grid grid-cols-[minmax(0,1fr)_120px_150px_90px_72px] gap-2 border-b border-[#e6e6e6] px-3 py-2 text-[10.5px] font-semibold uppercase tracking-wide text-[#777]">
              <span className="pl-12">Nazwa</span>
              <span>Udostępnianie</span>
              <span>Otwarty</span>
              <span>Rozmiar</span>
              <span />
            </div>
            {items.map((e) => (
              <div key={e.id} className="group grid grid-cols-[minmax(0,1fr)_120px_150px_90px_72px] items-center gap-2 border-b border-[#eeeeee] px-3 py-2 text-[13px] hover:bg-[#f5f8fd]">
                <button onClick={() => void open(e)} className="flex min-w-0 items-center gap-3 text-left" title={e.path ?? e.name}>
                  <span className="flex h-[46px] w-[38px] shrink-0 items-center justify-center overflow-hidden border border-[#dcdcdc] bg-[#f5f5f5]">
                    {e.thumb ? <img src={e.thumb} alt="" className="h-full w-full object-cover" draggable={false} /> : <FileText size={16} className="text-[#aaa]" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{e.name.replace(/\.pdf$/i, "")}</span>
                    <span className="block text-[11px] text-[#777]">PDF · {e.pages} str.</span>
                  </span>
                </button>
                <span className="text-[#555]">Tylko Ty</span>
                <span className="text-[#555]">{formatWhen(e.openedAt)}</span>
                <span className="text-[#555]">{formatSize(e.size)}</span>
                <span className="flex justify-end gap-0.5 opacity-0 group-hover:opacity-100">
                  <button onClick={() => togglePinRecent(e.id)} className={`rounded p-1.5 hover:bg-[#e3e9f3] ${e.pinned ? "text-[#e6a000]" : "text-[#777]"}`} title={e.pinned ? "Usuń gwiazdkę" : "Dodaj gwiazdkę"}>
                    {e.pinned ? <Star size={14} fill="currentColor" /> : <Pin size={14} />}
                  </button>
                  <button onClick={() => removeRecent(e.id)} className="rounded p-1.5 text-[#777] hover:bg-[#fde8e6] hover:text-[#c0392b]" title="Usuń z listy">
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {items.map((e) => (
              <button key={e.id} onClick={() => void open(e)} className="group rounded-lg border border-[#e0e0e0] bg-white p-2.5 text-left hover:border-[#9ec3f4] hover:shadow-md" title={e.path ?? e.name}>
                <span className="flex h-[150px] items-center justify-center overflow-hidden bg-[#f0f0f0]">
                  {e.thumb ? <img src={e.thumb} alt="" className="h-full object-contain" draggable={false} /> : <FileText size={30} className="text-[#aaa]" />}
                </span>
                <span className="mt-2 block truncate text-[13px] font-semibold">{e.name.replace(/\.pdf$/i, "")}</span>
                <span className="block text-[11px] text-[#777]">
                  PDF · {formatSize(e.size)} · {formatWhen(e.openedAt)}
                </span>
              </button>
            ))}
          </div>
        )}
        {list.length > 0 && (
          <div className="mt-3 text-right">
            <button onClick={() => clearRecent(true)} className="text-[12.5px] text-[#1473e6] hover:underline">
              Wyczyść ostatnie
            </button>
          </div>
        )}
        <div className="mt-8 flex items-center gap-2 text-[11.5px] text-[#999]">
          <ScanText size={13} /> Pliki nie opuszczają Twojego komputera.
        </div>
      </main>
    </div>
  );
}
