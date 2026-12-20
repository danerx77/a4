# lista.md – pełna lista funkcji: Adobe Acrobat Reader, Adobe Acrobat Pro i PdfCraft

> Plik roboczy dla ludzi i agentów AI. **Aktualizuj go przy każdej zmianie funkcji** (zmień symbol w kolumnie PdfCraft i dopisz wpis w sekcji „Dziennik zmian listy” na końcu).
> Porównanie z trzecim programem (`storytold/pdfcraft`, Rust) jest w `porownanie.md`. Opis budowy: `agents.md`.

Legenda: ✅ jest · ◐ częściowo · ❌ brak (do zrobienia) · ➖ nie dotyczy / nie planowane
Kolumny: **Reader** = Adobe Acrobat Reader (bezpłatny) · **Pro** = Adobe Acrobat Pro · **PdfCraft** = ta aplikacja (wersja 16).

## 1. Plik

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Otwórz plik / wiele plików | ✅ | ✅ | ✅ | także przeciągnięcie z Eksploratora, „Otwórz za pomocą” (EXE) |
| Otwórz z adresu URL (OneDrive, Dysk Google, Dropbox) | ◐ | ✅ | ✅ | EXE pobiera bez CORS i z ochroną SSRF |
| Ostatnio otwierane | ✅ | ✅ | ❌ | |
| Zapisz / Zapisz jako | ✅ | ✅ | ✅ | |
| Zapisz kopię / Zapisz jako tekst | ✅ | ✅ | ◐ | eksport TXT w „Eksportuj plik PDF” |
| Przywróć (ostatnio zapisana wersja) | ✅ | ✅ | ❌ | |
| Utwórz PDF (pusty / z obrazów / z tekstu) | ➖ | ✅ | ✅ | |
| Utwórz PDF ze skanera / schowka / strony WWW | ➖ | ✅ | ❌ | |
| Konwertuj Word / Excel / PowerPoint → PDF | ➖ | ✅ | ❌ | |
| Eksport PDF → obrazy (PNG/JPEG), tekst | ◐ | ✅ | ✅ | ZIP dla wielu stron |
| Eksport PDF → Word / Excel / PowerPoint / HTML / RTF / XML | ➖ | ✅ | ❌ | |
| Eksport PDF → PostScript / EPS / PDF/A | ➖ | ✅ | ❌ | |
| Właściwości dokumentu | ✅ | ✅ | ✅ | |
| Połącz pliki w jeden PDF | ➖ | ✅ | ✅ | ekran z krokami, kolejność stron, przeciąganie |
| Podziel dokument | ➖ | ✅ | ◐ | „Wyodrębnij strony”; podział co N stron – ❌ |
| Portfolio PDF | ◐ | ✅ | ❌ | |
| Udostępnij / Wyślij e-mailem / chmura | ✅ | ✅ | ❌ | program jest w pełni offline |
| Zamknij kartę / wiele kart | ✅ | ✅ | ✅ | |
| **Drukuj** (Ctrl+P) | ✅ | ✅ | ✅ | patrz sekcja 8 |
| **Wirtualna drukarka PDF** („Adobe PDF”) | ➖ | ✅ (sterownik) | ✅ **„PdfCraft PDF”** | w oknie Drukuj; zapis do PDF, presety jakości |

## 2. Edycja i wyszukiwanie

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Cofnij / Ponów | ◐ | ✅ | ✅ | |
| Kopiuj / Wklej / Wytnij | ✅ | ✅ | ◐ | brak „Wytnij” |
| Zaznacz wszystko | ✅ | ✅ | ◐ | |
| Znajdź (Ctrl+F), kolejne/poprzednie, wielkość liter | ✅ | ✅ | ✅ | od wersji 13 |
| Wyszukiwanie zaawansowane (wiele plików, słowa całe, zakładki, komentarze) | ✅ | ✅ | ❌ | |
| Sprawdzanie pisowni | ✅ | ✅ | ❌ | |
| Pasek właściwości (Ctrl+E) | ◐ | ✅ | ❌ | |
| Preferencje programu | ✅ | ✅ | ◐ | układ pasków, wygląd stempla, drukarka zapamiętywane w `localStorage` |

## 3. Widok i nawigacja

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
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
| Panel zakładek | ✅ | ✅ | ❌ | |
| Panel załączników, warstw, zawartości, znaczników | ✅ | ✅ | ❌ | |
| Paski: menu (F9), narzędzi (F8), lewy (F7), reset (Alt+F8) | ✅ | ✅ | ✅ | pełne dostosowanie pasków |
| Menu kontekstowe (prawy przycisk) | ✅ | ✅ | ✅ | |
| Czytaj na głos | ✅ | ✅ | ❌ | |

