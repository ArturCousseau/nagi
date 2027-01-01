// default/hypr/autostart.lua with a stub `hl`: what it runs at start. The first command
// (environment, polkit, shell) is then run with fakes only in front of the real tools. What sh gets is what
// Hyprland would leave of it (tests/hypr-exec.mjs).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { fileURLToPath } from "node:url"
import { cutRules, handed } from "../hypr-exec.mjs"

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
  const commands = r.stdout.split("\0").map(handed)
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
})

test("nested: its private bus only, no systemd", { skip: !lua }, t => {
  const s = setup(t, { NAGI_NESTED: "1", NAGI_SHELL_LOG: "/dev/null" })
  const c = s.first()
  assert.match(c[0], /^dbus-update-activation-environment WAYLAND_DISPLAY /)
  assert.deepEqual(c.slice(1), [`quickshell -p ${repo}/shell`])
  assert.ok(!c.some(l => l.startsWith("systemctl")))
})

test("the first login: nagi welcome, only while install.sh's mark is there, never nested", { skip: !lua }, t => {
  const s = setup(t, {}), c = s.commands.filter(x => x.includes("welcome"))
  assert.equal(c.length, 1)
  assert.match(c[0], /first-login" && exec '\S+\/bin\/nagi' welcome _first$/)
  const dir = mkdtempSync(join(tmpdir(), "nagi-autostart-mark-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = command => spawnSync("sh", ["-c", command.replace(/exec .*/, "echo opens")], { env: { PATH: "/usr/bin", HOME: dir }, encoding: "utf8" })
  // without the mark nothing is run at all
  assert.equal(run(c[0]).stdout, "")
  mkdirSync(join(dir, ".local/state/nagi"), { recursive: true })
  writeFileSync(join(dir, ".local/state/nagi/first-login"), "")
  assert.equal(run(c[0]).stdout, "opens\n")
  // 1.0.0's command, with the mark there: Hyprland left "&& exec …" of it
  const old = '[ -e "$HOME/.local/state/nagi/first-login" ] && exec nagi'
  assert.equal(run(old).stdout, "opens\n")
  assert.match(run(cutRules(old)).stderr, /syntax error/)
  assert.throws(() => handed(old), /window rules/)
  assert.ok(!setup(t, { NAGI_NESTED: "1", NAGI_SHELL_LOG: "/dev/null" }).commands.some(x => x.includes("welcome")))
})

// every command of the session's binds and of the greeter, given to a stand-in for Hyprland that answers anything
test("no command given to Hyprland begins with [", { skip: !lua }, t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-autostart-binds-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, "greeter"))
  for (const f of ["default/greeter/system/hyprland.lua", "default/hypr/gpu.lua"]) copyFileSync(join(repo, f), join(dir, "greeter", basename(f)))
  writeFileSync(join(dir, "greeter/machine.lua"), "")
  const code = `local any = {}
setmetatable(any, { __index = function() return any end, __call = function() return any end })
local function exec(c) io.write(c, "\0"); return any end
hl = setmetatable({ exec_cmd = exec, dsp = setmetatable({ exec_cmd = exec }, getmetatable(any)),
  on = function(what, f) if what == "hyprland.start" then f() end; return any end,
  define_submap = function(_, a, b) (b or a)() end }, getmetatable(any))
nagi_path = os.getenv("NAGI_PATH")
dofile(arg[1])`
  writeFileSync(join(dir, "run.lua"), code)
  for (const [file, least] of [[join(repo, "default/hypr/bindings.lua"), 20], [join(repo, "default/hypr/fallback.lua"), 1], [join(dir, "greeter/hyprland.lua"), 1]]) {
    const r = spawnSync(lua, [join(dir, "run.lua"), file], { env: { PATH: "/usr/bin", HOME: dir, NAGI_PATH: repo }, encoding: "utf8" })
    assert.equal(r.status, 0, file + "\n" + r.stderr)
    const commands = r.stdout.split("\0").slice(0, -1)
    assert.ok(commands.length >= least, file + ": " + commands.length)
    commands.forEach(handed)
  }
  // and the ones written out where no test runs them
  const sources = ["default", "dev", "shell", "applets", "bin"].flatMap(d => readdirSync(join(repo, d), { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && (/\.(lua|qml|js|mjs|sh)$/.test(f.name) || /^nagi/.test(f.name))).map(f => join(f.parentPath, f.name)))
  const bad = sources.filter(f => /exec_cmd\(\s*\\?["'`]\s*\[/.test(readFileSync(f, "utf8")))
  assert.deepEqual(bad, [])
})
