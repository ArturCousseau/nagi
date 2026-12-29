#!/usr/bin/env python3
# A window for the nested tests of `nagi app mode`: any app id, a size it asks for or none,
# a fixed size, and a dialog of its own (transient, modal or not) on SIGUSR1.
#   fake-window.py <class> [--size WxH] [--fixed] [--title T] [--plain-dialog]
import signal
import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk  # noqa: E402

args = sys.argv[1:]
cls = args.pop(0)
size = None
if "--size" in args:
    size = tuple(int(n) for n in args[args.index("--size") + 1].split("x"))
title = args[args.index("--title") + 1] if "--title" in args else "Fake window"

GLib.set_prgname(cls)
win = Gtk.Window(title=title)
if "--fixed" in args:
    box = Gtk.Box()
    box.set_size_request(*(size or (300, 200)))
    win.add(box)
    win.set_resizable(False)
elif size:
    win.set_default_size(*size)
win.connect("destroy", Gtk.main_quit)
win.show_all()


def dialog():
    d = Gtk.Window(title="Open File")
    d.set_transient_for(win)
    d.set_modal("--plain-dialog" not in args)
    d.set_default_size(420, 300)
    d.show_all()
    return True


GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGUSR1, dialog)
Gtk.main()
