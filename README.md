# PdfForge — edytor PDF w Ruście (WebAssembly)

Pełny port aplikacji „pdfcraft" (wcześniejsze iteracje z katalogów `1`…`27` są
dostępne w historii gita) napisany od zera **w Ruście**, bez ani jednej
zależności zewnętrznej — tylko `std`.

Efekt budowania to **`dist\PdfForge.exe`** — jedna aplikacja desktopowa
(z własną ikoną, bez konsoli, bez Node.js w czasie działania): WebAssembly i
wszystkie pliki UI są wkompilowane w plik EXE, a okno aplikacji to Chromium
(Microsoft Edge / Google Chrome) uruchomiony w trybie `--app` — dokładnie ten
sam silnik, którego używał poprzedni Electron. Pliki nigdy nie opuszczają
komputera.

Ta sama aplikacja działa też w zwykłej przeglądarce z katalogu `web/`.

Repozytorium zawiera **wyłącznie wersję Rust** — bez starych folderów, bez
Node/React w kodzie aplikacji (Node służy tylko do zbudowania CSS i ikon oraz do
testów dymnych).

---

## Szybki start

### Windows

| Plik | Co robi |
|---|---|
| `diagnostyka.bat` | pokazuje, co jest zainstalowane (Rust, cel `wasm32`, `rc.exe`, Node, narzędzia, `web/`, `dist\PdfForge.exe`, Edge/Chrome) |
| `przygotuj-srodowisko.bat` | raz: dodaje cel `wasm32-unknown-unknown` i instaluje `tools/` (Tailwind, Lucide, jsdom) |
| **`buduj.bat`** | pełne budowanie: wasm → `web/`, CSS → `web/app.css`, **EXE → `dist\PdfForge.exe`**, skrót na pulpicie z ikoną, test dymny |
| **`uruchom.bat`** | uruchamia `dist\PdfForge.exe` (w razie potrzeby najpierw buduje) |
| `debuguj.bat` | uruchamia wersję debug (w konsoli widać logi) |
| `buduj-web.bat` / `uruchom-web.bat` | tylko wersja webowa (wasm + CSS, serwer lokalny + przeglądarka) |
| `testuj.bat` | wszystkie testy (silnik, UI, wasm, jsdom) |

`buduj.bat` otwiera się przez `cmd /k`, więc **okno nigdy nie zamyka się samo** —
zawsze widać wynik. Każdy błąd kończy się czytelnym komunikatem i podpowiedzią,
co dalej zrobić. Argumenty: `buduj.bat noshortcut` (bez skrótu na pulpicie),
`nopause` (gdy wywołujesz z innego skryptu).

