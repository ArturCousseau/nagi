// 53a: danger apart from the accent, a theme's accents, light and dark, the windows' tokens
// (shell/js/themes.js, `nagi theme accent|new|check`, default/hypr/look.lua). Temporary folders
// only; the test light themes are the ones of tests/visual/themes.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const tokens = id => JSON.parse(readFileSync(join(repo, "themes", id, "theme.json"), "utf8"))
const T = vm.createContext({})
vm.runInContext(readFileSync(join(repo, "shell/js/themes.js"), "utf8"), T)
const plain = v => JSON.parse(JSON.stringify(v))

const ACCENTS = [{ id: "red", name: "Red", active: "#db4b4b" }, { id: "blue", name: "Blue", active: "#7aa2f7", activeText: "#88aaff", activeFg: "#101010" }]

function setup(t, appearance) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-accent-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const settings = join(dir, "settings.json")
  const choose = a => writeFileSync(settings, JSON.stringify({ appearance: a }))
  if (appearance) choose(appearance)
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: dir, NAGI_HYPR: "", NAGI_NESTED: "" }
  const nagi = (...a) => spawnSync(join(repo, "bin/nagi"), ["theme", ...a], { encoding: "utf8", env })
  const make = (id, content) => {
    mkdirSync(join(dir, "themes", id), { recursive: true })
    writeFileSync(join(dir, "themes", id, "theme.json"), typeof content === "string" ? content : JSON.stringify(content))
  }
  // what look.lua gives Hyprland, with `root` as the repo
  const look = (root = repo) => {
    const lua = join(dir, "look-test.lua")
    writeFileSync(lua, `nagi_path = ${JSON.stringify(root)}
local function show(at, t) for k, v in pairs(t) do if type(v) == "table" then show(at .. k .. ".", v) else print("=" .. at .. k .. "=" .. tostring(v)) end end end
hl = { config = function(c) show("", c) end, window_rule = function() end }
dofile(${JSON.stringify(repo + "/default/hypr/look.lua")})
`)
    const r = spawnSync("lua", [lua], { encoding: "utf8", env })
    assert.equal(r.status, 0, r.stderr)
    return Object.fromEntries(r.stdout.split("\n").filter(l => l.startsWith("=")).map(l => l.slice(1).split("=")))
  }
  return { dir, env, nagi, make, choose, look, saved: () => JSON.parse(readFileSync(settings, "utf8")).appearance,
    resolve: id => JSON.parse(nagi("resolve", id).stdout) }
}

test("Nagi's two: danger is what active was, dark, one accent, the windows as they were", t => {
  for (const id of ["nagi-shizuka", "nagi-akane"]) {
    const { color, scheme, window, accents, lock } = tokens(id)
    assert.deepEqual([color.danger, color.dangerText, color.dangerFg], [color.active, color.activeText, color.activeFg], id)
    assert.deepEqual([color.backdrop, scheme, accents, lock.veil], [color.scrim, "dark", undefined, 0])
    assert.deepEqual(window, { border: 1, radius: 0, gapsIn: 4, gapsOut: 8, opacity: 1, inactiveOpacity: 1, blur: 0 })
    const s = setup(t, { theme: id })
    const l = s.look()
    assert.deepEqual([l["general.border_size"], l["decoration.rounding"], l["general.gaps_in"], l["general.gaps_out"], l["decoration.active_opacity"],
      l["decoration.inactive_opacity"], l["decoration.fullscreen_opacity"], l["decoration.blur.enabled"]], ["1", "0", "4", "8", "1", "1", "1", "false"])
    assert.deepEqual(s.resolve(id), tokens(id), "the file as it is")
    assert.equal(s.nagi("accent", "list", "--json").stdout.trim(), "[]")
    assert.equal(s.nagi("accent", "get").stdout.trim(), "")
    assert.match(s.nagi("accent", "set", "blue").stderr, /offers no accents/)
  }
})

test("a theme that only changes active keeps the base's danger", t => {
  const s = setup(t)
  s.make("blue", { base: "nagi-akane", color: { active: "#7aa2f7" } })
  const c = s.resolve("blue").color, base = tokens("nagi-akane").color
  assert.deepEqual([c.active, c.activeText], ["#7aa2f7", "#7aa2f7"])
  assert.deepEqual([c.danger, c.dangerText, c.dangerFg], [base.danger, base.dangerText, base.dangerFg])
  s.make("own", { color: { danger: "#ff0000" } })
  assert.equal(s.resolve("own").color.dangerText, "#ff0000")
})

