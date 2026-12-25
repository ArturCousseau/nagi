// shell/js/monitors.js: validation, layout, profiles by model + serial, the guards
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const M = load("js/monitors.js")

const out = (name, x, extra = {}) => ({
  key: name.toLowerCase(), name, enabled: true, mode: "1920x1080@60.00Hz", width: 1920, height: 1080, refresh: 60,
  x, y: 0, scale: 1, transform: 0, ...extra
})
const two = () => ({ name: "", outputs: [out("HEADLESS-1", 0), out("HEADLESS-2", 1920)], workspaces: { enabled: false } })
const modes = { "headless-1": ["1920x1080@60.00Hz", "1920x1080@75.00Hz", "1280x720@60.00Hz"], "headless-2": ["1920x1080@60.00Hz"] }
const apply = (c, p = two()) => plain(M.applyChanges(p, c, modes))

test("identity: make, model and serial, never the port when there is one", () => {
  assert.equal(M.identity({ name: "HDMI-A-1", make: "Made Up", model: "Wide", serial: "X0000" }), "made up|wide|x0000")
  assert.equal(M.identity({ name: "eDP-1", make: "AU", model: "0xDF87", serial: "" }), "au|0xdf87")
  assert.equal(M.identity({ name: "HEADLESS-1" }), "headless-1")
})

test("modes: listed only; no refresh takes the highest", () => {
  assert.equal(M.matchMode("1920x1080", modes["headless-1"]).refresh, 75)
  assert.equal(M.matchMode("1920x1080@60", modes["headless-1"]).refresh, 60)
  assert.equal(M.matchMode("1920x1080@144", modes["headless-1"]), null)
  assert.equal(M.matchMode("999x999", modes["headless-1"]), null)
  assert.equal(M.matchMode("preferred", modes["headless-1"]), null)
})

test("scale: in range and into whole logical pixels", () => {
  for (const s of [1, 1.25, 1.5, 1.6, 2, 1.33333]) assert.equal(M.scaleError(1920, 1080, s), "", String(s))
  for (const s of [0, 0.25, 5, 1.7, NaN, "2"]) assert.notEqual(M.scaleError(1920, 1080, s), "", String(s))
})

test("position: whole numbers", () => {
  assert.equal(M.positionError(-1920, 0), "")
  assert.notEqual(M.positionError(1.5, 0), "")
  assert.notEqual(M.positionError(0, 1e9), "")
})

test("layout: no overlap, no gap, a corner isn't contact, one screen stays on", () => {
  const err = (...o) => plain(M.layoutErrors(o))
  assert.deepEqual(err(out("A", 0), out("B", 1920)), [])
  assert.deepEqual(err(out("A", 0), out("B", 0, { y: -1080 })), [])
  assert.match(err(out("A", 0), out("B", 1000))[0], /overlap/)
  assert.match(err(out("A", 0), out("B", 2000))[0], /gap/)
  assert.match(err(out("A", 0), out("B", 1920, { y: 1080 }))[0], /gap/)
  assert.match(err(out("A", 0, { enabled: false }))[0], /stay on/)
  assert.deepEqual(err(out("A", 0), out("B", 5000, { enabled: false })), [])
  // sideways: 1080 wide
  assert.deepEqual(err(out("A", 0, { transform: 1 }), out("B", 1080)), [])
})

test("a size change keeps the neighbours touching", () => {
  const bigger = apply([{ monitor: "HEADLESS-1", scale: 1.5 }])
  assert.deepEqual(bigger.errors, [])
  assert.equal(bigger.scaleChanged, true)
  assert.equal(bigger.profile.outputs[1].x, 1280)
  const smaller = apply([{ monitor: "headless-1", mode: "1280x720" }])
  assert.equal(smaller.profile.outputs[1].x, 1280)
  assert.equal(smaller.scaleChanged, false)
  const off = apply([{ monitor: "HEADLESS-1", enabled: false }])
  assert.deepEqual(off.errors, [])
  assert.equal(off.profile.outputs[1].x, 0)
})

