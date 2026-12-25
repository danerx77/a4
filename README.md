# PdfForge — edytor PDF w Ruście (WebAssembly)

Pełny port aplikacji „pdfcraft" (wcześniejsze iteracje z katalogów `1`…`27` są
dostępne w historii gita) napisany od zera **w Ruście**, bez ani jednej
zależności zewnętrznej — tylko `std`. Silnik PDF i cały interfejs są kompilowane
do WebAssembly i działają w przeglądarce: pliki nigdy nie opuszczają komputera.

Repozytorium zawiera **wyłącznie wersję Rust** — bez starych folderów, bez
Node/React w kodzie aplikacji (Node służy tylko do zbudowania CSS i ikon oraz do
testów dymnych).

---

## Szybki start

### Windows

| Plik | Co robi |
|---|---|
| `diagnostyka.bat` | pokazuje co jest zainstalowane (Rust, cel wasm32, Node, narzędzia, pliki `web/`) |
| `przygotuj-srodowisko.bat` | raz: dodaje cel `wasm32-unknown-unknown` i instaluje `tools/` (Tailwind, Lucide, jsdom) |
| `buduj.bat` | kompiluje wasm → `web/pdfcraft.wasm`, buduje CSS → `web/app.css`, robi test dymny |
| `uruchom.bat` | odpala serwer i otwiera `http://localhost:8000` (w razie potrzeby najpierw buduje) |
| `testuj.bat` | wszystkie testy (silnik, UI, wasm, jsdom) |

Skrypty **zatrzymują się na końcu** (`pause`), więc okno nie zamyka się od razu;
każdy błąd kończy się czytelnym komunikatem i podpowiedzią, co zrobić dalej.
Gdy uruchamiasz je z innego skryptu, dopisz argument `nopause`, np.
`call buduj.bat nopause`.

### Linux / macOS

```bash
./build.sh      # wasm + CSS + test dymny
./uruchom.sh    # http://localhost:8000
```

### Ręcznie

```bash
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm
npm --prefix tools install     # raz: Tailwind 4, Lucide, jsdom
npm --prefix tools run css     # → web/app.css
node tools/serve.mjs --port 8000
```

**Wymagania:** Rust ≥ 1.80 z celem `wasm32-unknown-unknown` (bez crate'ów z
sieci — wszystko jest w `std`) oraz Node ≥ 18 (tylko CSS/ikony/testy).

---

## Struktura

```
.
├── przygotuj-srodowisko.bat / buduj.bat / uruchom.bat / testuj.bat / diagnostyka.bat
├── build.sh / uruchom.sh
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
│   └── pdfcraft-cli/           # narzędzie tekstowe (podgląd/diagnostyka silnika)
├── tools/
│   ├── src.css                 # wejście Tailwind 4 (klasy skanowane z Rust)
│   ├── gen-icons.mjs           # ikony Lucide → crates/pdfcraft/src/icons.rs
│   ├── serve.mjs               # serwer statyczny (bez zależności)
│   ├── smoke.mjs               # test wasm: render, zapis PDF, round-trip
│   ├── cmd-coverage.mjs        # 119 komend UI – wszystkie obsłużone
│   └── dom-smoke.mjs           # pełny przebieg UI w jsdom
└── web/                        # zbudowana aplikacja
    ├── index.html
    ├── app.js                  # glue: zdarzenia DOM ↔ wasm
    ├── app.css                 # Tailwind (generowane)
    └── pdfcraft.wasm           # ~650 KB (generowane przez build)
```

---

## Co jest przeniesione 1:1

- **Wygląd**: te same klasy Tailwind, kolory (`#1473e6`, `#ececec`, `#e3e3e3`…),
  wysokości pasków (zakładki 38 px, menu 34 px, narzędzia 46 px), panel
  komentarzy 300 px, panel „Wszystkie narzędzia" 320 px, karty stron z numerem.
- **7 menu** (Plik, Edycja, Strona, Widok, Narzędzia, Dokument, Pomoc) ze
  skrótami i stanami `disabled`.
- **Organizuj strony**: siatka kart, akcje z hoveru (obrót, duplikacja, usuwanie),
  zaznaczanie Ctrl/Shift, drag & drop stron (także na inną kartę = kopia),
  strefa „Upuść tutaj, aby dodać strony na koniec".
- **Wyświetl**: pasek miniatur, find-bar z podświetlaniem trafień, narzędzie
  tekstowe (czcionka, rozmiar, kolor, B/I/U), komentarze (zakreślenie,
  podkreślenie, przekreślenie, prostokąt, elipsa, notatka), panel komentarzy,
  zoom / dopasowanie do okna.
- **Okna**: nagłówek i stopka (szablony numeracji, Bates, zakresy, podzbiory,
  marginesy), znak wodny, nowy PDF, zapisz jako + szyfrowanie hasłem,
  właściwości, preferencje, druk, łączenie plików, otwieranie z URL, hasło do
  pliku, pomoc / skróty / o programie, wstawianie pustych stron.
- **Silnik**: parser PDF (w tym pliki uszkodzone), Flate/LZW/ASCII85, RC4 oraz
  AES-128/AES-256, renderer SVG z obrazami i czcionkami, zapis PDF z
  komentarzami, formularzami, zakładkami i metadanymi, ponowne wczytanie
  własnego pliku (round-trip sprawdzany testem).

## Czego jeszcze nie ma

- widoku „dwa pliki obok siebie" (przeciąganie między plikami działa przez karty),
- zakładek **Konwertuj** (DOCX/XLSX/PPTX → PDF) i **Podpis elektroniczny** —
  w oryginale to osobne, duże moduły,
- edytora formularzy AcroForm w UI (silnik `pdfcore` już je zapisuje).

---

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
