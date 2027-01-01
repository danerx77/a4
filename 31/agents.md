# 🤖 INSTRUKCJA DLA AGENTA AI (czytaj najpierw)

> **NAZWA PROJEKTU I WERSJE (polecenie stałe).** Program nazywa się **PdfForge**. Folder / paczka projektu ma nazwę **`PdfForge<N>`** (obecnie **`PdfForge30`**; poprzednia: `PdfForge29`),
> a każda kolejna wersja dostaje **kolejny numer** (`PdfForge25`, `PdfForge26`…). NIE używaj długich nazw typu `complete-project-and-feature-updates` – w wersji 19 taka nazwa
> (ścieżka > 260 znaków w Windows) psuła pobieranie, `npm install` i budowanie EXE. Numer wersji trzymaj spójnie: `package.json` → `version` (`N.0.0`; obecnie `30.0.0`), `desktop/package.json` → `version`,
> nagłówki w `README.md`, `lista.md`, `porownanie.md` i sekcje w tym pliku. `scripts/preflight.mjs` wypisuje „PdfForge N” i ostrzega przed zbyt długą ścieżką.

> **Jesteś agentem AI, który kontynuuje ten projekt. DOKOŃCZ PROJEKT – wykorzystaj CAŁY istniejący kod i go ULEPSZAJ. NIE BUDUJ OD NOWA.**
>
> 1. Przejrzyj obecną budowę (sekcje 1–4 i 12 tego pliku), `lista.md` (co jest / czego brakuje względem A Reader i A Pro) i `porownanie.md`
>    (porównanie z A i z `storytold/pdfcraft`). Zacznij od pozycji ❌ w `lista.md` i sekcji „19.9 Do zrobienia” (najnowsza).
> 2. Rozwijaj istniejące pliki; nie przepisuj aplikacji, nie przenoś plików, nie zmieniaj struktury folderów (ramka niżej).
> 3. Pliki `.bat` (`uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`, `przygotuj-srodowisko.bat`) i folder `desktop/` MUSZĄ zostać. EXE ma zawsze używać
>    **jednej, właściwej ikony** (`desktop/icon-master/`, sekcja 12.2) – nigdy domyślnej ikony Electrona ani żadnej innej.
> 4. **Po każdej zmianie:** `npx tsc --noEmit`, `npm run build` (→ jeden plik `dist/index.html`), potem **zaktualizuj ten plik (nową sekcję „Zmiany – wersja N” + „Do zrobienia” na końcu),
>    `README.md` oraz `lista.md` (zmień symbole ✅/◐/❌ i dopisz wpis w „Dzienniku zmian listy”).** Jeśli dodajesz porównanie – uzupełnij `porownanie.md`.
> 5. Komunikaty w interfejsie piszemy po polsku. Pytania do użytkownika zadawaj tylko w ostateczności – wybierz rozsądne rozwiązanie i opisz je tutaj.
> 6. Stan na koniec pracy zawsze zapisz na **końcu** tego pliku (sekcja „Stan i lista kontrolna – wersja N”).
> **★ ZASADA NR 1 (polecenie użytkownika, obowiązuje przy KAŻDEJ poprawce i zmianie, także drobnej):** po każdej poprawce / zmianie MUSISZ zaktualizować **cztery pliki**:
> **`lista.md`** (symbole ✅/◐/❌ + wpis w „Dzienniku zmian listy”), **`porownanie.md`** (tabela + dziennik), **`README.md`** (sekcja „Wersja N”) i **`agents.md`** (sekcja „Zmiany – wersja N” + „Stan i lista kontrolna” na KOŃCU pliku).
> Bez tego praca nie jest skończona. Przejrzyj najpierw obecną budowę (kod + te pliki), dopiero potem zmieniaj.
>
> **★ ZASADA NR 2 (nazwy firm):** w **programie** (kod, interfejs, komentarze, skrypty) nie używamy nazw firm konkurencyjnych czytników; w **plikach `.md`** piszemy je zawsze jako **A** (np. „A Reader”, „A Pro”); na **ekranie głównym** przełącznik wyglądu nazywa się **„Jak A”**.
> Jedyny wyjątek: techniczne identyfikatory wymagane przez format PDF/XMP i dopasowanie nazw w certyfikatach – są **składane z fragmentów** w `src/lib/vendorNames.ts` (i analogicznie w `scripts/build-trust.mjs`), więc w kodzie nie ma jawnego słowa. Nie dopisuj tych nazw wprost w nowym kodzie – użyj stałych z `vendorNames.ts`.
>
> 7. **POLECENIE STAŁE – dokumentacja musi być aktualna.** Po KAŻDEJ zmianie funkcji zaktualizuj wszystkie cztery pliki: **`lista.md`** (symbole ✅/◐/❌ + wpis w „Dzienniku zmian listy”),
>    **`porownanie.md`** (tabela + dziennik), **`README.md`** (sekcja „Wersja N”) i **`agents.md`** (nowa sekcja „Zmiany – wersja N” + „Stan i lista kontrolna” na końcu). Nie kończ pracy, dopóki te cztery pliki nie opisują
>    faktycznego stanu kodu. Jeśli jakiejś pozycji nie dało się zrobić – zostaw ją w „Do zrobienia” z powodem.

# agents.md – budowa programu PdfForge

