// SPDX-License-Identifier: GPL-3.0-or-later

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences, gettext as _} from
    'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const POSITIONS = ['caret', 'pointer', 'center'];

/** Asks for a key combination and hands it over as an accelerator string. */
const ShortcutDialog = GObject.registerClass({
    Signals: {'captured': {param_types: [GObject.TYPE_STRING]}},
}, class ShortcutDialog extends Adw.Dialog {
    _init() {
        super._init({title: _('New shortcut'), content_width: 380});

        const view = new Adw.ToolbarView({
            content: new Adw.StatusPage({
                icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic',
                title: _('Press the new shortcut'),
                description: _('Use Ctrl, Alt or Super with another key. Esc cancels.'),
            }),
        });
        view.add_top_bar(new Adw.HeaderBar());
        this.set_child(view);

        const keys = new Gtk.EventControllerKey({
            propagation_phase: Gtk.PropagationPhase.CAPTURE,
        });
        keys.connect('key-pressed', (_keys, keyval, _keycode, state) => {
            const modifiers = state & Gtk.accelerator_get_default_mod_mask();
            if (keyval === Gdk.KEY_Escape && modifiers === 0) {
                this.close();
                return Gdk.EVENT_STOP;
            }

            const strong = modifiers & ~Gdk.ModifierType.SHIFT_MASK;
            const lower = Gdk.keyval_to_lower(keyval);
            if (strong !== 0 && Gtk.accelerator_valid(lower, modifiers)) {
                this.emit('captured', Gtk.accelerator_name(lower, modifiers));
                this.close();
            }
            return Gdk.EVENT_STOP;
        });
        this.add_controller(keys);
    }

    /** While this is open, GNOME hands over combinations such as Super+V. */
    holdSystemShortcuts(window) {
        const surface = window.get_surface();
        surface.inhibit_system_shortcuts(null);
        this.connect('closed', () => surface.restore_system_shortcuts());
    }
});

export default class SuperVPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        page.add(this._createOpeningGroup(window, settings));
        page.add(this._createHistoryGroup(settings));
        window.add(page);
    }

    _createOpeningGroup(window, settings) {
        const group = new Adw.PreferencesGroup({title: _('Opening and pasting')});

        const shortcuts = new Adw.ActionRow({title: _('Shortcuts')});
        const labels = new Gtk.Box({spacing: 12, valign: Gtk.Align.CENTER});
        shortcuts.add_suffix(labels);
        const showShortcuts = () => {
            for (let label; (label = labels.get_first_child());)
                labels.remove(label);
            for (const accelerator of settings.get_strv('toggle-popup'))
                labels.append(new Adw.ShortcutLabel({accelerator}));
        };
        settings.connect('changed::toggle-popup', showShortcuts);
        showShortcuts();

        const change = new Gtk.Button({label: _('Change…'), valign: Gtk.Align.CENTER});
        change.connect('clicked', () => {
            const dialog = new ShortcutDialog();
            dialog.connect('captured', (_dialog, accelerator) =>
                settings.set_strv('toggle-popup', [accelerator]));
            dialog.holdSystemShortcuts(window);
            dialog.present(window);
        });
        shortcuts.add_suffix(change);

        const reset = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: _('Restore the default shortcuts'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        reset.connect('clicked', () => settings.reset('toggle-popup'));
        shortcuts.add_suffix(reset);
        group.add(shortcuts);

        const position = new Adw.ComboRow({
            title: _('Where the window opens'),
            subtitle: _('Some apps do not tell where the text cursor is. In them, it opens at the mouse pointer.'),
            model: Gtk.StringList.new([
                _('Next to the text cursor'),
                _('At the mouse pointer'),
                _('In the middle of the screen'),
            ]),
            selected: POSITIONS.indexOf(settings.get_string('position')),
        });
        position.connect('notify::selected', () =>
            settings.set_string('position', POSITIONS[position.selected]));
        group.add(position);

        const paste = new Adw.SwitchRow({
            title: _('Paste right away'),
            subtitle: _('When off, the item only goes to the clipboard and you press Ctrl+V.'),
        });
        settings.bind('paste-on-select', paste, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(paste);
        return group;
    }

    _createHistoryGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('History')});

        const maxItems = Adw.SpinRow.new_with_range(5, 100, 1);
        maxItems.title = _('Items to keep');
        maxItems.subtitle = _('Pinned items do not count.');
        settings.bind('max-items', maxItems, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(maxItems);

        const images = new Adw.SwitchRow({title: _('Keep images')});
        settings.bind('save-images', images, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(images);

        const keep = new Adw.SwitchRow({
            title: _('Keep everything after logging out'),
            subtitle: _('When off, only pinned items survive. When on, everything you copy is saved in your home folder.'),
        });
        settings.bind('keep-after-logout', keep, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(keep);
        return group;
    }
}
