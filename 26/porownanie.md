# porownanie.md – PdfForge (ta aplikacja) · A · storytold/pdfcraft

Trzy programy:

* **PdfForge (a4)** – ten projekt: React 19 + Vite + Tailwind + Electron, działa offline w przeglądarce i jako `PdfForge.exe`.
* **A** – Reader (bezpłatny) i Pro (płatny); wzorzec wyglądu i zachowania (zrzuty w folderze `zrzut/a`).
* **storytold/pdfcraft** – https://github.com/storytold/pdfcraft – otwarty program w czystym **Rust** (MIT / Apache-2.0) z wersją natywną (macOS, Windows, Linux, FreeBSD) i WebAssembly; źródło pomysłów (opis z jego README).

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
| Eksport do Word / Excel / PowerPoint | ❌ | ➖ | ✅ | ❌ |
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
