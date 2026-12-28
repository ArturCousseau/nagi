// default/hypr/autostart.lua with a stub `hl`: what it runs at start. The first command
// (environment, polkit, shell) is then run with fakes only in front of the real tools.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const lua = ["lua", "lua5.4", "luajit"].find(l => spawnSync("sh", ["-c", "command -v " + l]).status === 0)

function setup(t, env) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-autostart-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bin = join(dir, "bin"), log = join(dir, "log")
  mkdirSync(bin)
  // nothing real is reached: each of these only writes its line
  for (const n of ["dbus-update-activation-environment", "systemctl", "quickshell", "uwsm", "app2unit"])
    writeFileSync(join(bin, n), `#!/bin/sh\necho "${n} $*" >>'${log}'\n`, { mode: 0o755 })
  const full = { PATH: bin + ":/usr/bin", HOME: dir, NAGI_PATH: repo, ...env }
  const stub = `local cmds, start = {}, nil
hl = { on = function(_, f) start = f end, exec_cmd = function(c) cmds[#cmds + 1] = c end }
dofile(os.getenv("NAGI_PATH") .. "/default/hypr/autostart.lua"); start()
io.write(table.concat(cmds, "\\0"))`
  const r = spawnSync(lua, ["-e", stub], { env: full, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  const commands = r.stdout.split("\0")
  const first = () => {
    const x = spawnSync("sh", ["-c", commands[0]], { env: full, encoding: "utf8" })
    assert.equal(x.status, 0, x.stderr)
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []
  }
  return { commands, first }
}

test("a session: environment first, then the polkit agent, then the shell's unit", { skip: !lua }, t => {
  const s = setup(t, {})
  const c = s.first()
  assert.match(c[0], /^dbus-update-activation-environment --systemd WAYLAND_DISPLAY .*XDG_CURRENT_DESKTOP .*NAGI_PATH NAGI_HYPR /)
  const at = line => c.indexOf(line)
  assert.ok(at("systemctl --user start --no-block hyprpolkitagent.service") > 0)
  assert.ok(at("systemctl --user restart nagi-shell.service") > at("systemctl --user start --no-block hyprpolkitagent.service"))
  assert.ok(!c.some(l => l.startsWith("quickshell")))
  assert.ok(s.commands.some(x => x.includes("wl-clip-persist --clipboard regular")))
  assert.ok(!s.commands.some(x => x.includes("vicinae")), "nothing starts Vicinae (45d)")
})

test("nested: its private bus only, no systemd, no Vicinae server", { skip: !lua }, t => {
  const s = setup(t, { NAGI_NESTED: "1", NAGI_SHELL_LOG: "/dev/null" })
  const c = s.first()
  assert.match(c[0], /^dbus-update-activation-environment WAYLAND_DISPLAY /)
  assert.deepEqual(c.slice(1), [`quickshell -p ${repo}/shell`])
  assert.ok(!c.some(l => l.startsWith("systemctl")))
  assert.ok(!s.commands.some(x => x.includes("vicinae")))
})

test("the first login: nagi welcome, only while install.sh's mark is there, never nested", { skip: !lua }, t => {
  const s = setup(t, {}), c = s.commands.filter(x => x.includes("welcome"))
  assert.equal(c.length, 1)
  assert.match(c[0], /first-login" \] && exec '\S+\/bin\/nagi' welcome _first$/)
  const dir = mkdtempSync(join(tmpdir(), "nagi-autostart-mark-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // without the mark nothing is run at all
  const r = spawnSync("sh", ["-c", c[0].replace(/exec .*/, "echo opens")], { env: { PATH: "/usr/bin", HOME: dir }, encoding: "utf8" })
  assert.equal(r.stdout, "")
  mkdirSync(join(dir, ".local/state/nagi"), { recursive: true })
  writeFileSync(join(dir, ".local/state/nagi/first-login"), "")
  assert.equal(spawnSync("sh", ["-c", c[0].replace(/exec .*/, "echo opens")], { env: { PATH: "/usr/bin", HOME: dir }, encoding: "utf8" }).stdout, "opens\n")
  assert.ok(!setup(t, { NAGI_NESTED: "1", NAGI_SHELL_LOG: "/dev/null" }).commands.some(x => x.includes("welcome")))
})
