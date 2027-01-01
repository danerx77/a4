import { useEffect, useRef, useState } from "react";
import { BookPlus, Check as CheckIcon, Copy, Loader2, SpellCheck2, Trash2 } from "lucide-react";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check, Seg } from "./printUi";
import { useStore } from "../store";
import { addUserWord, checkDocSpelling, removeUserWord, suggest, userWords, type SpellIssue, type SpellLang, type SpellOptions } from "../lib/spell";

type LangMode = "pl" | "en" | "both";
const KEY = "pdfforge.spell.v1";
const session = { ignored: new Set<string>() };

/** Sprawdzanie pisowni (Shift+F7): słowniki polski i angielski działają offline. Błędne słowa można pominąć albo dodać do słownika. */
export function SpellDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { target } = store;
  const [lang, setLang] = useState<LangMode>("pl");
  const [ignoreCaps, setIgnoreCaps] = useState(true);
  const [ignoreNumbers, setIgnoreNumbers] = useState(true);
  const [inComments, setInComments] = useState(true);
  const [issues, setIssues] = useState<SpellIssue[] | null>(null);
  const [sel, setSel] = useState(0);
  const [sugg, setSugg] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"check" | "dict">("check");
  const [words, setWords] = useState<string[]>(userWords());
  const cancel = useRef(false);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (raw.lang === "pl" || raw.lang === "en" || raw.lang === "both") setLang(raw.lang);
    } catch {
      /* ignore */
    }
    return () => {
      cancel.current = true;
    };
  }, []);

  const langs = (): SpellLang[] => (lang === "both" ? ["pl", "en"] : [lang]);

  const run = async () => {
    if (!target) return;
    setErr("");
    cancel.current = false;
    setBusy(true);
    setIssues(null);
    setStatus("Ładowanie słownika… (pierwsze użycie polskiego słownika trwa kilka sekund)");
    try {
      localStorage.setItem(KEY, JSON.stringify({ lang }));
      const o: SpellOptions = { langs: langs(), ignoreCaps, ignoreNumbers, inComments };
      const res = await checkDocSpelling(target, o, session.ignored, () => cancel.current, (d, t) => setStatus(`Sprawdzam stronę ${d} z ${t}…`));
      setIssues(res);
      setSel(0);
    } catch (e) {
      setErr((e as Error).message || "Nie udało się sprawdzić pisowni.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  const cur = issues?.[sel];
  useEffect(() => {
    let live = true;
    setSugg([]);
    if (!cur) return;
    void suggest(langs(), cur.word).then((s) => live && setSugg(s));
    return () => {
      live = false;
    };
  }, [cur?.word]); // eslint-disable-line react-hooks/exhaustive-deps

  const drop = (word: string) => {
    setIssues((x) => (x ? x.filter((i) => i.word !== word) : x));
    setSel((s) => Math.max(0, Math.min(s, (issues?.length ?? 1) - 2)));
  };
  const ignoreAll = (i: SpellIssue) => {
    session.ignored.add(i.word.toLocaleLowerCase("pl"));
    drop(i.word);
  };
  const addDict = async (i: SpellIssue) => {
    await addUserWord(i.word);
    setWords(userWords());
    drop(i.word);
    store.notify(`Dodano „${i.word}” do słownika użytkownika.`);
  };
  const goto = (page: number) => {
    if (!target) return;
    store.openInViewer(target.id, page);
  };

  return (
    <Modal
      title="Sprawdzanie pisowni"
      icon={<SpellCheck2 size={18} />}
      onClose={onClose}
      width={820}
      footer={
        <>
          <span className="mr-auto text-[12px] text-[#666]">{busy ? status : issues ? (issues.length ? `Błędnych słów: ${issues.length}` : "Nie znaleziono błędów.") : ""}</span>
          <button className={ghost} onClick={onClose}>
            Zamknij
          </button>
          {tab === "check" && (
            <button className={primary} disabled={busy || !target} onClick={() => void run()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <SpellCheck2 size={14} />} {issues ? "Sprawdź ponownie" : "Sprawdź pisownię"}
            </button>
          )}
        </>
      }
    >
      <div className="mb-3">
        <Seg<"check" | "dict">
          value={tab}
          onChange={setTab}
          options={[
            { v: "check", label: "Sprawdzanie" },
            { v: "dict", label: `Mój słownik (${words.length})` },
          ]}
        />
      </div>

      {tab === "dict" ? (
        <div>
          <p className="mb-2 text-[12.5px] text-[#666]">Słowa dodane do słownika są uznawane za poprawne. Usunięcie słowa przywraca jego sprawdzanie.</p>
          {words.length === 0 && <div className="rounded-lg border border-dashed border-[#cfd6e2] p-4 text-center text-[12.5px] text-[#888]">Słownik użytkownika jest pusty.</div>}
          <div className="flex flex-wrap gap-1.5">
            {words.map((w) => (
              <span key={w} className="flex items-center gap-1 rounded-full border border-[#c9d3e3] bg-white px-2.5 py-0.5 text-[12.5px]">
                {w}
                <button
                  onClick={() => {
                    void removeUserWord(w).then(() => setWords(userWords()));
                  }}
                  aria-label={`Usuń „${w}” ze słownika`}
                  className="text-[#888] hover:text-[#c0392b]"
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <div className="flex items-center gap-2 text-[13px]">
              Język:
              <Seg<LangMode>
                value={lang}
                onChange={setLang}
                options={[
                  { v: "pl", label: "Polski" },
                  { v: "en", label: "Angielski" },
                  { v: "both", label: "Polski + angielski" },
                ]}
              />
            </div>
            <Check checked={ignoreCaps} onChange={setIgnoreCaps}>
              Pomijaj WIELKIE LITERY (skróty)
            </Check>
            <Check checked={ignoreNumbers} onChange={setIgnoreNumbers}>
              Pomijaj słowa z cyframi
            </Check>
            <Check checked={inComments} onChange={setInComments}>
              Sprawdzaj komentarze
            </Check>
          </div>
          {err && <div className="mt-3 rounded-lg bg-[#fde8e6] px-3 py-2 text-[12.5px] text-[#b3261e]">{err}</div>}
          {busy && (
            <div className="mt-6 flex items-center justify-center gap-2 text-[13px] text-[#555]">
              <Loader2 size={16} className="animate-spin" /> {status}
            </div>
          )}
          {issues && issues.length === 0 && !busy && (
            <div className="mt-6 flex flex-col items-center gap-1 text-[#2d9d78]">
              <CheckIcon size={30} />
              <div className="text-[14px] font-semibold">Pisownia jest poprawna</div>
              <div className="text-[12px] text-[#888]">Sprawdzono cały dokument „{target?.name}”.</div>
            </div>
          )}
          {issues && issues.length > 0 && (
            <div className="mt-4 grid grid-cols-[230px_1fr] gap-3">
              <div className="max-h-[42vh] overflow-auto rounded-lg border border-[#e3e3e3]">
                {issues.map((i, k) => (
                  <button key={i.word} onClick={() => setSel(k)} className={`flex w-full items-center justify-between border-b border-[#f0f0f0] px-3 py-1.5 text-left text-[13px] ${k === sel ? "bg-[#eaf2fe] font-semibold text-[#1473e6]" : "hover:bg-[#f6f8fb]"}`}>
                    <span className="truncate">{i.word}</span>
                    <span className="ml-2 shrink-0 text-[11px] font-normal text-[#888]">
                      {i.count}× · str. {i.pages[0] + 1}
                    </span>
                  </button>
                ))}
              </div>
              {cur && (
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#888]">Nieznane słowo</div>
                  <div className="text-[20px] font-bold text-[#c0392b]">{cur.word}</div>
                  <div className="mt-1 rounded-lg bg-[#f6f7f9] px-3 py-2 text-[12.5px] text-[#444]">
                    {cur.context.split(cur.word).map((part, k, a) => (
                      <span key={k}>
                        {part}
                        {k < a.length - 1 && <u className="decoration-[#c0392b] decoration-wavy underline-offset-2">{cur.word}</u>}
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 text-[11.5px] text-[#777]">
                    {cur.where === "comment" ? "W komentarzu · " : ""}Strony: {cur.pages.slice(0, 12).map((p) => p + 1).join(", ")}
                    {cur.pages.length > 12 ? "…" : ""}
                  </div>
                  <div className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wide text-[#888]">Propozycje</div>
                  <div className="flex flex-wrap gap-1.5">
                    {sugg.length === 0 && <span className="text-[12.5px] text-[#999]">Brak propozycji.</span>}
                    {sugg.map((s) => (
                      <button
                        key={s}
                        onClick={() => void navigator.clipboard?.writeText(s).then(() => store.notify(`Skopiowano „${s}” – wklej w trybie Edytuj PDF.`))}
                        title="Kopiuj poprawną pisownię do schowka"
                        className="flex items-center gap-1 rounded-full border border-[#c9d3e3] bg-white px-2.5 py-0.5 text-[12.5px] hover:border-[#1473e6] hover:bg-[#eaf2fe]"
                      >
                        {s} <Copy size={11} className="text-[#888]" />
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button className={ghost + " border border-[#c9c9c9]"} onClick={() => goto(cur.pages[0])}>
                      Przejdź do strony {cur.pages[0] + 1}
                    </button>
                    <button className={ghost + " border border-[#c9c9c9]"} onClick={() => drop(cur.word)}>
                      Pomiń
                    </button>
                    <button className={ghost + " border border-[#c9c9c9]"} onClick={() => ignoreAll(cur)}>
                      Pomiń wszystkie
                    </button>
                    <button className={primary} onClick={() => void addDict(cur)}>
                      <BookPlus size={14} /> Dodaj do słownika
                    </button>
                  </div>
                  <p className="mt-3 text-[11.5px] leading-snug text-[#888]">Tekst zapisany w pliku PDF nie jest zmieniany automatycznie – popraw go w trybie „Edytuj PDF”. Zmiana we własnych tekstach i komentarzach działa po ponownym sprawdzeniu.</p>
                </div>
              )}
            </div>
          )}
          {!issues && !busy && <p className="mt-4 text-[12.5px] leading-snug text-[#666]">Program sprawdzi tekst wszystkich stron oraz komentarze otwartego dokumentu. Słowniki są wbudowane – nie potrzebujesz internetu.</p>}
        </>
      )}
    </Modal>
  );
}
