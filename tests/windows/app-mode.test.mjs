import "../env-guard.mjs"
// Floating or tiling per app: the pure rules (shell/services/js/appmodes.js) and `nagi app
// mode` with temporary config and data folders and a hyprctl of its own, never the session's.
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const root = fileURLToPath(new URL("../..", import.meta.url))
const M = vm.createContext({})
vm.runInContext(readFileSync(join(root, "shell/services/js/appmodes.js"), "utf8"), M)
const plain = v => JSON.parse(JSON.stringify(v))

test("the choice: toggling back to the app's normal is auto", () => {
  const tui = "org.nagi.tui.float.btop"
  assert.deepEqual(plain(M.toggle(null, "Foo")), { target: "float", title: "Always Float", notice: "Opens floating" })
  assert.equal(M.toggle({ mode: "float" }, "Foo").target, "auto")
  assert.equal(M.toggle({ mode: "tile" }, "Foo").target, "float")
  assert.deepEqual([M.toggle(null, tui).target, M.toggle(null, tui).title], ["tile", "Always Tile"])
  assert.equal(M.toggle({ mode: "tile" }, tui).target, "auto")
  assert.equal(M.offered("btop", true, ""), false)
  assert.equal(M.offered("nagi-settings", false, "nagi-settings"), false)
  assert.equal(M.offered("yazi", false, "org.nagi.tui.float.yazi"), true)
})

test("the file: short and long form, unknown modes left out, broken said", () => {
  const d = M.parse('{"apps":{"a":"float","b":{"mode":"tile","classes":["B"]},"c":"banana","d":{"mode":"float","size":"big"}}}')
  assert.deepEqual(Object.keys(d.apps).sort(), ["a", "b", "d"])
  assert.equal(d.problems.length, 2)
  assert.equal(M.parse("{ nope").broken, true)
  assert.equal(M.parse("[]").broken, true)
  assert.equal(M.parse("").broken, false)
})

test("the rules: whole class, escaped, dialogs out, nothing becomes code", () => {
  const odd = 'a.b "c" ]]) os.exit() --\\'
  const lua = M.lua([{ mode: "float", size: "", classes: [odd] }, { mode: "tile", size: "", classes: ["x", "X"] }], "f\n.json")
  assert.ok(lua.includes("float = false"))
  // the size the app asks for, between 360×240 and the monitor less 80×120
  assert.ok(lua.includes('"max(min(window_w,monitor_w-80),360)", "max(min(window_h,monitor_h-120),240)"'), lua)
  assert.ok(lua.includes("(?i)^(x)$"), lua)
  assert.equal(lua.split("\n").filter(l => l.startsWith("rule(")).length, 3)
  // the class is inside one Lua string: what runs is three calls and nothing else
  const calls = spawnSync("lua", ["-e", `local n=0 hl={window_rule=function(t) n=n+1 end} os.exit=function() error("ran") end load(io.read("a"))() print(n)`], { input: lua, encoding: "utf8" })
  assert.equal(calls.stdout.trim(), "3", calls.stderr)
})

function world() {
  const dir = mkdtempSync(join(tmpdir(), "nagi-app-mode-"))
  const apps = join(dir, "data/applications")
  const bin = join(dir, "bin")
  mkdirSync(apps, { recursive: true })
  mkdirSync(bin)
  writeFileSync(join(bin, "hyprctl"), `#!/bin/sh
echo "$*" >>"${dir}/calls"
case $1 in
  clients) cat "${dir}/clients.json" 2>/dev/null || echo '[]' ;;
  activewindow) cat "${dir}/active.json" 2>/dev/null || echo '{}' ;;
esac
`)
  chmodSync(join(bin, "hyprctl"), 0o755)
  const entry = (id, extra = "", exec = "x") => writeFileSync(join(apps, id + ".desktop"), `[Desktop Entry]\nType=Application\nName=${id}\nExec=${exec}\n${extra}\n`)
  const env = { ...process.env, PATH: bin + ":" + process.env.PATH, NAGI_CONFIG_DIR: join(dir, "config"),
    XDG_DATA_HOME: join(dir, "data"), XDG_DATA_DIRS: join(dir, "none"), NAGI_CGROUP_PROC: join(dir, "proc") }
  delete env.NAGI_HYPR
  delete env.NAGI_NESTED
  const nagi = (args, extra = {}) => spawnSync(join(root, "bin/nagi"), ["app", ...args], { env: { ...env, ...extra }, encoding: "utf8" })
  const file = name => { const p = join(dir, "config", name); return existsSync(p) ? readFileSync(p, "utf8") : null }
  const choices = () => JSON.parse(file("app-modes.json"))
  return { dir, entry, env, nagi, file, choices, lua: () => file("hypr/app-modes.lua"), done: () => rmSync(dir, { recursive: true, force: true }) }
}

