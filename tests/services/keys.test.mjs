// shell/services/js/keys.js: `hyprctl binds -j` → what `nagi keys` lists
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const K = load("services/js/keys.js")
const bind = (modmask, key, description, more) => Object.assign({ modmask, key, keycode: 0, submap: "", description }, more)

test("combos: modifiers in order, mouse names, binds by key code", () => {
  const list = plain(K.list([
    bind(64 | 1, "RETURN", "Browser"),
    bind(64 | 4 | 8, "TAB", "Overview"),
    bind(0, "XF86AudioMute", "Mute", { locked: true }),
    bind(64, "mouse:272", "Move window", { mouse: true }),
    bind(8, "", "This app"),
    bind(64, "X", ""),
  ]))
  assert.deepEqual(list.map(e => e.keys),
    ["SUPER + SHIFT + RETURN", "SUPER + CTRL + ALT + TAB", "XF86AudioMute", "SUPER + left button", "ALT + (by key code)"])
  assert.equal(list[2].locked, true)
})

test("conflicts: the same keys twice; press and release apart; unnamed keys left out", () => {
  const list = K.list([
    bind(64, "q", "Close window"), bind(64, "Q", "Quit"),
    bind(8, "ALT_L", "Release", { release: true }), bind(8, "ALT_L", "Press"),
    bind(8, "", "A"), bind(8, "", "B"),
  ])
  assert.deepEqual(plain(K.conflicts(list)), [{ keys: "SUPER + q", descriptions: ["Close window", "Quit"] }])
})

test("markdown and table", () => {
  const list = K.list([bind(8, "ALT_L", "Switch | now", { release: true })])
  assert.equal(K.markdown(list).split("\n")[2], "| `ALT + ALT_L` | Switch \\| now | on release |")
  assert.equal(K.table(list), "ALT + ALT_L  Switch | now")
})
