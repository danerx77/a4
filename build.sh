#!/usr/bin/env bash
# Buduje całą aplikację PdfForge: wasm + CSS + EXE desktopowy (dist/PdfForge).
set -euo pipefail
cd "$(dirname "$0")"

echo "=== 1/5  Kompilacja WebAssembly (release) ==="
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm

echo "=== 2/5  Style i ikony (Tailwind + Lucide) ==="
if [ -x tools/node_modules/.bin/tailwindcss ]; then
  (cd tools && ./node_modules/.bin/tailwindcss -i src.css -o ../web/app.css --minify)
else
  echo "Pomijam CSS: uruchom 'npm --prefix tools install' (Tailwind + Lucide)." >&2
fi

echo "=== 3/5  Aplikacja desktopowa (dist/PdfForge) ==="
cargo build --release -p pdfcraft-desktop
mkdir -p dist
cp target/release/PdfForge dist/PdfForge

echo "=== 4/5  Test dymny ==="
if command -v node >/dev/null 2>&1; then
  node tools/smoke.mjs > /dev/null && echo "test dymny: OK"
fi

echo "=== 5/5  Gotowe ==="
echo "  Aplikacja:   dist/PdfForge   (./uruchom.sh)"
echo "  Wersja web:  web/index.html  (./uruchom-web.sh)"
