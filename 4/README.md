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