Gotowy plik `dist\PdfForge.exe` można skopiować gdziekolwiek — jest samodzielny.
Obsługuje też otwieranie plików z wiersza poleceń i z Eksploratora
(„Otwórz za pomocą" → `PdfForge.exe`): dokument wczyta się od razu po starcie.

### Linux / macOS

```bash
./build.sh        # wasm + CSS + dist/PdfForge + test dymny
./uruchom.sh      # aplikacja desktopowa (okno Chrome/Edge --app)
./uruchom-web.sh  # wersja webowa: http://localhost:8000
```

### Ręcznie

```bash
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm
npm --prefix tools install     # raz: Tailwind 4, Lucide, jsdom
npm --prefix tools run css     # → web/app.css

cargo build --release -p pdfcraft-desktop   # → target/release/PdfForge
./target/release/PdfForge                   # okno aplikacji
./target/release/PdfForge --no-window --port=8000   # tylko serwer (przeglądarka)
```

**Wymagania:** Rust ≥ 1.80 z celem `wasm32-unknown-unknown` (bez crate'ów z
sieci — wszystko jest w `std`) oraz Node ≥ 18 (tylko CSS/ikony/testy).

---

## Struktura

```
.
├── przygotuj-srodowisko.bat / buduj.bat / uruchom.bat / debuguj.bat
├── buduj-web.bat / uruchom-web.bat / testuj.bat / diagnostyka.bat
├── build.sh / uruchom.sh / uruchom-web.sh
├── Cargo.toml                  # workspace (release: opt-level 3 + LTO)
├── crates/
│   ├── pdfcore/                # silnik PDF (14 modułów, zero zależności)
│   │   ├── object.rs           # obiekty PDF: słowniki, strumienie, referencje
│   │   ├── lexer.rs            # tokenizer + parser (także uszkodzone pliki)
│   │   ├── inflate.rs          # dekompresja Flate od zera
│   │   ├── filters.rs          # Flate, ASCIIHex, ASCII85, LZW, RunLength, Predictor
│   │   ├── crypto.rs           # RC4, AES-128/256 (CBC), hasła STD/R4/R6
│   │   ├── document.rs         # Doc: strony, zasoby, drzewo stron, metadane
│   │   ├── writer.rs           # xref, strumienie, zapis pliku
│   │   ├── fonts.rs            # Helvetica/Times/Courier + Latin-2 (polskie znaki)
│   │   ├── render.rs           # content-stream → SVG (współrzędne ekranu)
│   │   ├── image.rs            # PNG (decode/encode), JPEG, osadzanie obrazów
│   │   ├── spec.rs             # model dokumentu edytowanego w UI
│   │   ├── stamp.rs            # nagłówek/stopka, numeracja, Bates, daty
│   │   ├── build.rs            # zapis dokumentu z UI do prawdziwego PDF-a
│   │   └── samples.rs          # 3 przykładowe dokumenty
│   ├── pdfcraft/               # aplikacja (cdylib + rlib, cel wasm32)
│   │   ├── js.rs               # most do DOM (extern "C", pamięć wasm)
│   │   ├── html.rs             # helpery markupu (te same klasy Tailwind co React)
│   │   ├── model.rs            # DocState, SourcePdf, wymiary stron
│   │   ├── app.rs              # stan aplikacji, operacje, undo/redo
│   │   ├── ui.rs               # render 1:1 (menu, karty, widok, komentarze)
│   │   ├── dialogs.rs          # 14 okien dialogowych
│   │   ├── icons.rs            # 160 ikon Lucide (generowane)
│   │   └── lib.rs              # eksporty `pf_*`: komendy, skróty, DnD, wejście
│   ├── pdfcraft-cli/           # narzędzie tekstowe (podgląd/diagnostyka silnika)
│   └── pdfcraft-desktop/       # EXE: wbudowany serwer + okno Edge/Chrome (--app)
│       ├── src/main.rs         # serwer HTTP na 127.0.0.1, okno, obsługa plików z argv
│       ├── src/assets.rs       # web/* wkompilowane w plik EXE (include_bytes!)
│       └── build.rs            # osadzanie ikony i wersji w EXE przez rc.exe
├── tools/
│   ├── src.css                 # wejście Tailwind 4 (klasy skanowane z Rust)
│   ├── gen-icons.mjs           # ikony Lucide → crates/pdfcraft/src/icons.rs
│   ├── serve.mjs               # serwer statyczny (bez zależności)
│   ├── smoke.mjs               # test wasm: render, zapis PDF, round-trip
│   ├── cmd-coverage.mjs        # 119 komend UI – wszystkie obsłużone
│   └── dom-smoke.mjs           # pełny przebieg UI w jsdom
├── dist/                       # gotowa aplikacja: PdfForge.exe (po budowaniu)
└── web/                        # zbudowana aplikacja
    ├── index.html
    ├── app.js                  # glue: zdarzenia DOM ↔ wasm
    ├── app.css                 # Tailwind (generowane)
    ├── icon.ico / icon.png     # ikona aplikacji (EXE, skrót, favicon)
    └── pdfcraft.wasm           # ~650 KB (generowane przez build)
```

---

## Co jest przeniesione 1:1

- **Wygląd**: te same klasy Tailwind, kolory (`#1473e6`, `#ececec`, `#e3e3e3`…),
  wysokości pasków (pasek logo + kart 38 px, menu 34 px, narzędzia 46 px),
  przełącznik „Wyświetl / Organizuj strony", prawy klaster paska (Komentarz,
  Edytuj PDF, Nagłówek i stopka, Drukuj, niebieska pigułka „Zapisz", „Więcej"),
  panel komentarzy 300 px, panel „Wszystkie narzędzia" 320 px, lewy pasek
  narzędzi, ekran główny z „Ostatnio otwierane" i przykładami.
- **7 menu** (Plik, Edycja, Strona, Widok, Narzędzia, Dokument, Pomoc) ze
  skrótami i stanami `disabled` + **paleta poleceń (Ctrl+K)**.
- **Organizuj strony**: siatka kart, akcje z hoveru (obrót, duplikacja, usuwanie),
  zaznaczanie Ctrl/Shift, drag & drop stron (także na inną kartę = kopia),
  strefa „Upuść tutaj, aby dodać strony na koniec", **dwa pliki obok siebie**,
  suwak rozmiaru miniatur, „Wstaw strony z pliku".