## 4. Komentarze i adnotacje

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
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

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Edycja tekstu (czcionka, rozmiar, kolor, listy, wyrównanie, interlinia, indeksy) | ➖ | ✅ | ✅ | |
| Dodawanie tekstu | ➖ | ✅ | ✅ | |
| Dodawanie / zamiana / usuwanie obrazów | ➖ | ✅ | ✅ | |
| Dodawanie łączy | ➖ | ✅ | ✅ | |
| Znak wodny (dodaj / aktualizuj / usuń) | ➖ | ✅ | ✅ | |
| Tło strony | ➖ | ✅ | ❌ | |
| Nagłówek i stopka, numeracja stron | ➖ | ✅ | ✅ | + numeracja strona po stronie |
| Numeracja Batesa | ➖ | ✅ | ◐ | przez numerację strona po stronie |
| Kadrowanie stron / pola strony | ➖ | ✅ | ❌ | |
| Zakładki (dodaj / edytuj) | ➖ | ✅ | ❌ | |
| Przyciski, film, dźwięk, 3D, rich media, JavaScript | ➖ | ✅ | ❌ | |
| Redagowanie (zaczernianie, trwałe usuwanie) | ➖ | ✅ | ❌ | |
| Porównaj dwa pliki | ➖ | ✅ | ❌ | |

## 6. Organizowanie stron

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Obróć, usuń, wstaw pustą, przenieś (przeciąganie) | ➖ | ✅ | ✅ | |
| Wyodrębnij / duplikuj / kopiuj do pliku | ➖ | ✅ | ✅ | |
| Wstaw strony z innego pliku | ➖ | ✅ | ✅ | |
| Zastąp strony | ➖ | ✅ | ❌ | |
| Podziel dokument (co N stron / po zakładkach) | ➖ | ✅ | ❌ | |
| Etykiety stron, przejścia, szablony stron | ➖ | ✅ | ❌ | |

## 7. Formularze, podpisy, ochrona

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Wypełnianie pól formularza (AcroForm) | ✅ | ✅ | ✅ | |
| Wypełnij i podpisz: tekst, data, ✔/✘, podpis wpisany i odręczny | ✅ | ✅ | ✅ | |
| Tworzenie pól formularza (edytor formularzy) | ➖ | ✅ | ❌ | |
| Rozpowszechnianie / śledzenie formularzy | ➖ | ✅ | ❌ | |
| Podpis cyfrowy certyfikatem (.p12/.pfx), widoczny i niewidoczny | ✅ | ✅ | ✅ | PKCS#7 `adbe.pkcs7.detached` |
| Weryfikacja podpisów (integralność, zmiany, łańcuch, zaufanie) | ✅ | ✅ | ✅ | zielony ptaszek / żółte „?” / czerwone ✗ jak w Adobe |
| Lista zaufanych certyfikatów, własne certyfikaty | ✅ | ✅ | ✅ | wbudowane AATL / EUTL / polska TSL |
| Znacznik czasu RFC 3161, podpis certyfikujący, PAdES | ✅ | ✅ | ◐ | rozpoznawanie rodzaju tak; dodawanie znacznika – ❌ |
| Ochrona hasłem / szyfrowanie / uprawnienia | ➖ | ✅ | ❌ | `pdf-lib` nie szyfruje – potrzebna inna biblioteka |
| Otwieranie plików zaszyfrowanych (hasło) | ✅ | ✅ | ◐ | sprawdzić pdf.js z hasłem – do przetestowania |
| Usuń ukryte informacje / Oczyść dokument | ➖ | ✅ | ❌ | |
| Zatwierdź wszystkie podpisy, zobacz podpisaną wersję | ✅ | ✅ | ❌ | |

## 8. Drukowanie (to, co jest w oknie „Drukuj” Adobe) – **szczegółowo**

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| Wybór drukarki | ✅ | ✅ | ✅ | EXE: lista z systemu, druk bez okna systemowego; zawsze też „PdfCraft PDF” |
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
| Wydruk **strona po stronie** (osobne ustawienia i kopie) | ➖ | ➖ | ✅ | unikat PdfCraft |
| Jakość do 1200 dpi, „Drukuj jako obraz” | ✅ | ✅ | ✅ | |
| Profile (zapisane ustawienia) | ◐ | ◐ | ✅ | import / eksport |
| Podsumowanie komentarzy | ✅ | ✅ | ❌ | |
| Podgląd wyjściowy / inspekcja wstępna (separacje, kolory dodatkowe) | ➖ | ✅ | ❌ | |

