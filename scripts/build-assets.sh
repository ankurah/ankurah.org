#!/usr/bin/env bash
# Run after mdBook, which recreates the output directory on every build.
#
#   bash scripts/build-assets.sh [<out dir> [--skip-stale]]
#
# With --skip-stale, a post whose narration is out of date is served without it.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
out=${1:-book}
cp -R index.html styles.css images performance blog "$out/"
find "$out/blog/narrator" \( -name '*.test.js' -o -name '*.test-support.js' \) -delete
bun scripts/narration/build.ts "$out" "${@:2}"
bun build ecosystem/map.ts --target browser --outdir "$out/ecosystem"
cp ecosystem/index.html ecosystem/map.css "$out/ecosystem/"
