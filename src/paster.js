// SPDX-License-Identifier: GPL-3.0-or-later

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const POLL_MS = 15;
const MAX_WAIT_MS = 1500;
// Time for the window to get the keyboard and the new clipboard back.
const SETTLE_MS = 60;

const HELD_MODIFIERS = Clutter.ModifierType.SHIFT_MASK |
    Clutter.ModifierType.CONTROL_MASK |
    Clutter.ModifierType.MOD1_MASK |
    Clutter.ModifierType.MOD4_MASK |
    Clutter.ModifierType.SUPER_MASK;

const TERMINALS = new RegExp([
    'ptyxis', 'gnome-terminal', 'org\\.gnome\\.(terminal|console)', 'kgx', 'xterm',
    'konsole', 'kitty', 'alacritty', 'ghostty', 'wezterm', 'tilix', 'terminator',
    'xfce4-terminal', '^foot', '^st(-256color)?$', 'urxvt', 'guake', 'warp', '^rio$', 'blackbox',
].join('|'), 'i');

// Editors with a terminal inside. Ctrl+V does not paste in that terminal, but
// Shift+Insert pastes in both parts.
const EDITORS = /(^|\.)(vscode|code|code-oss|vscodium|codium|cursor|windsurf|antigravity)(-insiders)?(-url-handler)?$/i;

const CTRL_V = [Clutter.KEY_Control_L, Clutter.KEY_v];
const CTRL_SHIFT_V = [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v];
const SHIFT_INSERT = [Clutter.KEY_Shift_L, Clutter.KEY_Insert];

/**
 * What is known about the place that will receive the paste. It has to be read
 * before the panel opens, because the panel takes the keyboard.
 *
 * @returns {{window: Meta.Window|null, terminal: boolean, editor: boolean}}
 */
export function readTarget() {
    const window = global.display.focus_window;
    const names = [window?.get_wm_class(), window?.get_wm_class_instance(),
        window?.get_gtk_application_id()].filter(name => name);
    const purpose = Main.inputMethod.currentFocus ? Main.inputMethod.content_purpose : null;

    return {
        window,
        terminal: purpose === Clutter.InputContentPurpose.TERMINAL ||
            names.some(name => TERMINALS.test(name)),
        editor: names.some(name => EDITORS.test(name)),
    };
}

export class Paster {
    constructor() {
        this._device = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        this._timeoutId = 0;
    }

    /**
     * Whether pasting there needs the text in the primary selection as well.
     *
     * @param {object} target - from readTarget()
     * @param {'text'|'image'} kind
     * @returns {boolean}
     */
    needsPrimary(target, kind) {
        return target.editor && kind === 'text';
    }

    /**
     * Types the paste shortcut that the target understands.
     *
     * @param {object} target - from readTarget()
     * @param {'text'|'image'} kind
     */
    paste(target, kind) {
        this._cancel();

        let keys = CTRL_V;
        // Terminals do not paste images, but programs like Claude Code read
        // them from the clipboard when they get a plain Ctrl+V.
        if (kind === 'text' && target.terminal)
            keys = CTRL_SHIFT_V;
        else if (kind === 'text' && target.editor)
            keys = SHIFT_INSERT;

        // With Super still down, Ctrl+V would open the panel again.
        let waited = 0;
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, POLL_MS, () => {
            waited += POLL_MS;
            const [, , modifiers] = global.get_pointer();
            const held = (modifiers & HELD_MODIFIERS) !== 0;
            if ((held && waited < MAX_WAIT_MS) || waited < SETTLE_MS)
                return GLib.SOURCE_CONTINUE;

            this._timeoutId = 0;
            const sameWindow = global.display.focus_window === target.window;
            if (!held && sameWindow)
                this._type(keys);
            return GLib.SOURCE_REMOVE;
        });
    }

    _type(keys) {
        const time = GLib.get_monotonic_time();
        for (const key of keys)
            this._device.notify_keyval(time, key, Clutter.KeyState.PRESSED);
        for (const key of keys.toReversed())
            this._device.notify_keyval(time, key, Clutter.KeyState.RELEASED);
    }

    _cancel() {
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
    }

    destroy() {
        this._cancel();
        this._device = null;
    }
}
