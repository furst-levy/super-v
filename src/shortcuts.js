// SPDX-License-Identifier: GPL-3.0-or-later

// GNOME already uses Super+V to open the notification list. Two actions cannot
// share a shortcut, so it is borrowed while the extension is on and given back
// afterwards. What was borrowed is stored in the settings, which survive a crash.

const TRAY_KEY = 'toggle-message-tray';
const DISPLACED_KEY = 'displaced-tray-shortcuts';

/**
 * Makes '<Primary><Super>V' and '<Super><Control>v' comparable.
 *
 * @param {string} accelerator
 * @returns {string}
 */
export function normalize(accelerator) {
    const lower = accelerator.toLowerCase().replaceAll('<primary>', '<control>')
        .replaceAll('<ctrl>', '<control>');
    const modifiers = lower.match(/<[^>]+>/g) ?? [];
    return [...modifiers.sort(), lower.replace(/<[^>]+>/g, '')].join('');
}

/**
 * @param {Gio.Settings} settings - settings of the extension
 * @param {Gio.Settings} shellSettings - org.gnome.shell.keybindings
 */
export function borrowShortcuts(settings, shellSettings) {
    const ours = settings.get_strv('toggle-popup').map(normalize);
    const tray = shellSettings.get_strv(TRAY_KEY);
    const taken = tray.filter(accelerator => ours.includes(normalize(accelerator)));
    if (taken.length === 0)
        return;

    const displaced = settings.get_strv(DISPLACED_KEY);
    settings.set_strv(DISPLACED_KEY, [...new Set([...displaced, ...taken])]);
    shellSettings.set_strv(TRAY_KEY,
        tray.filter(accelerator => !taken.includes(accelerator)));
}

/**
 * @param {Gio.Settings} settings - settings of the extension
 * @param {Gio.Settings} shellSettings - org.gnome.shell.keybindings
 */
export function giveBackShortcuts(settings, shellSettings) {
    const displaced = settings.get_strv(DISPLACED_KEY);
    if (displaced.length === 0)
        return;

    const restored = [...new Set([...displaced, ...shellSettings.get_strv(TRAY_KEY)])];
    const original = shellSettings.get_default_value(TRAY_KEY).deepUnpack();
    if (restored.join() === original.join())
        shellSettings.reset(TRAY_KEY);
    else
        shellSettings.set_strv(TRAY_KEY, restored);
    settings.reset(DISPLACED_KEY);
}
