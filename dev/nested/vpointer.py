#!/usr/bin/env python3
# ============================================================================
#  vpointer: a virtual pointer on the NESTED Hyprland only (task 25)
# ============================================================================
#
# Run by `nagi-dev nested pointer …`, never by hand: it talks zwlr_virtual_pointer_v1
# straight to the Wayland socket nagi-dev names, so motion, buttons and drags reach
# the nested session's surfaces as real input (hover, press, DragHandler). A cursor
# warped with hyprctl sends no motion; this does.
#
#   vpointer.py <display> <width> <height> move <x> <y>
#   vpointer.py <display> <width> <height> nudge <dx> <dy>         (relative)
#   vpointer.py <display> <width> <height> click <x> <y> [left|right|middle]
#   vpointer.py <display> <width> <height> dblclick <x> <y> [ms]   (two left clicks, 100 ms apart)
#   vpointer.py <display> <width> <height> drag <x1> <y1> <x2> <y2> [steps]
#
# x, y: nested logical coordinates (0..width, 0..height). No dependencies: the wire
# protocol is written by hand (requests and events are 32-bit words, little endian).

import os
import socket
import struct
import sys
import time

BUTTONS = {"left": 0x110, "right": 0x111, "middle": 0x112}  # linux/input-event-codes.h


def die(msg):
    print(f"vpointer: {msg}", file=sys.stderr)
    sys.exit(1)


class Wayland:
    def __init__(self, display):
        path = os.path.join(os.environ["XDG_RUNTIME_DIR"], display)
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.connect(path)
        self.buf = b""
        self.next_id = 2

    def new_id(self):
        i = self.next_id
        self.next_id += 1
        return i

    def req(self, obj, op, data=b""):
        self.sock.sendall(struct.pack("<II", obj, ((8 + len(data)) << 16) | op) + data)

    def events(self, until):
        # yields (object, opcode, payload) until wl_callback `until` says done
        while True:
            while len(self.buf) >= 8:
                obj, head = struct.unpack("<II", self.buf[:8])
                size = head >> 16
                if len(self.buf) < size:
                    break
                payload, self.buf = self.buf[8:size], self.buf[size:]
                if obj == 1 and (head & 0xFFFF) == 0:  # wl_display.error
                    _, code, n = struct.unpack("<III", payload[:12])
                    die(f"protocol error {code}: {payload[12:12 + n - 1].decode(errors='replace')}")
                if obj == until:
                    return
                yield obj, head & 0xFFFF, payload
            chunk = self.sock.recv(4096)
            if not chunk:
                die("the compositor closed the connection")
            self.buf += chunk

    def sync(self):
        cb = self.new_id()
        self.req(1, 0, u(cb))  # wl_display.sync
        return cb


def u(*v):
    return struct.pack("<%dI" % len(v), *v)


def string(t):
    b = t.encode() + b"\0"
    return u(len(b)) + b + b"\0" * (-len(b) % 4)


def ms():
    return int(time.monotonic() * 1000) & 0xFFFFFFFF


def main(argv):
    if os.environ.get("NAGI_NESTED") != "1":
        die("nested only (run it through `nagi-dev nested pointer`)")
    if len(argv) < 5:
        die("usage: vpointer.py <display> <width> <height> move|click|dblclick|drag|scroll …")
    display, width, height, cmd, args = argv[1], int(argv[2]), int(argv[3]), argv[4], argv[5:]
    try:
        nums = [int(round(float(a))) for a in args if a not in BUTTONS and a not in ("up", "down")]
    except ValueError:
        die("coordinates must be numbers")

    wl = Wayland(display)
    registry = wl.new_id()
    wl.req(1, 1, u(registry))  # wl_display.get_registry
    name = None
    for obj, op, p in wl.events(wl.sync()):
        if obj == registry and op == 0:  # wl_registry.global
            gname, n = struct.unpack("<II", p[:8])
            if p[8:8 + n - 1] == b"zwlr_virtual_pointer_manager_v1":
                name = gname
    if name is None:
        die("the compositor has no zwlr_virtual_pointer_manager_v1")
    manager = wl.new_id()
    wl.req(registry, 0, u(name) + string("zwlr_virtual_pointer_manager_v1") + u(1, manager))
    ptr = wl.new_id()
    wl.req(manager, 0, u(0, ptr))  # create_virtual_pointer(seat: null = default)

    def clamp(x, y):
        return max(0, min(width - 1, x)), max(0, min(height - 1, y))

    def move(x, y):
        x, y = clamp(x, y)
        wl.req(ptr, 1, u(ms(), x, y, width, height))  # motion_absolute
        wl.req(ptr, 4)  # frame

    def button(code, pressed):
        wl.req(ptr, 2, u(ms(), code, 1 if pressed else 0))
        wl.req(ptr, 4)

    def flush(pause):
        list(wl.events(wl.sync()))
        time.sleep(pause)

    if cmd == "move" and len(nums) == 2:
        move(*nums[:2])
        flush(0.15)
    elif cmd == "nudge" and len(nums) == 2:
        # relative, from wherever the cursor is (a warp included): a hand on the mouse
        wl.req(ptr, 0, struct.pack("<Iii", ms(), nums[0] * 256, nums[1] * 256))  # motion
        wl.req(ptr, 4)
        flush(0.05)
    elif cmd == "click" and len(nums) == 2:
        code = BUTTONS[args[2]] if len(args) > 2 else BUTTONS["left"]
        move(*nums[:2])
        flush(0.08)
        button(code, True)
        flush(0.06)
        button(code, False)
        flush(0.15)
    elif cmd == "dblclick" and len(nums) in (2, 3):
        move(*nums[:2])
        flush(0.08)
        for i in range(2):
            button(BUTTONS["left"], True)
            flush(0.04)
            button(BUTTONS["left"], False)
            flush((nums[2] / 1000 if len(nums) == 3 else 0.1) if i == 0 else 0.15)
    elif cmd == "drag" and len(nums) in (4, 5):
        x1, y1, x2, y2 = nums[:4]
        steps = max(2, nums[4] if len(nums) == 5 else 20)
        move(x1, y1)
        flush(0.1)
        button(BUTTONS["left"], True)
        flush(0.1)
        for i in range(1, steps + 1):
            move(x1 + (x2 - x1) * i // steps, y1 + (y2 - y1) * i // steps)
            flush(0.02)
        flush(0.15)
        button(BUTTONS["left"], False)
        flush(0.2)
    elif cmd == "scroll" and len(nums) in (2, 3) and len(args) >= 3 and args[2] in ("up", "down"):
        sign = -1 if args[2] == "up" else 1
        move(*nums[:2])
        flush(0.08)
        for _ in range(nums[2] if len(nums) == 3 else 1):
            wl.req(ptr, 5, u(0))  # axis_source: wheel
            # axis_discrete: time, vertical, 15 px (wl_fixed), one notch
            wl.req(ptr, 7, struct.pack("<IIii", ms(), 0, sign * 15 * 256, sign))
            wl.req(ptr, 4)
            flush(0.05)
        flush(0.15)
    else:
        die(f"bad arguments for {cmd!r}")

    wl.req(ptr, 8)  # destroy
    flush(0)


if __name__ == "__main__":
    main(sys.argv)
