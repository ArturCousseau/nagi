// The settings engine of task 27e-a: optionsCommand, requires, Hyprland's live values,
// refresh, the idle order (pure parts and `nagi settings` against the fake system)
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const P = load("settings/js/pages.js")
const V = load("settings/js/values.js")
const N = load("settings/js/nav.js")
const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")

const build = pages => {
  const warnings = []
  return { pages: plain(P.build(pages, [], m => warnings.push(m))), warnings }
}
const one = (rows, extra = {}) => [{ id: "p", title: "P", ...extra, sections: [{ id: "s", rows }] }]

test("optionsCommand: a select takes it instead of options; emptyLabel is text", () => {
  const sel = (extra) => ({ id: "x", type: "select", label: "X", get: "nagi a", set: "nagi a {value}", ...extra })
  let r = build(one([sel({ optionsCommand: "nagi a list --json", emptyLabel: "None here" })]))
  assert.deepEqual(r.warnings, [])
  r = build(one([sel({ optionsCommand: "ls -l" }), sel({ id: "y", optionsCommand: "nagi a", options: [{ value: 1, label: "1" }] }),
    sel({ id: "z", optionsCommand: "nagi a", emptyLabel: "" })]))
  assert.equal(r.warnings.length, 3)
  assert.match(r.warnings[0], /optionsCommand is not a `nagi …` command/)
  assert.match(r.warnings[1], /either options or optionsCommand/)
  assert.match(r.warnings[2], /emptyLabel must be text/)
})

test("hideEmpty: true or false, only with optionsCommand", () => {
  const sel = extra => ({ id: "x", type: "select", label: "X", get: "nagi a", set: "nagi a {value}", hideEmpty: true, ...extra })
  assert.deepEqual(build(one([sel({ optionsCommand: "nagi a list" })])).warnings, [])
  assert.match(build(one([sel({ options: [{ value: 1, label: "1" }] })])).warnings[0], /hideEmpty is true or false/)
})

test("requires: on a row or a section (given to each row); refresh: seconds > 0", () => {
  const t = (id, extra = {}) => ({ id, type: "toggle", label: id, key: "dock." + id, ...extra })
  const { pages, warnings } = build([{ id: "p", title: "P", refresh: 2, sections: [
    { id: "s", requires: ["nmcli"], rows: [t("a"), t("b", { requires: ["rfkill", "nmcli"] })] },
    { id: "u", rows: [t("c", { requires: ["bad name"] })] }] },
  { id: "q", title: "Q", refresh: 0, sections: [] }])
  assert.deepEqual(pages[0].sections[0].rows.map(r => r.requires), [["nmcli"], ["nmcli", "rfkill"]])
  assert.equal(pages[0].sections[0].requires, undefined)
  assert.equal(pages[0].refresh, 2)
  assert.equal(pages[1].refresh, undefined)
  assert.deepEqual(warnings.map(w => w.replace(/ \(ignored\)$/, "")), ["row 'p.c': requires is a list of command names", "page 'q': refresh is seconds > 0"])
})

test("nav: a select's options from its entry; the row's state", () => {
  const row = { id: "x", type: "select", optionsCommand: "nagi a" }
  assert.deepEqual(plain(N.withOptions(row, undefined)).options, [])
  assert.deepEqual(plain(N.withOptions(row, { value: "b", options: [{ value: "b", label: "B" }] })).options, [{ value: "b", label: "B" }])
  const fixed = { id: "y", type: "select", options: [{ value: 1, label: "One" }] }
  assert.deepEqual(plain(N.withOptions(fixed, { value: "1" })).options, [{ value: 1, label: "One" }])
  assert.equal(N.rowState(row, { unavailable: "pactl" }), "unavailable")
  assert.equal(N.rowState(row, { value: null, options: [] }), "empty")
  assert.equal(N.rowState(row, { value: "b", options: [{ value: "b", label: "B" }] }), "")
  assert.equal(N.rowState(fixed, { value: "1", options: [] }), "")
})

test("hyprValue: getoption replies as row values", () => {
  const t = { type: "toggle" }, s = { type: "slider" }, x = { type: "text" }
  assert.equal(V.hyprValue(t, { option: "a", bool: true, set: true }), true)
  assert.equal(V.hyprValue(t, { option: "a", int: 0, set: false }), false)
  assert.equal(V.hyprValue(s, { option: "a", float: 0.30000001, set: true }), 0.3)
  assert.equal(V.hyprValue(s, { option: "a", int: 25 }), 25)
  assert.equal(V.hyprValue(x, { option: "a", str: "[[EMPTY]]" }), "")
  assert.equal(V.hyprValue(x, { option: "a", str: "us,br" }), "us,br")
  assert.equal(V.hyprValue(x, { option: "a", vec2: [1, 2] }), undefined)
  assert.equal(V.hyprOption(["input", "touchpad", "natural_scroll"]), "input:touchpad:natural_scroll")
  assert.ok(!existsSync(join(repo, "default/nagi/hypr.json")), "no design values for Hyprland in the repo")
})

