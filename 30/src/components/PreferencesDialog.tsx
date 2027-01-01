import { useEffect, useState, type ReactNode } from "react";
import { Cog, FileDown, Gauge, Keyboard, LayoutGrid, PanelLeft, Printer, RotateCcw, Save } from "lucide-react";
import { Modal, ghost, primary } from "./AppDialogs";
import { Check } from "./printUi";
import { DEFAULT_PREFS, resetPrefs, setPrefs, usePrefs, type Prefs } from "../lib/prefs";
import { ShortcutManager } from "./ShortcutsPanel";
import { KEY_ACTIONS, comboFor, comboOf, conflictOf, resetKeymap, setCombo } from "../lib/keymap";
import { clearRecent } from "../lib/recentFiles";
import { clearAllPageRules } from "../lib/printMemory";

type Cat = "general" | "saving" | "view" | "side" | "print" | "perf" | "keys";

const CATS: { id: Cat; label: string; icon: ReactNode }[] = [
  { id: "general", label: "Ogólne", icon: <Cog size={15} /> },
  { id: "saving", label: "Zapisywanie", icon: <Save size={15} /> },
  { id: "view", label: "Widok i organizacja", icon: <LayoutGrid size={15} /> },
  { id: "side", label: "Panel boczny", icon: <PanelLeft size={15} /> },
  { id: "print", label: "Drukowanie", icon: <Printer size={15} /> },
  { id: "perf", label: "Wydajność", icon: <Gauge size={15} /> },
  { id: "keys", label: "Skróty klawiaturowe", icon: <Keyboard size={15} /> },
];

