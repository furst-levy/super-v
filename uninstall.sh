#!/usr/bin/env bash
# Turns the extension off, which gives Super+V back to GNOME, and removes it.
set -euo pipefail
cd "$(dirname "$0")"

uuid=$(python3 -c 'import json; print(json.load(open("src/metadata.json"))["uuid"])')
gnome-extensions disable "$uuid" || true
sleep 1
gnome-extensions uninstall "$uuid"

data="${XDG_DATA_HOME:-$HOME/.local/share}/super-v"
if [[ -d $data ]]; then
    echo "Os itens fixados continuam em $data. Apague a pasta se não quiser guardá-los."
    echo "Pinned items are still in $data. Delete the folder if you do not want them."
fi
