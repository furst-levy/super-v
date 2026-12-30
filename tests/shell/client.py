#!/usr/bin/env python3
"""A small app for the tests: a text field that writes down everything it gets.

Ctrl+1 to Ctrl+5 copy special content: a picture, a password, formatted text,
files, and a password followed by quitting the app.
"""
import json
import sys

import gi

gi.require_version('Gdk', '4.0')
gi.require_version('Gtk', '4.0')
from gi.repository import Gdk, GLib, Gio, Gtk  # noqa: E402

app_id, state_path = sys.argv[1:3]
state = {'text': '', 'keys': [], 'images': [], 'html': None, 'active': False}


def save():
    GLib.file_set_contents(state_path, json.dumps(state).encode())


def provider(*contents):
    return Gdk.ContentProvider.new_union([
        Gdk.ContentProvider.new_for_bytes(mime, GLib.Bytes.new(data)) for mime, data in contents])


def picture():
    width, height = 640, 360
    pixels = bytes(channel for y in range(height) for x in range(width)
                   for channel in (x * 255 // width, y * 255 // height, 160))
    texture = Gdk.MemoryTexture.new(width, height, Gdk.MemoryFormat.R8G8B8,
                                    GLib.Bytes.new(pixels), width * 3)
    return texture.save_to_png_bytes().get_data()


def activate(app):
    window = Gtk.ApplicationWindow(application=app, title=app_id,
                                   default_width=700, default_height=400)
    view = Gtk.TextView(wrap_mode=Gtk.WrapMode.WORD_CHAR)
    if 'terminal' in sys.argv[3:]:
        view.set_input_purpose(Gtk.InputPurpose.TERMINAL)
    clipboard = view.get_clipboard()

    def copy_special(keyval):
        if keyval == Gdk.KEY_1:
            clipboard.set_content(provider(('image/png', picture())))
        elif keyval in (Gdk.KEY_2, Gdk.KEY_5):
            clipboard.set_content(provider(
                ('text/plain;charset=utf-8', b'hunter2'),
                ('x-kde-passwordManagerHint', b'secret')))
        elif keyval == Gdk.KEY_3:
            clipboard.set_content(provider(
                ('text/html', b'<b>bold</b>'), ('text/plain;charset=utf-8', b'bold')))
        elif keyval == Gdk.KEY_4:
            clipboard.set_content(provider(
                ('x-special/gnome-copied-files', b'copy\nfile:///etc/hostname'),
                ('text/uri-list', b'file:///etc/hostname\r\n'),
                ('text/plain;charset=utf-8', b'/etc/hostname')))
        if keyval == Gdk.KEY_5:
            GLib.timeout_add(500, app.quit)

    def read_rich():
        formats = clipboard.get_formats()
        if formats.contain_gtype(Gdk.Texture):
            def got_texture(source, result):
                texture = source.read_texture_finish(result)
                state['images'].append([texture.get_width(), texture.get_height()])
                save()
            clipboard.read_texture_async(None, got_texture)
        state['html'] = formats.contain_mime_type('text/html')
        save()

    def on_key(_controller, keyval, _keycode, modifiers):
        if keyval in (Gdk.KEY_Control_L, Gdk.KEY_Shift_L, Gdk.KEY_Super_L):
            return False
        name = Gtk.accelerator_name(Gdk.keyval_to_lower(keyval),
                                    modifiers & Gtk.accelerator_get_default_mod_mask())
        state['keys'].append(name)
        save()
        if name in ('<Control>v', '<Shift><Control>v', '<Shift>Insert'):
            read_rich()
        if modifiers & Gdk.ModifierType.CONTROL_MASK:
            copy_special(keyval)
        return False

    controller = Gtk.EventControllerKey(propagation_phase=Gtk.PropagationPhase.CAPTURE)
    controller.connect('key-pressed', on_key)
    view.add_controller(controller)

    def on_text(buffer):
        state['text'] = buffer.get_text(*buffer.get_bounds(), True)
        save()

    def on_active(*_args):
        state['active'] = window.is_active()
        save()

    view.get_buffer().connect('changed', on_text)
    window.connect('notify::is-active', on_active)
    window.set_child(view)
    window.present()
    view.grab_focus()


# Without a valid application id, such as "code", Wayland gets the program name.
GLib.set_prgname(app_id)
application = Gtk.Application(application_id=app_id if '.' in app_id else None,
                              flags=Gio.ApplicationFlags.NON_UNIQUE)
application.connect('activate', activate)
application.run([])
