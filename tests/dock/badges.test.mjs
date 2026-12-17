// shell/dock/js/badges.js, with model.js's identity. Spellings in the cases come from
// omadock's notification-identity test (inputs only).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const M = load("dock/js/model.js")
const B = load("dock/js/badges.js")
const match = (a, b) => M.isAppMatch(a, b)

const app = (id, name, appIds) => ({ id, name: name || id, appIds: appIds || [] })
const DOCK = [
  app("com.mitchellh.ghostty", "Ghostty", ["com.mitchellh.ghostty"]),
  app("foot", "Foot", ["foot"]),
  app("footclient", "Foot Client", ["footclient"]),
  app("org.mozilla.firefox", "Firefox", ["firefox"]),
  app("claude", "Claude"),
  app("code", "Visual Studio Code"),
  app("cursor", "Cursor"),
  app("jetbrains-idea", "IntelliJ IDEA"),
  app("jetbrains-goland", "GoLand"),
  app("org.gnome.Nautilus", "Files", ["org.gnome.Nautilus"])
]
const owner = (appName, desktopEntry) => B.ownerOf({ appName, desktopEntry: desktopEntry || "" }, DOCK, match)

test("the desktop-entry hint wins over the app name", () => {
  assert.equal(owner("Some Name", "org.mozilla.firefox"), "org.mozilla.firefox")
  assert.equal(owner("Firefox", "firefox.desktop"), "org.mozilla.firefox")
  assert.equal(owner("Ghostty", "com.mitchellh.ghostty"), "com.mitchellh.ghostty")
})

test("an app name as given: an id, a window's id, or the display name in any case", () => {
  assert.equal(owner("foot"), "foot")
  assert.equal(owner("footclient"), "footclient")
  assert.equal(owner("firefox"), "org.mozilla.firefox")
  assert.equal(owner("FIREFOX"), "org.mozilla.firefox")
  assert.equal(owner("Files"), "org.gnome.Nautilus")
  assert.equal(owner("nautilus"), "org.gnome.Nautilus")
  assert.equal(owner("IntelliJ IDEA"), "jetbrains-idea")
})

test("compound spellings reach their app through their words", () => {
  for (const [spelling, want] of [
    ["claude-code", "claude"],
    ["com.anthropic.claude", "claude"],
    ["cursor-bin", "cursor"],
    ["com.cursor.cursor", "cursor"],
    ["ghostty-gui", "com.mitchellh.ghostty"],
    ["ghostty", "com.mitchellh.ghostty"]
  ]) assert.equal(owner(spelling), want, spelling)
})

test("never a prefix, never another vendor's app", () => {
  assert.equal(owner("foo"), "")
  assert.equal(owner("footc"), "")
  assert.equal(owner("jetbrains-rustrover"), "")
  assert.equal(owner("jetbrains-goland"), "jetbrains-goland")
  assert.equal(owner("com.vendor.app2"), "")
  assert.equal(owner("windsurf"), "")
  assert.equal(owner("Nagi"), "")
  assert.equal(owner(""), "")
  assert.equal(B.ownerOf(null, DOCK, match), "")
})

test("words: split on . - _ and spaces, without generic words or short ones", () => {
  assert.deepEqual(plain(B.words("com.mitchellh.ghostty")), ["mitchellh", "ghostty"])
  assert.deepEqual(plain(B.words("github-copilot-cli")), ["copilot"])
  assert.deepEqual(plain(B.words("org.gnome.Nautilus.desktop")), ["nautilus"])
  assert.deepEqual(plain(B.words("")), [])
})

const n = (id, appName, time, extra) => Object.assign({ id, appName, desktopEntry: "", time, read: false }, extra || {})

test("counts: unread ones, per app; apps without any are left out", () => {
  const list = [n(1, "foot", 10), n(2, "foot", 11), n(3, "firefox", 12), n(4, "Nagi", 13),
    n(5, "foot", 14, { read: true })]
  assert.deepEqual(plain(B.counts(list, DOCK, {}, "", match)), { foot: 2, "org.mozilla.firefox": 1 })
})

test("counts: a clear hides what came before it, not what comes after", () => {
  const list = [n(1, "foot", 10), n(2, "foot", 20), n(3, "foot", 30)]
  assert.deepEqual(plain(B.counts(list, DOCK, { foot: 20 }, "", match)), { foot: 1 })
  assert.deepEqual(plain(B.counts(list, DOCK, { foot: 30 }, "", match)), {})
})

test("counts: the app with focus shows none", () => {
  const list = [n(1, "foot", 10), n(2, "firefox", 11)]
  assert.deepEqual(plain(B.counts(list, DOCK, {}, "foot", match)), { "org.mozilla.firefox": 1 })
})

test("counts read a Qt list and survive junk", () => {
  const qt = { length: 3, 0: n(1, "foot", 1), 1: null, 2: n(2, "foot", 2) }
  assert.deepEqual(plain(B.counts(qt, DOCK, null, "", match)), { foot: 2 })
  assert.deepEqual(plain(B.counts(undefined, DOCK, {}, "", match)), {})
})

test("label: the count, 9+ past nine, empty for none", () => {
  assert.equal(B.label(1), "1")
  assert.equal(B.label(9), "9")
  assert.equal(B.label(10), "9+")
  assert.equal(B.label(0), "")
  assert.equal(B.label("x"), "")
})
