# lista.md – pełna lista funkcji: A Reader, A Pro i PdfForge

> Plik roboczy dla ludzi i agentów AI. **Za każdą poprawkę / zmianę aktualizuj komplet: `lista.md`, `porownanie.md`, `agents.md` i `README.md`** (w tym pliku: zmień symbol w kolumnie PdfForge i dopisz wpis w sekcji „Dziennik zmian listy”).
> Porównanie z trzecim programem (`storytold/pdfcraft`, Rust) jest w `porownanie.md`. Opis budowy: `agents.md`.

Legenda: ✅ jest · ◐ częściowo · ❌ brak (do zrobienia) · ➖ nie dotyczy / nie planowane
Kolumny: **Reader** = A Reader (bezpłatny) · **Pro** = A Pro · **PdfForge** = ta aplikacja (wersja 30).

## 0a. Konwersja (v30)

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Przycisk „Konwertuj” na pasku | ◐ | ✅ | ✅ **nowe v30** | menu: PDF → inne / pliki → PDF |
| PDF → Word: paski, linie, kolumny tabulatorami | ➖ | ✅ | ✅ **poprawione v30** | sprawdzone na `T/c.pdf` |
| Word → PDF: kształty (linie, paski, prostokąty, elipsy) | ➖ | ✅ | ✅ **nowe v30** | silnik wbudowany; sprawdzone na `T/c.docx` |
| Word → PDF: WordArt / SmartArt / wykresy | ➖ | ✅ | ❌ | użyj Office / LibreOffice |
| Wybór miejsca zapisu wyniku konwersji | ✅ | ✅ | ✅ **nowe v30** | Firefox: tylko pobieranie |

## 0. Zaznaczanie w dokumencie (v29)

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Zaznaczanie i kopiowanie tekstu w widoku | ✅ | ✅ | ✅ **nowe v29** | narzędzie „Zaznaczanie” – `components/SelectLayer.tsx` |
| Zaznaczenie zdjęcia / grafiki → kopiuj / zapisz PNG | ✅ | ✅ | ✅ **nowe v29** | zdjęcia w oryginalnej rozdzielczości, grafika wektorowa jako wycinek strony; dwuklik = kopiuj |
| Klikalne odnośniki WWW w widoku | ✅ | ✅ | ✅ **nowe v29** | linki wewnętrzne (do stron) – ❌ |
| Podpowiedź OCR dla skanu bez tekstu | ✅ | ✅ | ✅ **nowe v29** | |

