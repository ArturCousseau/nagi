// The user's own themes (task 47c): `nagi theme`, the rule of shell/js/themes.js, and that
// Hyprland (look.lua) and the greeter come to the same theme. Temporary folders only.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const tokens = id => JSON.parse(readFileSync(join(repo, "themes", id, "theme.json"), "utf8"))

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-theme-user-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: dir, NAGI_HYPR: "", NAGI_NESTED: "" }
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["theme", ...args], { encoding: "utf8", env })
  const make = (id, content) => {
    mkdirSync(join(dir, "themes", id), { recursive: true })
    writeFileSync(join(dir, "themes", id, "theme.json"), typeof content === "string" ? content : JSON.stringify(content))
  }
  const choose = id => writeFileSync(join(dir, "settings.json"), JSON.stringify({ appearance: { theme: id } }))
  const resolve = id => JSON.parse(nagi("resolve", id).stdout)
  return { dir, env, nagi, make, choose, resolve }
}

test("only colors: the rest comes from the base; the name is its own", t => {
  const s = setup(t)
  s.make("green", { base: "nagi-akane", color: { bg: "#102018" } })
  const r = s.resolve("green")
  assert.equal(r.color.bg, "#102018")
  assert.equal(r.color.fg, tokens("nagi-akane").color.fg)
  assert.deepEqual(r.layout, tokens("nagi-akane").layout)
  assert.equal(r.wallpaper, tokens("nagi-akane").wallpaper)
  assert.equal(r.name, "green")
  assert.deepEqual(JSON.parse(s.nagi("list", "--json").stdout).map(t => t.value), ["nagi-akane", "nagi-akane-light", "nagi-shizuka", "nagi-shizuka-light", "green"])
})

test("a color left out follows the one it belongs to; what the user set stays", t => {
  const s = setup(t)
  const lum = c => [1, 3, 5].reduce((n, i) => n + parseInt(c.slice(-7 + i, -5 + i || undefined), 16), 0)
  s.make("paper", { color: { bg: "#e6e2d8", bgAlt: "#f1ede3", surface: "#ddd8cc", border: "#b5ae9e", fg: "#2b2a27", off: "#777777" } })
  const c = s.resolve("paper").color
  assert.deepEqual([c.raised, c.line, c.barLine, c.label, c.item, c.off], ["#ddd8cc", "#b5ae9e", "#b5ae9e", "#2b2a27", "#2b2a27", "#777777"])
  for (const k of ["surfaceAlt", "raised", "keyTop"]) assert.ok(lum(c[k]) > 450, k + " is light: " + c[k])
  for (const k of ["fgMuted", "fgSubtle", "fgStrong", "valueTop"]) assert.ok(lum(c[k]) < 330, k + " is dark: " + c[k])
  // nothing it belongs to was set: the base's
  assert.equal(c.warning, tokens("nagi-shizuka").color.warning)
  assert.equal(c.activeText, tokens("nagi-shizuka").color.activeText)
})

test("no base: nagi-shizuka; a complete theme keeps all of its own", t => {
  const s = setup(t)
  s.make("plain", { color: {} })
  assert.equal(s.resolve("plain").color.bg, tokens("nagi-shizuka").color.bg)
  const full = tokens("nagi-akane")
  s.make("full", { ...full, name: "Full", base: "nagi-shizuka" })
  assert.deepEqual(s.resolve("full"), { ...full, name: "Full" })
})

test("broken themes take the base, say so, and never lose a color", t => {
  const s = setup(t)
  const akane = tokens("nagi-akane")
  s.make("json", '{ "base": "nagi-akane", "color": {')
  assert.equal(s.resolve("json").color.bg, akane.color.bg)
  s.make("colors", { base: "nagi-akane", color: { bg: "red", fg: 7, active: "#40c060" }, size: { bar: "big" } })
  const c = s.resolve("colors")
  assert.equal(c.color.bg, akane.color.bg)
  assert.equal(c.color.fg, akane.color.fg)
  assert.equal(c.color.active, "#40c060")
  assert.deepEqual(c.size, akane.size)
  s.make("lost", { base: "nope", color: {} })
  assert.equal(s.resolve("lost").color.bg, tokens("nagi-shizuka").color.bg)
  s.make("pic", { base: "nagi-akane", wallpaper: "gone.png" })
  assert.equal(s.resolve("pic").wallpaper, akane.wallpaper)
  s.make("out", { base: "nagi-akane", wallpaper: "../../etc/x.png" })
  assert.equal(s.resolve("out").wallpaper, akane.wallpaper)
  s.choose("deleted")
  const out = s.nagi("check").stdout
  for (const id of ["json", "colors", "lost", "pic", "out", "deleted"]) assert.match(out, new RegExp("^" + id + ": ", "m"))
  assert.equal(s.nagi("set", "json").status, 0)
})

