# PdfCraft (Next.js)

Edytor, organizer i drukarka plików PDF – wszystko działa lokalnie w przeglądarce (pdf.js + pdf-lib + node-forge).
Aplikacja jest przeniesiona z projektu Vite (`danerx77/a4/5`) do Next.js (App Router); logika znajduje się w `src/pdfcraft`.

## Nowości w tej wersji

- **Wydruk strona po stronie** – pasek „Domyślnie dla całego dokumentu” i przełącznik kopii mają stałą wysokość, nic nie „skacze” po wybraniu kopii 2, 3…
- **Okno główne** – panel boczny jak w Acrobacie (komentarze, miniatury, numer strony, poprzednia/następna, obrót, tryb dopasowania, przybliżanie), widoczny pasek przewijania,
  **Ctrl + kółko myszy**, Ctrl +/−/0/1/2, PageUp/PageDown, strzałki, Home/End, Spacja. Działa także w trybie „Edytuj PDF” (naprawiony układ – panel edycji nie wypycha strony).
- **Otwieranie plików z dowolnego miejsca** – plik rozpoznawany po nagłówku `%PDF` (nie po rozszerzeniu/MIME), kilka strategii odczytu (telefon MTP, pendrive, OneDrive),
  przeciąganie, wklejanie (Ctrl+V) i **Otwórz z adresu URL** (OneDrive / SharePoint, Dysk Google, Dropbox, zwykłe https) przez serwerowe proxy `/api/fetch-pdf` (z ochroną SSRF).
- **Komentarze jak w Adobe** – notatki, zakreślanie / podkreślanie / przekreślanie tekstu (przyciąganie do linii tekstu), prostokąt, elipsa, linia, strzałka, rysunek odręczny,
  lista komentarzy z wyszukiwaniem, odpowiedzi, „rozwiązane”, autor. Przy zapisie komentarze trafiają do pliku jako **prawdziwe adnotacje PDF** (widoczne w Acrobacie).
- **Podpis elektroniczny** – pasek statusu podpisów nad dokumentem oraz znacznik na polu podpisu (zielony ✓ / żółty ? / czerwony ✗). Po „Dodaj do zaufanych” status zmienia się natychmiast
  (zaufane certyfikaty są współdzielone przez cały program i synchronizowane między kartami).