## 1. Plik

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Otwórz plik / wiele plików | ✅ | ✅ | ✅ | także przeciągnięcie z Eksploratora, „Otwórz za pomocą” (EXE) |
| Otwórz z adresu URL (OneDrive, Dysk Google, Dropbox) | ◐ | ✅ | ✅ | EXE pobiera bez CORS i z ochroną SSRF |
| Ostatnio otwierane | ✅ | ✅ | ✅ **nowe v19** | trwała lista (miniatura, strony, rozmiar, data, przypinanie) na ekranie głównym i w menu Plik → Otwórz ostatnie; EXE otwiera po ścieżce, przeglądarka prosi o ponowny wybór pliku |
| Zapisz / Zapisz jako | ✅ | ✅ | ✅ **ulepszone v23** | „Zapisz” **nadpisuje plik źródłowy** (EXE: po ścieżce, Chrome/Edge: uchwyt pliku) i pokazuje okno z wynikiem; „Zapisz jako” otwiera okno systemowe **w folderze pliku**; czytelne komunikaty błędów (plik otwarty w innym programie, tylko do odczytu, brak uprawnień, brak miejsca…) – `lib/fileIO.ts` |
| Zapisz kopię / Zapisz jako tekst | ✅ | ✅ | ◐ | eksport TXT w „Eksportuj plik PDF” |
| Przywróć (ostatnio zapisana wersja) | ✅ | ✅ | ❌ | |
| Utwórz PDF (pusty / z obrazów / z tekstu) | ➖ | ✅ | ✅ **ulepszone v23** | okno „Utwórz pusty plik PDF” (rozmiar A0–A5/Letter/własny, orientacja, liczba stron, nazwa); przycisk „+” na pasku kart i Ctrl+N |
| Utwórz PDF ze skanera / schowka / strony WWW | ➖ | ✅ | ❌ | |
| Konwertuj Word / Excel / PowerPoint → PDF | ➖ | ✅ | ✅ **nowe v26** | okno „Konwertuj na PDF…” (Plik → Utwórz) **oraz automatycznie przy otwieraniu / przeciąganiu pliku** (Ctrl+O, EXE: „Otwórz za pomocą”). Obsługa: `.docx` (akapity, nagłówki, listy, tabele, pogrubienie / kursywa / podkreślenie, obrazy PNG / JPEG, rozmiar strony i marginesy, podziały stron), `.xlsx` (wszystkie arkusze, tabele z ramkami, układ poziomy dla szerokich), `.pptx` (slajdy w oryginalnych pozycjach: tekst, obrazy, tabele), `.odt` / `.ods`, `.rtf`, `.html`, `.md`, `.csv` / `.tsv`, `.json`, `.txt`, `.xml` – `lib/convertToPdf.ts`. Układ uproszczony (bez wykresów, kształtów, formuł, nagłówków / stopek Office) **v27:** nowy silnik Word → PDF (style, listy, tabele, obrazy zakotwiczone, nagłówki / stopki) + tryb „Microsoft Office / LibreOffice” (EXE) przełączany w Preferencjach; formaty .doc / .xls / .ppt / .odp przez Office. |
| Eksport PDF → obrazy (PNG/JPEG), tekst | ◐ | ✅ | ✅ | ZIP dla wielu stron |
| Eksport PDF → Word / Excel / PowerPoint / HTML / RTF / XML | ➖ | ✅ | ✅ **nowe v26** | Plik → Eksportuj / Zapisz jako inny (okno „Konwertuj / eksportuj PDF”): **DOCX** (edytowalny tekst, nagłówki, listy, tabele, strony o rozmiarze PDF), **XLSX** (wykryte tabele → arkusze, liczby jako liczby), **PPTX** (tekst w oryginalnych miejscach + tabele albo obraz strony), **HTML, RTF, XML** – `lib/convertFrom.ts`, `lib/pdfStructure.ts` (heurystyczne wykrywanie akapitów, nagłówków, punktorów i tabel). Skany wymagają najpierw OCR; złożone układy kolumnowe mogą wymagać poprawek |
| Eksport PDF → CSV (tabele) / Markdown / JSON / EPUB | ➖ | ◐ | ✅ **nowe v26** | to samo okno; CSV z wyborem separatora (domyślnie `;` dla polskiego Excela), JSON ze współrzędnymi wierszy, EPUB z rozdziałem na stronę i spisem treści |
| Eksport PDF → PostScript / EPS / PDF/A | ➖ | ✅ | ✅ **v26** | PDF/A-1b/2b/3b (Zapisz jako inny → PDF/A, v20); **PostScript Level 2 i EPS** (v26, strony jako obrazy JPEG – ASCII85 + DCTDecode; nie jest to PostScript wektorowy) |
| Właściwości dokumentu | ✅ | ✅ | ✅ | |
| Połącz pliki w jeden PDF | ➖ | ✅ | ✅ | ekran z krokami, kolejność stron, przeciąganie |
| Podziel dokument | ➖ | ✅ | ✅ **nowe v17** | co N stron, każda strona osobno, własne zakresy → ZIP lub karty; po zakładkach – ❌ (panel zakładek jest od v19, dzielenie po nich – do zrobienia) |
| Portfolio PDF | ◐ | ✅ | ✅ **nowe v19** | „Portfolio PDF…”: tworzenie (dowolne pliki + strona tytułowa + wpis /Collection, widok lista / kafelki) oraz podgląd i zapis załączników otwartego pliku; brak edycji układu portfolio i pól schematu |
| Udostępnij / Wyślij e-mailem / chmura | ✅ | ✅ | ❌ | program jest w pełni offline |
| Zamknij kartę / wiele kart | ✅ | ✅ | ✅ | |
| **Drukuj** (Ctrl+P) | ✅ | ✅ | ✅ | patrz sekcja 8 |
| **Wirtualna drukarka PDF** („A PDF”) | ➖ | ✅ (sterownik) | ✅ **„PdfForge PDF”** – **inteligentna (wektorowa) od v25** | w oknie Drukuj; zapis do PDF, presety jakości; **tekst zostaje tekstem** (zaznaczanie, szukanie, mały plik), nie obraz |

