import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Combine, FilePlus2, FileText, Info, Loader2, Lock, Save, X } from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { getSource, pageDims } from "../lib/pdf";
import { pickAutoPaper } from "../lib/printEngine";
import { pl } from "./OrganizeView";
import { defaultEncrypt, loadEncryptPrefs, saveEncryptPrefs, type EncryptOptions } from "../lib/pdfCrypto";
import { Check } from "./printUi";
import { getOrigin } from "../lib/fileIO";
import { EncryptFields } from "./CryptoDialogs";

export function Modal({
  title,
  icon,
  onClose,
  children,
  footer,
  width = 520,
}: {
  title: string;
  icon: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-4" onMouseDown={onClose}>
      <div
        className="flex max-h-[90vh] w-full flex-col rounded-2xl bg-white shadow-2xl"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center gap-2 border-b border-[#e3e3e3] px-5 py-3.5">
          <span className="text-[#1473e6]">{icon}</span>
          <h2 className="text-[15px] font-bold text-[#222]">{title}</h2>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-[#e3e3e3] px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export const primary =
  "flex h-8 items-center gap-2 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]";
export const ghost = "h-8 rounded-full px-4 text-[13px] font-semibold text-[#444] hover:bg-[#eee]";

/* ------------------------------------------------------------------ */

export function MergeDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { docs } = store;
  const [order, setOrder] = useState<string[]>(() => docs.map((d) => d.id));
  const [off, setOff] = useState<Set<string>>(new Set());
  const [name, setName] = useState("Połączony dokument.pdf");
  const file = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const known = order.filter((id) => docs.some((d) => d.id === id));
    const extra = docs.filter((d) => !known.includes(d.id)).map((d) => d.id);
    return [...known, ...extra].map((id) => docs.find((d) => d.id === id)!);
  }, [order, docs]);

  const chosen = list.filter((d) => !off.has(d.id));
  const pages = chosen.reduce((n, d) => n + d.pages.length, 0);

  const move = (i: number, dir: -1 | 1) => {
    const ids = list.map((d) => d.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrder(ids);
  };

  const merge = () => {
    const id = store.mergeDocs(
      chosen.map((d) => d.id),
      name,
    );
    if (id) {
      store.notify(`Połączono ${chosen.length} plików (${pages} ${pl(pages)}) w nowy dokument.`);
      onClose();
    }
  };

  return (
    <Modal
      title="Połącz pliki"
      icon={<Combine size={18} />}
      onClose={onClose}
      width={600}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} disabled={chosen.length < 2} onClick={merge}>
            <Combine size={14} /> Połącz ({pages} {pl(pages)})
          </button>
        </>
      }
    >
      <p className="mb-3 text-[12.5px] leading-relaxed text-[#666]">
        Wybierz pliki i ustaw ich kolejność. Powstanie nowy dokument, a oryginały zostaną bez zmian. Później możesz jeszcze poprawić strony w widoku „Organizuj
        strony”.
      </p>
      <div className="mb-3 flex items-center gap-2">
        <button
          onClick={() => file.current?.click()}
          className="flex h-8 items-center gap-2 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3]"
        >
          <FilePlus2 size={14} /> Dodaj pliki…
        </button>
        <span className="text-[12px] text-[#888]">lub otwórz je wcześniej przez Plik → Otwórz</span>
        <input
          ref={file}
          type="file"
          multiple
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            const f = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (f.length) void store.openFiles(f);
          }}
        />
      </div>

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#c9c9c9] p-8 text-center text-[13px] text-[#777]">Brak otwartych plików. Dodaj pliki PDF, które chcesz połączyć.</div>
      ) : (
        <div className="divide-y divide-[#eee] rounded-xl border border-[#e0e0e0]">
          {list.map((d, i) => (
            <div key={d.id} className="flex items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                className="accent-[#1473e6]"
                checked={!off.has(d.id)}
                onChange={(e) =>
                  setOff((cur) => {
                    const n = new Set(cur);
                    if (e.target.checked) n.delete(d.id);
                    else n.add(d.id);
                    return n;
                  })
                }
              />
              <FileText size={16} className="shrink-0 text-[#d7373f]" />
              <span className="min-w-0 flex-1 truncate text-[13px] text-[#222]" title={d.name}>
                {d.name}
              </span>
              <span className="shrink-0 text-[12px] text-[#888]">
                {d.pages.length} {pl(d.pages.length)}
              </span>
              <button className="rounded p-1 text-[#555] hover:bg-[#eee] disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} title="Wyżej">
                <ArrowUp size={14} />
              </button>
              <button className="rounded p-1 text-[#555] hover:bg-[#eee] disabled:opacity-30" disabled={i === list.length - 1} onClick={() => move(i, 1)} title="Niżej">
                <ArrowDown size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <label className="mt-4 block">
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Nazwa nowego pliku</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-full rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
        />
      </label>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

export function SaveAsDialog({ doc, onClose, secure }: { doc: DocState; onClose: () => void; secure?: boolean }) {
  const store = useStore();
  const [name, setName] = useState(doc.name);
  // plik był chroniony hasłem → domyślnie zapisujemy go znów z hasłem
  const wasEncrypted = useMemo(() => doc.pages.some((p) => p.src && getSource(p.src)?.encrypted), [doc.pages]);
  const [lock, setLock] = useState(!!secure || wasEncrypted);
  const [enc, setEnc] = useState<EncryptOptions>(() => ({ ...defaultEncrypt, ...loadEncryptPrefs() }));
  const [encOk, setEncOk] = useState(false);
  const ready = !!name.trim() && (!lock || encOk);
  const go = () => {
    if (!ready) return;
    if (lock) saveEncryptPrefs(enc);
    void store.save(doc.id, name.trim(), lock ? enc : null);
    onClose();
  };
  return (
    <Modal
      title={secure ? "Zabezpiecz hasłem" : "Zapisz jako"}
      icon={secure ? <Lock size={18} /> : <Save size={18} />}
      onClose={onClose}
      width={lock ? 560 : 460}
      footer={
        <>
          <button className={ghost} onClick={onClose}>
            Anuluj
          </button>
          <button className={primary} onClick={go} disabled={!ready}>
            {lock ? <Lock size={14} /> : <Save size={14} />} {lock ? "Zapisz z hasłem" : "Zapisz"}
          </button>
        </>
      }
    >
      <label className="block">
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">Nazwa pliku</span>
        <input
          autoFocus
          value={name}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !lock && go()}
          className="h-9 w-full rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
        />
      </label>
      <div className="mt-2 rounded-md bg-[#f1f6fd] px-3 py-2 text-[12px] leading-relaxed text-[#274b7a]">
        {(() => {
          const o = getOrigin(doc.id);
          const dir = o?.path ? o.path.replace(/[\\/][^\\/]*$/, "") : o?.handle ? `folder pliku „${o.handle.name}”` : "";
          return dir
            ? `Po kliknięciu „${lock ? "Zapisz z hasłem" : "Zapisz"}” otworzy się okno systemowe w miejscu pliku: ${dir}. Tam wybierzesz folder i potwierdzisz nazwę.`
            : window.pdfforge || "showSaveFilePicker" in window
              ? "Po kliknięciu otworzy się okno systemowe, w którym wybierzesz folder i potwierdzisz nazwę pliku."
              : "Ta przeglądarka nie potrafi wybrać folderu – plik trafi do folderu „Pobrane”. Chrome i Edge pokazują okno wyboru miejsca.";
        })()}
      </div>
      <div className="mt-3 rounded-xl border border-[#e3e3e3] p-3">
        <Check checked={lock} onChange={setLock}>
          <b>Zabezpiecz plik hasłem (szyfrowanie)</b>
        </Check>
        {wasEncrypted && !lock && <div className="ml-6 text-[11.5px] text-[#b06f00]">Oryginał był chroniony hasłem – zapis bez zaznaczenia zapisze plik bez hasła.</div>}
        {lock && (
          <div className="mt-2">
            <EncryptFields value={enc} onChange={setEnc} onValid={setEncOk} />
          </div>
        )}
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-[#777]">Plik zostanie zapisany w folderze pobranych plików albo w miejscu wskazanym przez przeglądarkę. Hasła nie są nigdzie zapamiętywane – zapomnianego hasła nie da się odzyskać.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

export function DocPropsDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const [words, setWords] = useState<{ words: number; chars: number } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      let w = 0;
      let c = 0;
      const add = (t: string) => {
        const m = t.match(/\S+/g);
        w += m ? m.length : 0;
        c += t.replace(/\s/g, "").length;
      };
      for (const p of doc.pages) {
        if (p.src) {
          const src = getSource(p.src);
          if (src) {
            try {
              const page = await src.doc.getPage(p.index + 1);
              const tc = await page.getTextContent();
              add(tc.items.map((it) => ("str" in it ? it.str : "")).join(" "));
              page.cleanup();
            } catch {
              /* ignore unreadable page */
            }
          }
        }
        (p.texts ?? []).forEach((t) => add(t.text));
      }
      if (alive) setWords({ words: w, chars: c });
    })();
    return () => {
      alive = false;
    };
  }, [doc]);

  const sizes = useMemo(() => {
    const m = new Map<string, number>();
    doc.pages.forEach((p) => {
      const d = pageDims(p);
      const label = `${pickAutoPaper(d.w, d.h, "A0")} (${Math.round((Math.min(d.w, d.h) * 25.4) / 72)} × ${Math.round((Math.max(d.w, d.h) * 25.4) / 72)} mm)`;
      m.set(label, (m.get(label) ?? 0) + 1);
    });
    return [...m.entries()];
  }, [doc.pages]);

  const srcs = useMemo(() => {
    const names = new Set<string>();
    doc.pages.forEach((p) => p.src && names.add(getSource(p.src)?.name ?? "?"));
    return [...names];
  }, [doc.pages]);

  const row = (k: string, v: ReactNode) => (
    <div className="grid grid-cols-[150px_1fr] gap-3 border-b border-[#f0f0f0] py-2 text-[13px]">
      <span className="text-[#777]">{k}</span>
      <span className="min-w-0 break-words text-[#222]">{v}</span>
    </div>
  );

  return (
    <Modal
      title="Właściwości dokumentu"
      icon={<Info size={18} />}
      onClose={onClose}
      width={520}
      footer={
        <button className={primary} onClick={onClose}>
          Zamknij
        </button>
      }
    >
      {row("Nazwa pliku", doc.name)}
      {row("Liczba stron", doc.pages.length)}
      {row(
        "Rozmiary stron",
        sizes.map(([l, n]) => (
          <div key={l}>
            {l}: {n} {pl(n)}
          </div>
        )),
      )}
      {row("Pliki źródłowe", srcs.length ? srcs.map((n) => <div key={n}>{n}</div>) : "— (same puste strony)")}
      {row("Niezapisane zmiany", doc.dirty ? "tak" : "nie")}
      {row("Liczba słów", words ? words.words.toLocaleString("pl-PL") : <Loader2 size={14} className="animate-spin text-[#888]" />)}
      {row("Liczba znaków", words ? words.chars.toLocaleString("pl-PL") : "…")}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const keys: [string, string][] = [
    ["Ctrl+O", "Otwórz plik PDF"],
    ["Ctrl+S", "Zapisz"],
    ["Ctrl+Shift+S", "Zapisz jako…"],
    ["Ctrl+P", "Drukuj…"],
    ["Ctrl+W / Ctrl+Shift+W", "Zamknij plik / zamknij wszystkie"],
    ["Ctrl+D", "Właściwości dokumentu"],
    ["Ctrl+F", "Znajdź tekst (opcje: wielkość liter, całe słowa)"],
    ["Ctrl+Shift+F", "Wyszukiwanie zaawansowane (wiele plików, zakładki, komentarze)"],
    ["Shift+F7", "Sprawdzanie pisowni"],
    ["Ctrl+E", "Pasek właściwości (kolor, grubość, krycie komentarza)"],
    ["Ctrl+Shift+K", "Paleta poleceń (szukaj dowolnego polecenia i uruchom Enterem)"],
    ["Ctrl+K", "Preferencje (ustawienia programu; skróty możesz zmienić w Preferencje → Skróty klawiaturowe)"],
    ["Ctrl+N", "Utwórz pusty plik PDF"],
    ["Ctrl+Z / Ctrl+Y", "Cofnij / ponów"],
    ["Ctrl+A", "Zaznacz wszystkie strony (Organizuj)"],
    ["Delete", "Usuń zaznaczone strony / zaznaczony komentarz"],
    ["Ctrl+Shift+O", "Otwórz z adresu URL (chmura)"],
    ["Ctrl+V", "Wklej plik PDF lub link do pliku"],
    ["Ctrl + kółko myszy", "Przybliżanie / oddalanie (także w Edytuj PDF)"],
    ["Ctrl + +  /  Ctrl + −", "Powiększ / pomniejsz"],
    ["Ctrl+0 / Ctrl+1 / Ctrl+2", "Cała strona / 100% / szerokość okna"],
    ["PageUp / PageDown / Spacja", "Przewijanie o ekran"],
    ["← / →  ·  Home / End", "Poprzednia / następna strona · pierwsza / ostatnia"],
    ["↑ / ↓", "Przewijanie dokumentu"],
    ["Ctrl+] / Ctrl+[", "Obróć bieżącą stronę w prawo / w lewo"],
    ["Ctrl+Shift+N", "Przejdź do strony…"],
    ["V N H U S R O L A D", "Komentarze: zaznacz, notatka, zakreśl, podkreśl, przekreśl, prostokąt, elipsa, linia, strzałka, rysunek"],
    ["Esc", "Wróć do zaznaczania / odznacz komentarz"],
  ];
  return (
    <Modal
      title="Pomoc i skróty klawiszowe"
      icon={<Info size={18} />}
      onClose={onClose}
      footer={
        <button className={primary} onClick={onClose}>
          Zamknij
        </button>
      }
    >
      <div className="mb-4 rounded-xl bg-[#f4f6fa] p-3 text-[12.5px] leading-relaxed text-[#444]">
        <b>PdfForge</b> – organizuj, łącz, edytuj i drukuj pliki PDF. Wszystko dzieje się lokalnie – pliki nie opuszczają Twojego komputera.
      </div>
      <div className="divide-y divide-[#f0f0f0]">
        {keys.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-1.5 text-[13px]">
            <span className="text-[#333]">{v}</span>
            <kbd className="rounded border border-[#d0d0d0] bg-[#f6f6f6] px-1.5 py-0.5 text-[11.5px] text-[#444]">{k}</kbd>
          </div>
        ))}
      </div>
      <div className="mt-4 text-[12.5px] leading-relaxed text-[#555]">
        <b>Drukowanie:</b> w oknie „Drukuj” przycisk <i>„Wydruk strona po stronie…”</i> otwiera drugie okno, w którym każdej stronie (lub grupie stron) możesz
        przypisać kolor / czarno-biały, papier, druk dwustronny, skalę i liczbę kopii. Ustawienia zapiszesz pod własną nazwą.
      </div>
    </Modal>
  );
}
