# porownanie.md – PdfForge (ta aplikacja, wersja 30) · A · storytold/pdfcraft · PDFCraftTool/pdfcraft

Cztery programy (przeliczone ponownie w v26):

* **PdfForge (a4)** – ten projekt: React 19 + Vite + Tailwind + Electron, działa offline w przeglądarce i jako `PdfForge.exe`.
* **A** – Reader (bezpłatny) i Pro (płatny); wzorzec wyglądu i zachowania (zrzuty w folderze `zrzut/a`).
* **storytold/pdfcraft** – https://github.com/storytold/pdfcraft – otwarty program w czystym **Rust** (MIT / Apache-2.0) z wersją natywną (macOS, Windows, Linux, FreeBSD) i WebAssembly; źródło pomysłów (opis z jego README).

* **PDFCraftTool/pdfcraft** – https://github.com/PDFCraftTool/pdfcraft – przeglądarkowy zestaw **90+ narzędzi PDF** (Next.js 15 + React 19 + pdf-lib + PDF.js + PyMuPDF/LibreOffice w WASM, 8 języków, edytor przepływów pracy, wersja statyczna, Docker). Licencja **AGPL-3.0** – kodu nie kopiujemy (PdfForge nie jest na AGPL); używamy **wyłącznie listy narzędzi jako inspiracji** i implementujemy je samodzielnie.

Szczegółową listę funkcji A z oceną PdfForge prowadzi `lista.md`.

## 1. Tabela porównawcza

Legenda: ✅ jest · ◐ częściowo · ❌ brak · ➖ nie dotyczy