test("idleOrderError: dim, lock, screen off, suspend in order, 0 is off", () => {
  const set = (ac, battery = {}) => ({ idle: { ac, battery } })
  assert.equal(V.idleOrderError(set({ dim: 240, lock: 300, screenOff: 360, suspend: 0 })), "")
  assert.equal(V.idleOrderError(set({ dim: 0, lock: 300, screenOff: 0, suspend: 300 })), "")
  assert.match(V.idleOrderError(set({ dim: 600, lock: 300 })), /^on power: lock \(300 s\) would come before dim \(600 s\)/)
  assert.match(V.idleOrderError(set({}, { dim: 60, lock: 0, screenOff: 900, suspend: 600 })), /^on battery: suspend \(600 s\) would come before screen off/)
  assert.equal(V.idleOrderError({}), "")
})

// ── `nagi settings` against the fake system ─────────────────────────────

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-engine-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cfg = join(dir, "config"), bin = join(dir, "bin"), fake = join(dir, "fake")
  for (const d of [cfg, bin, join(dir, "run"), join(dir, "xdg")]) mkdirSync(d)
  // a Hyprland that only answers getoption, from hypr-live.json, and logs every call
  writeFileSync(join(dir, "hypr-live.json"), JSON.stringify({
    "input:touchpad:natural_scroll": { bool: false }, "input:sensitivity": { float: -0.2 }, "input:kb_layout": { str: "us" },
    "input:accel_profile": { str: "[[EMPTY]]" } }))
  writeFileSync(join(bin, "hyprctl"), `#!/usr/bin/env node
const fs = require("fs")
fs.appendFileSync(${JSON.stringify(join(dir, "hyprctl.log"))}, JSON.stringify(process.argv.slice(2)) + "\\n")
const live = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, "hypr-live.json"))}, "utf8"))
const [verb, name] = process.argv.slice(2)
if (verb !== "getoption" || !live[name]) { console.log("no such option"); process.exit(1) }
console.log(JSON.stringify(Object.assign({ option: name, set: false }, live[name])))
`)
  chmodSync(join(bin, "hyprctl"), 0o755)
  const env = { PATH: bin + ":" + fakeBin + ":" + process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: cfg,
    XDG_CONFIG_HOME: join(dir, "xdg"), XDG_RUNTIME_DIR: join(dir, "run"), NAGI_FAKE_SYSTEM: fake,
    NAGI_APP_DIRS: join(repo, "tests/fake-apps"), LANG: "en_US.UTF-8" }
  assertFakes(env)
  const run = (...args) => spawnSync(nagi, args, { encoding: "utf8", env })
  const calls = () => existsSync(join(fake, "calls.log"))
    ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : []
  const state = () => JSON.parse(readFileSync(join(fake, "state.json"), "utf8"))
  const page = (id, sections, extra = {}) => {
    mkdirSync(join(cfg, "settings-pages"), { recursive: true })
    writeFileSync(join(cfg, "settings-pages", id + ".json"), JSON.stringify({ title: id, sections, ...extra }))
  }
  return { dir, cfg, run, calls, state, page }
}

