#!/usr/bin/env bash
# Tests of everything that does not need a running GNOME Shell.
set -euo pipefail
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp src/schemas/*.xml "$tmp"
glib-compile-schemas --strict "$tmp"
# The memory backend keeps the tests away from your real settings.
TMPDIR=$tmp GSETTINGS_BACKEND=memory gjs -m tests/unit/run.js "$tmp"
