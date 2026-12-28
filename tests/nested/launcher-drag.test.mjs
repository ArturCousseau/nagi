// SUPER + left button over the launcher moves the launcher, not the window behind it (47b, 47b2),
// on three monitors laid out as on a real desk: scales 1.25, 1.5 and 1, some left of and above
// 0,0. Real key and pointer events in the nested Hyprland. Opt-in, as alttab-release.test.mjs:
// `dev/bin/nagi-dev nested start --base`, then `NAGI_TEST_NESTED=1 node --test tests/nested/`.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dev = process.env.NAGI_TEST_DEV || fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nested = args => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 20000 })
const hypr = lua => nested(["run", "hyprctl", "eval", lua])
const json = args => {
  try { return JSON.parse(nested(["run", ...args]).stdout) } catch { return null }
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const status = process.env.NAGI_TEST_NESTED === "1" ? json(["nagi", "launcher", "status", "--json"]) : null
const skip = status ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"

async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const v = check()
    if (v) return v
  }
  return check()
}

const SCREENS = [["NAGI-A", "3440x1440", "-3000x-648", 1.25], ["NAGI-B", "1920x1080", "1280x-400", 1.5]]

test("nested: SUPER + left button moves the launcher on every monitor, the window behind stays", { skip, timeout: 120000 }, async t => {
  for (const [name, mode, position, scale] of SCREENS) {
    nested(["run", "hyprctl", "output", "create", "headless", name])
    hypr(`hl.monitor({ output = "${name}", mode = "${mode}", position = "${position}", scale = ${scale} })`)
  }
  const mine = []
  t.after(() => {
    nested(["run", "nagi", "launcher", "close"])
    for (const pid of mine) try { process.kill(pid) } catch {}
    for (const [name] of SCREENS) nested(["run", "hyprctl", "output", "remove", name])
  })
  const monitors = await until(() => {
    const m = json(["hyprctl", "monitors", "-j"])
    return m && SCREENS.every(([n, , , s]) => m.some(x => x.name === n && x.scale === s)) && m
  })
  assert.ok(monitors, "the test monitors")
  const w = m => m.width / m.scale, h = m => m.height / m.scale
  const left = Math.min(...monitors.map(m => m.x)), top = Math.min(...monitors.map(m => m.y))
  const width = Math.max(...monitors.map(m => m.x + w(m))) - left, height = Math.max(...monitors.map(m => m.y + h(m))) - top
  // the virtual pointer spans the whole layout
  const at = (x, y) => [String(Math.round((x - left) * 1280 / width)), String(Math.round((y - top) * 720 / height))]
  const layer = name => (json(["hyprctl", "layers", "-j"])?.[name]?.levels["3"] || []).find(l => l.namespace === "nagi-launcher")

  const failed = []
  for (const m of monitors) {
    hypr(`hl.dispatch(hl.dsp.focus({ monitor = "${m.name}" }))`)
    const title = "nagi-drag-" + m.name
    spawn(dev, ["nested", "run", "foot", "-T", title, "sh", "-c", "sleep 600"], { detached: true, stdio: "ignore" }).unref()
    const window = () => json(["hyprctl", "clients", "-j"])?.find(c => c.title === title)
    assert.ok(await until(window), "a window on " + m.name)
    mine.push(window().pid)
    await sleep(600)
    const behind = window()
    nested(["run", "nagi", "launcher", "open"])
    const before = await until(() => layer(m.name))
    assert.ok(before, "the launcher on " + m.name)
    await sleep(500)
    // the middle of where the launcher covers the window
    const middle = (a, b, c, d) => (Math.max(a, c) + Math.min(b, d)) / 2
    const from = [middle(before.x, before.x + before.w, behind.at[0], behind.at[0] + behind.size[0]),
                  middle(before.y, before.y + before.h, behind.at[1], behind.at[1] + behind.size[1])]
    assert.ok(from[0] > before.x && from[0] < before.x + before.w && from[0] > behind.at[0] && from[0] < behind.at[0] + behind.size[0],
      "over the window on " + m.name)
    // SUPER is held in one process, the pointer drags in another
    const held = spawn(dev, ["nested", "press", "--on", "layer:nagi-launcher", "+super", "sleep:3500", "-super"], { stdio: "ignore" })
    assert.ok(await until(() => /true/.test(hypr("error(tostring(hl.is_key_down(133)))").stdout)), "SUPER is held")
    // away from the nearer edges: it may be where an earlier run left it
    const dx = before.x - m.x > 150 ? -150 : 150, dy = before.y - m.y > 90 ? -90 : 90
    nested(["pointer", "drag", ...at(...from), ...at(from[0] + dx, from[1] + dy)])
    await new Promise(r => held.on("close", r))
    const after = layer(m.name), then = window()
    const moved = after ? [after.x - before.x, after.y - before.y] : []
    if (!(Math.abs(moved[0] - dx) < 20 && Math.abs(moved[1] - dy) < 20)) failed.push(m.name + ": the launcher moved " + moved)
    if (JSON.stringify([then.at, then.size, then.floating]) !== JSON.stringify([behind.at, behind.size, behind.floating]))
      failed.push(m.name + ": the window behind went from " + behind.at + " to " + then.at)
    nested(["run", "nagi", "launcher", "close"])
    await sleep(400)
  }
  assert.deepEqual(failed, [])
})