## 2. Edycja i wyszukiwanie

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Cofnij / Ponów | ◐ | ✅ | ✅ | |
| Kopiuj / Wklej / Wytnij | ✅ | ✅ | ◐ | brak „Wytnij” |
| Zaznacz wszystko | ✅ | ✅ | ◐ | |
| Znajdź (Ctrl+F), kolejne/poprzednie, wielkość liter | ✅ | ✅ | ✅ | od wersji 13 |
| Wyszukiwanie zaawansowane (wiele plików, słowa całe, zakładki, komentarze) | ✅ | ✅ | ✅ **nowe v20** | Ctrl+Shift+F: bieżący dokument / wszystkie otwarte karty / pliki z dysku, tekst + zakładki + komentarze, całe słowa, wielkość liter, wyrażenia regularne; kliknięcie wyniku otwiera stronę i podświetla trafienia (`lib/advSearch.ts`). Pasek Ctrl+F ma też „Całe słowa” |
| Sprawdzanie pisowni | ✅ | ✅ | ✅ **nowe v20** | Shift+F7: słowniki polski i angielski wbudowane (offline, Web Worker), propozycje, pomiń / pomiń wszystkie / dodaj do słownika, własny słownik; tekst PDF poprawia się w „Edytuj PDF” (`lib/spell.ts`) |
| Pasek właściwości (Ctrl+E) | ◐ | ✅ | ✅ **nowe v20** | Ctrl+E: kolor, grubość i krycie zaznaczonego komentarza, kolor nowych komentarzy, informacje o stronie (`PropertiesBar.tsx`) |
| Preferencje programu (Ctrl+K) | ✅ | ✅ | ✅ **rozbudowane v23** | okno z kategoriami: Ogólne, Zapisywanie, Widok, Panel boczny, Drukowanie, Wydajność, **Skróty klawiaturowe** (własne kombinacje, wykrywanie konfliktów) – `lib/prefs.ts`, `lib/keymap.ts`, `PreferencesDialog.tsx` |
| Menu Plik jak w czytnikach PDF (Otwórz ostatnie, Utwórz, Eksportuj, Szukaj, Widok, Okno, Pomoc, Preferencje, Ochrona…) | ✅ | ✅ | ✅ **nowe v23** | `MenuBar.tsx`; „Udostępnij plik” (Web Share), „Wklej” PDF / link ze schowka |
| Menu i menu podręczne mieszczą się w małym oknie (zwarte odstępy, przewijanie, podmenu nieucinane) | ➖ | ➖ | ✅ **nowe v25** | `lib/menuFit.ts`, `MenuBar.tsx`, `Menu.tsx`: menu Plik („Zamknij wszystkie”, „Zamknij aplikację”) i menu panelu bocznego są zawsze w całości dostępne |
| Panel boczny – ustawienia (rozmiar miniatur, numery, szerokości paneli) | ✅ | ✅ | ✅ **nowe v23** | koło zębate na pasku bocznym dokumentu (`SidePanelSettings.tsx`) |
| **Własne skróty** – panel boczny „Skróty” (⚡): dodawanie, edycja, usuwanie, kolejność, przypinanie do prawego paska, kolor, eksport / import JSON | ➖ | ➖ | ✅ **nowe v26** | `lib/shortcuts.ts`, `components/ShortcutsPanel.tsx`; akcją jest **dowolne polecenie z katalogu** (każde narzędzie / okno), otwarcie PDF z adresu URL albo link WWW; menu prawego paska: „Skróty”, „Dodaj skrót…” |
| Własne skróty **klawiaturowe** do dowolnego polecenia (wykrywanie konfliktów z wbudowanymi, ostrzeżenie o AltGr) | ➖ | ◐ | ✅ **nowe v26** | okno „Dodaj / edytuj skrót” (nagrywanie kombinacji), także w Preferencje → Skróty klawiaturowe → „Własne skróty”; wbudowane skróty dalej zmienia się osobno (`lib/keymap.ts`) |
| Skróty wbudowane programu – podgląd w panelu bocznym | ➖ | ➖ | ✅ **nowe v26** | sekcja „Wbudowane skróty programu” w panelu „Skróty”, przycisk „Klawisze” → Preferencje |
| Przycisk „Właściwości” drukarki otwiera okno systemowe (EXE) – wybór: systemowe / PdfForge / pytaj | ➖ | ✅ | ✅ **nowe v23** | Preferencje → Drukowanie; „Zaawansowane” opcjonalnie też systemowe |
| Wydruk strona po stronie – pamięć ustawień przy zmianach stron i po zamknięciu okna | ➖ | ➖ | ✅ **nowe v23** | `lib/printMemory.ts` (reguły pod identyfikatorami stron) |
| Podgląd wydruku: pasek przewijania arkuszy, pamięć arkuszy, szybki podgląd A3 | ◐ | ✅ | ✅ **nowe v23** | `PrintDialog.tsx`, `printStamps.ts` (szybka ścieżka dla plików bez zmian) |

## 3. Widok i nawigacja

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Paleta poleceń (Ctrl+K) – szukanie i uruchamianie dowolnego polecenia | ➖ | ➖ | ✅ **nowe v21** | wyszukiwanie bez polskich znaków, strzałki + Enter, wyszarzone polecenia wymagające pliku |
| Powiększ / Zmniejsz, poziom %, do 3200 % | ✅ | ✅ | ✅ | ostry kafel widocznego fragmentu przy dużych rysunkach |
| Dopasuj do szerokości / strony / rzeczywisty rozmiar | ✅ | ✅ | ✅ | |
| Dynamiczne powiększanie, lupa, narzędzie „Zdjęcie” | ✅ | ✅ | ✅ | |
| Rączka / Zaznaczanie | ✅ | ✅ | ✅ | |
| Pierwsza / poprzednia / następna / ostatnia strona, numer | ✅ | ✅ | ✅ | |
| Poprzedni / następny widok | ✅ | ✅ | ❌ | |
| Pojedyncza strona / dwie strony / dwie strony ciągłe | ✅ | ✅ | ❌ | |
| Włącz przewijanie, tryb odczytu | ✅ | ✅ | ❌ | |
| Obrót widoku (bez zmiany pliku) | ✅ | ✅ | ◐ | obrót strony tak, widoku osobno – ❌ |
| Pełny ekran | ✅ | ✅ | ✅ | |
| Siatka, linijki, linie pomocnicze, linie grubości | ✅ | ✅ | ❌ | |
| Panel miniatur | ✅ | ✅ | ✅ | |
| Panel zakładek | ✅ | ✅ | ✅ **v19** | zakładki z pliku + własne, zapis do PDF; przeciąganie / zagnieżdżanie własnych – ❌ |
| Panel załączników, warstw, zawartości, znaczników | ✅ | ✅ | ❌ | |
| Paski: menu (F9), narzędzi (F8), lewy (F7), reset (Alt+F8) | ✅ | ✅ | ✅ | pełne dostosowanie pasków |
| Menu kontekstowe (prawy przycisk) | ✅ | ✅ | ✅ | |
| Czytaj na głos | ✅ | ✅ | ❌ | |

