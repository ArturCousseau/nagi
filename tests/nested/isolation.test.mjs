// The nested session never writes to the user's own folders (49d; in 48b a test there nearly replaced
// a real shortcut). `nagi-dev nested run` here for real, against a stand-in for the running session (a
// sleeping process with its command line, no compositor), with a made-up home as the user's.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "")
const dev = join(repo, "dev/bin/nagi-dev")
const HOMES = { XDG_CONFIG_HOME: ".config", XDG_DATA_HOME: ".local/share", XDG_STATE_HOME: ".local/state", XDG_CACHE_HOME: ".cache" }

const tree = (dir, base = "") => readdirSync(join(dir, base)).sort().flatMap(n => {
  const f = join(base, n), s = lstatSync(join(dir, f))
  return s.isDirectory() ? [f + "/", ...tree(dir, f)] : [f + " " + s.mtimeMs + " " + (s.isSymbolicLink() ? readlinkSync(join(dir, f)) : readFileSync(join(dir, f), "utf8"))]
})

function session(t, { fake = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-iso-"))
  const home = join(dir, "home"), run = join(dir, "run"), nested = join(run, "nagi-dev/nested")
  for (const d of [...Object.values(HOMES).map(h => join(home, h)), join(home, ".local/share/applications"), join(home, ".local/share/icons"), nested, join(nested, "monitord")])
    mkdirSync(d, { recursive: true })
  // the shortcut the test installs, already there in the real folder
  writeFileSync(join(home, ".local/share/applications/nagi-tui-btop.desktop"), "[Desktop Entry]\nType=Application\nName=Mine\nExec=btop --mine\n")
  const config = join(nested, "monitord/hyprland.lua")
  const sleeper = spawn("bash", ["-c", 'exec -a "$0" sleep 120', "dbus-run-session -- Hyprland -c " + config], { stdio: "ignore" })
  t.after(() => { sleeper.kill(); rmSync(dir, { recursive: true, force: true }) })
  writeFileSync(join(nested, "session.pid"), sleeper.pid + "\n")
  writeFileSync(join(nested, "env"), "WAYLAND_DISPLAY=wayland-none\nHYPRLAND_INSTANCE_SIGNATURE=none\nDBUS_SESSION_BUS_ADDRESS=unix:path=/nonexistent\nHYPRLAND_PID=1\n")
  if (fake) writeFileSync(join(nested, "fake-system.on"), "")
  const answers = join(dir, "answers.json"), bin = join(dir, "bin")
  mkdirSync(bin)
  writeFileSync(join(bin, "btop"), "#!/bin/sh\n", { mode: 0o755 })
  // the user's session as it is: its own XDG_* point at the real folders
  const env = { PATH: bin + ":" + process.env.PATH, HOME: home, XDG_RUNTIME_DIR: run, NAGI_FAKE_ANSWERS: answers, LANG: "C.UTF-8",
    ...Object.fromEntries(Object.entries(HOMES).map(([k, v]) => [k, join(home, v)])) }
  const nd = (args, given = []) => {
    writeFileSync(answers, JSON.stringify(given))
    return spawnSync(dev, ["nested", ...args], { encoding: "utf8", input: "", env, timeout: 30000 })
  }
  for (let i = 0; i < 50 && !readFileSync(`/proc/${sleeper.pid}/cmdline`, "utf8").startsWith("dbus-run"); i++) spawnSync("sleep", ["0.05"])
  return { dir, home, nested, nd }
}

test("every XDG folder inside is the nested session's own, with the fake system or without", t => {
  for (const fake of [true, false]) {
    const s = session(t, { fake })
    const r = s.nd(["run", "env"])
    assert.equal(r.status, 0, r.stderr)
    const env = Object.fromEntries(r.stdout.split("\n").map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]))
    for (const k of [...Object.keys(HOMES), "NAGI_CONFIG_DIR", "NAGI_STATE_DIR", "NAGI_TRASH_DIR", "NAGI_DOWNLOADS_DIR", "NAGI_CAPTURES_DIR"])
      assert.ok(env[k].startsWith(s.nested + "/"), k + "=" + env[k])
    // the icons come in by a folder programs only read
    assert.ok(env.XDG_DATA_DIRS.split(":").includes(join(s.nested, "host-data")))
    assert.ok(!env.XDG_DATA_DIRS.split(":").includes(join(s.home, ".local/share")))
  }
  // what starts Hyprland and its shell gets the same list
  assert.match(readFileSync(dev, "utf8"), /mapfile -d '' folders < <\(nested_folders_env\)\n[\s\S]{0,400}"\$\{folders\[@\]\}"[\s\S]{0,700}dbus-run-session -- Hyprland/)
})

test("installing and removing a TUI inside touches nothing of the user's", t => {
  const s = session(t), before = tree(s.home), entry = join(s.nested, "xdg/data/applications/nagi-tui-btop.desktop")
  let r = s.nd(["run", "nagi", "install", "tui", "btop", "btop"], ["Float", ""])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.ok(existsSync(entry), "installed inside: " + r.stdout + tree(join(s.nested, "xdg")).join("\n"))
  assert.deepEqual(tree(s.home), before)
  r = s.nd(["run", "nagi", "remove", "tui", "nagi-tui-btop"], ["yes"])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.ok(!existsSync(entry))
  assert.deepEqual(tree(s.home), before)
})
