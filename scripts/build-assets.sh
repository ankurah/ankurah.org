#!/usr/bin/env bash
# Run after mdBook, which recreates the output directory on every build.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
out=${1:-book}
cp -R index.html styles.css images performance blog "$out/"
bun build ecosystem/map.ts --target browser --outdir "$out/ecosystem"
cp ecosystem/index.html ecosystem/map.css "$out/ecosystem/"
