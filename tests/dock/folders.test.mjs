// shell/dock/js/folders.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const F = load("dock/js/folders.js")
const HOME = "/home/u"

test("expand and contract: ~, trailing slashes, trash", () => {
  assert.equal(F.expand("~/Downloads/", HOME), "/home/u/Downloads")
  assert.equal(F.expand("~", HOME), "/home/u")
  assert.equal(F.expand("Trash", HOME), "trash")
  assert.equal(F.expand("  ", HOME), "")
  assert.equal(F.contract("/home/u/Downloads", HOME), "~/Downloads")
  assert.equal(F.contract("/home/user2/x", HOME), "/home/user2/x")
  assert.equal(F.contract("/srv/share/", HOME), "/srv/share")
  assert.equal(F.baseName("/home/u/Downloads"), "Downloads")
  assert.equal(F.baseName("trash"), "Trash")
})

test("normalize: defaults and bad values", () => {
  assert.deepEqual(plain(F.normalize({ path: "~/Downloads" })), { path: "~/Downloads", sort: "modified", view: "grid" })
  assert.deepEqual(plain(F.normalize({ path: "trash" })), { path: "trash", sort: "modified", view: "list" })
  assert.deepEqual(plain(F.normalize({ path: "~/x", sort: "colour", view: "tiles" })), { path: "~/x", sort: "modified", view: "grid" })
  assert.deepEqual(plain(F.normalize("~/x")), { path: "~/x", sort: "modified", view: "grid" })
  assert.equal(F.normalize({ sort: "name" }), null)
  assert.equal(F.normalize(null), null)
})

const apply = (list, op, path, opts) => plain(F.apply(list, op, path, opts, HOME))
const base = [{ path: "~/Downloads", sort: "modified", view: "grid" }, { path: "trash", sort: "modified", view: "list" }]

test("pin-folder: added at the end, written with ~", () => {
  const r = apply(base, "pin", "/home/u/Projects/", {})
  assert.equal(r.changed, true)
  assert.deepEqual(r.folders[2], { path: "~/Projects" })
  assert.deepEqual(apply(base, "pin", "/srv/x", { sort: "name", view: "list" }).folders[2], { path: "/srv/x", sort: "name", view: "list" })
})

test("pin-folder on a pinned folder: options change it, none is an error", () => {
  const r = apply(base, "pin", "/home/u/Downloads", { sort: "size" })
  assert.deepEqual(r.folders[0], { path: "~/Downloads", sort: "size", view: "grid" })
  assert.equal(r.folders.length, 2)
  assert.match(apply(base, "pin", "~/Downloads/", {}).error, /already pinned/)
  assert.equal(apply(base, "pin", "~/Downloads", { view: "grid" }).changed, false)
})

test("pin-folder refuses bad options; unpin-folder; unknown op", () => {
  assert.match(apply(base, "pin", "~/x", { sort: "colour" }).error, /sort must be/)
  assert.match(apply(base, "pin", "~/x", { view: "tiles" }).error, /view must be/)
  assert.deepEqual(apply(base, "unpin", "TRASH").folders, [base[0]])
  assert.match(apply(base, "unpin", "~/Music").error, /not pinned/)
  assert.match(apply(base, "swap", "~/x").error, /unknown command/)
  assert.match(apply(base, "pin", "").error, /no folder/)
})

test("kinds and icons by extension; folders first", () => {
  assert.equal(F.kindOf({ name: "a.PNG" }), "image")
  assert.equal(F.kindOf({ name: "notes.md" }), "text")
  assert.equal(F.kindOf({ name: "x.tar.gz" }), "archive")
  assert.equal(F.kindOf({ name: "README" }), "file")
  assert.equal(F.kindOf({ name: ".hidden" }), "file")
  assert.equal(F.kindOf({ name: "photos.jpg", isDir: true }), "folder")
  assert.equal(F.iconFor({ name: "a.pdf" }), "application-pdf")
  assert.equal(F.hasThumbnail({ name: "clip.mp4" }), true)
  assert.equal(F.hasThumbnail({ name: "notes.txt" }), false)
})

const items = [
  { name: "b.txt", isDir: false, size: 10, modified: 300 },
  { name: "A.png", isDir: false, size: 500, modified: 100 },
  { name: "zdir", isDir: true, size: 4096, modified: 50 },
  { name: "c.zip", isDir: false, size: 500, modified: 200 },
  { name: "adir", isDir: true, size: 4096, modified: 400 }
]
test("compareNames: natural order, case ignored", () => {
  const sorted = ["document-10.odt", "Document-2.odt", "document-1.odt", "a", "B", "doc"].sort((a, b) => F.compareNames(a, b))
  assert.deepEqual(sorted, ["a", "B", "doc", "document-1.odt", "Document-2.odt", "document-10.odt"])
  assert.equal(F.compareNames("x", "x"), 0)
})

