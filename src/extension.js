// SPDX-License-Identifier: GPL-3.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ClipboardMonitor} from './clipboardMonitor.js';
import {History} from './history.js';
import {Paster, readTarget} from './paster.js';
import {ClipboardPopup} from './popup.js';
import {borrowShortcuts, giveBackShortcuts} from './shortcuts.js';
import {Storage} from './storage.js';

// The session folder is in memory, so the images in it need a ceiling.
const MAX_SESSION_IMAGE_BYTES = 100 * 1024 * 1024;
// GNOME shows the settings of every extension in this app.
const PREFERENCES_APP = 'org.gnome.Shell.Extensions';

export default class SuperVExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._shellSettings = new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'});
        this._popup = null;
        this._caret = null;

        this._history = new History({
            maxItems: this._settings.get_int('max-items'),
            maxImageBytes: MAX_SESSION_IMAGE_BYTES,
        });
        this._storage = new Storage({
            sessionPath: GLib.build_filenamev([GLib.get_user_runtime_dir(), 'super-v']),
            homePath: GLib.build_filenamev([GLib.get_user_data_dir(), 'super-v']),
            getItems: () => this._history.items,
            keepAll: () => this._settings.get_boolean('keep-after-logout'),
        });
        this._paster = new Paster();

        this._settings.connectObject(
            'changed::max-items', () => {
                this._history.maxItems = this._settings.get_int('max-items');
                this._afterChange(this._history.trim());
            },
            'changed::keep-after-logout', () => this._afterChange([]),
            'changed::toggle-popup', () => {
                giveBackShortcuts(this._settings, this._shellSettings);
                borrowShortcuts(this._settings, this._shellSettings);
            }, this);

        Main.inputMethod.connectObject('cursor-location-changed', (_im, rect) => {
            this._caret = {
                window: global.display.focus_window,
                rect: {
                    x: rect.get_x(), y: rect.get_y(),
                    width: rect.get_width(), height: rect.get_height(),
                },
            };
        }, this);

        borrowShortcuts(this._settings, this._shellSettings);
        Main.wm.addKeybinding('toggle-popup', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._togglePopup());

        this._start(this._storage).catch(e =>
            console.error(`Super V: could not start: ${e.message}`));
    }

    async _start(storage) {
        const items = await storage.load();
        // Turned off, or off and on again, while the files were being read.
        if (this._storage !== storage)
            return;

        this._history.items = items;
        this._monitor = new ClipboardMonitor({
            wantsImages: () => this._settings.get_boolean('save-images'),
            onCopy: (item, bytes) => {
                this._addCopy(item, bytes).catch(e =>
                    console.error(`Super V: could not keep a copy: ${e.message}`));
            },
        });
        this._afterChange(this._history.trim());
    }

    async _addCopy(item, bytes) {
        const storage = this._storage;
        if (item.kind === 'image' && !this._history.find(item.id)) {
            await storage.writeImage(item, bytes);
            if (this._storage !== storage)
                return;
        }
        this._afterChange(this._history.add(item));
    }

    /**
     * Brings files and the open panel in line with the history.
     *
     * @param {object[]} dropped - items that just left the history
     */
    _afterChange(dropped) {
        this._storage.deleteImages(dropped);
        this._storage.relocateImages();
        this._storage.queueSave();
        this._popup?.sync(this._history.items);
    }

    _togglePopup() {
        if (this._popup) {
            this._popup.close();
            return;
        }
        // Another menu is open and owns the keyboard.
        if (Main.actionMode === Shell.ActionMode.POPUP)
            return;

        const target = readTarget();
        const position = this._settings.get_string('position');
        const anchor = position === 'caret' ? this._caretRect() : null;

        const popup = new ClipboardPopup({
            items: this._history.items,
            imageFile: item => this._storage.imageFile(item),
        });
        popup.connect('choose', (_popup, id) => {
            this._choose(id, target).catch(e =>
                console.error(`Super V: could not use the item: ${e.message}`));
        });
        popup.connect('remove', (_popup, id) => {
            const item = this._history.remove(id);
            this._afterChange(item ? [item] : []);
        });
        popup.connect('toggle-pin', (_popup, id) => {
            const pinned = this._history.find(id)?.pinned;
            this._afterChange(this._history.setPinned(id, !pinned));
        });
        popup.connect('clear', () => this._afterChange(this._history.clear()));
        popup.connect('open-settings', () => {
            popup.close();
            this._showPreferences();
        });
        popup.connect('closed', () => (this._popup = null));
        popup.connect('destroy', () => {
            if (this._popup === popup)
                this._popup = null;
        });

        this._popup = popup;
        popup.open(anchor ?? this._pointerRect(), position === 'center');
    }

    _showPreferences() {
        // GNOME refuses to open the settings of an extension twice, so a window
        // that is already open, perhaps behind others, comes to the front.
        const open = global.display.list_all_windows().find(window =>
            window.get_wm_class() === PREFERENCES_APP && window.title === this.metadata.name);
        if (open)
            Main.activateWindow(open);
        else
            this.openPreferences();
    }

    /** @returns {object|null} the text cursor, when the focused app tells where it is */
    _caretRect() {
        const window = global.display.focus_window;
        if (!window || !Main.inputMethod.currentFocus || this._caret?.window !== window)
            return null;

        const {rect} = this._caret;
        const frame = window.get_frame_rect();
        const inside = rect.x >= frame.x && rect.x <= frame.x + frame.width &&
            rect.y >= frame.y && rect.y <= frame.y + frame.height;
        return inside && rect.height > 0 ? this._toMtkRectangle(rect) : null;
    }

    _pointerRect() {
        const [x, y] = global.get_pointer();
        return this._toMtkRectangle({x, y, width: 1, height: 1});
    }

    _toMtkRectangle({x, y, width, height}) {
        return new Mtk.Rectangle({
            x: Math.round(x),
            y: Math.round(y),
            width: Math.max(1, Math.round(width)),
            height: Math.max(1, Math.round(height)),
        });
    }

    async _choose(id, target) {
        const item = this._history.find(id);
        this._popup.close();

        // Offering it again would lose formats, such as bold text or table cells.
        if (this._monitor.currentId !== id) {
            const storage = this._storage;
            const bytes = item.kind === 'image' ? await storage.readImage(item) : null;
            if (this._storage !== storage)
                return;
            this._monitor.offer(item, bytes);
        }
        if (this._paster.needsPrimary(target, item.kind))
            this._monitor.offerPrimaryText(item.text);

        item.time = this._monitor.nextTime();
        this._afterChange(this._history.add(item));
        if (this._settings.get_boolean('paste-on-select'))
            this._paster.paste(target, item.kind);
    }

    disable() {
        Main.wm.removeKeybinding('toggle-popup');
        giveBackShortcuts(this._settings, this._shellSettings);
        this._settings.disconnectObject(this);
        Main.inputMethod.disconnectObject(this);

        this._popup?.destroy();
        this._popup = null;
        this._monitor?.destroy();
        this._monitor = null;
        this._paster.destroy();
        this._paster = null;
        this._storage.destroy();
        this._storage = null;

        this._history = null;
        this._caret = null;
        this._shellSettings = null;
        this._settings = null;
    }
}
