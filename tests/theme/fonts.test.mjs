// A user theme's fonts, level bars and lock picture (task 53b): what `nagi theme` makes of them
// and what `check` says. Temporary folders only; the font files are copies of Nagi's own.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const tokens = id => JSON.parse(readFileSync(join(repo, "themes", id, "theme.json"), "utf8"))
const nagiFont = f => join(repo, "shell/fonts", f)
const MEDIUM = nagiFont("shippori-mincho/ShipporiMincho-Medium.ttf")
const BOLD = nagiFont("shippori-mincho/ShipporiMincho-Bold.ttf")
const MONO = nagiFont("jetbrains-mono/JetBrainsMono-Regular.ttf")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-theme-fonts-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: dir, NAGI_HYPR: "", NAGI_NESTED: "" }
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["theme", ...args], { encoding: "utf8", env })
  const folder = join(dir, "themes/mine")
  mkdirSync(join(folder, "fonts"), { recursive: true })
  const make = content => writeFileSync(join(folder, "theme.json"), JSON.stringify(content))
  const resolve = () => JSON.parse(nagi("resolve", "mine").stdout)
  const errors = () => JSON.parse(nagi("check", "--json").stdout).filter(p => p.id === "mine" && p.level === "error").map(p => p.text)
  return { dir, folder, nagi, make, resolve, errors }
}

test("a role takes a font of Nagi's by its name, whatever the case; the others stay the base's", t => {
  const s = setup(t)
  s.make({ font: { text: "jetbrains mono" } })
  assert.deepEqual(s.resolve().font, { ...tokens("nagi-shizuka").font, text: "JetBrains Mono" })
  assert.deepEqual(s.errors(), [])
})

test("files of the folder: one, or a family's weights", t => {
  const s = setup(t)
  copyFileSync(MEDIUM, join(s.folder, "fonts/m.ttf"))
  copyFileSync(BOLD, join(s.folder, "fonts/b.ttf"))
  copyFileSync(MONO, join(s.folder, "mono.ttf"))
  s.make({ font: { text: ["fonts/m.ttf", "fonts/b.ttf"], display: "mono.ttf", displayWeight: 400 } })
  const f = s.resolve().font
  assert.deepEqual([f.text, f.display, f.displayWeight], ["Shippori Mincho", "JetBrains Mono", 400])
  assert.deepEqual(s.errors(), [])
})

test("a font that isn't there, doesn't open or lies outside: the base's, and check says which", t => {
  const s = setup(t)
  writeFileSync(join(s.folder, "bad.ttf"), "not a font")
  symlinkSync(MEDIUM, join(s.folder, "link.ttf"))
  const base = tokens("nagi-shizuka").font
  for (const [value, says] of [
    ["No Such Font 53b", /"No Such Font 53b" is not installed/], ["gone.ttf", /no such file.*gone\.ttf/], ["bad.ttf", /bad\.ttf is not a font that opens/],
    ["link.ttf", /link\.ttf is a link that leads out/], ["../x.ttf", /x\.ttf is outside/], [MEDIUM, /is outside the theme's folder/],
    ["a.woff2/", /not a font's name or a ttf \/ otf file/], [7, /not a font's name/], [[], /empty list/], [["fonts/"], /not a font's name/]
  ]) {
    s.make({ font: { text: value } })
    assert.deepEqual(s.resolve().font, base, JSON.stringify(value))
    const e = s.errors()
    assert.equal(e.length, 1, JSON.stringify([value, e]))
    assert.match(e[0], says)
    assert.match(e[0], /^font\.text/)
  }
})

test("one file of a list that fails leaves the others; another family's is left out", t => {
  const s = setup(t)
  copyFileSync(MEDIUM, join(s.folder, "m.ttf"))
  copyFileSync(MONO, join(s.folder, "mono.ttf"))
  s.make({ font: { display: ["gone.ttf", "m.ttf", "mono.ttf"] } })
  assert.equal(s.resolve().font.display, "Shippori Mincho")
  assert.equal(s.errors().length, 2)
})

test("the theme's folder may be a link itself (a dotfiles repo)", t => {
  const s = setup(t)
  const real = join(s.dir, "elsewhere")
  mkdirSync(real)
  copyFileSync(MONO, join(real, "mono.ttf"))
  writeFileSync(join(real, "theme.json"), JSON.stringify({ font: { text: "mono.ttf" } }))
  symlinkSync(real, join(s.dir, "themes/linked"))
  assert.equal(JSON.parse(s.nagi("resolve", "linked").stdout).font.text, "JetBrains Mono")
})

test("weights, the bar's style and its sizes have limits", t => {
  const s = setup(t)
  const base = tokens("nagi-akane")
  assert.equal(base.meter.style, "blocks")
  assert.equal(tokens("nagi-shizuka").meter.style, "blocks")
  s.make({ base: "nagi-akane", font: { textWeight: 1000, displayWeight: 450.5, renderType: "gl" }, meter: { style: "wave", height: 0, radius: 13, knob: 14.5, knobRadius: 4, hit: 60, glow: 1 } })
  const r = s.resolve()
  assert.deepEqual(r.font, base.font)
  assert.deepEqual(r.meter, { ...base.meter, knobRadius: 4 })
  const e = s.errors().join("\n")
  for (const at of ["font.textWeight", "font.displayWeight", "font.renderType", "meter.style", "meter.height", "meter.radius", "meter.knob ", "meter.hit", "meter.glow"]) assert.ok(e.includes(at), at)
  for (const style of ["bar", "slider", "blocks"]) {
    s.make({ meter: { style, height: 4 } })
    assert.deepEqual([s.resolve().meter.style, s.resolve().meter.height], [style, 4])
    assert.deepEqual(s.errors(), [])
  }
})

test("lock.wallpaper: a name of Nagi's or a picture of the folder; missing: the base's", t => {
  const s = setup(t)
  writeFileSync(join(s.folder, "lock.png"), "")
  const at = value => {
    s.make({ base: "nagi-akane", lock: { wallpaper: value, veil: 0.4 } })
    assert.equal(s.resolve().lock.veil, 0.4)
    return s.resolve().lock.wallpaper
  }
  const base = tokens("nagi-akane").lock.wallpaper
  assert.equal(at("lock.png"), join(s.folder, "lock.png"))
  assert.equal(at(""), "")
  assert.deepEqual(s.errors(), [])
  for (const [value, says] of [["gone.png", /no such file.*gone\.png/], ["../lock.png", /not a name of Nagi's or a picture/], [3, /not a name/], ["nagi-nope", /none called nagi-nope/]]) {
    assert.equal(at(value), base)
    assert.equal(s.errors().length, 1)
    assert.match(s.errors()[0], says)
    assert.match(s.errors()[0], /^lock\.wallpaper/)
  }
})

test("theme new writes the fonts and the bar's style, and what it writes is right", t => {
  const s = setup(t)
  copyFileSync(MONO, join(s.folder, "mono.ttf"))
  s.make({ font: { text: "mono.ttf", display: "Departure Mono" }, meter: { style: "slider" } })
  const made = JSON.parse(s.nagi("new", "Second", "--from", "mine", "--json").stdout)
  const file = JSON.parse(readFileSync(made.path, "utf8"))
  const base = tokens("nagi-shizuka").font
  assert.deepEqual(file.meter, { style: "slider" })
  // the file stays in the other's folder: the base's font
  assert.deepEqual(file.font, { display: "Departure Mono", text: base.text, mono: base.mono, monoSmall: base.monoSmall })
  assert.deepEqual(JSON.parse(s.nagi("check", "--json").stdout).filter(p => p.id === "second"), [])
})