const sel = "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-b border-[#f0f0f0] py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[#222]">{label}</div>
        {hint && <div className="mt-0.5 text-[11.5px] leading-snug text-[#777]">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ k, p, label, hint }: { k: keyof Prefs; p: Prefs; label: string; hint?: string }) {
  return (
    <div className="border-b border-[#f0f0f0] py-2.5">
      <Check checked={!!p[k]} onChange={(v) => setPrefs({ [k]: v } as Partial<Prefs>)}>
        <span className="font-medium">{label}</span>
      </Check>
      {hint && <div className="ml-6 mt-0.5 text-[11.5px] leading-snug text-[#777]">{hint}</div>}
    </div>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 mt-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">{children}</h3>;
}

function KeyRow({ id }: { id: string }) {
  const a = KEY_ACTIONS.find((x) => x.id === id)!;
  const [rec, setRec] = useState(false);
  const [msg, setMsg] = useState("");
  const cur = comboFor(id);
  useEffect(() => {
    if (!rec) return;
    const k = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(false);
      const c = comboOf(e);
      if (!c) return;
      const bad = conflictOf(id, c);
      if (bad) {
        setMsg(`„${c}” jest już przypisany do: ${bad.label}`);
        setRec(false);
        return;
      }
      setCombo(id, c);
      setMsg("");
      setRec(false);
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [rec, id]);
  return (
    <div className="flex items-center gap-2 border-b border-[#f3f3f3] py-1.5 text-[12.5px]">
      <span className="min-w-0 flex-1 truncate">{a.label}</span>
      {msg && <span className="max-w-[210px] truncate text-[11px] text-[#c0392b]" title={msg}>{msg}</span>}
      <button
        onClick={() => (setMsg(""), setRec(true))}
        className={`h-7 min-w-[130px] rounded-md border px-2 text-[12px] font-semibold ${rec ? "border-[#1473e6] bg-[#e8f0fb] text-[#1473e6]" : "border-[#c9c9c9] bg-white hover:bg-[#f3f3f3]"}`}
        title="Kliknij i naciśnij nową kombinację klawiszy (Esc – anuluj)"
      >
        {rec ? "Naciśnij klawisze…" : cur || "— brak —"}
      </button>
      <button className="h-7 rounded-md px-2 text-[11.5px] text-[#555] hover:bg-[#eee]" onClick={() => (setCombo(id, ""), setMsg(""))} title="Wyłącz skrót">
        Wyłącz
      </button>
      <button className="h-7 rounded-md px-2 text-[11.5px] text-[#555] hover:bg-[#eee]" onClick={() => (setCombo(id, a.def), setMsg(""))} title={`Domyślny: ${a.def}`}>
        Domyślny
      </button>
    </div>
  );
}

export function PreferencesDialog({ onClose, initial }: { onClose: () => void; initial?: string }) {
  const p = usePrefs();
  const [cat, setCat] = useState<Cat>(CATS.some((c) => c.id === initial) ? (initial as Cat) : "general");
  const desktop = !!window.pdfforge;

  let body: ReactNode = null;
  if (cat === "general")
    body = (
      <>
        <Title>Uruchamianie</Title>
        <Row label="Widok po otwarciu pliku" hint="Który tryb pokazać jako pierwszy po otwarciu dokumentu.">
          <select className={sel} value={p.startView} onChange={(e) => setPrefs({ startView: e.target.value as Prefs["startView"] })}>
            <option value="home">Domyślny (bez zmian)</option>
            <option value="organize">Organizuj strony</option>
            <option value="view">Wyświetl dokument</option>
          </select>
        </Row>
        <Title>Konwersja do PDF (Word, Excel, PowerPoint…)</Title>
        <Row label="Metoda konwersji" hint="Wbudowana: silnik PdfForge (działa wszędzie, układ odwzorowany z pliku). Office / LibreOffice: program uruchamia zainstalowanego Worda, Excela, PowerPointa lub LibreOffice (tylko wersja EXE) – wynik identyczny jak w tych programach, jak w czytnikach PDF. Automatycznie: najpierw Office, a gdy go brak – silnik wbudowany.">
          <select className={sel} value={p.convMode} onChange={(e) => setPrefs({ convMode: e.target.value as Prefs["convMode"] })}>
            <option value="builtin">Wbudowana (PdfForge)</option>
            <option value="office">Microsoft Office / LibreOffice</option>
            <option value="auto">Automatycznie</option>
          </select>
        </Row>
        <Toggle k="convFallback" p={p} label="Gdy Office / LibreOffice zawiedzie – użyj silnika wbudowanego" hint="Wyłącz, jeśli chcesz zobaczyć błąd zamiast uproszczonego wyniku." />
        <Title>Zamykanie</Title>
        <Toggle k="confirmClose" p={p} label="Ostrzegaj przed zamknięciem pliku z niezapisanymi zmianami" />
        <Title>Ostatnio otwierane</Title>
        <Row label="Liczba zapamiętanych plików" hint="Ile pozycji pokazuje „Otwórz ostatnie pliki”.">
          <select className={sel} value={p.recentMax} onChange={(e) => setPrefs({ recentMax: Number(e.target.value) })}>
            {[5, 10, 15, 25].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Lista ostatnich plików">
          <button className={ghost} onClick={() => clearRecent(true)}>
            Wyczyść listę
          </button>
        </Row>
        <Title>Cały program</Title>
        <Row label="Przywróć wszystkie preferencje do domyślnych" hint="Skróty klawiaturowe i ustawienia z tego okna. Dokumenty i zapisane ustawienia wydruku pozostają.">
          <button className={`${ghost} flex items-center gap-1.5`} onClick={() => window.confirm("Przywrócić wszystkie preferencje do ustawień domyślnych?") && resetPrefs()}>
            <RotateCcw size={13} /> Przywróć
          </button>
        </Row>
      </>
    );
  if (cat === "saving")
    body = (
      <>
        <Title>Zapisz</Title>
        <div className="rounded-lg bg-[#f1f6fd] p-2.5 text-[12px] leading-relaxed text-[#274b7a]">
          {desktop
            ? "Wersja EXE: „Zapisz” nadpisuje plik w jego folderze, a „Zapisz jako” otwiera okno systemowe w folderze pliku źródłowego."
            : "Chrome / Edge: „Zapisz” nadpisuje plik otwarty przyciskiem „Otwórz” (zgoda przeglądarki na zapis), „Zapisz jako” otwiera okno systemowe w tym samym folderze. Inne przeglądarki pobierają plik do folderu „Pobrane”."}
        </div>
        <Toggle k="showSaveDialog" p={p} label="Pokazuj okno z wynikiem po zapisaniu" hint="Ścieżka, rozmiar i przycisk „Pokaż w folderze”. Błędy zapisu są pokazywane zawsze." />
        <Toggle k="confirmOverwrite" p={p} label="Pytaj przed nadpisaniem pliku przy „Zapisz”" />
        <Toggle k="saveAsAtOrigin" p={p} label="„Zapisz jako” otwiera folder pliku źródłowego" hint="Wyłączone: okno otwiera się w folderze Dokumenty." />
        {desktop && <Toggle k="makeBackup" p={p} label="Zostaw kopię zapasową poprzedniej wersji (plik.pdf.bak)" hint="Przed każdym nadpisaniem pliku przez „Zapisz”." />}
      </>
    );
  if (cat === "view")
    body = (
      <>
        <Title>Organizuj strony</Title>
        <Row label="Domyślny rozmiar miniatur" hint="Rozmiar miniatur stron w widoku „Organizuj strony” (zmienisz też z menu Widok).">
          <div className="flex items-center gap-2">
            <input type="range" min={110} max={300} step={10} value={p.thumbOrganize} onChange={(e) => setPrefs({ thumbOrganize: Number(e.target.value) })} />
            <span className="w-10 text-right text-[12px] tabular-nums">{p.thumbOrganize}</span>
          </div>
        </Row>
        <Title>Paski i okno</Title>
        <Row label="Paski narzędzi i układ okna">
          <button className={ghost} onClick={() => (onClose(), window.dispatchEvent(new CustomEvent("pdfforge:customize-toolbar", { detail: "top" })))}>
            Dostosuj paski…
          </button>
        </Row>
      </>
    );
  if (cat === "side")
    body = (
      <>
        <Title>Panel miniatur (po lewej stronie widoku dokumentu)</Title>
        <Toggle k="sideOpenAtStart" p={p} label="Pokazuj panel miniatur po otwarciu dokumentu" />
        <Row label="Rozmiar miniatur">
          <select className={sel} value={p.sideThumbSize} onChange={(e) => setPrefs({ sideThumbSize: e.target.value as Prefs["sideThumbSize"] })}>
            <option value="s">Małe</option>
            <option value="m">Średnie</option>
            <option value="l">Duże</option>
          </select>
        </Row>
        <Toggle k="sideShowNumbers" p={p} label="Pokazuj numery stron pod miniaturami" />
        <Title>Własne skróty na pasku bocznym</Title>
        <div className="mb-3 text-[12px] text-[#666]">Przypięte skróty pojawiają się jako przyciski na prawym pasku bocznym dokumentu (pod ikoną ⚡). Dodawaj, edytuj i usuwaj je w panelu „Skróty” albo w Preferencje → Skróty klawiaturowe.</div>
        <button className="mb-3 h-8 rounded-full border border-[#c9c9c9] px-4 text-[12.5px] font-semibold hover:bg-[#f3f3f3]" onClick={() => setCat("keys")}>
          Zarządzaj skrótami…
        </button>
        <Title>Panele po prawej stronie</Title>
        <Row label="Szerokość panelu zakładek (px)">
          <div className="flex items-center gap-2">
            <input type="range" min={220} max={520} step={10} value={p.sideBookmarksWidth} onChange={(e) => setPrefs({ sideBookmarksWidth: Number(e.target.value) })} />
            <span className="w-10 text-right text-[12px] tabular-nums">{p.sideBookmarksWidth}</span>
          </div>
        </Row>
        <Row label="Szerokość panelu komentarzy (px)">
          <div className="flex items-center gap-2">
            <input type="range" min={260} max={560} step={10} value={p.sideCommentsWidth} onChange={(e) => setPrefs({ sideCommentsWidth: Number(e.target.value) })} />
            <span className="w-10 text-right text-[12px] tabular-nums">{p.sideCommentsWidth}</span>
          </div>
        </Row>
        <div className="pt-2 text-[11.5px] text-[#777]">Te same ustawienia są dostępne pod ikoną koła zębatego w panelu bocznym dokumentu.</div>
      </>
    );
  if (cat === "print")
    body = (
      <>
        <Title>Okno Drukuj</Title>
        <Row
          label="Przycisk „Właściwości” drukarki"
          hint={desktop ? "„Okno systemowe” otwiera prawdziwe okno sterownika drukarki w Windows (zakładki producenta). „Okno PdfForge” – własne okno z ustawieniami." : "W przeglądarce okna sterownika nie da się otworzyć – działa okno PdfForge. W wersji EXE możesz wybrać okno systemowe."}
        >
          <select className={sel} value={p.propsMode} onChange={(e) => setPrefs({ propsMode: e.target.value as Prefs["propsMode"] })}>
            <option value="system">Okno systemowe sterownika</option>
            <option value="app">Okno PdfForge</option>
            <option value="ask">Pytaj za każdym razem</option>
          </select>
        </Row>
        <Toggle k="advancedSystem" p={p} label="„Zaawansowane” otwiera okno systemowe (właściwości drukarki)" hint="Wyłączone: okno zaawansowane PdfForge (znaczniki, kolory, wyjście)." />
        <Title>Strona po stronie</Title>
        <Toggle k="rememberPageRules" p={p} label="Pamiętaj ustawienia „strona po stronie” dla dokumentu" hint="Ustawienia kopii, koloru, papieru i pomijania stron zostają przy stronach nawet po przestawieniu, dodaniu lub usunięciu stron w „Organizuj strony” oraz po zamknięciu okna Drukuj." />
        <Row label="Zapamiętane ustawienia stron">
          <button className={ghost} onClick={() => (clearAllPageRules(), alert("Usunięto zapamiętane ustawienia „strona po stronie”."))}>
            Zapomnij wszystkie
          </button>
        </Row>
        <Title>Podgląd</Title>
        <Row label="Jakość podglądu wydruku" hint="Niższa jakość = szybszy podgląd, zwłaszcza dla stron A3 i większych. Sam wydruk zawsze używa wybranego DPI.">
          <select className={sel} value={p.previewQuality} onChange={(e) => setPrefs({ previewQuality: e.target.value as Prefs["previewQuality"] })}>
            <option value="fast">Szybka</option>
            <option value="normal">Normalna</option>
            <option value="high">Wysoka</option>
          </select>
        </Row>
        <Title>Podsumowania pod podglądem</Title>
        <Toggle k="printNoteScale" p={p} label="Pokaż niebieską informację o zmniejszaniu stron" hint="„Część stron jest zmniejszana, aby zmieściła się w obszarze druku drukarki…”. Domyślnie ukryta – skalę widać i tak przy każdym arkuszu („Skaluj”, „skala PDF”)." />
        <Toggle k="printNoteSign" p={p} label="Pokaż zieloną informację o stemplach podpisów cyfrowych" hint="„Podpisy cyfrowe: N stempli podpisu zostanie wydrukowane…”. Domyślnie ukryta – stemple drukują się tak samo, niezależnie od tego ustawienia." />
      </>
    );
  if (cat === "perf")
    body = (
      <>
        <Title>Duże pliki i strony A3</Title>
        <Toggle k="fastLargePages" p={p} label="Szybszy podgląd dla dużych stron (A3 i większych)" hint="Podgląd wydruku renderuje się w rozdzielczości dopasowanej do okna, a gotowe arkusze są pamiętane – zmiana arkusza i ponowne otwarcie okna Drukuj są natychmiastowe." />
        <Row label="Równoległe renderowanie miniatur" hint="Więcej = szybsze ładowanie dużych plików, ale większe obciążenie procesora.">
          <select className={sel} value={p.maxConcurrentThumbs} onChange={(e) => setPrefs({ maxConcurrentThumbs: Number(e.target.value) })}>
            {[1, 2, 3, 4, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>
      </>
    );
  if (cat === "keys")
    body = (
      <>
        <Title>Własne skróty (dowolne narzędzie, adres URL) – także w panelu bocznym „Skróty”</Title>
        <div className="mb-4 rounded-lg border border-[#e3e3e3] p-2.5">
          <ShortcutManager />
        </div>
        <Title>Skróty wbudowane programu</Title>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[12px] text-[#666]">Kliknij skrót, a potem naciśnij nową kombinację klawiszy. Konflikty są wykrywane.</span>
          <button className={`${ghost} ml-auto`} onClick={resetKeymap}>
            Przywróć domyślne
          </button>
        </div>
        {[...new Set(KEY_ACTIONS.map((a) => a.group))].map((g) => (
          <div key={g} className="mb-3">
            <Title>{g}</Title>
            {KEY_ACTIONS.filter((a) => a.group === g).map((a) => (
              <KeyRow key={a.id + JSON.stringify(p.keymap[a.id] ?? "")} id={a.id} />
            ))}
          </div>
        ))}
      </>
    );

  void DEFAULT_PREFS;
  return (
    <div className="fixed inset-0 z-[120]">
      <Modal
        title="Preferencje"
        icon={<Cog size={18} />}
        onClose={onClose}
        width={860}
        footer={
          <>
            <span className="mr-auto flex items-center gap-1.5 text-[11.5px] text-[#777]">
              <FileDown size={13} /> Zmiany zapisują się od razu.
            </span>
            <button className={primary} onClick={onClose}>
              Gotowe
            </button>
          </>
        }
      >
        <div className="flex h-[min(520px,66vh)] gap-4">
          <nav className="w-[190px] shrink-0 space-y-0.5 border-r border-[#eee] pr-3">
            {CATS.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] ${cat === c.id ? "bg-[#e8f0fb] font-semibold text-[#1473e6]" : "text-[#333] hover:bg-[#f3f3f3]"}`}>
                {c.icon}
                {c.label}
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto pr-1">{body}</div>
        </div>
      </Modal>
    </div>
  );
}
