#!/usr/bin/env bash
# Tests the extension in real GNOME Shells without a screen, away from your
# session: each has its own D-Bus, settings, home folders and Wayland display.
# Usage: tests/shell.sh [group...]   (default: all groups, at the same time)
# With SUPER_V_DEB=1 it tests the .deb package instead of the .zip.
# Everything it writes stays in a new temporary folder, printed at the end.
set -euo pipefail
cd "$(dirname "$0")/.."

groups=("$@")
[[ $# -gt 0 ]] || groups=(pasting content keeping apps looks prefs)

# Short on purpose: socket paths cannot be longer than 107 characters.
work=$(mktemp -d "${TMPDIR:-/tmp}/sv.XXXX")
if [[ -n ${SUPER_V_DEB:-} ]]; then
    dpkg-deb -x "$(./build-deb.sh)" "$work/deb"
    export XDG_DATA_DIRS="$work/deb/usr/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
else
    zip=$(./build.sh)
fi
uuid=$(python3 -c 'import json; print(json.load(open("src/metadata.json"))["uuid"])')

run_group() {
    local dir="$work/$1"
    mkdir -p "$dir/config/glib-2.0/settings"
    mkdir -m 700 "$dir/run"

    unset DISPLAY WAYLAND_DISPLAY XAUTHORITY GNOME_SETUP_DISPLAY
    export HOME="$dir" XDG_RUNTIME_DIR="$dir/run" XDG_DATA_HOME="$dir/data" \
        XDG_CONFIG_HOME="$dir/config" XDG_CACHE_HOME="$dir/cache" \
        GSETTINGS_BACKEND=keyfile NO_AT_BRIDGE=1 GTK_A11Y=none \
        SUPER_V_UUID="$uuid" SUPER_V_OUT="$dir" SUPER_V_GROUP="$1" \
        SUPER_V_SCRIPT="$PWD/tests/shell/run.js"

    cat > "$dir/config/glib-2.0/settings/keyfile" <<KEYS
[org/gnome/shell]
enabled-extensions=['$uuid']
disabled-extensions=['ding@rastersoft.com']
welcome-dialog-last-shown-version='999'
[org/gnome/desktop/interface]
color-scheme='prefer-dark'
KEYS
    [[ -n ${SUPER_V_DEB:-} ]] || gnome-extensions install --force "$zip"

    # An empty private bus stands in for the system one, so the test shell cannot
    # reach the login, network or power services of this computer.
    # shellcheck disable=SC2016
    dbus-run-session -- bash -c '
        export DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"
        exec dbus-run-session -- timeout 90 gnome-shell --headless \
            --virtual-monitor 1280x800 --wayland-display super-v-test \
            --mode="${SUPER_V_MODE:-ubuntu}" --automation-script "$SUPER_V_SCRIPT"
    ' > "$dir/shell.log" 2>&1
}

for group in "${groups[@]}"; do
    (run_group "$group") || true &
done
wait

status=0
for group in "${groups[@]}"; do
    echo "== $group"
    cat "$work/$group/report.txt" || tail -30 "$work/$group/shell.log"
    grep -q '^all passed$' "$work/$group/report.txt" || status=1
    if grep -A8 'JS ERROR' "$work/$group/shell.log" | grep -B8 "$uuid"; then
        status=1
    fi
done
echo "Reports, screenshots and logs: $work"
exit $status