test("nagi app mode: float, tile, auto leaves nothing; refusals", () => {
  const w = world()
  w.entry("plain")
  w.entry("term", "Terminal=true")
  w.entry("nagi-settings", "StartupWMClass=nagi-settings")
  assert.equal(w.nagi(["mode", "plain", "float", "--size", "1000x700"]).status, 0)
  assert.deepEqual(w.choices(), { apps: { plain: { mode: "float", size: "1000x700" } } })
  assert.ok(w.lua().includes("monitor_w-80"))
  assert.match(w.nagi(["mode", "plain"]).stdout, /^float 1000x700\nclasses: plain\n/)
  assert.equal(w.nagi(["mode", "plain", "tile"]).status, 0)
  assert.ok(w.lua().includes("tile = true"))
  assert.equal(w.nagi(["mode", "plain", "auto"]).status, 0)
  assert.deepEqual(w.choices(), {})
  assert.ok(!w.lua().includes("rule({"))
  assert.match(w.nagi(["mode", "term", "float"]).stderr, /nagi install tui/)
  assert.match(w.nagi(["mode", "nope", "float"]).stderr, /no app/)
  assert.match(w.nagi(["mode", "nagi-settings", "tile"]).stderr, /own windows/)
  assert.equal(w.nagi(["mode", "plain", "tile", "--size", "10x10"]).status, 1)
  // no session: Hyprland is never asked nor told
  assert.equal(existsSync(join(w.dir, "calls")), false)
  w.done()
})

test("classes: StartupWMClass and id; web apps and the browser apart; a shared class", () => {
  const w = world()
  w.entry("chromium", "", "chromium %U")
  w.entry("web one", "StartupWMClass=chrome-one.example__-Default", 'nagi launch webapp "https://one.example/"')
  w.entry("foreign", "", 'chromium --app="https://two.example/x"')
  w.entry("a", "StartupWMClass=Shared")
  w.entry("b", "StartupWMClass=shared")
  w.nagi(["mode", "web one", "float"])
  w.nagi(["mode", "foreign", "tile"])
  assert.ok(w.lua().includes("chrome\\\\-one\\\\.example__\\\\-Default|web\\\\ one"), w.lua())
  assert.ok(w.lua().includes("chrome\\\\-two\\\\.example__x\\\\-Default"))
  assert.ok(!/[(|]chromium[)|]/.test(w.lua()))
  assert.match(w.nagi(["mode", "a", "float"]).stdout, /also: b/)
  assert.equal(w.choices().apps.b, "float")
  w.nagi(["mode", "b", "auto"])
  assert.equal(w.choices().apps.a, undefined)
  w.done()
})

test("open windows: changed, but not full screen, minimized, pinned or a dialog", () => {
  const w = world()
  w.entry("plain")
  const win = (address, extra) => ({ address, class: "plain", mapped: true, floating: true, fullscreen: 0, pinned: false, workspace: { name: "1" }, tags: [], ...extra })
  writeFileSync(join(w.dir, "clients.json"), JSON.stringify([win("0x1", {}), win("0x2", { fullscreen: 2 }),
    win("0x3", { workspace: { name: "special:minimized" } }), win("0x4", { tags: ["nagi-dialog"] }), win("0x5", { pinned: true })]))
  w.nagi(["mode", "plain", "tile"], { NAGI_HYPR: "1" })
  const calls = readFileSync(join(w.dir, "calls"), "utf8")
  assert.deepEqual(calls.match(/address:0x\d/g), ["address:0x1"])
  assert.ok(calls.includes("eval dofile("))
  assert.ok(!calls.includes("reload"))
  w.done()
})

test("--active: the app, its scope when the class says nothing, else the class alone", () => {
  const w = world()
  w.entry("plain")
  const active = v => writeFileSync(join(w.dir, "active.json"), JSON.stringify(v))
  active({ class: "Odd Class", pid: 42 })
  mkdirSync(join(w.dir, "proc/42"), { recursive: true })
  writeFileSync(join(w.dir, "proc/42/cgroup"), "0::/user.slice/app-Hyprland-plain-0a1b2c3d.scope\n")
  w.nagi(["mode", "--active", "float"], { NAGI_HYPR: "1" })
  assert.deepEqual(w.choices(), { apps: { plain: { mode: "float", classes: ["Odd Class"] } } })
  active({ class: "lonely", pid: 43 })
  w.nagi(["mode", "--active", "tile"], { NAGI_HYPR: "1" })
  assert.deepEqual(w.choices().classes, { lonely: "tile" })
  w.nagi(["mode", "--active", "auto"], { NAGI_HYPR: "1" })
  assert.equal(w.choices().classes, undefined)
  w.done()
})

test("a learned class, an uninstalled app, a broken file, ten choices at once", async () => {
  const w = world()
  w.entry("plain")
  w.nagi(["mode", "plain", "float"])
  w.nagi(["_learn", "plain", "Other"])
  assert.deepEqual(w.choices().apps.plain.classes, ["Other"])
  rmSync(join(w.dir, "data/applications/plain.desktop"))
  assert.match(w.nagi(["modes"]).stdout, /plain\tfloat\t-\tnot installed/)
  assert.equal(w.nagi(["mode", "plain", "auto"]).status, 0)

  writeFileSync(join(w.dir, "config/app-modes.json"), "{ nope")
  const before = w.lua()
  w.entry("x")
  assert.match(w.nagi(["mode", "x", "float"]).stderr, /fix it first/)
  assert.equal(w.lua(), before)
  assert.equal(w.nagi(["modes", "check"]).status, 1)
  writeFileSync(join(w.dir, "config/app-modes.json"), "{}")

  const { spawn } = await import("node:child_process")
  const ids = Array.from({ length: 10 }, (_, i) => "r" + i)
  ids.forEach(id => w.entry(id))
  await Promise.all(ids.map(id => new Promise(done => spawn(join(root, "bin/nagi"), ["app", "mode", id, "float"], { env: w.env, stdio: "ignore" }).on("exit", done))))
  assert.equal(Object.keys(w.choices().apps).length, 10)
  w.done()
})