| Obszar | PdfForge (a4) | A Reader | A Pro | storytold/pdfcraft |
| --- | :-: | :-: | :-: | :-: |
| Technologia | React + Electron | C++ | C++ | Rust (+ WASM) |
| Platformy | Windows (EXE), przeglądarka | Win / Mac | Win / Mac | Win / Mac / Linux / FreeBSD / web |
| Działa offline, bez konta i telemetrii | ✅ | ◐ (konto, usługi) | ◐ | ✅ |
| Cena / licencja | własny projekt | bezpłatny, zamknięty | abonament | MIT lub Apache-2.0 |
| Renderowanie (zoom 3200 %, kafle, duże rysunki) | ✅ | ✅ | ✅ | ✅ (kafle, 983 pliki testowe bez awarii) |
| Wyszukiwanie tekstu | ✅ | ✅ | ✅ | ✅ (też RTL, CJK) |
| Układy widoku (jedna strona, dwie, tryb czytania) | ❌ | ✅ | ✅ | ✅ |
| Miniatury, zakładki, etykiety stron | ◐ (miniatury, **zakładki v19**) | ✅ | ✅ | ✅ |
| Komentarze (notatki, zakreślenia, kształty, odpowiedzi) | ✅ | ✅ | ✅ | ✅ (20 w wątkach) |
| Organizowanie stron (obrót, usuwanie, przenoszenie) | ✅ | ➖ | ✅ | ✅ |
| Łączenie plików | ✅ | ➖ | ✅ | ✅ (z zakładkami na plik) |
| Dzielenie (co N stron) | ✅ (v17) | ➖ | ✅ | ✅ |
| Edycja tekstu i obrazów | ✅ | ➖ | ✅ | ◐ |
| Nagłówek / stopka / numeracja strona po stronie | ✅ | ➖ | ✅ | ❌ |
| Znak wodny | ✅ | ➖ | ✅ | ❌ |
| Wypełnianie formularzy | ✅ | ✅ | ✅ | ✅ (pola pozostają interaktywne) |
| Warstwy, załączniki | ◐ (załączniki: v19 w Portfolio; warstwy ❌) | ✅ | ✅ | ✅ |
| Podpis cyfrowy + weryfikacja (ptaszek / „?” / ✗) | ✅ | ✅ | ✅ | ◐ |
| Szyfrowanie: otwieranie i zapis (RC4 … AES-256, hasła) | ✅ (v18) | ✅ | ✅ | ✅ |
| Zapis przyrostowy (oryginalne bajty nietknięte), zapis atomowy | ◐ (podpisane pliki nietknięte) | ✅ | ✅ | ✅ |
| Autozapis i odzyskiwanie po awarii | ❌ | ✅ | ✅ | ✅ (co minutę) |
| OCR (+ ekran weryfikacji pewności słów) | ✅ (bez weryfikacji) | ➖ | ✅ | ✅ (z weryfikacją, dwa silniki) |
| Eksport do obrazów / tekstu | ✅ | ◐ | ✅ | ✅ |
| **Konwersja Word / Excel / PowerPoint / RTF / HTML / Markdown / CSV → PDF** (także automatycznie przy otwieraniu pliku) | ✅ (**v26**, uproszczony układ) | ➖ | ✅ | ❌ (PDFCraftTool: ✅ przez LibreOffice WASM – wierniej, ale ~100 MB) |
| **Własne skróty (panel boczny, przypinanie, klawisze do dowolnego polecenia)** | ✅ (**v26**) | ➖ | ◐ | ◐ (Preferencje, ⌘K) |
| Eksport do Word / Excel / PowerPoint (+ HTML, RTF, XML, CSV, Markdown, JSON, EPUB, PostScript, EPS) | ✅ (**v26**, lokalnie, edytowalny wynik) | ➖ | ✅ | ❌ (PDFCraftTool: ✅ DOCX / PPTX / XLSX) |
| Kompresja / optymalizacja | ✅ | ➖ | ✅ | ◐ |
| **Drukowanie – wybór drukarki, zakres, skala, dupleks** | ✅ (rozbudowane) | ✅ | ✅ | ◐ |
| **Podgląd wydruku: powiększanie, duże okno, pasek arkuszy z przeskokiem (v24)** | ✅ | ◐ | ◐ | ❌ |
| **Właściwości drukarki + Zaawansowane** | ✅ (v16) | ✅ | ✅ | ❌ |
| **Własny rozmiar papieru drukarki PDF** | ✅ (v17) | ➖ | ✅ | ❌ |
| **Wirtualna drukarka PDF** | ✅ „PdfForge PDF” (v16) | ➖ | ✅ „A PDF” | ❌ |
| **Wirtualna drukarka PDF – wynik wektorowy (tekst zostaje tekstem, linki, adnotacje)** | ✅ (v25) | ➖ | ✅ „A PDF” | ❌ |
| **Menu dopasowane do wysokości okna (zwarte + przewijane, podmenu `fixed`)** | ✅ (v25) | ✅ | ✅ | ❌ |
| Wydruk strona po stronie (osobne ustawienia kopii) | ✅ | ➖ | ➖ | ❌ |
| **Wyszukiwanie zaawansowane** (wiele plików, całe słowa, zakładki, komentarze) | ✅ (v20) | ✅ | ✅ | ◐ |
| **Sprawdzanie pisowni** (PL / EN, offline) | ✅ (v20) | ✅ | ✅ | ❌ |
| **Pasek właściwości** (Ctrl+E) | ✅ (v20) | ◐ | ✅ | ❌ |
| **PDF/A i PDF/X** (kontrola + konwersja) | ◐ (v20) | ➖ | ✅ | ◐ |
| **Okno Drukuj – układ minimalistyczny** (2 kolumny, wąski podgląd, podgląd na dole; v21: bez poziomego przewijania, zawijane napisy) | ✅ (v20, poprawiony v21) | ➖ | ✅ | ❌ |
| Wiersz poleceń (CLI) | ❌ | ➖ | ◐ | ✅ `pdfforge-cli` |
| Serwer dla agentów AI / skrypty (JSON-Schema, MCP) | ❌ | ➖ | ◐ | ✅ |
| Paski narzędzi do dostosowania | ✅ | ✅ | ✅ | ◐ |
| Paleta poleceń (⌘K / Ctrl+K) | ✅ (v21) | ➖ | ◐ | ✅ |
| Jasny / ciemny motyw | ❌ | ✅ | ✅ | ✅ |
| Ponowne otwarcie zamkniętej karty, „pokaż w Eksploratorze” | ❌ | ➖ | ➖ | ✅ |

