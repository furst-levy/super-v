#!/usr/bin/env bash
# Builds dist/gnome-shell-extension-super-v_<version>_all.deb, which installs the
# extension for every user of the computer.
set -euo pipefail
cd "$(dirname "$0")"
umask 022

zip=$(./build.sh)
read -r uuid version < <(python3 -c '
import json
data = json.load(open("src/metadata.json"))
print(data["uuid"], data["version-name"])')
package=gnome-shell-extension-super-v

# The same source always gives the same package.
SOURCE_DATE_EPOCH=$(git log -1 --format=%ct 2>/dev/null || date +%s)
export SOURCE_DATE_EPOCH

root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
chmod 755 "$root"
extension="$root/usr/share/gnome-shell/extensions/$uuid"
doc="$root/usr/share/doc/$package"
mkdir -p "$extension" "$doc" "$root/DEBIAN"

python3 -m zipfile -e "$zip" "$extension"
glib-compile-schemas --strict "$extension/schemas"
# Debian keeps the text of the GPL in one place, and the copyright file points to it.
rm "$extension/LICENSE"
gzip -9nc CHANGELOG.md > "$doc/changelog.gz"
cat > "$doc/copyright" <<COPYRIGHT
Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: Super V
Source: https://github.com/furst-levy/super-v

Files: *
Copyright: 2026 furst-levy and contributors
License: GPL-3+
 This program is free software: you can redistribute it and/or modify it under
 the terms of the GNU General Public License as published by the Free Software
 Foundation, either version 3 of the License, or (at your option) any later
 version.
 .
 On Debian and Ubuntu systems, the full text of the license is in
 /usr/share/common-licenses/GPL-3.
COPYRIGHT

(cd "$root" && find usr -type f -print0 | sort -z | xargs -0 md5sum) > "$root/DEBIAN/md5sums"
cat > "$root/DEBIAN/control" <<CONTROL
Package: $package
Version: $version
Architecture: all
Maintainer: furst-levy <60757233+furst-levy@users.noreply.github.com>
Installed-Size: $(du -sk --apparent-size "$root/usr" | cut -f1)
Depends: gnome-shell (>= 50~), gnome-shell (<< 51~)
Recommends: gnome-shell-extension-prefs | gnome-shell-extension-manager
Section: gnome
Priority: optional
Homepage: https://github.com/furst-levy/super-v
Description: clipboard history that opens with Super+V
 Remembers the last texts and images you copied. Press Super+V, pick one, and it
 is pasted where you were typing. Items you use often can be pinned.
 .
 After installing, log out and back in, then turn on Super V in the Extensions
 app.
 .
 This GNOME Shell extension reads the clipboard to build the history. Everything
 stays on your computer, and content marked as secret by password managers is
 never stored.
CONTROL

dpkg-deb --build --root-owner-group -Zxz "$root" "dist/${package}_${version}_all.deb" >&2
ls dist/*.deb
