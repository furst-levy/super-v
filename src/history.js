// SPDX-License-Identifier: GPL-3.0-or-later

// The list of copied items. No Shell imports here, so it runs in plain gjs tests.

/**
 * @typedef {object} Item
 * @property {string} id - checksum of the content, unique in the list
 * @property {'text'|'image'} kind
 * @property {string} [text] - content of a text item
 * @property {string} [mime] - type of an image item
 * @property {number} [size] - bytes of an image item
 * @property {number} time - when it was last copied, in ms
 * @property {boolean} pinned
 * @property {boolean} [persistent] - whether the image file is in the home folder
 */

export class History {
    /**
     * @param {object} limits
     * @param {number} limits.maxItems - unpinned items to keep
     * @param {number} limits.maxImageBytes - total bytes of unpinned images to keep
     */
    constructor({maxItems, maxImageBytes}) {
        this.maxItems = maxItems;
        this.maxImageBytes = maxImageBytes;
        /** @type {Item[]} newest first */
        this.items = [];
    }

    find(id) {
        return this.items.find(item => item.id === id);
    }

    /**
     * Adds an item, or moves it to its new place when it was already there.
     *
     * @param {Item} entry
     * @returns {Item[]} items dropped to respect the limits
     */
    add(entry) {
        const known = this.find(entry.id);
        const item = known ? Object.assign(known, {time: entry.time}) : entry;

        this.items = this.items.filter(other => other !== item);
        // Big images take longer to read, so a later copy may already be here.
        const index = this.items.findIndex(other => other.time <= item.time);
        this.items.splice(index < 0 ? this.items.length : index, 0, item);

        return this.trim();
    }

    /**
     * @param {string} id
     * @returns {Item|undefined} the removed item
     */
    remove(id) {
        const item = this.find(id);
        this.items = this.items.filter(other => other !== item);
        return item;
    }

    /**
     * @param {string} id
     * @param {boolean} pinned
     * @returns {Item[]} items dropped to respect the limits
     */
    setPinned(id, pinned) {
        const item = this.find(id);
        if (item)
            item.pinned = pinned;
        return this.trim();
    }

    /** @returns {Item[]} every unpinned item, now out of the list */
    clear() {
        const dropped = this.items.filter(item => !item.pinned);
        this.items = this.items.filter(item => item.pinned);
        return dropped;
    }

    /** @returns {Item[]} the oldest unpinned items over the limits */
    trim() {
        let count = 0;
        let imageBytes = 0;
        const dropped = this.items.filter(item => {
            if (item.pinned)
                return false;

            count++;
            if (item.kind === 'image')
                imageBytes += item.size;
            return count > this.maxItems ||
                (item.kind === 'image' && imageBytes > this.maxImageBytes);
        });
        this.items = this.items.filter(item => !dropped.includes(item));
        return dropped;
    }
}

/**
 * Shortens a text to what fits in a row, without its common indentation.
 *
 * @param {string} text
 * @param {number} maxLines
 * @param {number} maxChars
 * @returns {string}
 */
export function previewText(text, maxLines = 4, maxChars = 300) {
    const lines = text.slice(0, maxChars * 20)
        .split(/\r\n|\r|\n/)
        .map(line => line.replaceAll('\t', '    ').trimEnd());
    const start = lines.findIndex(line => line !== '');
    if (start < 0)
        return '';

    const shown = lines.slice(start, start + maxLines);
    while (shown.at(-1) === '')
        shown.pop();

    const indent = Math.min(...shown
        .filter(line => line !== '')
        .map(line => line.length - line.trimStart().length));
    const preview = shown.map(line => line.slice(indent)).join('\n');
    const cut = lines.slice(start + maxLines).some(line => line !== '');

    // Split by code point: cutting an emoji in half breaks the label.
    const chars = [...preview];
    if (chars.length > maxChars)
        return `${chars.slice(0, maxChars).join('')}…`;
    return cut ? `${preview}…` : preview;
}
