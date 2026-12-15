# PdfCraft

Edytor, organizer i drukarka plikow PDF (React + Vite + Tailwind). Wszystko dziala lokalnie.

## Uruchamianie (Windows)

| Plik | Co robi |
|------|---------|
| `uruchom.bat` | instaluje zaleznosci (1. raz) i uruchamia aplikacje w przegladarce (http://localhost:5173) |
| `buduj-exe.bat` | buduje aplikacje i tworzy przenosny plik `release\PdfCraft.exe` (Electron) |
| `debuguj-exe.bat` | uruchamia aplikacje desktopowa z DevTools i logami w konsoli (bez budowania EXE) albo gotowy EXE w trybie debug |

Wymagany jest Node.js (https://nodejs.org).

## Funkcje
- Paski: Plik / Edycja / Widok / Podpisz / Okno / Pomoc oraz panel **Wszystkie narzedzia** (Organizuj strony, Polacz pliki, Edytuj plik PDF).
- **Drukuj** (Ctrl+P): zakres stron, kolor / skala szarosci / czarno-bialy z progiem, druk dwustronny (takze od wybranej strony),
  automatyczny dobor papieru wg rozmiaru strony PDF (A4/A3/A2... z limitem najwiekszego papieru), skala, wiele stron na arkuszu,
  *Drukuj jako obraz* (rozwiazuje problem warstw CAD drukowanych na czarno), podglad na zywo.
- **Wydruk strona po stronie...**: drugie okno nad oknem drukowania - osobne ustawienia dla kazdej strony, zapisywane jako nazwane ustawienia (import / eksport).
