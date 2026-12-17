// shell/menu/js/actions.js and items.js: actions per kind of item.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { tree, plain, load, maker, Items } from "./fixture.mjs"

const A = load("menu/js/actions.js")
const titles = item => plain(item.actions.map(a => a.title))
const keys = item => plain(item.actions.map(a => a.key))
const raws = (list, w = []) => plain(Items.fromRaws("ext", list, A.list, m => w.push(m)))

test("a menu command: run, copy, favorite", () => {
  const { byId } = tree()
  const item = maker(["capture.region"])(byId["capture.region"])
  assert.deepEqual(titles(item), ["Run Command", "Copy Command", "Remove from Favorites"])
  assert.deepEqual(plain(item.actions[0].argv), ["nagi", "capture", "ui", "region"])
  assert.equal(item.actions[1].text, "nagi capture ui region")
  assert.equal(item.right, "nagi capture ui region")
})

test("a category: open (push), copy the command that opens it, favorite", () => {
  const { byId } = tree()
  const item = maker()(byId["configure.display"])
  assert.deepEqual(titles(item), ["Open", "Copy Command", "Add to Favorites"])
  assert.equal(item.actions[0].type, "push")
  assert.equal(item.actions[1].text, "nagi menu open configure.display")
})

test("an app: open, pin, desktop file path, favorite, uninstall (asks)", () => {
  const { byId } = tree()
  const item = maker([], { foot: "/usr/share/applications/foot.desktop" })(byId["app:foot"])
  assert.deepEqual(titles(item), ["Open", "Pin to Dock", "Copy Desktop File Path", "Add to Favorites", "Uninstall"])
  assert.deepEqual(plain(item.actions[1].argv), ["nagi", "dock", "pin", "foot"])
  assert.equal(item.actions[2].text, "/usr/share/applications/foot.desktop")
  assert.deepEqual(plain(item.actions[4].argv), ["nagi", "pkg", "remove", "foot"])
  assert.ok(item.actions[4].confirm)
  assert.deepEqual(titles(maker()(byId["app:foot"])), ["Open", "Pin to Dock", "Add to Favorites", "Uninstall"])
})

test("a file: open, editor, folder, copy path, trash (asks)", () => {
  const [item] = raws([{ id: "a.txt", kind: "file", title: "a.txt", path: "/t/a.txt" }])
  assert.deepEqual(titles(item), ["Open", "Open in Editor", "Show in Folder", "Copy Path", "Move to Trash"])
  assert.deepEqual(keys(item), ["", "ctrl e", "ctrl o", "ctrl c", "ctrl shift d"])
  assert.equal(item.id, "ext:ext:a.txt")
  assert.deepEqual(plain(item.actions[4].argv), ["nagi", "trash", "put", "/t/a.txt"])
  assert.deepEqual(plain(A.confirmSpec(item.actions[4], item.title)),
    { title: "Move to Trash?", detail: "a.txt", button: "Move to Trash" })
  assert.equal(A.confirmSpec(item.actions[0], item.title), null)
})

test("the shipped keys are valid, unique per item and not the menu's own", () => {
  const { byId } = tree()
  const all = [maker([], { foot: "/p" })(byId["app:foot"]), maker()(byId.capture), maker()(byId["capture.region"]),
               raws([{ id: "f", kind: "file", title: "f", path: "/f" }])[0]]
  for (const item of all) {
    const used = item.actions.map(a => a.key).filter(k => k)
    assert.equal(new Set(used).size, used.length, item.id)
    for (const k of used) {
      assert.ok(A.parseKey(k), k)
      assert.ok(!["ctrl k", "ctrl n", "ctrl p"].includes(k))
    }
  }
})

test("keys: parse, cap, match", () => {
  assert.equal(A.keyLabel("ctrl shift d"), "ctrl shift D")
  assert.equal(A.keyLabel("shift d"), "")
  assert.equal(A.parseKey("ctrl enter"), null)
  const list = [{ key: "" }, { key: "ctrl c" }, { key: "ctrl shift d" }]
  assert.equal(A.find(list, true, false, false, "C"), 1)
  assert.equal(A.find(list, true, true, false, "D"), 2)
  assert.equal(A.find(list, true, false, false, "D"), -1)
})

test("an extension's own actions: checked, favorites dropped, bad ones warned", () => {
  const w = []
  const [item] = raws([{ id: "x", title: "X", actions: [
    { title: "Go", type: "run", argv: ["echo", "a b"] },
    { title: "Copy", type: "copy", text: "t", key: "ctrl c" },
    { title: "Fav", type: "favorite" },
    { title: "Web", type: "open", target: "https://example.org", confirm: true, key: "ctrl k" },
    { title: "More", type: "push", items: [] },
    { title: "Shell", type: "run", argv: "echo hi" },
    { title: "?", type: "exec" },
    { type: "copy", text: "no title" }
  ] }], w)
  assert.deepEqual(titles(item), ["Go", "Copy", "Web", "More"])
  assert.equal(item.actions[2].key, "")
  assert.deepEqual(plain(A.confirmSpec(item.actions[2], "X")), { title: "Web?", detail: "X", button: "Web" })
  assert.equal(w.length, 4)
})

test("items without id, title, an absolute path or an action are left out", () => {
  const w = []
  assert.deepEqual(raws([null, { title: "t" }, { id: "a", title: "A" }, { id: "b", title: "B", kind: "file", path: "rel" }], w), [])
  assert.equal(w.length, 4)
  assert.equal(raws([{ id: "a", kind: "file", title: "a", path: "/a" }, { id: "a", kind: "file", title: "2", path: "/b" }]).length, 1)
})

test("what an action does: nagi is this repo's, open goes through nagi open, no shell", () => {
  assert.deepEqual(plain(A.plan({ type: "run", argv: ["nagi", "about"] }, "/r/nagi").argv), ["/r/nagi", "about"])
  assert.deepEqual(plain(A.plan({ type: "run", argv: ["echo", "$HOME; x"] }, "/r/nagi").argv), ["echo", "$HOME; x"])
  assert.deepEqual(plain(A.plan({ type: "open", target: "/t/a" }, "/r/nagi").argv), ["/r/nagi", "open", "/t/a"])
  assert.equal(A.plan({ type: "copy", text: "x" }).type, "copy")
  assert.equal(A.plan({ type: "push", level: "capture" }).level, "capture")
  assert.equal(A.plan({ type: "favorite" }).type, "favorite")
})
