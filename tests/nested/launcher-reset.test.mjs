// Reset Position (52a): in ctrl K, in any list, only on a monitor where the launcher was moved, last of the
// launcher's own actions; it brings back that monitor's place and no other's, and so does the command.
// Opt-in, as launcher-drag.test.mjs: `dev/bin/nagi-dev nested start --base`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/launcher-reset.test.mjs`.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dev = process.env.NAGI_TEST_DEV || fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nested = args => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 20000 })
const hypr = lua => nested(["run", "hyprctl", "eval", lua])
const launcher = (...args) => nested(["run", "nagi", "launcher", ...args])
const status = () => { try { return JSON.parse(launcher("status", "--json").stdout) } catch { return null } }
const skip = process.env.NAGI_TEST_NESTED === "1" && status() ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"

async function until(check, what) {
  for (const end = Date.now() + 8000; Date.now() < end; await new Promise(r => setTimeout(r, 100))) {
    const v = check()
    if (v) return v
  }
  assert.fail(what + ": " + JSON.stringify(status()))
}
const key = (...keys) => { const r = nested(["key", "--on", "layer:nagi-launcher", ...keys]); assert.equal(r.status, 0, r.stderr) }

test("nested: Reset Position, on two monitors, in the root and in a command", { skip, timeout: 120000 }, async t => {
  const NAME = "NAGI-R"
  const first = JSON.parse(nested(["run", "hyprctl", "monitors", "-j"]).stdout)[0].name
  nested(["run", "hyprctl", "output", "create", "headless", NAME])
  hypr(`hl.monitor({ output = "${NAME}", mode = "1920x1080", position = "auto-right", scale = 1 })`)
  t.after(() => { launcher("close"); launcher("reset-position"); nested(["run", "hyprctl", "output", "remove", NAME]) })
  // the bind's own events (default/hypr/bindings.lua), as a drag sends them
  const drag = async p => {
    const m = JSON.parse(nested(["run", "hyprctl", "monitors", "-j"]).stdout).find(x => x.name === p.monitor)
    const at = (dx, dy) => (m.x + p.x + 60 + dx) + "," + (m.y + p.y + 200 + dy)
    for (const e of ["start," + at(0, 0), "move," + at(-70, 40), "end," + at(-70, 40)]) hypr(`hl.dispatch(hl.dsp.event("nagi-launcher-drag,${e}"))`)
    return until(() => { const s = status(); return s.position.moved && s.position }, "it moved")
  }
  const open = async (monitor, ...what) => {
    launcher("close")
    await until(() => !status().open, "closed")
    hypr(`hl.dispatch(hl.dsp.focus({ monitor = "${monitor}" }))`)
    launcher("open", ...what)
    return until(() => { const s = status(); return s.focused && s.selected && s.position?.monitor === monitor && s.position }, "open on " + monitor)
  }
  const panel = async () => { key("ctrl+k"); return until(() => status().panel, "the panel") }

  const centre = await open(first)
  assert.equal(centre.moved, false)
  assert.ok(!(await panel()).includes("reset-position"), "not moved: no action")
  key("Escape")
  const there = await drag(centre)
  assert.deepEqual([there.x, there.y], [centre.x - 70, centre.y + 40])

  // the other monitor has its own place
  const other = await open(NAME)
  assert.equal(other.moved, false)
  assert.ok(!(await panel()).includes("reset-position"))
  key("Escape")
  await drag(other)

  // in a command's list too, the last one of the launcher's
  assert.equal((await open(first, "nagi/nagi")).moved, true)
  const rows = await panel()
  assert.equal(rows.at(-1), "reset-position")
  nested(["type", "--on", "layer:nagi-launcher", "reset"])
  await until(() => JSON.stringify(status().panel) === '["reset-position"]', "found by its name")
  if (process.env.NAGI_TEST_SHOT) nested(["shot", process.env.NAGI_TEST_SHOT])
  key("Return")
  const back = await until(() => { const s = status(); return !s.position.moved && s }, "back to the centre")
  assert.deepEqual([back.position.x, back.position.y, back.open], [centre.x, centre.y, true])

  // the other one stayed where it was; closed, the command takes the focused monitor
  assert.equal((await open(NAME)).moved, true)
  launcher("close")
  await until(() => !status().open, "closed")
  assert.equal(launcher("reset-position").status, 0)
  assert.equal((await open(NAME)).moved, false)
})
