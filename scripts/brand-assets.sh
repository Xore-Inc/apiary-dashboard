#!/usr/bin/env bash
# Rebuilds the APIARY brand rasters from the hand-authored marks in
# public/brand/*.svg. Needs rsvg-convert (librsvg) and python3; nothing else.
#
#   scripts/brand-assets.sh
#
# Two marks, one honeycomb cell with a honeycomb inside it:
#   seven cells  public/brand/apiary-compact-mark-for-{light,dark}.svg
#                one centre cell and six around it. The master: the top bar,
#                the compact PNGs, favicon 48, the touch and install icons.
#   three cells  public/brand/apiary-mark-small.svg
#                three cells in a triangle, larger and with wider gaps, so the
#                structure survives at favicon size. Used at 16 and 32 px only
#                (favicon-16x16.png, favicon-32x32.png and their favicon.ico
#                entries).
# Pixel sizes and their variant:
#   16, 32 px    three cells      favicon-16x16.png, favicon-32x32.png, favicon.ico 16 and 32
#   48 px        seven cells      favicon.ico 48
#   64 px        seven cells      apiary-compact-mark-for-{light,dark}.png
#   180, 192, 512 px and maskable seven cells on ivory (apple-touch, icon-192, icon-512, icon-maskable-512)
set -euo pipefail
cd "$(dirname "$0")/.."

command -v rsvg-convert >/dev/null || { echo "brand-assets: needs rsvg-convert (librsvg)" >&2; exit 2; }
command -v python3 >/dev/null || { echo "brand-assets: needs python3" >&2; exit 2; }

BRAND=public/brand
IVORY='#f7f6f2'
COPPER='#af593f'
path_of() { sed -n 's/.*d="\([^"]*\)".*/\1/p' "$1"; }
FULL_D=$(path_of "$BRAND/apiary-compact-mark-for-light.svg")
SMALL_D=$(path_of "$BRAND/apiary-mark-small.svg")
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# The mark (path data $1) as a square SVG: scale $2 about the centre, on
# background $3 (empty: transparent), in fill $4.
icon_svg() {
  local d=$1 scale=$2 background=$3 fill=$4 rect=""
  [ -n "$background" ] && rect="<rect width=\"16\" height=\"16\" fill=\"$background\"/>"
  printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">%s<path fill="%s" fill-rule="evenodd" transform="translate(8 8) scale(%s) translate(-8 -8)" d="%s"/></svg>\n' \
    "$rect" "$fill" "$scale" "$d"
}

render() { # svg-file size out
  rsvg-convert -w "$2" -h "$2" "$1" -o "$3"
}

# Compact marks for the top bar: vector, plus a 64 px raster for other uses.
for variant in light dark; do
  render "$BRAND/apiary-compact-mark-for-$variant.svg" 64 "$BRAND/apiary-compact-mark-for-$variant.png"
done

# Favicons: the bare mark, transparent. 16 and 32 px use the three-cell variant.
icon_svg "$SMALL_D" 1 "" "$COPPER" > "$TMP/favicon-small.svg"
icon_svg "$FULL_D" 1 "" "$COPPER" > "$TMP/favicon-full.svg"
render "$TMP/favicon-small.svg" 16 public/favicon-16x16.png
render "$TMP/favicon-small.svg" 32 public/favicon-32x32.png
render "$TMP/favicon-full.svg" 48 "$TMP/favicon-48.png"

# Touch and install icons: the seven-cell mark on ivory, a margin for the
# rounded masks some platforms apply; the maskable one keeps the mark inside
# the 80 % safe circle.
icon_svg "$FULL_D" 0.72 "$IVORY" "$COPPER" > "$TMP/app.svg"
icon_svg "$FULL_D" 0.6 "$IVORY" "$COPPER" > "$TMP/maskable.svg"
render "$TMP/app.svg" 180 public/apple-touch-icon.png
render "$TMP/app.svg" 192 public/icon-192.png
render "$TMP/app.svg" 512 public/icon-512.png
render "$TMP/maskable.svg" 512 public/icon-maskable-512.png

# favicon.ico: 16 and 32 px from the three-cell favicons, 48 px from the seven-cell one.
python3 - "$TMP" <<'PY'
import struct, sys
tmp = sys.argv[1]
paths = {16: 'public/favicon-16x16.png', 32: 'public/favicon-32x32.png', 48: f'{tmp}/favicon-48.png'}
images = [(size, open(paths[size], 'rb').read()) for size in (16, 32, 48)]
header = struct.pack('<HHH', 0, 1, len(images))
offset = 6 + 16 * len(images)
entries, blobs = b'', b''
for size, data in images:
    entries += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
    blobs += data
    offset += len(data)
open('public/favicon.ico', 'wb').write(header + entries + blobs)
PY
echo "brand-assets: rebuilt $(ls "$BRAND" | wc -l) brand files and the favicon set"
