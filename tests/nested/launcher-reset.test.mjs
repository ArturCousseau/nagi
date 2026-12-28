// Reset Position (52a): a root command. ↵ brings back the place on that monitor and no other's, and leaves the
// launcher open on a clean root; run by a key while it is closed, it takes the focused monitor and opens nothing.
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

test("nested: Reset Position, on two monitors, by its name and by a key", { skip, timeout: 120000 }, async t => {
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
  const type = text => { const r = nested(["type", "--on", "layer:nagi-launcher", text]); assert.equal(r.status, 0, r.stderr) }
  const clean = s => s.open && s.focused && s.kind === "root" && s.query === "" && s.panel === null
  const reset = async () => {
    type("reset")
    await until(() => { const s = status(); return s.query === "reset" && s.selected === "command:nagi/reset-position" }, "found by its name")
  }

  const centre = await open(first)
  assert.equal(centre.moved, false)
  const there = await drag(centre)
  assert.deepEqual([there.x, there.y], [centre.x - 70, centre.y + 40])
  key("ctrl+k")
  assert.ok(!(await until(() => status().panel, "the panel")).includes("reset-position"), "no longer an action")
  key("Escape")

  // the other monitor has its own place
  const other = await open(NAME)
  assert.equal(other.moved, false)
  await drag(other)

  // by its name: the centre of this monitor, still open, the root with nothing typed, the keyboard in it
  assert.equal((await open(first)).moved, true)
  await reset()
  if (process.env.NAGI_TEST_SHOT) nested(["shot", process.env.NAGI_TEST_SHOT])
  key("Return")
  const back = await until(() => { const s = status(); return !s.position.moved && clean(s) && s }, "the centre, on a clean root")
  assert.deepEqual([back.position.x, back.position.y], [centre.x, centre.y])

  // already there: only the clean root; the search has the keyboard (typed with no click)
  await reset()
  key("Return")
  await until(() => clean(status()), "the clean root")
  await new Promise(r => setTimeout(r, 1500))
  const still = status()
  assert.ok(clean(still), "it stays open after the backend answered")
  assert.deepEqual([still.position.moved, still.notice || ""], [false, ""])
  assert.ok(!JSON.stringify(JSON.parse(launcher("recent", "list", "--json").stdout)).includes("reset-position"), "not in Recent")

  // by a key: open in a command, back to the root; closed, the focused monitor, and it stays closed
  assert.equal((await open(NAME, "nagi/nagi")).moved, true)
  launcher("toggle", "nagi/reset-position")
  const root = await until(() => { const s = status(); return !s.position.moved && clean(s) && s }, "from a command")
  await drag(root.position)
  launcher("close")
  await until(() => !status().open, "closed")
  launcher("toggle", "nagi/reset-position")
  for (const end = Date.now() + 1500; Date.now() < end; await new Promise(r => setTimeout(r, 100))) assert.equal(status().open, false, "it doesn't open")
  const after = await open(NAME)
  assert.equal(after.moved, false)

  // `nagi launcher reset-position`, closed, and only for the focused monitor
  await drag(after)
  await drag(await open(first))
  launcher("close")
  await until(() => !status().open, "closed")
  assert.equal(launcher("reset-position").status, 0)
  assert.equal((await open(first)).moved, false)
  assert.equal((await open(NAME)).moved, true)
  assert.equal(launcher("reset-position").status, 0)
})
