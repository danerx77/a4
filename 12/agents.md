# agents.md – budowa programu PdfCraft

Dokument dla ludzi i agentów AI, którzy rozwijają projekt. Opisuje, jak program jest zbudowany, gdzie co leży i jakie
zasady trzeba zachować przy zmianach. Projekt jest **rozwijany, nie budowany od nowa** – nie usuwaj istniejących plików
(`uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`, `desktop/`, `README.md`).

## 1. Czym jest program

Lokalny (offline) edytor, organizer i drukarka plików PDF: React 19 + Vite 7 + Tailwind 4 + TypeScript (ścisły tryb,
`noUnusedLocals`). Działa w przeglądarce (`uruchom.bat`) i jako przenośny EXE (Electron, `buduj-exe.bat`).
Wynik `npm run build` to **jeden plik** `dist/index.html` (`vite-plugin-singlefile`).

Biblioteki: `pdfjs-dist` (wersja *legacy* – renderowanie i tekst), `pdf-lib` + `@pdf-lib/fontkit` (zapis PDF),
`node-forge` (podpisy PKCS#7, certyfikaty), `tesseract.js` (OCR), `lucide-react` (ikony), `@fontsource/*` (czcionki wbudowane).

## 2. Uruchamianie i budowanie

| Plik | Działanie |
| --- | --- |
| `uruchom.bat` | instaluje zależności (1. raz) i uruchamia Vite: http://localhost:5173 |
| `buduj-exe.bat` | `npm run build` + Electron Builder → `release\PdfCraft.exe` (przenośny) |
| `debuguj-exe.bat` | Electron z DevTools i logami w konsoli |
| `npm run build` | produkcyjny build (`tsc` nie jest w skrypcie – uruchamiaj `npx tsc --noEmit` ręcznie) |

Zawsze po zmianach: `npx tsc --noEmit` oraz `npm run build`.

## 3. Struktura katalogów

```
index.html              punkt wejścia Vite (tytuł, ikona)
src/main.tsx            montowanie Reacta
src/App.tsx             powłoka: paski, karty, widoki, okna dialogowe (zdarzenie `pdfcraft:dialog`)
src/store.tsx           globalny stan (dokumenty, strony, cofnij/ponów, zapis, otwieranie plików)
src/lib/                logika bez UI (patrz niżej)
src/components/         widoki i okna dialogowe
desktop/                powłoka Electron (main.cjs, preload.cjs, ikony, package.json)
```

### src/lib (logika)

| Plik | Odpowiedzialność |
| --- | --- |
| `types.ts` | modele: `DocState`, `PageItem`, `ImageEdit`, `Annot`, `HFSettings`, `HFPageRule` … |
| `pdf.ts` | ładowanie plików (`loadSource`), render stron (`renderPageTo`), miniatury, linie tekstu. Dla **podpisanych** plików tworzy dodatkową *kopię do wyświetlania* (`displayDoc`) bez oryginalnego wyglądu pól podpisu |
| `export.ts` | `buildPdf(doc)` – składa wynikowy PDF ze stron, edycji, obrazów, linków, komentarzy, znaku wodnego, nagłówka i stopki |
| `headerFooter.ts` | nagłówek / stopka: szablony `<<1>>` `<<N>>` `<<data>>` `<<plik>>`, style numeru, **reguły per strona** (`stampsFor`, `ruleBadges`) |
| `printEngine.ts` | plan wydruku (`planJob`), ustawienia (`PrintSettings`), reguły stron (`PageRule`), **kopie** (`effective`, `copyRef`, `defaultSource`), profile |
| `print.ts` | zakres stron, druk przez ukryty iframe |
| `printerAdapt.ts` | odczyt możliwości drukarki w EXE |
| `signing.ts` | tworzenie certyfikatów, podpisywanie (`signPdf`), **weryfikacja** (`scanSignatures` → `SigReport`), zaufane certyfikaty |
| `sigMarks.ts` | pozycje pól podpisu na stronach, hook `useDocSignatures` (przelicza status po zmianie zaufanych certyfikatów) |
| `stampPrefs.ts` | ustawienia wyglądu stempla podpisu (zapis w `localStorage`), formatowanie daty, dopasowanie tekstu |
| `tools.ts` | narzędzia z panelu „Wszystkie narzędzia”: eksport, tworzenie, kompresja, formularze, obrazy z canvas (stemple), OCR, ZIP |
| `samples.ts` | przykładowe PDF-y (m.in. „Umowa podpisana cyfrowo”, „Umowa zmieniona po podpisaniu”) |
| `pdfText.ts`, `textEdit.ts`, `textBridge.ts` | czcionki, edycja tekstu w PDF |
| `annotUtil.ts`, `annotExport.ts` | komentarze (notatki, zakreślenia, kształty, rysunki) i ich zapis do PDF |
| `layout.ts` | układ okna + **listy przycisków pasków** (`topbar`, `leftbar`, klucz `pdfcraft.layout.v2` w `localStorage`) |
| `commands.tsx` | **rejestr poleceń** (`COMMANDS`, kategorie jak w Adobe), `barMenu()` – menu „Pokaż narzędzia …”, `dialog()` / `viewAction()` – zdarzenia do okien i widoku |
| `menus.tsx`, `viewTool.ts`, `picker.ts`, `fileRead.ts` | menu stron, narzędzie widoku (w tym `dynzoom`), wybór plików |

### src/components (UI)

| Plik | Co robi |
| --- | --- |
| `MenuBar.tsx` | menu Plik/Edycja/Widok/…, panel **Wszystkie narzędzia** (`toolList`), typy `DialogId` |
| `ToolStrip.tsx`, `LeftToolbar.tsx`, `TabBar.tsx` | górny pasek (prawa strona = lista poleceń), lewy pasek (lista poleceń z podmenu), karty |
| `ToolbarDialog.tsx` | okno **Dostosuj pasek narzędzi** (górny i lewy pasek: katalog narzędzi, dodaj / separator / góra / dół / usuń, Zapisz / Anuluj / Domyślne) |
| `Menu.tsx` | wspólne menu kontekstowe: podmenu (hover), ptaszki, rząd ikon (`iconRow`), `keepOpen` |
| `ViewerView.tsx`, `PageFace.tsx` | widok ciągły, canvas stron, nakładki (`Stamps`, `EditsOverlay`, `SigMarkers`, `AnnotLayer`) |
| `OrganizeView.tsx`, `PageGrid.tsx`, `MergeView.tsx` | organizowanie stron i łączenie plików |
| `EditPanel.tsx`, `TextLayer.tsx`, `ObjectsLayer.tsx` | edycja PDF (tekst, obrazy, linki) |
| `CommentsPanel.tsx`, `CommentCard.tsx`, `AnnotLayer.tsx`, `AnnotToolbar.tsx` | komentarze jak w Adobe (sortowanie, filtry, odpowiedzi, status) |
| `PrintDialog.tsx`, `PrintPagesDialog.tsx`, `printUi.tsx` | Drukuj oraz **Wydruk strona po stronie** |
| `HFDialog.tsx`, `HFPagesDialog.tsx` | Nagłówek i stopka oraz **Numeracja strona po stronie** |
| `SignatureBar.tsx`, `SignaturesDialog.tsx` | pasek statusu podpisów, **stempel podpisu** (`StampView`, `StampStyleMenu`), panel podpisów |
| `ToolDialogs.tsx` | okna narzędzi: Eksportuj, Utwórz, Kompresuj, Wypełnij i podpisz, Dodaj stempel, OCR |
| `AppDialogs.tsx` | wspólny `Modal`, okna Połącz / Zapisz jako / Właściwości / Pomoc |

## 4. Kluczowe mechanizmy

### 4.1 Model dokumentu
`DocState` = lista `PageItem`. Strona wskazuje źródło (`src` → `PdfSource` w `pdf.ts`) i indeks, ma obrót użytkownika
oraz własne obiekty (`texts`, `images`, `links`, `annots`). Współrzędne obiektów: pt, przestrzeń wizualna strony przy
obrocie 0, początek w lewym górnym rogu. Każda zmiana idzie przez `store.commit` (cofnij/ponów). Plik powstaje dopiero
w `buildPdf`. **Stempel, podpis wpisany/odręczny i tekst z „Wypełnij i podpisz” są obrazami (`ImageEdit`)** – można je
przesuwać w trybie „Edytuj plik PDF”.

### 4.2 Wydruk strona po stronie – kopie
* `PageRule.copies` – ile kopii strony; `PageRule.perCopy[k]` – nadpisania kopii *k*.
* `CopyRule.sameAs = N` (lub starsze `same1`) – kopia *k* drukuje się **jak kopia N** (N < k). Łańcuch jest
  rozwiązywany w `effective()` (kopia 4 → jak 3 → jak 2 …); zabezpieczenie przed pętlą: N musi być mniejsze od k.
* `PrintSettings.copyDefaults[k]` – domyślne dla całego dokumentu (kolor, dwustronność); też z `sameAs`.
  Brak wpisu = „jak kopia 1”. `defaultSource()` zwraca kopię, która faktycznie trzyma wartości.
* UI: `SourcePicker` (`printUi.tsx`) – „Własne ustawienia” albo „Jak kopia N” (lista + strzałki ▲▼);
  nad siatką stron strzałki ▲▼ przełączają aktywną kopię.
* `planJob` buduje osobny arkusz dla każdej kopii (`buildSheet(..., copy)`), więc kopie 2, 3, 4… mogą mieć inny kolor,
  papier, skalę i dwustronność.

### 4.3 Nagłówek, stopka i numeracja strona po stronie
`HFSettings.pageRules[pozycja strony]` (`HFPageRule`): `hide`, `show` (wymuś poza zakresem), `number` (własny numer),
`numStyle`, `fmt` (własny szablon), `zone`/`align` (położenie), `size`, `color`. `stampsFor()` stosuje regułę
(przenosi/zastępuje pola z `<<1>>`), a `Stamps` (podgląd) i `export.ts` (zapis) rysują `size`/`color` per element.
Okno `HFPagesDialog` ma tę samą ideę co wydruk strona po stronie: siatka stron, zaznaczanie (Ctrl/Shift/zakres),
panel ustawień po prawej. Reguły nie trafiają do zapisanych ustawień (presetów) – dotyczą konkretnego dokumentu.
Reguły są przypisane do **pozycji** strony – po zmianie kolejności stron trzeba je sprawdzić.

### 4.4 Podpisy cyfrowe – status i stempel
1. `scanSignatures(bytes, trusted)` czyta `/ByteRange`, sprawdza skrót (integralność), zmiany po podpisaniu, łańcuch
   certyfikatów i zaufanie → `SigReport.status`: `valid` (zielony ptaszek), `unknown` (żółty znak „?” – kryptografia
   poprawna, ale certyfikat niezaufany), `invalid` (czerwone ✗ – dokument zmieniony / podpis uszkodzony).
2. „Dodaj do zaufanych” zapisuje certyfikat (`addTrusted`) i emituje zdarzenie; `useTrusted()` odświeża hook
   `useDocSignatures`, więc „?” zmienia się na ✓ natychmiast. Zaufanie **nigdy** nie naprawia uszkodzonego podpisu.
3. **Wyświetlanie**: dla plików z `/ByteRange` `loadSource` tworzy `displayDoc` – kopię, w której pola podpisu nie mają
   `/AP` (i mają flagę Hidden). Widok (`PageCanvas hideSig`) renderuje tę kopię, więc oryginalny wygląd (np. „Signature
   Not Verified”, „?”) **nie prześwituje** pod naszym stempelem. Oryginalne bajty i podpis są nietknięte (jak w Adobe i
   PdfCraft-Rust, gdzie wyświetlana jest osobna kopia ze zmienionymi warstwami statusu).
4. `StampView` rysuje stempel z danych podpisu: nagłówek („Podpis jest prawidłowy…”), ikonę, tekst „Dokument podpisany
   przez … / Powód / Lokalizacja / Data” – tekst i wygląd zmieniają się razem ze statusem.
5. **Wybór wyglądu** (`StampStyleMenu`, przycisk „Wygląd stempla” na pasku podpisów), zapamiętywany w `localStorage`:
   * ramka: **z ramką** (tło + obrys + plakietka) / **bez ramki**,
   * ikona: **Jak Adobe** (smukły zielony ptaszek / czerwone X / żółte „?” – wszystko z cienkim czarnym obrysem i twardym cieniem, jak w Adobe Reader; patrz sekcja 9) / **Pierścień** (koło z ptaszkiem,
     trójkąt ostrzegawczy, koło z X),
   * przełączniki: nagłówek, dane podpisującego, plakietka w rogu.

### 4.5 Narzędzia (Wszystkie narzędzia)
`MenuBar.toolList` → `onDialog("tool-…")` → `App.tsx` renderuje `ToolDialog` (`ToolDialogs.tsx`).

| Narzędzie | Co robi | Logika |
| --- | --- | --- |
| Eksportuj plik PDF | PDF (całość/wybrane strony), PNG/JPEG (ZIP dla wielu stron), TXT | `renderPagesToImages`, `extractText`, `extractPages`, `makeZip` |
| Utwórz plik PDF | pusty dokument, z obrazów, z tekstu (polskie znaki) | `createBlankPdf`, `createFromImages`, `createFromText` |
| Kompresuj plik PDF | optymalizacja struktury lub strony → JPEG (150/100 dpi); pokazuje rozmiar przed/po | `compressPdf` |
| Wypełnij i podpisz | pola formularza AcroForm, tekst, data, ✔/✘, podpis wpisany i odręczny; „Podpisz certyfikatem…” | `listFormFields`, `fillFormFields`, `renderTextImage` |
| Dodaj stempel | gotowe stemple (ZATWIERDZONO, POUFNE…) i własny tekst; kolor, obrót, ramka, data, wybór stron i miejsca | `STAMPS`, `renderTextImage` |
| Skanuj i wykonaj OCR | niewidoczna warstwa tekstu (przeszukiwalny PDF); wynik w nowej karcie | `ocrPdf` (tesseract.js; dane języka pobierane raz z internetu) |

Wyniki narzędzi, które zmieniają bajty (kompresja, formularz, OCR, tworzenie), otwierają się jako **nowa karta** –
bieżący dokument zostaje bez zmian.

### 4.6 Komentarze
Panel komentarzy (`CommentsPanel`): sortowanie (strona/data/autor/typ), filtry (typ, autor, status), rozwijanie
wszystkich, odpowiedzi, „rozwiązany”, usuwanie rozwiązanych, eksport do TXT, wyszukiwanie.

## 5. Zasady dla zmian

1. Rozwijaj istniejące pliki; nie przepisuj projektu od zera. Zachowaj pliki `.bat` i `desktop/`.
2. Komunikaty UI po polsku.
3. Nie modyfikuj bajtów podpisanych dokumentów – wszystko, co dotyczy wyglądu podpisu, dzieje się w kopii do
   wyświetlania i w nakładce UI.
4. Nowe okno dialogowe: dodaj id do `DialogId` (`MenuBar.tsx`), obsłuż w `App.tsx`, dopisz wpis w `toolList` lub menu.
5. Po zmianach: `npx tsc --noEmit`, `npm run build`, test ręczny (`uruchom.bat`), aktualizacja `README.md` i tego pliku.

## 6. Znane ograniczenia / pomysły
* Stempel statusu podpisu jest rysowany na ekranie; wydruk przechodzi przez `buildPdf` (bez nakładki statusu).
* OCR wymaga internetu przy pierwszym użyciu danego języka.
* Kompresja „średnia/maksymalna” zamienia strony na obrazy (tekst przestaje być zaznaczalny).
* Pola formularza działają dla dokumentów pochodzących z jednego pliku PDF.

## 7. Zmiany – wersja 9.1 (opis dla kolejnych agentów)

* **Nagłówek i stopka** – okno otwiera się domyślnie w widoku „Góra i dół” (`HFDialog`, `viewMode = "edges"`).
* **Numeracja strona po stronie** (`HFPagesDialog`, `HFPageRule`): oprócz numeru, stylu, formatu, położenia, rozmiaru i koloru
  dochodzą **marginesy numeru** (`marginV` od góry/dołu, `marginH` od boków, w calach), **czcionka**, **pogrubienie**,
  **podkreślenie** i **przezroczystość**. `ruleLook()` w `headerFooter.ts` kopiuje je do każdego `StampItem`; `Stamps`
  (podgląd) i `export.ts` (zapis, osobny `FontSet` na parę czcionka+grubość) je rysują.
* **Stempel podpisu** (`StampView`): układ liczony jest **raz w jednostkach pola (pt)** i skalowany przez CSS `transform: scale()`,
  więc przy powiększaniu tekst się nie zawija inaczej, a ptaszek nie zmienia proporcji. Ptaszek jest większy (wypełnia pole
  jak w Adobe). `fitText` mierzy tekst przy stałym rozmiarze referencyjnym (działa także dla bardzo małych pól na mapach).
* **Duże pliki / mapy / rysunki DWG→PDF** (`pdf.ts`, `PageFace.tsx`): `PageCanvas` rysuje całą stronę tylko wtedy, gdy mieści się
  w limicie canvasa (`MAX_SIDE`/`MAX_AREA`). Większe strony i duże powiększenia: tania podstawa o niskiej rozdzielczości +
  **ostry kafel widocznego fragmentu** (`renderRegionTo`, pdf.js `transform`), odświeżany przy przewijaniu. Zoom do 3200 %
  (`MAX_Z`, ograniczony dynamicznie, by element nie przekroczył ~8 mln px). pdf.js otwiera pliki z `useSystemFonts`.
* **Komentarze jak w Adobe**: ikona komentarza (dymek) ma stały rozmiar na ekranie niezależnie od zoomu; okienko komentarza
  (`CommentCard`: awatar, autor, godzina, „⋯”, „Odpowiedz”); panel (`CommentsPanel`): „Komentarze: N”, pole **Dodaj komentarz**
  (notatka na bieżącej stronie), grupy „Strona N” zwijane, wyszukiwarka i filtry pod ikonami, klik w komentarz przewija do niego;
  pinezka „zachowaj narzędzie zaznaczone” (`getPin`). Domyślny kolor komentarzy: fioletowy.
* **Lupa i Zdjęcie** (`ViewTools.tsx`, `viewTool.ts`, lewy pasek): *Lupa* – pływające okno z ostrym (wektorowym) renderem obszaru
  zaznaczonego czerwoną ramką; **kółko myszy nad ramką (lub oknem lupy) zmienia powiększenie** 50–4000 %, ramkę można przeciągać,
  okno można przesuwać i zmieniać jego rozmiar. *Zdjęcie* – przeciągnij prostokąt (samo kliknięcie = cała strona), obraz PNG
  trafia do schowka, a karta podglądu pozwala zapisać plik. Dawna „lupa kliknij-aby-powiększyć” nazywa się teraz „Powiększanie”.
* Struktura repozytorium (od wersji 10.1): **projekt leży płasko w jednym folderze** (jak w wersji 9) – `package.json`, `src/`,
  `desktop/`, `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat` są w tym samym katalogu. Nie dokładaj tu szkieletu Next.js ani
  `postcss.config.*`.

## 8. Zmiany – wersja 10.1

* **Naprawa uruchamiania** (`Cannot find module '@tailwindcss/postcss'`): w repozytorium obok folderu `pdfcraft/` leżał szkielet
  Next.js z `postcss.config.mjs`. Vite szukał konfiguracji PostCSS w folderach nadrzędnych i ją ładował. Teraz projekt jest płaski,
  a `vite.config.ts` ma `css.postcss = { plugins: [] }` – Vite nigdy nie sięga po obcy `postcss.config.*` (Tailwind działa przez
  `@tailwindcss/vite`).
* `desktop/build/icon.ico` i `icon.png` przywrócone (bez nich `buduj-exe.bat` nie zbudowałby EXE).
* **Wydruk strona po stronie** (`PrintPagesDialog`): przełącznik „Jednakowe / Osobno” otwiera się **od razu na „Osobno”**, gdy kopie
  strony drukują się inaczej – także wtedy, gdy różnica wynika tylko z ustawień z górnego paska („Domyślnie dla całego dokumentu –
  kopia 2”, własny kolor / dwustronność). Funkcja `copiesDiffer()` porównuje `effective()` kopii 1…N; efekt reaguje też na zmianę
  `copyDefaults`. Podpowiedzi „ustawienia ogólne / Domyślnie” dla kopii k ≥ 2 pokazują teraz wartości **tej kopii** (etykieta
  „domyślne kopii k”), a nie kopii 1.

## 9. Zmiany – wersja 11 (stempel jak w Adobe, paski do dostosowania, menu kontekstowe, dynamiczne powiększanie)

Przegląd obecnej budowy: projekt to jedna aplikacja Vite (bez Next.js), logika w `src/lib`, widoki w `src/components`, powłoka Electron w `desktop/`;
pliki `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat` są nietknięte. Zrzuty wzorców leżą w `zrzuty/` (`addobe/` – Adobe, `cyfrowy/` – podpisy).

### 9.1 Stempel podpisu cyfrowego (`SignatureBar.tsx → StampView`)
Różnice względem Adobe, które poprawiono (wg `zrzuty/cyfrowy`):
* **Ikona jest mniejsza i chudsza** – ptaszek `TICK` ma ok. 0,74 wysokości pola (wcześniej 1,04) i wąskie ramiona; cień to twardy czarny odsunięty kontur
  (`SH = 3.6`), a nie rozmyty. Wszystko jest rysowane ścieżkami SVG (bez czcionek), więc wygląda tak samo na każdym komputerze.
* **Kolejność warstw jak w Adobe:** ikona → tekst podpisującego → nagłówek. Tekst leży *przed* ikoną (wcześniej ikona zasłaniała tekst).
* **Nagłówek** („Podpis jest prawidłowy / Poprawność podpisu jest nieznana / Podpis jest nieprawidłowy”) pokazuje się zawsze, gdy opcja jest włączona
  (wcześniej znikał w polach niższych niż 22 pt lub węższych niż 60 pt). Rozmiar liczony tak, by się mieścił w jednej linii (`W / (znaki × 0,56)`).
* Żółte „?” w stylu Adobe to znak zapytania z obrysem (nie koło) – wcześniej dolna część koła była ucięta przez przesunięcie ikony.
* Styl **Pierścień** (zrzuty `program 2`): koło z ptaszkiem / trójkąt ostrzegawczy / koło z X, ikona pod tekstem, mieści się całkowicie w polu.
* Plakietka w rogu jest teraz w **prawym górnym rogu** (nie zasłania początku wierszy „Lokalizacja”, „Data”).

### 9.2 Paski narzędzi do dostosowania (jak „Szybkie narzędzia” / „Dostosuj pasek narzędzi” w Adobe)
* `lib/commands.tsx` – **rejestr poleceń** (`Cmd`: `id`, `label`, `cat`, `icon`, `run`, `disabled`, `active`, `sub`, `menuOnClick`). Kategorie: Plik, Edycja,
  Nawigacja strony, Wyświetlanie strony, Zaznacz i powiększ, Dodaj komentarze, Edytuj plik PDF, Organizuj strony, Eksportuj i przekształcaj,
  Wypełnij i podpisz, Użyj certyfikatu. **Nowe polecenie = jeden wpis w `COMMANDS`** – od razu pojawia się w katalogu i w menu „Pokaż narzędzia …”.
* Górny pasek (prawa strona: Komentarz, Edytuj PDF, Nagłówek i stopka, Drukuj, niebieski Zapisz) i lewy pasek boczny są **listami id** w `layout.ts`
  (`topbar`, `leftbar`; `"|"` = separator). Stałe przyciski górnego paska (przełącznik widoku, Otwórz, Cofnij, narzędzia stron) nadal ukrywa się przez `hidden`.
* **Prawy przycisk** na pasku → menu „Pokaż narzędzia Plik / Edycja / Nawigacja strony / Wyświetlanie strony / Zaznacz i powiększ / …” z ptaszkami
  (kliknięcie dodaje lub usuwa), „Pokaż / Resetuj wszystkie narzędzia …”, „Konfiguruj Szybkie narzędzia…”, „Ukryj…”, Pasek menu (F9), Pasek narzędzi (F8),
  Lewy pasek (F7), **Wyzeruj paski narzędziowe (Alt+F8)**. To samo menu działa na górnym pasku, na pasku z numerem strony i zoomem oraz na lewym pasku.
* Niebieski przycisk **„…”** (górny i lewy pasek): Dostosuj / Zresetuj pasek narzędzi. Okno `ToolbarDialog.tsx` zapisuje dopiero po „Zapisz”.
* Lewy pasek: trójkąt w rogu przycisku otwiera narzędzia pokrewne (Zaznaczanie ▸ Rączka, Powiększanie, Dynamiczne powiększanie, Lupa, Zdjęcie;
  Komentarz ▸ Podświetlenie, Podkreślenie, Przekreślenie, Prostokąt, Okrąg, Wiersz, Strzałka, Rysuj, Stemple; Podpis; Zapisz ▸ Zapisz jako).
  Aktywne narzędzie jest niebieskie jak w Adobe.

### 9.3 Powiększanie
* **Dynamiczne powiększanie** (`ViewTool "dynzoom"`, lewy pasek / menu Widok / menu kontekstowe): przytrzymaj przycisk myszy i przeciągnij **w dół = przybliż, w górę = oddal**,
  punkt pod kursorem zostaje na miejscu. Do tego: **suwak powiększenia** (10–800 %, skala logarytmiczna) na pasku widoku, Ctrl + kółko, Ctrl +/−, Ctrl+0/1/2,
  zoom do 3200 % (kafle ostrości, patrz 7).
* `viewAction("zoomIn" | "zoomOut" | "fit" | "page" | "actual" | "first" | "prev" | "next" | "last" | "thumbs" | "comments")` – zdarzenie `pdfcraft:view`
  obsługiwane w `ViewerView`; dzięki temu każde polecenie z paska może sterować widokiem.

### 9.4 Menu kontekstowe (prawy przycisk myszy)
* **Dokument** (`ViewerView.onDocContext`, wzorzec ze zrzutów Adobe): rząd ikon (obróć, drukuj, zaznaczanie, rączka, dynamiczny zoom), Kopiuj, Wklej, Dodaj komentarz,
  Zrób migawkę, Edytuj ten plik PDF, Dodaj tekst, Dodaj obraz, Usuń stronę, Eksportuj ten plik PDF, Obróć stronę, Właściwości dokumentu.
  Gdy aktywne jest narzędzie komentarzy / edycji, działa ich własne zachowanie.
* **Prawy panel boczny** (`onRailContext`): Komentarz, Strony (włącz/wyłącz), Podpisy, „Zresetuj panele boczne”; pozostałe panele Adobe są wyszarzone („wkrótce”).
* Menu **Plik** uzupełniono o „Zapisz jako inny” (mniejszy plik, zoptymalizowany, obrazy, tekst), a **Widok** o powiększanie, dopasowanie i pełny ekran.

### 9.5 Lista: co jest, a czego brakuje względem Adobe (na podstawie `zrzuty/addobe`)

**Jest (działa):** Zapisz / Zapisz jako / Otwórz / URL / Nowy PDF / Połącz pliki / Właściwości / Drukuj (rozbudowany); Cofnij, Ponów; nawigacja po stronach
(pierwsza, poprzednia, następna, ostatnia, numer strony); Powiększ, Zmniejsz, poziom powiększenia, dopasuj do szerokości / strony, rzeczywisty rozmiar,
**dynamiczne powiększanie**, suwak, lupa, zdjęcie; Zaznaczanie, Rączka; komentarze (notatka, podświetlenie, podkreślenie, przekreślenie, prostokąt, okrąg, wiersz,
strzałka, rysuj, stemple) z panelem komentarzy; edycja PDF (tekst, obraz, łącze), nagłówek i stopka, numeracja Batesa-podobna (strona po stronie), znak wodny;
organizowanie stron (usuń, obróć, wstaw pustą, wyodrębnij, duplikuj, kopiuj do pliku); eksport (PDF / PNG / JPEG / TXT), utwórz PDF (obrazy, tekst), kompresja,
OCR, Wypełnij i podpisz, Dodaj stempel; podpis cyfrowy, weryfikacja podpisów, certyfikaty, zaufane certyfikaty; panele: miniatury, komentarze, podpisy;
paski: menu (F9), narzędzi (F8), lewy (F7), reset (Alt+F8), dostosowanie, menu kontekstowe.

**Brakuje (do dodania w kolejnych wersjach):**
1. *Plik / Edycja:* Wytnij, Sprawdzanie pisowni, Znajdź (Ctrl+F) i Wyszukiwanie zaawansowane, „Znajdź tekst lub narzędzia”, Wklej ze schowka jako polecenie,
   Przywróć (ostatnio zapisaną wersję), Zapisz w chmurze, Udostępnij, Oznacz gwiazdką, Wyślij e-mailem, Otwórz ostatnio używane narzędzia, Pasek właściwości (Ctrl+E).
2. *Nawigacja / widok:* Poprzedni / Następny widok, tryby: pojedyncza strona, dwie strony, dwie strony – układ ciągły, włącz przewijanie, tryb odczytu,
   grubości linii, obrót **widoku** (dziś obracamy stronę), ramka zaznaczenia powiększenia, panorama i powiększenie, powiększ do poziomu strony.
3. *Komentarze:* Zastąp zaznaczony tekst, Wstaw tekst, Dodaj komentarz tekstowy (pole), Dołącz plik, Nagraj dźwięk, Dymek tekstowy, Wielokąt, Chmurka,
   Połączone linie, Paleta stempli (dziś okno „Dodaj stempel”), Gumka, „Utrzymaj narzędzie wybrane” / kolor / grubość na lewym pasku (są w pasku komentarzy).
4. *Wypełnij i podpisz jako narzędzia lewego paska:* Wpisz tekst, Krzyżyk, Symbol zaznaczenia, Punkt, Narysuj okrąg, Przekreśl, **Podpisz się / Dodaj inicjały**
   (dziś w oknie „Wypełnij i podpisz”).
5. *Edytuj PDF:* Przycisk, Film, Dźwięk, Multimedia 3D, Pole artykułu, Tło, Kadruj stronę, Numeracja Batesa jako osobne narzędzie, Zakładki (Dodaj zakładkę + panel).
6. *Organizuj strony:* Zastąp, Podziel, Pola strony, Przejścia stron, Szablony stron, Etykiety stron.
7. *Eksport / konwersja:* Word, Excel, PowerPoint, HTML, RTF, XML, PostScript, EPS, „Eksportuj wszystkie obrazy”.
8. *Formularze:* tworzenie pól (tekst, data, obraz, pole wyboru, przycisk opcji, lista, rozwijana), Edytuj formularz, Śledź formularze, Rozpowszechnij.
9. *Ochrona:* hasło / szyfrowanie, ograniczanie edycji, Usuń ukryte informacje, Oczyść dokument, Redagowanie (zaczernianie), Zastosuj standardy PDF/A, /X, /E,
   Przygotuj na dostępność, znaczniki, certyfikowanie, znacznik czasowy, „Zatwierdź wszystkie podpisy”, „Zobacz podpisaną wersję”, porównanie wersji.
10. *Inne narzędzia:* Porównaj pliki, Wyślij do komentowania / Śledź komentarze, Kreator operacji, Podgląd wyjściowy / Inspekcja wstępna (druk), Rich Media, JavaScript,
    Indeks wyszukiwania, Narzędzia pomiarowe (Wymiarowanie), Portfolio PDF.
11. *Panele boczne:* Zakładki, Artykuły, Drzewo modelu, Kolejność, Miejsca docelowe, Warstwy, Załączniki, Zawartość, Znaczniki dostępności.
12. *Interfejs:* pasek z numerem strony i powiększeniem (drugi rząd) nie jest jeszcze w pełni oparty na rejestrze poleceń (menu „Pokaż narzędzia …” steruje górnym paskiem);
    menu „hamburger” (nowy Acrobat) i przycisk „Utwórz” obok kart.

### 9.6 Zasady przy dodawaniu poleceń
1. Dodaj wpis do `COMMANDS` (`lib/commands.tsx`) – `run` ma używać `store`, `dialog(id)` albo `viewAction(…)`.
2. Nowe okno: id w `DialogId` + obsługa w `App.tsx` (`pdfcraft:dialog`). Nowe działanie widoku: gałąź w efekcie `pdfcraft:view` w `ViewerView`.
3. Domyślne ułożenie pasków zmieniasz w `DEFAULT_TOPBAR` / `DEFAULT_LEFTBAR` (`layout.ts`); przy zmianie formatu podbij klucz `KEY` (`pdfcraft.layout.vN`).
4. Test dymny (bez przeglądarki użytkownika): `npm run build`, potem otwórz `dist/index.html`; w konsoli nie może być błędów.