- **Wyświetl**: pasek miniatur, find-bar z podświetlaniem trafień, narzędzie
  tekstowe (czcionka, rozmiar, kolor, B/I/U), komentarze (zakreślenie,
  podkreślenie, przekreślenie, prostokąt, elipsa, notatka), panel komentarzy,
  zoom / dopasowanie do okna.
- **Drukowanie**: okno z podglądem, zakres stron (`1-3, 5, 8-`), kopie i
  sortowanie, papier/orientacja/dwustronność, skala, kolor, znaczniki,
  „Zapisz jako PDF".
- **Numeracja stron**: osobne okno z szablonami (`1`, `Strona 1 z N`, `– 1 –`),
  stylem (arabski/rzymski/litery), pozycją (9 miejsc), numerem początkowym,
  rozmiarem i zakresem; numer jest **widoczny na stronach, na wydruku i w
  zapisanym PDF**.
- **Okna**: nagłówek i stopka (szablony numeracji, Bates, zakresy, podzbiory,
  marginesy), znak wodny (widoczny na stronie), nowy PDF, zapisz jako +
  szyfrowanie hasłem, właściwości, preferencje, druk, numeracja, łączenie
  plików, otwieranie z URL, hasło do pliku, pomoc / skróty / o programie,
  wstawianie pustych stron.
- **Silnik**: parser PDF (w tym pliki uszkodzone), Flate/LZW/ASCII85, RC4 oraz
  AES-128/AES-256, renderer SVG z obrazami i czcionkami, zapis PDF z
  nagłówkiem/stopką, numeracją, znakiem wodnym, komentarzami, formularzami,
  zakładkami i metadanymi, ponowne wczytanie własnego pliku (round-trip
  sprawdzany testem).

## Czego jeszcze nie ma

Poniżej różnice względem wersji `27` (kolejność = plan pracy):

- **panele boczne w widoku dokumentu**: zakładki (bookmarks), skróty, ustawienia panelu,
- **edytor formularzy AcroForm** w UI (silnik `pdfcore` już je zapisuje),
- **podpisy elektroniczne** (weryfikacja, podpis, lista zaufanych certyfikatów),
- **wyszukiwanie zaawansowane**, podsumowanie komentarzy, sprawdzanie pisowni,
- **PDF/A i PDF/X** (standards), portfolio, konwersje DOCX/XLSX/PPTX → PDF,
- **wydruk strona po stronie** (indywidualne ustawienia każdej strony),
- właściwości drukarki, profil drukarki, arkusz N-up / broszura,
- pasek właściwości komentarza (Ctrl+E) i alternatywny styl ekranu głównego „A".

---

## Jak działa EXE

1. `PdfForge.exe` startuje serwer HTTP wyłącznie na `127.0.0.1` (losowy wolny port).
2. Wszystkie pliki aplikacji (`index.html`, `app.js`, `app.css`, `pdfcraft.wasm`,
   ikony) są **wkompilowane w EXE**, więc nic nie trzeba instalować obok.
3. Otwierane jest okno Chromium w trybie `--app` (Edge jest w każdym Windows 10/11;
   jeśli nie ma Edge, używany jest Chrome), z osobnym profilem w
   `%LOCALAPPDATA%\PdfForge\profile` (dlatego „ostatnio otwierane" i preferencje
   są zapamiętywane).
4. Zamknięcie okna kończy proces; log z uruchomienia trafia do
   `%LOCALAPPDATA%\PdfForge\last-run.log`.
5. Pliki podane w wierszu poleceń (albo przez „Otwórz za pomocą") są przekazywane
   do UI i wczytywane od razu po starcie.

Konsekwencja: po zmianie czegokolwiek w `web/` trzeba przebudować EXE
(`buduj.bat`) — tak samo jak w wersji Electron.

## Testy

```bash
cargo test --workspace          # 24 testy: silnik + komendy UI
node tools/smoke.mjs            # prawdziwy wasm bez przeglądarki
node tools/cmd-coverage.mjs     # pokrycie wszystkich komend z UI
node tools/dom-smoke.mjs        # E2E w jsdom (klikanie, pisanie, zapis pliku)
```

`smoke.mjs` otwiera przykładowy dokument, ustawia nagłówek/stopkę, znak wodny i
zapisuje PDF (~13 KB, 8 stron), który następnie **wczytuje ponownie własnym
parserem** — sprawdzając całą pętlę: render → edycja → zapis → odczyt.