## 4. Komentarze i adnotacje

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Notatka, zakreślenie, podkreślenie, przekreślenie | ✅ | ✅ | ✅ | |
| Prostokąt, okrąg, linia, strzałka, rysunek odręczny | ✅ | ✅ | ✅ | |
| Wielokąt, chmurka, połączone linie | ✅ | ✅ | ❌ | |
| Pole tekstowe / dymek tekstowy | ✅ | ✅ | ❌ | |
| Wstaw / zastąp zaznaczony tekst | ✅ | ✅ | ❌ | |
| Stemple (gotowe, własne, ze zdjęcia) | ✅ | ✅ | ✅ | okno „Dodaj stempel” |
| Dołącz plik / nagraj dźwięk | ✅ | ✅ | ❌ | |
| Gumka | ✅ | ✅ | ❌ | |
| Panel komentarzy: sortowanie, filtry, odpowiedzi, status, eksport | ✅ | ✅ | ✅ | |
| Wyślij do komentowania / śledź komentarze | ➖ | ✅ | ❌ | |

## 5. Edycja treści PDF

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Edycja tekstu (czcionka, rozmiar, kolor, listy, wyrównanie, interlinia, indeksy) | ➖ | ✅ | ✅ | |
| Dodawanie tekstu | ➖ | ✅ | ✅ | |
| Dodawanie / zamiana / usuwanie obrazów | ➖ | ✅ | ✅ | |
| Dodawanie łączy | ➖ | ✅ | ✅ | |
| Znak wodny (dodaj / aktualizuj / usuń) | ➖ | ✅ | ✅ | |
| Tło strony | ➖ | ✅ | ✅ **nowe v17** | jednolity kolor pod treścią, wybrane strony |
| Nagłówek i stopka, numeracja stron | ➖ | ✅ | ✅ | + numeracja strona po stronie |
| Numeracja Batesa | ➖ | ✅ | ✅ **v17** | znacznik `<<bates>>` / `<<bates:8>>` w nagłówku i stopce (+ gotowe wzory), prefiks zwykłym tekstem |
| Kadrowanie stron / pola strony | ➖ | ✅ | ✅ **nowe v17** | „Kadruj strony…” – marginesy w mm, wybrane strony (CropBox) |
| Zakładki (dodaj / edytuj) | ➖ | ✅ | ◐ **nowe v19** | Panel zakładek (prawy pasek, Widok → Panel zakładek): drzewo zakładek z pliku, własne zakładki (dodaj / zmień nazwę / usuń), zapis do PDF; brak przeciągania i zagnieżdżania własnych zakładek |
| Przyciski, film, dźwięk, 3D, rich media, JavaScript | ➖ | ✅ | ❌ | |
| Redagowanie (zaczernianie, trwałe usuwanie) | ➖ | ✅ | ❌ | |
| Porównaj dwa pliki | ➖ | ✅ | ❌ | |

## 6. Organizowanie stron

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Obróć, usuń, wstaw pustą, przenieś (przeciąganie) | ➖ | ✅ | ✅ | |
| Wyodrębnij / duplikuj / kopiuj do pliku | ➖ | ✅ | ✅ | |
| Wstaw strony z innego pliku | ➖ | ✅ | ✅ | |
| Zastąp strony | ➖ | ✅ | ❌ | |
| Podziel dokument (co N stron / po zakładkach) | ➖ | ✅ | ◐ **v17** | co N stron / zakresy – tak; po zakładkach – ❌ |
| Etykiety stron, przejścia, szablony stron | ➖ | ✅ | ❌ | |

## 7. Formularze, podpisy, ochrona

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Wypełnianie pól formularza (AcroForm) | ✅ | ✅ | ✅ | |
| Wypełnij i podpisz: tekst, data, ✔/✘, podpis wpisany i odręczny | ✅ | ✅ | ✅ | |
| Tworzenie pól formularza (edytor formularzy) | ➖ | ✅ | ❌ | |
| Rozpowszechnianie / śledzenie formularzy | ➖ | ✅ | ❌ | |
| Podpis cyfrowy certyfikatem (.p12/.pfx), widoczny i niewidoczny | ✅ | ✅ | ✅ | PKCS#7 `adbe.pkcs7.detached` |
| Weryfikacja podpisów (integralność, zmiany, łańcuch, zaufanie) | ✅ | ✅ | ✅ | zielony ptaszek / żółte „?” / czerwone ✗ jak w A |
| Lista zaufanych certyfikatów, własne certyfikaty | ✅ | ✅ | ✅ | wbudowane AATL / EUTL / polska TSL |
| Znacznik czasu RFC 3161, podpis certyfikujący, PAdES | ✅ | ✅ | ◐ | rozpoznawanie rodzaju tak; dodawanie znacznika – ❌ |
| Ochrona hasłem / szyfrowanie / uprawnienia | ➖ | ✅ | ✅ **v18** | Plik → „Zabezpiecz hasłem…” / „Zapisz jako…” oraz drukarka „PdfForge PDF”: RC4 40 / RC4 128 / AES-128 / AES-256, hasło otwierania i właściciela, uprawnienia (qpdf-wasm, `src/lib/pdfCrypto.ts`) |
| Otwieranie plików zaszyfrowanych (hasło) | ✅ | ✅ | ✅ **v18** | własne okno hasła; plik jest odszyfrowywany do kopii roboczej w pamięci (pdf-lib potrafi wtedy go zapisać, połączyć, wydrukować); także pliki z hasłem właściciela |
| Usuń ukryte informacje / Oczyść dokument | ➖ | ✅ | ✅ **nowe v17** | informacje o dokumencie, XMP, JavaScript, załączniki, zakładki, miniatury |
| Zatwierdź wszystkie podpisy, zobacz podpisaną wersję | ✅ | ✅ | ❌ | |

