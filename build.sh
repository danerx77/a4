#!/usr/bin/env bash
# Buduje całą aplikację PdfForge (Rust → WebAssembly + CSS) do katalogu web/.
set -euo pipefail
cd "$(dirname "$0")"

echo "=== 1/3  Kompilacja WebAssembly (release) ==="
cargo build --release -p pdfcraft --target wasm32-unknown-unknown || \
  cargo build --offline --release -p pdfcraft --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pdfcraft.wasm web/pdfcraft.wasm

echo "=== 2/3  Style i ikony (Tailwind + Lucide) ==="
if [ -x tools/node_modules/.bin/tailwindcss ]; then
  (cd tools && ./node_modules/.bin/tailwindcss -i src.css -o ../web/app.css --minify)
else
  echo "Pomijam CSS: uruchom 'npm --prefix tools install' (Tailwind + Lucide)." >&2
fi

echo "=== 3/3  Test dymny ==="
if command -v node >/dev/null 2>&1; then
  node tools/smoke.mjs > /dev/null && echo "test dymny: OK"
fi

echo
echo "Gotowe. Uruchom: ./uruchom.sh  (albo: node tools/serve.mjs)"
