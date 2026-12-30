#!/usr/bin/env python3
"""A window with the terminal widget that GNOME terminals use.

Ptyxis itself needs systemd, which the isolated test session does not have.
"""
import gi

gi.require_version('Gtk', '3.0')
gi.require_version('Vte', '2.91')
from gi.repository import GLib, Gtk, Vte  # noqa: E402

GLib.set_prgname('test.vte')
window = Gtk.Window(default_width=800, default_height=400)
terminal = Vte.Terminal()


def on_key(_terminal, event):
    # Same shortcut as in Ptyxis and GNOME Terminal.
    if event.string == '\x16' and event.state & 1:
        terminal.paste_clipboard()
        return True
    return False


terminal.connect('key-press-event', on_key)
terminal.spawn_async(Vte.PtyFlags.DEFAULT, None, ['/bin/bash', '--norc'], None,
                     GLib.SpawnFlags.DEFAULT, None, None, -1, None, None)
window.add(terminal)
window.connect('destroy', Gtk.main_quit)
window.show_all()
Gtk.main()
