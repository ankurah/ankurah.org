#!/usr/bin/env bash
# Run after mdBook, which recreates the output directory on every build.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
out=${1:-book}
cp -R index.html styles.css images performance blog "$out/"
# mdBook and the copy above take the tests along, which stand beside what they test.
find "$out" \( -name '*.test.*' -o -name '*.test-support.*' \) -delete
# A post's timings name its recording by its content: a recording and timings that do not belong together, as from a
# cache or a page left open, must fail to load, never play together.
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi; }
for recording in "$out"/blog/*/narration.mp3; do
    [ -e "$recording" ] || continue # no post has a recording
    hash=$(sha256 "$recording" | cut -c1-12)
    cp "$recording" "${recording%.mp3}.$hash.mp3"
done
bun build ecosystem/map.ts --target browser --outdir "$out/ecosystem"
cp ecosystem/index.html ecosystem/map.css "$out/ecosystem/"

# Keep the release's share URL and preview image independent of cached cards
# for the earlier permalink. Both addresses use one article and recording.
release="$out/blog/ankurah-0-10"
share="$out/blog/announcing-ankurah-0-10"
mkdir -p "$share"
sed -e 's|https://ankurah.org/blog/ankurah-0-10/|https://ankurah.org/blog/announcing-ankurah-0-10/|g' \
    -e 's|src="narration.mp3"|src="/blog/ankurah-0-10/narration.mp3"|' \
    -e 's|data-timing="narration.json"|data-timing="/blog/ankurah-0-10/narration.json"|' \
    "$release/index.html" > "$share/index.html"
cp "$release/share.png" "$share/share.png"