### 8.1 Własna drukarka PDF (odpowiednik „Adobe PDF”)

| Funkcja drukarki „Adobe PDF” | PdfCraft PDF | Uwagi |
| --- | :-: | --- |
| Ustawienia domyślne (Druk o wysokiej jakości, Jakość drukarska, Najmniejszy rozmiar pliku, Standardowy, Za duże strony) | ✅ | presety zmieniają rozdzielczość / format / jakość JPEG |
| Edycja ustawień (Ogólny, Obrazy, Kolor, Zaawansowane) | ✅ | okno „… – Ustawienia PdfCraft PDF” |
| Ochrona Adobe PDF (hasło) | ❌ | pole jest, ale wyłączone |
| Folder wyjściowy: „Pytaj o nazwę pliku” / stały folder | ✅ | stały = `Dokumenty\PdfCraft PDF` |
| Rozmiar strony PDF (A0–A5, Letter, Legal, Tabloid, auto) | ✅ | własny rozmiar papieru (Dodaj…) – ❌ |
| Zastąp istniejący plik | ✅ | w stałym folderze |
| Wyświetlaj wyniki | ✅ | otwiera wynik w nowej karcie |
| Dodaj informacje o dokumencie | ✅ | tytuł, autor, producent, data |
| Korzystaj tylko z czcionek systemowych | ➖ | wydruk to obrazy – nie dotyczy |
| Usuwaj pliki log | ➖ | nie tworzymy plików log |
| Zgodność (PDF 1.3–1.7), miniatury, szybki podgląd | ◐ | zawsze PDF 1.7, strumienie obiektów; wynik jest rastrowy (tekst nie jest zaznaczalny – można uruchomić OCR) |
| Standardy PDF/A, PDF/X | ❌ | |

## 9. Narzędzia dodatkowe

| Funkcja | Reader | Pro | PdfCraft | Uwagi |
| --- | :-: | :-: | :-: | --- |
| OCR (rozpoznawanie tekstu) | ➖ | ✅ | ✅ | tesseract.js, dane języka z internetu przy pierwszym użyciu |
| Kompresja / optymalizacja PDF | ➖ | ✅ | ✅ | |
| Dodaj stempel | ✅ | ✅ | ✅ | |
| Pomiar (narzędzia wymiarowania) | ✅ | ✅ | ❌ | |
| Kreator operacji / skrypty | ➖ | ✅ | ❌ | |
| Przygotuj na dostępność (znaczniki) | ➖ | ✅ | ❌ | |
| Inspekcja wstępna (preflight) | ➖ | ✅ | ❌ | |
| Pliki PDF/A, PDF/X, PDF/E | ➖ | ✅ | ❌ | |

## 10. Windows / EXE

| Funkcja | PdfCraft | Uwagi |
| --- | :-: | --- |
| `uruchom.bat` – start w przeglądarce | ✅ | |
| `buduj-exe.bat` – przenośny `release\PdfCraft.exe` | ✅ | |
| `debuguj-exe.bat` – DevTools i logi | ✅ | |
| `przygotuj-srodowisko.bat` – jednorazowa instalacja zależności w systemie | ✅ **nowe v16** | `%LOCALAPPDATA%\PdfCraft\toolchain` |
| Właściwa ikona EXE (czerwona kartka z P i ołówkiem) – pilnowana skryptem | ✅ **nowe v16** | `scripts/check-icon.mjs`, wzorzec w `desktop/icon-master/` |
| Skojarzenie z plikami PDF („Otwórz za pomocą”) | ✅ | |
| Instalator (NSIS) / autoaktualizacja | ❌ | |
| Prawdziwy systemowy sterownik wirtualnej drukarki (widoczny w innych programach) | ❌ | wymaga sterownika Windows – „PdfCraft PDF” działa wewnątrz programu |

## Dziennik zmian listy

* **v16** – dodano tę listę; dodano sekcje 8, 8.1 (Właściwości, Zaawansowane, PdfCraft PDF) i 10 (środowisko, ikona).
* v15 – (stan wyjściowy) lista „Brakuje” w `agents.md` 9.5 była jedynym spisem braków – zastąpiona tym plikiem.
