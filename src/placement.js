// SPDX-License-Identifier: GPL-3.0-or-later

// Where the panel goes. No Shell imports here, so it runs in plain gjs tests.

const GAP = 8;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

/**
 * Places the panel below the anchor, or above it when there is no room.
 *
 * @param {{x: number, y: number, width: number, height: number}} anchor
 * @param {{width: number, height: number}} panel
 * @param {{x: number, y: number, width: number, height: number}} area - usable part of the monitor
 * @returns {{x: number, y: number}}
 */
export function placeNear(anchor, panel, area) {
    const below = anchor.y + anchor.height + GAP;
    const above = anchor.y - GAP - panel.height;
    const fitsBelow = below + panel.height <= area.y + area.height;
    const y = fitsBelow || above < area.y ? below : above;

    return {
        x: Math.round(clamp(anchor.x, area.x + GAP, area.x + area.width - panel.width - GAP)),
        y: Math.round(clamp(y, area.y + GAP, area.y + area.height - panel.height - GAP)),
    };
}

/**
 * @param {{width: number, height: number}} panel
 * @param {{x: number, y: number, width: number, height: number}} area
 * @returns {{x: number, y: number}}
 */
export function placeCenter(panel, area) {
    return {
        x: Math.round(area.x + (area.width - panel.width) / 2),
        y: Math.round(area.y + (area.height - panel.height) / 2),
    };
}
