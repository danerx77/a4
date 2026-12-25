# PdfForge w Ruście

Pełny port aplikacji „pdfcraft" (katalog `../27`) na Rusta — bez ani jednej
zależności zewnętrznej (tylko `std`). Silnik PDF i interfejs są kompilowane do
WebAssembly i działają w przeglądarce; pliki nigdy nie opuszczają komputera.

## Struktura

```
rust/
├── Cargo.toml                 # workspace (release: opt-level = 3, lto)
├── crates/
│   ├── pdfcore/               # silnik PDF: parser, zapis, render SVG, szyfrowanie
│   │   ├── object.rs          # model obiektów PDF (słowniki, strumienie, referencje)
│   │   ├── lexer.rs           # tokenizer + parser składni PDF
│   │   ├── inflate.rs         # dekompresja Flate (bez flate2)
│   │   ├── filters.rs         # FlateDecode, ASCIIHex, ASCII85, LZW, RunLength, Predictor
│   │   ├── crypto.rs          # RC4, AES-128/256 (CBC), hasła STD/R4/R6
│   │   ├── document.rs        # Doc: strony, zasoby, drzewo stron, metadane
│   │   ├── writer.rs          # CrossRef, strumienie, zapis bajt po bajcie
│   │   ├── fonts.rs           # Helvetica/Times/Courier + Latin-2 (polskie znaki)
│   │   ├── render.rs          # interpretacja content-stream → SVG (view space)
│   │   ├── image.rs           # PNG (decode+encode), JPEG, osadzanie obrazów
│   │   ├── spec.rs            # model dokumentu edytowanego w UI
│   │   ├── stamp.rs           # nagłówek/stopka, numeracja, Bates, daty
│   │   ├── build.rs           # zapis dokumentu z UI do prawdziwego PDF
│   │   └── samples.rs         # trzy przykładowe dokumenty (Raport, Umowa, Prezentacja)
│   ├── pdfcraft/              # aplikacja: store + UI + okna dialogowe
│   │   ├── js.rs              # most do DOM (extern "C" importy, alokacja pamięci)
│   │   ├── html.rs            # helpery markupu (te same klasy Tailwind co React)
│   │   ├── model.rs           # DocState, SourcePdf, wymiary stron
│   │   ├── app.rs             # stan aplikacji + operacje + undo/redo
│   │   ├── ui.rs              # render 1:1 (menu, karty, widok, panel komentarzy)
│   │   ├── dialogs.rs         # 14 okien dialogowych
│   │   └── lib.rs             # eksporty `pf_*` (dispatch komend, skróty, DnD)
│   └── pdfcraft-cli/          # narzędzie tekstowe (podgląd/diagnostyka silnika)
├── tools/                     # build-time: Tailwind CSS 4 + ikony Lucide
└── web/                       # zbudowana aplikacja: index.html, app.js, app.css, .wasm
```

## Budowanie

Wymagany toolchain Rusta (stabilny, ≥ 1.80) oraz Node (tylko do CSS/ikon).

```bash
# 1. silnik + testy
cargo test -p pdfcore

# 2. WebAssembly (UI)
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm

# 3. style i ikony (jednorazowo: npm --prefix tools install)
npm --prefix tools run all

# 4. uruchomienie
python3 -m http.server 8000 --directory web
# → http://localhost:8000
```

Test dymny (bez przeglądarki) uruchamia prawdziwy wasm i sprawdza render,
otwieranie przykładowego pliku i zapis PDF:

```bash
node tools/smoke.mjs            # 20+ asercji
node tools/smoke.mjs --dump /tmp/view.html
```

## Co jest przeniesione 1:1

- **Wygląd**: te same klasy Tailwind, kolory (`#1473e6`, `#ececec`, `#e3e3e3`…),
  wymiary paska zakładek (38 px), menu (34 px), paska narzędzi (46 px), panelu
  komentarzy (300 px), panelu „Wszystkie narzędzia" (320 px).
- **7 menu** (Plik, Edycja, Strona, Widok, Narzędzia, Dokument, Pomoc) ze
  skrótami i stanami `disabled`.
- **Organizuj strony**: siatka kart z numerem, obrót/duplikacja/usuwanie z
  hoveru, zaznaczanie Ctrl/Shift, drag & drop (także między kartami plików),
  pasek źródeł, „Upuść tutaj, aby dodać strony na koniec".
- **Wyświetl**: pasek miniatur, find-bar z podświetlaniem trafień, narzędzia
  tekstowe i komentarze (zakreślenie, podkreślenie, przekreślenie, prostokąt,
  elipsa, notatka), panel komentarzy, zoom/dopasowanie.
- **Okna**: nagłówek i stopka (z szablonami numeracji i Batesem), znak wodny,
  nowy PDF, zapisz jako + szyfrowanie hasłem, właściwości, preferencje, druk,
  łączenie plików, otwieranie z URL, hasło do pliku, pomoc/skróty/o programie.
- **Silnik**: parser PDF (x3, w tym uszkodzone pliki), Flate/ASCII85/LZW,
  RC4/AES-128/AES-256, renderer SVG z obrazami i czcionkami, zapis PDF z
  komentarzami, formularzami, zakładkami i metadanymi.

## Uwagi

- `web/pdfcraft.wasm` jest artefaktem budowania (nie jest wersjonowany jako
  źródło) — po zmianach w Ruście trzeba go przekopiować jak w kroku 2.
- Katalog `tools/node_modules` również jest artefaktem; instalacja wymaga
  sieci tylko przy pierwszym budowaniu.
