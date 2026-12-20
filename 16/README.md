# PdfCraft

Edytor, organizer i drukarka plików PDF (React + Vite + Tailwind). Wszystko działa lokalnie.

## Uruchamianie (Windows)

| Plik            | Co robi                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| uruchom.bat     | instaluje zależności (1. raz) i uruchamia aplikację w przeglądarce (http://localhost:5173)                       |
| buduj-exe.bat   | buduje aplikację i tworzy przenośny plik `release\PdfCraft.exe` (Electron) z własną ikoną                         |
| debuguj-exe.bat | uruchamia aplikację desktopową z DevTools i logami w konsoli (bez budowania EXE) albo gotowy EXE w trybie debug  |

Wymagany jest Node.js (https://nodejs.org).

### Wersja EXE – otwieranie plików PDF

* Aplikacja używa wersji „legacy” biblioteki pdf.js, która działa także w starszym Chromium wbudowanym w Electron
  (poprzednia wersja otwierała PDF-y w przeglądarce, ale nie w zbudowanym EXE).
* Plik PDF możesz otworzyć też z Eksploratora: przeciągnij go na `PdfCraft.exe` albo wybierz
  *Otwórz za pomocą → PdfCraft.exe*. Jeśli program już działa, plik otworzy się w nowej karcie.
* Ikona: `desktop/build/icon.ico` (okno i plik EXE), `desktop/build/icon.png`.
* W razie problemów uruchom `debuguj-exe.bat` (F12 = DevTools) – błędy są wypisywane w konsoli.

## Funkcje

* Paski: Plik / Edycja / Widok / Podpisz / Okno / Pomoc oraz panel **Wszystkie narzędzia**.
* **Drukuj** (Ctrl+P): zakres stron, kolor / skala szarości / czarno-biały z progiem, druk dwustronny (także od wybranej strony),
  automatyczny dobór papieru, skala, wiele stron na arkuszu, *Drukuj jako obraz*, podgląd na żywo.
* **Wydruk strona po stronie…**: osobne ustawienia dla każdej strony. Dla stron z kilkoma kopiami można wybrać
  *Osobno dla każdej kopii* – kopia 1, 2, 3… mają wtedy własny kolor, papier, dwustronność, orientację i skalę
  (np. kopia 1 w kolorze na A3, kopia 2 czarno-biała na A4). Ustawienia zapisują się jako nazwane profile.
* **Edytuj PDF** (panel jak w Acrobacie): czcionka, rozmiar, kolor, listy punktowane i numerowane, wyrównanie,
  pogrubienie / kursywa / podkreślenie, indeks górny i dolny, interlinia, odstęp znaków, skala pozioma;
  modyfikowanie strony (obrót, wstawienie pustej, usunięcie, wyodrębnienie), dodawanie **tekstu**, **obrazów**,
  **łączy**, **znaku wodnego** oraz **nagłówka i stopki** (Dodaj / Zaktualizuj / Usuń).
* **Połącz pliki**: osobny ekran z krokami *Wybierz pliki → Zmień kolejność stron → Połącz*, widok kafelków / listy /
  wszystkich stron, przeciąganie plików i stron, przeciąganie plików z Eksploratora.

## Nowości

* **Wydruk strona po stronie** – na górze, za *Dwustr. od str.*, są przełączniki **Kopia 1 · 2 · 3…**. Wybrana kopia zmienia widok siatki (kolor / papier / dwustronność dla tej kopii) i ustawienia domyślne. Dla kopii 2, 3… wybierasz **Jak kopia 1** albo **Własne ustawienia** (tak samo w panelu strony: *Źródło ustawień kopii*). Przycisk *Egz. stron* ustawia liczbę kopii wszystkich stron naraz.
* **Skala podglądu** w oknie strona po stronie: suwak 30–320 %, presety *Przegląd / Normalnie / Szczegóły*, wybór liczby kolumn i Ctrl + kółko myszy.
* **Nagłówek i stopka** – podgląd całej strony (z przełącznikiem *Góra i dół*), skala podglądu, **Importuj… / Eksportuj… / Eksportuj wszystkie** zapisanych ustawień (plik `.hfsettings.json`).
* **Drukuj** – wybór **drukarki** (w wersji EXE lista drukarek systemowych i druk bez okna systemowego; w przeglądarce wybór w oknie systemu).
* **Podpisy cyfrowe** (menu *Podpisz*): podpisywanie certyfikatem `.p12 / .pfx` (podpis widoczny lub niewidoczny, PKCS#7 `adbe.pkcs7.detached`), weryfikacja podpisów (integralność, zmiany po podpisaniu, łańcuch certyfikatów), tworzenie własnych certyfikatów, **lista zaufanych certyfikatów** (Dodaj do zaufanych / Pokaż certyfikat / Eksportuj certyfikat, import `.cer/.crt/.pem`).

## Połączone projekty 5 + 6 (ta wersja)

Ta wersja łączy Vite/Electron z `a4/5` (pliki `.bat`, `PdfCraft.exe`) z nowościami z `a4/6` (komentarze jak w Adobe, panel boczny,
pasek podpisów, otwieranie z adresu URL). Next.js nie jest już potrzebny – adres URL jest pobierany przez Electron (IPC `pdfcraft:fetch-url`,
bez CORS i z ochroną SSRF). W przeglądarce działa to tylko dla serwerów z CORS.

* **Podpis elektroniczny – zielony ptaszek**: `Plik → Utwórz → Przykład: Umowa podpisana cyfrowo` (`src/lib/samples.ts`) tworzy PDF z prawdziwym
  podpisem PKCS#7. Status zaczyna jako żółty **?** (podpisujący nieznany) → po **Dodaj do zaufanych** zmienia się na zielony **✓**.
  *Umowa zmieniona po podpisaniu* zawsze zostaje czerwona **✗** (zaufanie nie naprawia uszkodzonego podpisu).
* **Drukowanie jak w Adobe**: *Dopasuj*, *Zmniejsz zbyt duże strony*, *Rzeczywisty rozmiar* i *Własna skala* działają względem obszaru, który drukarka
  faktycznie drukuje (**Obszar drukarki**, domyślnie 4,2 mm). Podgląd pokazuje `Skaluj: xx%`, rozmiar arkusza oraz zakreskowane marginesy drukarki
  (można je wyłączyć). Przy „Rzeczywisty rozmiar” program ostrzega, że zawartość przy brzegu zostanie obcięta.
  Jakość: 150 – **1200 dpi** (domyślnie 300), renderowanie z wygładzaniem, JPEG 98 % / PNG dla czarno-białych; w EXE rozdzielczość trafia też do sterownika.
* **Paski i narzędzia**: przycisk **…** na końcu paska narzędzi → *Dostosuj pasek narzędzi* / *Zresetuj pasek narzędzi*. W menu *Widok* włączysz/wyłączysz
  pasek menu (**F9**), pasek narzędzi (**F8**), pasek kart i pasek podpisów; ustawienia są zapamiętywane.

## EXE

1. Zainstaluj Node.js (https://nodejs.org).
2. Uruchom **`buduj-exe.bat`** – powstanie `release\PdfCraft.exe` (przenośny, bez instalacji).
3. Do szybkiego testu: `uruchom.bat` (przeglądarka) lub `debuguj-exe.bat` (Electron z DevTools).

## Zmiany w tej wersji (7+)

* **Lewy pasek narzędzi** (jak w Acrobacie): strzałka (zaznaczanie), **rączka** (przeciąganie strony), **lupa**, komentarze (z rozwijanym menu narzędzi), rysowanie, edycja PDF, podpis, zapisz / zapisz jako, drukuj oraz przycisk **…** (_Dostosuj pasek narzędzi_ / _Zresetuj pasek narzędzi_ / ukryj). Włączasz go w _Widok → Lewy pasek narzędzi_, klawiszem **F7** albo ikoną klucza nad dokumentem.
* **Poprawka ucinania PDF**: przy dużym powiększeniu lewa część strony była niedostępna (nie dało się jej przewinąć). Teraz cała strona jest osiągalna w poziomie i w pionie.
* **Podpisy jak w Adobe**: na polu podpisu rysowany jest nagłówek („Podpis jest prawidłowy / nieprawidłowy / Poprawność podpisu jest nieznana”), gruby zielony ptaszek z cieniem, czerwone X albo żółty „?” oraz mała plakietka w rogu. Po _Dodaj do zaufanych_ „?” zmienia się na zielony ptaszek; zmieniony dokument zostaje czerwony.
* **Drukowanie**: _Obszar drukarki_ (np. 4,2 mm) i lista _Gotowe ustawienia…_ są w jednej linii. W wersji EXE po wybraniu drukarki program **sam odczytuje** jej obszar druku, największy papier, dupleks i kolor (opcja _Dopasuj ustawienia automatycznie do drukarki_).
* **Czcionki** są wbudowane w aplikację (wcześniej ładowane z nieistniejącego `/fonts`, co psuło przykładowe pliki, nagłówki/stopki i edycję tekstu w EXE).

## Zmiany w tej wersji (8+)

* **Wydruk strona po stronie – kopie**: dla kopii 2, 3, 4… można wybrać **Własne ustawienia** albo **Jak kopia N** (dowolna niższa kopia, nie tylko 1). Numer kopii zmieniasz listą albo strzałkami ▲▼; strzałki ▲▼ przy „Kopia:” przełączają też aktywną kopię nad siatką stron. Dotyczy to zarówno ustawień domyślnych całego dokumentu (kolor, dwustronność), jak i ustawień wybranych stron.
* **Podpisy cyfrowe**: oryginalny wygląd pola podpisu („Signature Not Verified”, „?”) nie prześwituje już pod stemplem – widok używa kopii bez oryginalnego wyglądu, a bajty podpisanego pliku się nie zmieniają. Tekst stempla („Dokument podpisany przez … Data …”) i ikona zmieniają się razem ze statusem (✓ / ? / ✗). Przycisk **Wygląd stempla** na pasku podpisów: ramka *z ramką / bez ramki* oraz ikona *Jak Adobe / Pierścień* (osobne wybory), przełączniki nagłówka, danych i plakietki.
* **Nagłówek i stopka → Numeracja strona po stronie…**: okno podobne do wydruku strona po stronie – zaznacz strony i ustaw im własny numer, styl (1, i, I, a, A), format, położenie, rozmiar i kolor numeru albo ukryj numer.
* **Wszystkie narzędzia**: działają teraz *Eksportuj plik PDF* (PDF / PNG / JPEG / TXT), *Utwórz plik PDF* (pusty, z obrazów, z tekstu), *Kompresuj plik PDF*, *Wypełnij i podpisz* (formularze, tekst, data, podpis wpisany / odręczny), *Dodaj stempel* i *Skanuj i wykonaj OCR* (tesseract.js – dane języka pobierane z internetu przy pierwszym użyciu). Te same funkcje są w menu *Plik*.
* **Komentarze jak w Adobe**: sortowanie, filtry (typ / autor / status), rozwijanie wszystkich, usuwanie rozwiązanych, eksport listy.
* Opis budowy programu: **`agents.md`**.

## Nowości (9.1)

* Nagłówek i stopka – domyślny widok „Góra i dół”; numeracja strona po stronie ma marginesy, czcionkę, pogrubienie, podkreślenie i przezroczystość.
* Stempel podpisu cyfrowego nie zmienia układu przy powiększaniu; większy ptaszek jak w Adobe.
* Duże rysunki i mapy (DWG → PDF): rysowanie widocznego fragmentu w pełnej ostrości, zoom do 3200 %.
* Komentarze w stylu Adobe (dymek o stałym rozmiarze, panel z polem „Dodaj komentarz”, grupy stron, odpowiedzi).
* Narzędzia **Lupa** (okno z powiększeniem, kółko myszy zmienia skalę) i **Zdjęcie** (kopiowanie obszaru do schowka) na lewym pasku.

## Wersja 10.1

* Projekt jest w jednym folderze (jak w wersji 9) – `uruchom.bat`, `buduj-exe.bat` i `debuguj-exe.bat` działają bez błędu o `@tailwindcss/postcss`.
* „Wydruk strona po stronie”: gdy kopia 2 (3…) ma własne ustawienia na górnym pasku, panel strony od razu pokazuje tryb „Osobno” i wartości tej kopii.

## Wersja 11

* **Stempel podpisu jak w Adobe**: mniejszy i chudszy ptaszek (zielony z czarnym obrysem i twardym cieniem), czerwone X, żółty „?”; tekst leży **przed** ikoną;
  nagłówek („Podpis jest prawidłowy”) pokazuje się zawsze; „?” nie jest już ucięty; styl **Pierścień** wg wzorca; plakietka w prawym górnym rogu.
* **Dostosowywane paski**: górny pasek (Komentarz, Edytuj PDF, Nagłówek i stopka, Drukuj, niebieski Zapisz) i lewy pasek boczny można edytować – prawy przycisk myszy
  → *Pokaż narzędzia …* (ptaszki), *Konfiguruj / Dostosuj pasek narzędzi* (katalog jak w Adobe: dodaj, separator, góra/dół, usuń), niebieski przycisk **…**,
  *Wyzeruj paski narzędziowe* (Alt+F8). Lewy pasek ma podmenu narzędzi (trójkąt w rogu przycisku).
* **Dynamiczne powiększanie**: narzędzie na lewym pasku (przeciągnij w dół = przybliż, w górę = oddal) oraz suwak powiększenia na pasku widoku.
* **Menu kontekstowe dokumentu** (prawy przycisk) i prawego panelu bocznego, rozszerzone menu *Plik* i *Widok*.
* Pełna lista funkcji, które są i których brakuje względem Adobe: `agents.md`, sekcja 9.5.


## Nowości w wersji 12

* **Stempel podpisu jak w Adobe** – rozmiar czcionki dopasowuje się automatycznie do pola (nagłówek bezszeryfowy + treść szeryfowa), ikony Adobe (ptaszek / X / „?”)
  i **Pierścień** (wygląd jak na zrzutach „program 2”: gruba obręcz, plakietka w rogu, tło i ramka w kolorze statusu). Suwak „Rozmiar tekstu” w oknie *Wygląd stempla*.
* **Stempel tylko tam, gdzie trzeba** – zastępowany jest wyłącznie standardowy wygląd Adobe (z „?”). Podpisy z własną grafiką (Podpis zaufany, Szafir, pieczęcie,
  logo, odręczny podpis) pokazują się bez zmian. Podpisy niewidoczne i znaczniki czasu nie dostają stempla.
* **Rodzaje podpisów**: PAdES, Adobe PKCS#7, starsze typy, znacznik czasu RFC 3161, podpis certyfikujący – nazwa rodzaju widoczna w panelu podpisów.
  Nowe przykłady: Podpis zaufany, Pieczęć Szafir, Podpis kwalifikowany (PAdES), Podpis niewidoczny.
* **Dynamiczne powiększanie** – ikona jak w Adobe (lupa ze strzałkami ↑↓), kółko myszy przybliża / oddala.
* **Paski narzędzi**: przeciąganie w celu zmiany kolejności, wyłączanie napisów (dla jednego narzędzia lub całego paska), rozmiar ikon i przycisków.
* **Zdjęcie (migawka)**: zapis PNG i JPG oraz **Nowy stempel** ze zdjęcia (okno *Dodaj stempel*).
* **Wydruk strona po stronie**: zaznaczanie wielu stron ramką (przeciągnięciem).
* Opis budowy i propozycje (m.in. sterowanie jedną ręką): `agents.md`, sekcja 10.

## Wersja 13

* **Struktura jak w wersji 12** – cały projekt leży w jednym folderze głównym (`package.json`, `src/`, `desktop/`, `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`). Zniknął podfolder `pdfcraft/` i szkielet Next.js, przez które nie dało się zbudować programu. Wróciły też ikony `desktop/build/icon.ico` i `icon.png`.
* **Kursor dynamicznego powiększania** to teraz **lupa z „+” i „−”** (jak w Adobe), a nie dwie strzałki; ta sama lupa jest ikoną narzędzia.
* **Znajdź tekst** (Ctrl+F, menu _Edycja_): wyszukiwanie we wszystkich stronach, podświetlenie trafień, Enter / Shift+Enter = następne / poprzednie.
* **Numeracja strona po stronie**: zaznaczanie stron ramką (przeciągnięcie myszą po miniaturach).
* `agents.md` zaczyna się teraz zasadą: **nie zmieniać struktury folderów** (ma być jak w `a4/12`).

## Wersja 16

* **Ikona EXE naprawiona:** w wersji 15 zniknął folder `desktop/build/` i EXE dostawał domyślną ikonę Electrona. Wróciła właściwa ikona (czerwona kartka z literą P i ołówkiem – ta z wersji 12 i 14).
  Wzorzec leży w `desktop/icon-master/`, a `scripts/check-icon.mjs` przy każdym budowaniu sprawdza, że używana jest tylko ta ikona (a inna jest podmieniana). Ta sama ikona jest w pasku tytułowym programu.
* **Struktura jak w wersji 12/14:** usunięto szkielet Next.js, który wrócił w wersji 15 (`next.config.ts`, `src/app`, `src/db`, `postcss.config.mjs`, `drizzle.config.json`…) – `package.json` znów jest projektem Vite.
* **Drukowanie – Właściwości i Zaawansowane** (jak w Adobe Reader): przyciski obok listy drukarek. *Właściwości*: Ustawienia · Układ · Jakość · Znak wodny · O… (osobno dla każdej drukarki, zapamiętywane);
  w EXE przycisk **Okno sterownika Windows…** otwiera prawdziwe okno sterownika (taca, medium, zszywanie…). *Zaawansowane*: wyjście (kolor, dpi, negatyw, lustro), znaczniki, kolory (jasność, kontrast).
* **Własna drukarka „PdfCraft PDF”** (jak „Adobe PDF”) – pierwsza na liście drukarek, działa też w przeglądarce. Wydruk z wszystkimi ustawieniami zapisuje się jako nowy plik PDF; ustawienia domyślne
  (Standardowy, Jakość drukarska, Najmniejszy rozmiar…), folder wyjściowy, rozmiar strony, informacje o dokumencie, „wyświetlaj wyniki”.
* **Budowanie z plików w systemie:** `node_modules` instalują się raz do `%LOCALAPPDATA%\PdfCraft\toolchain`, a projekt dostaje tylko dowiązania; Electron i narzędzia budowania są w pamięci podręcznej systemu.
  Instalacja wraca dopiero po zmianie `package.json`. Tryb awaryjny: `node scripts/toolchain.mjs --local` (zwykłe `node_modules` w projekcie).
* **Listy:** `lista.md` (pełna lista funkcji Adobe Reader / Acrobat Pro z oceną PdfCraft), `porownanie.md` (PdfCraft · Adobe · `storytold/pdfcraft`). `agents.md` zaczyna się instrukcją dla agenta AI
  („dokończ projekt, użyj całego projektu, ulepszaj – nie buduj od nowa”) i ma przegląd budowy oraz listę „Do zrobienia” (sekcja 12).
