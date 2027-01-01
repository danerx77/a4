# PdfForge

Edytor, organizer i drukarka plików PDF (React + Vite + Tailwind). Wszystko działa lokalnie.

## Wersja 30 – wierne konwersje Word ↔ PDF, odblokowane „Konwertuj”

* **PDF → Word:** czarne paski zachowują grubość i przesuwają się razem z tekstem; listy w kolumnach zostają zwykłymi wierszami z tabulatorami (koniec z ukrytymi tabelami i zlewaniem tekstu); dokładne odstępy wierszy. Usunięto wybór „Wiersze jak w PDF” – zawsze płynne akapity.
* **Word → PDF (wbudowany):** kształty (paski, linie, prostokąty, elipsy), punktory i polskie znaki zamiast „?”, ujemne wcięcia, puste linie po łamaniu wiersza, łamy w sekcji ciągłej.
* **Word → PDF (Office / LibreOffice):** paski w nietypowym zapisie są normalizowane przed konwersją.
* **Pasek:** „Konwertuj” działa (PDF → Word/Excel/… oraz pliki → PDF).
* **Zapis wyników konwersji z wyborem miejsca** (EXE: okno „Zapisz jako”; Chrome / Edge: wybór pliku lub folderu).
* Czcionki pochodzą z npm – folder `src/fonts` nie wymaga już plików `.ttf`. Po pobraniu nowej wersji uruchom `przygotuj-srodowisko.bat` (nowe pakiety).

## Wersja 29 – zaznaczanie tekstu i zdjęć, poprawione Word ↔ PDF

* **Zaznaczanie w widoku:** tekst można zaznaczać i kopiować (Ctrl+C), zdjęcia i grafiki klikać (Kopiuj obraz / Zapisz PNG), odnośniki WWW działają. Skan bez tekstu ma przycisk OCR.
* **Word → PDF:** przywrócone czcionki `src/fonts` (bez nich zmieniał się krój i znikały punktory), symbole / greka / cyrylica, przypisy dolne, czytelne wzory.
* **PDF → Word:** domyślnie „Płynne akapity”; naprawione samotne słowa w wierszach, zdjęcie nachodzące na tabelę i tytuły przecinane przez wykrywanie kolumn.
* **Word (EXE):** wyłączona zamiana tekstu w brakujących czcionkach na obrazki.
* (od wersji 30 pliki `.ttf` nie są już potrzebne w repozytorium)

## Uruchamianie (Windows)