## 8. Drukowanie (to, co jest w oknie „Drukuj” A) – **szczegółowo**

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Wybór drukarki | ✅ | ✅ | ✅ | EXE: lista z systemu, druk bez okna systemowego; zawsze też „PdfForge PDF” |
| **Przycisk „Właściwości” drukarki** | ✅ | ✅ | ✅ **nowe w v16** | okno z zakładkami: Ustawienia · Układ · Jakość · Znak wodny · O… (jak sterownik) |
| Prawdziwe okno sterownika Windows (zakładki producenta) | ✅ | ✅ | ✅ EXE | `rundll32 printui.dll,PrintUIEntry` – przycisk „Okno sterownika Windows…” |
| **Przycisk „Zaawansowane”** | ✅ | ✅ | ✅ **nowe w v16** | Wyjście (kolor, dpi, negatyw, lustro) · Znaczniki · PostScript (info) · Zarządzanie kolorami (jasność, kontrast) |
| Liczba kopii, grupowanie | ✅ | ✅ | ✅ | |
| Druk w skali szarości (czerń i biel) | ✅ | ✅ | ✅ | z progiem |
| Oszczędzaj tusz / toner | ✅ | ✅ | ✅ | |
| Zakres: wszystkie / bieżąca / strony / zaznaczone | ✅ | ✅ | ✅ | |
| Parzyste / nieparzyste, odwrócona kolejność | ✅ | ✅ | ✅ | |
| Dopasuj / Faktyczny rozmiar / Zmniejsz zbyt duże / Skala niestandardowa | ✅ | ✅ | ✅ | względem obszaru druku drukarki |
| Wiele stron na arkuszu, broszura, plakat | ✅ | ✅ | ◐ | wiele stron – tak; plakat i broszura – ❌ |
| Wybierz źródło papieru według rozmiaru strony PDF | ✅ | ✅ | ✅ | „Automatyczny dobór papieru” |
| Orientacja: auto / pionowa / pozioma | ✅ | ✅ | ✅ | |
| Komentarze i formularze: dokument / ze znacznikami / ze stemplami / tylko pola | ✅ | ✅ | ◐ | wydruk z komentarzami przez `buildPdf` |
| Ustawienia strony… (papier, marginesy) | ✅ | ✅ | ✅ | |
| Podgląd na żywo + obszar niedrukowalny drukarki (zakreskowany) | ✅ | ✅ | ✅ | |
| Druk dwustronny (długa / krótka krawędź, od wybranej strony) | ✅ | ✅ | ✅ | |
| **Sekcje okna Drukuj** (zwijanie do jednego wiersza, ukrywanie, zmiana kolejności, np. orientacja papieru przed zakresem stron) | ➖ | ➖ | ✅ **nowe v19** | menu „Układ → Sekcje okna”, przyciski ▲ ▼ ukryj na nagłówku sekcji, pasek ukrytych sekcji na dole |
| **Układ minimalistyczny** okna Drukuj (jak okno Drukuj w czytniku PDF) | ✅ | ✅ | ✅ **poprawiony v21** | „Układ → Minimalistyczny”: drukarka, kopie, kolor, strony, rozmiar, orientacja – **v21: dwie jawne kolumny, bez poziomego przewijania, napisy się zawijają (nic nie jest ucięte), menu „Układ” w 2 kolumnach bez przewijania** |
| **Po wydrukowaniu do PDF: otwórz / nie otwieraj wyniku** | ➖ | ➖ | ✅ **nowe v19** | sekcja „Po wydrukowaniu” w oknie Drukuj; domyślnie wyłączone |
| Wydruk **strona po stronie** (osobne ustawienia i kopie) | ➖ | ➖ | ✅ | unikat PdfForge |
| Liczby stron w oknie Drukuj („Wszystkie (N)”, „Zaznaczone”) uwzględniają strony pominięte w „strona po stronie” + „Przywróć pominięte” | ➖ | ➖ | ✅ **nowe v24** | `PrintDialog.tsx` (`printableAll`, `restoreSkipped`) |
| Pasek arkuszy w podglądzie: `<` `>` w ramkach, suwak z uchwytem, przeskok na dowolny arkusz, pole numeru | ✅ | ✅ | ✅ **nowe v24** | `PrintPreviewTools.tsx` → `SheetNav` |
| Powiększanie podglądu wydruku (−/+, Dopasuj, 1:1, Ctrl + kółko, przesuwanie) i duże okno podglądu; ostrość rośnie z przybliżeniem | ◐ | ◐ | ✅ **nowe v24** | `PrintPreviewTools.tsx` → `PreviewViewer`, mnożnik `resMul` w `PrintDialog.tsx` |
| Informacje pod podglądem (zmniejszanie stron, stemple podpisów) – włącz / wyłącz w Preferencjach (domyślnie wyłączone) | ➖ | ➖ | ✅ **nowe v24** | `prefs.printNoteScale`, `prefs.printNoteSign` |
| „Strona po stronie”: ostre miniatury, skala do 600 %, lupa / dwuklik = duży podgląd strony, wyraźniejsze strony pominięte | ➖ | ➖ | ✅ **nowe v24** | `PageFace` (`sharp`), `PrintPagesDialog.tsx` |
| „Strona po stronie”: ustawienia pamiętane po ponownym uruchomieniu programu | ➖ | ➖ | ✅ **nowe v24** | `lib/printMemory.ts` (zapis trwały w `localStorage`) |
| Jakość do 1200 dpi, „Drukuj jako obraz” | ✅ | ✅ | ✅ | |
| Profile (zapisane ustawienia) | ◐ | ◐ | ✅ | import / eksport |
| Podsumowanie komentarzy | ✅ | ✅ | ❌ | |
| Podgląd wyjściowy / inspekcja wstępna (separacje, kolory dodatkowe) | ➖ | ✅ | ❌ | |

