// The launcher opens with what it knows (47b2): in the nested session, with a slow and a broken
// extension in the root, thumbnails that take seconds, a broken picture, a new one, a folder that
// goes away; an app, an extension and a shortcut that change count at the next opening; 30 openings
// leave no process behind. The limits are loose (the targets are 100 ms; here, a busy machine):
// they catch an opening that waits for a backend or a thumbnail again. Opt-in, as
// launcher-drag.test.mjs: `NAGI_TEST_NESTED=1 node --test tests/nested/launcher-speed.test.mjs`.
import "../env-guard.mjs"
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, renameSync, copyFileSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const dev = join(repo, "dev/bin/nagi-dev")
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 40000 })
const on = process.env.NAGI_TEST_NESTED === "1" && nested("run", "nagi", "launcher", "status", "--json").status === 0
const skip = on ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"
const sleep = ms => new Promise(r => setTimeout(r, ms))
const WINDOW = 400, CONTENT = 600

let temp, pid
const ipc = (...a) => spawnSync("qs", ["ipc", "--pid", String(pid), "call", "nagi", ...a], { encoding: "utf8" }).stdout.trim()
const status = () => JSON.parse(ipc("launcherStatus"))
async function until(check, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const v = check()
    if (v) return v
  }
  return check()
}
async function open(key = "") {
  assert.equal(ipc("launcher", "open", key), "")
  await sleep(250)
  const s = await until(() => { const x = status(); return x.timing.content ? x : null })
  assert.ok(s, "no content: " + key)
  return s
}
const close = async () => { ipc("launcher", "close", ""); await sleep(200) }
function extension(id, name, body, command = {}) {
  const d = join(temp, "config/launcher/extensions", id)
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, "backend.sh"), "#!/bin/sh\n" + body)
  chmodSync(join(d, "backend.sh"), 0o755)
  writeFileSync(join(d, "manifest.json"), JSON.stringify({ name, icon: "file", commands: [{ id: "a", name, mode: "list", ...command }] }))
}
const children = () => spawnSync("ps", ["--ppid", String(pid), "-o", "args="], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean)
const rss = () => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]) / 1024

before(async () => {
  if (!on) return
  temp = mkdtempSync(join(tmpdir(), "nagi-launcher-speed-"))
  for (const d of ["caps", "cache", "data/applications", "config"]) mkdirSync(join(temp, d), { recursive: true })
  assert.equal(spawnSync("magick", ["-size", "3440x1440", "plasma:navy-gray", join(temp, "caps/p0.png")]).status, 0, "magick")
  for (let i = 1; i < 60; i++) copyFileSync(join(temp, "caps/p0.png"), join(temp, "caps/p" + i + ".png"))
  writeFileSync(join(temp, "caps/broken.png"), "not a picture")
  extension("t-slow", "Test Slow", `sleep 3\necho '{"items":[{"id":"x","title":"emoji slow one","actions":[{"title":"Copy","type":"copy","text":"x"}]}]}'\n`, { root: true, search: "backend", minQuery: 1, timeoutMs: 8000 })
  extension("t-broken", "Test Broken", "exit 3\n", { root: true, search: "backend", minQuery: 1 })
  const r = nested("shell-restart", "NAGI_CAPTURES_DIR=" + join(temp, "caps"), "NAGI_THUMBNAIL_DIR=" + join(temp, "cache"),
    "NAGI_CONFIG_DIR=" + join(temp, "config"), "XDG_DATA_HOME=" + join(temp, "data"))
  assert.equal(r.status, 0, r.stderr)
  pid = await until(() => {
    const l = JSON.parse(spawnSync("qs", ["list", "-a", "-j"], { encoding: "utf8" }).stdout || "[]")
    return l.find(x => x.config_path === join(repo, "shell/shell.qml"))?.pid
  })
  await until(() => { try { return status().extensions.includes("t-slow") } catch { return false } }, 15000)
  await sleep(1500)
})
after(() => {
  if (!on) return
  ipc("launcher", "close", "")
  nested("shell-restart")
  rmSync(temp, { recursive: true, force: true })
})