test("optionsCommand: options in values, the current value added, an empty list, set checks the list", t => {
  const { run, page, dir } = setup(t)
  const sel = (id, extra) => ({ id, type: "select", label: id, get: "nagi power profile", set: "nagi power profile {value}", ...extra })
  page("mine", [{ id: "s", rows: [
    sel("profile", { optionsCommand: "nagi power profile list --json" }),
    sel("none", { optionsCommand: "nagi timezone list --json", get: "nagi timezone", set: "nagi timezone {value}" })] }])
  let v = JSON.parse(run("settings", "values", "mine").stdout)
  assert.deepEqual(v.profile, { value: "balanced", options: [
    { value: "power-saver", label: "Saver" }, { value: "balanced", label: "Balanced" }, { value: "performance", label: "Performance" }] })
  // the zone isn't in the list: an extra option
  run("timezone", "Asia/Tokyo")
  const st = JSON.parse(readFileSync(join(dir, "fake/state.json"), "utf8"))
  st.time.zones = ["UTC"]
  writeFileSync(join(dir, "fake/state.json"), JSON.stringify(st))
  v = JSON.parse(run("settings", "values", "mine").stdout)
  assert.deepEqual(v.none.options, [{ value: "UTC", label: "UTC" }, { value: "Asia/Tokyo", label: "Asia/Tokyo (current)" }])
  st.time.zones = []
  writeFileSync(join(dir, "fake/state.json"), JSON.stringify(st))
  assert.deepEqual(JSON.parse(run("settings", "values", "mine").stdout).none, { value: "Asia/Tokyo", options: [] })
  assert.match(run("settings", "set", "mine.none", "UTC").stderr, /nothing to choose from/)
  // set: only a listed value
  const bad = run("settings", "set", "mine.profile", "turbo")
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /'turbo' is not one of power-saver, balanced, performance/)
  assert.equal(run("settings", "set", "mine.profile", "performance").status, 0)
  assert.equal(run("settings", "get", "mine.profile").stdout, "performance\n")
})

test("language: get, set, reset and values under the old names (fake timedatectl)", t => {
  const { run, cfg, state } = setup(t)
  assert.equal(run("settings", "set", "language.timezone", "Asia/Tokyo").status, 0)
  assert.equal(run("settings", "get", "language.timezone").stdout, "Asia/Tokyo\n")
  assert.equal(run("settings", "get", "datetime.timezone").stdout, "Asia/Tokyo\n")
  assert.equal(state().time.timezone, "Asia/Tokyo")
  assert.equal(run("settings", "set", "settings.clock.format", "12h").status, 0)
  assert.equal(run("settings", "get", "language.clock").stdout, "12h\n")
  assert.deepEqual(Object.keys(JSON.parse(run("settings", "values", "language").stdout)).sort(), ["clock", "language", "timezone", "weekStart"])
  assert.equal(run("settings", "reset", "language").status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(cfg, "settings.json"), "utf8")), {})
})

test("General: the lock times beside the link, in words", t => {
  const { run } = setup(t)
  assert.equal(run("idle", "lock-after").stdout, "On power: 5 min · On battery: 3 min\n")
  run("settings", "set", "settings.idle.battery.lock", "0")
  assert.equal(JSON.parse(run("settings", "values", "general").stdout).lockAfter.detail, "On power: 5 min · On battery: never")
})

test("Appearance: the theme through the page's row", t => {
  const { run, cfg } = setup(t)
  assert.equal(run("settings", "get", "appearance.theme").stdout, "nagi-shizuka\n")
  assert.equal(run("settings", "set", "appearance.theme", "nagi-akane").status, 0)
  assert.equal(JSON.parse(readFileSync(join(cfg, "settings.json"), "utf8")).appearance.theme, "nagi-akane")
  assert.notEqual(run("settings", "set", "appearance.theme", "nope").status, 0)
})

test("requires: a missing tool → { unavailable }, get and set refused, nothing run", t => {
  const { run, page, calls } = setup(t)
  page("mine", [{ id: "s", requires: ["nagi-no-such-tool"], rows: [
    { id: "wifi", type: "toggle", label: "Wi-Fi", get: "nagi wifi radio", set: "nagi wifi radio {value}" }] },
  { id: "t", rows: [{ id: "air", type: "toggle", label: "Air", get: "nagi airplane", set: "nagi airplane {value}", requires: ["rfkill"] }] }])
  assert.deepEqual(JSON.parse(run("settings", "values", "mine").stdout), { wifi: { unavailable: "nagi-no-such-tool" }, air: { value: "off" } })
  const r = run("settings", "set", "mine.wifi", "off")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /needs nagi-no-such-tool/)
  assert.match(run("settings", "get", "mine.wifi").stderr, /needs nagi-no-such-tool/)
  assert.deepEqual(calls().map(c => c.tool), ["rfkill"])
})