const names = (sort) => plain(F.sortItems(items, sort)).map(i => i.name)

test("sortItems: folders first, then by the sort key, ties by name", () => {
  assert.deepEqual(names("name"), ["adir", "zdir", "A.png", "b.txt", "c.zip"])
  assert.deepEqual(names("modified"), ["adir", "zdir", "b.txt", "c.zip", "A.png"])
  assert.deepEqual(names("size"), ["adir", "zdir", "A.png", "c.zip", "b.txt"])
  assert.deepEqual(names("kind"), ["adir", "zdir", "c.zip", "A.png", "b.txt"])
  assert.deepEqual(names("bogus"), names("modified"))
  assert.equal(items[0].name, "b.txt")
})

test("parseTrashInfo: decoded path, local deletion date", () => {
  const r = F.parseTrashInfo("[Trash Info]\nPath=/home/u/My%20File%C3%A9.txt\nDeletionDate=2026-11-28T14:05:09\n")
  assert.equal(r.path, "/home/u/My Fileé.txt")
  assert.equal(r.deleted, new Date(2026, 10, 28, 14, 5, 9).getTime())
  assert.equal(F.parseTrashInfo("[Other]\nPath=/x\n"), null)
  assert.equal(F.parseTrashInfo(""), null)
  assert.ok(Number.isNaN(F.parseTrashInfo("[Trash Info]\nPath=/x\nDeletionDate=yesterday").deleted))
  assert.equal(F.parseTrashInfo("[Trash Info]\r\nPath=/bad%ZZ\r\n").path, "/bad%ZZ")
})

test("thumbnail path and the URI it hashes", () => {
  assert.equal(F.fileUri("/home/u/My File (1).png"), "file:///home/u/My%20File%20%281%29.png")
  assert.equal(F.thumbnailPath("/home/u/.cache/thumbnails", "large", "ABC"), "/home/u/.cache/thumbnails/large/abc.png")
  assert.equal(F.thumbnailPath("/c", "", "x"), "/c/normal/x.png")
})

test("labels: count, size, relative date, detail", () => {
  assert.equal(F.countLabel(1), "1 item")
  assert.equal(F.countLabel(24), "24 items")
  assert.equal(F.countLabel(-3), "0 items")
  assert.equal(F.sizeLabel(512), "512 B")
  assert.equal(F.sizeLabel(1400), "1.4 kB")
  assert.equal(F.sizeLabel(23000000), "23 MB")
  assert.equal(F.sizeLabel(1234567890), "1.2 GB")
  const now = new Date(2026, 11, 2, 15, 0, 0).getTime()
  const at = (d, h, m) => new Date(2026, 11, d, h, m || 0).getTime()
  assert.equal(F.relativeTime(now - 20000, now), "just now")
  assert.equal(F.relativeTime(now - 5 * 60000, now), "5 min ago")
  assert.equal(F.relativeTime(at(2, 9), now), "6 h ago")
  assert.equal(F.relativeTime(at(1, 23), now), "yesterday")
  assert.equal(F.relativeTime(at(28 - 30, 10), now), "4 days ago")
  assert.equal(F.relativeTime(new Date(2026, 10, 12).getTime(), now), "12 nov")
  assert.equal(F.relativeTime(new Date(2025, 10, 12).getTime(), now), "12 nov 2025")
  assert.equal(F.relativeTime(NaN, now), "")
  assert.equal(F.detailLabel({ isDir: false, size: 1400, modified: now - 5 * 60000 }, now), "1.4 kB · 5 min ago")
  assert.equal(F.detailLabel({ isDir: true, size: 4096, modified: now - 5 * 60000 }, now), "5 min ago")
})

test("move: a folder's place, its options kept", () => {
  const list = [{ path: "~/a", sort: "name" }, { path: "~/b" }, { path: "trash", view: "list" }]
  const r = plain(F.apply(list, "move", "trash", { position: "1" }, "/home/x"))
  assert.deepEqual(r.folders, [list[2], list[0], list[1]])
  assert.equal(r.changed, true)
  assert.equal(F.apply(list, "move", "~/a", { position: "1" }, "/home/x").changed, false)
  assert.match(F.apply(list, "move", "~/c", { position: "1" }, "/home/x").error, /not pinned/)
})
