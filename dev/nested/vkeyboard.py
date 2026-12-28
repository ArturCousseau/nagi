#!/usr/bin/env python3
# ============================================================================
#  vkeyboard: a virtual keyboard on the NESTED Hyprland only (task 41b)
# ============================================================================
#
# Run by `nagi-dev nested keys …`, never by hand. wtype sends a modifier as a bare
# "modifiers" event and no key at all, so Hyprland's binds never see ALT pressed or
# released. This one sends real key presses and releases, with the US keymap
# the nested Hyprland itself uses (`xkbcli compile-keymap`), in a real keyboard's order:
# the key, then the modifier state it leaves.
#
#   vkeyboard.py <display> <step>…
#
# A step: `+alt` (press), `-alt` (release), `tab` (press and release), `sleep:<ms>`.
# Keys: alt (ALT_L), shift (SHIFT_L), ctrl, super, tab, grave (code:49), return, escape, a
# (a bind's letter: the launcher's SUPER + A), the arrows, minus, equal, the digits, rsuper, ralt, f9.
# NAGI_VKB_PAUSE: ms after each event (30). A layout where the right ALT is no modifier: use alt.
# No dependencies: the wire protocol is written by hand, as in vpointer.py.

import os
import socket
import struct
import subprocess
import sys
import tempfile
import time

# evdev codes (linux/input-event-codes.h)
KEYS = {"alt": 56, "shift": 42, "ctrl": 29, "super": 125, "tab": 15, "grave": 41,
        "return": 28, "escape": 1, "a": 30, "d": 32, "s": 31, "x": 45, "y": 21, "z": 44, "v": 47,
        "backspace": 14, "space": 57, "minus": 12, "equal": 13, "left": 105, "right": 106, "up": 103, "down": 108,
        "rsuper": 126, "ralt": 100, "q": 16, "f9": 67, **{str(n % 10): n + 1 for n in range(1, 11)}}
# the modifier masks of the US keymap (xkb: Shift 1, Control 4, Mod1 8, Mod4 64)
MODS = {"alt": 8, "shift": 1, "ctrl": 4, "super": 64, "rsuper": 64, "ralt": 8}


def die(msg):
    print(f"vkeyboard: {msg}", file=sys.stderr)
    sys.exit(1)


def u(*v):
    return struct.pack("<%dI" % len(v), *v)


def string(t):
    b = t.encode() + b"\0"
    return u(len(b)) + b + b"\0" * (-len(b) % 4)


def ms():
    return int(time.monotonic() * 1000) & 0xFFFFFFFF


class Wayland:
    def __init__(self, display):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], display))
        self.buf = b""
        self.next_id = 2

    def new_id(self):
        i = self.next_id
        self.next_id += 1
        return i

    def req(self, obj, op, data=b"", fds=None):
        msg = struct.pack("<II", obj, ((8 + len(data)) << 16) | op) + data
        if fds:
            socket.send_fds(self.sock, [msg], fds)
        else:
            self.sock.sendall(msg)

    def events(self, until):
        while True:
            while len(self.buf) >= 8:
                obj, head = struct.unpack("<II", self.buf[:8])
                size = head >> 16
                if len(self.buf) < size:
                    break
                payload, self.buf = self.buf[8:size], self.buf[size:]
                if obj == 1 and (head & 0xFFFF) == 0:
                    _, code, n = struct.unpack("<III", payload[:12])
                    die(f"protocol error {code}: {payload[12:12 + n - 1].decode(errors='replace')}")
                if obj == until:
                    return
                yield obj, head & 0xFFFF, payload
            chunk = self.sock.recv(4096)
            if not chunk:
                die("the compositor closed the connection")
            self.buf += chunk

    def flush(self):
        cb = self.new_id()
        self.req(1, 0, u(cb))
        list(self.events(cb))


def main(argv):
    if os.environ.get("NAGI_NESTED") != "1":
        die("nested only (run it through `nagi-dev nested keys`)")
    if len(argv) < 3:
        die("usage: vkeyboard.py <display> <step>…")
    display, steps = argv[1], argv[2:]
    for s in steps:
        name = s[1:] if s[:1] in "+-" else s
        if not (s.startswith("sleep:") and s[6:].isdigit()) and name not in KEYS:
            die(f"unknown step {s!r}")

    # NAGI_VKB_XKB: other xkbcli options, e.g. "--layout us,br --variant intl,abnt2"
    xkb = os.environ.get("NAGI_VKB_XKB", "--layout us").split()
    keymap = subprocess.run(["xkbcli", "compile-keymap", *xkb], capture_output=True,
                            check=True).stdout + b"\0"

    wl = Wayland(display)
    registry = wl.new_id()
    wl.req(1, 1, u(registry))
    names = {}
    cb = wl.new_id()
    wl.req(1, 0, u(cb))
    for obj, op, p in wl.events(cb):
        if obj == registry and op == 0:
            gname, n = struct.unpack("<II", p[:8])
            names[p[8:8 + n - 1].decode()] = gname
    if "zwp_virtual_keyboard_manager_v1" not in names or "wl_seat" not in names:
        die("the compositor has no zwp_virtual_keyboard_manager_v1")
    seat = wl.new_id()
    wl.req(registry, 0, u(names["wl_seat"]) + string("wl_seat") + u(1, seat))
    manager = wl.new_id()
    wl.req(registry, 0, u(names["zwp_virtual_keyboard_manager_v1"])
           + string("zwp_virtual_keyboard_manager_v1") + u(1, manager))
    kb = wl.new_id()
    wl.req(manager, 0, u(seat, kb))  # create_virtual_keyboard(seat, id)
    with tempfile.TemporaryFile() as f:
        f.write(keymap)
        f.flush()
        wl.req(kb, 0, u(1, len(keymap)), fds=[f.fileno()])  # keymap(xkb_v1, fd, size)
        wl.flush()

    held = 0
    # NAGI_VKB_TIMES=1: when each key was sent (ms since the epoch), to measure against
    times = os.environ.get("NAGI_VKB_TIMES") == "1"
    pause = int(os.environ.get("NAGI_VKB_PAUSE", "30")) / 1000

    def key(name, pressed):
        nonlocal held
        if times:
            print("KEY", int(time.time() * 1000), ("+" if pressed else "-") + name, flush=True)
        wl.req(kb, 1, u(ms(), KEYS[name], 1 if pressed else 0))  # key
        if name in MODS:
            held = held | MODS[name] if pressed else held & ~MODS[name]
            wl.req(kb, 2, u(held, 0, 0, 0))  # modifiers(depressed, latched, locked, group)
        wl.flush()
        time.sleep(pause)

    for s in steps:
        if s.startswith("sleep:"):
            time.sleep(int(s[6:]) / 1000)
        elif s[0] == "+":
            key(s[1:], True)
        elif s[0] == "-":
            key(s[1:], False)
        else:
            key(s, True)
            key(s, False)
    for name in MODS:  # nothing left pressed
        if held & MODS[name]:
            key(name, False)
    wl.req(kb, 3)  # destroy
    wl.flush()


if __name__ == "__main__":
    main(sys.argv)
