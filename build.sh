#!/usr/bin/env bash
# Builds dist/<uuid>.shell-extension.zip, the package that GNOME installs.
set -euo pipefail
cd "$(dirname "$0")"

rm -rf build dist
mkdir -p build dist
cp -r src/. build/
cp LICENSE build/
# GNOME follows light and dark by file name, and falls back to stylesheet.css.
cp build/stylesheet-dark.css build/stylesheet.css
for po in po/*.po; do
    python3 tools/compile-mo.py "$po" "build/locale/$(basename "$po" .po)/LC_MESSAGES/super-v.mo"
done

extra=()
for file in build/*.js build/stylesheet-*.css build/locale build/LICENSE; do
    name=$(basename "$file")
    [[ $name == extension.js || $name == prefs.js ]] || extra+=("--extra-source=$name")
done
gnome-extensions pack build --force --out-dir=dist "${extra[@]}"
rm -rf build
ls dist/*.zip
