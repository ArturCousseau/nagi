// What the tests of `nagi keys` share: Nagi's defaults, a made-up Hyprland and test folders
// (never ~/.config)
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

export const repo = join(dirname(fileURLToPath(import.meta.url)), "../..")
export const registry = JSON.parse(spawnSync("lua", [join(repo, "bin/nagi-binds.lua"), repo], { encoding: "utf8" }).stdout)

export const MODS = { SHIFT: 1, CTRL: 4, ALT: 8, SUPER: 64 }
// `hyprctl binds -j` as the base config (plus `extra`) would answer
export function live(extra = [], without = []) {
  return registry.filter(b => b.keys && !without.includes(b.id)).map(b => {
    const parts = b.keys.split(" + "), key = parts.pop()
    const code = /^code:(\d+)$/.exec(key)
    return { modmask: parts.reduce((m, p) => m | MODS[p], 0), key: code ? "" : key, keycode: code ? +code[1] : 0,
             description: b.description, mouse: b.mouse, submap: "" }
  }).concat(extra.map(([modmask, key, description]) => ({ modmask, key, keycode: 0, description, submap: "" })))
}

export function world(binds = live()) {
  const h = mkdtempSync(join(tmpdir(), "nagi-keys-"))
  mkdirSync(join(h, "config/hypr"), { recursive: true })
  writeFileSync(join(h, "binds.json"), JSON.stringify(binds))
  const env = Object.assign({}, process.env, { HOME: h, XDG_CONFIG_HOME: join(h, "xdg"), XDG_DATA_HOME: join(h, "data"),
    XDG_STATE_HOME: join(h, "state"), NAGI_CONFIG_DIR: join(h, "config"), NAGI_LAUNCHER_BINDS: join(h, "binds.json") })
  delete env.NAGI_HYPR
  delete env.NAGI_NESTED
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["keys", ...args], { env, encoding: "utf8" })
  return {
    h, nagi,
    file: p => join(h, "config", p),
    rows: () => Object.fromEntries(JSON.parse(nagi("list", "--json").stdout).map(r => [r.id, r])),
    lua: () => readFileSync(join(h, "config/hypr/keys.lua"), "utf8"),
    json: () => JSON.parse(readFileSync(join(h, "config/keys.json"), "utf8")),
    done: () => rmSync(h, { recursive: true, force: true })
  }
}

export const HYPER = { "launcher": "HYPR + SPACE", "nagi-menu": "HYPR + SHIFT + SPACE", "apps/apps": "HYPR + A",
  "clipboard/clipboard": "HYPR + SHIFT + V", "downloads/downloads": "HYPR + SHIFT + D", "screenshots/screenshots": "HYPR + SHIFT + S" }
export const spelt = k => k.replace("HYPR", "CTRL + ALT + SUPER")
// what Hyprland would answer after the reload that `scheme` asks for
export function reloaded(w, extra = []) {
  const keys = existsSync(w.file("keys.json")) ? w.json() : {}
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live(extra).map(b => {
    const id = (registry.find(r => r.description === b.description && r.id && r.keys) || {}).id
    if (!id || !keys[id] || !keys[id].keys) return b
    const parts = keys[id].keys.split(" + "), key = parts.pop()
    return Object.assign({}, b, { modmask: parts.reduce((m, p) => m | MODS[p], 0), key })
  })))
}

// what Hyprland gets: the config's binds run with a stand-in `hl`, as [keys, description]
export function bound(w) {
  const lua = `
    local nothing = setmetatable({}, { __index = function(t) return t end, __call = function(t) return t end })
    hl = setmetatable({ bind = function(keys, action, opts) if type(opts) == "table" and opts.description then print(keys .. "|" .. opts.description) end return nothing end,
      define_submap = function() end }, { __index = function() return nothing end })
    nagi_path = ${JSON.stringify(repo)}
    dofile(nagi_path .. "/default/hypr/bindings.lua")`
  const r = spawnSync("lua", ["-e", lua], { env: Object.assign({}, process.env, { NAGI_CONFIG_DIR: w.file("") }), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim().split("\n").filter(l => l.includes("|")).map(l => l.split("|"))
}
export const on = (w, keys) => bound(w).filter(b => b[0] === keys).map(b => b[1])
export const install = w => cpSync(join(repo, "tests/launcher/extensions/t-list"), w.file("launcher/extensions/t-list"), { recursive: true })
export const OLD = { shortcuts: { "apps/apps": "HYPR + A", "emoji/emoji": "HYPR + SHIFT + E", "downloads/downloads": "", "t-list": "SUPER + SHIFT + I", "clipboard": "SUPER + V" },
  shortcutsOff: { "screenshots/screenshots": true }, aliases: { "apps/apps": "a" }, recent: { count: 2 } }
