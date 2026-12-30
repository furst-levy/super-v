// SPDX-License-Identifier: GPL-3.0-or-later

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {previewText} from './history.js';
import {placeCenter, placeNear} from './placement.js';

const PANEL_WIDTH = 360;
const PANEL_HEIGHT = 420;
const IMAGE_WIDTH = 270;
const IMAGE_HEIGHT = 110;
const OPEN_MS = 120;
const CLOSE_MS = 80;

/**
 * @param {Clutter.Actor} actor
 * @returns {boolean} whether the keyboard focus is on this actor or inside it
 */
function hasFocus(actor) {
    const focus = global.stage.key_focus;
    return focus !== null && actor.contains(focus);
}

const ItemRow = GObject.registerClass({
    Signals: {'remove': {}, 'toggle-pin': {}},
}, class ItemRow extends St.Button {
    _init(item, imageFile) {
        super._init({
            style_class: 'super-v-item',
            can_focus: true,
            x_expand: true,
            // Few items must not stretch to fill the panel.
            y_expand: false,
        });
        this.item = item;

        const box = new St.BoxLayout({x_expand: true, y_expand: true});
        box.add_child(item.kind === 'image'
            ? this._createImage(imageFile) : this._createText(item.text));
        box.add_child(this._createActions());
        this.set_child(box);
        this.setPinned(item.pinned);
    }

    vfunc_get_preferred_height(forWidth) {
        // A scroll view gives its rows their minimum height, which for a text
        // that can be shortened is a single line.
        const [, natural] = super.vfunc_get_preferred_height(forWidth);
        return [natural, natural];
    }

    _createText(text) {
        const preview = previewText(text);
        const label = new St.Label({
            style_class: 'super-v-text',
            text: preview,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });
        label.clutter_text.set({
            line_wrap: true,
            line_wrap_mode: Pango.WrapMode.WORD_CHAR,
            ellipsize: Pango.EllipsizeMode.END,
        });
        this.accessible_name = preview;
        return label;
    }

    _createImage(file) {
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const holder = new St.Bin({
            style_class: 'super-v-image',
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
            height: IMAGE_HEIGHT * scaleFactor,
        });
        holder.set_child(St.TextureCache.get_default().load_file_async(
            file, IMAGE_WIDTH, IMAGE_HEIGHT, scaleFactor, 1));
        this.accessible_name = _('Image');
        return holder;
    }

    _createActions() {
        const actions = new St.BoxLayout({
            style_class: 'super-v-actions',
            orientation: Clutter.Orientation.VERTICAL,
        });
        const remove = this._createAction('user-trash-symbolic', _('Delete'));
        remove.connect('clicked', () => this.emit('remove'));
        this._pinButton = this._createAction('view-pin-symbolic', _('Pin'));
        this._pinButton.connect('clicked', () => this.emit('toggle-pin'));

        actions.add_child(remove);
        actions.add_child(new St.Widget({y_expand: true}));
        actions.add_child(this._pinButton);
        return actions;
    }

    _createAction(iconName, accessibleName) {
        return new St.Button({
            style_class: 'super-v-action',
            icon_name: iconName,
            accessible_name: accessibleName,
            can_focus: true,
        });
    }

    setPinned(pinned) {
        this._pinButton.accessible_name = pinned ? _('Unpin') : _('Pin');
        if (pinned)
            this._pinButton.add_style_class_name('pinned');
        else
            this._pinButton.remove_style_class_name('pinned');
    }
});