test("hypr keys: Hyprland's live value until set; reset takes the key out", t => {
  const { run, cfg, dir } = setup(t)
  let v = JSON.parse(run("settings", "values", "input").stdout)
  assert.deepEqual(v.naturalScroll, { value: "off" })
  assert.deepEqual(v.sensitivity, { value: "-0.2" })
  assert.equal(v.layout.value, "us")
  assert.deepEqual(v.acceleration, { value: "" })
  assert.deepEqual(v.repeatRate, { value: null }, "an option Hyprland doesn't answer: not set")
  assert.equal(run("settings", "get", "hypr.input.touchpad.natural_scroll").stdout, "off\n")
  assert.equal(run("settings", "set", "hypr.input.touchpad.natural_scroll", "on").status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(cfg, "hypr.json"), "utf8")), { input: { touchpad: { natural_scroll: true } } })
  assert.match(readFileSync(join(cfg, "hypr/settings.lua"), "utf8"), /\["natural_scroll"\] = true/)
  assert.equal(JSON.parse(run("settings", "values", "input").stdout).naturalScroll.value, "on")
  assert.equal(run("settings", "set", "hypr.input.touchpad.tap_to_click", "off").status, 0)
  assert.match(readFileSync(join(cfg, "hypr/settings.lua"), "utf8"), /\["tap_to_click"\] = false/)
  assert.equal(run("settings", "reset", "input").status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(cfg, "hypr.json"), "utf8")), {})
  assert.equal(JSON.parse(run("settings", "values", "input").stdout).naturalScroll.value, "off")
  // only ever read
  for (const line of readFileSync(join(dir, "hyprctl.log"), "utf8").trim().split("\n")) assert.equal(JSON.parse(line)[0], "getoption")
})

test("idle: a set that puts the stages out of order is refused, with the reason", t => {
  const { run, cfg } = setup(t)
  const r = run("settings", "set", "settings.idle.ac.dim", "600")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /idle on power: lock \(300 s\) would come before dim \(600 s\)/)
  assert.ok(!existsSync(join(cfg, "settings.json")))
  assert.equal(run("settings", "set", "settings.idle.ac.suspend", "1800").status, 0)
  assert.equal(run("settings", "set", "settings.idle.ac.dim", "0").status, 0)
  assert.equal(run("settings", "set", "settings.idle.ac.lock", "600").status, 1, "screen off (360) before lock")
  assert.deepEqual(JSON.parse(readFileSync(join(cfg, "settings.json"), "utf8")), { idle: { ac: { suspend: 1800, dim: 0 } } })
})

test("refresh reaches the window through `pages --json`", t => {
  const { run } = setup(t)
  const pages = JSON.parse(run("settings", "pages", "--json").stdout)
  assert.equal(pages.find(p => p.id === "sound").refresh, 2)
  assert.equal(pages.find(p => p.id === "power").refresh, 10)
  assert.equal(pages.find(p => p.id === "network").refresh, 5)
  assert.equal(pages.find(p => p.id === "about").refresh, undefined)
  // the Discoverable row keeps its detailCommand
  assert.equal(pages.find(p => p.id === "bluetooth").sections[0].rows[1].detailCommand, "nagi bluetooth visible-as")
})

test("nav: lists QML hands over as sequences count as lists; an optionsCommand select waits for its options", () => {
  const seq = { length: 1, 0: { value: "a", label: "A" } }
  const fixed = { id: "y", type: "select", options: seq }
  assert.equal(N.withOptions(fixed, { value: "a" }).options, seq)
  const row = { id: "x", type: "select", optionsCommand: "nagi a" }
  assert.equal(N.waitsForOptions(row, undefined), true)
  assert.equal(N.waitsForOptions(row, { value: "a" }), true)
  assert.equal(N.waitsForOptions(row, { value: "a", options: [] }), false)
  assert.equal(N.waitsForOptions(fixed, undefined), false)
})

test("a button's count: its words, idle at zero; a bad one drops the row", () => {
  const count = { command: "nagi notify count", none: "None", one: "1 thing", many: "{count} things" }
  const row = { id: "x", type: "button", label: "X", command: "nagi a", count }
  assert.deepEqual(build(one([row])).warnings, [])
  assert.match(build(one([{ ...row, count: { command: "ls" } }])).warnings[0], /count is a button's/)
  assert.deepEqual([0, 1, 7].map(n => N.countText(row, { value: null, count: n })), ["None", "1 thing", "7 things"])
  assert.equal(N.countText(row, { value: null }), "")
  assert.deepEqual([N.isIdle(row, { count: 0 }), N.isIdle(row, { count: 1 }), N.isIdle(row, undefined)], [true, false, false])
})

test("style menu: always a box; search: false keeps a row out of the results", () => {
  const sel = { id: "x", type: "select", label: "Quince", key: "dock.x", options: [{ value: 1, label: "A" }], style: "menu", search: false }
  const { pages, warnings } = build(one([sel]))
  assert.deepEqual(warnings, [])
  assert.equal(N.selectStyle(sel), "menu")
  assert.deepEqual(plain(N.search(pages, "quince", 9, [])), [])
})
