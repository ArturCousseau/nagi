#!/usr/bin/env python3
# An app that notifies, for the nested tests of a click on a notification: windows of one class, and a
# notification on SIGUSR1. Its "default" action does what --on-default says; what came back is printed.
#   fake-notifier.py <class> [--window T]… [--desktop ID] [--sender N] [--body B] [--critical]
#                    [--on-default none|new|present:<title>] (not given: the notification has no action)
import signal
import sys

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk  # noqa: E402

args = sys.argv[1:]
cls = args.pop(0)


def option(name, default=""):
    return args[args.index(name) + 1] if name in args else default


on_default = option("--on-default")
GLib.set_prgname(cls)
windows = {}


def window(title):
    w = Gtk.Window(title=title)
    w.set_default_size(400, 300)
    # a click that reaches it shows in its title
    w.add_events(Gdk.EventMask.BUTTON_PRESS_MASK)
    w.connect("button-press-event", lambda *_: w.set_title(title + " clicked"))
    w.show_all()
    windows[title] = w


def acted(_bus, _sender, _path, _iface, _signal, params):
    print("action", params.unpack()[1], flush=True)
    if on_default == "new":
        window("new")
    elif on_default.startswith("present:"):
        windows[on_default.split(":", 1)[1]].present()


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
NAME, PATH = "org.freedesktop.Notifications", "/org/freedesktop/Notifications"
bus.signal_subscribe(NAME, NAME, "ActionInvoked", PATH, None, Gio.DBusSignalFlags.NONE, acted)


def notify():
    hints = {"desktop-entry": GLib.Variant("s", option("--desktop"))} if "--desktop" in args else {}
    if "--critical" in args:
        hints["urgency"] = GLib.Variant("y", 2)
    actions = ["default", "Open"] if on_default else []
    bus.call_sync(NAME, PATH, NAME, "Notify", GLib.Variant("(susssasa{sv}i)", (
        option("--sender", cls), 0, "", "Title", option("--body", "Body"), actions, hints, -1)),
        None, Gio.DBusCallFlags.NONE, -1, None)
    return True


for i, a in enumerate(args):
    if a == "--window":
        window(args[i + 1])
GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGUSR1, notify)
GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, sys.exit)
GLib.MainLoop().run()