/** Covers the screen while open, so a click outside the panel closes it. */
export const ClipboardPopup = GObject.registerClass({
    Signals: {
        'choose': {param_types: [GObject.TYPE_STRING]},
        'remove': {param_types: [GObject.TYPE_STRING]},
        'toggle-pin': {param_types: [GObject.TYPE_STRING]},
        'clear': {},
        'open-settings': {},
        'closed': {},
    },
}, class ClipboardPopup extends St.Widget {
    _init({items, imageFile}) {
        super._init({reactive: true, visible: false});
        this._imageFile = imageFile;
        this._grab = null;

        this.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));

        this._panel = new St.BoxLayout({
            style_class: 'super-v-panel',
            orientation: Clutter.Orientation.VERTICAL,
            reactive: true,
        });
        this._panel.add_child(this._createHeader());

        this._list = new St.BoxLayout({
            style_class: 'super-v-list',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this._scrollView = new St.ScrollView({
            style_class: 'super-v-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            overlay_scrollbars: true,
            x_expand: true,
            y_expand: true,
            child: this._list,
        });
        this._panel.add_child(this._scrollView);

        this._emptyLabel = this._createEmptyLabel();
        this._panel.add_child(this._emptyLabel);
        this.add_child(this._panel);

        for (const item of items)
            this._list.add_child(this._createRow(item));
        this._syncEmpty();

        this._closeOnClickOutside();
        global.focus_manager.add_group(this._panel);
        Main.uiGroup.add_child(this);
        Main.layoutManager.connectObject(
            'system-modal-opened', () => this.close(),
            'monitors-changed', () => this.close(), this);
        this.connect('destroy', () => this._release());
    }

    _createHeader() {
        const header = new St.BoxLayout({style_class: 'super-v-header'});
        header.add_child(new St.Label({
            style_class: 'super-v-title',
            text: _('Clipboard'),
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));

        this._clearButton = new St.Button({
            style_class: 'super-v-clear',
            label: _('Clear all'),
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._clearButton.connect('clicked', () => this.emit('clear'));
        header.add_child(this._clearButton);

        const settings = new St.Button({
            style_class: 'super-v-action',
            icon_name: 'preferences-system-symbolic',
            accessible_name: _('Settings'),
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        settings.connect('clicked', () => this.emit('open-settings'));
        header.add_child(settings);
        return header;
    }

    _createEmptyLabel() {
        const label = new St.Label({
            style_class: 'super-v-empty',
            text: _('Nothing here yet.\nWhat you copy will show up here.'),
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        label.clutter_text.set({
            line_wrap: true,
            line_alignment: Pango.Alignment.CENTER,
        });
        return label;
    }

    _createRow(item) {
        const row = new ItemRow(item,
            item.kind === 'image' ? this._imageFile(item) : null);
        row.connect('clicked', () => this.emit('choose', item.id));
        row.connect('remove', () => this.emit('remove', item.id));
        row.connect('toggle-pin', () => this.emit('toggle-pin', item.id));
        row.connect('key-focus-in', () =>
            ensureActorVisibleInScrollView(this._scrollView, row));
        return row;
    }

    _closeOnClickOutside() {
        // The gesture the Shell uses for the same purpose in its window switcher.
        const press = new Clutter.LongPressGesture({long_press_duration_ms: 0});
        press.connect('may-recognize', () => {
            const {x, y} = press.get_coords_abs();
            const actor = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            return !this._panel.contains(actor);
        });
        press.connect('recognize', () => this.close());
        this.add_action(press);
    }

    /**
     * @param {object} anchor - where to open: a rectangle on the stage
     * @param {boolean} centered - ignore the anchor and use the middle of its monitor
     */
    open(anchor, centered) {
        const monitor = global.display.get_monitor_index_for_rect(anchor);
        const area = Main.layoutManager.getWorkAreaForMonitor(
            monitor < 0 ? Main.layoutManager.primaryIndex : monitor);
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const size = {
            width: Math.min(PANEL_WIDTH * scaleFactor, area.width),
            height: Math.min(PANEL_HEIGHT * scaleFactor, area.height),
        };
        const place = centered ? placeCenter(size, area) : placeNear(anchor, size, area);
        this._panel.set_size(size.width, size.height);
        this._panel.set_position(place.x, place.y);

        this.show();
        this._grab = Main.pushModal(this, {actionMode: Shell.ActionMode.POPUP});
        (this._list.get_first_child() ?? this._panel).grab_key_focus();

        this._panel.set({opacity: 0, translation_y: 12 * scaleFactor});
        this._panel.ease({
            opacity: 255,
            translation_y: 0,
            duration: OPEN_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    /** Gives the keyboard back right away, then fades out. */
    close() {
        if (!this._grab)
            return;

        this._release();
        this.reactive = false;
        this.emit('closed');
        this._panel.ease({
            opacity: 0,
            duration: CLOSE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => this.destroy(),
        });
    }

    _release() {
        if (this._grab)
            Main.popModal(this._grab);
        this._grab = null;
    }

    /**
     * Shows only the rows of these items, keeping the focus near where it was.
     *
     * @param {object[]} items
     */
    sync(items) {
        const rows = this._list.get_children();
        const focused = rows.findIndex(hasFocus);

        for (const row of rows) {
            if (items.includes(row.item))
                row.setPinned(row.item.pinned);
            else
                row.destroy();
        }
        this._syncEmpty();

        if (!hasFocus(this._panel)) {
            const left = this._list.get_children();
            const next = left[Math.min(Math.max(focused, 0), left.length - 1)];
            (next ?? this._panel).grab_key_focus();
        }
    }

    _syncEmpty() {
        const empty = this._list.get_n_children() === 0;
        this._scrollView.visible = !empty;
        this._emptyLabel.visible = empty;
        this._clearButton.visible = !empty;
    }

    vfunc_key_press_event(event) {
        const rows = this._list.get_children();
        const index = rows.findIndex(hasFocus);

        switch (event.get_key_symbol()) {
        case Clutter.KEY_Escape:
            this.close();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Down:
        case Clutter.KEY_KP_Down:
            rows[Math.min(index + 1, rows.length - 1)]?.grab_key_focus();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up:
        case Clutter.KEY_KP_Up:
            rows[Math.max(index - 1, 0)]?.grab_key_focus();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Home:
            rows[0]?.grab_key_focus();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_End:
            rows.at(-1)?.grab_key_focus();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Delete:
        case Clutter.KEY_KP_Delete:
            if (index >= 0)
                this.emit('remove', rows[index].item.id);
            return Clutter.EVENT_STOP;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
    }
});