> ## ⚠️ NAJWAŻNIEJSZA ZASADA – STRUKTURA FOLDERÓW (czytaj przed każdą zmianą)
>
> **Projekt MUSI leżeć płasko w JEDNYM folderze głównym – tak jak w `a4/12` – żeby dało się go zbudować (`uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`).**
> W jednym katalogu obok siebie są: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `uruchom.bat`,
> `buduj-exe.bat`, `debuguj-exe.bat`, `README.md`, `agents.md`.
>
> **ZABRONIONE:**
> * zagnieżdżanie projektu w podfolderze (np. `13/pdfforge/…`) – wersja 13 miała taki układ i **nie dawało się jej zbudować**,
> * dokładanie obok projektu szkieletu Next.js / innego frameworka (`next.config.ts`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`,
>   `src/app/`, `src/db/`, `public/pdfforge/`…) – Vite szukał wtedy cudzego `postcss.config.*` i budowanie kończyło się błędem
>   `Cannot find module '@tailwindcss/postcss'`,
> * przenoszenie / zmiana nazw `desktop/`, `src/`, plików `.bat`, usuwanie `desktop/build/icon.ico` i `icon.png`,
> * zmiana układu „na lepszy” bez wyraźnej prośby użytkownika.
>
> Nowe pliki dodawaj **wewnątrz** istniejących katalogów (`src/lib`, `src/components`, `desktop`, `scripts`). Wzorzec poprawnej struktury: `a4/12`.
> **Wersja 15 złamała tę zasadę ponownie** (wrócił szkielet Next.js: `next.config.ts`, `src/app`, `src/db`, `drizzle.config.json`, `postcss.config.mjs`, `eslint.config.mjs`, `public/preview`,
> `package.json` „nextjs-postgresql-template”, a z `desktop/` zniknął folder `build/` z ikoną – EXE dostał ikonę Electrona). Naprawiono w wersji 16 (sekcja 12.1) – nie dopuść do powtórki.
> **WYJĄTEK z wersji 19 – WYCOFANY w wersji 20** (powłoka Next.js została usunięta; szkielet w `package.json` / `tsconfig.json` też; środowisko agenta buduje samym Vite: `npm run build` = `vite build`). Opis historyczny: środowisko podglądu w chmurze wymaga powłoki Next.js (`next.config.ts`, `src/app/` z samym `route.ts` serwującym `dist/index.html` i `api/health`,
> `src/db/`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`, `.env`). To jest **tylko adapter podglądu** – aplikacja (Vite + Electron, pliki `.bat`, `desktop/`) leży płasko jak wcześniej,
> a `vite.config.ts` ma `css.postcss: { plugins: [] }`, więc Vite **nie** czyta cudzego `postcss.config.mjs` (przyczyna awarii z wersji 13/15). `buduj-exe.bat` wywołuje `npm run build:app` (tylko Vite).
> Jeśli w Windows cokolwiek się z tym gryzie: usuń powłokę (`next.config.ts`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`, `src/app`, `src/db`, `.env`) – aplikacja zbuduje się bez niej.
> **WYJĄTEK z wersji 24 – powłoka podglądu Next.js jest z powrotem (tylko adapter).** Środowisko podglądu w chmurze wymaga Next.js (`npm run build` = `next build`, `/api/health`), więc obok projektu leżą:
> `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `drizzle.config.json`, `.env`, `src/app/` (`layout.tsx`, `route.ts` serwujące `dist/index.html`, `api/health/route.ts`), `src/db/`.
> To NIE jest część aplikacji. Zabezpieczenia, żeby nie powtórzyć awarii z wersji 13 / 15: (1) `vite.config.ts` ma `css: { postcss: { plugins: [] } }` – Vite nie czyta `postcss.config.mjs`;
> (2) `tsconfig.json` obejmuje oba światy (`src`, `next-env.d.ts`, `.next/types`); (3) `package.json` ma `build:app` (= `vite build`) oraz `prebuild` (buduje `dist/index.html` przed `next build`);
> (4) `scripts/toolchain.mjs` instaluje do składowiska w systemie **odchudzony** `package.json` (bez `next`, `drizzle-*`, `pg`, `eslint*`, `postcss`) razem z `package-lock.json`;
> (5) pliki `.bat`, `desktop/`, `scripts/` nie zależą od powłoki. W Windows powłokę można skasować (`next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `drizzle.config.json`, `.env`, `src/app`, `src/db`) – aplikacja zbuduje się bez niej.
> **Zmiana w wersji 25:** `npm run build` to teraz zwykłe `vite build` (środowisko agenta jest szkieletem Vite, a `next build` bez pliku `.env` / `DATABASE_URL` kończy się błędem na `/api/health`). Wariant z powłoką: `npm run build:next`. Pliki powłoki leżą nadal obok, ale nie biorą udziału w `npm run build`.
> Rozwijaj istniejący projekt – **nie buduj go od nowa**.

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
| `przygotuj-srodowisko.bat` | **jednorazowo**: Node.js (winget), zależności aplikacji i Electrona w systemie (`%LOCALAPPDATA%\PdfForge\toolchain`), pamięć podręczna npm / Electron (`...\cache`) |
| `uruchom.bat` | podłącza zależności z systemu (instalacja tylko gdy zmieni się `package.json`) i uruchamia Vite: http://localhost:5173 |
| `buduj-exe.bat` | zależności → kontrola ikony → `vite build` → Electron Builder → `release\PdfForge.exe` (przenośny) |
| `debuguj-exe.bat` | Electron z DevTools i logami w konsoli |
| `npm run build` | produkcyjny build Vite → jeden plik `dist/index.html` (od v25 to samo co `build:app`; `tsc` nie jest w skrypcie – uruchamiaj `npm run typecheck` / `npx tsc --noEmit`). Powłoka podglądu Next.js: `npm run build:next` (= `vite build && next build`, wymaga `.env` z `DATABASE_URL`) |
| `npm run build:app` | to samo co `build` (używa tego `buduj-exe.bat`) |

Zawsze po zmianach: `npx tsc --noEmit` oraz `npm run build`.

## 3. Struktura katalogów

```
(folder główny = jedyny folder projektu, patrz ramka na początku pliku)
package.json, vite.config.ts, tsconfig.json, uruchom.bat, buduj-exe.bat, debuguj-exe.bat, README.md, agents.md
zrzut/ (lub zrzuty/)    zrzuty wzorców (A, podpisy) – tylko podgląd, nie wchodzą do budowy (w v15: zrzut/a, zrzut/1.txt = log budowy)
lista.md, porownanie.md listy funkcji i porównanie z A oraz storytold/pdfcraft (aktualizuj przy zmianach)
scripts/                check-icon.mjs (pilnuje ikony), toolchain.mjs + env.cmd (zależności w systemie), build-trust.mjs (lista zaufanych urzędów)
index.html              punkt wejścia Vite (tytuł, ikona)
src/main.tsx            montowanie Reacta
src/App.tsx             powłoka: paski, karty, widoki, okna dialogowe (zdarzenie `pdfforge:dialog`)
src/store.tsx           globalny stan (dokumenty, strony, cofnij/ponów, zapis, otwieranie plików)
src/lib/                logika bez UI (patrz niżej)
src/components/         widoki i okna dialogowe
desktop/                powłoka Electron (main.cjs, preload.cjs, afterPack.cjs, build/icon.*, icon-master/ = WZORZEC ikony, package.json)
```

### src/lib (logika)

| Plik | Odpowiedzialność |
| --- | --- |
| `types.ts` | modele: `DocState`, `PageItem`, `ImageEdit`, `Annot`, `HFSettings`, `HFPageRule` … |
| `pdf.ts` | ładowanie plików (`loadSource`), render stron (`renderPageTo`), miniatury, linie tekstu. Dla **podpisanych** plików tworzy dodatkową *kopię do wyświetlania* (`displayDoc`) bez oryginalnego wyglądu pól podpisu |
| `export.ts` | `buildPdf(doc)` – składa wynikowy PDF ze stron, edycji, obrazów, linków, komentarzy, znaku wodnego, nagłówka i stopki |
| `headerFooter.ts` | nagłówek / stopka: szablony `<<1>>` `<<N>>` `<<data>>` `<<plik>>`, style numeru, **reguły per strona** (`stampsFor`, `ruleBadges`) |
| `printEngine.ts` | plan wydruku (`planJob`), ustawienia (`PrintSettings`), reguły stron (`PageRule`), **kopie** (`effective`, `copyRef`, `defaultSource`), profile |
| `bookmarks.ts` | (v19) zakładki: odczyt z pliku (`loadFileOutline`), własne (`localStorage`), zapis do PDF (`writeOutline`, `collectOutline` – wołane z `buildPdf`) |
| `recentFiles.ts` | (v19) „Ostatnio otwierane”: trwała lista + miniatury, `useRecent`, `rememberRecent`, `resolveRecent` (EXE: IPC `readFile`) |
| `portfolio.ts` | (v19) Portfolio PDF: `buildPortfolio` (strona tytułowa + załączniki + `/Collection`) |
| `print.ts` | zakres stron, druk przez ukryty iframe |
| `printerProps.ts` | **Właściwości / Zaawansowane drukarki** (zapis per drukarka), `applyProps`, `postProcess` (znak wodny, negatyw, lustro, jasność, znaczniki), stała `PDF_PRINTER` |
| `pdfPrinter.ts` | **wirtualna drukarka „PdfForge PDF”**: presety, `sheetsToPdf`, `recodeSheet`, `deliverPdf` (EXE: zapis przez IPC, przeglądarka: pobranie) |
| `appIcon.ts` | ikona programu (base64, 64 px) do paska tytułowego |
| `sigCrypto.ts`, `sigKinds.ts`, `trustAnchors.ts`, `stampCanvas.ts` | (v15) ECDSA / RSA-PSS i certyfikaty EC, rodzaj i dostawca podpisu (PAdES, kwalifikowany), wbudowane zaufane urzędy (AATL / EUTL / TSL / Mozilla – `src/data/trustAnchors.json`), stempel na canvasie |
| `printerAdapt.ts` | odczyt możliwości drukarki w EXE |
| `signing.ts` | tworzenie certyfikatów, podpisywanie (`signPdf`), **weryfikacja** (`scanSignatures` → `SigReport`), zaufane certyfikaty |
| `sigMarks.ts` | pozycje pól podpisu na stronach, hook `useDocSignatures` (przelicza status po zmianie zaufanych certyfikatów) |
| `stampPrefs.ts` | ustawienia wyglądu stempla podpisu (zapis w `localStorage`), formatowanie daty, dopasowanie tekstu |
| `tools.ts` | narzędzia z panelu „Wszystkie narzędzia”: eksport, tworzenie, kompresja, formularze, obrazy z canvas (stemple), OCR, ZIP |
| `samples.ts` | przykładowe PDF-y (m.in. „Umowa podpisana cyfrowo”, „Umowa zmieniona po podpisaniu”) |
| `pdfText.ts`, `textEdit.ts`, `textBridge.ts` | czcionki, edycja tekstu w PDF |
| `annotUtil.ts`, `annotExport.ts` | komentarze (notatki, zakreślenia, kształty, rysunki) i ich zapis do PDF |
| `layout.ts` | układ okna + **listy przycisków pasków** (`topbar`, `leftbar`, klucz `pdfforge.layout.v2` w `localStorage`) |
| `commands.tsx` | **rejestr poleceń** (`COMMANDS`, kategorie jak w A), `barMenu()` – menu „Pokaż narzędzia …”, `dialog()` / `viewAction()` – zdarzenia do okien i widoku |
| `find.ts` | wyszukiwanie tekstu w całym dokumencie (`findInDoc` → `FindHit[]`, pozycje liczone z `getTextLines`) |
| `imgStamps.ts` | własne stemple ze zdjęć (localStorage) |
| `sigAppearance.ts` | rozpoznawanie rodzaju wyglądu podpisu (`classifyWidget`: std / custom / none) |
| `menus.tsx`, `viewTool.ts`, `picker.ts`, `fileRead.ts` | menu stron, narzędzie widoku (w tym `dynzoom`), wybór plików |

### src/components (UI)

| Plik | Co robi |
| --- | --- |
| `MenuBar.tsx` | menu Plik/Edycja/Widok/…, panel **Wszystkie narzędzia** (`toolList`), typy `DialogId` |
| `ToolStrip.tsx`, `LeftToolbar.tsx`, `TabBar.tsx` | górny pasek (prawa strona = lista poleceń), lewy pasek (lista poleceń z podmenu), karty |
| `BookmarksPanel.tsx`, `RecentList.tsx`, `PortfolioDialog.tsx`, `PrintSections.tsx` | (v19) panel zakładek (prawy pasek `ViewerView`), lista ostatnich plików (ekran główny i menu), okno Portfolio PDF, nagłówek sekcji okna Drukuj (`PSection`, `HiddenSectionsBar`) |
| `ToolbarDialog.tsx` | okno **Dostosuj pasek narzędzi** (górny i lewy pasek: katalog narzędzi, dodaj / separator / góra / dół / usuń, Zapisz / Anuluj / Domyślne) |
| `Menu.tsx` | wspólne menu kontekstowe: podmenu (hover), ptaszki, rząd ikon (`iconRow`), `keepOpen` |
| `FindBar.tsx` | pasek **Znajdź** (Ctrl+F) i nakładka `FindHighlights` z żółtymi trafieniami |
| `icons.tsx` | własne ikony (`DynZoomIcon` – lupa z + i −) |
| `ViewerView.tsx`, `PageFace.tsx` | widok ciągły, canvas stron, nakładki (`Stamps`, `EditsOverlay`, `SigMarkers`, `AnnotLayer`) |
| `OrganizeView.tsx`, `PageGrid.tsx`, `MergeView.tsx` | organizowanie stron i łączenie plików |
| `EditPanel.tsx`, `TextLayer.tsx`, `ObjectsLayer.tsx` | edycja PDF (tekst, obrazy, linki) |
| `CommentsPanel.tsx`, `CommentCard.tsx`, `AnnotLayer.tsx`, `AnnotToolbar.tsx` | komentarze jak w A (sortowanie, filtry, odpowiedzi, status) |
| `PrintDialog.tsx`, `PrintPagesDialog.tsx`, `printUi.tsx` | Drukuj oraz **Wydruk strona po stronie** |
| `PrinterDialogs.tsx` | okna **Właściwości** (zakładki Ustawienia / Układ / Jakość / Znak wodny / O… + „Ustawienia PdfForge PDF”) i **Zaawansowane**, okno edycji ustawień PDF |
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
3. **Wyświetlanie** (od v12 tylko dla podpisów typu „A ze znakiem ?” – patrz sekcja 10.1): dla plików z `/ByteRange` `loadSource` tworzy `displayDoc` – kopię, w której pola podpisu *tego typu* nie mają
   `/AP` (i mają flagę Hidden). Pozostałe podpisy (własna grafika) zostają nietknięte. Widok (`PageCanvas hideSig`) renderuje tę kopię, więc oryginalny wygląd (np. „Signature
   Not Verified”, „?”) **nie prześwituje** pod naszym stempelem. Oryginalne bajty i podpis są nietknięte (jak w A i
   PdfForge-Rust, gdzie wyświetlana jest osobna kopia ze zmienionymi warstwami statusu).
4. `StampView` rysuje stempel z danych podpisu: nagłówek („Podpis jest prawidłowy…”), ikonę, tekst „Dokument podpisany
   przez … / Powód / Lokalizacja / Data” – tekst i wygląd zmieniają się razem ze statusem.
5. **Wybór wyglądu** (`StampStyleMenu`, przycisk „Wygląd stempla” na pasku podpisów), zapamiętywany w `localStorage`:
   * ramka: **z ramką** (tło + obrys + plakietka) / **bez ramki**,
   * ikona: **Jak A** (smukły zielony ptaszek / czerwone X / żółte „?” – wszystko z cienkim czarnym obrysem i twardym cieniem, jak w A Reader; patrz sekcja 9) / **Pierścień** (koło z ptaszkiem,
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
5. Po zmianach: `npx tsc --noEmit`, `npm run build:app` (w chmurze `npm run build`), test ręczny (`uruchom.bat`), aktualizacja **wszystkich czterech**: `README.md`, `lista.md`, `porownanie.md` i tego pliku (patrz polecenie stałe nr 7 na początku).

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
  jak w A). `fitText` mierzy tekst przy stałym rozmiarze referencyjnym (działa także dla bardzo małych pól na mapach).
* **Duże pliki / mapy / rysunki DWG→PDF** (`pdf.ts`, `PageFace.tsx`): `PageCanvas` rysuje całą stronę tylko wtedy, gdy mieści się
  w limicie canvasa (`MAX_SIDE`/`MAX_AREA`). Większe strony i duże powiększenia: tania podstawa o niskiej rozdzielczości +
  **ostry kafel widocznego fragmentu** (`renderRegionTo`, pdf.js `transform`), odświeżany przy przewijaniu. Zoom do 3200 %
  (`MAX_Z`, ograniczony dynamicznie, by element nie przekroczył ~8 mln px). pdf.js otwiera pliki z `useSystemFonts`.
* **Komentarze jak w A**: ikona komentarza (dymek) ma stały rozmiar na ekranie niezależnie od zoomu; okienko komentarza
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

* **Naprawa uruchamiania** (`Cannot find module '@tailwindcss/postcss'`): w repozytorium obok folderu `pdfforge/` leżał szkielet
  Next.js z `postcss.config.mjs`. Vite szukał konfiguracji PostCSS w folderach nadrzędnych i ją ładował. Teraz projekt jest płaski,
  a `vite.config.ts` ma `css.postcss = { plugins: [] }` – Vite nigdy nie sięga po obcy `postcss.config.*` (Tailwind działa przez
  `@tailwindcss/vite`).
* `desktop/build/icon.ico` i `icon.png` przywrócone (bez nich `buduj-exe.bat` nie zbudowałby EXE).
* **Wydruk strona po stronie** (`PrintPagesDialog`): przełącznik „Jednakowe / Osobno” otwiera się **od razu na „Osobno”**, gdy kopie
  strony drukują się inaczej – także wtedy, gdy różnica wynika tylko z ustawień z górnego paska („Domyślnie dla całego dokumentu –
  kopia 2”, własny kolor / dwustronność). Funkcja `copiesDiffer()` porównuje `effective()` kopii 1…N; efekt reaguje też na zmianę
  `copyDefaults`. Podpowiedzi „ustawienia ogólne / Domyślnie” dla kopii k ≥ 2 pokazują teraz wartości **tej kopii** (etykieta
  „domyślne kopii k”), a nie kopii 1.

## 9. Zmiany – wersja 11 (stempel jak w A, paski do dostosowania, menu kontekstowe, dynamiczne powiększanie)

Przegląd obecnej budowy: projekt to jedna aplikacja Vite (bez Next.js), logika w `src/lib`, widoki w `src/components`, powłoka Electron w `desktop/`;
pliki `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat` są nietknięte. Zrzuty wzorców leżą w `zrzuty/` (`addobe/` – A, `cyfrowy/` – podpisy).

### 9.1 Stempel podpisu cyfrowego (`SignatureBar.tsx → StampView`)
Różnice względem A, które poprawiono (wg `zrzuty/cyfrowy`):
* **Ikona jest mniejsza i chudsza** – ptaszek `TICK` ma ok. 0,74 wysokości pola (wcześniej 1,04) i wąskie ramiona; cień to twardy czarny odsunięty kontur
  (`SH = 3.6`), a nie rozmyty. Wszystko jest rysowane ścieżkami SVG (bez czcionek), więc wygląda tak samo na każdym komputerze.
* **Kolejność warstw jak w A:** ikona → tekst podpisującego → nagłówek. Tekst leży *przed* ikoną (wcześniej ikona zasłaniała tekst).
* **Nagłówek** („Podpis jest prawidłowy / Poprawność podpisu jest nieznana / Podpis jest nieprawidłowy”) pokazuje się zawsze, gdy opcja jest włączona
  (wcześniej znikał w polach niższych niż 22 pt lub węższych niż 60 pt). Rozmiar liczony tak, by się mieścił w jednej linii (`W / (znaki × 0,56)`).
* Żółte „?” w stylu A to znak zapytania z obrysem (nie koło) – wcześniej dolna część koła była ucięta przez przesunięcie ikony.
* Styl **Pierścień** (zrzuty `program 2`): koło z ptaszkiem / trójkąt ostrzegawczy / koło z X, ikona pod tekstem, mieści się całkowicie w polu.
* Plakietka w rogu jest teraz w **prawym górnym rogu** (nie zasłania początku wierszy „Lokalizacja”, „Data”).

### 9.2 Paski narzędzi do dostosowania (jak „Szybkie narzędzia” / „Dostosuj pasek narzędzi” w A)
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
  Aktywne narzędzie jest niebieskie.

### 9.3 Powiększanie
* **Dynamiczne powiększanie** (`ViewTool "dynzoom"`, lewy pasek / menu Widok / menu kontekstowe): przytrzymaj przycisk myszy i przeciągnij **w dół = przybliż, w górę = oddal**,
  punkt pod kursorem zostaje na miejscu. Do tego: **suwak powiększenia** (10–800 %, skala logarytmiczna) na pasku widoku, Ctrl + kółko, Ctrl +/−, Ctrl+0/1/2,
  zoom do 3200 % (kafle ostrości, patrz 7). Kursor narzędzia: patrz 11.2.
* `viewAction("zoomIn" | "zoomOut" | "fit" | "page" | "actual" | "first" | "prev" | "next" | "last" | "thumbs" | "comments")` – zdarzenie `pdfforge:view`
  obsługiwane w `ViewerView`; dzięki temu każde polecenie z paska może sterować widokiem.

### 9.4 Menu kontekstowe (prawy przycisk myszy)
* **Dokument** (`ViewerView.onDocContext`, wzorzec ze zrzutów A): rząd ikon (obróć, drukuj, zaznaczanie, rączka, dynamiczny zoom), Kopiuj, Wklej, Dodaj komentarz,
  Zrób migawkę, Edytuj ten plik PDF, Dodaj tekst, Dodaj obraz, Usuń stronę, Eksportuj ten plik PDF, Obróć stronę, Właściwości dokumentu.
  Gdy aktywne jest narzędzie komentarzy / edycji, działa ich własne zachowanie.
* **Prawy panel boczny** (`onRailContext`): Komentarz, Strony (włącz/wyłącz), Podpisy, „Zresetuj panele boczne”; pozostałe panele A są wyszarzone („wkrótce”).
* Menu **Plik** uzupełniono o „Zapisz jako inny” (mniejszy plik, zoptymalizowany, obrazy, tekst), a **Widok** o powiększanie, dopasowanie i pełny ekran.

### 9.5 Lista: co jest, a czego brakuje względem A (na podstawie `zrzuty/addobe`)

**Jest (działa):** Zapisz / Zapisz jako / Otwórz / URL / Nowy PDF / Połącz pliki / Właściwości / Drukuj (rozbudowany); Cofnij, Ponów; nawigacja po stronach
(pierwsza, poprzednia, następna, ostatnia, numer strony); Powiększ, Zmniejsz, poziom powiększenia, dopasuj do szerokości / strony, rzeczywisty rozmiar,
**dynamiczne powiększanie**, suwak, lupa, zdjęcie; Zaznaczanie, Rączka; komentarze (notatka, podświetlenie, podkreślenie, przekreślenie, prostokąt, okrąg, wiersz,
strzałka, rysuj, stemple) z panelem komentarzy; edycja PDF (tekst, obraz, łącze), nagłówek i stopka, numeracja Batesa-podobna (strona po stronie), znak wodny;
organizowanie stron (usuń, obróć, wstaw pustą, wyodrębnij, duplikuj, kopiuj do pliku); eksport (PDF / PNG / JPEG / TXT), utwórz PDF (obrazy, tekst), kompresja,
OCR, Wypełnij i podpisz, Dodaj stempel; podpis cyfrowy, weryfikacja podpisów, certyfikaty, zaufane certyfikaty; panele: miniatury, komentarze, podpisy;
paski: menu (F9), narzędzi (F8), lewy (F7), reset (Alt+F8), dostosowanie, menu kontekstowe.

**Brakuje (do dodania w kolejnych wersjach):**
1. *Plik / Edycja:* Wytnij, Sprawdzanie pisowni, Wyszukiwanie zaawansowane (zwykłe „Znajdź” Ctrl+F jest od v13), „Znajdź tekst lub narzędzia”, Wklej ze schowka jako polecenie,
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
    menu „hamburger” (nowy A) i przycisk „Utwórz” obok kart.

### 9.6 Zasady przy dodawaniu poleceń
1. Dodaj wpis do `COMMANDS` (`lib/commands.tsx`) – `run` ma używać `store`, `dialog(id)` albo `viewAction(…)`.
2. Nowe okno: id w `DialogId` + obsługa w `App.tsx` (`pdfforge:dialog`). Nowe działanie widoku: gałąź w efekcie `pdfforge:view` w `ViewerView`.
3. Domyślne ułożenie pasków zmieniasz w `DEFAULT_TOPBAR` / `DEFAULT_LEFTBAR` (`layout.ts`); przy zmianie formatu podbij klucz `KEY` (`pdfforge.layout.vN`).
4. Test dymny (bez przeglądarki użytkownika): `npm run build`, potem otwórz `dist/index.html`; w konsoli nie może być błędów.


## 10. Zmiany – wersja 12 (stemple podpisów jak w A, inne rodzaje podpisów, paski, migawka, wydruk ramką)

Struktura nie zmieniła się: nadal jedna aplikacja Vite (`uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`, `desktop/` – bez zmian).
(Uwaga historyczna: wersja 13 trafiła do repozytorium jako `13/pdfforge/` z doklejonym szkieletem Next.js – tego układu **nie wolno** powtarzać,
patrz ramka na początku pliku i sekcja 11.)

### 10.1 Który podpis dostaje stempel, a który zostaje bez zmian (`lib/sigAppearance.ts`)
`classifyWidget(widget)` ocenia wygląd pola podpisu i zwraca `SigLook`:

| Typ | Rozpoznanie | Co robi program |
| --- | --- | --- |
| `std` | `/AP /N` → `FRM` → warstwy `n0` + `n2` (standard A) i **brak obrazów** – czyli ten sam rodzaj, który A pokazuje z żółtym „?”, „Signature Not Verified”, „Signature valid/invalid” | oryginał jest ukrywany w kopii `displayDoc`, rysowany jest **nasz stempel** (`StampView`) |
| `custom` | każdy inny wygląd: obraz, logo, pieczęć (Podpis zaufany z gov.pl, Szafir, eDO App, Alior, odręczny podpis, „Elektronicznie podpisany przez…” z logo) | **oryginał wyświetla się bez zmian**, bez stempla (opcjonalnie mała plakietka – ustawienie „Mała plakietka statusu także na podpisach z własnym wyglądem”) |
| `none` | pole bez `/AP`, ukryte, o rozmiarze ≤ 3 pt (podpis niewidoczny) lub znacznik czasu | nic nie rysujemy – status podaje tylko pasek podpisów |

`makeDisplayDoc` (`pdf.ts`) usuwa `/AP` **tylko** dla `std`; `findSigWidgets` (`sigMarks.ts`) zapisuje `look` w `SigWidget`, a `SigMarkers` rysuje stempel tylko dla rodzaju „A” (wartość `"std"`).

### 10.2 Rozmiar czcionki stempla – dopasowanie jak w A (`stampPrefs.ts → layoutStamp`)
A dopasowuje tekst do pola: im większe pole i krótszy tekst, tym większa czcionka; nagłówek („Podpis jest prawidłowy”) to bezszeryfowa czcionka
(Arial), treść – szeryfowa (Times). `layoutStamp()` mierzy tekst na canvasie i szuka największego rozmiaru, przy którym nagłówek (1–2 linie, nie szerszy niż pole)
oraz zawinięta treść mieszczą się w polu. Układ liczony jest raz w pt i skalowany przez CSS `scale()` (zoom nie zmienia zawijania). Parametr `textScale`
(suwak „Rozmiar tekstu”, 100 % = jak A). Ikona A: gruby ptaszek / X / „?” z czarnym konturem i twardym cieniem, ok. 84 % wysokości pola, pod tekstem.
Styl **Pierścień** (zrzuty „program 2”): gruba obręcz wypełniająca pole, plakietka (pełne koło z ikoną i białą obwódką) w prawym górnym rogu, jasnoniebieskie tło z ramką w kolorze statusu.

### 10.3 Rodzaje podpisów w plikach PDF (`signing.ts → scanSignatures`)
Program odczytuje i opisuje (pole „Rodzaj” w panelu podpisów, `SigReport.formatLabel`):
* **PAdES** – `ETSI.CAdES.detached` (podpis kwalifikowany, zaufany z gov.pl, osobisty z e-dowodu, zaawansowany),
* **A PKCS#7** – `adbe.pkcs7.detached` (certyfikat własny / firmowy, A) oraz `adbe.pkcs7.sha1`,
* **starszy** `adbe.x509.rsa_sha1` (pokazywany, ale bez sprawdzania skrótu – status „nieznany”, a nie fałszywe „nieprawidłowy”),
* **dokumentowy znacznik czasu** `ETSI.RFC3161` / `/Type /DocTimeStamp` (nie wlicza się w status pliku),
* **podpis certyfikujący** (DocMDP) – oznaczany w opisie,
* podpis graficzny/odręczny (zwykły obraz, bez kryptografii) – nie jest podpisem cyfrowym, to zwykły obiekt strony, więc wyświetla się jak każda grafika,
* nieobsługiwane algorytmy (ECDSA, RSA-PSS) → status „nie można zweryfikować”.

Przykładowe pliki (okno „Otwórz przykład”): *Umowa podpisana cyfrowo* (warstwowy wygląd A → stempel), *Podpis zaufany*, *Pieczęć Szafir*, *Podpis kwalifikowany (PAdES)*,
*Podpis niewidoczny (PAdES)* – wszystkie poza pierwszym pokazują własny wygląd bez stempla (`samples.ts`, `renderCustomStamp`).

### 10.4 Paski narzędzi
* Ikona **Dynamicznego powiększania** = lupa z „+” i „−” (`components/icons.tsx → DynZoomIcon`, jak w A; od v13, wcześniej były dwie strzałki) – w pasku, menu i menu kontekstowym.
  Przy aktywnym narzędziu **samo kółko myszy** przybliża i oddala (w miejscu kursora), a przeciąganie w dół/górę także działa.
* `layout.ts`: nowe pola `nolabel` (ids poleceń bez napisu), `labelMode` (`auto` / `always` / `never`), `iconSize`, `leftSize`.
* `ToolbarDialog`: przeciąganie wierszy (zmiana kolejności; strzałki ▲▼ nadal działają), przycisk **Aa** przy każdym narzędziu górnego paska (wyłącza sam napis),
  tryb napisów dla całego paska, suwaki rozmiaru ikon / przycisków, „Domyślne”. Menu prawego przycisku na pasku ma też przełączniki „Napisy przy ikonach …”.

### 10.5 Migawka (Zdjęcie) i nowe stemple
Karta wyniku narzędzia *Zdjęcie* (`SnapshotCard`): Kopiuj, **Zapisz PNG**, **Zapisz JPG** (białe tło), **Nowy stempel** – obraz trafia do `lib/imgStamps.ts` (localStorage)
i pojawia się w oknie *Dodaj stempel* → „Własne stemple ze zdjęć” (wybór, usuwanie ×, to samo ustawianie miejsca / stron / przezroczystości).

### 10.6 Wydruk strona po stronie – zaznaczanie ramką
`PrintPagesDialog`: przeciągnij ramkę po miniaturach (jak w „Organizuj strony”), Ctrl/Shift dodaje do zaznaczenia, automatyczne przewijanie przy krawędzi, kliknięcie w puste miejsce czyści zaznaczenie.

### 10.7 Propozycje: sterowanie jedną ręką (do zrobienia – na razie tylko pomysły)
1. **Tryb jednej ręki** (przełącznik w menu Widok): lewy pasek i najważniejsze przyciski przeniesione na dolną krawędź okna, w zasięgu kciuka / jednej dłoni na myszy.
2. **Gesty myszą bez klawiatury**: prawy przycisk + kółko = zoom, środkowy przycisk = rączka, kliknięcie rogu strony = następna / poprzednia strona.
3. **Pływający minipasek przy kursorze** (po 300 ms bezruchu): Powiększ, Zmniejsz, Obróć, Drukuj, Zapisz.
4. **Skróty na jednej połowie klawiatury** (lewa ręka: `Q W E A S D`): zoom, strony, narzędzia, cofnij – zamiast kombinacji Ctrl + coś.
5. **Duże, rozstawione przyciski „Dalej / Wstecz”** na krawędziach ekranu i przewijanie spacją / Shift + spacja.
6. **Okna dialogowe obsługiwane samym Enter / Esc / Tab**, z domyślnie zaznaczonym najczęstszym wyborem (np. w oknie wydruku „Drukuj wszystko”).
7. **Zapamiętywanie ostatnich ustawień** wydruku i stempla oraz profile „jednym kliknięciem” (już są profile wydruku – dodać skróty na pasku).
8. **Dwuklik na stronie** = dopasuj do szerokości / do strony na przemian; **przeciągnięcie ramką** = powiększ do zaznaczenia.

### 10.8 Nadal do zrobienia (z sekcji 9.5 i nowe)
* ~~Zaznaczanie ramką także w `HFPagesDialog`~~ – zrobione w v13 (sekcja 11.3).
* Odczyt `/Cert` i weryfikacja skrótu dla `adbe.x509.rsa_sha1`, weryfikacja skrótu znacznika czasu RFC 3161, ECDSA / RSA-PSS.
* Pozostałe pozycje z listy „Brakuje” w 9.5.
* Pomysły z projektu `danerx77/pdfcraft` (gałąź `arena/46ee1ce8-pdfcraft`) – przejrzeć pod kątem dodatkowych narzędzi PDF (scalanie, dzielenie, znak wodny…); większość już jest w tej wersji.

## 11. Zmiany – wersja 13 (porządek w strukturze, kursor lupy, wyszukiwanie, zaznaczanie ramką)

### 11.1 Przegląd obecnej budowy i naprawa struktury
Stan przeglądu (kod z `a4/13` + poprawki):
* Kod aplikacji (`src/`, `desktop/`, `.bat`) z `13/pdfforge/` był kompletny, ale **repozytorium było źle ułożone**: projekt w podfolderze `pdfforge/`, obok szkielet
  Next.js (`next.config.ts`, `postcss.config.mjs`, `drizzle.config.json`, `src/app`, `src/db`, `public/pdfforge/index.html`). Z tego powodu programu nie dało się zbudować
  (`buduj-exe.bat`) – to właśnie ten błąd naprawiono.
* **Naprawa:** cała zawartość `pdfforge/` leży teraz **płasko w folderze głównym** (jak w `a4/12`), szkielet Next.js usunięty. W wersji 13 brakowało też
  `desktop/build/icon.ico` i `icon.png` (bez nich EXE się nie zbuduje) – przywrócone z wersji 12. Folder `zrzuty/` (wzorce A i podpisów) dołączony jak w 12.
* `vite.config.ts` ma `css.postcss = { plugins: [] }` (Vite nie sięga po obcy `postcss.config.*`); Tailwind działa przez `@tailwindcss/vite`.
* Weryfikacja: `npx tsc --noEmit` bez błędów, `npm run build` → jeden plik `dist/index.html`.

### 11.2 Kursor „Dynamiczne powiększanie” jak w A
Wcześniej narzędzie miało systemowy kursor `ns-resize` (dwie strzałki ↕). Teraz klasa `.pc-dynzoom` (`index.css`, nakładana w `ViewerView` na kontener przewijania, gdy
`navTool === "dynzoom"`) ustawia **własny kursor SVG: lupa z „+” i „−”** (hotspot w środku soczewki, biała obwódka – widoczny na każdym tle). Kursor działa też na
dzieciach (`.pc-dynzoom *`), więc nie znika nad stroną. Ikona narzędzia na pasku (`DynZoomIcon`) została zmieniona na tę samą lupę z + / −.
Narzędzie „Powiększanie” (`.pc-zoom`) używa systemowego `zoom-in`.

### 11.3 Nowe funkcje
* **Zaznacz ramką w „Numeracja strona po stronie”** (`HFPagesDialog`) – ta sama logika co w `PrintPagesDialog` (przeciągnij ramkę po miniaturach, Ctrl/Shift dodaje,
  automatyczne przewijanie przy krawędzi, kliknięcie w puste miejsce czyści zaznaczenie; karty mają `data-pg`).
* **Znajdź tekst (Ctrl+F)**: `FindBar` (pasek w prawym górnym rogu widoku), `lib/find.ts`. Szuka we wszystkich stronach (`getTextLines`), pokazuje „N z M”, Enter / Shift+Enter
  = następne / poprzednie, opcja *Aa* (wielkość liter), Esc zamyka. Trafienia są podświetlane na stronach bez obrotu (żółte, bieżące pomarańczowe); widok przewija się do trafienia.
  Dostępne z menu *Edycja → Znajdź tekst…*, polecenia `find` w rejestrze (kategoria Edycja – można dodać do paska) i zdarzenia `viewAction("find")`.
  Ograniczenia: tylko tekst z warstwy tekstowej PDF (skany wymagają OCR), pozycja trafienia w linii jest szacowana proporcjonalnie, brak podświetlenia na stronach obróconych.

### 11.4 Co jeszcze jest do zrobienia
* Lista „Brakuje” z sekcji 9.5 (pozostaje bez zmian; „Znajdź (Ctrl+F)” z punktu 1 jest już zrobione – nadal brak wyszukiwania zaawansowanego).
* Weryfikacja skrótu `adbe.x509.rsa_sha1`, znacznika czasu RFC 3161, ECDSA / RSA-PSS (patrz 10.8).
* Pomysły „sterowanie jedną ręką” z sekcji 10.7 (tryb jednej ręki, gesty myszą, minipasek przy kursorze, dwuklik = dopasuj).
* Zaznaczanie ramką w oknie „Numeracja…” nie obsługuje jeszcze Ctrl+A.
* Podświetlanie wyników wyszukiwania na stronach obróconych i dokładne pozycje w obrębie linii (dziś szacowane).
* Test w prawdziwej przeglądarce / EXE na Windows (Electron, druk, certyfikaty) – środowisko pracy agenta nie uruchamia Electrona.

### 11.5 Lista kontrolna przed zakończeniem pracy
1. Struktura płaska jak w ramce na początku pliku (brak `pdfforge/`, brak plików Next.js).
2. `npx tsc --noEmit` i `npm run build` bez błędów.
3. Zaktualizowane `README.md` i **ten plik** (nowa sekcja „Zmiany – wersja N” + „Do zrobienia”).

## 12. Zmiany – wersja 16 (przegląd budowy, ikona, drukarka PDF, właściwości drukarki, środowisko w systemie, listy)

### 12.1 Przegląd obecnej budowy (stan `a4/15`) i naprawa
Wynik przeglądu `a4/15` względem `a4/14` i `a4/12`:
* **Kod aplikacji** (`src/`) – kompletny, kompiluje się (`tsc` i `vite build` bez błędów). Wersja 15 dodała względem 14: `sigCrypto.ts`, `sigKinds.ts`, `stampCanvas.ts`,
  `trustAnchors.ts` + `src/data/trustAnchors.json` (1,5 MB), `scripts/build-trust.mjs`, przycisk „ekran główny” (logo → `pdfforge:home`).
* **Struktura – błąd:** w `a4/15` wrócił szkielet Next.js (patrz ramka na początku) oraz `package.json` z szablonu `nextjs-postgresql-template` (zależności `next`, `pg`, `drizzle-orm`).
  Usunięto: `next.config.ts`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`, `src/app/`, `src/db/`, `public/preview/`. Wróciły `package.json`
  / `vite.config.ts` / `tsconfig.json` w układzie Vite (jak w `a4/14`); dodatkowe zależności: `@noble/curves`.
* **Ikona – błąd:** w `a4/15` nie było `desktop/build/` (log `zrzut/1.txt`: *„default Electron icon is used reason=application icon is not set”*) – EXE miał domyślną ikonę Electrona.
  Poprawna ikona (czerwona kartka z literą **P** i niebieskim ołówkiem) jest w `a4/12` i `a4/14` (`desktop/build/icon.ico`, `icon.png` – identyczne pliki, SHA-256 w `desktop/icon-master/icon.sha256`).

### 12.2 Ikona – zasada „tylko ta jedna”
* **Wzorzec:** `desktop/icon-master/icon.ico` + `icon.png` + `icon.sha256`. Pliki robocze: `desktop/build/icon.ico`, `icon.png` (czyta je Electron Builder i `main.cjs`).
* `scripts/check-icon.mjs` jest wywoływany przez `buduj-exe.bat`, `debuguj-exe.bat` i `przygotuj-srodowisko.bat`: brakujący lub **inny** plik w `desktop/build/` jest nadpisywany wzorcem;
  sprawdza też, że ICO ma rozmiar 256 × 256 i że `desktop/package.json` ma `build.win.icon = "build/icon.ico"`. Zmiana wzorca bez zmiany sumy kontrolnej zatrzymuje budowanie.
* `desktop/afterPack.cjs` (rcedit, zależność `rcedit` w `desktop/package.json`) dodatkowo wpisuje ikonę do wnętrza EXE także przy `signAndEditExecutable: false`.
* Pasek tytułowy aplikacji (`App.tsx → Logo`) używa tej samej ikony (`src/lib/appIcon.ts`), a `index.html` ma ją jako favicon (data URI). **Nie dodawaj innych ikon.**
* Jeśli Windows pokazuje starą ikonę: pamięć podręczna ikon Eksploratora – zmień nazwę pliku EXE lub odśwież ikony.

### 12.3 Środowisko budowania w systemie (krótsze budowanie)
Problem (z `zrzut/1.txt`): w każdej nowej kopii projektu `npm install` trwał ok. 3 min (452 pakiety) + pobieranie Electrona i narzędzi.
Rozwiązanie:
* `scripts/toolchain.mjs` instaluje zależności **raz** do `%LOCALAPPDATA%\PdfForge\toolchain\{app,desktop}` (zmienna `PDFFORGE_HOME` zmienia folder) i tworzy w projekcie
  dowiązania `node_modules` (*junction* – bez praw administratora). Skrót `package.json` zapisany w `.package.sha256` decyduje, czy trzeba instalować ponownie.
  Przy problemach: `node scripts/toolchain.mjs --local` (zwykłe `node_modules` w projekcie). Istniejący, zwykły folder `node_modules` w projekcie nie jest kasowany.
* `scripts/env.cmd` ustawia `ELECTRON_CACHE`, `ELECTRON_BUILDER_CACHE`, `npm_config_cache` na `%LOCALAPPDATA%\PdfForge\cache\…` (pobrania tylko raz) i woła toolchain.
* `przygotuj-srodowisko.bat` – jednorazowo: Node.js przez `winget`, `setx` zmiennych, instalacja zależności, pobranie Electrona. Pozostałe `.bat` korzystają z tego, co jest w systemie.
* Przetestowano na Linuksie: instalacja → dowiązanie → `vite` (dev i build) działa przez dowiązanie. **Nie testowano na Windows** (środowisko agenta go nie ma) – jeśli junction
  sprawi problem, użyj `--local`.

### 12.4 Drukowanie: Właściwości i Zaawansowane (jak w A Reader)
Wzorzec: zrzuty `zrzut/a` (okno Drukuj z przyciskami **Właściwości** i **Zaawansowane**, okno sterownika KONICA MINOLTA, „Zaawansowana konfiguracja drukowania”).
* `PrintDialog.tsx`: obok listy drukarek przyciski *Właściwości* i *Zaawansowane*. Właściwości **każdej drukarki zapisują się osobno** (`localStorage`, `pdfforge.printerProps.v1.<nazwa>`) i wracają
  po zmianie drukarki (`loadProps` / `saveProps`). Wspólne pola (orientacja, papier, powiększenie, kopie, grupowanie, dupleks, wiele stron, dpi, kolor, toner) są **przenoszone do ustawień wydruku**
  (`applyProps` / `propsFromSettings`) – okno Drukuj i Właściwości zawsze pokazują to samo.
* Pola, których nie da się wysłać do sterownika z Electrona (taca, rodzaj medium, zszywanie…), ustawia się w **prawdziwym oknie sterownika Windows**: przycisk „Okno sterownika Windows…”
  → IPC `pdfforge:printer-driver` → `rundll32 printui.dll,PrintUIEntry /e /n"nazwa"` (preferencje) lub `/p` (właściwości).
* Zaawansowane (`PrinterAdvancedDialog`): Wyjście (kolor, dpi, negatyw, lustro), Znaczniki (znaczniki przycięcia, informacje o stronie), Opcje PostScript (tylko informacja), Zarządzanie kolorami (jasność, kontrast).
  Realizacja: `postProcess()` w `printerProps.ts` przetwarza gotową bitmapę arkusza (znak wodny, negatyw, lustro, filtr jasność/kontrast, znaczniki) **przed** wysłaniem do drukarki / zapisem PDF.
* `main.cjs → printBatch`: obsługa `duplexEdge` (krótka/długa krawędź); liczba kopii jest realizowana przez plan wydruku (kopie arkuszy), nie przez sterownik.

### 12.5 Własna drukarka „PdfForge PDF” (odpowiednik „A PDF”)
* Pierwsza pozycja listy drukarek (`PDF_PRINTER = "pdfforge:pdf"`), dostępna **także w przeglądarce**. Wydruk przechodzi całą ścieżkę okna Drukuj (zakres, skala, kolor, wiele stron, strona po stronie,
  znak wodny) i zamiast do drukarki trafia do `sheetsToPdf()` (`pdf-lib`, po jednej stronie na arkusz; powtarzające się arkusze osadzane raz).
* Ustawienia (`pdfPrinter.ts`, `localStorage pdfforge.pdfPrinter.v1`) – zakładka „Ustawienia PdfForge PDF” w oknie Właściwości, jak „Ustawienia A PDF”: ustawienia domyślne (5 presetów), *Edycja…*
  (Ogólny / Obrazy / Kolor / Zaawansowane: dpi, format JPEG/PNG, jakość, skala szarości, tytuł, autor), folder wyjściowy („Pytaj o nazwę” albo `Dokumenty\PdfForge PDF`), rozmiar strony,
  zastąp istniejący plik, wyświetlaj wyniki (otwiera w nowej karcie przez `store.openFiles`), dodaj informacje o dokumencie.
* Zapis: EXE → IPC `pdfforge:save-pdf` (okno „Zapisz jako” lub folder Dokumenty, unikalna nazwa), przeglądarka → `showSaveFilePicker` albo pobranie.
* ~~Ograniczenie: wynik jest rastrowy~~ – **ZASTĄPIONE w wersji 25 (sekcja 27.2):** domyślnie wynik jest wektorowy (`lib/vectorPdf.ts`); raster tylko jako awaria / wybór użytkownika.
* To drukarka **wewnątrz programu**; systemowego sterownika widocznego w innych aplikacjach nie ma (wymagałby sterownika Windows). Inne programy mogą używać „Microsoft Print to PDF”.

### 12.6 Listy i porównania
* `lista.md` – pełna lista funkcji A Reader i A Pro z oceną PdfForge (✅ ◐ ❌). **To jest teraz główny spis braków** (zastępuje listę z 9.5).
* `porownanie.md` – tabela PdfForge · A Reader / Pro · `storytold/pdfcraft` + pomysły do przeniesienia z tego programu (Rust, MIT / Apache-2.0).

### 12.7 Do zrobienia (priorytety)
1. Z `lista.md` kolumna ❌ – najpierw tanie na `pdf-lib`: **Podziel dokument**, **Zakładki** (panel + dodawanie), **etykiety stron**, **Wytnij**, **Przywróć**, **ostatnio otwierane**.
2. Układy widoku: jedna strona / dwie strony / tryb czytania; poprzedni / następny widok.
3. **Szyfrowanie / hasło** (zapis i otwieranie zaszyfrowanych) – potrzebna nowa biblioteka; sprawdzić, jak pdf.js radzi sobie z hasłem.
4. Drukarka PDF: wynik **wektorowy** z zaznaczalnym tekstem, własny rozmiar papieru („Dodaj…”), ochrona hasłem, PDF/A.
5. Drukowanie: plakat, broszura, podsumowanie komentarzy, wydruk „dokument ze znacznikami/stemplami”.
6. Autozapis + odzyskiwanie po awarii; paleta poleceń Ctrl+K; motyw ciemny (z `porownanie.md`).
7. Weryfikacja `adbe.x509.rsa_sha1`, skrót znacznika czasu RFC 3161 (10.8), pomysły „jedna ręka” (10.7).
8. **Test w Windows:** `przygotuj-srodowisko.bat` → `buduj-exe.bat`; sprawdź ikonę EXE, „Okno sterownika Windows…”, zapis z „PdfForge PDF”, junction `node_modules`.

### 12.8 Stan i lista kontrolna – wersja 16
1. Struktura płaska, brak plików Next.js (`ls` w katalogu głównym: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, `.bat`, `README.md`, `agents.md`, `lista.md`, `porownanie.md`).
2. `desktop/build/icon.ico|png` = wzorzec (`node scripts/check-icon.mjs` → „OK”).
3. `npx tsc --noEmit` i `npm run build` bez błędów (wynik: jeden plik `dist/index.html`).
4. `README.md`, `agents.md`, `lista.md`, `porownanie.md` zaktualizowane.
5. Nie przetestowano w Electronie / Windows (brak takiego środowiska u agenta) – punkt 8 powyżej.

## 13. Zmiany – wersja 17 (PdfForge, wybór metody budowania, drukarka, nowe narzędzia, listy)

### 13.1 Przegląd obecnej budowy (stan `a4/16`)
* Kod `src/` kompletny, `npx tsc --noEmit` i `npm run build` bez błędów; struktura płaska (jak w ramce na początku pliku). Nic nie budowano od nowa – wszystko jest rozwinięciem wersji 16.
* **Błąd z logu użytkownika:** `ENOTDIR … PdfCraft\toolchain\app` – `toolchain.mjs` robił `mkdir` zakładając, że `…\toolchain` jest folderem, a był tam plik. Poprawka: `ensureDir()` zmienia nazwę
  „złego” pliku na `*.bak-<czas>`; gdy składowiska nie da się użyć, instaluje zwykłe `node_modules` w projekcie; `env.cmd` sam próbuje `--local`, gdy tryb systemowy zawiedzie. Odtworzono błąd testem
  (plik zamiast folderu) – instalacja przechodzi.

### 13.2 Zmiana nazwy i porządki
* **Nazwa programu: PdfForge** (plik EXE `PdfForge.exe`, `productName`, `appId` `pl.pdfforge.app`, tytuł okna, drukarka „PdfForge PDF”, katalog `%LOCALAPPDATA%\PdfForge`, zmienna `PDFFORGE_HOME`, klucze `localStorage` `pdfforge.*`,
  zdarzenia `pdfforge:*`, kanały IPC `pdfforge:*`). **Ikony bez zmian** (`desktop/build`, `desktop/icon-master`). Zapisane wcześniej ustawienia (`pdfcraft.*`) nie są przenoszone – użytkownik ustawia je ponownie.
  Nazwy cudzych repozytoriów (`storytold/pdfcraft`, `danerx77/pdfcraft`) zostały bez zmian.
* **Usunięto nazwy cudzych programów z README i komentarzy w kodzie.** W kodzie zostały tylko elementy funkcjonalne, których nie wolno zmieniać: nazwa filtra podpisu w specyfikacji PDF (`signing.ts`), wyrażenie
  dopasowujące nazwy certyfikatów (`sigKinds.ts`), adresy list zaufania w `scripts/build-trust.mjs` (stała `SOURCES`) i dane `src/data/trustAnchors.json`. Wartość `SigLook`/ikony stempla (dawniej nazwa firmy, w `.md` jako **A**) zmieniono na `"std"`.
  W plikach `lista.md`, `porownanie.md` i `agents.md` nazwa tego programu jest zapisana jako **A**.
* Strona główna (`App.tsx → EmptyState`): nowy nagłówek i opis, bez porównań do innych programów.

### 13.3 Budowanie – wybór metody (`buduj-exe.bat`)
Menu (lub argument `buduj-exe.bat <1-7>`): 1 szybka (a4/16, składowisko w systemie) · 2 klasyczna (a4/14: `npm install`, `npm run build`) · 3 klasyczna z naprawą (a4/15: `npx vite build`, przy błędzie czyści `node_modules` i powtarza) ·
4 lokalna (`toolchain.mjs --local`) · 5 folder (`electron-builder --dir` → `release\win-unpacked\PdfForge.exe`) · 6 tylko aplikacja (`dist\index.html`) · 7 automat (1 → 4 → 2 → 3). Metody 2 i 3 wywołują
`node scripts/toolchain.mjs --unlink` (zdejmuje dowiązania `node_modules`). Wszystkie `.bat` startują przez `cmd /k "%~f0" __run`, więc **okno nigdy się nie zamyka**; pliki mają końce linii CRLF i tylko znaki ASCII
(nie dodawaj polskich liter do `.bat`). `przygotuj-srodowisko.bat` zlicza błędy i kończy podsumowaniem. **Nie testowano na Windows.**

### 13.4 Nowe funkcje
* **Własny rozmiar papieru** (`printEngine.ts`: `registerPaper`, `unregisterPaper`, `isCustomPaper`; identyfikator `custom:<nazwa>`; `pdfPrinter.ts`: `customPapers`; UI w `PrinterDialogs.tsx`). Własne rozmiary trafiają do tabeli `PAPERS`, więc działają w całym silniku i podglądzie.
* **Drukarka systemowa** (`desktop/main.cjs`: IPC `pdfforge:system-printer` status/install/remove, `preload.cjs: systemPrinter`, `SystemPrinterBox` w `PrinterDialogs.tsx`): PowerShell `Add-Printer` na sterowniku „Microsoft Print to PDF”, port `PORTPROMPT:`.
  To **nie** jest własny sterownik producenta (wymagałby podpisanego sterownika Windows) – dlatego w `lista.md` jest ◐.
* **Narzędzia dokumentu** (`lib/docTools.ts`, `components/DocToolDialogs.tsx`, polecenia w menu Plik i w „Wszystkich narzędziach”): Podziel dokument, Kadruj strony, Tło strony, Usuń ukryte informacje.
* **Numeracja Batesa** (`headerFooter.ts → resolveText`): `<<bates>>`, `<<bates:N>>`; wzory w `NUM_PRESETS`.

### 13.5 Do zrobienia (priorytety)
1. Z `lista.md` nadal ◐: „Wytnij”, „Zaznacz wszystko”, obrót widoku, wydruk: broszura / plakat, wydruk z komentarzami jako osobne tryby, znacznik czasu RFC 3161, **pliki z hasłem** (pdf.js zwraca `PasswordException`;
   `window.prompt` nie działa w Electronie – potrzebne własne okno hasła i odszyfrowana kopia dla `pdf-lib`).
2. ❌: panel zakładek (i podział po zakładkach), etykiety stron, układy widoku (jedna / dwie strony), ostatnio otwierane, „Przywróć”, zastąp strony, szyfrowanie hasłem, redagowanie, porównywanie plików.
3. Przenieść ustawienia ze starych kluczy `pdfcraft.*` do `pdfforge.*` (jednorazowa migracja przy starcie).
4. Drukarka PDF: wynik wektorowy, ochrona hasłem, PDF/A.
5. **Test w Windows:** `przygotuj-srodowisko.bat` → `buduj-exe.bat` (każda metoda 1–7), ikona EXE, „Zainstaluj drukarkę”, „Okno sterownika Windows…”.

## 14. Stan i lista kontrolna – wersja 17 (aktualny stan – czytaj jako ostatni)
1. Struktura płaska: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`, `README.md`, `agents.md`, `lista.md`, `porownanie.md`. Brak plików Next.js.
2. Nazwa: PdfForge; ikony bez zmian (`node scripts/check-icon.mjs` → „OK”).
3. Nazwy firm usunięte z README, komentarzy i tekstów interfejsu; w `.md` z listami nazwa to **A**. Zostały wyłącznie elementy funkcjonalne (patrz 13.2).
4. `npx tsc --noEmit` i `npm run build` bez błędów → jeden plik `dist/index.html`.
5. `README.md`, `lista.md` (✅/◐/❌ + dziennik), `porownanie.md` i ten plik zaktualizowane.
6. Nie przetestowano w Electronie / Windows – patrz 13.5 pkt 5.

## 15. Zmiany – wersja 18 (okno Drukuj, właściwości systemowe drukarki, stemple podpisów w wydruku, szyfrowanie)

### 15.1 Przegląd obecnej budowy (stan `a4/17`) i sposób pracy
* Kod `a4/17` jest kompletny i spójny (jedna aplikacja Vite + Electron, płaska struktura, pliki `.bat` i `desktop/` bez zmian). **Nic nie budowano od nowa** – wszystko to rozwinięcie istniejących plików.
* Środowisko agenta ma własne `package.json` / `vite.config.ts` – dodano brakujące zależności poleceniem `npm install` (w tym nowe `@neslinesli93/qpdf-wasm`). Wersja `a4/17/package.json` **musi** dostać tę zależność:
  `"@neslinesli93/qpdf-wasm": "^0.3.1"` (bez niej `npm run build` kończy się błędem – zainstaluj: `npm install @neslinesli93/qpdf-wasm`). `przygotuj-srodowisko.bat` / `buduj-exe.bat` robią `npm install` same, gdy zmieni się `package.json`.

### 15.2 Okna ze zmianą rozmiaru (`components/ResizableWindow.tsx`)
* Wspólny komponent okna: przesuwanie za nagłówek, 8 uchwytów rozmiaru, maksymalizacja (dwuklik / przycisk), „Rozmiar domyślny”, zapamiętywanie w `localStorage` (`pdfforge.winGeo.<klucz>`), przycinanie do widocznego obszaru. `children` może być funkcją `(size) => …` (układ responsywny).
* Używają go **Drukuj** (`PrintDialog`) oraz okna **Właściwości / Zaawansowane / ustawienia PDF** (`Shell` w `PrinterDialogs.tsx`, motyw `classic`).
* `PrintDialog`: układ liczony w `body(size)`; poniżej 760 px szerokości podgląd przechodzi pod ustawienia. **Układ okna** (`lib/printLayout.ts`, `components/PrintLayoutMenu.tsx`): presety `current / classic / compact / left / stack` + `custom` (położenie podglądu, szerokość panelu, wysokość podglądu, skala interfejsu przez CSS `zoom`, tło podglądu); przeciągany splitter przełącza na „własny”. Klucz `pdfforge.printLayout.v1`.
* Przyciski **Właściwości** i **Zaawansowane** są w osobnym wierszu pod listą drukarek (poprzednio zasłaniały nazwę drukarki); etykieta „Drukarka:” jest wyrównana do góry.
* **Strony do wydruku:** przy opcji „Strony:” zawsze stoi krótkie pole (150 px). Nie wybrane = szare, tylko do odczytu, z numeracją (np. `1-8`); wybrane (albo kliknięte) = białe, niebieska ramka i poświata; błędny zakres = czerwona ramka.

### 15.3 Właściwości systemowe drukarki (`desktop/main.cjs`, `lib/printerSys.ts`)
* Nowy IPC `pdfforge:printer-props` (`preload.cjs → printerProps`, typ `PrinterSysProps` w `vite-env.d.ts`): Windows – PowerShell + `System.Printing` (`GetPrintCapabilities()` + `UserPrintTicket`: orientacja, dupleks, kolor, grupowanie, taca, medium, jakość, zszywanie, rozmiary papieru, rozdzielczości, liczba kopii, sterownik, port, stan); Linux / macOS – `lpoptions -p <drukarka> -l`.
* `normalizeSys()` zamienia odpowiedź na jednolity model (polskie nazwy), `applySys()` przenosi wartości do `PrinterProps`.
* `PrinterPropsDialog`: nowa zakładka **Systemowe** (info o kolejce, listy z drukarki, „Zastosuj do ustawień wydruku”, „Wczytaj ponownie”) oraz przełącznik **Źródło list: Z drukarki / Standardowe** w zakładce Ustawienia (listy taca / medium). Dotychczasowe wartości standardowe nadal działają. **Nie testowano na Windows** – skrypt PowerShell jest napisany defensywnie (try/catch na każde pole); przy błędzie okno pokazuje komunikat i używa wartości standardowych.

### 15.4 Stemple podpisów cyfrowych w wydruku i w drukarce „PdfForge PDF” (`lib/printStamps.ts`)
* Przyczyna: stempel statusu (`StampView`) jest rysowany na ekranie nad stroną, a wydruk szedł z `buildPdf()`, w którym jest tylko oryginalny wygląd pola („Digitally signed by…”).
* `buildPrintPdf(doc)` = `buildPdf` + dla każdego pola podpisu o wyglądzie `std` (`classifyWidget`): wyliczenie statusu (`scanSignatures` + zaufane certyfikaty), usunięcie `/AP` pola, narysowanie stempla (`drawStampCanvas` → PNG, `pdf-lib drawImage` z uwzględnieniem obrotu strony). Podpisy `custom` zostają bez zmian. Używa tego `PrintDialog` (podgląd, druk na drukarkę, druk do PDF).
* W wyniku druku do PDF nie ma ważnego podpisu kryptograficznego (przeróbka pliku go unieważnia) – jest jego **wizualny odpowiednik**; okno Drukuj pokazuje o tym informację.

### 15.5 Szyfrowanie PDF (`lib/pdfCrypto.ts`, `components/CryptoDialogs.tsx`)
* Biblioteka: `@neslinesli93/qpdf-wasm` (qpdf 12 → WebAssembly). Moduł `.wasm` jest importowany jako `…/qpdf.wasm?url` i dzięki `vite-plugin-singlefile` wbudowany w `dist/index.html` (data URI, bez pobierania). Każde wywołanie tworzy świeżą instancję (`wasmBinary`).
* **Otwieranie:** `store.openFiles` → `openMaybeEncrypted()` (szybki test `/Encrypt`, potem `qpdf --is-encrypted --password=…`): zwykły plik – bez zmian; zaszyfrowany – okno `PasswordPrompt` (zdarzenie `pdfforge:password`), potem `decryptPdf()` → program pracuje na odszyfrowanej kopii (`PdfSource.encrypted = true`). Pliki z hasłem właściciela (otwierają się bez hasła) też są odszyfrowywane – dzięki temu `pdf-lib` ich nie psuje.
* **Zapis:** `store.save(docId, name, encrypt)`; okno `SaveAsDialog` ma opcję „Zabezpiecz plik hasłem” (domyślnie włączoną, gdy oryginał był zaszyfrowany) i menu _Plik → Zabezpiecz hasłem…_ (`DialogId "secure"`, polecenie `secure`). `EncryptFields`: algorytm (RC4 40 / RC4 128 / AES-128 / AES-256), hasło otwierania (z powtórzeniem), hasło właściciela (puste = losowe), uprawnienia: drukowanie (pełne / niskie / zabronione), zmiany (wszystkie / komentarze / formularze / składanie / zabronione), kopiowanie, dostępność. Ustawienia (bez haseł) zapamiętywane: `pdfforge.encrypt.v1`.
* **Drukarka „PdfForge PDF”:** w oknie Drukuj blok „Zabezpiecz plik PDF hasłem” – wynik przechodzi przez `encryptPdf()` przed zapisem.
* Przetestowane w Node (qpdf-wasm + pdf.js): 4 algorytmy × 5 zestawów uprawnień → plik otwiera się z hasłem, bez hasła – `PasswordException`.

### 15.6 Do zrobienia (priorytety)
1. **Dopisz** `@neslinesli93/qpdf-wasm` do `package.json` w folderze `a4/18` (patrz 15.1) i uruchom `przygotuj-srodowisko.bat` → `buduj-exe.bat`; **test w Windows**: zakładka „Systemowe” w Właściwościach (skrypt PowerShell), okno hasła, zapis z hasłem, wydruk podpisanej umowy (stempel) na drukarkę i do PDF.
2. Drukarka PDF: wynik **wektorowy** (zaznaczalny tekst) – `embedPage` + spłaszczenie adnotacji (komentarze, pola formularzy) + stemple; dziś wynik jest rastrowy (z wiernie przeniesionymi stemplami i znakiem wodnym).
3. Odświeżanie zapisu: zwykły „Zapisz” pliku, który był zaszyfrowany, zapisuje bez hasła (okno „Zapisz jako” ma domyślnie zaznaczone szyfrowanie) – rozważyć automatyczne zachowanie algorytmu i hasła oryginału.
4. Szyfrowanie: certyfikatowe (klucz publiczny), usuwanie ochrony jako osobne polecenie, informacja o algorytmie otwartego pliku.
5. Plakietka statusu na podpisach z własnym wyglądem (`customBadge`) nie jest jeszcze rysowana w wydruku.
6. Z `lista.md`: zakładki, etykiety stron, układy widoku, redagowanie, porównywanie plików, wytnij, przywróć, ostatnio otwierane (bez zmian).
7. Pomysły z 10.7 (sterowanie jedną ręką) i weryfikacja `adbe.x509.rsa_sha1` / RFC 3161 (10.8).

## 16. Stan i lista kontrolna – wersja 18 (poprzedni stan)
1. Struktura płaska bez zmian (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`, `README.md`, `agents.md`, `lista.md`, `porownanie.md`). Pliki `.bat`, `desktop/build/icon.*` i `desktop/icon-master/` nietknięte.
2. Nowe pliki: `src/lib/pdfCrypto.ts`, `printStamps.ts`, `printerSys.ts`, `printLayout.ts`; `src/components/ResizableWindow.tsx`, `CryptoDialogs.tsx`, `PrintLayoutMenu.tsx`. Zmienione m.in.: `PrintDialog.tsx`, `PrinterDialogs.tsx`, `AppDialogs.tsx` (Zapisz jako z szyfrowaniem), `store.tsx`, `pdf.ts`, `MenuBar.tsx`, `commands.tsx`, `App.tsx`, `desktop/main.cjs`, `desktop/preload.cjs`, `vite-env.d.ts`.
3. `npx tsc --noEmit` i `npm run build` bez błędów → jeden plik `dist/index.html` (~8,4 MB; w tym qpdf-wasm).
4. `README.md` (sekcja „Wersja 18”), `lista.md` (szyfrowanie ✅ + dziennik) i ten plik zaktualizowane.
5. Nie przetestowano w prawdziwej przeglądarce / Electronie / Windows (środowisko agenta: Node) – sprawdzono szyfrowanie w Node (qpdf-wasm + pdf.js) i kompilację. Pozostałe punkty UI (okno, układy, stemple w wydruku) wymagają przeklikania – patrz 15.6 pkt 1.

## 17. Zmiany – wersja 19 (zwarte menu Plik, okno Drukuj z sekcjami, Ostatnio otwierane, Portfolio PDF, Panel zakładek)

### 17.1 Przegląd obecnej budowy (stan `a4/18`) i struktura
* Kod `a4/18` jest kompletny i spójny; **nic nie budowano od nowa** – rozwinięto istniejące pliki (`MenuBar.tsx`, `PrintDialog.tsx`, `printLayout.ts`, `PrintLayoutMenu.tsx`, `ViewerView.tsx`, `store.tsx`, `App.tsx`, `commands.tsx`, `export.ts`, `desktop/main.cjs`, `desktop/preload.cjs`). Pliki `.bat`, `desktop/build/icon.*`, `desktop/icon-master/` i `scripts/` bez zmian (poza jedną linią w `buduj-exe.bat`: `npm run build` → `npm run build:app`).
* Środowisko agenta ma szablon Next.js + PostgreSQL i wymaga walidacji `next typegen` / `tsc` / `npm run build` / `/api/health`. Dlatego projekt leży w jednym katalogu razem z **minimalną powłoką Next.js** (patrz wyjątek w ramce na początku pliku): `src/app/route.ts` zwraca `dist/index.html`, `src/app/api/health`. `package.json`: skrypty `dev:app`, `build:app` (= `vite build`), `build` (= `vite build && next build`), `typecheck`. `tsconfig.json` łączy oba światy (`jsx: react-jsx`, `noUnused*`, wtyczka `next`).
* **Zależności:** `pdfjs-dist` przypięte do dokładnie `5.6.205` (nowsze 6.x zmieniają API), dodane `@neslinesli93/qpdf-wasm`. `desktop/package.json` nietknięty. Uwaga: `scripts/toolchain.mjs` instaluje zależności z `package.json`, więc pierwsza instalacja obejmuje też pakiety powłoki Next.js (`next`, `pg`, `drizzle-orm`…) – jest dłuższa; usunięcie powłoki (ramka na początku) skraca ją.

### 17.2 Menu Plik (zwarte) – `MenuBar.tsx`
* Z ~40 pozycji zrobiło się ~16: *Ekran główny, Otwórz…, Otwórz z URL…, Otwórz ostatnie ›, Nowy pusty PDF, Utwórz ›, Połącz pliki…, Portfolio PDF…, Zapisz, Zapisz jako…, Zapisz jako inny ›, Narzędzia pliku ›, Właściwości dokumentu…, Drukuj…, Zamknij plik / wszystkie, Zakończ*. Usunięto puste atrapy (Przypnij folder, Przywróć, PDF/A, PDF/X, Chroń).
* `Dropdown`: mniejsze odstępy, długie nazwy plików są skracane (`truncate`), podmenu ma `max-h-[75vh]` z przewijaniem.
* `Widok → Panel zakładek`; „Wszystkie narzędzia” ma wpis *Portfolio PDF*; rejestr poleceń (`commands.tsx`) ma `portfolio`, `recent`, `bookmarks-panel` (do dodania w „Dostosuj pasek narzędzi”).

### 17.3 Okno Drukuj – sekcje i układ minimalistyczny (`PrintDialog.tsx`, `PrintSections.tsx`, `printLayout.ts`, `PrintLayoutMenu.tsx`)
* Panel ustawień składa się z **sekcji** (`SectionId`: profile, printer, copies, color, sides, paper, pages, perpage, size, orient, advanced, after). Każda: nagłówek z szewronem (zwiń do jednego wiersza z podsumowaniem wyboru), przyciski ▲ ▼ i „ukryj” po najechaniu. Treść sekcji to ten sam JSX co wcześniej – pocięty skryptem na `secBody[id]` (nic nie przepisywano).
* `PrintLayout.sections = { order, hidden, collapsed }` + `dense`; zapamiętywane w `pdfforge.printLayout.v1` (`normalizeSections` dopisuje brakujące sekcje po aktualizacji). Presety zwracają funkcje (`PRESET_DEFS[p]()`), preset **`minimal`** ukrywa: profile, perpage, advanced, sides, paper i zmniejsza interfejs.
* Menu **Układ**: lista presetów (zamyka się po wyborze i Esc), nowa lista „Sekcje okna” (oko, nazwa = zwiń/rozwiń, ▲ ▼), „Zwiń / Rozwiń wszystkie”, „Domyślne”, przełącznik gęstego wyglądu. Ukryte sekcje wracają też z paska na dole ustawień.
* **Sekcja „Po wydrukowaniu”**: `pdfCfg.showResult` (domyślnie teraz `false`) – czy po zapisie PDF z drukarki „PdfForge PDF” otwierać wynik w nowej karcie; w EXE także wybór „Pytaj / od razu do Dokumenty”. Ta sama opcja jest w *Właściwości* drukarki.

### 17.4 Ostatnio otwierane (`lib/recentFiles.ts`, `components/RecentList.tsx`)
* `localStorage` `pdfforge.recent.v1` (do 30 pozycji, przypięte na górze): nazwa, ścieżka (EXE), rozmiar, liczba stron, data, miniatura JPEG ~128 px (renderowana po otwarciu z `getThumb`).
* `store.openFiles` woła `rememberRecent` (nie przy wstawianiu stron). EXE: `getPathForFile` (preload, `webUtils`) i pole `path` w odpowiedziach IPC (`readFiles`), nowy IPC `pdfforge:read-file` (tylko `.pdf`) – lista działa po ponownym uruchomieniu. Przeglądarka: plik z tej sesji otwiera się z pamięci, inaczej pojawia się komunikat i okno wyboru pliku.
* Wyświetlanie: ekran główny (`EmptyState`) i *Plik → Otwórz ostatnie* (10 pozycji + „Wyczyść listę”).

### 17.5 Panel zakładek (`lib/bookmarks.ts`, `components/BookmarksPanel.tsx`)
* Prawy pasek przeglądarki (`ViewerView`): przycisk zakładki; jeden panel po prawej naraz (komentarze ↔ zakładki). `viewAction("bookmarks")`.
* Zakładki z pliku: `getOutline()` każdego pliku źródłowego → numer strony dokumentu (strony usunięte → szare, nieaktywne). Własne zakładki: `pdfforge.bookmarks.v1` (klucz = nazwa pliku; strona rozpoznawana po `pageId`, awaryjnie po numerze).
* Zapis: `buildPdf` wywołuje `writeOutline(out, finalPages, await collectOutline(doc))` – zakładki z plików i własne („Moje zakładki”) trafiają do wyniku (kopiowanie stron samo ich nie przenosi). Test w Node: zakładki zagnieżdżone + załącznik → plik ładuje się poprawnie.

### 17.6 Portfolio PDF (`lib/portfolio.ts`, `components/PortfolioDialog.tsx`)
* *Plik → Portfolio PDF…* (`DialogId "portfolio"`): zakładka **Utwórz** (dodaj pliki / otwarte karty, opis, kolejność, tytuł, autor, widok: lista / kafelki / tylko strona tytułowa, „otwórz po utworzeniu”) i **Załączniki otwartego pliku** (pdf.js `getAttachments`: Otwórz PDF w karcie, Zapisz, otwórz wszystkie PDF-y).
* Wynik: strona tytułowa (czcionka Unicode przez `FontSet`) + `pdf-lib attach` + `/Collection` w katalogu. Nie ma jeszcze schematu pól ani folderów portfolio.

### 17.7 Do zrobienia (priorytety)
1. **Test w Windows / Electron** (nie sprawdzano w prawdziwym oknie – środowisko agenta ma tylko Node i kompilację): menu Plik, okno Drukuj (zwijanie, kolejność, układ minimalistyczny), lista ostatnich z EXE po restarcie (`readFile`), zapis zakładek, portfolio w Acrobacie.
2. Drukarka PDF: wynik wektorowy (z 15.6 pkt 2), plakietka statusu na podpisach z własnym wyglądem (15.6 pkt 5), zachowanie hasła przy zwykłym „Zapisz” (15.6 pkt 3).
3. Zakładki: przeciąganie i zagnieżdżanie własnych zakładek, dzielenie dokumentu po zakładkach, „Połącz z zakładką na każdy plik” (`porownanie.md`).
4. Ostatnio otwierane w przeglądarce: File System Access API (uchwyty plików w IndexedDB), by wznawiać pliki bez ponownego wyboru.
5. Portfolio: schemat pól (`/Schema`), foldery, podgląd plików z portfolio bez zapisu na dysk, tworzenie portfolio z folderu.
6. Okno Drukuj: ukrywanie / kolejność dotyczą sekcji – dalsze rozbicie (np. „Strony arkusza” i „Kopie” w jeden wiersz), sekcja „Komentarze i formularze”.
7. Z `lista.md`: etykiety stron, układy widoku, redagowanie, porównywanie plików, wytnij, przywróć; pomysły z 10.7 i 10.8.

## 18. Stan i lista kontrolna – wersja 19 (poprzedni stan)
1. Struktura: aplikacja płasko w jednym folderze (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`, `README.md`, `agents.md`, `lista.md`, `porownanie.md`) **+ powłoka Next.js tylko dla podglądu w chmurze** (wyjątek opisany w ramce na początku i w 17.1). Pliki `.bat`, `desktop/build/icon.*`, `desktop/icon-master/` zachowane.
2. Nowe pliki: `src/lib/bookmarks.ts`, `recentFiles.ts`, `portfolio.ts`; `src/components/BookmarksPanel.tsx`, `RecentList.tsx`, `PortfolioDialog.tsx`, `PrintSections.tsx`; `src/app/route.ts`. Zmienione m.in.: `MenuBar.tsx`, `PrintDialog.tsx`, `PrintLayoutMenu.tsx`, `printLayout.ts`, `pdfPrinter.ts` (domyślnie `showResult: false`), `ViewerView.tsx`, `store.tsx`, `App.tsx`, `commands.tsx`, `export.ts`, `vite-env.d.ts`, `desktop/main.cjs`, `desktop/preload.cjs`, `vite.config.ts`, `tsconfig.json`, `buduj-exe.bat` (1 linia).
3. `npx next typegen`, `tsc --noEmit`, `npm run build` (Vite → jeden plik `dist/index.html` ~8,4 MB, potem `next build`) bez błędów; `build_and_start` przechodzi (`/api/health`).
4. `README.md` (sekcja „Wersja 19”), `lista.md` (✅ Ostatnio otwierane, ✅ Portfolio, ◐ Zakładki, ✅ sekcje i układ minimalistyczny w Drukowaniu + dziennik), `porownanie.md` (dziennik v19) i ten plik zaktualizowane – zgodnie z poleceniem stałym nr 7.
5. Nie przetestowano w prawdziwej przeglądarce / Electronie / Windows – patrz 17.7 pkt 1.

## 19. Zmiany – wersja 20 (PdfForge20: naprawa budowania EXE, pdfjs-dist 6, okno Drukuj minimalistyczne, wyszukiwanie zaawansowane, pisownia, pasek właściwości, PDF/A i PDF/X)

### 19.1 Przegląd obecnej budowy (stan `a4/19`) – wynik i naprawy
Przejrzano cały projekt `a4/19` (123 pliki). **Niczego nie budowano od nowa** – rozwinięto istniejące pliki. Wynik przeglądu:
* **Kod aplikacji (`src/`)** – kompletny; po usunięciu powłoki Next.js kompiluje się (`tsc`) i buduje (`vite build`).
* **BŁĄD, przez który `buduj-exe.bat` i `przygotuj-srodowisko.bat` kończyły się komunikatem `IKONA: brak wzorca desktop/icon-master/icon.ico`:** na GitHubie leży tylko `desktop/icon-master/icon.sha256`;
  **pliki binarne (`icon.ico`, `icon.png`, `desktop/build/*`) nie trafiają do repozytorium przy wgrywaniu przez przeglądarkę**. Naprawa (sekcja 19.4): `scripts/make-icon.mjs` generuje ikonę programowo, a
  `scripts/check-icon.mjs` sam ją odtwarza, gdy wzorca brakuje lub jest zmieniony – budowanie już nigdy nie zatrzymuje się na ikonie. Wzorzec i `desktop/build/` leżą teraz też w repozytorium (jeśli binarki się nie wgrają – nic się nie dzieje).
* **Powłoka Next.js** (wyjątek z wersji 19: `next.config.ts`, `src/app`, `src/db`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`; zależności `next`, `pg`, `drizzle-orm`, `eslint-config-next`…) – **usunięta**.
  Powód: wydłużała instalację w składowisku systemowym (`toolchain.mjs` instaluje cały `package.json`), a środowisko agenta buduje samym Vite. `package.json` to znów czysty projekt Vite (nazwa `pdfforge`, wersja `20.0.0`).
* **`pdfjs-dist`**: w wersji 19 przypięte do `5.6.205` (6.x zmieniało API). W wersji 20 **zaktualizowano do `6.5.438`** (najnowsza) – patrz 19.3.
* Pliki `.bat` miały już poprawne zakończenia linii (CRLF) i `cmd /k`; dodano `.gitattributes` (`*.bat text eol=crlf`) i `scripts/preflight.mjs` (sekcja 19.5).
* W `lista.md` / `porownanie.md` zostawały nieaktualne ❌ (Panel zakładek, Szyfrowanie, Załączniki) – poprawione; nowe pozycje dopisane.

### 19.2 Nazewnictwo
Patrz ramka „NAZWA PROJEKTU I WERSJE” na początku pliku. Pobrany z GitHuba folder musi mieć krótką nazwę **PdfForge20** (kolejne: PdfForge21…). Ścieżka projektu < 80 znaków, bez znaków `( ) & ^ % !`.

### 19.3 Aktualizacja zależności (w szczególności `pdfjs-dist`) – POLECENIE BUDOWY / UTRZYMANIA
Problem z wersji 19: `npm install` pobierał `pdfjs-dist` 6.x, a kod był pisany pod 5.6 → błędy typów i działania, a przypięcie wersji „po cichu” nikomu nie mówiło, co się dzieje. Zasady na przyszłość:
1. **`pdfjs-dist` jest przypięte na dokładną wersję** (bez `^`), obecnie `6.5.438`. Aktualizacja jest świadoma: `npm view pdfjs-dist version` → `npm install pdfjs-dist@<wersja> --save-exact` → `npx tsc --noEmit` → `npm run build` → test otwarcia PDF, wydruku, wyszukiwania i zakładek.
2. **Wszystkie odwołania do pdfjs są w `src/lib/pdf.ts`** (import `pdfjs-dist/legacy/build/pdf.mjs` + worker `pdf.worker.min.mjs?worker&inline`); reszta kodu używa tylko typów (`PDFDocumentProxy`) i helperów z `pdf.ts`. Nie importuj pdfjs w nowych plikach bezpośrednio (wyjątek: typy).
3. **Zmiany API 5.x → 6.x, które już obsłużono:** `PDFDocumentProxy.destroy()` zniknęło → używaj **`destroyPdf(doc)`** (`lib/pdf.ts`, wywołuje `doc.loadingTask.destroy()`; działa w 5.x i 6.x); opcja `isEvalSupported` została usunięta z typów (zawsze `false`). Zawsze używamy wersji **`legacy`** (działa w starszym Chromium w Electronie).
4. Wymagania Node: `pdfjs-dist` 6 deklaruje `engines.node >=22.13 || >=24` (dotyczy tylko instalacji; w przeglądarce / Electronie bez znaczenia). `preflight.mjs` ostrzega przy starszym Node. Zalecany **Node.js LTS 22.13+ / 24+**.
5. **`scripts/toolchain.mjs` porównuje skrót `package.json`** (`.package.sha256`) – zmiana wersji dowolnej zależności powoduje ponowną instalację w `%LOCALAPPDATA%\PdfForge\toolchain`, więc `.bat` nie zostają ze starymi plikami. Nie kopiuj `node_modules` między wersjami programu.
6. Pozostałe zależności mają zakresy `^` – po aktualizacji sprawdź `npm outdated`; zmiany łamiące (major) wprowadzaj pojedynczo i od razu uruchamiaj `tsc` + `build`.
7. Słowniki pisowni (`dictionary-pl`, `dictionary-en`) są importowane **ścieżką względną** `../../node_modules/dictionary-xx/index.dic?raw` (pole `exports` pakietu blokuje import podścieżek). Nie zmieniaj tego na import po nazwie pakietu.

### 19.4 Ikona EXE (`scripts/make-icon.mjs`, `scripts/check-icon.mjs`)
* `make-icon.mjs` rysuje wektorowo (czysty Node.js, bez zależności) czerwoną kartkę z zagiętym rogiem, białą literą **P** i niebieskim ołówkiem; zapisuje `desktop/icon-master/icon.png` (256), `icon.ico` (16–256 px, PNG w ICO) i `icon.sha256`. Wynik jest deterministyczny.
* `check-icon.mjs` (wołany przez `buduj-exe.bat`, `debuguj-exe.bat`, `przygotuj-srodowisko.bat`): brak lub zmiana wzorca → **generuje go na nowo**; potem kopiuje do `desktop/build/` i sprawdza ICO 256×256 oraz `build.win.icon` w `desktop/package.json`. Zasada „tylko ta jedna ikona” zostaje (sekcja 12.2). Nie dodawaj innych ikon.
* `src/lib/appIcon.ts` i favicon w `index.html` (64×64 z wersji 12) – bez zmian.

### 19.5 Pliki `.bat` – ZASADY POPRAWNEJ BUDOWY (czytaj przed każdą zmianą `.bat`)
Pliki `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`, `przygotuj-srodowisko.bat` oraz `scripts/env.cmd` **muszą zostać** i muszą działać z dwukliku. Reguły:
1. **Zakończenia linii CRLF** (`.gitattributes`: `*.bat text eol=crlf`). Plik z samym LF potrafi dać „dziwne” błędy etykiet (`goto`, `call :etykieta`). Po edycji sprawdź: `grep -c $'\r' plik.bat` = liczba linii.
2. **Tylko ASCII** (bez polskich liter i emoji) w poleceniach `echo` – inaczej zależnie od strony kodowej konsola pokazuje krzaki albo psuje polecenia. Polskie znaki są dozwolone w plikach `.mjs`, `.md`, `.tsx`.
3. **Okno nie może się zamknąć samo:** każdy `.bat` na początku ma blok `if /i not "%~1"=="__run" ( cmd /k ""%~f0" __run %*" & exit /b )` i kończy się komunikatem; błędy kończą się `echo ***** BLAD … *****` i `exit /b 1` (a nie nagłym wyjściem). Nowe skrypty rób tak samo.
4. Zawsze `cd /d "%~dp0"` na początku; ścieżki zapisuj z `%~dp0` i w cudzysłowach. Do `npm`, `npx`, `electron-builder` używaj **`call`** (to pliki `.cmd` – bez `call` skrypt kończy się po pierwszym z nich).
5. Wewnątrz bloków `( … )` nie używaj `%ZMIENNYCH%` zmienianych w tym samym bloku (użyj `!zmienna!` z `EnableDelayedExpansion` albo `goto`); w tekście `echo` ucieczka: `^(`, `^)`, `^>`, `^&`.
6. Najpierw `where node` (brak Node → czytelny komunikat + wskazówka `przygotuj-srodowisko.bat`), potem `scripts\preflight.mjs` (wersja, ścieżka, Node – nigdy nie przerywa), potem zależności (`scripts\env.cmd`), ikona, `vite build`, kopiowanie do `desktop\app`, `electron-builder`.
7. **Logika w Node, nie w `.bat`:** instalacja / dowiązania (`toolchain.mjs`), ikona (`check-icon.mjs`), kontrola środowiska (`preflight.mjs`). W `.bat` zostaje tylko kolejność kroków i komunikaty.
8. Każdy krok ma wypisać, co robi (`[1/5] …`), a po błędzie wskazać następny ruch (inna metoda w menu `buduj-exe.bat`, `przygotuj-srodowisko.bat`, `debuguj-exe.bat`).
9. Folder projektu: krótka nazwa **`PdfForge<N>`**; długa ścieżka (np. `…\complete-project-and-feature-updates\…`) to realne ryzyko przekroczenia 260 znaków przez `electron-builder` / `npm`. `preflight.mjs` ostrzega powyżej 80 znaków.
10. Lista kontrolna po zmianie `.bat`: (a) CRLF, (b) ASCII, (c) `cmd /k`, (d) uruchomienie z folderu ze spacją w nazwie, (e) brak Node → komunikat, (f) błąd w środku → okno zostaje i wypisuje przyczynę. (W środowisku agenta Windows nie działa – po zmianie opisz w „Do zrobienia”, że wymaga testu na Windows.)

### 19.6 Okno Drukuj – układ „Minimalistyczny” jak klasyczne okno drukowania (`printLayout.ts`, `PrintDialog.tsx`, `PrintSections.tsx`, `PrintLayoutMenu.tsx`)
* Nowe pola `PrintLayout`: **`previewW`** (stała szerokość podglądu w px, 0 = jak dotąd), **`cols`** (1 lub 2 kolumny sekcji), **`flat`** (płaski, zwarty wygląd sekcji).
* **`minimal`**: sekcje w **2 kolumnach** (CSS `columns`, `break-inside-avoid`; tylko gdy panel ma ≥ 560 px po uwzględnieniu skali), **wąski podgląd (300 px) po prawej** – ustawienia dostają całą resztę okna, więc Drukarka, Kopie, Kolor, Strony, Rozmiar i Orientacja są widoczne naraz bez przewijania (wzór: klasyczne okno „Drukuj” czytników PDF). Sekcja „Po wydrukowaniu” jest zwinięta, Profile / Papier / Dupleks / Zaawansowane / Strona po stronie – ukryte (wracają z paska „Ukryte sekcje” lub z menu Układ).
* **`minimalBottom`** (nowy): to samo, ale **podgląd na dole** (230 px).
* Menu **Układ**: przełącznik „Kolumny ustawień: 1 / 2”, suwak „Szerokość podglądu” (przy podglądzie po lewej/prawej; „automatyczna” = poprzednie zachowanie), pozostałe układy bez zmian. Przeciągnięcie rozdzielacza przy stałej szerokości podglądu zmienia `previewW`. Zapisane w `localStorage` układy minimalistyczne bez pola `cols` są ładowane na nowo (migracja w `loadLayout`).

### 19.7 Nowe funkcje
* **Wyszukiwanie zaawansowane** (`lib/advSearch.ts`, `components/AdvancedSearchDialog.tsx`; Ctrl+Shift+F, Edycja, „Wszystkie narzędzia”, pasek Ctrl+F → „Zaawansowane…”): zakres *bieżący dokument / wszystkie otwarte karty / pliki z dysku* (pliki są tylko czytane przez pdf.js); *Szukaj w*: **tekst stron** (także własne teksty z „Edytuj PDF”), **zakładki** (z pliku i własne), **komentarze** (komentarze programu, odpowiedzi i adnotacje zapisane w pliku); opcje: **całe słowa** (`\p{L}\p{N}_` – działa z polskimi literami), wielkość liter, wyrażenia regularne. Wyniki: grupy per plik, filtr rodzaju, fragment z podświetleniem, „Kopiuj wyniki”; kliknięcie przechodzi do strony (`openInViewer`) i otwiera pasek Znajdź z frazą (zdarzenie `pdfforge:find-query`). Ostatnie wyniki są pamiętane do zamknięcia programu. Pasek Znajdź (`FindBar`, `lib/find.ts`) ma teraz opcję **Całe słowa**.
* **Sprawdzanie pisowni** (`lib/spell.ts`, `lib/spell.worker.ts`, `components/SpellDialog.tsx`; Shift+F7 – F7 przełącza lewy pasek): nspell + słowniki Hunspell **polski i angielski wbudowane w program** (offline), uruchamiane w **Web Workerze** (polski słownik parsuje się ok. 8 s – interfejs się nie zawiesza). Sprawdza tekst stron i komentarze; pomija adresy / e-maile, WIELKIE LITERY i słowa z cyframi (opcje); lista błędnych słów z liczbą wystąpień, kontekstem i propozycjami (kopiowanie), *Pomiń / Pomiń wszystkie / Dodaj do słownika*, zakładka „Mój słownik” (localStorage `pdfforge.userDict.v1`). Tekst zapisany w pliku PDF nie jest poprawiany automatycznie (do tego służy „Edytuj PDF”). **Rozmiar:** słowniki (~5 MB) zwiększyły `dist/index.html` do ok. 14 MB.
* **Pasek właściwości** (`components/PropertiesBar.tsx`, `layout.propbar`; Ctrl+E, Widok → Pasek właściwości, polecenie `propbar`): pod paskiem narzędzi; dla zaznaczonego komentarza – kolor (+ własny), grubość, krycie, usuń; przy aktywnym narzędziu komentarzy – kolor nowych; w pozostałych przypadkach – plik, strona, rozmiar w mm, obrót, liczba komentarzy. Edycja tekstu ma nadal własny panel (`EditPanel`).
* **PDF/A i PDF/X** (`lib/pdfStandards.ts`, `components/StandardsDialog.tsx`; Plik → Zapisz jako inny → PDF/A, PDF/X; Plik → Narzędzia pliku; „Wszystkie narzędzia”): standardy **PDF/A-1b, 2b, 3b, PDF/X-1a:2001, X-3:2002, X-4**. *Sprawdź zgodność* → raport ✅/⚠/❌ (szyfrowanie, czcionki nieosadzone, JavaScript, przezroczystość, załączniki, OutputIntent, XMP, `/ID`, nagłówek wersji, TrimBox / ArtBox, Trapped). *Konwertuj i zapisz*: XMP z identyfikatorem standardu, **profil sRGB ICC generowany programowo** (`srgbProfile()`, sprawdzony biblioteką lcms), OutputIntent (`GTS_PDFA1` / `GTS_PDFX`), `/ID`, daty Info = XMP, usunięcie JS i akcji dodatkowych, usunięcie przezroczystości (A-1, X-1a, X-3), usunięcie załączników (poza A-3), TrimBox / BleedBox, `Trapped=False`, `GTS_PDFXVersion`, zapis bez strumieni obiektów, nagłówek `%PDF-1.4 / 1.3 / 1.6`; po konwersji raport jest liczony ponownie na wyniku. **Ograniczenia (uczciwie):** nie osadza brakujących czcionek, nie zamienia RGB → CMYK (X-1a), nie naprawia uszkodzonych plików; pełną zgodność potwierdź walidatorem (veraPDF, Preflight). Testowane w Node (konwersja → ponowna kontrola → plik się ładuje).

### 19.8 Porównanie – stan list (`lista.md`, `porownanie.md`)
Co **doszło** i jest już ✅ / ◐ (nie szukaj tego w ❌): Ostatnio otwierane, Portfolio, Panel zakładek (✅), Szyfrowanie, Stemple podpisów w wydruku, Wyszukiwanie zaawansowane, Sprawdzanie pisowni, Pasek właściwości, PDF/A i PDF/X (◐), Podziel dokument, Kadruj, Tło, Usuń ukryte informacje, Bates, układ Drukuj „Minimalistyczny”.
Co **zostaje ❌** (największe luki – kandydaci do następnej wersji): Przywróć (ostatnia zapisana wersja), układy widoku (jedna / dwie strony, tryb odczytu), poprzedni / następny widok, linijki i siatka, panele załączników / warstw, czytaj na głos, wielokąt / chmurka / pole tekstowe / gumka w komentarzach, **redagowanie**, **porównywanie plików**, zastąp strony, etykiety stron, edytor pól formularza, zatwierdź wszystkie podpisy, podsumowanie komentarzy, pomiar, kreator operacji, dostępność (znaczniki), eksport do Word / Excel / PowerPoint, konwersja Office → PDF, instalator NSIS / autoaktualizacja, autozapis, jasny / ciemny motyw, CLI, paleta poleceń.

### 19.9 Do zrobienia (priorytety)
1. **Test w Windows / Electron** (środowisko agenta ma tylko Node i `vite build`; brak przeglądarki z bibliotekami systemowymi): `przygotuj-srodowisko.bat` → `buduj-exe.bat` (metoda 1 i 7) → `PdfForge.exe`; sprawdzić ikonę w Eksploratorze, okno Drukuj (układ „Minimalistyczny” – czy wszystko mieści się bez przewijania w oknie 1100×750), wyszukiwanie zaawansowane (pliki z dysku), pisownię (czas ładowania polskiego słownika), PDF/A (veraPDF).
2. PDF/A: osadzanie czcionek standardowych (zamiana Helvetica / Times na osadzone Arimo / Tinos – są w `@fontsource`), PDF/X-1a: konwersja RGB → CMYK, odczyt i zapis `OutputIntent` z własnego profilu ICC użytkownika, walidacja wbudowana.
3. Pisownia: zamiana poprawek we własnych tekstach i komentarzach z poziomu okna; podkreślanie błędów na żywo w polach komentarzy (`spellCheck` natywny).
4. Wyszukiwanie: zapamiętywanie historii fraz, wyszukiwanie w polach formularza i załącznikach, zastępowanie tekstu.
5. Pasek właściwości: właściwości zaznaczonego tekstu / obrazu / łącza (dziś – panel „Edytuj PDF”), blokowanie komentarza.
6. Z 17.7 i 15.6: wynik wektorowy drukarki PDF, hasło przy zwykłym „Zapisz”, przeciąganie zakładek, File System Access API dla „Ostatnio otwierane”, schemat pól portfolio.
7. Z `lista.md` ❌ (punkt 19.8): redagowanie, porównywanie plików, układy widoku, etykiety stron, jasny motyw.
8. Zmniejszenie `dist/index.html` (14 MB): ładowanie słowników z pliku obok EXE zamiast wbudowania.

## 20. Stan i lista kontrolna – wersja 20 (poprzedni stan)
1. **Nazwa i numer:** PdfForge **20** (`package.json` 20.0.0, folder `PdfForge20`). Następna wersja = `PdfForge21` (zmień wszystkie miejsca z 19.2).
2. **Struktura:** płasko w jednym folderze: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`, `.gitattributes`, `README.md`, `agents.md`, `lista.md`, `porownanie.md`. **Brak powłoki Next.js.** `desktop/icon-master/` i `desktop/build/` zawierają wygenerowaną ikonę (odtwarzaną automatycznie).
3. **Zależności:** `pdfjs-dist` **6.5.438** (przypięte), nowe: `nspell`, `dictionary-pl`, `dictionary-en`, `@types/nspell`; usunięte: `next`, `pg`, `drizzle-orm`, `dotenv`, `eslint*`, `@tailwindcss/postcss`, `postcss`.
4. **Nowe pliki:** `scripts/make-icon.mjs`, `scripts/preflight.mjs`, `.gitattributes`, `src/lib/advSearch.ts`, `spell.ts`, `spell.worker.ts`, `pdfStandards.ts`, `src/components/AdvancedSearchDialog.tsx`, `SpellDialog.tsx`, `StandardsDialog.tsx`, `PropertiesBar.tsx`. **Zmienione:** `scripts/check-icon.mjs`, 4 × `.bat` (wywołanie `preflight.mjs`), `lib/pdf.ts` (`destroyPdf`), `PrintDialog.tsx`, `PrintSections.tsx`, `PrintLayoutMenu.tsx`, `lib/printLayout.ts`, `lib/find.ts`, `FindBar.tsx`, `ViewerView.tsx`, `lib/layout.ts` (`propbar`), `MenuBar.tsx`, `lib/commands.tsx`, `App.tsx`, `AppDialogs.tsx` (pomoc), `bookmarks.ts` (eksport `pageIndexOf`), `vite.config.ts`, `tsconfig.json`.
5. **Sprawdzono:** `npx tsc --noEmit` bez błędów; `npm run build` → jeden plik `dist/index.html` (~14 MB); `inspectPdf` / `convertToStandard` w Node (PDF/A-1b, A-2b, X-4: raport po konwersji bez błędów poza nieosadzoną czcionką standardową, plik ładuje się w pdf-lib); profil ICC wczytany przez lcms (transformacja sRGB→sRGB = tożsamość); słownik polski (`kompytery` → `komputery`).
6. **Nie sprawdzono:** wyglądu w prawdziwej przeglądarce / Electronie / Windows (brak bibliotek systemowych dla przeglądarki w środowisku agenta), działania `.bat` w Windows (zmiany w nich ograniczono do jednej linii `preflight` na plik), ładowania słownika w Workerze w przeglądarce. Patrz 19.9 pkt 1.
7. `README.md` (sekcja „Wersja 20”), `lista.md`, `porownanie.md` i ten plik zaktualizowane – zgodnie z poleceniem stałym nr 7.

## 21. Zmiany – wersja 21 (PdfForge21: poprawiony układ „Minimalistyczny” okna Drukuj, menu „Układ”, paleta poleceń, usunięcie nazw firm)

### 21.1 Przegląd obecnej budowy (stan `a4/21` z GitHuba) i sposób pracy
* Przejrzano cały projekt (~130 tys. linii: `src/` 100+ plików, `desktop/`, `scripts/`, 4 pliki `.bat`, 4 pliki `.md`). **Niczego nie budowano od nowa** – wszystko to rozwinięcie istniejących plików. Pliki `.bat`, `desktop/` (w tym `afterPack.cjs`, `main.cjs`, `preload.cjs`, `package.json`), `scripts/` oraz `.gitattributes` zostały **zachowane**; ikonę EXE potwierdził `node scripts/check-icon.mjs` („OK”).
* W repozytorium `a4/21` leżała znów **powłoka Next.js** (`next.config.ts`, `src/app/`, `src/db/`, `postcss.config.mjs`, `drizzle.config.json`, `eslint.config.mjs`, `.tmp/`, `package.json` z `next`, `pg`, `drizzle-orm`). Zgodnie z sekcją 19.1 **nie jest ona potrzebna** (aplikacja = Vite + Electron, `npm run build` = `vite build`), więc w tej wersji jej nie przenoszono – jeśli wróci po wgraniu z GitHuba, usuń ją (lista w ramce na początku pliku). Na kod aplikacji nie ma ona wpływu (`tsc` i `vite build` przechodzą bez niej).
* `npx tsc --noEmit` i `npm run build` przechodzą bez błędów → jeden plik `dist/index.html` (~14 MB: słowniki pisowni + qpdf-wasm).

### 21.2 Okno Drukuj – układ „Minimalistyczny” (przyczyna problemu ze zrzutów ekranu i naprawa)
* **Objaw:** w układzie minimalistycznym pojawiał się **poziomy pasek przewijania**, prawa kolumna była **ucięta** (np. „Pionowa / Pozioma”, „Gotowe ustawienia…”, „Margines: (dodatkowy, jeśli większy niż obsz…”), a nazwy sekcji w menu „Układ” były urwane („Rozmiar i obsługa stron (Dopasuj / …”), do tego lista sekcji wymagała przewijania.
* **Przyczyna:** sekcje szły w kolumnach CSS (`columnCount: 2`), a wiersze miały sztywne szerokości (`124px + 82px + 200px`) i `whitespace-nowrap` – szersze niż kolumna, więc panel miał `overflow-x`. Tytuł sekcji był `shrink-0`, a przyciski ▲▼ ukryte, ale nadal zajmowały miejsce; w menu nazwy miały `truncate`.
* **Naprawa (`PrintDialog.tsx`, `PrintSections.tsx`, `PrintLayoutMenu.tsx`, `printLayout.ts`, `printUi.tsx`, `index.css`):**
  * panel ustawień: `overflow-x-hidden` + `overflow-y-auto`; **dwie jawne kolumny** (`grid grid-cols-2`) zamiast kolumn CSS; sekcje dzielone przez `SECTION_WEIGHT` (`printLayout.ts` – przybliżona wysokość każdej sekcji; zwinięta = 0,6) z zachowaniem kolejności; dwie kolumny od szerokości panelu ≥ 600 px (po uwzględnieniu skali), poniżej – jedna kolumna z przewijaniem pionowym;
  * w układzie „płaskim” (`layout.flat`) siatki „etykieta + pole” mają `grid-cols-[auto_minmax(0,1fr)]` (zmienna `g2` w `body()`), a wiersze „Obszar drukarki” / „Margines” **zawijają się** (`flex-wrap`); klasa `.pd-flat` (w `index.css`) daje `max-width: 100%` polom i `overflow-wrap: break-word`;
  * nagłówek sekcji: tytuł zawija się (`flex-1`, bez `truncate`), podsumowanie zwiniętej sekcji pod tytułem (nie jest ucinane), przyciski ▲▼ i „ukryj” **nakładają się** na nagłówek po najechaniu (nie zabierają miejsca);
  * `Check`, przyciski radio: `shrink-0` (kontrolka nie jest ściskana przez długi tekst);
  * pasek „Ukryte sekcje” leży pod obiema kolumnami na całą szerokość (poprzednio w prawej kolumnie i ucinany);
  * menu **Układ**: panel 760 px w **dwóch kolumnach** (lewa: gotowe układy + własny układ ze zwartymi suwakami; prawa: sekcje okna), nazwy zawijane (bez `truncate`), wysokość ograniczona do widocznego obszaru (`maxHeight: calc(100vh - …)`) tylko jako zabezpieczenie.
* **Nie sprawdzono wizualnie w prawdziwej przeglądarce** (środowisko agenta nie ma bibliotek systemowych dla Chromium) – zmiany sprawdzono typami i budową. **Do przeklikania:** okno Drukuj → Układ → Minimalistyczny w oknie ok. 1190×790 i w węższym (≈ 900 px) oraz przy powiększeniu 125 % systemu.

### 21.3 Nazwy firm – usunięte z programu
* Interfejs: ekran główny – przełącznik **„Klasyczny / Jak A”** (`components/AHome.tsx`, dawniej plik o nazwie z nazwą firmy; typ `HomeStyle = "classic" | "a"`, wartość w `localStorage` `pdfforge.homeStyle` = `a`; stary zapis wraca do „Klasyczny”). Teksty w `CommentsExtras.tsx`, `pdfCrypto.ts` (opisy algorytmów), `pdfStandards.ts`, `portfolio.ts`, `fileAnnots.ts` – bez nazw firm.
* Dane: `src/data/trustAnchors.json` – etykiety „grupa A” (nazwy podmiotów) zapisane jako „A …”; dane certyfikatów (base64) bez zmian.
* Identyfikatory techniczne – `src/lib/vendorNames.ts`: `SIG_FILTER` (wartość `/Filter` w podpisie – używają `signing.ts`, `timestamp.ts`), `XMP_NS_*` (przestrzenie nazw XMP – `pdfStandards.ts`), `GROUP_A_NAME` (dopasowanie nazw w certyfikatach – `sigKinds.ts`). Składane z fragmentów, żeby w kodzie nie było jawnej nazwy. **Nie zmieniaj ich wartości** – psuje to zgodność podpisów i PDF/A z innymi czytnikami.
* `scripts/build-trust.mjs` – adresy list zaufania składane z fragmentów (stała `V`), grupa „A” rozpoznawana wyrażeniem budowanym w locie.
* Pliki `.md` – brak nazw firm (wszędzie **A**).

### 21.4 Nowe: paleta poleceń (Ctrl+K) – `components/CommandPalette.tsx`
* Samodzielny komponent zamontowany w `App.tsx` (obok `PasswordPrompt`), własny skrót Ctrl/⌘+K. Korzysta z istniejącego rejestru `CATALOG` / `COMMANDS` (`lib/commands.tsx`), `cmdDisabled` i `Ctx` – **nie ma osobnej listy poleceń**: nowe polecenie dodane do rejestru jest w palecie automatycznie.
* Wyszukiwanie: słowa po spacji (wszystkie muszą pasować), bez wielkości liter i bez polskich znaków (`fold`), ranking: początek nazwy > fragment nazwy > kategoria / opis. ↑ ↓ – wybór, Enter – uruchom, Esc / klik poza oknem – zamknij. Polecenia wymagające otwartego pliku są wyszarzone. Skrót dopisany w „Pomoc → skróty” (`AppDialogs.tsx`).

### 21.5 Środowisko i zależności
* Środowisko agenta ma własne `package.json` / `vite.config.ts` (Vite 7) – zależności projektu dodano poleceniem `npm install` (w tym `pdfjs-dist@6.5.438` przypięte dokładnie). W `a4/21/package.json` zostają wersje z repozytorium (Vite 8 itd.); żadne API Vite 8 nie jest w kodzie wymagane (build przechodzi też na Vite 7).
* Wersje: `desktop/package.json` → `21.0.0`, komentarz w `scripts/preflight.mjs` → `PdfForge21`.

### 21.6 Do zrobienia (priorytety – od najważniejszych)
1. **Test w Windows / Electron:** `przygotuj-srodowisko.bat` → `buduj-exe.bat` → `PdfForge.exe`; okno Drukuj w układzie „Minimalistycznym” (21.2), ikona w Eksploratorze, paleta poleceń, wydruk na prawdziwą drukarkę.
2. Okno Drukuj: **automatyczne dopasowanie skali panelu do wysokości okna** (żeby w małych oknach też nie trzeba było przewijać pionowo) – dziś poniżej szerokości 600 px / przy małej wysokości panel przewija się w pionie.
3. Z `lista.md` największe ❌: Przywróć (ostatnia zapisana wersja), układy widoku (jedna / dwie strony, tryb odczytu), redagowanie, porównywanie plików, etykiety stron, edytor pól formularza, autozapis, motyw ciemny, ponowne otwarcie zamkniętej karty, CLI.
4. PDF/A: osadzanie czcionek standardowych, PDF/X-1a: RGB → CMYK (patrz 19.9).
5. Drukarka PDF: wynik wektorowy; szyfrowanie certyfikatowe; plakietka statusu podpisów z własnym wyglądem w wydruku (patrz 15.6).
6. Zapisywanie zaszyfrowanego pliku zwykłym „Zapisz” z zachowaniem hasła i algorytmu oryginału.

## 22. Stan i lista kontrolna – wersja 21 (poprzedni stan)
1. **Struktura płaska:** `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat` (`uruchom`, `buduj-exe`, `debuguj-exe`, `przygotuj-srodowisko`), `README.md`, `agents.md`, `lista.md`, `porownanie.md`, `.gitattributes`. Brak plików Next.js (patrz 21.1).
2. **Nowe pliki w v21:** `src/lib/vendorNames.ts`, `src/components/CommandPalette.tsx`; zmieniono nazwę pliku ekranu głównego na `AHome.tsx` (komponent `AHome`). **Zmienione:** `PrintDialog.tsx`, `PrintSections.tsx`, `PrintLayoutMenu.tsx`, `printUi.tsx`, `printLayout.ts` (`SECTION_WEIGHT`), `index.css` (`.pd-flat`), `App.tsx`, `AppDialogs.tsx`, `signing.ts`, `timestamp.ts`, `sigKinds.ts`, `pdfStandards.ts`, `pdfCrypto.ts`, `portfolio.ts`, `fileAnnots.ts`, `CommentsExtras.tsx`, `trustAnchors.json`, `build-trust.mjs`, `preflight.mjs`, `desktop/package.json`, oraz wszystkie cztery pliki `.md`.
3. `npx tsc --noEmit` i `npm run build` bez błędów → jeden plik `dist/index.html`.
4. **`lista.md`** (✅ Paleta poleceń, poprawiony układ minimalistyczny, dziennik v21), **`porownanie.md`** (tabela + dziennik v21), **`README.md`** (sekcje „Wersja 20” i „Wersja 21”) i ten plik zaktualizowane – zgodnie z ZASADĄ NR 1 (ramka na początku pliku).
5. W programie brak nazw firm; w `.md` – **A** (ZASADA NR 2).
6. **Nie przetestowano** w prawdziwej przeglądarce / Electronie / Windows (środowisko agenta: Node, brak Chromium) – patrz 21.6 pkt 1.

## 23. Zmiany – wersja 23 (PdfForge23: prawdziwy „Zapisz”, pusty PDF, menu Plik, Preferencje i skróty, panel boczny, właściwości drukarki, pamięć „strona po stronie”, szybkie A3)

### 23.1 Przegląd obecnej budowy (stan `a4/23` z GitHuba) i sposób pracy
* Przejrzano cały projekt i **rozwinięto istniejące pliki** – nic nie zbudowano od nowa. Pliki `.bat`, `desktop/`, `scripts/`, `.gitattributes` zostały zachowane (CRLF w `.bat` sprawdzone: liczba `\r` = liczba linii). Powłoki Next.js nie ma.
* Środowisko agenta ma własny `package.json` – zależności projektu dodano przez `npm install`; `package.json` → `23.0.0`, `desktop/package.json` → `23.0.0`.
* Polecenia użytkownika z tej wersji (z zrzutami): (1) „Właściwości” drukarki ma pokazać okno systemowe + wybór, (2) rozbudować Preferencje, (3) pusty PDF, (4) „Zapisz” ma zapisywać (nadpisanie) i pokazać okno, „Zapisz jako” ma otworzyć okno w miejscu pliku, (5) komunikaty błędów zapisu, (6) wydruk strona po stronie: ustawienia mają działać i być pamiętane, pasek przewijania arkuszy, (7) szybsze A3, (8) ustawienia w panelu bocznym, (9) skróty klawiaturowe / więcej opcji + menu Plik jak na zrzucie.

### 23.2 Zapis i otwieranie (`lib/fileIO.ts`, `store.tsx`, `desktop/main.cjs`, `desktop/preload.cjs`, `components/FileDialogs.tsx`)
* **Miejsce pliku (`Origin`)**: przy otwarciu (`store.openFiles` → `registerOrigin(docId, file)`) zapamiętywana jest ścieżka (EXE: `webUtils.getPathForFile` / `recentFiles.setFilePath` / `rememberFilePath`) albo `FileSystemFileHandle` (Chrome / Edge: `showOpenFilePicker` w `pickPdfFilesWithHandles`, przeciąganie: `getAsFileSystemHandle` w `fileRead.filesFromTransfer`). Wszystkie wejścia plików w `App.tsx` idą przez `openPicker`; `AHome` woła `pickFiles()`.
* **`store.save(docId, asName?, encrypt?, mode?)`**: bez nazwy i z znanym `Origin` → `writeToOrigin` (nadpisanie); z nazwą albo `mode:"as"` albo bez `Origin` → `saveWithDialog` (okno systemowe). Wynik to `SaveOutcome` → `store.saveReport` → `SaveResultDialog` (sukces: tylko gdy `prefs.showSaveDialog`; błąd: zawsze). Po sukcesie dokument dostaje nazwę z dysku i `dirty:false`.
* **EXE (IPC)**: `pdfforge:write-file` (`writePdfSafe`: kontrola `W_OK` i `r+` → kopia `.bak` (opcja) → plik tymczasowy `*.pdfforge-tmp` → `rename`; zwraca `code` jak `EBUSY`/`EPERM`/`EACCES`/`ENOENT`/`ENOSPC`) i `pdfforge:save-file-as` (natywne `showSaveDialog` z `defaultPath` = folder pliku źródłowego, `showOverwriteConfirmation`). Typy w `vite-env.d.ts`.
* **Komunikaty błędów**: `explainSaveError(name, code, raw)` – plik zajęty (`EBUSY`, `NoModificationAllowedError`, `InvalidStateError`…), brak uprawnień / tylko do odczytu, brak folderu, brak miejsca, za długa nazwa, blokada okna (`SecurityError` → pobranie pliku), anulowanie (bez okna). Okno: „Spróbuj ponownie”, „Zapisz jako inny plik…”.
* Przeglądarki bez File System Access API: `downloadFallback` (folder Pobrane) – okno wyniku mówi o tym wprost.
* **Pusty PDF**: `store.newBlank(opts)` (`NewPdfOptions`: `w`,`h` w pt, `pages` 1–500, `name`) + `NewPdfDialog` (`FileDialogs.tsx`); wejścia: menu Plik → Utwórz, **menu przycisku „+” na pasku kart** (`TabBar.tsx`: Utwórz plik PDF / Połącz pliki / Otwórz pliki), polecenie `newblank` (paleta), skrót `new` (Ctrl+N).

### 23.3 Menu Plik i Preferencje (`MenuBar.tsx`, `lib/prefs.ts`, `lib/keymap.ts`, `components/PreferencesDialog.tsx`)
* Menu **Plik** ma kolejność jak w czytnikach PDF (zrzut od użytkownika): Otwórz…, Otwórz ostatnie pliki ▸, Utwórz ▸, Połącz pliki, Zapisz, Zapisz jako…, Zapisz jako inny ▸, Eksportuj plik PDF ▸, Zabezpiecz hasłem, Poproś o podpisy, Udostępnij plik (Web Share), Drukuj…, Szukaj ▸, Wytnij/Kopiuj/Wklej (PDF lub link ze schowka), Cofanie… ▸, Opcje formularza ▸, Widok ▸ / Okno ▸ / Pomoc ▸ (te same listy co w menu głównym – podpinane w pętli po `menus`), Preferencje…, Ochrona ▸, Właściwości dokumentu…, Zamknij aplikację. Zachowano też: „Otwórz z adresu URL”, „Narzędzia pliku”, „Ekran główny”, „Zamknij plik / wszystkie”. Podpowiedzi skrótów biorą się z `hintFor(id)` (aktualne skróty użytkownika).
* **`lib/prefs.ts`** – jedno miejsce na ustawienia (`localStorage` `pdfforge.prefs.v1`): `getPrefs()`, `setPrefs()`, `usePrefs()`, `resetPrefs()`, `openPreferences(kategoria)`. Nowe ustawienie = pole w `Prefs` + `DEFAULT_PREFS` + kontrolka w `PreferencesDialog`. Działające: widok po otwarciu (`startView`), ostrzeżenie przy zamknięciu, liczba ostatnich plików (`recentLimit`), okno po zapisie, pytanie przed nadpisaniem, kopia `.bak`, folder „Zapisz jako”, rozmiar miniatur Organizuj, panel boczny (miniatury, numery, szerokości zakładek / komentarzy), tryb „Właściwości” i „Zaawansowane” drukarki, pamiętanie „strona po stronie”, jakość podglądu wydruku, szybkie duże strony, liczba równoległych miniatur.
* **Skróty klawiaturowe** – `lib/keymap.ts` (`KEY_ACTIONS`, `comboOf`, `actionFor`, `setCombo`, `conflictOf`). `App.tsx` zamienia klawisze na kombinację i wykonuje akcję (`switch (act.id)`); `CommandPalette` używa akcji `palette`. **Zmiana domyślnych:** Preferencje = **Ctrl+K** (jak w czytnikach PDF), paleta poleceń = **Ctrl+Shift+K**, nowy plik = Ctrl+N, Ctrl+Shift+Z = ponów. Nowa akcja: dopisz do `KEY_ACTIONS` + `case` w `App.tsx`.

### 23.4 Panel boczny (`ViewerView.tsx`, `SidePanelSettings.tsx`, `BookmarksPanel.tsx`, `CommentsPanel.tsx`)
* Koło zębate na pasku bocznym (oraz „Ustawienia panelu bocznego…” w menu kontekstowym paska): rozmiar miniatur (małe / średnie / duże: `THUMB_DIMS`), numery stron, otwieranie z dokumentem, szerokości paneli zakładek i komentarzy (prop `width`); link do Preferencje → Panel boczny.

### 23.5 Okno Drukuj (`PrintDialog.tsx`, `lib/printMemory.ts`, `lib/printStamps.ts`, `lib/pdf.ts`)
* **Właściwości drukarki**: `openProps()` / `openAdvanced()` – według `prefs.propsMode` (`system` → `desktop.openDriverDialog(printer,"preferences")`, `app` → okno PdfForge, `ask` → małe okno wyboru) oraz `prefs.advancedSystem`. W przeglądarce (bez mostka EXE) zawsze okno PdfForge z wyjaśnieniem. Błąd okna systemowego → automatyczny powrót do okna PdfForge.
* **Pamięć „strona po stronie”** – `Rules` są indeksowane numerem strony, więc zmiana kolejności / dodanie pliku w „Organizuj strony” przesuwała ustawienia, a zamknięcie okna Drukuj kasowało je. `printMemory.ts`: `saveRules(doc, rules)` zapisuje je pod `PageItem.id`, `loadRules(doc)` przelicza z powrotem na bieżące numery (usunięte strony odpadają). Zapis przy każdej zmianie reguł w `PrintDialog`; wyłączane w Preferencjach; „Zapomnij wszystkie” = `clearAllPageRules()`. Pod podsumowaniem wydruku widać listę stron pominiętych (`skippedNums`), żeby zgodność podglądu i wydruku była jawna (plan `planJob` jest jedynym źródłem arkuszy dla podglądu i wydruku).
* **Pasek przewijania arkuszy** pod strzałkami „Arkusz N z M”.
* **A3 i duże pliki:** (a) `buildPrintPdf` – pamięć wyniku per stan dokumentu (`WeakMap`) i **szybka ścieżka `pristineBytes`** (plik bez zmian, bez podpisów → do wydruku idą bajty źródła, bez składania pdf-lib); (b) podgląd: dpi dopasowane do długiej krawędzi arkusza (`previewDpi`: ok. 1250 px; A3 ≈ 75 dpi zamiast 110), **pamięć gotowych arkuszy** (do 16, unieważniana przy zmianie dokumentu) i renderowanie następnego arkusza „na zapas”; (c) `loadSource` pobiera rozmiary stron partiami po 12 równolegle; (d) miniatury dużych stron 340 px zamiast 460 px; kolejka miniatur respektuje `prefs.maxConcurrentThumbs`. Sam wydruk nadal używa wybranego DPI.

### 23.6 Do zrobienia (priorytety)
1. **Test w Windows / Electron:** `przygotuj-srodowisko.bat` → `buduj-exe.bat`; „Zapisz” na pliku otwartym w innym czytniku (komunikat „plik jest otwarty”), „Zapisz jako” w folderze pliku, „Właściwości” → okno sterownika (po zamknięciu okna system nie zwraca zmian do programu – ustawienia sterownika obowiązują przy druku), wydruk 2 wybranych stron z „strona po stronie” na prawdziwej drukarce (porównaj z podglądem).
2. **Nie przetestowano w prawdziwej przeglądarce** (środowisko agenta: Node, bez Chromium): okna Preferencje / Zapisano / Utwórz PDF, menu „+”, File System Access – sprawdź ręcznie w Chrome i Edge.
3. Wydruk strona po stronie: reguły są pamiętane w pamięci programu (do zamknięcia) – trwały zapis między uruchomieniami wymaga trwałych identyfikatorów stron (np. zapis pod nazwą pliku + numerem strony).
4. Skróty: `Ctrl+F`, `Ctrl+C`, strzałki widoku itp. są wciąż stałe (nieobjęte `KEY_ACTIONS`).
5. Z `lista.md`: Przywróć (ostatnia zapisana wersja), układy widoku, redagowanie, porównywanie plików, etykiety stron, autozapis, motyw ciemny, ponowne otwarcie zamkniętej karty, CLI; PDF/A osadzanie czcionek; szyfrowanie certyfikatowe.

## 24. Stan i lista kontrolna – wersja 23 (poprzedni stan)
1. **Struktura płaska:** `package.json` (23.0.0), `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat` (bez zmian, CRLF), `README.md`, `agents.md`, `lista.md`, `porownanie.md`, `.gitattributes`. Brak powłoki Next.js.
2. **Nowe pliki v23:** `src/lib/prefs.ts`, `keymap.ts`, `fileIO.ts`, `printMemory.ts`, `src/components/FileDialogs.tsx` (`SaveResultDialog`, `NewPdfDialog`), `PreferencesDialog.tsx`, `SidePanelSettings.tsx`. **Zmienione:** `store.tsx`, `App.tsx`, `MenuBar.tsx`, `TabBar.tsx`, `ViewerView.tsx`, `BookmarksPanel.tsx`, `CommentsPanel.tsx`, `PrintDialog.tsx`, `AppDialogs.tsx`, `AHome.tsx`, `CommandPalette.tsx`, `lib/commands.tsx`, `lib/pdf.ts`, `lib/printStamps.ts`, `lib/fileRead.ts`, `lib/recentFiles.ts`, `vite-env.d.ts`, `desktop/main.cjs`, `desktop/preload.cjs`, `scripts/preflight.mjs` (komentarz).
3. `npx tsc --noEmit` i `npm run build` bez błędów → jeden plik `dist/index.html`.
4. `lista.md`, `porownanie.md`, `README.md` („Wersja 23”) i ten plik zaktualizowane – zgodnie z ZASADĄ NR 1. W programie brak nazw firm; w `.md` – **A**.
5. **Nie przetestowano** w prawdziwej przeglądarce / Electronie / Windows (patrz 23.6 pkt 1–2).

## 25. Zmiany – wersja 24 (PdfForge24: naprawa budowania EXE, okno Drukuj – liczby stron, pasek arkuszy, powiększanie podglądu, „strona po stronie” wyraźniej)

### 25.1 Przegląd obecnej budowy (stan `a4/24` z GitHuba) i sposób pracy
* Przejrzano cały projekt (160 plików, flat: `package.json`, `vite.config.ts`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`) i **rozwinięto istniejące pliki** – nic nie zbudowano od nowa. `.bat`, `desktop/`, `scripts/` zostały (CRLF w `.bat` bez zmian).
* Środowisko agenta jest szkieletem Next.js (patrz „WYJĄTEK z wersji 24” na górze) – projekt wgrano płasko do korzenia, a powłokę zostawiono jako adapter podglądu (`src/app/route.ts` serwuje `dist/index.html`).
* Polecenia użytkownika z tej wersji: (1) naprawić błędy `buduj-exe.bat` (AUTOMAT – metody 1, 2, 3), (2) okno Drukuj: usunąć listę pominiętych stron pod podsumowaniem, liczby stron mają zgadzać się ze „strona po stronie” (3 zamiast 10), (3) niebieskie i zielone podsumowanie – opcja w ustawieniach, domyślnie wyłączona, (4) nowy pasek przeskakiwania arkuszy (jak w klasycznym oknie drukowania – przeskok na dowolny arkusz), (5) podgląd: powiększanie / zmniejszanie / okno, (6) „strona po stronie” – wyraźniejsze strony przy przybliżeniu.

### 25.2 Naprawa budowania EXE – przyczyny (z logu użytkownika)
* **Metoda 1** (`ETARGET @noble/curves@^2.5.2`): wersja 2.5.2 (i `lucide-react` 1.95.0) wyszły TEGO SAMEGO dnia; npm użytkownika (okres karencji nowych wydań / opóźnione lustro) jej nie widzi. Składowisko w systemie kopiowało sam `package.json` bez lockfile, więc npm za każdym razem rozwiązywał `^` od nowa.
  Naprawa: **dokładne (przypięte) wersje** wszystkich zależności wybrane z datą sprzed 2026-11-15 (`npm install --before=2026-11-15 -E …`), np. `@noble/curves` 2.4.0, `lucide-react` 1.73.0, `node-forge` 1.4.3, `@fontsource/*` 5.3.0; dołączony `package-lock.json`; `scripts/toolchain.mjs` kopiuje do składowiska `package-lock.json` i odchudzony `package.json` (funkcja `leanPackageJson`, lista `SHELL_DEPS`), a skrót instalacji liczy z obu plików.
* **Metoda 2** (`Missing script: "build:app"`): `buduj-exe.bat` wołał skrypt, którego nie było → dodano `build:app` (= `vite build`) i `dev:app`.
* **Metoda 3** (`Failed to resolve entry for package "lucide-react"`): skutek wcześniejszej, przerwanej instalacji (niepełny `node_modules`); po przypięciu wersji i lockfile instalacja jest powtarzalna. Gdyby błąd wrócił: usuń `node_modules` i `%LOCALAPPDATA%\PdfForge\toolchain` i uruchom `buduj-exe.bat 7`.
* **Zasada na przyszłość:** nowych zależności NIE dopisuj jako `^najnowsza` – przypinaj wersję sprzed co najmniej tygodnia (`npm install --before=<data> -E pakiet`) i commituj `package-lock.json`.

### 25.3 Okno Drukuj (`PrintDialog.tsx`, nowy `PrintPreviewTools.tsx`, `lib/prefs.ts`, `PreferencesDialog.tsx`)
* **Liczby stron zgodne ze „strona po stronie”:** `printableAll` / `printableSel` / `printableNums` (strony z `rules[n].skip` nie są liczone). „Wszystkie (N)”, „Zaznaczone strony (N)”, „Bieżąca strona (n) – pominięta”, podsumowanie sekcji „Strony do wydruku”, komunikat przy zakresie. Obok „Wszystkie” dopisek „z 10 · 7 pominięto w „strona po stronie”” i przycisk **„Przywróć pominięte strony”** (`restoreSkipped` – usuwa klucz `skip`, żeby strona nie liczyła się jako „z własnymi ustawieniami”). Lista „Pominięte w …: str. …” pod podsumowaniem została **usunięta** (`skippedNums` nie istnieje).
* **Podsumowania pod podglądem** (niebieskie „Część stron jest zmniejszana…”, zielone „Podpisy cyfrowe: N stempli…”): ustawienia `prefs.printNoteScale` i `prefs.printNoteSign` (**domyślnie `false`**), kontrolki w Preferencje → Drukowanie → „Podsumowania pod podglądem”. Stemple i skalowanie działają tak samo niezależnie od ustawienia.
* **Pasek arkuszy `SheetNav`:** przyciski `<` `>` w ramkach, własny suwak (`role="slider"`, uchwyt prostokątny, znaczniki dla ≤ 40 arkuszy), klik / przeciąganie **przeskakuje od razu** na wskazany arkusz (obliczenie z pozycji kursora), pole numeru „Arkusz [N] z M”, klawisze ←/→, PageUp/PageDown (krok ≈ 10 % arkuszy), Home/End. Podgląd renderuje się z opóźnieniem 120 ms, więc przeskoki nie uruchamiają renderowania pośrednich arkuszy.
* **Podgląd `PreviewViewer`:** `−` `+` (×1,25), „Dopasuj”, „1:1” (96 dpi), „200%”, Ctrl + kółko, dwuklik, przeciąganie (przesuwanie); zakres 50 %–600 % względem „Dopasuj”. **Rozdzielczość rośnie z przybliżeniem:** `resMul` (1 / 2 / 3) mnoży `previewDpi` i wchodzi do klucza pamięci arkuszy (`previewKey` → `|x${resMul}`); duże okno ma dodatkowo ×1,6. Przycisk **„Powiększ okno”** otwiera `ResizableWindow` (`storageKey="printbig"`, `z=160`) z tym samym podglądem i paskiem arkuszy; Esc zamyka najpierw duże okno (`!bigView` w obsłudze Esc).
* Wspólne elementy małego i dużego podglądu: `hwOverlay` (obszar poza zasięgiem drukarki), `hwLegend`, `faceInfo`.

### 25.4 „Wydruk strona po stronie” (`PrintPagesDialog.tsx`, `PageFace.tsx`, `lib/printMemory.ts`)
* `PageFace` ma prop `sharp` – gdy miniatura ma > ~260 px (× DPR), na wierzchu rysowany jest `PageCanvas` (pełna rozdzielczość, kafelkowanie dużych stron), a nie stała miniatura 340–460 px. Siatka ma klasę `pc-scroll`, żeby kafelkowanie znało przewijany kontener. Skala siatki 30–600 % (przycisk „Duże” = 320 %).
* **Lupa** na miniaturze (przycisk przy najechaniu) i **dwuklik** → duży podgląd jednej strony (`peek`, ← → Esc; obsługa klawiszy w fazie przechwytywania, żeby Esc nie zamknął całego okna). Strony pominięte: ikona oka w białym kółku, `opacity-60 grayscale` zamiast `opacity-35`.
* **Trwała pamięć:** `printMemory.ts` oprócz pamięci w programie (`PageItem.id`) zapisuje reguły w `localStorage` (`pdfforge.pageRules.v1`) pod kluczem `nazwa pliku źródłowego | rozmiar | numer strony w pliku` (`durableKey`, `getSource`); limit 3000 wpisów; „Zapomnij wszystkie” czyści oba zapisy. Strony puste i bez pliku źródłowego nie są zapisywane trwale.

### 25.5 Do zrobienia (priorytety)
1. **Test w Windows:** `przygotuj-srodowisko.bat` → `buduj-exe.bat 7` (AUTOMAT) – po zmianach powinna przejść metoda 1; wydruk dwóch wybranych stron z „strona po stronie” na prawdziwej drukarce (zgodność z podglądem – oba biorą arkusze z `planJob`).
2. **Nie przetestowano w prawdziwej przeglądarce** (środowisko agenta: Node, bez Chromium; sprawdzono tylko `tsc`, `vite build`, `next build`): wygląd i obsługa `SheetNav`, `PreviewViewer` (przeciąganie, Ctrl + kółko), duże okno podglądu, lupa w „strona po stronie” – obejrzyj w Chrome / Edge.
3. Powiększanie podglądu przybliża względem środka widoku; brak przybliżania „do kursora” (Ctrl + kółko).
4. Skróty: `Ctrl+F`, `Ctrl+C`, strzałki widoku itp. są wciąż stałe (nieobjęte `KEY_ACTIONS`); skróty ←/→ pasek arkuszy działają tylko po fokusie na pasku.
5. Z `lista.md`: Przywróć (ostatnia zapisana wersja), układy widoku, redagowanie, porównywanie plików, etykiety stron, autozapis, motyw ciemny, ponowne otwarcie zamkniętej karty, CLI; plakat i broszura w oknie Drukuj; PDF/A osadzanie czcionek; szyfrowanie certyfikatowe.

## 26. Stan i lista kontrolna – wersja 24 (poprzedni stan)
1. **Struktura płaska + adapter podglądu:** `package.json` (24.0.0, zależności przypięte), `package-lock.json`, `vite.config.ts` (`css.postcss.plugins: []`), `tsconfig.json` (Vite + Next), `index.html`, `src/` (aplikacja + `src/app`, `src/db` jako powłoka podglądu), `desktop/` (24.0.0), `scripts/`, 4 pliki `.bat` (bez zmian, CRLF), `README.md`, `agents.md`, `lista.md`, `porownanie.md`, `.gitattributes`.
2. **Nowe pliki v24:** `src/components/PrintPreviewTools.tsx` (`SheetNav`, `PreviewViewer`), `src/app/route.ts` (adapter podglądu). **Zmienione:** `PrintDialog.tsx`, `PrintPagesDialog.tsx`, `PageFace.tsx`, `PreferencesDialog.tsx`, `lib/prefs.ts` (`printNoteScale`, `printNoteSign`), `lib/printMemory.ts`, `scripts/toolchain.mjs`, `vite.config.ts`, `tsconfig.json`, `package.json`, `package-lock.json`, `desktop/package.json`.
3. `npx next typegen`, `npx tsc --noEmit`, `npm run build` (→ `dist/index.html` jednym plikiem + `next build`) i `build_and_start` bez błędów.
4. `lista.md`, `porownanie.md`, `README.md` („Wersja 24”) i ten plik zaktualizowane – zgodnie z ZASADĄ NR 1. W programie brak nazw firm; w `.md` – **A**.
5. **Nie przetestowano** w prawdziwej przeglądarce / Electronie / Windows (patrz 25.5 pkt 1–2).

## 27. Zmiany – wersja 25 (PdfForge25: inteligentna, wektorowa drukarka „PdfForge PDF”, menu dopasowane do wysokości okna)

### 27.1 Przegląd obecnej budowy (stan `a4/25` z GitHuba) i sposób pracy
* Pobrano repozytorium (`danerx77/a4`, folder `25`, 156 plików, układ płaski: `package.json`, `vite.config.ts`, `index.html`, `src/`, `desktop/`, `scripts/`, 4 pliki `.bat`) i **rozwinięto istniejące pliki** – nic nie zbudowano od nowa; `.bat`, `desktop/`, `scripts/`, ikona EXE i struktura folderów **nie zostały ruszone** (poza numerem wersji w `package.json` i `desktop/package.json`).
* Przejrzano: okno Drukuj (`PrintDialog.tsx`), silnik (`printEngine.ts` – `planJob` / `renderSheet`), drukarkę PDF (`pdfPrinter.ts`, `printerProps.ts`, `printStamps.ts`), menu (`MenuBar.tsx`, `Menu.tsx`), eksport (`export.ts`, `annotExport.ts`, `bookmarks.ts`).
* Polecenia użytkownika z tej wersji: (1) pliki `.bat` itp. mają zostać, (2) dokończyć i ulepszyć projekt na istniejącym kodzie, (3) przejrzeć budowę i zaktualizować `agents.md` (na końcu), (4) **menu „Plik” jest za duże w mniejszym oknie** (dolne pozycje – „Zamknij wszystkie”, „Zamknij aplikację” – wychodzą poza ekran; zrzuty pokazują, jak ma wyglądać całe menu), to samo menu panelu bocznego (Komentarz / Zakładki / Strony…), (5) **drukarka „PdfForge PDF” zapisywała stronę jako obraz, także tekst** – ma działać jak „A PDF”: tekst jako tekst.

### 27.2 Inteligentna drukarka „PdfForge PDF” – wynik wektorowy (`lib/vectorPdf.ts`, `lib/textLayer.ts`, `lib/pdfPrinter.ts`, `PrintDialog.tsx`, `PrinterDialogs.tsx`)
* **Przyczyna problemu:** `PrintDialog.start()` renderował każdy arkusz przez `renderSheet()` (canvas → JPEG / PNG), a `sheetsToPdf()` wstawiał te obrazy do PDF-a. Tekst nigdy nie trafiał do wyniku jako tekst.
* **Nowa ścieżka:** `planToVectorPdf()` bierze **ten sam plan wydruku** (`planJob` → `JobPlan.faces[].spec.placements`), ale zamiast renderować – osadza strony źródłowego PDF-a (`PDFDocument.embedPages`, jedno wywołanie = wspólne zasoby, CropBox jako BBox) i rysuje je macierzą wyliczoną z `Placement` (skala, położenie, **obrót strony 0/90/180/270**, przycięcie do komórki `clip`). Wejście: `buildPrintPdf(doc).bytes` (PDF z wbudowanymi zmianami i stemplami – to samo, co widzi podgląd).
* **Co zachowane:** wiele stron na arkuszu (nup), skala / dopasowanie, własny papier, ramki nup, margines drukarki, kopie / duplex / kolejność (z `planJob`), **kolor / skala szarości / czarno-biały** (szarość i B&W = pełnostronicowy prostokąt z blendem `/Color` i szarością 0.5 → odcienie szarości bez utraty tekstu; **czarno-biały z progiem nie jest wektorowy – w wektorze to szarość**, informacja w oknie), oszczędzanie tonera (biała nakładka 45 %), **negatyw** (blend `/Difference` z bielą), **lustro** (macierz odbicia), znak wodny (prawdziwy tekst, czcionka Arimo z polskimi znakami przez `FontSet`), znaczniki cięcia (linie), linia informacyjna, metadane (`addInfo`), szyfrowanie (`encryptPdf` na gotowych bajtach).
* **Adnotacje i pola formularza:** `embedPage` kopiuje tylko treść strony, więc `flattenAppearances()` dopisuje do zawartości strony źródłowej strumienie `AP /N` (pozycja z `Rect`, `BBox`, `Matrix`; stan z `/AS`; flagi: `print` przy „Dokument i znaczniki”, `!NoView` przy „Wszystko jak na ekranie”, nic przy „Sam dokument”; `Link` i `Popup` pomijane).
* **Hiperłącza i zakładki:** linki URI i `GoTo` z jawnym `Dest` są przenoszone na arkusze (położenie przeliczone macierzą, przycięte do komórki; cel = pierwszy arkusz zawierający stronę; bez trybu lustra); zakładki: `collectOutline(doc)` → `writeOutline()` z mapą „strona dokumentu → pierwszy arkusz”.
* **Kiedy raster:** `rasterReason()` – `cfg.smart === false` (ustawienie „Tryb wyniku” w Właściwości drukarki → Ustawienia PdfForge PDF), „Drukuj jako obraz” (`s.asImage`), jasność / kontrast ≠ 100 %. Także **awaria** trybu wektorowego (wyjątek → `console.warn` i stara ścieżka rastrowa). Raster dostaje **niewidoczną warstwę tekstu** (`textLayer.ts`, `addInvisibleText`: tekst z pdf.js, tryb renderowania 3, odstęp znaków dopasowany do szerokości oryginału; pomijana przy lustrze; `cfg.textLayer`, domyślnie włączona).
* **UI:** w oknie Drukuj nad polem szyfrowania (tylko drukarka „PdfForge PDF”) jest pasek: zielony „Inteligentna drukarka – wynik wektorowy…” albo żółty „Wynik jako obraz. <powód>” z linkiem „Wyłącz / Włącz tryb inteligentny”. W Właściwości → Ustawienia PdfForge PDF: pole „Tryb wyniku” (checkbox wektorowy + checkbox warstwy tekstu). Nowe pola `PdfPrinterSettings`: `smart`, `textLayer` (oba domyślnie `true`; stare zapisy w `localStorage` dostają wartości domyślne przez scalanie).
* **Sprawdzono w Node** (pdf-lib + pdf.js legacy, skrypt jednorazowy): tekst w wyniku jest tekstem i leży w oczekiwanych współrzędnych (1-up, 2-up, strona obrócona o 90°, strona z dziedziczonymi zasobami i przesuniętym CropBoxem), adnotacja z `AP` jest w treści, linki URI / GoTo mają poprawne `Rect`, warstwa tekstu rastra daje te same współrzędne. **Nie sprawdzono wizualnie** (brak Chromium w środowisku agenta) – zwłaszcza blendy `/Color` (szarość) i `/Difference` (negatyw) w różnych czytnikach.

### 27.3 Menu dopasowane do wysokości okna (`lib/menuFit.ts`, `MenuBar.tsx`, `Menu.tsx`)
* **Przyczyna:** `Dropdown` w `MenuBar.tsx` i `List` w `Menu.tsx` nie znały wysokości okna (menu „Plik” ma ~27 pozycji ≈ 950 px; podmenu miały tylko `max-h-[80vh]`, a menu główne nic).
* **Rozwiązanie:** hook `useMenuFit(ref, "below" | "free" | "sub", count)` mierzy menu przed narysowaniem i stosuje kolejno: gęstość 0 (zwykła – jak w dużym oknie) → 1 (zwarta) → 2 (najzwarta, 12 px) → `max-height` z przewijaniem. Podmenu mają `position: fixed` wyliczone z prostokąta pozycji nadrzędnej (przerzucenie na lewo przy braku miejsca, przesunięcie w górę, własne `max-height`), więc przewijanie / `overflow` menu nadrzędnego ich nie ucina. `Menu` (menu podręczne, menu panelu bocznego z zrzutu) po zagęszczeniu ustawia się ponownie w oknie (`ResizeObserver`). Reakcja na zmianę rozmiaru okna: gęstość wraca do 0 i jest liczona od nowa.
* **Nie sprawdzono wizualnie** w przeglądarce – do przeklikania: Plik w oknie o wysokości ≈ 600 / 700 / 900 px, podmenu „Otwórz ostatnie pliki”, prawy klik na pasku panelu bocznego.

### 27.4 Budowanie i środowisko
* `package.json`: `build` = `vite build` (poprzednio `next build` + `prebuild` – kończyło się błędem bez `.env` z `DATABASE_URL`), `dev` = `vite`, `start` = `vite preview`; powłoka Next.js: `build:next`, `dev:next`, `start:next`. Wersja `25.0.0` (także `desktop/package.json`). Zależności bez zmian (przypięte, `package-lock.json` bez zmian poza wersją).
* Nowe pliki: `src/lib/vectorPdf.ts`, `src/lib/textLayer.ts`, `src/lib/menuFit.ts`. Zmienione: `PrintDialog.tsx`, `PrinterDialogs.tsx`, `lib/pdfPrinter.ts`, `MenuBar.tsx`, `Menu.tsx`, `package.json`, `desktop/package.json`, `README.md`, `lista.md`, `porownanie.md`, `agents.md`.
* **Zasada na przyszłość:** nowej logiki wydruku do PDF nie dopisuj do ścieżki rastrowej – rozwijaj `vectorPdf.ts` (np. nowe opcje `PrinterProps` powinny mieć odpowiednik wektorowy albo dopisek w `rasterReason`).

### 27.5 Do zrobienia (priorytety – od najważniejszych)
1. **Test w prawdziwej przeglądarce / Windows:** wydruk do „PdfForge PDF” (w Chrome / Edge i w EXE) – tekst zaznaczalny, wygląd szarości (`/Color`) i negatywu (`/Difference`) w Acrobacie, Edge, Chrome, pdf.js; menu Plik w niskim oknie; `przygotuj-srodowisko.bat` → `buduj-exe.bat 7`.
2. Czarno-biały **z progiem** w trybie wektorowym (dziś = szarość; prawdziwy próg wymaga rastra) – ewentualnie osobna opcja „B&W jako rysunek (obraz)”.
3. Wektorowy: nagłówek / stopka z „Plik → Nagłówek i stopka” są już w `buildPdf`; nie ma natomiast przeniesienia **etykiet stron**, nazwanych miejsc docelowych (`/Dests`, linki do nazw), załączników i warstw (OCG) – do dodania w `vectorPdf.ts`.
4. Znak wodny wektorowy jest rysowany run-ami czcionek (`FontSet`), więc przy znakach spoza łaciny może być pocięty na kilka fragmentów tekstu; można zaznaczyć go jako artefakt (`/Artifact`).
5. Raster: warstwa tekstu nie obsługuje lustra; brak OCR dla stron bez tekstu (skany) – można dołączyć `tesseract.js` (już w zależnościach).
6. Z `lista.md` największe ❌: Przywróć (ostatnia zapisana wersja), układy widoku, redagowanie, porównywanie plików, etykiety stron, autozapis, motyw ciemny, ponowne otwarcie zamkniętej karty, CLI; plakat i broszura w oknie Drukuj; PDF/A osadzanie czcionek; szyfrowanie certyfikatowe.
7. Skróty `Ctrl+F`, `Ctrl+C`, strzałki widoku itp. wciąż stałe (nieobjęte `KEY_ACTIONS`); powiększanie podglądu wydruku Ctrl + kółko nie przybliża „do kursora”.

## 28. Stan i lista kontrolna – wersja 25 (aktualny stan – czytaj jako ostatni)
1. **Struktura płaska + adapter podglądu:** `package.json` (25.0.0, zależności przypięte, `build` = `vite build`), `package-lock.json`, `vite.config.ts` (`css.postcss.plugins: []`), `tsconfig.json` (Vite + Next), `index.html`, `src/` (aplikacja + `src/app`, `src/db` jako powłoka podglądu), `desktop/` (25.0.0), `scripts/`, 4 pliki `.bat` (bez zmian, CRLF), `README.md`, `agents.md`, `lista.md`, `porownanie.md`, `.gitattributes`.
2. **Nowe pliki v25:** `src/lib/vectorPdf.ts` (`planToVectorPdf`, `flattenAppearances`, `rasterReason`, `canVector`), `src/lib/textLayer.ts` (`addInvisibleText`), `src/lib/menuFit.ts` (`useMenuFit`, `rowPad`, `sepMargin`). **Zmienione:** `PrintDialog.tsx` (ścieżka wektorowa w `start()`, pasek trybu, warstwa tekstu w rastrze), `PrinterDialogs.tsx` (pole „Tryb wyniku”), `lib/pdfPrinter.ts` (`smart`, `textLayer`, parametr `beforeSave`), `MenuBar.tsx`, `Menu.tsx`, `package.json`, `desktop/package.json`.
3. `npx tsc --noEmit` i `npm run build` (→ `dist/index.html` jednym plikiem, ≈ 14 MB) bez błędów. Moduły wydruku sprawdzone w Node (pdf-lib + pdf.js).
4. `lista.md`, `porownanie.md`, `README.md` („Wersja 25”) i ten plik zaktualizowane – zgodnie z ZASADĄ NR 1. W programie brak nazw firm; w `.md` – **A**.
5. **Nie przetestowano** w prawdziwej przeglądarce / Electronie / Windows (patrz 27.5 pkt 1). Kolejny agent: zacznij od 27.5 i od listy ❌ w `lista.md`.


## 29. Zmiany – wersja 27 (PdfForge27: nowy silnik Word → PDF wysokiej wierności + drugi tryb „Office / LibreOffice” jak w czytnikach PDF)

### 29.1 Przegląd obecnej budowy (stan `a4/27` z GitHuba) i sposób pracy
* Pobrano repozytorium (`danerx77/a4`, folder `27`: Vite + React + Electron, pliki `.bat`, `desktop/`, `scripts/`) i **rozwinięto istniejące pliki** – nic nie zbudowano od nowa. `.bat`, `desktop/`, ikona EXE i struktura folderów bez zmian (do `desktop/main.cjs` i `preload.cjs` dopisano tylko nowe IPC).
* Przejrzano: `convertToPdf.ts` (stary, uproszczony silnik: DOCX → płaska lista bloków, czcionki tylko Arimo/Tinos/Cousine/Noto), `store.tsx` (otwieranie plików), `ConvertDialogs.tsx`, `prefs.ts`, `PreferencesDialog.tsx`, `desktop/main.cjs`, `preload.cjs`.
* Polecenia użytkownika: (1) `.bat` itp. mają zostać, (2) dokończyć i ulepszyć na istniejącym kodzie, (3) przejrzeć budowę i zaktualizować `agents.md` na końcu, (4) **Word → PDF źle odczytywał plik**: 2 strony w Wordzie → 4 w PdfForge, rozjechany tekst, zjedzone wcięcia i punkty list, inne formatowanie, przesunięte zdjęcia, (5) sprawdzić jak robią to `storytold/pdfcraft`, `PDFCraftTool/pdfcraft` i A (uruchamia Worda / Excela), (6) **dodać drugi tryb jak w A (uruchamianie Worda, Excela itd.), zostawić obecny, a włączanie / wyłączanie ma być w ustawieniach.**

### 29.2 Przyczyny błędów starego silnika (diagnoza)
1. **Czcionka:** domyślny font Worda to Calibri, a stary silnik rysował wszystko Arimo (= Arial), który jest ok. 10 % szerszy → inne łamanie wierszy i więcej stron.
2. **Brak stylów:** nie czytał `docDefaults`, stylów (`basedOn`), odstępów akapitów (`spacing before/after/line`), wcięć (`ind`), więc tekst nie miał marginesów ani interlinii z pliku. Rozmiar tylko z `w:sz` bezpośrednio w przebiegu.
3. **Listy:** tylko „kropka albo numer” bez prawdziwej numeracji (`abstractNum`/`lvl`), bez wcięć wiszących i zagnieżdżeń.
4. **Obrazy:** wszystkie jako osobne bloki pod tekstem – pozycje `wp:anchor`, zawijanie, kadrowanie (`a:srcRect`) ignorowane.
5. **Tabele:** komórki jako goły tekst – bez szerokości kolumn, scalania, obramowań, cieniowania, formatowania.
6. Brak nagłówków / stopek / numerów stron, sekcji (orientacja, rozmiar), kolumn, tabulatorów, justowania, kontroli wdów i sierot.

### 29.3 Nowy silnik Word → PDF (`lib/docxParse.ts`, `lib/docxLayout.ts`, `lib/docxFonts.ts`, `lib/docxFontsVite.ts`, `src/fonts/*.ttf`)
* **Parser** (`docxParse.ts`, `parseDocxModel`): pełne rozwiązywanie stylów (docDefaults → styl tabeli (+ style warunkowe: pierwszy wiersz, pasy, pierwsza kolumna) → styl akapitu (`basedOn`) → styl znaku → formatowanie bezpośrednie), czcionki i kolory z motywu (`theme1.xml`), numeracja (`numbering.xml`: formaty dec/litery/rzymskie/punkt, `startOverride`, wcięcia poziomów, sufiks tab/spacja), tabele (siatka, `gridSpan`, `vMerge`, obramowania, cieniowanie, marginesy komórek, wysokość wiersza, nagłówek powtarzany), obrazy w tekście i **zakotwiczone** (`wp:anchor`: pozycja względem strony/marginesu/akapitu, wyrównanie, zawijanie: kwadrat / góra-dół / za tekstem, odstępy), kadrowanie `srcRect`, VML (`v:imagedata`), pola `PAGE` / `NUMPAGES`, hiperłącza zewnętrzne (adnotacje Link), pola tekstowe (treść zachowana jako akapity), sekcje (`sectPr`: rozmiar, orientacja, marginesy, kolumny, `titlePg`, nagłówki / stopki per sekcja, `evenAndOddHeaders`).
* **Układ** (`docxLayout.ts`, `renderDocx`): łamanie wierszy z prawdziwymi szerokościami czcionek, interlinia (auto / dokładnie / co najmniej) liczona z metryk czcionki jak w Wordzie, odstępy akapitów (suma „po” + „przed”, `contextualSpacing`, pominięcie „przed” na początku strony po miękkim łamaniu), wcięcia (lewe/prawe/pierwszego wiersza/wiszące), **tabulatory** (lewy / środkowy / prawy / dziesiętny + wypełnienie kropkami), justowanie, indeksy, kapitaliki, rozstrzelenie, podświetlenie, przekreślenie, cieniowanie i ramki akapitu, zawijanie tekstu wokół obrazów, tabele (podział wiersza w dozwolonych miejscach, powtarzanie nagłówka), kolumny, wdowy / sieroty, „zachowaj z następnym” / „zachowaj wiersze razem”, `pageBreakBefore`, łamanie strony / kolumny, nagłówki i stopki (z logo zakotwiczonym), dwa przebiegi gdy jest `NUMPAGES`.
* **Czcionki** (`docxFonts.ts`): metrycznie zgodne zamienniki – **Carlito = Calibri**, **Caladea = Cambria**, Arimo = Arial, Tinos = Times New Roman, Cousine = Courier New; z pogrubieniem i **prawdziwą kursywą**; tabela nazw → rodzina + współczynnik szerokości (np. Arial Narrow 0,82, Verdana 1,1, Aptos → Carlito ×1,05). Ligatury wyłączone (jak w Wordzie liczenie szerokości). Czcionki ładowane leniwie (`docxFontsVite.ts`, `import.meta.glob ?inline`).
* **Ważne – czcionki Carlito / Caladea (`src/fonts/*.ttf`):** pochodzą z `@fontsource/carlito|caladea` (WOFF2), **ale** podzbiory WOFF2 psuły osadzanie (fontkit), więc zostały przekonwertowane do TTF (fonttools: bez hintingu, z unikalnymi nazwami PostScript) i są osadzane **w całości** (`subset: false`, `Face.canSubset`). Unikalne nazwy są potrzebne, bo dwa osadzone fonty o tej samej nazwie (latin + ext) psuły wyświetlanie w niektórych przeglądarkach PDF (znaki „ż ć ę…” znikały). Nie zamieniaj tego z powrotem na podzbiory bez testu w pdf.js / Acrobacie.
* **Wywołanie:** `convertToPdf.ts → docxHighFidelity()` (przy błędzie wraca do starego uproszczonego silnika – `parseDocx` + `renderFlow`, zostawiony jako awaryjny). XLSX / PPTX / ODT / RTF / HTML nadal na starym silniku (patrz 29.7).
* **Testy poza przeglądarką:** `npx tsx` + `jsdom` (DOMParser) + generator DOCX z biblioteki `docx` + `pymupdf` do rysowania stron (skrypty w `/tmp` nie są w repo – wzorzec: `parseDocxModel(JSZip)` → `renderDocx(model, loader)` z loaderem czytającym `src/fonts` i `@fontsource`). Sprawdzono: listy, tabele, obrazy w tekście i zakotwiczone z zawijaniem, nagłówek / stopka z numerem strony („Strona 1 z 3”), tabulator z kropkami, hiperłącze, sekcja pozioma z 2 kolumnami, polskie znaki.

### 29.4 Drugi tryb: Microsoft Office / LibreOffice (jak w A) – `lib/officeConvert.ts`, `desktop/main.cjs`, `desktop/preload.cjs`
* **Jak działa A:** uruchamia zainstalowanego Worda / Excela / PowerPointa (automatyzacja COM) i każe mu wyeksportować PDF – dlatego wynik jest identyczny jak w Wordzie. `PDFCraftTool/pdfcraft` robi to LibreOffice skompilowanym do WebAssembly (ciężkie, ~100 MB, bez gwarancji wierności), `storytold/pdfcraft` nie ma Word → PDF w przeglądarce. PdfForge ma teraz **oba podejścia**: własny silnik (zawsze dostępny) i program zewnętrzny (EXE).
* **IPC:** `pdfforge:office-detect` (rejestr `HKCR\Word|Excel|PowerPoint.Application\CLSID`, szukanie `soffice`) i `pdfforge:office-convert` ({name, data, engine}) → zapis do katalogu tymczasowego → **Word** `ExportAsFixedFormat(…, 17)`, **Excel** `ExportAsFixedFormat(0, …)`, **PowerPoint** `SaveAs(…, 32)` przez PowerShell (`-EncodedCommand`, ścieżki w zmiennych środowiskowych `PF_IN` / `PF_OUT` – bez problemów z cudzysłowami) → w razie braku / błędu **LibreOffice** `soffice --headless --convert-to pdf` (z osobnym profilem w katalogu tymczasowym) → odczyt PDF i sprzątanie. Obsługuje też `.doc`, `.xls`, `.ppt`, `.odp`, `.docm`, `.xlsm`… (formaty, których silnik wbudowany nie czyta – `OFFICE_ONLY_EXT`).
* **Włączanie / wyłączanie w ustawieniach:** Preferencje → Ogólne → „Konwersja do PDF”: **Metoda konwersji** (Wbudowana (domyślnie) / Microsoft Office i LibreOffice / Automatycznie) + przełącznik „Gdy Office / LibreOffice zawiedzie – użyj silnika wbudowanego” (`prefs.ts`: `convMode`, `convFallback`). Ta sama lista jest w oknie „Konwertuj na PDF…” (z informacją, co wykryto). Dotyczy też otwierania i przeciągania plików (`store.tsx` woła `convertToPdf`, które czyta preferencje).
* W przeglądarce (bez EXE) tryb Office jest niedostępny – używany jest silnik wbudowany (komunikat w oknie).
* **Nie przetestowano** na Windows z prawdziwym Office (środowisko agenta to Linux) – skrypty PowerShell napisano wg dokumentacji COM; pierwszy test: `debuguj-exe.bat` → Preferencje → Konwersja → Office → otwórz `.docx`.

### 29.5 Pozostałe zmiany
* Usunięto z powłoki podglądu `src/app/page.tsx` (szablon kolidował z `route.ts` – `next build` kończył się błędem „Conflicting route and page at /”).
* Zależności: dodano `@fontsource/carlito`, `@fontsource/caladea` (źródło czcionek; TTF leżą w `src/fonts`). Wersja `27.0.0` (`package.json`, `desktop/package.json`).
* `convertToPdf(fileName, data, { mode? })` – nowy parametr; `TO_PDF_EXT` zawiera teraz też formaty „tylko Office”.

### 29.6 Przegląd budowy – skrót (stan po v27)
`src/lib`: `convertToPdf.ts` (router konwersji; stary silnik uproszczony: XLSX/PPTX/ODF/RTF/HTML/MD/CSV/JSON/TXT), `docxParse.ts` + `docxLayout.ts` + `docxFonts.ts` + `docxFontsVite.ts` (Word), `officeConvert.ts` (most do EXE), pozostałe jak w sekcjach 3–27. `src/components`: `ConvertDialogs.tsx` (wybór metody), `PreferencesDialog.tsx`. `desktop/main.cjs`: nowe IPC `pdfforge:office-*`.

### 29.7 Do zrobienia (priorytety – od najważniejszych)
1. **Test na Windows z Office:** tryb „Office” (Word / Excel / PowerPoint przez COM) i LibreOffice; przy dużych plikach dodać pasek postępu i anulowanie; ewentualnie cache instancji Worda.
2. **Porównać silnik wbudowany z prawdziwym plikiem Worda** (strony, łamanie) – szczególnie: czcionki spoza listy (zastępniki), Aptos, WordArt / SmartArt / wykresy (nie są rysowane), kształty `wps`, przypisy dolne i końcowe (dziś tylko indeks w tekście, treść przypisów pominięta), sąsiedztwo tabel zagnieżdżonych, tabele scalane pionowo przez granicę strony, kolumny wyważone w sekcji ciągłej, spis treści z polami, kontrola zmian (ślady), ramki `w:framePr`, obrót / odbicie obrazów, tło strony, znaki wodne z nagłówka, równania (dziś tekst liniowy).
3. Przenieść na nowy silnik także **XLSX** (szerokości kolumn, formaty liczb, scalenia, obramowania, ustawienia strony „dopasuj do szerokości”), **PPTX** (układy, wzorce slajdów, tekst z autodopasowaniem) i **ODT / RTF** (dziś uproszczone).
4. Obrazy EMF / WMF / TIFF (dziś rysowana ramka-zamiennik; GIF / BMP / WebP przez canvas tylko w przeglądarce).
5. Pozostałe punkty z 27.5 (test wektorowej drukarki w Acrobacie, czarno-biały z progiem, etykiety stron, OCR dla skanów) i lista ❌ z `lista.md`.

## 30. Stan i lista kontrolna – wersja 27 (aktualny stan – czytaj jako ostatni)
1. **Struktura płaska + adapter podglądu:** `package.json` (27.0.0; `build` = `vite build && next build`, `start` = `next start`), `vite.config.ts`, `index.html`, `src/` (aplikacja + `src/app` (tylko `route.ts`, `api/health`, `layout.tsx`, `globals.css`), `src/db`), `desktop/` (27.0.0), `scripts/`, 4 pliki `.bat` (bez zmian, CRLF), `README.md`, `agents.md`, `lista.md`, `porownanie.md`.
2. **Nowe pliki v27:** `src/lib/docxParse.ts`, `docxLayout.ts`, `docxFonts.ts`, `docxFontsVite.ts`, `officeConvert.ts`, `src/fonts/*.ttf` (16 plików Carlito / Caladea). **Zmienione:** `convertToPdf.ts`, `prefs.ts`, `PreferencesDialog.tsx`, `ConvertDialogs.tsx`, `desktop/main.cjs`, `desktop/preload.cjs`, wersje, cztery pliki `.md`.
3. `npx tsc --noEmit`, `npm run build` i `build_and_start` przechodzą. Silnik Word → PDF sprawdzony na plikach testowych (Node + pymupdf), **nie** na prawdziwych plikach Worda; tryb Office / LibreOffice **niesprawdzony** (brak Windows / Office w środowisku).
4. `lista.md`, `porownanie.md`, `README.md` („Wersja 27”) i ten plik zaktualizowane (ZASADA NR 1). W programie brak nazw firm; w `.md` – **A**.
5. Kolejny agent: zacznij od 29.7 i od listy ❌ w `lista.md`.

## 31. Zmiany – wersja 29 (PdfForge29: zaznaczanie tekstu i zdjęć, naprawa Word → PDF i PDF → Word)

### 31.1 Przegląd obecnej budowy (stan `a4/29` z GitHuba) i sposób pracy
* Rozwinięto istniejący kod; struktura płaska, `desktop/`, `scripts/` i pliki `.bat` zostały. Aplikacja: Vite + React (`src/main.tsx`, `App.tsx`, `store.tsx`, `lib/`, `components/`), EXE: Electron (`desktop/`), podgląd w chmurze: adapter Next.js (`src/app`).
* **Znalezione:** w repozytorium nie było folderu `src/fonts` (pliki binarne nie zostały wysłane). `package.json` miał wersję 28, a dokumentacja kończyła się na 27 – przyjęto numer 29.
* **Pierwszy raz sprawdzono w prawdziwej przeglądarce** (Chromium / Playwright), a wyniki konwersji porównano wizualnie z LibreOffice 7 (nie z Microsoft Word).

### 31.2 Zaznaczanie w widoku (`components/SelectLayer.tsx`, `index.css` `.textLayer`)
* Przyczyna: widok rysował strony tylko na canvasie (obraz).
* Warstwa tekstu pdf.js + ramki zdjęć (`extractPage` / `grabImage`) i grafik wektorowych (`renderRegionTo`), odnośniki URL, znacznik skanu. Aktywna przy narzędziu „Zaznaczanie” (nie w trybie edycji ani przy rysowaniu komentarzy).
* Sprawdzone: przeciągnięcie myszą, Ctrl+C, kopiowanie obrazu do schowka, Zapisz PNG, strona obrócona o 90°.

### 31.3 Word → PDF (`docxFonts.ts`, `docxFontsVite.ts`, `docxParse.ts`, `docxLayout.ts`, `src/fonts/`)
* `src/fonts/`: Carlito, Caladea (po 4 warianty), DejaVu Sans (zapas) + `LICENCJE.txt`. `.gitattributes`: `*.ttf binary`; `preflight.mjs` ostrzega, gdy plików brakuje.
* Czcionka zapasowa dla brakujących znaków (zamiast „?”); przypisy dolne i końcowe drukowane na dole strony, na której jest odsyłacz (numeracja 1, 2, 3…); wzory OMML jako tekst liniowy z indeksami.
* `desktop/main.cjs`: `ExportAsFixedFormat` z `BitmapMissingFonts=$false` (**nie sprawdzone na Windows**).

### 31.4 PDF → Word (`pdfToDocx.ts`, `convertFrom.ts`, `ConvertDialogs.tsx`)
* Domyślny tryb: `flow`. W `exact` akapity justowane nie mają już sztywnych łamań.
* Podział na kolumny nie przecina stykających się fragmentów jednej linii.

### 31.5 Nazwy i budowanie
* Wersja `29.0.0`. `buduj-exe.bat` (metoda 2) woła `npx vite build`. `next.config.ts` buduje aplikację przed `next build`.
* `dist/index.html` ma ok. 20 MB (czcionki są wbudowane).

### 31.6 Do zrobienia (priorytety)
1. Test na Windows: `buduj-exe.bat 7`, Word → PDF i PDF → Word przez Microsoft Word, schowek i pobieranie w EXE.
2. Test konwersji na prawdziwych dokumentach użytkownika (układy z ramkami, SmartArt, wykresy).
3. Word → PDF: WordArt / SmartArt / wykresy, ramki pól tekstowych; domyślna czcionka dokumentu bez stylów (Word używa Times New Roman, silnik Carlito).
4. PDF → Word: złożone tła i układy magazynowe nadal mogą wymagać poprawek; linki wewnętrzne w widoku.

## 32. Stan i lista kontrolna – wersja 29 (aktualny stan – czytaj jako ostatni)
1. Nowe: `components/SelectLayer.tsx`, `src/fonts/*`. Zmienione: `ViewerView.tsx`, `index.css`, `docxFonts.ts`, `docxFontsVite.ts`, `docxParse.ts`, `docxLayout.ts`, `pdfToDocx.ts`, `convertFrom.ts`, `ConvertDialogs.tsx`, `desktop/main.cjs`, `desktop/package.json`, `scripts/preflight.mjs`, `buduj-exe.bat`, `next.config.ts`, `.gitattributes`, `package.json`.
2. `lista.md`, `porownanie.md`, `README.md` i ten plik zaktualizowane.
3. Przeszły: `npx next typegen`, `tsc --noEmit`, `npm run build`, test w Chromium. **Nie testowano:** Windows, EXE, Microsoft Word.

## 33. Zmiany – wersja 30 (PdfForge30: wierne PDF → Word i Word → PDF, „Konwertuj”, zapis z wyborem miejsca)

### 33.1 Przegląd i przeliczenie obecnej budowy (stan `a4/30`)
* Rozwinięto istniejący kod; struktura płaska, `desktop/`, `scripts/`, pliki `.bat` i folder `T/` (pliki testowe) zostały.
* Rozmiar: `src/lib` 76 plików / ok. 20,2 tys. linii, `src/components` 57 plików / ok. 21,3 tys. linii, `App.tsx` 595, `store.tsx` 826, `desktop/` 5 plików / ok. 1 tys. linii, `scripts/` 7 plików (bez `icon-data.mjs`).
* Warstwy: Vite + React (`src/`), EXE = Electron (`desktop/`), podgląd w chmurze = adapter Next.js (`src/app`, `src/db`, `next.config.ts`).
* **Znalezione:** w repozytorium znów nie było `src/fonts/*.ttf` → Word → PDF pisał „?” zamiast punktorów.

### 33.2 PDF → Word (`lib/pdfToDocx.ts`)
* `mergeLines`: pasek = wypełnienie + obrys (3 linie) – teraz liczona jest pełna grubość (było 0,25 pt zamiast 1,5 pt).
* Układ tabelowy („łamy”) tylko dla prawdziwych łamów (`trueColumns`): listy o wspólnych liniach bazowych = tabulatory. Punktor w środku wiersza zaczyna nową kolumnę.
* Wysokość pojedynczego wiersza nie przekracza odstępu do następnego (błąd nie kumuluje się w dół strony); jeden wiersz nigdy się nie zawija przez prawe wcięcie.
* Długie poziome paski kotwiczone względem własnego akapitu (`separatorsXml`) – przesuwają się z tekstem.

### 33.3 Word → PDF (`docxParse.ts`, `docxLayout.ts`, `docxFonts.ts`, `docxFontsVite.ts`)
* Kształty `wps` (także w grupach) i VML: prostokąt, linia, elipsa, zaokrąglony prostokąt.
* Czcionki z npm; `scripts/vite-woff2-ttf.mjs` zamienia WOFF2 → TTF przy budowaniu (`wawoff2`). Podzbiory i DejaVu ładowane na żądanie.
* Ujemne wcięcia; wysokość linii z samym `<w:br/>`; linia po łamaniu na końcu akapitu; kolumny sekcji ciągłej od miejsca sekcji (`colTop`).

### 33.4 Office / LibreOffice, interfejs, zapis
* `lib/docxFix.ts`: przed wysłaniem do Office / LibreOffice poprawia `Requires="wpg"` → `wps` i VML `#_x0000_t1` → `v:rect` (LibreOffice 7.4 pokazywał paski także bez tego; **przyczyny braku pasków na komputerze użytkownika nie odtworzono**).
* `MenuBar.tsx`: „Konwertuj” odblokowane; „Konwertuj na PDF” dostępne bez otwartego pliku.
* `ConvertDialogs.tsx`: usunięty wybór „Tekst” (zawsze płynne akapity); `lib/saveTarget.ts` – zapis z wyborem miejsca; `desktop/main.cjs` – okno zapisu dla dowolnego rozszerzenia.

### 33.5 Testy
* Node + Chromium (Playwright): `T/c.docx` → PDF wygląda jak `T/c.pdf`; `T/c.pdf` → DOCX po renderze w LibreOffice 7.4 jak oryginał. Dodatkowy dokument (tabela, obraz, lista, 2 łamy) w obie strony.
* W teście przeglądarkowym zapis szedł przez pobieranie (okna wyboru pliku nie da się obsłużyć automatycznie).
* **Nie testowano:** Windows, EXE, `.bat`, Microsoft Word, ONLYOFFICE.

### 33.6 Do zrobienia (priorytety)
1. Windows: `przygotuj-srodowisko.bat` → `buduj-exe.bat`; okno zapisu w EXE; konwersja przez LibreOffice / Word z `T/c.docx` (czy widać paski).
2. Word → PDF: WordArt / SmartArt / wykresy, ramki i pozycje pól tekstowych.
3. PDF → Word: złożone tła i układy magazynowe; test na większej liczbie dokumentów.

## 34. Stan i lista kontrolna – wersja 30 (aktualny stan – czytaj jako ostatni)
1. Nowe: `lib/docxFix.ts`, `lib/saveTarget.ts`, `scripts/vite-woff2-ttf.mjs`; pakiety `wawoff2`, `@fontsource/dejavu-sans`.
2. Zmienione: `pdfToDocx.ts`, `docxParse.ts`, `docxLayout.ts`, `docxFonts.ts`, `docxFontsVite.ts`, `officeConvert.ts`, `ConvertDialogs.tsx`, `MenuBar.tsx`, `desktop/main.cjs`, `scripts/preflight.mjs`, `vite.config.ts`, `src/fonts/LICENCJE.txt`, wersje w `package.json` i `desktop/package.json` (30.0.0).
3. `lista.md`, `porownanie.md`, `README.md` i ten plik zaktualizowane.