test("nested: the window and the content are there at once, whatever the backends do", { skip, timeout: 60000 }, async () => {
  const late = []
  const median = a => a.sort((x, y) => x - y)[a.length >> 1]
  for (const key of ["", "nagi/nagi", "nagi/theme", "screenshots/screenshots", "clipboard/clipboard", "emoji/emoji"]) {
    const w = [], c = []
    for (let i = 0; i < 4; i++) {
      const t = (await open(key)).timing
      if (i > 0) {
        w.push(t.window - t.open)
        c.push(t.content - t.open)
      }
      await close()
    }
    if (median(w) > WINDOW || median(c) > CONTENT) late.push(`${key || "root"}: ${median(w)} / ${median(c)} ms`)
  }
  assert.deepEqual(late, [])
})

test("nested: a slow (3 s) and a broken extension in the root: the rest of a search is there before", { skip, timeout: 30000 }, async () => {
  await open()
  assert.equal(nested("type", "--on", "layer:nagi-launcher", "emo").status, 0)
  const s = status()
  assert.equal(s.query, "emo")
  assert.ok(s.titles.includes("Emoji"), "the commands wait for the slow one: " + s.titles)
  assert.ok(!s.titles.includes("emoji slow one"))
  assert.ok(await until(() => status().titles.includes("emoji slow one")), "the slow one never came")
  await close()
})

test("nested: Screenshots: every picture listed, a new one comes in, a broken one, the folder goes", { skip, timeout: 60000 }, async () => {
  let s = await open("screenshots/screenshots")
  assert.equal(s.total, 61)
  assert.ok(await until(() => status().thumbnails === 60, 30000), "thumbnails: " + status().thumbnails)
  const chosen = await until(() => { nested("key", "--on", "layer:nagi-launcher", "Right"); const x = status(); return x.selected !== x.items[0] && x.selected })
  copyFileSync(join(temp, "caps/p0.png"), join(temp, "caps/new.png"))
  s = await until(() => { const x = status(); return x.total === 62 ? x : null })
  assert.ok(s, "the new picture isn't listed")
  assert.match(s.items[0], /new\.png/)
  assert.equal(s.selected, chosen, "the selection moved")
  assert.ok(await until(() => status().thumbnails === 61), "the new one's thumbnail")
  renameSync(join(temp, "caps"), join(temp, "away"))
  assert.ok(await until(() => status().total === 0), "the folder went away")
  await close()
  renameSync(join(temp, "away"), join(temp, "caps"))
  s = await open("screenshots/screenshots")
  assert.ok(await until(() => status().total === 62), "the folder is back")
  await close()
})

test("nested: an app installed, an extension made and a shortcut set count at the next opening", { skip, timeout: 40000 }, async () => {
  await open()
  await close()
  writeFileSync(join(temp, "data/applications/nagi-test-new.desktop"), "[Desktop Entry]\nType=Application\nName=Nagi Test New\nExec=true\n")
  extension("t-new", "Test New", `echo '{"items":[]}'\n`)
  const set = nested("run", "env", "NAGI_CONFIG_DIR=" + join(temp, "config"), "nagi", "launcher", "shortcuts", "set", "t-new/a", "HYPR + SHIFT + F9")
  assert.equal(set.status, 0, set.stderr + set.stdout)
  await sleep(1500)
  await open()
  assert.equal(nested("type", "--on", "layer:nagi-launcher", "test new").status, 0)
  await sleep(300)
  const s = status()
  assert.ok(s.titles.includes("Nagi Test New"), "the app: " + s.titles)
  assert.ok(s.titles.includes("Test New"), "the extension: " + s.titles)
  assert.deepEqual(s.caps["t-new/a"], ["HYPR", "Shift", "F9"])
  await close()
})

test("nested: 30 openings leave no process and no memory behind", { skip, timeout: 60000 }, async () => {
  const keys = ["", "nagi/nagi", "screenshots/screenshots", "clipboard/clipboard", "files/files"]
  const round = async n => {
    for (let i = 0; i < n; i++) {
      ipc("launcher", "open", keys[i % keys.length])
      await sleep(250)
      ipc("launcher", "close", "")
      await sleep(80)
    }
    await sleep(6000)
  }
  await round(10)
  const p = children(), m = rss()
  await round(30)
  assert.deepEqual(children().sort(), p.sort())
  assert.ok(rss() - m < 60, `memory: ${Math.round(m)} → ${Math.round(rss())} MB`)
})
