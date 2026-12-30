// SPDX-License-Identifier: GPL-3.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// Everything goes to the session folder, which lives in memory and is wiped at
// logout. Pinned items also go to the home folder, so they survive a restart.
// The session copy exists because GNOME turns extensions off on the lock screen.

const SAVE_DELAY_MS = 300;

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

export class Storage {
    /**
     * @param {object} params
     * @param {string} params.sessionPath
     * @param {string} params.homePath
     * @param {() => object[]} params.getItems - current items, asked when saving
     * @param {() => boolean} params.keepAll - whether unpinned items also go home
     */
    constructor({sessionPath, homePath, getItems, keepAll}) {
        this._session = Gio.File.new_for_path(sessionPath);
        this._home = Gio.File.new_for_path(homePath);
        this._getItems = getItems;
        this._keepAll = keepAll;
        this._saveId = 0;
        this._savedHome = null;

        for (const dir of [this._session, this._home])
            GLib.mkdir_with_parents(dir.get_path(), 0o700);
    }

    /** @returns {Promise<object[]>} the items of this session, or the pinned ones after a login */
    async load() {
        this._savedHome = await this._read(this._home);
        const items = this._parse(await this._read(this._session)) ??
            this._parse(this._savedHome) ?? [];
        const usable = items.filter(item =>
            item.kind !== 'image' || this.imageFile(item).query_exists(null));

        this._removeOrphans(usable);
        return usable;
    }

    async _read(dir) {
        try {
            const [bytes] = await dir.get_child('history.json').load_contents_async(null);
            return new TextDecoder().decode(bytes);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.error(`Super V: could not read the history: ${e.message}`);
            return null;
        }
    }

    _parse(json) {
        try {
            const items = JSON.parse(json);
            return Array.isArray(items) ? items : null;
        } catch {
            console.warn('Super V: ignoring a damaged history file');
            return null;
        }
    }

    _removeOrphans(items) {
        for (const [dir, persistent] of [[this._session, false], [this._home, true]]) {
            const known = new Set(items
                .filter(item => item.kind === 'image' && item.persistent === persistent)
                .map(item => item.id));
            const children = dir.enumerate_children('standard::name',
                Gio.FileQueryInfoFlags.NONE, null);
            for (const info of children) {
                const name = info.get_name();
                if (name !== 'history.json' && !known.has(name))
                    this._delete(dir.get_child(name));
            }
        }
    }

    _delete(file) {
        try {
            file.delete(null);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.error(`Super V: could not delete an image: ${e.message}`);
        }
    }

    /**
     * @param {object} item
     * @returns {Gio.File} where the image of this item is
     */
    imageFile(item) {
        return (item.persistent ? this._home : this._session).get_child(item.id);
    }

    async writeImage(item, bytes) {
        await this.imageFile(item).replace_contents_bytes_async(
            bytes, null, false, Gio.FileCreateFlags.PRIVATE, null);
    }

    /**
     * @param {object} item
     * @returns {Promise<GLib.Bytes>}
     */
    async readImage(item) {
        const [bytes] = await this.imageFile(item).load_contents_async(null);
        return new GLib.Bytes(bytes);
    }

    deleteImages(items) {
        for (const item of items) {
            if (item.kind === 'image')
                this._delete(this.imageFile(item));
        }
    }

    /** Moves images to the folder they belong to after a pin or a settings change. */
    relocateImages() {
        for (const item of this._getItems()) {
            const persistent = this._belongsHome(item);
            if (item.kind !== 'image' || item.persistent === persistent)
                continue;

            const target = this.imageFile({...item, persistent});
            try {
                this.imageFile(item).move(target, Gio.FileCopyFlags.OVERWRITE, null, null);
                item.persistent = persistent;
            } catch (e) {
                console.error(`Super V: could not move an image: ${e.message}`);
            }
        }
    }

    _belongsHome(item) {
        return item.pinned || this._keepAll();
    }

    /** Saves soon, joining changes that come close together. */
    queueSave() {
        if (this._saveId)
            return;

        this._saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_DELAY_MS, () => {
            this._saveId = 0;
            this.save();
            return GLib.SOURCE_REMOVE;
        });
    }

    save() {
        const items = this._getItems();
        this._write(this._session, JSON.stringify(items));

        const home = JSON.stringify(items.filter(item => this._belongsHome(item)));
        if (home !== this._savedHome) {
            this._write(this._home, home);
            this._savedHome = home;
        }
    }

    _write(dir, json) {
        try {
            dir.get_child('history.json').replace_contents(json, null, false,
                Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (e) {
            console.error(`Super V: could not save the history: ${e.message}`);
        }
    }

    destroy() {
        if (this._saveId) {
            GLib.source_remove(this._saveId);
            this._saveId = 0;
            this.save();
        }
    }
}
