#!/usr/bin/env bash
# Uruchamia zbudowaną aplikację na http://localhost:8000
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f web/pdfcraft.wasm ]; then
  echo "Brak web/pdfcraft.wasm – najpierw buduję..."
  ./build.sh
fi

exec node tools/serve.mjs --port "${PORT:-8000}" --host "${HOST:-0.0.0.0}"