## 2. Co ma PdfForge (a4), czego nie mają pozostałe

* **Wydruk strona po stronie** z osobnymi ustawieniami każdej kopii (kolor / papier / dupleks / skala) i profilami.
* **Własna drukarka PDF z ustawieniami jak w A PDF** + okna Właściwości / Zaawansowane również dla drukarek systemowych (z przejściem do prawdziwego okna sterownika Windows).
* **Numeracja i nagłówki strona po stronie**, stemple podpisów jak w A (zielony ptaszek / „?” / czerwone ✗), polska lista zaufanych urzędów (TSL).
* Budowanie w jednym folderze płaskim: trzy pliki `.bat` + skrypty środowiska (`przygotuj-srodowisko.bat`).

## 3. Co warto wziąć z storytold/pdfcraft (pomysły → `agents.md`, sekcja „Do zrobienia”)

Źródło można czytać i przenosić **pomysły i algorytmy**; kod jest w Rust, więc w tym projekcie trzeba je odtworzyć w TypeScript (licencja MIT lub Apache-2.0 – zachować informację o autorach, jeśli przepisuje się większe fragmenty).

1. **Podziel dokument** (co *n* stron / przed wskazanymi stronami) – tanie do zrobienia na `pdf-lib` (`PDFDocument.copyPages`).
2. **Połącz z zakładką na każdy plik** i zachowanie zakładek – po dodaniu panelu zakładek.
3. **Panel zakładek**, **etykiety stron** (i, ii, 1, 2…), **suwak rozmiaru miniatur** (50–150 %).
4. **Autozapis co minutę + odzyskiwanie po awarii** (IndexedDB / plik w `userData` Electrona).
5. **Układy widoku:** jedna strona, dwie strony, tryb czytania (bez pasków), obrót widoku.
6. **Otwieranie i zapis plików zaszyfrowanych** (hasło użytkownika i właściciela, AES-256) – pdf.js otwiera, zapis wymaga nowej biblioteki.
7. **Ekran weryfikacji OCR** (kolor pewności słów, słownik użytkownika, ponowne OCR obszaru).
8. ~~Paleta poleceń Ctrl+K~~ – **zrobione w v21** (`components/CommandPalette.tsx`).
9. **Motyw ciemny.**
10. **Ponowne otwarcie zamkniętej karty**, „Pokaż w Eksploratorze”, przewijanie kartami kółkiem.
11. **Załączniki i warstwy (OCG)** – panele boczne i zachowanie przy łączeniu / wyodrębnianiu.
12. **CLI** (`pdfforge-cli`) – w naszym przypadku osobny skrypt Node na `pdf-lib`: `combine`, `extract`, `split`, `info`.

## 4. Dziennik

* **v25** – drukarka „PdfForge PDF” składa wynik z prawdziwej zawartości stron (wektorowo) zamiast z obrazów – jak „A PDF”: tekst zaznaczalny, małe pliki, zachowane adnotacje i hiperłącza; menu Plik i menu podręczne dopasowują się do wysokości okna (nic nie jest ucięte w małym oknie)

* **v24** – okno Drukuj: pasek arkuszy w stylu klasycznego okna drukowania (przeskok na dowolny arkusz), powiększanie podglądu i osobne duże okno, liczby stron zgodne z „strona po stronie” (bez listy pominiętych pod podsumowaniem), opcjonalne informacje pod podglądem; „strona po stronie” – ostre miniatury, lupa, trwała pamięć. Funkcje wydruku strona po stronie nadal są unikatem PdfForge (brak w A Reader / A Pro i w pdfcraft); podgląd z powiększaniem – A ma tylko podgląd stały (◐ → PdfForge ✅). Naprawiono budowanie EXE (przypięte wersje).

* **v23** – „Zapisz” nadpisuje plik źródłowy (okno wyniku + komunikaty błędów), „Zapisz jako” w folderze pliku, pusty PDF (okno), menu Plik jak w A Reader / A Pro, Preferencje (Ctrl+K) ze skrótami klawiaturowymi, ustawienia panelu bocznego, „Właściwości” drukarki → okno systemowe, pamięć „strona po stronie”, szybszy podgląd A3. Pozycje: Preferencje – teraz ✅ (jak w A), Zapisz – ✅ (jak w A), Utwórz pusty PDF – ✅.

