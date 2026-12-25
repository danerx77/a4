#!/usr/bin/env bash
# Uruchamia wersję webową (serwer + przeglądarka) na http://localhost:8000
set -euo pipefail
cd "$(dirname "$0")"

[ -f web/pdfcraft.wasm ] || ./build.sh
exec node tools/serve.mjs --port "${PORT:-8000}" --host "${HOST:-0.0.0.0}"
