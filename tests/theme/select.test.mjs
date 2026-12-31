// `nagi theme list|get|set`: the shell's theme in appearance.theme of settings.json; the old id
// nagi-dark is accepted and converted in silence; every theme carries the layout tokens
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))

function setup(t, settings) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-theme-select-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  if (settings !== undefined) writeFileSync(join(dir, "settings.json"), settings)
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["theme", ...args],
    { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: dir } })
  return { dir, nagi, saved: () => JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")) }
}

test("list: the four themes, Shizuka the one in use by default", t => {
  const s = setup(t)
  const r = s.nagi("list", "--json")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), [
    { value: "nagi-akane", label: "Nagi Akane", current: false },
    { value: "nagi-akane-light", label: "Nagi Akane Light", current: false },
    { value: "nagi-shizuka", label: "Nagi Shizuka", current: true },
    { value: "nagi-shizuka-light", label: "Nagi Shizuka Light", current: false }])
  assert.equal(s.nagi("get").stdout.trim(), "nagi-shizuka")
})

test("set: writes appearance.theme and keeps the rest of settings.json", t => {
  const s = setup(t, '{ "osd": { "capsLock": true }, "appearance": { "surfaceBorders": false } }')
  const r = s.nagi("set", "nagi-akane", "--json")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), { value: "nagi-akane", label: "Nagi Akane" })
  assert.deepEqual(s.saved(), { osd: { capsLock: true }, appearance: { surfaceBorders: false, theme: "nagi-akane" } })
  assert.equal(s.nagi("get").stdout.trim(), "nagi-akane")
})

test("the old id nagi-dark: accepted by set and by settings.json, converted without a word", t => {
  const s = setup(t, '{ "appearance": { "theme": "nagi-dark" } }')
  const g = s.nagi("get", "--json")
  assert.deepEqual(JSON.parse(g.stdout), { value: "nagi-shizuka", label: "Nagi Shizuka", installed: true })
  assert.equal(g.stderr, "")
  s.nagi("set", "nagi-akane")
  const r = s.nagi("set", "nagi-dark")
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, "")
  assert.equal(s.saved().appearance.theme, "nagi-shizuka")
  // 44f: one line says the login screen changes only when installed again; not when nothing changed
  assert.match(r.stdout, /^nagi-shizuka\nThe login screen keeps its theme until it is installed again: nagi greeter install\n$/)
  assert.equal(s.nagi("set", "nagi-shizuka").stdout, "nagi-shizuka\n")
})

test("set: an unknown id or a broken settings.json changes nothing", t => {
  const s = setup(t, "{ nope")
  assert.notEqual(s.nagi("set", "nagi-akane").status, 0)
  assert.equal(readFileSync(join(s.dir, "settings.json"), "utf8"), "{ nope")
  const u = setup(t)
  const r = u.nagi("set", "nagi-nothing")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no theme "nagi-nothing"/)
})