test("changes that are refused", () => {
  assert.match(apply([{ monitor: "DP-9", scale: 1 }]).errors[0], /no monitor/)
  assert.match(apply([{ monitor: "HEADLESS-1", scale: 1.7 }]).errors[0], /whole pixels/)
  assert.match(apply([{ monitor: "HEADLESS-2", mode: "1280x720" }]).errors[0], /no mode/)
  assert.match(apply([{ monitor: "HEADLESS-2", x: 100 }]).errors[0], /overlap/)
  assert.match(apply([{ monitor: "HEADLESS-2", transform: 9 }]).errors[0], /transform/)
  assert.match(apply([{ monitor: "HEADLESS-1", enabled: false }, { monitor: "HEADLESS-2", enabled: false }]).errors[0], /stay on/)
})

test("an explicit position is taken as given", () => {
  const r = apply([{ monitor: "HEADLESS-2", x: -1920, y: 0 }])
  assert.deepEqual(r.errors, [])
  assert.equal(r.profile.outputs[1].x, -1920)
})

test("arguments", () => {
  const p = a => plain(M.parseArgs(a))
  assert.deepEqual(p(["DP-1", "--scale", "1.5", "--position", "-1280x0"]), { changes: [{ monitor: "DP-1", scale: 1.5, x: -1280, y: 0 }] })
  assert.deepEqual(p(['{"outputs":[{"monitor":"DP-1","enabled":false}]}']), { changes: [{ monitor: "DP-1", enabled: false }] })
  for (const bad of [[], ["DP-1"], ["--scale", "1"], ["DP-1", "--scale"], ["DP-1", "--scale", "x"], ["DP-1", "--position", "1,2"], ["DP-1", "--nope"], ["{"], ['{"scale":1}'], ['{"monitor":"a","exec":"x"}']])
    assert.ok(p(bad).error, bad.join(" "))
})

const lg = { key: "lg|wide|1", name: "HDMI-A-1", enabled: true }
const lg2 = { key: "lg|wide|2", name: "HDMI-A-1", enabled: true }
const au = { key: "au|df87", name: "eDP-1", enabled: true }
const desk = { name: "desk", outputs: [au, lg] }
const solo = { name: "solo", outputs: [au] }

test("profiles are chosen by model and serial, not by port", () => {
  const moved = [{ key: "au|df87", name: "eDP-1" }, { key: "lg|wide|1", name: "DP-3" }]
  assert.equal(M.profileFit(desk, moved).exact, true)
  assert.deepEqual(plain(M.profileFit(desk, [au, lg2])), { exact: false, on: ["au|df87"], missing: ["lg|wide|1"], extra: ["lg|wide|2"] })
  assert.equal(M.targetProfile([solo, desk], moved, "", ""), "desk")
  assert.equal(M.targetProfile([solo, desk], [au], "desk", ""), "solo")
  const twin = { name: "a twin", outputs: [au, lg] }
  assert.equal(M.targetProfile([desk, twin], moved, "desk", ""), "desk")
  const fresh = M.targetProfile([desk], [au, lg2], "desk", "desk")
  assert.match(fresh, /^nagi au-df87-lg-wide-2-[0-9a-f]+$/)
  assert.equal(M.nameError(fresh), "")
  assert.notEqual(fresh, M.targetProfile([], [au, lg], "", ""))
})

test("a saved profile keeps its workspace plan and exec", () => {
  const p = plain(M.namedProfile("desk", two(), { name: "desk", outputs: [], workspaces: { enabled: true }, exec: "x" }))
  assert.equal(p.outputs.length, 2)
  assert.deepEqual(p.workspaces, { enabled: true })
  assert.equal(p.exec, "x")
  assert.notEqual(M.nameError("../x"), "")
})

