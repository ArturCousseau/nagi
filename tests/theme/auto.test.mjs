// 63a: light and dark by the clock: a theme's pair (shell/js/themes.js), when it is due
// (shell/js/themeauto.js), `nagi theme auto` and its rows in Settings. Temporary folders and a
// clock in a file (NAGI_THEME_CLOCK); the system's time, zone, GTK and Qt are never touched.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const load = (...files) => {
  const c = vm.createContext({})
  for (const f of files) vm.runInContext(readFileSync(join(repo, f), "utf8"), c)
  return c
}
const A = load("shell/js/themeauto.js")
const DAY = "2026-12-16", NEXT = "2026-12-17"
const BRT = "America/Sao_Paulo"
const [SH, SHL, AK, AKL] = ["nagi-shizuka", "nagi-shizuka-light", "nagi-akane", "nagi-akane-light"]

// a config, a state and a clock of their own. `at("2026-12-16 07:00")`: the time in São Paulo (-03)
function setup(t, when, appearance) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-auto-"))
  t.after(() => { for (const d of ["config", "state"]) chmodSync(join(dir, d), 0o755); rmSync(dir, { recursive: true, force: true }) })
  const settings = join(dir, "config/settings.json"), clock = join(dir, "clock"), stateFile = join(dir, "state/theme-auto.json")
  for (const d of ["config", "state"]) mkdirSync(join(dir, d))
  const s = {
    dir, settings, stateFile, tz: BRT, hypr: "",
    epoch: n => writeFileSync(clock, String(n / 1000)),
    at: text => s.epoch(Date.parse(text.replace(" ", "T") + ":00-03:00")),
    nagi: (...a) => spawnSync(join(repo, "bin/nagi"), a, { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, TZ: s.tz,
      NAGI_CONFIG_DIR: join(dir, "config"), NAGI_STATE_DIR: join(dir, "state"), NAGI_HYPR: s.hypr, NAGI_NESTED: "", NAGI_TEST_GUARD: "1", NAGI_THEME_CLOCK: clock } }),
    auto: (...a) => s.nagi("theme", "auto", ...a),
    check: () => JSON.parse(s.auto("check", "--json").stdout),
    status: () => JSON.parse(s.auto("status", "--json").stdout),
    set: id => assert.equal(s.nagi("theme", "set", id).status, 0),
    theme: () => JSON.parse(readFileSync(settings, "utf8")).appearance.theme,
    // the clock moves, the shell asks
    go: text => { s.at(text); return s.check().switched },
    state: () => JSON.parse(readFileSync(stateFile, "utf8")),
    make: (id, content) => {
      mkdirSync(join(dir, "config/themes", id), { recursive: true })
      writeFileSync(join(dir, "config/themes", id, "theme.json"), JSON.stringify(content))
    }
  }
  s.at(when)
  if (appearance) writeFileSync(settings, JSON.stringify({ appearance }))
  return s
}

// ── the rule ────────────────────────────────────────────────────────────

test("times: HH:MM only, not the same", () => {
  assert.equal(A.timesError("07:00", "19:00"), "")
  assert.equal(A.timesError("19:00", "07:00"), "")
  for (const bad of ["7:00", "24:00", "07:60", "0700", "", " 07:00", 7, undefined, null]) assert.match(A.timesError(bad, "19:00"), /not a time/, String(bad))
  assert.match(A.timesError("07:00", "07:00"), /same time/)
})

test("decide: once per time, never by counting", () => {
  const times = { light: "07:00", dark: "19:00" }
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime()
  const d = (mark, now, zone = "Z") => A.decide(times, mark, now, zone)
  const ten = d(undefined, at(16, 10))
  assert.deepEqual([ten.due, ten.mode], [true, "light"], "no mark: now's")
  assert.equal(d(ten.mark, at(16, 18, 59)).due, false)
  const seven = d(ten.mark, at(16, 19))
  assert.deepEqual([seven.due, seven.mode], [true, "dark"], "on the minute")
  assert.equal(d(seven.mark, at(16, 23)).due, false)
  assert.equal(d(ten.mark, at(25, 12)).due, true, "days off, the same side of the day")
  // the clock a little back over the time: nothing, and nothing when it comes again
  assert.equal(d(seven.mark, at(16, 18, 30)).due, false)
  assert.equal(d(d(seven.mark, at(16, 18, 30)).mark, at(16, 19)).due, false)
  // well back: now's, once
  const back = d(seven.mark, at(16, 12))
  assert.deepEqual([back.due, back.mode], [true, "light"])
  assert.equal(d(back.mark, at(16, 12, 1)).due, false)
  // a clock years ahead, put right on the same side: a choice stays, and the next time counts
  const wrong = d(undefined, new Date(2031, 0, 1, 22).getTime())
  const right = d(wrong.mark, at(16, 22))
  assert.equal(right.due, false)
  assert.equal(d(right.mark, at(17, 7)).due, true)
  // other times: at once
  assert.equal(A.decide({ light: "06:00", dark: "19:00" }, ten.mark, at(16, 10), "Z").due, true)
  assert.deepEqual([A.next(times, at(16, 7)).mode, A.next(times, at(16, 7)).at], ["dark", at(16, 19)])
})

