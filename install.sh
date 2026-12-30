#!/usr/bin/env bash
# Builds the extension, installs it for this user and turns it on.
set -euo pipefail
cd "$(dirname "$0")"

uuid=$(python3 -c 'import json; print(json.load(open("src/metadata.json"))["uuid"])')
zip=$(./build.sh)
gnome-extensions install --force "$zip"

# GNOME only sees a new extension at the next login, so "gnome-extensions enable"
# would fail now. Adding it to the list makes it start by itself then.
python3 - "$uuid" <<'PY'
import sys
from gi.repository import Gio
settings = Gio.Settings.new('org.gnome.shell')
enabled = settings.get_strv('enabled-extensions')
if sys.argv[1] not in enabled:
    settings.set_strv('enabled-extensions', [*enabled, sys.argv[1]])
disabled = settings.get_strv('disabled-extensions')
if sys.argv[1] in disabled:
    settings.set_strv('disabled-extensions', [i for i in disabled if i != sys.argv[1]])
Gio.Settings.sync()
PY

echo
echo "Super V instalado. Saia da sessão e entre de novo para começar a usar."
echo "Super V installed. Log out and back in to start using it."
