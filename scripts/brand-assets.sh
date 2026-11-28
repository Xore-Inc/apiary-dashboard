#!/usr/bin/env bash
# Rebuilds the APIARY brand rasters from the hand-authored marks in
# public/brand/*.svg: the compact marks, the favicon set, the touch icon, the
# install icons (192 and 512, plus a maskable 512) and the 16, 32 and 48 px
# favicon.ico. Needs rsvg-convert (librsvg) and python3; nothing else.
#
#   scripts/brand-assets.sh
set -euo pipefail
cd "$(dirname "$0")/.."

command -v rsvg-convert >/dev/null || { echo "brand-assets: needs rsvg-convert (librsvg)" >&2; exit 2; }
command -v python3 >/dev/null || { echo "brand-assets: needs python3" >&2; exit 2; }

BRAND=public/brand
IVORY='#f7f6f2'
COPPER='#af593f'
CHARCOAL='#20201f'
DARK_COPPER='#d97757'
MARK_PATH=$(sed -n 's/.*d="\([^"]*\)".*/\1/p' "$BRAND/apiary-compact-mark-for-light.svg")
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# A square icon: the mark centred at $1 of the canvas, on $2 (empty: transparent).
icon_svg() {
  local scale=$1 background=$2 fill=$3
  local rect=""
  [ -n "$background" ] && rect="<rect width=\"16\" height=\"16\" fill=\"$background\"/>"
  printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">%s<path fill="%s" fill-rule="evenodd" transform="translate(8 8) scale(%s) translate(-8 -8)" d="%s"/></svg>\n' \
    "$rect" "$fill" "$scale" "$MARK_PATH"
}

render() { # svg-file size out
  rsvg-convert -w "$2" -h "$2" "$1" -o "$3"
}

# Compact marks for the top bar: vector, plus a 64 px raster for other uses.
for variant in light dark; do
  render "$BRAND/apiary-compact-mark-for-$variant.svg" 64 "$BRAND/apiary-compact-mark-for-$variant.png"
done

# Favicons: the bare mark, transparent, pixel sizes.
icon_svg 1 "" "$COPPER" > "$TMP/favicon.svg"
render "$TMP/favicon.svg" 16 public/favicon-16x16.png
render "$TMP/favicon.svg" 32 public/favicon-32x32.png
render "$TMP/favicon.svg" 48 "$TMP/favicon-48.png"
render "$TMP/favicon.svg" 180 "$TMP/favicon-180.png"

# Touch and install icons: the mark on ivory, a little margin for the rounded
# masks some platforms apply; the maskable one keeps the mark inside the 80 %
# safe circle.
icon_svg 0.72 "$IVORY" "$COPPER" > "$TMP/app.svg"
icon_svg 0.6 "$IVORY" "$COPPER" > "$TMP/maskable.svg"
render "$TMP/app.svg" 180 public/apple-touch-icon.png
render "$TMP/app.svg" 192 public/icon-192.png
render "$TMP/app.svg" 512 public/icon-512.png
render "$TMP/maskable.svg" 512 public/icon-maskable-512.png

# favicon.ico with 16, 32 and 48 px images (PNG entries, Vista format).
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
