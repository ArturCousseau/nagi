// shell/menu/js/tree.js and the shipped default/nagi/menu.json.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { Tree, tree, plain, load } from "./fixture.mjs"

const C = load("js/command.js")

test("the shipped tree builds without warnings, with its categories", () => {
  const { t, warnings } = tree()
  assert.deepEqual(warnings, [])
  assert.deepEqual(plain(t.root.children.map(c => c.label)),
    ["Capture", "Toggle", "Settings", "Install", "Remove", "Update", "System"])
  assert.equal(t.byId.capture.children.length, 5)
  assert.equal(t.byId.toggle.children.length, 6)
  assert.equal(t.byId.settings.kind, "action")
  assert.equal(t.byId.settings.command, "nagi settings open")
  assert.equal(t.byId.style, undefined)
  assert.equal(t.byId.configure, undefined)
})

test("every shipped action is a nagi command with an icon that exists", async () => {
  const { readFileSync } = await import("node:fs")
  const icons = JSON.parse(readFileSync(new URL("../../shell/icons/icons.json", import.meta.url), "utf8"))
  const { byId } = tree()
  for (const n of Object.values(byId)) {
    if (n.id === "" || n.kind === "app") continue
    assert.ok(typeof icons[n.icon] === "string", n.id + ": icon " + n.icon)
    if (n.kind === "action") assert.ok(C.resolve(n.command, "/x/nagi", "/h").argv, n.id)
  }
})

test("apps: by name, under the apps node, quoted when the id needs it", () => {
  // the shipped menu has no Apps node since 45d2 (the root searches apps); a user's menu.json may add one
  const { byId } = tree(undefined, [{ id: "apps", label: "Apps", icon: "apps", source: "apps" }])
  assert.deepEqual(plain(byId.apps.children.map(a => a.label)), ["Foot", "Google Maps", "OBS Studio"])
  assert.equal(byId["app:foot"].command, "nagi app launch foot")
  assert.equal(byId["app:Google Maps"].command, "nagi app launch 'Google Maps'")
  assert.deepEqual(plain(C.split(byId["app:Google Maps"].command)), ["nagi", "app", "launch", "Google Maps"])
})

test("broken nodes are left out with a warning", () => {
  const { t, warnings } = tree([], [
    { id: "a", label: "A", command: "nagi about" },
    { id: "a", label: "Again", command: "nagi about" },
    { id: "b", label: "B", command: "rm -rf x" },
    { id: "c", label: "C" },
    { id: "d", label: "D", command: "nagi about", children: [] },
    { id: "app:x", label: "X", command: "nagi about" },
    { label: "no id", command: "nagi about" },
    { id: "e", command: "nagi about" },
    7
  ])
  assert.deepEqual(plain(t.root.children.map(c => c.id)), ["a"])
  assert.equal(warnings.length, 8)
  assert.equal(Tree.build("nope", []).root.children.length, 0)
})

test("paths: chain, labels, and names from the command line", () => {
  // a user's menu.json may nest (the shipped one is one level deep since 45d2)
  const { byId } = tree([], [{ id: "configure", label: "Configure", children: [
    { id: "configure.display", label: "Display", children: [{ id: "configure.display.monitors", label: "Monitors", command: "nagi settings open displays" }] },
    { id: "configure.dock", label: "Dock", children: [{ id: "configure.dock.smart", label: "Smart", command: "nagi dock autohide smart" }] }] },
    { id: "capture", label: "Capture", children: [{ id: "capture.bar", label: "Bar", command: "nagi capture ui" }] }])
  assert.deepEqual(plain(Tree.chain(byId, "configure.display")), ["configure", "configure.display"])
  assert.deepEqual(plain(Tree.chain(byId, "")), [])
  assert.deepEqual(plain(Tree.pathLabels(byId, "configure.display")), ["Configure", "Display"])
  assert.equal(Tree.resolve(byId, "capture"), "capture")
  assert.equal(Tree.resolve(byId, "Configure/Display"), "configure.display")
  assert.equal(Tree.resolve(byId, "configure/dock"), "configure.dock")
  assert.equal(Tree.resolve(byId, ""), "")
  assert.equal(Tree.resolve(byId, "root"), "")
  assert.equal(Tree.resolve(byId, "capture.bar"), null)
  assert.equal(Tree.resolve(byId, "nope"), null)
  assert.equal(Tree.resolve(byId, "constructor"), null)
})
