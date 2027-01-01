import { useEffect, useRef, useState } from "react";
import { Combine, FilePlus2, FileText, Plus, X } from "lucide-react";
import { hintFor } from "../lib/keymap";
import { useStore } from "../store";
import { pickFiles } from "../lib/picker";

export function TabBar() {
  const store = useStore();
  const { docs, active, second, ui, drag, setDrag, showDoc, closeDoc } = store;
  const [over, setOver] = useState<string | null>(null);
  const [plusMenu, setPlusMenu] = useState<{ x: number; y: number } | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const clearHover = () => {
    window.clearTimeout(hoverTimer.current);
    setOver(null);
  };

  const handleOver = (e: React.DragEvent, id: string, activate: boolean) => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (over !== id) {
      window.clearTimeout(hoverTimer.current);
      setOver(id);
      // hovering a tab for a moment opens it, so the pages can be dropped at an exact position
      if (activate && id !== "new" && id !== active?.id && id !== second?.id) {
        hoverTimer.current = window.setTimeout(() => showDoc(id), 650);
      }
    }
  };

  const handleDrop = (e: React.DragEvent, id: string) => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    clearHover();
    const same = id === drag.docId;
    if (same) {
      setDrag(null);
      return;
    }
    const toDoc = id;
    const target = docs.find((d) => d.id === id);
    const to = store.transfer({
      fromDoc: drag.docId,
      ids: drag.ids,
      toDoc,
      index: target ? target.pages.length : 0,
      copy: true,
    });
    const n = drag.ids.length;
    setDrag(null);
    if (to) {
      store.notify(
        `Skopiowano ${n} str. ${toDoc === "new" ? "do nowego pliku" : `do „${target?.name}”`}`,
        { label: "Pokaż", run: () => showDoc(to) },
      );
    }
  };

  return (
    <div
      className="flex h-[38px] shrink-0 items-end gap-0.5 overflow-x-auto overflow-y-hidden border-b border-[#cdcdcd] bg-[#e3e3e3] px-2 pt-1.5"
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clearHover();
      }}
    >
      {docs.map((d) => {
        const isActive = d.id === active?.id;
        const isSecond = d.id === second?.id;
        const isOver = over === d.id && !!drag && drag.docId !== d.id;
        return (
          <div
            key={d.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => showDoc(d.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeDoc(d.id);
              }
            }}
            onDragEnter={(e) => handleOver(e, d.id, true)}
            onDragOver={(e) => handleOver(e, d.id, true)}
            onDrop={(e) => handleDrop(e, d.id)}
            title={d.name}
            className={`group relative flex h-[31px] max-w-[230px] shrink-0 cursor-default items-center gap-2 rounded-t-lg border px-3 text-[12.5px] transition-colors ${
              isOver
                ? "z-10 border-[#1473e6] bg-[#d6e6fb] text-[#0b4fa8] shadow-[0_0_0_2px_rgba(20,115,230,0.25)]"
                : isActive
                  ? "z-10 -mb-px border-[#cdcdcd] border-b-white bg-white text-[#1e1e1e]"
                  : "border-transparent text-[#555] hover:bg-white/60"
            }`}
          >
            <FileText size={15} className="shrink-0 text-[#d7373f]" />
            <span className="min-w-0 truncate">{d.name}</span>
            {ui.split && (isActive || isSecond) && (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#1473e6] text-[10px] font-bold text-white">
                {isActive ? 1 : 2}
              </span>
            )}
            <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
              {d.dirty && (
                <span className="absolute h-2 w-2 rounded-full bg-[#1473e6] transition-opacity group-hover:opacity-0" />
              )}
              <button
                className={`absolute flex h-4 w-4 items-center justify-center rounded hover:bg-black/10 ${
                  d.dirty ? "opacity-0 group-hover:opacity-100" : isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                }`}
                title="Zamknij"
                onClick={(e) => {
                  e.stopPropagation();
                  closeDoc(d.id);
                }}
              >
                <X size={12} />
              </button>
            </span>
            {isOver && (
              <span className="pointer-events-none absolute left-1/2 top-[34px] z-50 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1473e6] px-2.5 py-1 text-[11.5px] font-semibold text-white shadow-lg">
                Kopiuj {drag?.ids.length} str. tutaj
              </span>
            )}
          </div>
        );
      })}
      <button
        title="Nowy plik: utwórz pusty PDF, połącz pliki albo otwórz (upuść tu strony, aby utworzyć nowy plik)"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPlusMenu((m) => (m ? null : { x: r.left, y: r.bottom + 4 }));
        }}
        onDragEnter={(e) => handleOver(e, "new", false)}
        onDragOver={(e) => handleOver(e, "new", false)}
        onDrop={(e) => handleDrop(e, "new")}
        className={`relative mb-0.5 flex h-[27px] shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] transition-colors ${
          over === "new" && drag
            ? "bg-[#1473e6] px-3 font-semibold text-white"
            : "text-[#555] hover:bg-white/70"
        }`}
      >
        <Plus size={16} />
        {over === "new" && drag && <span>Nowy plik z {drag.ids.length} str.</span>}
      </button>
      {plusMenu && (
        <>
          <div className="fixed inset-0 z-[95]" onMouseDown={() => setPlusMenu(null)} />
          <div className="fixed z-[96] w-[230px] rounded-lg border border-[#d0d0d0] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]" style={{ left: plusMenu.x, top: plusMenu.y }}>
            {[
              { icon: <FilePlus2 size={15} />, label: "Utwórz plik PDF", hint: hintFor("new"), run: () => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: "newpdf" })) },
              { icon: <Combine size={15} />, label: "Połącz pliki", hint: "", run: () => window.dispatchEvent(new CustomEvent("pdfforge:dialog", { detail: "merge" })) },
              { icon: <FileText size={15} />, label: "Otwórz pliki", hint: hintFor("open"), run: () => pickFiles() },
            ].map((it) => (
              <button
                key={it.label}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-[#222] hover:bg-[#e8f0fb]"
                onClick={() => {
                  setPlusMenu(null);
                  it.run();
                }}
              >
                <span className="text-[#444]">{it.icon}</span>
                <span className="flex-1">{it.label}</span>
                <span className="text-[12px] text-[#777]">{it.hint}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
