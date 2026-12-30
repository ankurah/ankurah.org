#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
count() {
  local type=$1 size=$2 text=$3
  local actual
  actual=$(printf '%s' "$text" | protoc --encode="$type" sizes.proto | wc -c)
  printf '%s %d\n' "$type" "$actual"
  test "$size" -eq "$actual"
}
count Title 19 'name: "Bohemian Rhapsody"'
count Title 4099 "name: \"$(printf '%04096d' 0 | tr 0 x)\""
playlist() {
  count Playlist "$1" "
    tracks { title: \"Bohemian Rhapsody\" album: 1 }
    tracks { title: \"Another One Bites the Dust\" $2 }
    albums { title: \"Greatest Hits\" }"
}
playlist 70 ''
playlist 72 'album: 1'
