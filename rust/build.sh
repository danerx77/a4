#!/usr/bin/env bash
# Builds the whole Rust PdfForge into web/ (wasm + css).
set -euo pipefail
cd "$(dirname "$0")"

cargo build --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm

if [ -x tools/node_modules/.bin/tailwindcss ]; then
  (cd tools && ./node_modules/.bin/tailwindcss -i src.css -o ../web/app.css --minify)
else
  echo "Pomijam CSS: uruchom 'npm --prefix tools install' (Tailwind + Lucide)." >&2
fi

echo "Gotowe → http://localhost:8000 (python3 -m http.server 8000 --directory web)"
