#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
OUTPUT_ZIP="$DIST_DIR/proxy-switcher.zip"
STAGING_DIR="$DIST_DIR/staging"

rm -rf "$STAGING_DIR" "$OUTPUT_ZIP"
mkdir -p "$STAGING_DIR"
trap 'rm -rf "$STAGING_DIR"' EXIT

copy_path() {
  local path="$1"
  if [[ ! -e "$ROOT_DIR/$path" ]]; then
    echo "Missing runtime file: $path" >&2
    exit 1
  fi
  mkdir -p "$STAGING_DIR/$(dirname "$path")"
  cp -R "$ROOT_DIR/$path" "$STAGING_DIR/$path"
}

for path in \
  _locales \
  manifest.json \
  background.js \
  shared.js \
  popup.html \
  popup.css \
  popup.js \
  icons \
  README.md \
  PRIVACY.md \
  LICENSE
do
  copy_path "$path"
done

(
  cd "$STAGING_DIR"
  zip -r "$OUTPUT_ZIP" . -x "*.DS_Store"
)

rm -rf "$STAGING_DIR"
echo "Built $OUTPUT_ZIP"
