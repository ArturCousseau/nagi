// The disks' trashes (js/trash.js) and `nagi trash` over them, on temporary folders only:
// NAGI_TRASH_DIR and NAGI_TRASH_MOUNTS never let the real trash or disks be read.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, symlinkSync, existsSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "./load.mjs"

const T = load("dock/js/trash.js")
const nagi = fileURLToPath(new URL("../../bin/nagi", import.meta.url))
const uid = process.getuid()

test("disks: block devices only, escapes read", () => {
  const text = ["/dev/nvme0n1p2 / btrfs rw 0 0", "proc /proc proc rw 0 0", "tmpfs /tmp tmpfs rw 0 0",
    "server:/x /mnt/nfs nfs4 rw 0 0", "/dev/sda1 /run/media/me/USB\\040DISK vfat rw 0 0",
    "/dev/loop0 /snap/x squashfs ro 0 0", "/dev/sda1 /run/media/me/USB\\040DISK vfat rw 0 0"].join("\n")
  assert.deepEqual(plain(T.disks(text)), ["/", "/run/media/me/USB DISK"])
  assert.deepEqual(plain(T.names(["/", "/a/USB", "/b/USB", "/home", "/srv/data"])), ["System", "/a/USB", "/b/USB", "home", "data"])
})

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-trash-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const mounts = join(dir, "mounts")
  const home = join(dir, "home-trash")
  const put = (trash, name, path) => {
    for (const d of ["files", "info"]) mkdirSync(join(trash, d), { recursive: true })
    writeFileSync(join(trash, "files", name), "x")
    writeFileSync(join(trash, "info", name + ".trashinfo"), "[Trash Info]\nPath=" + path + "\nDeletionDate=2026-12-01T10:00:00\n")
  }
  const usb = join(dir, "USB"), data = join(dir, "data"), plainDisk = join(dir, "empty"), bad = join(dir, "bad")
  for (const d of [usb, data, plainDisk, bad]) mkdirSync(d)
  put(home, "a.txt", "/somewhere/a.txt")
  put(join(usb, ".Trash-" + uid), "photo.jpg", "DCIM/photo%20one.jpg")
  put(join(usb, ".Trash-" + uid), "b", "b")
  // the shared form, with its sticky bit
  put(join(data, ".Trash", String(uid)), "c", "c")
  chmodSync(join(data, ".Trash"), 0o1777)
  // without it, and a symlink: neither counts
  put(join(bad, ".Trash", String(uid)), "d", "d")
  chmodSync(join(bad, ".Trash"), 0o755)
  symlinkSync(home, join(bad, ".Trash-" + uid))
  const mount = (...list) => writeFileSync(mounts, list.map((m, i) => "/dev/fake" + i + " " + m + " ext4 rw 0 0").join("\n") + "\n")
  mount(usb, data, plainDisk, bad)
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_TRASH_DIR: home, NAGI_TRASH_MOUNTS: mounts, NAGI_NESTED: "1" }
  const run = (extra, ...args) => spawnSync(nagi, ["trash", ...args], { encoding: "utf8", env: { ...env, ...extra } })
  const list = () => JSON.parse(run({}, "list", "--json").stdout)
  return { dir, home, usb, data, env, run, list, mount }
}

test("list and count: the home trash and each mounted disk's", t => {
  const { run, list, mount, usb, data } = setup(t)
  const l = list()
  assert.equal(l.total, 4)
  assert.equal(l.realMounts, false)
  assert.deepEqual(l.locations.map(x => [x.name, x.count]), [["Home", 1], ["USB", 2], ["data", 1]])
  const photo = l.locations[1].items.find(i => i.path.endsWith("photo.jpg"))
  assert.equal(photo.original, join(usb, "DCIM/photo one.jpg"))
  assert.equal(photo.name, "photo one.jpg")
  assert.ok(l.watch.includes(usb))
  assert.equal(run({}, "count").stdout.trim(), "4")
  // unmounted: gone from the list
  mount(data)
  assert.deepEqual(list().locations.map(x => x.name), ["Home", "data"])
})

test("empty: one disk, the home trash, all; dry run; unknown names", t => {
  const { run, list, home, usb } = setup(t)
  assert.match(run({ NAGI_DRY_RUN: "1" }, "empty", "--all").stdout, /would empty: .*\(1 items\)\nwould empty: .*USB.*\(2 items\)/)
  assert.equal(list().total, 4)
  assert.equal(run({}, "empty", "nowhere").status, 1)
  assert.equal(run({}, "empty", "usb").stdout.trim(), "nagi: emptied the trash (2 items)")
  assert.deepEqual(list().locations.map(x => x.count), [1, 0, 1])
  assert.deepEqual(readdirSync(join(usb, ".Trash-" + uid, "info")), [])
  assert.match(run({}, "empty", usb + "/").stdout, /already empty/)
  assert.equal(run({}, "empty").stdout.trim(), "nagi: emptied the trash (1 items)")
  assert.equal(readdirSync(join(home, "files")).length, 0)
  assert.equal(run({}, "empty", "--all").stdout.trim(), "nagi: emptied the trash (1 items)")
  assert.equal(list().total, 0)
})

test("a symlink in a trash is removed, not what it points to", t => {
  const { run, home, dir } = setup(t)
  mkdirSync(join(dir, "keep"))
  writeFileSync(join(dir, "keep/f"), "x")
  symlinkSync(join(dir, "keep"), join(home, "files/link"))
  run({}, "empty")
  assert.ok(existsSync(join(dir, "keep/f")))
})

test("a test trash never reads the real disks", t => {
  const { run } = setup(t)
  const alone = JSON.parse(run({ NAGI_TRASH_MOUNTS: "" }, "list", "--json").stdout)
  assert.deepEqual(alone.locations.map(x => x.name), ["Home"])
  assert.equal(alone.realMounts, false)
})

test("watch: a line now, and one after each change (a disk's trash, a mount going)", async t => {
  const { usb, data, env, mount } = setup(t)
  const child = spawn(nagi, ["trash", "watch"], { env, stdio: ["ignore", "pipe", "inherit"] })
  t.after(() => child.kill("SIGTERM"))
  let buffer = ""
  const lines = []
  child.stdout.on("data", d => {
    buffer += d
    const parts = buffer.split("\n")
    buffer = parts.pop()
    lines.push(...parts.map(p => JSON.parse(p)))
  })
  const until = async total => {
    for (let i = 0; i < 100; i++) {
      if (lines.length && lines.at(-1).total === total) return lines.at(-1)
      await new Promise(r => setTimeout(r, 50))
    }
    assert.fail("no line with " + total + " items, last " + lines.at(-1)?.total)
  }
  await until(4)
  writeFileSync(join(usb, ".Trash-" + uid, "files/new"), "x")
  await until(5)
  mount(data)
  assert.deepEqual((await until(2)).locations.map(l => l.name), ["Home", "data"])
  mount(usb, data)
  await until(5)
})
