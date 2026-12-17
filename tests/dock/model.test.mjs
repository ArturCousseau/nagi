// shell/dock/js/model.js: identity, entries, the left click.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const M = load("dock/js/model.js")
const win = (address, appId, extra) => Object.assign({ address, appId, desktopId: "", focused: false, focusedAt: 0 }, extra)

test("normalizeId strips .desktop, spaces and case", () => {
  assert.equal(M.normalizeId("firefox.desktop"), "firefox")
  assert.equal(M.normalizeId(" X.DESKTOP "), "x")
  assert.equal(M.normalizeId(null), "")
  assert.equal(M.normalizeId(undefined), "")
  assert.equal(M.normalizeId(7), "7")
})

test("isAppMatch: same app under its spellings", () => {
  assert.equal(M.isAppMatch("firefox", "org.mozilla.firefox"), true)
  assert.equal(M.isAppMatch("org.mozilla.firefox", "firefox"), true)
  assert.equal(M.isAppMatch("Alacritty.desktop", "alacritty"), true)
  assert.equal(M.isAppMatch("com.mitchellh.ghostty", "com.mitchellh.ghostty"), true)
})

test("isAppMatch: different apps stay apart", () => {
  assert.equal(M.isAppMatch("vlc", "foot"), false)
  assert.equal(M.isAppMatch("", "foot"), false)
  assert.equal(M.isAppMatch("foot", ""), false)
  assert.equal(M.isAppMatch("com.vendor.app1", "com.vendor.app2"), false)
  assert.equal(M.isAppMatch("ai.storyteller.wordcraft", "ai.storyteller.gridcraft"), false)
  // no prefix guessing: JetBrains IDEs share "jetbrains-"
  assert.equal(M.isAppMatch("jetbrains-idea", "jetbrains-goland"), false)
  assert.equal(M.isAppMatch("jetbrains-idea-5c7acef6", "jetbrains-idea"), false)
})

test("isAppMatch reads a window's desktop entry before its app id", () => {
  // a Toolbox IDE: the class is StartupWMClass, the entry id carries a uuid
  const w = win("1", "jetbrains-idea", { desktopId: "jetbrains-idea-5c7acef6" })
  assert.equal(M.isAppMatch("jetbrains-idea-5c7acef6", w), true)
  assert.equal(M.isAppMatch("jetbrains-goland-4d5a0b99", w), false)
  assert.equal(M.isAppMatch("jetbrains-idea", w), true)
})

test("buildEntries: pins in order, windows in their pin, the rest open by app", () => {
  const ws = [
    win("a", "com.mitchellh.ghostty"),
    win("b", "chat-app"),
    win("c", "com.mitchellh.ghostty"),
    win("d", "music", { desktopId: "org.example.Music" }),
    win("e", "chat-app")
  ]
  const m = plain(M.buildEntries(["com.mitchellh.ghostty", "firefox.desktop"], ws))
  assert.deepEqual(m.pinned.map(e => [e.id, e.windows.map(w => w.address)]),
    [["com.mitchellh.ghostty", ["a", "c"]], ["firefox", []]])
  assert.deepEqual(m.open.map(e => [e.id, e.windows.map(w => w.address)]),
    [["chat-app", ["b", "e"]], ["org.example.Music", ["d"]]])
  assert.ok(m.pinned.every(e => e.pinned) && m.open.every(e => !e.pinned))
})

test("buildEntries: a pin listed twice shows once; a window with no id gets its own tile", () => {
  const m = plain(M.buildEntries(["foot", "Foot.desktop", "", null], [win("x", ""), win("y", "")]))
  assert.deepEqual(m.pinned.map(e => e.id), ["foot"])
  assert.deepEqual(m.open.map(e => e.windows.length), [1, 1])
})

test("buildEntries reads Qt lists and ignores bad input", () => {
  const m = plain(M.buildEntries({ length: 1, 0: "foot" }, { length: 1, 0: win("a", "foot") }))
  assert.equal(m.pinned[0].windows.length, 1)
  assert.deepEqual(plain(M.buildEntries(null, undefined)), { pinned: [], open: [] })
})

test("findEntry finds pinned and open entries by any spelling", () => {
  const m = M.buildEntries(["foot"], [win("a", "chat-app")])
  assert.equal(M.findEntry(m, "Foot.desktop").id, "foot")
  assert.equal(M.findEntry(m, "chat-app").id, "chat-app")
  assert.equal(M.findEntry(m, "nope"), null)
})

test("activateTarget: launch, focus the last used window, cycle when focused", () => {
  assert.deepEqual(plain(M.activateTarget({ windows: [] })), { action: "launch" })
  assert.deepEqual(plain(M.activateTarget(null)), { action: "launch" })
  const e = { windows: [win("a", "x", { focusedAt: 3 }), win("b", "x", { focusedAt: 7 }), win("c", "x")] }
  assert.deepEqual(plain(M.activateTarget(e)), { action: "focus", address: "b" })
  e.windows[1].focused = true
  assert.deepEqual(plain(M.activateTarget(e)), { action: "focus", address: "c" })
  e.windows[1].focused = false
  e.windows[2].focused = true
  assert.deepEqual(plain(M.activateTarget(e)), { action: "focus", address: "a" })
  // one window, focused: that window again
  assert.deepEqual(plain(M.activateTarget({ windows: [win("z", "x", { focused: true })] })), { action: "focus", address: "z" })
})

test("activateTarget: every window minimized → restore the newest one", () => {
  const e = { windows: [
    win("1", "foot", { minimized: true, minimizedAt: 200 }),
    win("2", "foot", { minimized: true, minimizedAt: 900 }),
    win("3", "foot", { minimized: true, minimizedAt: 0 })
  ] }
  assert.deepEqual(plain(M.activateTarget(e)), { action: "restore", address: "2" })
})

test("activateTarget: minimized windows are skipped while others stand", () => {
  // the most recently focused one is minimized: the next best that stands
  const e = { windows: [
    win("1", "foot", { focusedAt: 3 }),
    win("2", "foot", { focusedAt: 9, minimized: true, minimizedAt: 5 }),
    win("3", "foot", { focusedAt: 5 })
  ] }
  assert.deepEqual(plain(M.activateTarget(e)), { action: "focus", address: "3" })
  // cycling from the focused one never lands on a minimized window
  e.windows[2].focused = true
  assert.deepEqual(plain(M.activateTarget(e)), { action: "focus", address: "1" })
})

test("buildEntries: a minimized window stays in its app's entry", () => {
  const m = M.buildEntries(["foot"], [win("1", "foot", { minimized: true }), win("2", "vlc", { minimized: true })])
  assert.equal(m.pinned[0].windows.length, 1)
  assert.equal(m.open.length, 1)
  assert.equal(m.open[0].id, "vlc")
})