test("accents: listed, set, kept for each theme; one that is gone: the default, with a warning", t => {
  const s = setup(t, { theme: "mine", surfaceBorders: false })
  s.make("mine", { accents: ACCENTS })
  s.make("other", { accents: ACCENTS })
  assert.deepEqual(JSON.parse(s.nagi("accent", "list", "--json").stdout).map(a => [a.value, a.label, a.current]), [["red", "Red", true], ["blue", "Blue", false]])
  assert.equal(s.nagi("accent", "set", "blue").status, 0)
  assert.deepEqual(s.saved(), { theme: "mine", surfaceBorders: false, accents: { mine: "blue" } })
  assert.equal(s.nagi("accent", "get").stdout.trim(), "blue")
  const c = s.resolve("mine").color
  assert.deepEqual([c.active, c.activeText, c.activeFg, c.selection, c.danger], ["#7aa2f7", "#88aaff", "#101010", "#7aa2f7", "#db4b4b"])
  assert.equal(s.look()["general.col.active_border"], "rgb(7aa2f7)")
  s.nagi("set", "other")
  assert.equal(s.nagi("accent", "get").stdout.trim(), "red")
  assert.equal(s.look()["general.col.active_border"], "rgb(db4b4b)")
  assert.equal(s.nagi("accent", "set", "nope").status, 1)
  s.choose({ theme: "mine", accents: { mine: "gone" } })
  const g = s.nagi("accent", "get")
  assert.equal(g.stdout.trim(), "red")
  assert.match(g.stderr, /has no accent "gone"/)
  assert.match(s.nagi("check").stdout, /^mine: has no accent "gone": red is used$/m)
  assert.equal(s.look()["general.col.active_border"], "rgb(db4b4b)")
})

test("accents of a theme of Nagi's: look.lua reads the choice by itself, as the shell's rule", t => {
  const s = setup(t)
  const root = join(s.dir, "repo")
  mkdirSync(join(root, "themes/neutral"), { recursive: true })
  mkdirSync(join(root, "themes/nagi-shizuka"), { recursive: true })
  writeFileSync(join(root, "themes/nagi-shizuka/theme.json"), JSON.stringify(tokens("nagi-shizuka")))
  const neutral = { ...tokens("nagi-shizuka"), accents: ACCENTS, window: { ...tokens("nagi-shizuka").window, radius: 10, gapsOut: 14, inactiveOpacity: 0.9, blur: 6 } }
  writeFileSync(join(root, "themes/neutral/theme.json"), JSON.stringify(neutral, null, 2))
  for (const [choice, want] of [[undefined, "red"], ["blue", "blue"], ["gone", "red"]]) {
    // a theme's name in `accents` that reads like a key
    s.choose({ accents: { theme: "blue", neutral: choice }, theme: "neutral" })
    const l = s.look(root)
    assert.equal(l["general.col.active_border"], "rgb(" + ACCENTS.find(a => a.id === want).active.slice(1) + ")", choice)
    assert.equal(T.accented(neutral, choice || "").id, want)
    assert.deepEqual([l["decoration.rounding"], l["general.gaps_out"], l["decoration.inactive_opacity"], l["decoration.blur.enabled"], l["decoration.blur.size"]],
      ["10", "14", "0.9", "true", "6"])
  }
})

test("a list over a base: the user's replaces it; an active of its own drops it; bad entries go", () => {
  const base = { ...tokens("nagi-shizuka"), accents: ACCENTS }
  assert.equal(T.combine(base, { color: { bg: "#111111" } }, "x", "").tokens.accents.length, 2)
  const own = T.combine(base, { color: { active: "#00ff00" } }, "x", "").tokens
  assert.equal(own.accents, undefined)
  assert.equal(T.accented(own, "blue").tokens.color.active, "#00ff00")
  const bad = T.combine(base, { accents: [{ id: "a", active: "red" }, 7, { id: "../x", active: "#111111" }, { id: "b", active: "#222222" }, { id: "b", active: "#333333" }] }, "x", "")
  assert.deepEqual(plain(bad.tokens.accents.map(a => [a.id, a.name])), [["b", "b"]])
  assert.equal(bad.problems.length, 4)
  assert.match(bad.problems[0], /accents 1 \(a\): active is not a color/)
  assert.match(T.combine(base, { accents: "blue" }, "x", "").problems[0], /accents is not a list/)
  assert.equal(T.combine(base, null, "x", "").tokens.accents.length, 2, "a broken file: all of the base's")
})