| Plik            | Co robi                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| uruchom.bat     | instaluje zależności (1. raz) i uruchamia aplikację w przeglądarce (http://localhost:5173)                       |
| buduj-exe.bat   | **menu wyboru metody budowania** (patrz „Wersja 17”) – tworzy przenośny plik `release\PdfForge.exe` (Electron) z własną ikoną |
| debuguj-exe.bat | uruchamia aplikację desktopową z DevTools i logami w konsoli (bez budowania EXE) albo gotowy EXE w trybie debug  |

Wymagany jest Node.js (https://nodejs.org).

### Wersja EXE – otwieranie plików PDF

* Aplikacja używa wersji „legacy” biblioteki pdf.js, która działa także w starszym Chromium wbudowanym w Electron
  (poprzednia wersja otwierała PDF-y w przeglądarce, ale nie w zbudowanym EXE).
* Plik PDF możesz otworzyć też z Eksploratora: przeciągnij go na `PdfForge.exe` albo wybierz
  *Otwórz za pomocą → PdfForge.exe*. Jeśli program już działa, plik otworzy się w nowej karcie.
* Ikona: `desktop/build/icon.ico` (okno i plik EXE), `desktop/build/icon.png`.
* W razie problemów uruchom `debuguj-exe.bat` (F12 = DevTools) – błędy są wypisywane w konsoli.

## Funkcje

* Paski: Plik / Edycja / Widok / Podpisz / Okno / Pomoc oraz panel **Wszystkie narzędzia**.
* **Drukuj** (Ctrl+P): zakres stron, kolor / skala szarości / czarno-biały z progiem, druk dwustronny (także od wybranej strony),
  automatyczny dobór papieru, skala, wiele stron na arkuszu, *Drukuj jako obraz*, podgląd na żywo.
* **Wydruk strona po stronie…**: osobne ustawienia dla każdej strony. Dla stron z kilkoma kopiami można wybrać
  *Osobno dla każdej kopii* – kopia 1, 2, 3… mają wtedy własny kolor, papier, dwustronność, orientację i skalę
  (np. kopia 1 w kolorze na A3, kopia 2 czarno-biała na A4). Ustawienia zapisują się jako nazwane profile.
* **Edytuj PDF**: czcionka, rozmiar, kolor, listy punktowane i numerowane, wyrównanie,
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

Ta wersja łączy Vite/Electron z `a4/5` (pliki `.bat`, `PdfForge.exe`) z nowościami z `a4/6` (komentarze, panel boczny,
pasek podpisów, otwieranie z adresu URL). Next.js nie jest już potrzebny – adres URL jest pobierany przez Electron (IPC `pdfforge:fetch-url`,
bez CORS i z ochroną SSRF). W przeglądarce działa to tylko dla serwerów z CORS.

* **Podpis elektroniczny – zielony ptaszek**: `Plik → Utwórz → Przykład: Umowa podpisana cyfrowo` (`src/lib/samples.ts`) tworzy PDF z prawdziwym
  podpisem PKCS#7. Status zaczyna jako żółty **?** (podpisujący nieznany) → po **Dodaj do zaufanych** zmienia się na zielony **✓**.
  *Umowa zmieniona po podpisaniu* zawsze zostaje czerwona **✗** (zaufanie nie naprawia uszkodzonego podpisu).
* **Drukowanie względem obszaru drukarki**: *Dopasuj*, *Zmniejsz zbyt duże strony*, *Rzeczywisty rozmiar* i *Własna skala* działają względem obszaru, który drukarka
  faktycznie drukuje (**Obszar drukarki**, domyślnie 4,2 mm). Podgląd pokazuje `Skaluj: xx%`, rozmiar arkusza oraz zakreskowane marginesy drukarki
  (można je wyłączyć). Przy „Rzeczywisty rozmiar” program ostrzega, że zawartość przy brzegu zostanie obcięta.
  Jakość: 150 – **1200 dpi** (domyślnie 300), renderowanie z wygładzaniem, JPEG 98 % / PNG dla czarno-białych; w EXE rozdzielczość trafia też do sterownika.
* **Paski i narzędzia**: przycisk **…** na końcu paska narzędzi → *Dostosuj pasek narzędzi* / *Zresetuj pasek narzędzi*. W menu *Widok* włączysz/wyłączysz
  pasek menu (**F9**), pasek narzędzi (**F8**), pasek kart i pasek podpisów; ustawienia są zapamiętywane.

## EXE

1. Zainstaluj Node.js (https://nodejs.org).
2. Uruchom **`buduj-exe.bat`** – powstanie `release\PdfForge.exe` (przenośny, bez instalacji).
3. Do szybkiego testu: `uruchom.bat` (przeglądarka) lub `debuguj-exe.bat` (Electron z DevTools).

## Zmiany w tej wersji (7+)

* **Lewy pasek narzędzi**: strzałka (zaznaczanie), **rączka** (przeciąganie strony), **lupa**, komentarze (z rozwijanym menu narzędzi), rysowanie, edycja PDF, podpis, zapisz / zapisz jako, drukuj oraz przycisk **…** (_Dostosuj pasek narzędzi_ / _Zresetuj pasek narzędzi_ / ukryj). Włączasz go w _Widok → Lewy pasek narzędzi_, klawiszem **F7** albo ikoną klucza nad dokumentem.
* **Poprawka ucinania PDF**: przy dużym powiększeniu lewa część strony była niedostępna (nie dało się jej przewinąć). Teraz cała strona jest osiągalna w poziomie i w pionie.
* **Podpisy**: na polu podpisu rysowany jest nagłówek („Podpis jest prawidłowy / nieprawidłowy / Poprawność podpisu jest nieznana”), gruby zielony ptaszek z cieniem, czerwone X albo żółty „?” oraz mała plakietka w rogu. Po _Dodaj do zaufanych_ „?” zmienia się na zielony ptaszek; zmieniony dokument zostaje czerwony.
* **Drukowanie**: _Obszar drukarki_ (np. 4,2 mm) i lista _Gotowe ustawienia…_ są w jednej linii. W wersji EXE po wybraniu drukarki program **sam odczytuje** jej obszar druku, największy papier, dupleks i kolor (opcja _Dopasuj ustawienia automatycznie do drukarki_).
* **Czcionki** są wbudowane w aplikację (wcześniej ładowane z nieistniejącego `/fonts`, co psuło przykładowe pliki, nagłówki/stopki i edycję tekstu w EXE).

## Zmiany w tej wersji (8+)

* **Wydruk strona po stronie – kopie**: dla kopii 2, 3, 4… można wybrać **Własne ustawienia** albo **Jak kopia N** (dowolna niższa kopia, nie tylko 1). Numer kopii zmieniasz listą albo strzałkami ▲▼; strzałki ▲▼ przy „Kopia:” przełączają też aktywną kopię nad siatką stron. Dotyczy to zarówno ustawień domyślnych całego dokumentu (kolor, dwustronność), jak i ustawień wybranych stron.
* **Podpisy cyfrowe**: oryginalny wygląd pola podpisu („Signature Not Verified”, „?”) nie prześwituje już pod stemplem – widok używa kopii bez oryginalnego wyglądu, a bajty podpisanego pliku się nie zmieniają. Tekst stempla („Dokument podpisany przez … Data …”) i ikona zmieniają się razem ze statusem (✓ / ? / ✗). Przycisk **Wygląd stempla** na pasku podpisów: ramka *z ramką / bez ramki* oraz ikona *Standardowa / Pierścień* (osobne wybory), przełączniki nagłówka, danych i plakietki.
* **Nagłówek i stopka → Numeracja strona po stronie…**: okno podobne do wydruku strona po stronie – zaznacz strony i ustaw im własny numer, styl (1, i, I, a, A), format, położenie, rozmiar i kolor numeru albo ukryj numer.
* **Wszystkie narzędzia**: działają teraz *Eksportuj plik PDF* (PDF / PNG / JPEG / TXT), *Utwórz plik PDF* (pusty, z obrazów, z tekstu), *Kompresuj plik PDF*, *Wypełnij i podpisz* (formularze, tekst, data, podpis wpisany / odręczny), *Dodaj stempel* i *Skanuj i wykonaj OCR* (tesseract.js – dane języka pobierane z internetu przy pierwszym użyciu). Te same funkcje są w menu *Plik*.
* **Komentarze**: sortowanie, filtry (typ / autor / status), rozwijanie wszystkich, usuwanie rozwiązanych, eksport listy.
* Opis budowy programu: **`agents.md`**.

## Nowości (9.1)

* Nagłówek i stopka – domyślny widok „Góra i dół”; numeracja strona po stronie ma marginesy, czcionkę, pogrubienie, podkreślenie i przezroczystość.
* Stempel podpisu cyfrowego nie zmienia układu przy powiększaniu; większy ptaszek.
* Duże rysunki i mapy (DWG → PDF): rysowanie widocznego fragmentu w pełnej ostrości, zoom do 3200 %.
* Komentarze (dymek o stałym rozmiarze, panel z polem „Dodaj komentarz”, grupy stron, odpowiedzi).
* Narzędzia **Lupa** (okno z powiększeniem, kółko myszy zmienia skalę) i **Zdjęcie** (kopiowanie obszaru do schowka) na lewym pasku.

## Wersja 10.1

* Projekt jest w jednym folderze (jak w wersji 9) – `uruchom.bat`, `buduj-exe.bat` i `debuguj-exe.bat` działają bez błędu o `@tailwindcss/postcss`.
* „Wydruk strona po stronie”: gdy kopia 2 (3…) ma własne ustawienia na górnym pasku, panel strony od razu pokazuje tryb „Osobno” i wartości tej kopii.

## Wersja 11

* **Stempel podpisu**: mniejszy i chudszy ptaszek (zielony z czarnym obrysem i twardym cieniem), czerwone X, żółty „?”; tekst leży **przed** ikoną;
  nagłówek („Podpis jest prawidłowy”) pokazuje się zawsze; „?” nie jest już ucięty; styl **Pierścień** wg wzorca; plakietka w prawym górnym rogu.
* **Dostosowywane paski**: górny pasek (Komentarz, Edytuj PDF, Nagłówek i stopka, Drukuj, niebieski Zapisz) i lewy pasek boczny można edytować – prawy przycisk myszy
  → *Pokaż narzędzia …* (ptaszki), *Konfiguruj / Dostosuj pasek narzędzi* (katalog narzędzi: dodaj, separator, góra/dół, usuń), niebieski przycisk **…**,
  *Wyzeruj paski narzędziowe* (Alt+F8). Lewy pasek ma podmenu narzędzi (trójkąt w rogu przycisku).
* **Dynamiczne powiększanie**: narzędzie na lewym pasku (przeciągnij w dół = przybliż, w górę = oddal) oraz suwak powiększenia na pasku widoku.
* **Menu kontekstowe dokumentu** (prawy przycisk) i prawego panelu bocznego, rozszerzone menu *Plik* i *Widok*.
* Pełna lista funkcji, które są i których brakuje: `agents.md`, sekcja 9.5.


## Nowości w wersji 12

* **Stempel podpisu** – rozmiar czcionki dopasowuje się automatycznie do pola (nagłówek bezszeryfowy + treść szeryfowa), ikony (ptaszek / X / „?”)
  i **Pierścień** (wygląd jak na zrzutach „program 2”: gruba obręcz, plakietka w rogu, tło i ramka w kolorze statusu). Suwak „Rozmiar tekstu” w oknie *Wygląd stempla*.
* **Stempel tylko tam, gdzie trzeba** – zastępowany jest wyłącznie standardowy wygląd pola (z „?”). Podpisy z własną grafiką (Podpis zaufany, Szafir, pieczęcie,
  logo, odręczny podpis) pokazują się bez zmian. Podpisy niewidoczne i znaczniki czasu nie dostają stempla.
* **Rodzaje podpisów**: PAdES, PKCS#7, starsze typy, znacznik czasu RFC 3161, podpis certyfikujący – nazwa rodzaju widoczna w panelu podpisów.
  Nowe przykłady: Podpis zaufany, Pieczęć Szafir, Podpis kwalifikowany (PAdES), Podpis niewidoczny.
* **Dynamiczne powiększanie** – ikona (lupa ze strzałkami ↑↓), kółko myszy przybliża / oddala.
* **Paski narzędzi**: przeciąganie w celu zmiany kolejności, wyłączanie napisów (dla jednego narzędzia lub całego paska), rozmiar ikon i przycisków.
* **Zdjęcie (migawka)**: zapis PNG i JPG oraz **Nowy stempel** ze zdjęcia (okno *Dodaj stempel*).
* **Wydruk strona po stronie**: zaznaczanie wielu stron ramką (przeciągnięciem).
* Opis budowy i propozycje (m.in. sterowanie jedną ręką): `agents.md`, sekcja 10.

## Wersja 13

* **Struktura jak w wersji 12** – cały projekt leży w jednym folderze głównym (`package.json`, `src/`, `desktop/`, `uruchom.bat`, `buduj-exe.bat`, `debuguj-exe.bat`). Zniknął podfolder `pdfforge/` i szkielet Next.js, przez które nie dało się zbudować programu. Wróciły też ikony `desktop/build/icon.ico` i `icon.png`.
* **Kursor dynamicznego powiększania** to teraz **lupa z „+” i „−”**, a nie dwie strzałki; ta sama lupa jest ikoną narzędzia.
* **Znajdź tekst** (Ctrl+F, menu _Edycja_): wyszukiwanie we wszystkich stronach, podświetlenie trafień, Enter / Shift+Enter = następne / poprzednie.
* **Numeracja strona po stronie**: zaznaczanie stron ramką (przeciągnięcie myszą po miniaturach).
* `agents.md` zaczyna się teraz zasadą: **nie zmieniać struktury folderów** (ma być jak w `a4/12`).

## Wersja 16

* **Ikona EXE naprawiona:** w wersji 15 zniknął folder `desktop/build/` i EXE dostawał domyślną ikonę Electrona. Wróciła właściwa ikona (czerwona kartka z literą P i ołówkiem – ta z wersji 12 i 14).
  Wzorzec leży w `desktop/icon-master/`, a `scripts/check-icon.mjs` przy każdym budowaniu sprawdza, że używana jest tylko ta ikona (a inna jest podmieniana). Ta sama ikona jest w pasku tytułowym programu.
* **Struktura jak w wersji 12/14:** usunięto szkielet Next.js, który wrócił w wersji 15 (`next.config.ts`, `src/app`, `src/db`, `postcss.config.mjs`, `drizzle.config.json`…) – `package.json` znów jest projektem Vite.
* **Drukowanie – Właściwości i Zaawansowane**: przyciski obok listy drukarek. *Właściwości*: Ustawienia · Układ · Jakość · Znak wodny · O… (osobno dla każdej drukarki, zapamiętywane);
  w EXE przycisk **Okno sterownika Windows…** otwiera prawdziwe okno sterownika (taca, medium, zszywanie…). *Zaawansowane*: wyjście (kolor, dpi, negatyw, lustro), znaczniki, kolory (jasność, kontrast).
* **Własna drukarka „PdfForge PDF”** – pierwsza na liście drukarek, działa też w przeglądarce. Wydruk z wszystkimi ustawieniami zapisuje się jako nowy plik PDF; ustawienia domyślne
  (Standardowy, Jakość drukarska, Najmniejszy rozmiar…), folder wyjściowy, rozmiar strony, informacje o dokumencie, „wyświetlaj wyniki”.
* **Budowanie z plików w systemie:** `node_modules` instalują się raz do `%LOCALAPPDATA%\PdfForge\toolchain`, a projekt dostaje tylko dowiązania; Electron i narzędzia budowania są w pamięci podręcznej systemu.
  Instalacja wraca dopiero po zmianie `package.json`. Tryb awaryjny: `node scripts/toolchain.mjs --local` (zwykłe `node_modules` w projekcie).
* **Listy:** `lista.md` (pełna lista funkcji programów A Reader / A Pro z oceną PdfForge), `porownanie.md` (PdfForge · A · `storytold/pdfcraft`). `agents.md` zaczyna się instrukcją dla agenta AI
  („dokończ projekt, użyj całego projektu, ulepszaj – nie buduj od nowa”) i ma przegląd budowy oraz listę „Do zrobienia” (sekcja 12).

## Wersja 17

* **Nazwa programu: PdfForge** (ikony bez zmian). Strona główna ma nowy opis bez odniesień do innych programów.
* **`buduj-exe.bat` z wyborem metody** (można też podać numer: `buduj-exe.bat 2`):
  1. **Szybka** (a4/16) – zależności raz w `%LOCALAPPDATA%\PdfForge\toolchain`, w projekcie tylko dowiązania,
  2. **Klasyczna** (a4/14) – `npm install` w projekcie i w `desktop\`, `npm run build`, electron-builder,
  3. **Klasyczna z naprawą** (a4/15) – jak 2, a przy błędzie czyści `node_modules` i próbuje jeszcze raz,
  4. **Lokalna** (awaryjna) – zwykłe `node_modules` w projekcie,
  5. **Folder** – `release\win-unpacked\PdfForge.exe` (bez pakowania do jednego pliku),
  6. **Tylko aplikacja** – `dist\index.html`,
  7. **Automat** – próbuje kolejno 1, 4, 2, 3.
* **Okna `.bat` nie zamykają się same** (`przygotuj-srodowisko.bat`, `buduj-exe.bat`, `uruchom.bat`, `debuguj-exe.bat`) – po każdym kroku widać wynik, a przygotowanie środowiska kończy się podsumowaniem „wszystko działa / wystąpiły błędy”.
* **Naprawiony błąd `ENOTDIR … toolchain\app`:** jeśli w systemie leży plik zamiast folderu, skrypt zmienia mu nazwę na `*.bak-…`; gdy składowisko w systemie zawiedzie, automatycznie instalują się zwykłe `node_modules` w projekcie.
* **Drukarka „PdfForge PDF”:** własny rozmiar papieru (*Dodaj… / Usuń*) oraz przycisk **Zainstaluj drukarkę** (EXE, Windows) – drukarka widoczna w innych programach (na sterowniku „Microsoft Print to PDF”).
* **Nowe narzędzia** (menu *Plik* i *Wszystkie narzędzia*): **Podziel dokument** (co N stron / każda strona / zakresy → ZIP lub karty), **Kadruj strony**, **Tło strony**, **Usuń ukryte informacje**.
* **Numeracja Batesa:** w nagłówku i stopce wpisz `<<bates>>` (6 cyfr) lub `<<bates:8>>`, np. `AKTA-<<bates>>`; są też gotowe wzory.

## Wersja 18

* **Okno Drukuj** można przesuwać (nagłówek), powiększać i zmniejszać (krawędzie i rogi), maksymalizować (dwuklik nagłówka lub przycisk) i przywracać do rozmiaru domyślnego; rozmiar i położenie są zapamiętywane. Przycisk **Układ** daje gotowe układy (obecny, klasyczny, kompaktowy, podgląd po lewej, podgląd na dole) i **układ własny** (położenie podglądu, szerokość ustawień, rozmiar interfejsu, tło podglądu); granicę ustawień i podglądu przeciągniesz myszą. W wąskim oknie podgląd przechodzi pod ustawienia.
* **Drukarka:** przyciski _Właściwości_ i _Zaawansowane_ są pod listą drukarek – nazwa drukarki jest w całości widoczna.
* **Strony do wydruku:** przy „Strony:” jest zawsze krótkie pole z zakresem – szare (z numeracją), gdy opcja nie jest wybrana, podświetlone i aktywne po wybraniu (albo po kliknięciu w pole).
* **Właściwości drukarki – zakładka „Systemowe”** (EXE): odczyt z systemu papierów, tac, rodzajów medium, dupleksu, koloru, jakości i rozdzielczości właśnie tej drukarki (Windows: `PrintCapabilities` + ustawienia użytkownika; Linux / macOS: `lpoptions`). Wartości można przenieść do ustawień wydruku; przełącznik „Źródło list: Z drukarki / Standardowe” zachowuje dotychczasowe, ogólne listy.
* **Podpisy cyfrowe w wydruku i w „PdfForge PDF”:** stempel podpisu (status, ptaszek, dane podpisującego) jest wstawiany do wydruku i do pliku PDF z drukarki wirtualnej – wcześniej drukował się tylko oryginalny napis „Digitally signed by…”. Podpisy z własnym wyglądem (logo, pieczęć, odręczny) zostają bez zmian. Sam podpis kryptograficzny nie może przejść do wydruku ani do przetworzonego pliku.
* **Szyfrowanie PDF:** otwieranie plików z hasłem (własne okno hasła) oraz zapis z ochroną: **RC4 40-bit, RC4 128-bit, AES-128, AES-256**, hasło do otwierania i hasło właściciela, uprawnienia (drukowanie, zmiany, kopiowanie, dostępność). Plik → _Zabezpiecz hasłem…_, _Zapisz jako…_ oraz drukarka _PdfForge PDF_ (okno Drukuj). Działa lokalnie (qpdf skompilowany do WebAssembly, wbudowany w jedyny plik `dist/index.html`).

## Wersja 19

* **Menu Plik jest zwarte** (jak w czytnikach PDF): ok. 16 pozycji, a rzadziej używane polecenia są w podmenu (*Utwórz*, *Zapisz jako inny*, *Narzędzia pliku*, *Otwórz ostatnie*). Lista nie wychodzi już poza ekran.
* **Ostatnio otwierane:** trwała lista (miniatura pierwszej strony, liczba stron, rozmiar, data) na ekranie głównym i w menu *Plik → Otwórz ostatnie*; można przypinać i usuwać pozycje albo wyczyścić listę. W EXE plik otwiera się po zapisanej ścieżce; przeglądarka nie zachowuje dostępu do plików między sesjami, więc poprosi o ponowne wskazanie pliku.
* **Panel zakładek:** ikona zakładki na prawym pasku (lub *Widok → Panel zakładek*). Pokazuje zakładki zapisane w pliku (drzewo) oraz **własne zakładki** (dodaj do bieżącej strony, zmień nazwę, usuń). Zakładki z pliku i własne są zapisywane do wynikowego PDF.
* **Portfolio PDF:** *Plik → Portfolio PDF…* – tworzenie portfolio z dowolnych plików (PDF, obrazy, Office…) ze stroną tytułową i wpisem portfolio oraz przeglądanie / zapisywanie załączników otwartego pliku.
* **Okno Drukuj:**
  * każda sekcja (drukarka, kopie, kolor, strony arkusza, papier, strony do wydruku, rozmiar i układ, orientacja, zaawansowane, po wydrukowaniu) **zwija się do jednego wiersza** z podsumowaniem wyboru, można ją **ukryć** albo **przesunąć** (▲ ▼ na nagłówku, a całością zarządza *Układ → Sekcje okna*). Ukryte sekcje wracają z paska na dole ustawień;
  * nowy układ **Minimalistyczny** (drukarka, kopie, kolor, strony, rozmiar, orientacja – reszta ukryta);
  * sekcja **Po wydrukowaniu**: „Otwórz wynik w programie po zapisaniu PDF” – **domyślnie wyłączone**, plus wybór miejsca zapisu;
  * menu *Układ* zamyka się po wyborze i klawiszem Esc.
* **Struktura:** w jednym folderze leży aplikacja Vite/Electron (`.bat`, `desktop/`) oraz mała powłoka Next.js potrzebna tylko do podglądu w chmurze (patrz `agents.md` 17.1). `buduj-exe.bat` używa `npm run build:app`; zwykłe `npm run build` buduje też powłokę.

## Wersja 20

* Naprawiono budowanie EXE (ikona generowana skryptem `scripts/make-icon.mjs`, kontrola środowiska `scripts/preflight.mjs`), `pdfjs-dist` 6.5.438, usunięto powłokę Next.js.
* Nowe: wyszukiwanie zaawansowane (Ctrl+Shift+F), sprawdzanie pisowni (Shift+F7), pasek właściwości (Ctrl+E), PDF/A i PDF/X, układ **Minimalistyczny** okna Drukuj.

## Wersja 21

* **Okno Drukuj – układ „Minimalistyczny” poprawiony:** nic nie jest ucięte i nie ma poziomego przewijania. Sekcje leżą w dwóch jawnych kolumnach (podział według wysokości sekcji), długie napisy i tytuły sekcji **zawijają się** zamiast się urywać, wiersze (np. „Obszar drukarki”, „Margines”, „Po wydrukowaniu”) zawijają się w wąskiej kolumnie, a przyciski przesuwania sekcji nie zabierają miejsca tytułowi (pojawiają się nad nim po najechaniu). Pasek „Ukryte sekcje” jest na całą szerokość pod kolumnami.
* **Menu „Układ”** jest dwukolumnowe (po lewej gotowe układy i układ własny, po prawej sekcje okna) – mieści się bez przewijania i bez uciętych nazw.
* **Paleta poleceń (Ctrl+K):** szybkie wyszukiwanie i uruchamianie dowolnego polecenia z rejestru (wyszukiwanie bez polskich znaków, ↑ ↓ Enter, Esc).
* **Ekran główny:** przełącznik wyglądu to teraz „Klasyczny / **Jak A**”. W programie nie ma już nazw firm – w plikach `.md` zawsze piszemy **A**. Techniczne identyfikatory formatu PDF (filtr podpisu, przestrzenie nazw XMP) są składane w `src/lib/vendorNames.ts`.
* **Pliki `.bat`, `desktop/`, `scripts/`** zostały zachowane bez zmian (ikona EXE odtwarzana skryptem). Powłoka Next.js nie jest używana – `npm run build` = `vite build`.
* **Zasada pracy:** za każdą poprawkę / zmianę aktualizujemy cztery pliki: `lista.md`, `porownanie.md`, `agents.md` i `README.md`.

## Wersja 23

* **„Zapisz” naprawdę zapisuje.** Plik otwarty z dysku jest **nadpisywany w swoim miejscu** (EXE: po ścieżce, przez bezpieczny zapis do pliku tymczasowego; Chrome / Edge: uchwyt pliku – przeglądarka zapyta o zgodę raz). Po zapisie pokazuje się **okno z wynikiem** (nazwa, ścieżka, rozmiar, „Pokaż w folderze”). Dokument bez miejsca na dysku (nowy, przykładowy, z adresu URL) otwiera „Zapisz jako”.
* **„Zapisz jako”** otwiera okno systemowe **w folderze pliku źródłowego** (EXE: natywne okno Windows; Chrome / Edge: okno wyboru pliku z `startIn`). Inne przeglądarki pobierają plik do „Pobrane” i uczciwie o tym informują.
* **Komunikaty błędów zapisu** po polsku: plik otwarty w innym programie (nie da się nadpisać), tylko do odczytu / brak uprawnień, folder nie istnieje, brak miejsca na dysku, za długa ścieżka. Okno ma przyciski „Spróbuj ponownie”, „Zapisz jako inny plik…”.
* **Utwórz pusty plik PDF** (menu Plik → Utwórz, przycisk **+** na pasku kart – rozwijane menu „Utwórz plik PDF / Połącz pliki / Otwórz pliki”, Ctrl+N): rozmiar (A0–A5, B5, Letter, Legal, Tabloid, własny), orientacja, liczba stron, nazwa.
* **Menu Plik** ułożone jak w popularnych czytnikach PDF: Otwórz ostatnie pliki, Utwórz, Połącz, Zapisz, Zapisz jako inny, Eksportuj, Zabezpiecz hasłem, Udostępnij, Drukuj, Szukaj, Wytnij / Kopiuj / Wklej, Opcje formularza, Widok, Okno, Pomoc, **Preferencje**, Ochrona, Właściwości dokumentu, Zamknij aplikację.
* **Preferencje (Ctrl+K)** – okno z kategoriami: Ogólne, Zapisywanie, Widok i organizacja, Panel boczny, Drukowanie, Wydajność oraz **Skróty klawiaturowe** (zmiana każdego skrótu, wyłączanie, wykrywanie konfliktów). Paleta poleceń jest teraz pod **Ctrl+Shift+K** (można zmienić).
* **Panel boczny** ma koło zębate: rozmiar miniatur, numery stron, otwieranie z dokumentem, szerokości paneli zakładek i komentarzy.
* **Okno Drukuj:** przycisk **Właściwości** otwiera **okno systemowe sterownika** (EXE) – w Preferencje → Drukowanie wybierasz: okno systemowe / okno PdfForge / pytaj; „Zaawansowane” też może otwierać okno systemowe. Pod podglądem jest **pasek przewijania arkuszy**, a pominięte strony są wypisane pod podsumowaniem.
* **Wydruk strona po stronie** pamięta ustawienia dla dokumentu (też po zamknięciu okna Drukuj i po zmianach w „Organizuj strony” – dodaniu pliku, przestawieniu, usunięciu stron).
* **Pliki A3 i większe:** szybsze wczytywanie (rozmiary stron równolegle), mniejsze miniatury dla dużych stron, podgląd wydruku w rozdzielczości dopasowanej do okna, pamięć gotowych arkuszy z podglądem „na zapas”, a dla pliku bez zmian wydruk bez ponownego składania PDF-a.

## Wersja 24

* **Naprawa budowania EXE (`buduj-exe.bat`).** Przyczyny błędów z `buduj-exe.bat` (AUTOMAT): (1) `npm error ETARGET … @noble/curves@^2.5.2` – zakresy `^` wskazywały wersje wydane tego samego dnia, których Twój npm (okres karencji nowych wydań / lustro rejestru) jeszcze nie widział → wszystkie zależności są teraz **przypięte do dokładnych, starszych wersji** + dołączony `package-lock.json`; (2) `Missing script: "build:app"` (metoda 2) → skrypt `build:app` jest w `package.json`; (3) `Failed to resolve entry for package "lucide-react"` – skutek przerwanej instalacji (puste `node_modules`) → `lucide-react` przypięty do 1.73.0, a składowisko w systemie kopiuje teraz `package-lock.json` i instaluje tylko pakiety aplikacji (bez powłoki podglądu Next.js).
* **Okno Drukuj – liczby stron zgodne ze „strona po stronie”.** „Wszystkie (N)”, „Zaznaczone strony (N)” i „Bieżąca strona” liczą tylko strony, które naprawdę się wydrukują; obok „Wszystkie” jest dopisek „z 10 · 7 pominięto…” i link **„Przywróć pominięte strony”**. Czerwono-pomarańczowa lista „Pominięte w ‘Wydruk strona po stronie’: str. …” pod podsumowaniem została **usunięta**.
* **Niebieska i zielona informacja pod podglądem** (zmniejszanie stron, stemple podpisów) są **domyślnie ukryte**; włączysz je w Preferencje → Drukowanie → „Podsumowania pod podglądem”.
* **Nowy pasek arkuszy w podglądzie** (jak w klasycznym oknie drukowania): przyciski `<` `>` w ramkach, suwak z prostokątnym uchwytem i podpis „Arkusz N z M” z polem do wpisania numeru. Kliknięcie lub przeciągnięcie **przeskakuje od razu na dowolny arkusz**; klawisze ←/→, PageUp/PageDown, Home/End.
* **Podgląd wydruku z powiększaniem:** `−` `+`, „Dopasuj”, „1:1”, „200%”, Ctrl + kółko, dwuklik, przeciąganie; przybliżenie **zwiększa rozdzielczość** renderowanego arkusza (ostre szczegóły); przycisk **„Powiększ okno”** otwiera osobne, duże okno podglądu ze zmianą rozmiaru (z tym samym paskiem arkuszy).
* **„Wydruk strona po stronie” – wyraźniejsze strony:** miniatury powyżej ~260 px rysowane są w pełnej rozdzielczości (ostro przy przybliżeniu), skala do 600 %, nowy przycisk „Duże”, **lupa na miniaturze / dwuklik** = duży podgląd jednej strony (← → zmiana strony), pominięte strony widać wyraźniej (ikona w białym kółku, mniej wyblakłe).
* **Ustawienia „strona po stronie” są pamiętane także po ponownym uruchomieniu programu** (zapis pod nazwą pliku źródłowego + rozmiarem + numerem strony w pliku).

* **Powłoka podglądu Next.js** (`next.config.ts`, `src/app`, `src/db`…) jest tylko adapterem środowiska w chmurze – aplikację buduje się samym Vite (`npm run build:app`, pliki `.bat`). W Windows można ją usunąć bez wpływu na program (szczegóły: `agents.md`, ramka na górze).

## Wersja 25

* **Inteligentna drukarka „PdfForge PDF” (wynik wektorowy).** Dotąd każdy arkusz był zapisywany jako **obraz** (także tekst), więc w wynikowym PDF-ie nie dało się zaznaczać ani szukać tekstu – inaczej niż w drukarce „A PDF”. Teraz wynik składany jest z **prawdziwej zawartości stron** (tekst, czcionki, krzywe i obrazy zostają takie, jak w pliku): tekst jest tekstem, pliki są małe, a ostre linie nie tracą jakości. Zachowane są: wiele stron na arkuszu, skala i dopasowanie, obrót, własny papier, ramki, margines drukarki, kolor / skala szarości / czarno-biały (jako odcienie szarości), oszczędzanie tonera, negatyw, lustro, znak wodny (jako prawdziwy tekst), znaczniki cięcia, linia informacyjna, **adnotacje, komentarze i pola formularza** (wg flag wydruku) **hiperłącza** (adresy URL i skoki do stron) oraz **zakładki**. Szyfrowanie hasłem działa jak dotąd.
* **Kiedy wynik jest obrazem?** Tylko gdy zmienisz jasność / kontrast, zaznaczysz „Drukuj jako obraz” albo wyłączysz tryb w *Właściwości drukarki → Ustawienia PdfForge PDF → Tryb wyniku*. Wtedy do obrazów dopisywana jest **niewidoczna warstwa tekstu** z pliku źródłowego (szukanie i kopiowanie nadal działa; można wyłączyć). W oknie Drukuj nad „Zabezpiecz plik PDF hasłem” zawsze widać, który tryb zostanie użyty i dlaczego.
* **Menu mieszczą się w małym oknie.** Menu **Plik** (i pozostałe menu na pasku), menu podręczne oraz menu panelu bocznego (Komentarz / Zakładki / Strony…) dopasowują się do wysokości okna: najpierw zwarte odstępy i mniejsza czcionka (całe menu widać, jak w dużym oknie), a w bardzo niskim oknie – przewijanie. Podmenu nie są już ucinane. „Zamknij wszystkie” i „Zamknij aplikację” są zawsze dostępne.
* **Budowanie:** `npm run build` = `vite build` (jeden plik `dist/index.html`). Powłoka Next.js zostaje tylko jako adapter podglądu w chmurze: `npm run build:next`. Pliki `.bat`, `desktop/` i `scripts/` bez zmian (ikona EXE, `buduj-exe.bat`, `uruchom.bat`, `debuguj-exe.bat`, `przygotuj-srodowisko.bat`).

## Wersja 27

* **Word → PDF – nowy silnik wysokiej wierności.** Poprzednio plik 2-stronicowy w Wordzie dawał 4 strony, tekst się rozjeżdżał, znikały wcięcia i punkty list, a zdjęcia lądowały w innych miejscach. Teraz program czyta **style Worda** (czcionka, rozmiar, odstępy, interlinia, wcięcia), **prawdziwą numerację list**, **tabele** (szerokości, scalanie, obramowania, cieniowanie), **zdjęcia w tekście i zakotwiczone** (pozycja, zawijanie tekstu, kadrowanie), **nagłówki, stopki i numery stron**, tabulatory z kropkami, justowanie, sekcje (strony poziome, kolumny) i hiperłącza. Czcionki: **Carlito (= Calibri)**, Caladea (= Cambria), Arimo, Tinos, Cousine – takie same szerokości jak w Wordzie, więc liczba stron i łamanie wierszy się zgadzają.
* **Drugi tryb konwersji – jak w czytnikach PDF:** program może uruchomić zainstalowany **Microsoft Word / Excel / PowerPoint** (lub **LibreOffice**) i wyeksportować PDF – wynik identyczny jak w tych programach, także dla `.doc`, `.xls`, `.ppt`. Tylko wersja EXE (Windows; LibreOffice także Linux / macOS).
* **Włączanie / wyłączanie:** *Preferencje → Ogólne → Konwersja do PDF* (oraz w oknie *Konwertuj na PDF…*): **Wbudowana (domyślnie)** · **Microsoft Office / LibreOffice** · **Automatycznie** (Office, a gdy go brak – wbudowana), plus przełącznik „Gdy Office / LibreOffice zawiedzie – użyj silnika wbudowanego”. Obecny silnik wbudowany zostaje i działa wszędzie (także w przeglądarce).
* Naprawiono budowanie podglądu w chmurze (usunięto kolidujący `src/app/page.tsx`). Pliki `.bat`, `desktop/`, ikona EXE – bez zmian.