test("the themes carry the layout tokens; Shizuka draws today's arrangement", () => {
  const read = id => JSON.parse(readFileSync(join(repo, "themes", id, "theme.json"), "utf8"))
  assert.deepEqual(read("nagi-shizuka").layout, { headline: "inline", meter: "fixed", divider: "space", connection: "row", focus: "marker", feedback: "plain", dialog: "plain", lock: "plain", switcher: "plain", dock: "plain", capture: "plain", greeter: "plain", launcher: "plain", settings: "plain" })
  assert.deepEqual(read("nagi-akane").layout, { headline: "stacked", meter: "full", divider: "line", connection: "headline", focus: "square", feedback: "akane", dialog: "akane", lock: "akane", switcher: "akane", dock: "akane", capture: "akane", greeter: "akane", launcher: "akane", settings: "akane" })
  assert.equal(read("nagi-shizuka").name, "Nagi Shizuka")
  // every theme has the same tokens (Theme.qml warns on a missing one), each its own values
  const shape = v => v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v
  for (const id of ["nagi-akane", "nagi-shizuka-light", "nagi-akane-light", "_fallback"]) {
    const { wallpaper, layout, ...rest } = read(id)
    const { wallpaper: _w, layout: _l, ...shizuka } = read("nagi-shizuka")
    assert.deepEqual(shape(rest), shape(shizuka), id + " has Shizuka's tokens")
  }
  // 44d: Shizuka's lock screen has no picture; Akane's is its lock variant, which is rendered
  assert.equal(read("nagi-shizuka").lock.wallpaper, "")
  for (const size of ["1920x1080", "2560x1440", "3440x1440"])
    assert.ok(existsSync(join(repo, "default/wallpapers/lock", read("nagi-akane").lock.wallpaper, size + ".png")), "lock wallpaper " + size)
  // the dialogs' and the feedback cards' Shizuka values are what they were before the tokens existed
  const s = read("nagi-shizuka")
  assert.equal(s.dialog.buttonHeight, s.button.height)
  assert.equal(s.dialog.titleSize, s.size.text)
  assert.equal(s.notification.halo, 0)
  assert.equal(s.color.activeText, s.color.active)
  // 44f: Shizuka's greeter has no picture (the emblem); Akane's is its greeter variant, rendered
  assert.equal(s.greeter.wallpaper, "")
  for (const size of ["1920x1080", "2560x1440", "3440x1440"])
    assert.ok(existsSync(join(repo, "default/wallpapers/greeter", read("nagi-akane").greeter.wallpaper, size + ".png")), "greeter wallpaper " + size)
  // its new sizes are the ones the plain greeter draws with
  assert.deepEqual([s.greeter.fieldWidth, s.greeter.fieldHeight, s.greeter.fieldPadding, s.greeter.cursorHeight],
    [s.lock.fieldWidth, s.lock.fieldHeight, s.lock.fieldPadding, s.lock.cursorHeight])
  assert.equal(s.greeter.dateSize, s.size.textSmall)
  assert.equal(s.color.fieldLine, s.color.fgMuted)
  // 44e: alt-tab, the dock and the capture layer keep their look in Shizuka
  assert.equal(s.color.selection, s.color.active)
  assert.equal(s.alttab.glow + s.alttab.frame + s.dock.focusGlow + s.capture.barInsetX, 0)
  assert.equal(s.alttab.labelSize, s.size.text)
  assert.equal(s.capture.labelSize, s.size.text)
  assert.equal(s.capture.hintSize, s.size.textSmall)
  assert.equal(s.capture.keySize, s.size.textSmall)
  // each theme's own wallpaper, one of Nagi's
  for (const id of ["nagi-shizuka", "nagi-akane", "nagi-shizuka-light", "nagi-akane-light"])
    assert.ok(existsSync(join(repo, "default/wallpapers", read(id).wallpaper, "1920x1080.png")), id + ": its wallpaper is rendered")
})

test("the light themes (55a): their dark one's arrangement and sizes, legible, one red, no accents", () => {
  const read = id => JSON.parse(readFileSync(join(repo, "themes", id, "theme.json"), "utf8"))
  const rules = new Function(readFileSync(join(repo, "shell/js/themes.js"), "utf8") + "\nreturn { warnings, contrast }")()
  // what light changes: the colors, the glows (made for a dark card), how dark a scrim is, a frame round what isn't chosen
  const light = /^(name|wallpaper|scheme|color|ansi|.*\.(\w*[gG]low(Opacity)?|ringOpacity|wallpaper)|alttab\.(scrimOpacity|frame)|capture\.dimOpacity)$/
  for (const id of ["nagi-shizuka", "nagi-akane"]) {
    const dark = read(id), t = read(id + "-light")
    assert.equal(t.scheme, "light")
    assert.equal(t.accents, undefined)
    const differ = Object.keys(dark).flatMap(g => typeof dark[g] !== "object" || g === "color" || g === "ansi" ? dark[g] === t[g] ? [] : [g]
      : Object.keys(dark[g]).filter(k => dark[g][k] !== t[g][k]).map(k => g + "." + k))
    assert.deepEqual(differ.filter(k => !light.test(k)), [])
    assert.deepEqual(rules.warnings(t), [])
    const c = t.color
    for (const back of ["bg", "bgAlt", "surface"]) {
      for (const text of ["fg", "fgMuted", "fgSubtle", "off", "item", "label", "activeText", "dangerText", "warning"])
        assert.ok(rules.contrast(c[text], c[back]) >= 4.4, id + ": " + text + " on " + back)
      for (const tint of Object.keys(c).filter(k => /^tint/.test(k))) assert.ok(rules.contrast(c[tint], c[back]) >= 3, id + ": " + tint)
    }
    assert.ok(rules.contrast(c.activeFg, c.active) >= 4.5 && rules.contrast(c.dangerFg, c.danger) >= 4.5)
    assert.notEqual(c.danger, c.active)
    // the picture of each screen that has one is rendered
    for (const [group, folder] of [["lock", "lock/"], ["greeter", "greeter/"]]) if (dark[group].wallpaper)
      for (const size of ["1920x1080", "2560x1440", "3440x1440"]) assert.ok(existsSync(join(repo, "default/wallpapers", folder + t[group].wallpaper, size + ".png")))
  }
})
