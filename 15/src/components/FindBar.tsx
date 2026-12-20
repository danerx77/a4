import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import type { DocState } from "../lib/types";
import { findInDoc, type FindHit } from "../lib/find";

/** Pasek „Znajdź” (Ctrl+F): szuka tekstu we wszystkich stronach, Enter / F3 = następne, Shift+Enter = poprzednie. */
export function FindBar({
  doc,
  onClose,
  onHits,
  onCurrent,
}: {
  doc: DocState;
  onClose: () => void;
  /** lista trafień do podświetlenia na stronach */
  onHits: (hits: FindHit[], cur: number) => void;
  /** przewiń do trafienia */
  onCurrent: (hit: FindHit) => void;
}) {
  const [q, setQ] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [hits, setHits] = useState<FindHit[]>([]);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  // wyszukiwanie z lekkim opóźnieniem
  useEffect(() => {
    let cancelled = false;
    if (!q.trim()) {
      setHits([]);
      setCur(0);
      setBusy(false);
      return;
    }
    setBusy(true);
    const t = window.setTimeout(async () => {
      const res = await findInDoc(doc, q, matchCase, () => cancelled);
      if (cancelled) return;
      setHits(res);
      setCur(0);
      setBusy(false);
      pending.current = true;
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q, matchCase, doc.pages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onHits(hits, cur);
    if (hits[cur] && pending.current) {
      pending.current = false;
      onCurrent(hits[cur]);
    }
  }, [hits, cur]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => onHits([], 0), []); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (d: 1 | -1) => {
    if (!hits.length) return;
    pending.current = true;
    setCur((c) => (c + d + hits.length) % hits.length);
  };

  const pagesWith = new Set(hits.map((h) => h.page)).size;

  return (
    <div className="absolute right-4 top-3 z-40 flex items-center gap-1 rounded-lg border border-[#c9c9c9] bg-white px-2 py-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.25)]" onMouseDown={(e) => e.stopPropagation()}>
      <Search size={15} className="text-[#666]" />
      <input
        ref={input}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "F3") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
        placeholder="Znajdź w dokumencie"
        aria-label="Znajdź tekst"
        className="h-7 w-56 rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
      />
      <span className="w-[84px] text-center text-[11.5px] tabular-nums text-[#666]" title={hits.length ? `Strony z trafieniami: ${pagesWith}` : undefined}>
        {busy ? "Szukam…" : q.trim() ? (hits.length ? `${cur + 1} z ${hits.length}` : "Brak wyników") : ""}
      </span>
      <button className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#ececec] disabled:text-[#b5b5b5]" disabled={!hits.length} onClick={() => step(-1)} title="Poprzednie (Shift+Enter)">
        <ChevronUp size={16} />
      </button>
      <button className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#ececec] disabled:text-[#b5b5b5]" disabled={!hits.length} onClick={() => step(1)} title="Następne (Enter)">
        <ChevronDown size={16} />
      </button>
      <label className="ml-1 flex cursor-pointer select-none items-center gap-1 text-[12px] text-[#444]" title="Rozróżniaj wielkość liter">
        <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} className="accent-[#1473e6]" />
        Aa
      </label>
      <button className="ml-1 flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#ececec]" onClick={onClose} title="Zamknij (Esc)" aria-label="Zamknij wyszukiwanie">
        <X size={16} />
      </button>
    </div>
  );
}

/** żółte podświetlenie trafień na jednej stronie (pomarańczowe = bieżące) */
export function FindHighlights({ hits, cur, page, scale }: { hits: FindHit[]; cur: number; page: number; scale: number }) {
  return (
    <>
      {hits.map((h, i) =>
        h.page === page ? (
          <div
            key={i}
            className="pointer-events-none absolute"
            style={{
              left: h.x * scale - 1,
              top: h.y * scale - 1,
              width: h.w * scale + 2,
              height: h.h * scale + 2,
              background: i === cur ? "rgba(255,140,0,0.45)" : "rgba(255,225,0,0.45)",
              outline: i === cur ? "2px solid #ff8c00" : "none",
              mixBlendMode: "multiply",
            }}
          />
        ) : null,
      )}
    </>
  );
}
