// SPDX-License-Identifier: GPL-3.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

const CLIPBOARD = Meta.SelectionType.SELECTION_CLIPBOARD;

const TEXT_TYPE = 'text/plain;charset=utf-8';
const TEXT_TYPES = [TEXT_TYPE, 'UTF8_STRING', 'text/plain'];
const IMAGE_TYPES = [
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff',
];
// Files copied in a file manager. Windows leaves them out of the history too.
const FILE_TYPES = [
    'x-special/gnome-copied-files',
    'application/x-kde-cutselection',
    'application/vnd.portal.filetransfer',
    'application/vnd.portal.files',
];
// Set by password managers such as KeePassXC on the passwords they copy.
const SECRET_TYPE = 'x-kde-passwordManagerHint';

export const MAX_TEXT_BYTES = 1024 * 1024;
export const MAX_IMAGE_BYTES = 16 * 1024 * 1024;

Gio._promisify(Meta.Selection.prototype, 'transfer_async', 'transfer_finish');

const checksum = bytes => GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);

export class ClipboardMonitor {
    /**
     * @param {object} params
     * @param {() => boolean} params.wantsImages
     * @param {(item: object, bytes: GLib.Bytes) => void} params.onCopy
     */
    constructor({wantsImages, onCopy}) {
        this._wantsImages = wantsImages;
        this._onCopy = onCopy;
        this._selection = global.display.get_selection();
        this._cancellable = new Gio.Cancellable();
        this._ownSource = null;
        this._lastTime = 0;
        // What is on the clipboard. The id stays null when it was left out of
        // the history or has not been read yet.
        this._current = {id: null};
        this._emptied = false;

        this._selection.connectObject('owner-changed', (_selection, type, source) => {
            if (type === CLIPBOARD && (!source || source !== this._ownSource))
                this._onOwnerChanged(source);
        }, this);
    }

    /** Item that is on the clipboard now, still in all its original formats. */
    get currentId() {
        return this._current.id;
    }

    _onOwnerChanged(source) {
        this._ownSource = null;
        if (!source) {
            this._emptied = true;
            return;
        }

        // When an app quits or copies something else, its old content goes away
        // and GNOME offers a plain copy of it again, without the secret mark.
        // Taking that as a new copy would store passwords and bring back items
        // that the user deleted.
        const previous = this._emptied && source instanceof Meta.SelectionSourceMemory
            ? this._current : null;
        this._emptied = false;
        this._current = {id: null};
        this._read(this._current, previous).catch(e => {
            // Apps often replace the clipboard while it is still being read.
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.debug(`Super V: a copy could not be read: ${e.message}`);
        });
    }

    /** @returns {number} the time in ms, never the same twice, so copies can be sorted by it */
    nextTime() {
        this._lastTime = Math.max(Date.now(), this._lastTime + 1);
        return this._lastTime;
    }

    async _read(current, previous) {
        const time = this.nextTime();
        const offered = this._selection.get_mimetypes(CLIPBOARD);
        if ([SECRET_TYPE, ...FILE_TYPES].some(type => offered.includes(type)))
            return;

        const textType = TEXT_TYPES.find(type => offered.includes(type));
        const imageType = IMAGE_TYPES.find(type => offered.includes(type));
        let item, bytes;
        if (textType) {
            bytes = await this._transfer(textType, MAX_TEXT_BYTES);
            const text = bytes ? new TextDecoder().decode(bytes.toArray()) : '';
            if (text.trim() !== '')
                item = {kind: 'text', text};
        } else if (imageType && this._wantsImages()) {
            bytes = await this._transfer(imageType, MAX_IMAGE_BYTES);
            if (bytes) {
                item = {
                    kind: 'image', mime: imageType, size: bytes.get_size(), persistent: false,
                };
            }
        }
        if (!item)
            return;

        const id = checksum(bytes);
        if (previous && (previous.id === null || previous.id === id)) {
            current.id = previous.id;
            return;
        }
        current.id = id;
        this._onCopy({id, time, pinned: false, ...item}, bytes);
    }

    /**
     * @param {string} mimetype
     * @param {number} limit - in bytes
     * @returns {Promise<GLib.Bytes|null>} null when empty or over the limit
     */
    async _transfer(mimetype, limit) {
        const stream = Gio.MemoryOutputStream.new_resizable();
        await this._selection.transfer_async(
            CLIPBOARD, mimetype, limit + 1, stream, this._cancellable);
        stream.close(null);

        const bytes = stream.steal_as_bytes();
        const size = bytes.get_size();
        return size === 0 || size > limit ? null : bytes;
    }

    /**
     * Puts an item of the history on the clipboard.
     *
     * @param {object} item
     * @param {GLib.Bytes} [bytes] - content of an image
     */
    offer(item, bytes) {
        const [mimetype, content] = item.kind === 'image'
            ? [item.mime, bytes]
            : [TEXT_TYPE, new GLib.Bytes(new TextEncoder().encode(item.text))];
        this._ownSource = Meta.SelectionSourceMemory.new(mimetype, content);
        this._selection.set_owner(CLIPBOARD, this._ownSource);
        this._current = {id: item.id};
        this._emptied = false;
    }

    /**
     * Also offers a text to middle click paste, which some terminals use for Shift+Insert.
     *
     * @param {string} text
     */
    offerPrimaryText(text) {
        const bytes = new GLib.Bytes(new TextEncoder().encode(text));
        this._selection.set_owner(Meta.SelectionType.SELECTION_PRIMARY,
            Meta.SelectionSourceMemory.new(TEXT_TYPE, bytes));
    }

    destroy() {
        this._selection.disconnectObject(this);
        this._cancellable.cancel();
        this._ownSource = null;
    }
}
