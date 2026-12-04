#!/usr/bin/env bash
# Run one extension in a nested GNOME Shell with its own throwaway settings.
# Usage: nested-test.sh <extension directory>     (needs mutter-devkit)
set -euo pipefail
SRC=$(realpath "$1")
UUID=$(basename "$SRC")
rpm -q mutter-devkit >/dev/null || { echo "missing: sudo dnf install mutter-devkit"; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"' EXIT
mkdir -p "$TMP/config" "$TMP/data/gnome-shell/extensions"
cp -r "$SRC" "$TMP/data/gnome-shell/extensions/$UUID"
if [[ -d $SRC/schemas ]]; then
  glib-compile-schemas "$TMP/data/gnome-shell/extensions/$UUID/schemas"
fi

XDG_CONFIG_HOME="$TMP/config" XDG_DATA_HOME="$TMP/data" UUID="$UUID" \
  dbus-run-session -- bash -c '
    gsettings set org.gnome.shell enabled-extensions "[\"$UUID\"]"
    gsettings set org.gnome.shell welcome-dialog-last-shown-version 999999
    exec gnome-shell --devkit --wayland'
