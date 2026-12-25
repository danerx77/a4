#!/usr/bin/env bash
# Uruchamia aplikację desktopową (dist/PdfForge) – buduje ją, jeśli trzeba.
set -euo pipefail
cd "$(dirname "$0")"

[ -x dist/PdfForge ] || ./build.sh
exec ./dist/PdfForge "$@"