### 8.1 Własna drukarka PDF (odpowiednik „A PDF”)

| Funkcja drukarki „A PDF” | PdfForge PDF | Uwagi |
| --- | :-: | --- |
| Ustawienia domyślne (Druk o wysokiej jakości, Jakość drukarska, Najmniejszy rozmiar pliku, Standardowy, Za duże strony) | ✅ | presety zmieniają rozdzielczość / format / jakość JPEG |
| Edycja ustawień (Ogólny, Obrazy, Kolor, Zaawansowane) | ✅ | okno „… – Ustawienia PdfForge PDF” |
| Ochrona A PDF (hasło) | ✅ **v18** | okno Drukuj → „Zabezpiecz plik PDF hasłem” (RC4 / AES) |
| Folder wyjściowy: „Pytaj o nazwę pliku” / stały folder | ✅ | stały = `Dokumenty\PdfForge PDF` |
| Rozmiar strony PDF (A0–A5, Letter, Legal, Tabloid, auto, **własny**) | ✅ | **własny rozmiar papieru (Dodaj… / Usuń) – ✅ v17**, zapamiętywany; działa też w oknie Drukuj |
| Zastąp istniejący plik | ✅ | w stałym folderze |
| Wyświetlaj wyniki | ✅ | otwiera wynik w nowej karcie |
| Dodaj informacje o dokumencie | ✅ | tytuł, autor, producent, data |
| Korzystaj tylko z czcionek systemowych | ➖ | czcionki są kopiowane z pliku źródłowego (osadzone) – nie dotyczy |
| Usuwaj pliki log | ➖ | nie tworzymy plików log |
| **Tryb inteligentny (wektorowy): tekst i grafika zostają w PDF** | ✅ **nowe v25** | `lib/vectorPdf.ts` (pdf-lib `embedPages`): strony źródłowe osadzane jako zawartość, nie bitmapa; kolor / szarość / czarno-biały (jako szarość), oszczędzanie tonera, negatyw, lustro, znak wodny (prawdziwy tekst), znaczniki cięcia, linia informacyjna, wiele stron na arkuszu, obrót, skala, własny papier, ramki |
| Zachowanie adnotacji, komentarzy i pól formularza w wyniku | ✅ **nowe v25** | wygląd (AP) spłaszczany do zawartości zgodnie z flagami wydruku / ustawieniem „Dokument i znaczniki” |
| Zachowanie hiperłączy (URL i skoki do stron) w wyniku | ✅ **nowe v25** | przeliczane na położenie na arkuszu (bez trybu lustra) |
| Niewidoczna warstwa tekstu, gdy arkusz musi być obrazem | ✅ **nowe v25** | `lib/textLayer.ts` – tekst z pliku (tryb renderowania 3), ustawienie „Tryb wyniku” w ustawieniach drukarki |
| Zachowanie zakładek (konspektu) w wyniku | ✅ **nowe v25** | `collectOutline` → `writeOutline`, cel = pierwszy arkusz z daną stroną |
| Zachowanie etykiet stron, nazwanych miejsc docelowych, załączników i warstw w wyniku | ❌ | do zrobienia |
| Zgodność (PDF 1.3–1.7), miniatury, szybki podgląd | ◐ | zawsze PDF 1.7, strumienie obiektów; **od v25 wynik jest domyślnie wektorowy** (tekst zaznaczalny); obraz tylko gdy zmieniono jasność / kontrast, „Drukuj jako obraz” albo wyłączono tryb inteligentny (wtedy dochodzi niewidoczna warstwa tekstu) |
| Standardy PDF/A, PDF/X | ◐ **v20** | kontrola i konwersja PDF/A-1b, 2b, 3b oraz PDF/X-1a, X-3, X-4 (`lib/pdfStandards.ts`): XMP, profil sRGB, OutputIntent, ID, TrimBox, usunięcie JS / przezroczystości. Nie osadza czcionek i nie zamienia RGB→CMYK – raport to wskazuje; pełną zgodność potwierdza walidator |

