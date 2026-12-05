#!/usr/bin/env bash
# Installs the systemd user units that refresh the live checks' sessions
# (APIARY#4079). Installs only: it does not enable the timer and never starts
# the service, because the service signs the test accounts in at the identity
# provider. Enable it yourself, once:
#
#   systemctl --user enable --now apiary-live-session-refresh.timer
#
# Usage: [BASE_URL=<the dashboard>] scripts/live-session/install.sh
# Run it from the checkout the units should use (its path is written into the
# service); run it again after moving the checkout or bun.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
bun_bin="$(command -v bun || true)"
[ -n "$bun_bin" ] || { echo "bun not found in PATH" >&2; exit 1; }
config="$HOME/.config/apiary"
units="$HOME/.config/systemd/user"
mkdir -p "$config" "$units"
chmod 700 "$config"

# The dashboard's address is deployment-specific, so it lives on the host only.
env_file="$config/live-session.env"
if [ -n "${BASE_URL:-}" ]; then
  (umask 077; printf 'BASE_URL=%s\n' "$BASE_URL" > "$env_file")
elif [ ! -f "$env_file" ]; then
  echo "no $env_file yet: run again with BASE_URL=<the dashboard's address>" >&2
  exit 1
fi
chmod 600 "$env_file"

for unit in apiary-live-session-refresh.service apiary-live-session-refresh.timer; do
  sed -e "s|@REPO@|$repo|g" -e "s|@BUN@|$bun_bin|g" "$repo/scripts/live-session/$unit" > "$units/$unit"
done
systemctl --user daemon-reload

echo "installed in $units (timer not enabled)"
echo "enable:  systemctl --user enable --now apiary-live-session-refresh.timer"
if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != yes ]; then
  echo "note: run 'loginctl enable-linger $USER' for the timer to fire while you are logged out"
fi