test("light: said by the theme, else the base's; what it leaves out reads on its background", t => {
  const s = setup(t)
  cpSync(join(repo, "tests/visual/themes"), join(s.dir, "themes"), { recursive: true })
  for (const id of ["test-light", "test-light-akane"]) for (const accent of ["stamp", "blue", "grey"]) {
    s.choose({ theme: id, accents: { [id]: accent } })
    const r = s.resolve(id), c = r.color
    assert.equal(r.scheme, "light")
    for (const on of ["bg", "bgAlt", "surface"]) {
      for (const text of ["fg", "fgMuted", "fgSubtle", "fgStrong", "item", "label", "off", "valueTop", "valueBottom", "activeText", "dangerText", "warning", "charging"])
        assert.ok(T.contrast(c[text], c[on]) >= 4.5, `${id}: ${text} ${c[text]} on ${on} ${c[on]}: ${T.contrast(c[text], c[on])}`)
      for (const tint of Object.keys(c).filter(k => k.startsWith("tint"))) assert.ok(T.contrast(c[tint], c[on]) >= 3, tint)
    }
    for (const [fg, fill] of [["activeFg", "active"], ["dangerFg", "danger"]]) assert.ok(T.contrast(c[fg], c[fill]) >= 3, fg)
    // what lies on the dark scrim stays light; the overview's cover is the background
    for (const text of ["scrimText", "scrimHint"]) for (const part of [r.alttab.scrimOpacity, r.capture.dimOpacity])
      assert.ok(T.contrast(c[text], T.mix("#ffffff", c.scrim, part)) >= 4.5, `${id}: ${text} on the scrim over a white window`)
    assert.equal(c.backdrop, c.bg)
    // the text over the worst picture there can be
    const over = T.mix("#000000", c.bg, r.lock.veil)
    assert.ok(T.contrast(c.fg, over) >= 4.5, "over a black picture: " + T.contrast(c.fg, over))
  }
  s.make("odd", { scheme: "sepia" })
  assert.equal(s.resolve("odd").scheme, "dark")
  assert.match(s.nagi("check").stdout, /^odd: scheme "sepia" is not "dark" or "light"$/m)
})

test("windows: out of range, not whole, unknown or of another kind: the base's, said by check", t => {
  const s = setup(t, { theme: "w" })
  s.make("w", { window: { border: 3, radius: 99, gapsIn: 2.5, gapsOut: -1, opacity: "x", inactiveOpacity: 0.85, blur: 5, corner: 1 } })
  assert.deepEqual(s.resolve("w").window, { border: 3, radius: 0, gapsIn: 4, gapsOut: 8, opacity: 1, inactiveOpacity: 0.85, blur: 5 })
  const said = s.nagi("check").stdout
  for (const k of ["radius 99 is outside 0 to 30", "gapsIn 2.5 is not a whole number", "gapsOut -1 is outside", "opacity is a string", "corner is not a token"])
    assert.ok(said.includes("w: window." + k), k + "\n" + said)
  const l = s.look()
  assert.deepEqual([l["general.border_size"], l["decoration.inactive_opacity"], l["decoration.blur.enabled"], l["decoration.fullscreen_opacity"]], ["3", "0.85", "true", "1"])
  // broken, gone, an unknown base: Nagi's own, never nothing
  s.make("w", '{ "window": { "radius": 12')
  assert.equal(s.look()["decoration.rounding"], "0")
  s.choose({ theme: "gone" })
  assert.equal(s.look()["general.gaps_out"], "8")
  s.make("lost", { base: "nope", window: { radius: 12 } })
  s.choose({ theme: "lost" })
  assert.equal(s.look()["decoration.rounding"], "12")
})

test("check: low contrast and a scheme that isn't what the background looks like are warnings", t => {
  const s = setup(t)
  s.make("pale", { color: { bg: "#f0f0f0", bgAlt: "#ffffff", surface: "#e0e0e0", fg: "#999999" } })
  const list = JSON.parse(s.nagi("check", "--json").stdout)
  assert.ok(list.length > 0 && list.every(p => p.level === "warning"))
  assert.ok(list.some(p => /color\.fg on color\.bg is hard to read \(2\.\d:1, 4\.5 is the least\)/.test(p.text)))
  assert.ok(list.some(p => /looks light, but scheme is "dark"/.test(p.text)))
  assert.match(s.nagi("check").stdout, /^pale: warning: /m)
  assert.equal(s.nagi("set", "pale").status, 0)
})

test("new: short, valid, and it shows the active color, the scheme and the windows", t => {
  const s = setup(t)
  cpSync(join(repo, "tests/visual/themes/test-light"), join(s.dir, "themes/test-light"), { recursive: true })
  for (const from of ["nagi-shizuka", "nagi-akane", "test-light"]) {
    const file = readFileSync(JSON.parse(s.nagi("new", "From " + from, "--from", from, "--json").stdout).path, "utf8")
    const theme = JSON.parse(file)
    assert.ok(file.split("\n").length < 60, "short")
    assert.ok(theme.color.active && theme.scheme && theme.window)
    assert.equal(theme.scheme, from === "test-light" ? "light" : "dark")
    assert.deepEqual(theme.window, tokens("nagi-shizuka").window)
    assert.equal(theme.accents?.length, from === "test-light" ? 3 : undefined)
  }
  assert.equal(s.nagi("check").stdout.trim(), "")
})

test("a theme made from a base leaves the base as it was (the shell keeps it: light → dark)", () => {
  for (const id of ["nagi-shizuka", "nagi-akane"]) {
    const base = tokens(id)
    for (const own of [{ scheme: "light" }, { scheme: "light", color: { bg: "#eeeeee", fg: "#222222" } }, { window: { radius: 99 }, lock: { veil: 3 } }, null])
      T.combine(base, own, "x", "")
    assert.deepEqual(base, tokens(id))
  }
})
