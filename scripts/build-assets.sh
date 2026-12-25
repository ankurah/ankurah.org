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
# mdBook and the copy above take the tests along, which stand beside what they test.
find "$out" \( -name '*.test.*' -o -name '*.test-support.*' \) -delete
bun scripts/narration/build.ts "$out" "${@:2}"
bun build ecosystem/map.ts --target browser --outdir "$out/ecosystem"
cp ecosystem/index.html ecosystem/map.css "$out/ecosystem/"