* **v21** – paleta poleceń Ctrl+K; poprawka układu „Minimalistyczny” okna Drukuj (bez ucinania napisów i poziomego przewijania); w programie nie ma nazw firm (w `.md` – **A**); komplet plików projektu przywrócony.

* **v20** – wyszukiwanie zaawansowane, sprawdzanie pisowni, pasek właściwości, PDF/A i PDF/X, układ minimalistyczny okna Drukuj; poprawiono nieaktualne ❌ (szyfrowanie, załączniki).

* **v16** – utworzono plik; dodano pozycje o drukarce PDF i oknach Właściwości / Zaawansowane.
* **v17** – dzielenie dokumentu, kadrowanie, tło, czyszczenie ukrytych informacji, Bates, własny rozmiar papieru i drukarka systemowa; nazwa programu: PdfForge.
* **v19** – panel zakładek (odczyt z pliku + własne, zapis do PDF), Ostatnio otwierane (trwała lista z miniaturami), Portfolio PDF (tworzenie i załączniki), zwarte menu Plik, okno Drukuj z sekcjami (zwijanie, ukrywanie, kolejność) i układem minimalistycznym. Pozycja „Połącz z zakładką na każdy plik” (pkt 2 w sekcji 3) pozostaje do zrobienia – panel zakładek już istnieje.


## 4. PDFCraftTool/pdfcraft – lista narzędzi vs PdfForge (przeliczone v26)

Źródło: README https://github.com/PDFCraftTool/pdfcraft (sekcja „Complete Tool List”). Kolumna **PdfForge** = stan po wersji 26; „◐” = jest częściowo / w innej formie.

### Zarządzanie i organizacja (27)

| Narzędzie pdfcraft | PdfForge | Uwagi |
| --- | :-: | --- |
| PDF Multi Tool | ◐ | „Organizuj strony” (obrót, usuwanie, przenoszenie, wstawianie, wyodrębnianie) |
| Merge PDF | ✅ | ekran „Połącz pliki” |
| Split PDF / Extract Pages | ✅ | „Podziel dokument” (v17), „Wyodrębnij” |
| Organize / Delete / Rotate | ✅ | |
| Rotate by custom degrees | ❌ | |
| Reverse pages | ✅ **v26** | polecenie `tool-reverse` (paleta Ctrl+Shift+K, paski, skróty) |
| Add blank page | ✅ | |
| Divide pages / Combine to single page / Alternate merge | ❌ | |
| N-up PDF | ✅ | wiele stron na arkuszu (okno Drukuj i drukarka „PdfForge PDF”) |
| OCR PDF | ✅ | tesseract.js |
| Add / Extract / Edit attachments | ◐ | Portfolio PDF (podgląd i zapis załączników, tworzenie) |
| View / Edit metadata | ◐ | „Właściwości dokumentu” |
| PDF to ZIP | ◐ | dzielenie do ZIP, eksport stron do ZIP |
| Compare PDFs | ❌ | |
| Posterize / Booklet / Grid combine | ❌ | |
| PDF Reader | ✅ | |

### Edycja i adnotacje (19)

