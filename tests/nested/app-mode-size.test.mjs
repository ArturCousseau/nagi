// The size a chosen "float" opens at, with fake windows in the nested session: what the app
// asks for, and 360×240 for one that asks for less. Opt-in, as launcher-drag.test.mjs:
// `NAGI_TEST_NESTED=1 node --test tests/nested/app-mode-size.test.mjs`.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, spawn } from "node:child_process"
import { mkdirSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const dev = join(repo, "dev/bin/nagi-dev")
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", timeout: 40000 })
const on = process.env.NAGI_TEST_NESTED === "1" && nested("run", "true").status === 0
const skip = on ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"
const sleep = ms => new Promise(r => setTimeout(r, ms))
const apps = join(process.env.XDG_RUNTIME_DIR || "/tmp", "nagi-dev/nested/xdg/data/applications")
const made = []

// a class of its own each run: Hyprland remembers a floating size by class and title
async function opened(name, size) {
  const id = "fake." + name + process.pid
  const file = join(apps, id + ".desktop")
  mkdirSync(apps, { recursive: true })
  writeFileSync(file, `[Desktop Entry]\nType=Application\nName=${id}\nExec=true\n`)
  assert.equal(nested("run", "nagi", "app", "mode", id, "float").status, 0)
  const child = spawn(dev, ["nested", "run", "python3", join(repo, "tests/windows/fake-window.py"), id, "--size", size], { stdio: "ignore" })
  made.push({ id, file, child })
  for (let i = 0; i < 50; i++, await sleep(200)) {
    const w = JSON.parse(nested("run", "hyprctl", "clients", "-j").stdout).find(c => c.class === id)
    if (w) return { floating: w.floating, size: w.size.join("x") }
  }
  assert.fail(id + " did not open")
}

after(() => {
  for (const { id, file } of made) {
    nested("run", "nagi", "app", "mode", id, "auto")
    spawnSync("pkill", ["-f", "fake-window.py " + id.replace(/\./g, "\\.")])
    rmSync(file, { force: true })
  }
})

test("nested: a float opens at the size the app asks for", { skip }, async () => {
  assert.deepEqual(await opened("narrow", "380x500"), { floating: true, size: "380x500" })
})

test("nested: under 360×240 it is widened to it", { skip }, async () => {
  assert.deepEqual(await opened("tiny", "200x150"), { floating: true, size: "360x240" })
})