## 9. Narzędzia dodatkowe

| Funkcja | Reader | Pro | PdfForge | Uwagi |
| --- | :-: | :-: | :-: | --- |
| OCR (rozpoznawanie tekstu) | ➖ | ✅ | ✅ | tesseract.js, dane języka z internetu przy pierwszym użyciu |
| Kompresja / optymalizacja PDF | ➖ | ✅ | ✅ | |
| Dodaj stempel | ✅ | ✅ | ✅ | |
| Pomiar (narzędzia wymiarowania) | ✅ | ✅ | ❌ | |
| Kreator operacji / skrypty | ➖ | ✅ | ❌ | |
| Przygotuj na dostępność (znaczniki) | ➖ | ✅ | ❌ | |
| Inspekcja wstępna (preflight) | ➖ | ✅ | ◐ **v20** | kontrola zgodności PDF/A i PDF/X (czcionki, szyfrowanie, JS, przezroczystość, XMP, OutputIntent, TrimBox); pełny preflight druku – ❌ |
| Pliki PDF/A, PDF/X, PDF/E | ➖ | ✅ | ◐ **v20** | A i X – tak (patrz wyżej); PDF/E – ❌ |

## 10. Windows / EXE

| Funkcja | PdfForge | Uwagi |
| --- | :-: | --- |
| `uruchom.bat` – start w przeglądarce | ✅ | |
| `buduj-exe.bat` – przenośny `release\PdfForge.exe`, **menu wyboru metody** (szybka a4/16, klasyczna a4/14, klasyczna z naprawą a4/15, lokalna, folder, tylko aplikacja, automat) | ✅ **v17** | |
| `debuguj-exe.bat` – DevTools i logi | ✅ | |
| `przygotuj-srodowisko.bat` – jednorazowa instalacja zależności w systemie | ✅ **nowe v16** | `%LOCALAPPDATA%\PdfForge\toolchain` |
| Właściwa ikona EXE (czerwona kartka z P i ołówkiem) – pilnowana skryptem | ✅ **nowe v16** | `scripts/check-icon.mjs`, wzorzec w `desktop/icon-master/` |
| Skojarzenie z plikami PDF („Otwórz za pomocą”) | ✅ | |
| Instalator (NSIS) / autoaktualizacja | ❌ | |
| Drukarka systemowa „PdfForge PDF” widoczna w innych programach | ◐ **v17** | EXE: przycisk „Zainstaluj drukarkę” (PowerShell `Add-Printer`) na sterowniku „Microsoft Print to PDF”, port `PORTPROMPT:`; własny sterownik producenta – ❌ (wymaga podpisanego sterownika Windows) |

## Dziennik zmian listy

* **v30** – nowe ✅: przycisk „Konwertuj”, kształty w Word → PDF, wybór miejsca zapisu konwersji. Poprawione: PDF → Word (paski, kolumny, odstępy), Word → PDF (czcionki, punktory, ujemne wcięcia, łamy). Nadal ❌: WordArt / SmartArt / wykresy.

* **v29** – nowe ✅: zaznaczanie / kopiowanie tekstu, zdjęć i grafik w widoku, odnośniki WWW, podpowiedź OCR (sekcja 0). Poprawione: Word → PDF (przywrócone czcionki `src/fonts`, znaki spoza czcionki, ✅ przypisy dolne i końcowe, ◐ równania jako tekst), PDF → Word (domyślnie „płynne akapity”, brak samotnych słów i nakładania, kolumny nie przecinają tytułów). Nadal ❌: WordArt / SmartArt / wykresy w Word → PDF.

* **v27** – dodano / zmieniono: **Word → PDF wysokiej wierności** (✅ DOCX: style, numeracja, tabele, obrazy w tekście i zakotwiczone, nagłówki / stopki, sekcje, kolumny, tabulatory; XLSX / PPTX / ODT – nadal ◐ uproszczone) oraz **tryb konwersji przez zainstalowany Microsoft Office / LibreOffice** (◐ – niesprawdzony na Windows), wybór: Preferencje → Ogólne → Konwersja do PDF. Brakuje: przypisy dolne, WordArt / SmartArt / wykresy, równania.
* **v26** – dodano / zmieniono: **Konwersja PDF ↔ Word / Excel / PowerPoint i inne** (✅ – patrz sekcja 1: DOCX, XLSX, PPTX, HTML, RTF, XML, CSV, Markdown, JSON, EPUB, PostScript, EPS; Word / Excel / PowerPoint / ODT / ODS / RTF / HTML / Markdown / CSV / JSON / TXT → PDF, także automatycznie przy otwieraniu pliku); **własne skróty w panelu bocznym** (✅ – dodawanie, edycja, przypinanie, klawisze); nowe polecenia w katalogu (`tool-convert`, `tool-toPdf`, `tool-convert-docx/xlsx/pptx`, `tool-split`, `tool-crop`, `tool-background`, `tool-sanitize`, `shortcuts-panel`) – można je dodać na paski narzędzi i w skróty; porównanie z `PDFCraftTool/pdfcraft` w `porownanie.md`. Pozostaje ❌: konwersja skan → Word z OCR „w jednym kroku”, wykresy / kształty w konwersji, PPTX → PDF z kształtami, DOCX nagłówki / stopki.
* **v25** – dodano/ulepszono: **inteligentna, wektorowa drukarka „PdfForge PDF”** (✅ – tekst zostaje tekstem; adnotacje, pola formularza i hiperłącza zachowane; blendy dla szarości / negatywu; znak wodny jako tekst; tryb obrazu tylko dla jasności / kontrastu i „Drukuj jako obraz”, wtedy niewidoczna warstwa tekstu), **menu dopasowane do wysokości okna** (✅ – menu Plik i menu podręczne nie wychodzą poza ekran). Zmieniono wpisy 8.1 (rastrowy → wektorowy). Nadal ❌: zakładki / etykiety stron w wyniku drukarki, pozycje z „Do zrobienia” w `agents.md` 28.