| Narzędzie pdfcraft | PdfForge | Uwagi |
| --- | :-: | --- |
| Edit PDF (tekst, obrazy, adnotacje, kształty) | ✅ | |
| Sign PDF (rysowany, wpisany, obraz) | ✅ | + podpis cyfrowy certyfikatem (PAdES / PKCS#7), weryfikacja |
| Crop PDF | ✅ | v17 |
| Edit bookmarks / Table of contents | ◐ | panel zakładek (v19); generowanie spisu treści – ❌ |
| Page numbers / Watermark / Header & Footer | ✅ | numeracja strona po stronie, Bates |
| Invert colors / Change text color | ◐ | negatyw tylko w druku; zmiana koloru tekstu – ❌ |
| Background color | ✅ | v17 |
| Add stamps | ✅ | |
| Remove annotations | ◐ | usuwanie komentarzy w panelu, „Usuń ukryte informacje” |
| Form filler | ✅ | |
| Form creator | ❌ | |
| Remove blank pages / Deskew / OCG manager | ❌ | |

### Konwersja do PDF (22)

| Narzędzie pdfcraft | PdfForge | Uwagi |
| --- | :-: | --- |
| Image / JPG / PNG / WebP / BMP to PDF | ✅ | „Utwórz plik PDF z obrazów” (formaty obsługiwane przez przeglądarkę) |
| SVG / HEIC / TIFF / PSD / XPS / MOBI / EPUB / CBZ / DjVu / Email to PDF | ❌ | |
| TXT / JSON / Markdown / RTF to PDF | ✅ **v26** | `lib/convertToPdf.ts` |
| Word / Excel / PowerPoint to PDF | ✅ **v26** | uproszczony układ (bez LibreOffice) – DOCX, XLSX, PPTX, ODT, ODS |
| CSV / HTML to PDF | ✅ **v26** | (poza listą pdfcraft) |

### Konwersja z PDF (13)

| Narzędzie pdfcraft | PdfForge | Uwagi |
| --- | :-: | --- |
| PDF to JPG / PNG | ✅ | ZIP dla wielu stron, do 600 dpi |
| PDF to WebP / BMP / TIFF | ❌ | do zrobienia (canvas `toBlob`) |
| PDF to Greyscale | ◐ | druk w skali szarości / drukarka „PdfForge PDF” |
| PDF to JSON | ✅ **v26** | |
| PDF to DOCX / PowerPoint / Excel | ✅ **v26** | edytowalny wynik |
| Extract tables | ✅ **v26** | CSV, arkusze XLSX |
| Extract images | ◐ | eksport stron jako obrazy; wyciąganie osadzonych obrazów – ❌ |
| PDF to PDF/A | ✅ | v20 |

### Optymalizacja, naprawa, bezpieczeństwo (14)

| Narzędzie pdfcraft | PdfForge | Uwagi |
| --- | :-: | --- |
| Compress PDF | ✅ | |
| Fix page size / Page dimensions | ◐ | rozmiar strony widoczny w widoku i w oknie Drukuj |
| Linearize / Font to outline | ❌ | |
| Repair PDF | ◐ | tolerancyjne wczytywanie (pdf.js, pdf-lib) |
| Rasterize PDF | ◐ | „Drukuj jako obraz” |
| Encrypt / Decrypt / Change permissions / Remove restrictions | ✅ | v18 (RC4 … AES-256) |
| Sanitize / Remove metadata | ✅ | v17 |
| Flatten PDF | ◐ | spłaszczanie pól w „Wypełnij i podpisz”, wydruk wektorowy |

### Inne cechy pdfcraft

| Cecha | PdfForge | Uwagi |
| --- | :-: | --- |
| Edytor przepływów pracy (łańcuchy narzędzi, 23 szablony) | ❌ | pomysł: „Kreator operacji” z własnymi skrótami (v26 daje podstawę: dowolne polecenie można przypiąć) |
| Wiele języków interfejsu (8) | ❌ | PdfForge: tylko polski |
| Wersja statyczna / Docker | ◐ | jeden plik `dist/index.html`; EXE Electron |
| Przetwarzanie 100 % lokalne | ✅ | |

## 5. Co PdfForge wziął z obu projektów pdfcraft (v26)

* Z **PDFCraftTool/pdfcraft** (lista narzędzi, bez kodu – licencja AGPL): konwersje PDF ↔ DOCX / XLSX / PPTX / JSON / tabele, Word / Excel / PowerPoint / RTF / Markdown / JSON / TXT → PDF, odwracanie kolejności stron.
* Ze **storytold/pdfcraft** (pomysły UX): panel narzędzi z wyszukiwaniem i paletą poleceń, **panel boczny z możliwością dostosowania** (v26: panel „Skróty”), „All tools” – katalog narzędzi, ponowne otwieranie plików.

## 6. Co dalej (priorytety wynikające z porównania)

1. Konwersja skan → Word z OCR „w jednym kroku” (OCR → struktura → DOCX).
2. Eksport PDF → WebP / BMP / TIFF oraz wyciąganie osadzonych obrazów.
3. „Usuń puste strony”, „Podziel strony”, „Połącz w jedną stronę”, „Obróć o dowolny kąt”, generowanie spisu treści z zakładek.
4. Porównanie dwóch plików PDF (różnice tekstu i obrazu).
5. Kreator operacji (łańcuch narzędzi) na bazie własnych skrótów.
6. Układy widoku (jedna / dwie strony, tryb czytania), autozapis, jasny / ciemny motyw (z storytold/pdfcraft).

## 7. Word → PDF – jak robią to poszczególne programy (v27)

| Program | Metoda | Wierność | Uwagi |
| --- | --- | :-: | --- |
| A | uruchamia zainstalowanego Worda / Excela / PowerPointa (COM) | ✅ | wymaga Office; wynik = Word |
| `PDFCraftTool/pdfcraft` | LibreOffice skompilowany do WebAssembly (w przeglądarce) | ◐ | ciężki (kilkadziesiąt MB), układ jak w LibreOffice |
| `storytold/pdfcraft` | brak Word → PDF w przeglądarce | ❌ | |
| **PdfForge v27** | **(1) własny silnik** (style, listy, tabele, obrazy, nagłówki, czcionki zgodne metrycznie) **+ (2) opcjonalnie Office / LibreOffice jak A** – przełącznik w Preferencjach | ✅ / ◐ | tryb 1 działa wszędzie i offline; tryb 2 daje wynik jak w Wordzie (EXE) |

## Dziennik zmian porównania

* **v27** – dodano sekcję 7 (Word → PDF). PdfForge: nowy silnik wbudowany + tryb Office / LibreOffice z włączaniem w Preferencjach.

* **v26** – dodano PDFCraftTool/pdfcraft (sekcje 4–6), przeliczono wiersze „Eksport do Word / Excel / PowerPoint”, „Konwersja do PDF” i „Własne skróty”; ✅ w PdfForge: konwersje, panel „Skróty”, odwracanie stron.


## Wersja 30 – konwersje

| Obszar | PdfForge v30 | A Pro | PDFCraftTool/pdfcraft | storytold/pdfcraft |
| --- | :-: | :-: | :-: | :-: |
| PDF → Word z zachowaniem układu | ✅ (sprawdzone na plikach z `T/`) | ✅ | wg README: tak (nie testowano) | ◐ (ich README: eksport DOCX gubi układ) |
| Word → PDF bez zainstalowanego pakietu biurowego | ✅ (z kształtami) | ✅ | LibreOffice WASM (nie testowano) | ❌ (wg README) |
| Wybór miejsca zapisu wyniku | ✅ | ✅ | nie sprawdzano | nie sprawdzano |

Przejrzano też ONLYOFFICE/DesktopEditors i genspark-ai/genoffice (pełne edytory biurowe). Z żadnego projektu nie skopiowano kodu.

## Wersja 29 – zaznaczanie i konwersja Word ↔ PDF

| Obszar | PdfForge 29 | A | PDFCraftTool/pdfcraft | storytold/pdfcraft |
| --- | --- | --- | --- | --- |
| Zaznaczanie tekstu / zdjęć w widoku | ✅ | ✅ | ◐ (nie porównywano w działaniu) | ✅ (wg opisu) |
| Word → PDF | własny silnik (offline) albo Word / LibreOffice (EXE) | usługa / Office | LibreOffice WASM (ok. 150 MB, wymaga nagłówków COOP/COEP) | zainstalowany LibreOffice |
| PDF → Word | własny konwerter (płynne akapity) albo Word (EXE) | silnik własny | biblioteka pdf2docx w przeglądarce | wg projektu: częściowe |

Dziennik: v29 – kod z `pdfcraft` nie został skopiowany (PDFCraftTool: licencja AGPL; rozmiar silników nie pasuje do jednego pliku offline).
