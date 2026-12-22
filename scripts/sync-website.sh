#!/usr/bin/env bash
# Pakai: sync-website.sh <folder-checkout-website> <folder-www>
set -euo pipefail
SRC="${1:?sumber}"; DST="${2:?tujuan}"
[ -f "$SRC/index.html" ] || { echo "index.html tidak ada di $SRC" >&2; exit 1; }
[ "$(basename "$DST")" = "www" ] || { echo "Tujuan harus folder www" >&2; exit 1; }
mkdir -p "$DST"
rsync -a --delete --delete-excluded \
  --exclude='.*' --exclude='*.md' --exclude='node_modules/' \
  --exclude='/android-native/' --exclude='/tests/' --exclude='/tools/' \
  --exclude='/fodo-touch-satu-file.html' \
  "$SRC"/ "$DST"/
test -f "$DST/index.html" && test -f "$DST/assets/icons/logo.svg"