test("a picture inside the folder is the wallpaper", t => {
  const s = setup(t)
  s.make("pic", { wallpaper: "a.png" })
  writeFileSync(join(s.dir, "themes/pic/a.png"), "")
  assert.equal(s.resolve("pic").wallpaper, join(s.dir, "themes/pic/a.png"))
  s.choose("pic")
  assert.equal(s.nagi("wallpaper").stdout.trim(), join(s.dir, "themes/pic/a.png"))
})

test("a theme of Nagi's wins over the user's of the same name, with a warning", t => {
  const s = setup(t)
  s.make("nagi-akane", { color: { bg: "#000000" } })
  const r = s.nagi("list", "--json")
  assert.equal(JSON.parse(r.stdout).filter(t => t.value === "nagi-akane").length, 1)
  assert.match(r.stderr, /nagi-akane: has the name of a theme of Nagi's/)
  assert.equal(s.resolve("nagi-akane").color.bg, tokens("nagi-akane").color.bg)
})

test("theme new: a short file that works; names refused", t => {
  const s = setup(t)
  const r = s.nagi("new", "Meu Tema", "--from", "nagi-akane", "--json")
  assert.equal(r.status, 0, r.stderr)
  const file = JSON.parse(readFileSync(JSON.parse(r.stdout).path, "utf8"))
  assert.equal(JSON.parse(r.stdout).value, "meu-tema")
  assert.deepEqual([file.name, file.base, file.color.bg], ["Meu Tema", "nagi-akane", tokens("nagi-akane").color.bg])
  assert.equal(s.nagi("check").stdout.trim(), "")
  assert.notEqual(s.nagi("new", "Meu Tema").status, 0)
  assert.notEqual(s.nagi("new", "Nagi Akane").status, 0)
  assert.notEqual(s.nagi("new", "../x", "--from", "nope").status, 0)
  assert.ok(!existsSync(join(s.dir, "x")))
  assert.match(s.nagi("set", "meu-tema").stdout, /base \(nagi-akane\)/)
})

test("Hyprland's colors are the shell's: look.lua against `nagi theme resolve`", t => {
  const s = setup(t)
  const lua = join(s.dir, "look-test.lua")
  writeFileSync(lua, `nagi_path = ${JSON.stringify(repo)}
hl = { config = function(c)
  if c.general then print(c.general.col.active_border); print(c.general.col.inactive_border) end
  if c.misc then print(c.misc.background_color) end
end, window_rule = function() end }
dofile(nagi_path .. "/default/hypr/look.lua")
`)
  s.make("mine", { base: "nagi-akane", color: { bg: "#102030", active: "#40c060", border: "nonsense" } })
  s.make("broken", '{ "base": "nagi-akane", ')
  for (const id of ["mine", "broken", "nagi-akane", "deleted"]) {
    s.choose(id)
    const r = spawnSync("lua", [lua], { encoding: "utf8", env: s.env })
    assert.equal(r.status, 0, r.stderr)
    const color = (s.resolve(id)).color
    assert.deepEqual(r.stdout.split("\n").filter(l => l.startsWith("rgb")),
      [color.active, color.border, color.bg].map(c => "rgb(" + c.slice(1) + ")"), id)
  }
})

test("the greeter takes a user theme's base, as the shell's rule says", t => {
  const s = setup(t)
  s.make("mine", { base: "nagi-akane" })
  s.make("plain", {})
  s.make("lost", { base: "nope" })
  s.make("broken", '{ "base": "nagi-akane",')
  const greeter = id => spawnSync("bash", ["-c", 'source "$1/install/greeter-files.sh"; greeter_theme_id "$2" "$3" "$1"', "x", repo, id, s.dir],
    { encoding: "utf8", env: s.env }).stdout.trim()
  for (const [id, base] of [["mine", "nagi-akane"], ["plain", "nagi-shizuka"], ["lost", "nagi-shizuka"],
    ["broken", "nagi-akane"], ["deleted", "nagi-shizuka"], ["nagi-akane", "nagi-akane"], ["", "nagi-shizuka"]]) {
    // a theme that isn't anywhere is left as written: the greeter falls back by itself
    assert.equal(greeter(id), base, id)
  }
})