test("outside nested, changes need --real", () => {
  for (const c of ["apply", "keep", "profile apply", "profile save", "profile delete"]) {
    assert.match(M.realError(c, false, false), /--real/, c)
    assert.equal(M.realError(c, false, true), "", c)
    assert.equal(M.realError(c, true, false), "", c)
  }
  for (const c of ["revert", "status", "profile list"]) assert.equal(M.realError(c, false, false), "", c)
})

test("nested never uses the real daemon", () => {
  const run = { XDG_RUNTIME_DIR: "/run/user/1" }
  assert.equal(M.socketPath(run).path, "/run/user/1/hyprmoncfgd.sock")
  assert.ok(M.socketPath({ ...run, NAGI_NESTED: "1" }).error)
  assert.ok(M.socketPath({ ...run, NAGI_NESTED: "1", NAGI_MONITOR_SOCKET: "/run/user/1//hyprmoncfgd.sock" }).error)
  assert.equal(M.socketPath({ ...run, NAGI_NESTED: "1", NAGI_MONITOR_SOCKET: "/run/user/1/ngm/hyprmoncfgd.sock" }).path, "/run/user/1/ngm/hyprmoncfgd.sock")
  assert.equal(M.nestedError([{ name: "WAYLAND-1" }, { name: "HEADLESS-2" }]), "")
  assert.match(M.nestedError([{ name: "WAYLAND-1" }, { name: "eDP-1" }]), /eDP-1/)
})

test("backups: older than 14 days go, the newest of each profile stays, other names stay", () => {
  const files = [
    "home.2026-11-01.json", "home.2026-11-19.json", "home.2026-11-20.json", "home.2026-12-04.json",
    "desk.2026-10-01.json",                        // the only one of its profile: kept
    "my.profile.2026-10-02.json", "my.profile.2026-10-03.json",
    "home.json", "home.2026-13-45.json", "notes.txt", "home.2026-11-01.json.bak",
  ]
  assert.deepEqual(plain(M.staleBackups(files, "2026-12-04")),
    ["home.2026-11-01.json", "home.2026-11-19.json", "my.profile.2026-10-02.json"])
  assert.deepEqual(plain(M.staleBackups(files, "2026-12-04", 400)), [])
})

// task 41b: how the main display is named
test("the main display: by description (make, model, serial), a headless output by port", () => {
  const lg = { name: "HDMI-A-1", description: "Made Up Wide X0000", make: "Made Up", model: "Wide", serial: "X0000" }
  const headless = { name: "HEADLESS-2", description: "" }
  assert.equal(M.primarySelector(lg), "desc:Made Up Wide X0000")
  assert.equal(M.primarySelector(headless), "HEADLESS-2")
  // the same monitor on another port is still it
  assert.equal(M.primaryOf([headless, { ...lg, name: "DP-3" }], "desc:Made Up Wide X0000").name, "DP-3")
  assert.equal(M.primaryOf([lg], "desc:Other X0001"), null)
  assert.equal(M.primaryOf([lg], ""), null)
})

test("mainPort: the main display, else the next one on, as default/hypr/displays.lua (47a)", () => {
  const panel = { id: 0, name: "eDP-1", description: "Made Up Panel" }
  const lg = { id: 2, name: "HDMI-A-1", description: "Made Up Wide X0000" }
  const dp = { id: 1, name: "DP-3", description: "" }
  const main = "desc:Made Up Wide X0000"
  assert.equal(M.mainPort([panel, dp, lg], main, false), "HDMI-A-1")
  assert.equal(M.mainPort([dp, panel], main, false), "eDP-1")          // off: the lowest id
  assert.equal(M.mainPort([dp, panel], main, true), "DP-3")            // not behind a closed lid
  assert.equal(M.mainPort([panel, lg], "desc:Made Up Panel", true), "HDMI-A-1")
  assert.equal(M.mainPort([panel], main, true), "eDP-1")               // the only one
  assert.equal(M.mainPort([lg, dp], "", false), "DP-3")
  assert.equal(M.mainPort([{ ...lg, mirror: true }, panel], main, false), "eDP-1")
  assert.equal(M.mainPort([], main, false), "")
})
