#!/usr/bin/env python3
# A command in a terminal of its own, for tests/terminal.mjs: in-pty.py <rows> <columns> <command…>
# stdin: what is typed. stdout: what the terminal gets. fd 3: "size R C" or "signal N", a line each.
# fd 4, at the end: {"status", "restored"}: whether the terminal's settings are what they were.
import fcntl, json, os, select, signal, struct, sys, termios

rows, columns, command = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
master, slave = os.openpty()


def size(r, c):
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", r, c, 0, 0))


size(rows, columns)
before = termios.tcgetattr(slave)
child = os.fork()
if child == 0:
    for fd in (3, 4, master):
        os.close(fd)
    os.login_tty(slave)
    os.execvp(command[0], command)

fds, control, status = {0, 3, master}, b"", None
while status is None or select.select([master], [], [], 0)[0]:
    for fd in select.select(list(fds), [], [], 0.02)[0]:
        data = os.read(fd, 65536)
        if fd == master:
            sys.stdout.buffer.write(data)
            sys.stdout.buffer.flush()
        elif not data:
            fds.discard(fd)
        elif fd == 0:
            os.write(master, data)
        else:
            control += data
            *lines, control = control.split(b"\n")
            for word, *n in (l.split() for l in lines):
                if word == b"size":
                    size(int(n[0]), int(n[1]))
                else:
                    os.kill(child, int(n[0]))
    if status is None:
        pid, code = os.waitpid(child, os.WNOHANG)
        if pid:
            status = os.waitstatus_to_exitcode(code)
os.write(4, json.dumps({"status": status, "restored": termios.tcgetattr(slave) == before}).encode())
