// The Nagi extension's root commands (45d2): Switch Theme, Change Wallpaper, and the power actions.
// State in temporary folders; nothing here applies a theme or runs a power action.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const Manifest = load("launcher/js/manifest.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-root-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const dir = join(repo, "shell/launcher/extensions/nagi")
const manifest = () => Manifest.parse({ id: "nagi", dir, source: "native", manifest: JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")), missing: [] })

let n = 0
function ask(req, extra = {}) {
  const w = join(temp, "w" + n++)
  for (const d of ["config", "cache", "state", "home"]) mkdirSync(join(w, d), { recursive: true })
  const r = spawnSync(join(dir, "backend.mjs"), [JSON.stringify({ context: "command", query: "", ...req })],
    { env: { ...process.env, HOME: join(w, "home"), NAGI_CONFIG_DIR: join(w, "config"), XDG_CONFIG_HOME: join(w, "config"),
             XDG_CACHE_HOME: join(w, "cache"), XDG_STATE_HOME: join(w, "state"), NAGI_STATE_DIR: join(w, "state"), ...extra }, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

test("the manifest loads with its root commands", () => {
  const r = manifest()
  assert.equal(r.error || "", "")
  assert.equal((r.warnings || []).length, 0)
  const root = r.ext.commands.filter(c => !c.hidden).map(c => c.name)
  for (const name of ["Nagi Menu", "Switch Theme", "Change Wallpaper"]) assert.ok(root.includes(name), name)
})

test("Switch Theme lists the themes of `nagi theme list`; ↵ applies one; the one in use has the square", () => {
  const items = ask({ command: "theme" }).items
  const ids = readdirSync(join(repo, "themes")).filter(d => !d.startsWith("_"))
  assert.deepEqual(items.map(i => i.id).sort(), ids.sort())
  const current = items.filter(i => i.accessories.some(a => a.text === "■"))
  assert.equal(current.length, 1)
  for (const it of items) assert.deepEqual(plain(it.actions[0]).argv, ["nagi", "theme", "set", it.id])
})

test("Change Wallpaper: Use Theme Default first, then Nagi's pictures, never the reference one", () => {
  const items = ask({ command: "wallpaper" }).items
  assert.equal(items[0].title, "Use Theme Default")
  assert.deepEqual(plain(items[0].actions[0]).argv, ["nagi", "theme", "wallpaper", "default"])
  assert.ok(items.length > 5)
  for (const it of items.slice(1)) {
    assert.deepEqual(plain(it.actions[0]).argv.slice(0, 3), ["nagi", "theme", "wallpaper"])
    assert.ok(it.id.startsWith(join(repo, "default/wallpapers")), it.id)
  }
  assert.equal(items.filter(i => i.accessories.length).length >= 1, true, "the one in use is marked")
})

test("the power commands are root commands that do what the power menu does (never run here)", async () => {
  const cmds = manifest().ext.commands
  const power = Object.fromEntries(cmds.filter(c => c.mode === "action").map(c => [c.id, c.name]))
  assert.deepEqual(power, { lock: "Lock", suspend: "Suspend", restart: "Restart", shutdown: "Shut Down", logout: "Log Out", "clear-recent": "Clear Recent", "reset-position": "Reset Position", about: "About Nagi" })
  const { ACTIONS } = await import(join(dir, "backend.mjs"))
  // Dialogs.qml: Lock and Suspend at once (`nagi system <id>`), the rest through `nagi power confirm` (its dialog asks first)
  assert.deepEqual(plain(ACTIONS), { lock: ["system", "lock"], suspend: ["system", "suspend"], restart: ["power", "confirm", "reboot"],
    shutdown: ["power", "confirm", "poweroff"], logout: ["power", "confirm", "logout"], about: ["about"],
    "clear-recent": ["launcher", "recent", "clear"], "reset-position": ["launcher", "reset-position"] })
  const dialogs = readFileSync(join(repo, "shell/dialogs/Dialogs.qml"), "utf8")
  assert.match(dialogs, /id === "lock" \|\| id === "suspend"\) root\.run\(\["system", id\]\)/)
  for (const verb of ["reboot", "poweroff", "logout"]) assert.match(dialogs, new RegExp("\\b" + verb + ":"))
})

test("Reset Position is found by what it does, keeps the launcher open and isn't kept in Recent", () => {
  const c = manifest().ext.commands.find(x => x.id === "reset-position")
  assert.deepEqual(plain([c.subtitle, c.mode, c.recent, c.keepOpen, c.confirm]), ["Nagi", "action", false, true, null])
  assert.deepEqual(plain(c.keywords), ["center", "centre", "window", "move", "launcher"])
  assert.deepEqual(plain(manifest().ext.commands.filter(x => x.keepOpen).map(x => x.id)), ["reset-position"])
})

test("the System category is gone from the menu (power is SUPER+ESC and these root commands)", () => {
  const menu = JSON.parse(readFileSync(join(repo, "default/nagi/menu.json"), "utf8")).items
  assert.ok(!JSON.stringify(menu).includes("system."))
  assert.deepEqual(menu.map(m => m.id), ["capture", "settings", "install", "remove", "update", "toggle"])
})

test("the Nagi Menu command's icon is the 凪 mark, not the gear (45d2)", () => {
  const Items = load("launcher/js/items.js")
  const cmd = manifest().ext.commands.find(c => c.id === "nagi")
  assert.deepEqual(plain(Items.icon(cmd.icon)), { kind: "mark", name: "凪", tint: "neutral" })
  assert.deepEqual(plain(Items.icon("mark:ab")), { kind: "glyph", name: "apps", tint: "neutral" })
  assert.deepEqual(plain(Items.icon("gear", "blue")), { kind: "glyph", name: "gear", tint: "blue" })
})