test("light after dark: the night of one is the day of the other", () => {
  const times = { light: "22:00", dark: "06:00" }
  const at = h => new Date(2026, 11, 16, h).getTime()
  assert.deepEqual([5, 6, 21, 22].map(h => A.last(times, at(h)).mode), ["light", "dark", "dark", "light"])
})

test("summer time: a time in the hour that comes twice counts once", t => {
  // America/New_York, 1 Nov 2026: 02:00 is 01:00 again
  const s = setup(t, DAY + " 12:00", { theme: SHL, auto: { on: true, light: "07:00", dark: "01:30" } })
  s.tz = "America/New_York"
  const utc = text => s.epoch(Date.parse(text + "Z"))
  utc("2026-11-01T05:29"); s.check(); s.set(SHL)
  utc("2026-11-01T05:30"); assert.equal(s.check().switched, SH)
  s.set(SHL)
  for (const again of ["2026-11-01T06:10", "2026-11-01T06:30", "2026-11-01T07:00"]) { utc(again); assert.equal(s.check().switched, "", again) }
  // 8 Mar 2026: 02:30 isn't there
  writeFileSync(s.settings, JSON.stringify({ appearance: { theme: SHL, auto: { on: true, light: "07:00", dark: "02:30" } } }))
  utc("2027-03-14T06:59"); s.check(); s.set(SHL)
  utc("2027-03-14T07:31"); assert.equal(s.check().switched, SH)
  utc("2027-03-14T08:00"); assert.equal(s.check().switched, "")
})

// ── the pair ────────────────────────────────────────────────────────────

test("Nagi's four are two pairs, both ways; a theme of the user's has only its own", t => {
  const s = setup(t, DAY + " 10:00")
  for (const [a, b] of [[SH, SHL], [AK, AKL]]) for (const [x, y] of [[a, b], [b, a]])
    assert.equal(JSON.parse(readFileSync(join(repo, "themes", x, "theme.json"))).pair, y)
  s.make("plain", { base: AK })
  s.make("mine", { base: AK, pair: AKL })
  const resolve = id => JSON.parse(s.nagi("theme", "resolve", id).stdout)
  assert.equal(resolve("plain").pair, undefined)
  assert.equal(resolve("mine").pair, AKL)
  s.nagi("theme", "new", "Copy", "--from", AK)
  s.nagi("theme", "new", "Copy Two", "--from", "mine")
  for (const id of ["copy", "copy-two"]) assert.equal(JSON.parse(readFileSync(join(s.dir, "config/themes", id, "theme.json"))).pair, undefined)
})

