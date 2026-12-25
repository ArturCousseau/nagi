// 47b: the same thing has the same color in the launcher and in Settings.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"

const read = p => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url), "utf8"))
const page = id => read(`default/nagi/settings-pages/${id}.json`).tint
const command = key => {
  const [ext, id] = key.split("/")
  const m = read(`shell/launcher/extensions/${ext}/manifest.json`)
  return m.commands.find(c => c.id === id).tint || m.tint || "neutral"
}
const NAMES = ["neutral", "blue", "cyan", "purple", "green", "orange", "yellow"]

test("commands and menu items have the color of their settings page", () => {
  for (const [key, id] of [["screenshots/screenshots", "capture"], ["nagi/capture", "capture"], ["nagi/theme", "appearance"],
    ["nagi/wallpaper", "appearance"], ["nagi/suspend", "power"], ["nagi/shutdown", "power"], ["nagi/about", "about"], ["nagi/nagi", "general"]])
    assert.equal(command(key), page(id), key)
  const tints = {}
  const walk = (list, inherited) => {
    for (const n of list) {
      tints[n.id] = n.tint || inherited
      if (n.children) walk(n.children, tints[n.id])
    }
  }
  walk(read("default/nagi/menu.json").items, "neutral")
  for (const [id, p] of [["capture.screenshots", "capture"], ["capture.settings", "capture"], ["settings", "general"], ["install.theme", "appearance"],
    ["install.applet", "bar"], ["toggle.nightlight", "displays"], ["toggle.magnify", "dock"], ["toggle.dnd", "notifications"],
    ["toggle.stay-awake", "power"], ["toggle.mute", "sound"]])
    assert.equal(tints[id], page(p), id)
  for (const t of Object.values(tints)) assert.ok(NAMES.includes(t), t)
})

test("every native extension says its color", () => {
  for (const id of readdirSync(new URL("../../shell/launcher/extensions/", import.meta.url)))
    if (id !== "nagi") assert.ok(NAMES.includes(read(`shell/launcher/extensions/${id}/manifest.json`).tint), id)
})
