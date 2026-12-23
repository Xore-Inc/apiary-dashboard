#!/usr/bin/env bash
# Rebuilds the favicon set and the install icons from the mark
# (public/brand/verbatim/apiary-mark.svg): the A in ink on the marker.
# Needs rsvg-convert (librsvg) and python3; nothing else.
#
#   scripts/brand-assets.sh
#
# One artwork for every size and for light and dark: the marker is the same
# in both.
#   16, 32 px   favicon-16x16.png, favicon-32x32.png, favicon.ico 16 and 32
#   48 px       favicon.ico 48
#   180 px      apple-touch-icon.png
#   192, 512 px icon-192.png, icon-512.png
#   512 px      icon-maskable-512.png: the marker to the edge, the A inside
#               the 80 % safe circle a platform's mask keeps.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v rsvg-convert >/dev/null || { echo "brand-assets: needs rsvg-convert (librsvg)" >&2; exit 2; }
command -v python3 >/dev/null || { echo "brand-assets: needs python3" >&2; exit 2; }

MARK=public/brand/verbatim/apiary-mark.svg
# The marker and the ink, and the A's outline, read from the mark itself.
MARKER=$(sed -n 's/.*<rect[^>]*fill="\([^"]*\)".*/\1/p' "$MARK")
INK=$(sed -n 's/.*<path[^>]*fill="\([^"]*\)".*/\1/p' "$MARK")
A=$(sed -n 's/.*<path d="\([^"]*\)".*/\1/p' "$MARK")
[ -n "$MARKER" ] && [ -n "$INK" ] && [ -n "$A" ] || { echo "brand-assets: cannot read $MARK" >&2; exit 2; }
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

render() { # svg-file size out
  rsvg-convert -w "$2" -h "$2" "$1" -o "$3"
}

render "$MARK" 16 public/favicon-16x16.png
render "$MARK" 32 public/favicon-32x32.png
render "$MARK" 48 "$TMP/favicon-48.png"
render "$MARK" 180 public/apple-touch-icon.png
render "$MARK" 192 public/icon-192.png
render "$MARK" 512 public/icon-512.png

printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="%s"/><path fill="%s" transform="translate(12 12) scale(0.66) translate(-12 -12)" d="%s"/></svg>\n' \
  "$MARKER" "$INK" "$A" > "$TMP/maskable.svg"
render "$TMP/maskable.svg" 512 public/icon-maskable-512.png

# favicon.ico: 16, 32 and 48 px.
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
echo "brand-assets: rebuilt the favicon set and the install icons from $MARK"