test("check: a pair that isn't there, itself, of the same scheme, not a name; it counts as none", t => {
  const s = setup(t, DAY + " 10:00", { auto: { on: true } })
  const bad = { gone: ["nowhere", /pair "nowhere" is not installed/], self: ["self", /pair is the theme itself/], same: [SH, /pair "nagi-shizuka" is dark too/],
    kind: [7, /pair is not a theme's name/], path: ["../x", /is not installed/] }
  for (const id of Object.keys(bad)) s.make(id, { base: AK, pair: bad[id][0] })
  s.make("good", { base: AK, scheme: "light", pair: AK })
  const found = JSON.parse(s.nagi("theme", "check", "--json").stdout).filter(p => /pair/.test(p.text))
  assert.deepEqual(found.map(p => p.id).sort(), Object.keys(bad).sort())
  for (const p of found) { assert.match(p.text, bad[p.id][1]); assert.equal(p.level, "error") }
  for (const id of Object.keys(bad)) {
    s.at(DAY + " 20:00"); s.set(id)
    assert.equal(s.status().pair, null, id)
    const r = s.at(NEXT + " 08:00") ?? s.auto("check")
    assert.deepEqual([r.status, r.stdout, r.stderr, s.theme()], [0, "", "", id])
  }
})

// ── a day ───────────────────────────────────────────────────────────────

test("off: nothing switches, nothing is written", t => {
  const s = setup(t, DAY + " 10:00", { theme: AK })
  const before = readFileSync(s.settings, "utf8")
  assert.deepEqual(s.check(), { on: false, switched: "", waiting: "", next: null })
  s.set(AK)
  assert.equal(existsSync(s.stateFile), false)
  assert.equal(JSON.parse(before).appearance.theme, s.theme())
})

test("on: the theme of the hour at once, then at both times, once each", t => {
  const s = setup(t, DAY + " 10:00")
  assert.match(s.auto("on").stdout, /^on: light from 07:00, dark from 19:00\npair: Nagi Shizuka Light and Nagi Shizuka\nnext: dark, Wed 16 Dec, 19:00: Nagi Shizuka\n$/)
  assert.equal(s.theme(), SHL)
  assert.equal(s.check().next, Date.parse(DAY + "T19:00:00-03:00"))
  assert.equal(s.go(DAY + " 18:59"), "")
  assert.equal(s.go(DAY + " 19:00"), SH)
  assert.equal(s.go(DAY + " 19:00"), "")
  assert.equal(s.go(NEXT + " 06:59"), "")
  assert.equal(s.go(NEXT + " 07:00"), SHL)
  // turned off and on again: at once
  s.auto("off")
  s.set(SH)
  assert.equal(s.go(NEXT + " 08:00"), "")
  s.auto("on")
  assert.equal(s.theme(), SHL)
  // on again while on: a choice stays
  s.set(SH); s.auto("on")
  assert.equal(s.theme(), SH)
})

test("by hand, until the next time: the other of the pair, another pair, one without a pair", t => {
  const s = setup(t, DAY + " 06:00", { theme: SH, auto: { on: true } })
  s.check()
  assert.equal(s.theme(), SH)
  s.set(SHL)                                   // the other, before light: stays, and light finds it light
  assert.equal(s.go(DAY + " 06:30"), "")
  assert.equal(s.go(DAY + " 07:00"), "")
  s.at(DAY + " 10:00"); s.set(AK)              // another pair, by day
  assert.equal(s.go(DAY + " 12:00"), "")
  assert.equal(s.go(DAY + " 19:00"), "", "dark already")
  assert.equal(s.theme(), AK)
  assert.equal(s.go(NEXT + " 07:00"), AKL)
  s.make("alone", { base: SH })
  s.at(NEXT + " 08:00"); s.set("alone")
  for (const at of [" 19:00", " 23:00"]) assert.equal(s.go(NEXT + at), "")
  assert.equal(s.go("2026-12-18 07:00"), "")
  assert.match(s.status().reason, /alone has no pair/)
  s.set(AK)                                    // followed again, from the next time
  assert.equal(s.go("2026-12-18 08:00"), "")
  assert.equal(s.go("2026-12-19 07:00"), AKL)
  // two in a row, a minute after a time the shell hasn't seen yet: the last stays
  s.at("2026-12-19 19:01"); s.set(SH); s.set(SHL)
  assert.equal(s.check().switched, "")
  assert.equal(s.theme(), SHL)
})

test("a pair only one side says: there and back; by hand, forgotten", t => {
  const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
  s.make("mine", { base: SH, pair: AKL })      // AKL's own pair is AK
  s.check()
  assert.equal(s.go(NEXT + " 07:00"), AKL)
  assert.equal(s.auto("status", "--line").stdout.trim(), "Nagi Akane Light and mine")
  s.set(AKL)                                   // the same one again isn't a switch
  assert.equal(s.go(NEXT + " 19:00"), "mine")
  assert.equal(s.go("2026-12-18 07:00"), AKL)
  s.set(SHL); s.set(AKL)
  assert.equal(s.go("2026-12-18 19:00"), AK)
})

// `mine` after a day there and back, `day` its light one: `both` sides say the pair, or one does
function roundTrip(t, both) {
  const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
  s.make("mine", { base: SH, pair: "day" })
  s.make("day", { base: SHL, pair: both ? "mine" : AK })
  s.check()
  assert.equal(s.go(NEXT + " 07:00"), "day")
  assert.equal(s.go(NEXT + " 19:00"), "mine")
  return s
}

for (const both of [false, true]) {
  const sides = both ? "both sides say" : "one side says"
  test("a pair " + sides + ", changed after a day there and back: the new one", t => {
    const s = roundTrip(t, both)
    s.make("mine", { base: SH, pair: AKL })
    assert.equal(s.status().pair.value, AKL)
    assert.equal(s.go("2026-12-18 07:00"), AKL)
    assert.equal(s.go("2026-12-18 19:00"), "mine", "back where it came from")
  })

  test("a pair " + sides + ", taken out after a day there and back: it stays", t => {
    const s = roundTrip(t, both)
    s.make("mine", { base: SH })
    assert.equal(s.status().pair, null)
    assert.equal(s.go("2026-12-18 07:00"), "")
    assert.equal(s.theme(), "mine")
  })
}

// one check with a folder that can't be written
function locked(s, folder) {
  chmodSync(join(s.dir, folder), 0o555)
  const r = s.auto("check")
  chmodSync(join(s.dir, folder), 0o755)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /theme: auto: /)
}

for (const folder of ["state", "config"])
  test("going, the " + folder + " folder can't be written: no switch; the next try switches, and it comes back", t => {
    const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
    s.make("mine", { base: SH, pair: AKL })    // AKL's own pair is AK
    s.check()
    s.at(NEXT + " 07:00")
    locked(s, folder)
    assert.equal(s.theme(), "mine")
    assert.equal(s.check().switched, AKL)
    assert.equal(s.go(NEXT + " 19:00"), "mine")
  })

test("returning, the state can't be written: switched, Hyprland too; what is left of it does no harm", t => {
  const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
  const bin = join(s.dir, "bin"), log = join(s.dir, "log")
  mkdirSync(bin)
  writeFileSync(join(bin, "hyprctl"), `#!/bin/sh\necho "$@" >>${log}\n`, { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = bin + ":" + path
  t.after(() => { process.env.PATH = path })
  s.make("mine", { base: SH, pair: AKL })
  s.check()
  assert.equal(s.go(NEXT + " 07:00"), AKL)
  s.at(NEXT + " 19:00"); s.hypr = "1"
  locked(s, "state")
  assert.equal(s.theme(), "mine")
  assert.equal(readFileSync(log, "utf8"), "reload\n")
  s.make("mine", { base: SH, pair: SHL })
  assert.equal(s.check().switched, "")
  assert.equal(s.go("2026-12-18 07:00"), SHL)
})

test("the way back can't be written: an error, and the next try still goes where it came from", t => {
  const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
  s.make("mine", { base: SH, pair: AKL })      // AKL's own pair is AK
  s.check()
  assert.equal(s.go(NEXT + " 07:00"), AKL)
  const before = s.state()
  s.at(NEXT + " 19:00")
  locked(s, "config")
  assert.equal(s.theme(), AKL)
  assert.deepEqual(s.state(), before)
  assert.equal(s.check().switched, "mine")
})

test("a theme deleted in use, its pair deleted: nothing breaks, nothing is chosen for the person", t => {
  const s = setup(t, DAY + " 20:00", { theme: "mine", auto: { on: true } })
  s.make("mine", { base: SH, pair: "day" })
  s.make("day", { base: SHL })
  s.check()
  assert.equal(s.go(NEXT + " 07:00"), "day")
  rmSync(join(s.dir, "config/themes/mine"), { recursive: true })
  assert.equal(s.go(NEXT + " 19:00"), "")
  assert.equal(s.theme(), "day")
  s.make("mine", { base: SH, pair: "day" })
  rmSync(join(s.dir, "config/themes/day"), { recursive: true })
  assert.match(s.auto("status").stdout, /pair: |day/)
  assert.equal(s.go("2026-12-18 19:00"), "mine", "back where it came from")
  assert.equal(s.go("2026-12-19 07:00"), "")
  rmSync(join(s.dir, "config/themes/mine"), { recursive: true })
  const r = s.at("2026-12-19 19:00") ?? s.auto("check")
  assert.deepEqual([r.status, r.stderr, s.theme()], [0, "", "mine"])
  assert.match(s.auto("status", "--line").stdout, /mine is not installed/)
})

// ── the times, the clock, the zone ──────────────────────────────────────

test("times: applied at once when on; only kept when off; equal and invalid refused", t => {
  const s = setup(t, DAY + " 10:00", { theme: SH, auto: { on: true } })
  s.check()
  assert.equal(s.theme(), SHL)
  s.auto("times", "11:00", "19:00")
  assert.equal(s.theme(), SH)
  s.auto("times", "22:00", "06:00")
  assert.equal(s.theme(), SH)
  assert.equal(s.go(DAY + " 22:00"), SHL)
  const before = readFileSync(s.settings, "utf8")
  for (const [a, b, why] of [["07:00", "07:00", /same time/], ["7:00", "19:00", /not a time/], ["07:00", "25:00", /not a time/]]) {
    const r = s.auto("times", a, b)
    assert.equal(r.status, 1)
    assert.match(r.stderr, why)
  }
  for (const words of [[], ["times", "07:00"], ["on", "x"], ["maybe"]]) assert.match(s.auto(...words).stderr, /usage/)
  assert.equal(readFileSync(s.settings, "utf8"), before)
  s.auto("off"); s.set(SH); s.auto("times", "07:00", "23:30")
  assert.equal(s.theme(), SH)
  // written by hand, wrong: nothing switches, and it is said where asked
  writeFileSync(s.settings, JSON.stringify({ appearance: { theme: SH, auto: { on: true, light: "19:00" } } }))
  const r = s.at(NEXT + " 08:00") ?? s.auto("check")
  assert.deepEqual([r.status, r.stderr, s.theme()], [0, "", SH])
  assert.match(s.status().reason, /same time/)
  assert.match(s.auto("on").stderr, /same time/)
})

test("days off, and the clock or the zone changed", t => {
  const s = setup(t, DAY + " 10:00", { theme: SH, auto: { on: true } })
  s.check(); s.set(SH)
  assert.equal(s.go("2026-12-24 09:00"), SHL, "days off: once")
  s.set(SH)
  assert.equal(s.go("2026-12-24 09:05"), "")
  // 09:10 in São Paulo is 21:10 in Tokyo; 12:10 in London
  s.at("2026-12-24 09:10"); s.set(SHL)
  s.tz = "Asia/Tokyo"; assert.equal(s.check().switched, SH)
  s.tz = BRT; assert.equal(s.check().switched, SHL)
  s.set(SH)
  s.tz = "Europe/London"; assert.equal(s.check().switched, "", "day there too: the choice stays")
  s.tz = BRT; assert.equal(s.check().switched, "")
  // the clock
  assert.equal(s.go("2026-12-24 19:00"), "")
  s.set(SHL)
  assert.equal(s.go("2026-12-24 18:59"), "", "a correction")
  assert.equal(s.go("2026-12-24 19:00"), "")
  assert.equal(s.theme(), SHL)
  s.set(SH)
  assert.equal(s.go("2026-12-24 12:00"), SHL, "hours back")
})

// ── files ───────────────────────────────────────────────────────────────

test("settings.json broken: left alone, and no switch twice once mended; a link stays a link", t => {
  const s = setup(t, DAY + " 10:00", { theme: SH, auto: { on: true } })
  s.check(); s.set(SH)
  const good = readFileSync(s.settings, "utf8")
  writeFileSync(s.settings, good.slice(0, -4))
  assert.equal(s.check().on, false)
  assert.equal(readFileSync(s.settings, "utf8"), good.slice(0, -4))
  assert.match(s.auto("on").stderr, /not valid JSON/)
  rmSync(s.settings)
  const real = join(s.dir, "dotfiles.json")
  writeFileSync(real, good); symlinkSync(real, s.settings)
  assert.equal(s.check().switched, "", "the choice made before stays")
  assert.equal(s.go(NEXT + " 07:00"), SHL)
  assert.ok(lstatSync(s.settings).isSymbolicLink())
  assert.equal(JSON.parse(readFileSync(real, "utf8")).appearance.theme, SHL)
  assert.equal(readFileSync(real, "utf8").includes("mark"), false)
})

test("a settings.json that can't be written: an error, and the time isn't lost", t => {
  const s = setup(t, DAY + " 20:00", { theme: SH, auto: { on: true } })
  s.check()
  chmodSync(join(s.dir, "config"), 0o555)
  s.at(NEXT + " 07:00")
  assert.match(s.auto("check").stderr, /theme: auto: /)
  chmodSync(join(s.dir, "config"), 0o755)
  assert.equal(s.check().switched, SHL)
})

test("recording: waits for it to end, whoever asks; a recorder that died doesn't count", t => {
  const s = setup(t, DAY + " 20:00", { theme: SH, auto: { on: true } })
  s.check()
  const stat = readFileSync("/proc/self/stat", "utf8")
  const start = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]
  const record = pidStart => writeFileSync(join(s.dir, "state/record.json"), JSON.stringify({ pid: process.pid, pidStart }))
  record(Number(start))
  s.at(NEXT + " 07:01")
  assert.deepEqual([s.check().waiting, s.theme()], ["recording", SH])
  assert.match(s.auto("status").stdout, /doesn't switch: waiting for the recording to end/)
  s.set(AK)                                    // by hand meanwhile: that one stays
  rmSync(join(s.dir, "state/record.json"))
  assert.equal(s.check().switched, "")
  record(Number(start)); s.at(NEXT + " 19:00"); s.set(SHL); s.at("2026-12-18 19:30")
  assert.equal(s.check().waiting, "recording")
  record(1)
  assert.equal(s.check().switched, SH)
})

test("`nagi shell run` asks before the shell starts, only when on", t => {
  const s = setup(t, DAY + " 20:00", { theme: SH, auto: { on: false } })
  const bin = join(s.dir, "bin"), log = join(s.dir, "log")
  mkdirSync(bin)
  for (const q of ["qs", "quickshell"]) writeFileSync(join(bin, q), `#!/bin/sh\necho "shell $(jq -r .appearance.theme "$NAGI_CONFIG_DIR/settings.json") $(ls "$NAGI_STATE_DIR")" >>${log}\n`, { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = bin + ":" + path
  t.after(() => { process.env.PATH = path })
  // (not NAGI_HYPR's reload: no Hyprland is named here, and hyprctl is a fake)
  writeFileSync(join(bin, "hyprctl"), "#!/bin/sh\n", { mode: 0o755 })
  s.nagi("shell", "run")
  assert.equal(readFileSync(log, "utf8"), "shell nagi-shizuka \n", "off: no check, no state")
  writeFileSync(s.settings, JSON.stringify({ appearance: { theme: SH, auto: { on: true } } }))
  s.check(); s.at(NEXT + " 09:00")
  s.nagi("shell", "run")
  assert.equal(readFileSync(log, "utf8").split("\n")[1], "shell nagi-shizuka-light theme-auto.json")
})

// ── Settings ────────────────────────────────────────────────────────────

test("Settings: the three rows under Accent, the times checked and dimmed while off", t => {
  const s = setup(t, DAY + " 10:00")
  const get = (...a) => s.nagi("settings", ...a)
  const rows = JSON.parse(get("pages", "--json").stdout).find(p => p.id === "appearance").sections[0].rows
  assert.deepEqual(rows.slice(0, 5).map(r => r.id), ["theme", "accent", "autoTheme", "lightFrom", "darkFrom"])
  const values = () => JSON.parse(get("values", "appearance").stdout)
  const Nav = load("shell/settings/js/nav.js")
  let v = values()
  assert.deepEqual([v.autoTheme.value, v.lightFrom.value, v.darkFrom.value], ["off", "07:00", "19:00"])
  assert.equal(v.autoTheme.detail, "Nagi Shizuka Light and Nagi Shizuka")
  assert.equal(Nav.enabled(rows[3], v), false)
  assert.equal(Nav.enabled(rows[3], undefined), false)
  assert.equal(Nav.enabled(rows[0], v), true)
  assert.equal(get("set", "settings.appearance.auto.on", "on").status, 0)
  v = values()
  assert.equal(Nav.enabled(rows[3], v) && Nav.enabled(rows[4], v), true)
  const light = "settings.appearance.auto.light"
  assert.match(get("set", light, "7:30").stderr, /HH:MM/)
  assert.match(get("set", light, "19:00").stderr, /same time/)
  assert.equal(get("set", light, "07:30").status, 0)
  // the shell sees the file change and asks
  assert.equal(s.check().switched, SHL)
  s.make("alone", { base: SH, name: "Alone" })
  s.set("alone")
  assert.equal(values().autoTheme.detail, "Alone has no pair: it stays")
  assert.equal(get("reset", "appearance").status, 0)
  assert.equal(JSON.parse(readFileSync(s.settings)).appearance.auto?.on, undefined)
})
