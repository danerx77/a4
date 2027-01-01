import { Clock, FileText, Pin, PinOff, Trash2, X } from "lucide-react";
import { useStore } from "../store";
import { pickFiles } from "../lib/picker";
import { clearRecent, formatSize, formatWhen, removeRecent, resolveRecent, togglePinRecent, useRecent, type RecentEntry } from "../lib/recentFiles";

/** Ponowne otwarcie pliku z listy „Ostatnio otwierane” (wspólne dla menu Plik i ekranu głównego). */
export function useOpenRecent() {
  const { openFiles, notify } = useStore();
  return async (e: RecentEntry) => {
    const file = await resolveRecent(e);
    if (file) {
      await openFiles([file]);
      return;
    }
    notify(
      window.pdfforge?.readFile && e.path
        ? `Nie można odczytać „${e.name}” – plik został przeniesiony lub usunięty.`
        : `Przeglądarka nie zachowuje dostępu do plików między sesjami – wskaż plik „${e.name}” ponownie.`,
    );
    if (!(window.pdfforge?.readFile && e.path)) pickFiles();
  };
}

/** Panel „Ostatnio otwierane”: miniatura, nazwa, liczba stron, rozmiar, data; przypinanie i usuwanie z listy. */
export function RecentList({ max = 8, scroll = true }: { max?: number; scroll?: boolean }) {
  const list = useRecent();
  const open = useOpenRecent();
  if (!list.length) return null;
  return (
    <div className="rounded-2xl border border-[#d6d6d6] bg-white p-4">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-[#333]">
        <Clock size={15} className="text-[#1473e6]" /> Ostatnio otwierane
        <span className="rounded-full bg-[#eef2f8] px-2 py-0.5 text-[11px] font-semibold text-[#58708f]">{list.length}</span>
        <button onClick={() => clearRecent(true)} className="ml-auto flex items-center gap-1 rounded px-2 py-1 text-[11.5px] font-normal text-[#777] hover:bg-[#f2f2f2] hover:text-[#c0392b]" title="Usuń z listy wszystkie nieprzypięte pliki (same pliki zostają na dysku)">
          <Trash2 size={12} /> Wyczyść listę
        </button>
      </div>
      <div className={`flex flex-col gap-1 ${scroll ? "max-h-[min(44vh,360px)] overflow-y-auto pr-1" : ""}`}>
        {list.slice(0, max).map((e) => (
          <div key={e.id} className="group flex items-center gap-3 rounded-lg border border-transparent px-2 py-1.5 hover:border-[#c9dcf6] hover:bg-[#f4f8fe]">
            <button onClick={() => void open(e)} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={e.path ?? e.name}>
              <span className="flex h-[46px] w-[36px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-[#dcdcdc] bg-[#f5f5f5]">
                {e.thumb ? <img src={e.thumb} alt="" className="h-full w-full object-cover" draggable={false} /> : <FileText size={16} className="text-[#aaa]" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold text-[#222]">{e.name}</span>
                <span className="block truncate text-[11.5px] text-[#777]">
                  {e.pages} str. · {formatSize(e.size)} · {formatWhen(e.openedAt)}
                  {e.path ? ` · ${e.path.replace(/[\\/][^\\/]*$/, "")}` : ""}
                </span>
              </span>
            </button>
            <button onClick={() => togglePinRecent(e.id)} className={`rounded p-1.5 hover:bg-[#e3e9f3] ${e.pinned ? "text-[#1473e6]" : "text-[#999] opacity-0 group-hover:opacity-100"}`} title={e.pinned ? "Odepnij" : "Przypnij na górze listy"}>
              {e.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
            <button onClick={() => removeRecent(e.id)} className="rounded p-1.5 text-[#999] opacity-0 hover:bg-[#fde8e6] hover:text-[#c0392b] group-hover:opacity-100" title="Usuń z listy">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      {list.length > max && <div className="mt-1 px-2 text-[11.5px] text-[#888]">Pokazano {max} z {list.length} – pozostałe: menu Plik → Otwórz ostatnie.</div>}
    </div>
  );
}