* **v24** – dodano/ulepszono: liczby stron w oknie Drukuj zgodne ze „strona po stronie” (usunięto listę pominiętych stron pod podsumowaniem), niebieska i zielona informacja pod podglądem – opcjonalne (domyślnie wyłączone), nowy pasek arkuszy z przeskokiem na dowolny arkusz, powiększanie i duże okno podglądu, ostrzejsze strony w „strona po stronie” (lupa, skala do 600 %), trwała pamięć ustawień „strona po stronie”, naprawa budowania EXE (przypięte wersje zależności, `build:app`, składowisko z `package-lock.json`).

* **v23** – dodano/ulepszono: „Zapisz” naprawdę nadpisuje plik + okno wyniku i komunikaty błędów, „Zapisz jako” w folderze pliku, „Utwórz pusty PDF” (okno, menu „+”, Ctrl+N), menu Plik jak w czytnikach PDF, rozbudowane Preferencje (Ctrl+K) ze skrótami klawiaturowymi, ustawienia panelu bocznego, „Właściwości” drukarki → okno systemowe (wybór w Preferencjach), pamięć ustawień „strona po stronie”, pasek przewijania arkuszy w podglądzie wydruku, szybsze wczytywanie i podgląd stron A3 (✅). Paleta poleceń przeniesiona na Ctrl+Shift+K.

* **v21** – dodano: Paleta poleceń Ctrl+K (✅). Poprawiono układ „Minimalistyczny” okna Drukuj (brak poziomego przewijania, zawijane napisy, dwie jawne kolumny, dwukolumnowe menu „Układ”). Z programu usunięto nazwy firm (interfejs: „Jak A” na ekranie głównym; w `.md` zawsze **A**; techniczne identyfikatory PDF/XMP składane w `src/lib/vendorNames.ts`). Przywrócono komplet plików projektu (`.bat`, `desktop/`, `scripts/`) bez powłoki Next.js.

* **v20** – dodano: Wyszukiwanie zaawansowane (✅), Sprawdzanie pisowni (✅), Pasek właściwości Ctrl+E (✅), Standardy PDF/A i PDF/X (◐ – kontrola + konwersja), układ okna Drukuj „Minimalistyczny” w 2 kolumnach z wąskim podglądem + wariant z podglądem na dole, szerokość podglądu i liczba kolumn w menu „Układ”. Poprawiono nieaktualne ❌ (Panel zakładek → ✅). `pdfjs-dist` zaktualizowano do 6.5.438 (`destroyPdf`), ikona EXE jest generowana skryptem `scripts/make-icon.mjs`, pliki `.bat` wołają `scripts/preflight.mjs`, usunięto powłokę Next.js.

* **v19** – dodano: Ostatnio otwierane (✅), Portfolio PDF (✅), Panel zakładek (◐ – odczyt, własne zakładki, zapis do PDF), zwarte menu Plik, sekcje okna Drukuj (zwijanie / ukrywanie / kolejność), układ minimalistyczny, ustawienie „otwórz wynik po zapisie PDF” (domyślnie wyłączone). Wydanie przeniesione do jednego folderu z powłoką Next.js dla podglądu w chmurze (patrz `agents.md` 17.1).
* **v18** – dodano: szyfrowanie PDF (otwieranie z hasłem i zapis RC4 40/128, AES-128, AES-256, hasła, uprawnienia), stemple podpisów cyfrowych w wydruku i w drukarce „PdfForge PDF” (✅), właściwości drukarki odczytywane z systemu (zakładka „Systemowe”, ✅ w EXE), okna Drukuj / Właściwości ze zmianą rozmiaru i układami (obecny, klasyczny, kompaktowy, podgląd po lewej / na dole, własny), pole „Strony:” jak w czytnikach PDF.

* **v17** – dodano: własny rozmiar papieru drukarki PDF, drukarka systemowa (◐), Podziel dokument, Kadruj strony, Tło strony, Usuń ukryte informacje, numeracja Batesa. W `buduj-exe.bat` jest wybór metody budowania (1–7); `przygotuj-srodowisko.bat` nie zamyka okna; naprawiono błąd ENOTDIR składowiska. Nazwa programu: PdfForge.
* **v16** – dodano tę listę; dodano sekcje 8, 8.1 (Właściwości, Zaawansowane, PdfForge PDF) i 10 (środowisko, ikona).
* v15 – (stan wyjściowy) lista „Brakuje” w `agents.md` 9.5 była jedynym spisem braków – zastąpiona tym plikiem.
