// Alt-tab confirms when ALT is let go (task 41b), with real key presses and releases in the
// nested Hyprland (`nagi-dev nested press`, dev/nested/vkeyboard.py): the binds fire as from
// a keyboard, which wtype's keys never did. Opt-in, it needs a running nested session started
// from this checkout: `dev/bin/nagi-dev nested start --base`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/`. Skipped otherwise.
// Before 41b every case but Esc failed with the real session's keymap (the view got the
// release as Key_unknown) and the quick tap failed with any (Hyprland's release bind on ALT_L
// doesn't fire once Tab was pressed while ALT was held).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nested = (args, env = {}) =>
  spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: { ...process.env, ...env } })
const json = args => {
  const r = nested(["run", ...args])
  try { return JSON.parse(r.stdout) } catch { return null }
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

const status = process.env.NAGI_TEST_NESTED === "1" ? (() => {
  const r = nested(["status", "--json"])
  try { return JSON.parse(r.stdout) } catch { return null }
})() : null
const skip = status?.running ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"

const KEYMAPS = {
  us: "--layout us",
  // the real session's (hyprctl devices): Qt reads the left ALT's release as Key_unknown
  "us,br alts_toggle": "--layout us,br --variant intl,abnt2 --options grp:alts_toggle",
}

const CASES = [
  // [name, steps, commits]
  ["quick tap", ["+alt", "tab", "-alt"], true],
  ["held", ["+alt", "tab", "sleep:700", "-alt"], true],
  ["two tabs", ["+alt", "tab", "sleep:300", "tab", "sleep:300", "-alt"], true],
  ["shift, ALT let go first", ["+alt", "+shift", "tab", "sleep:500", "-alt", "-shift"], true],
  ["shift, quick", ["+alt", "+shift", "tab", "-shift", "-alt"], true],
  ["key left of 1", ["+alt", "grave", "sleep:500", "-alt"], true],
  ["Esc cancels", ["+alt", "tab", "sleep:500", "escape", "sleep:200", "-alt"], false],
]

const clients = () => json(["hyprctl", "clients", "-j"]) || []
const active = () => json(["hyprctl", "activewindow", "-j"])?.address || ""
const altTab = () => json(["nagi", "alttab", "status"]) || {}

async function until(check, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return true
    await sleep(100)
  }
  return check()
}

test("nested: ALT let go switches, Esc doesn't", { skip, timeout: 120000 }, async t => {
  // the shell answers (a reload after a QML change takes a few seconds)
  assert.ok(await until(() => typeof altTab().open === "boolean", 20000), "the nested shell answers")
  // two test terminals of one app (the key left of 1 filters by app)
  const mine = ["nagi-alttab-a", "nagi-alttab-b"]
  for (const title of mine) {
    if (clients().some(c => c.title === title)) continue
    spawn(dev, ["nested", "run", "foot", "-T", title, "sh", "-c", "sleep 600"], { detached: true, stdio: "ignore" }).unref()
  }
  assert.ok(await until(() => mine.every(m => clients().some(c => c.title === m)), 5000), "test terminals")
  const ours = mine.map(m => clients().find(c => c.title === m))
  const [a, b] = ours.map(c => c.address)
  // the test terminals only: their pids, read from the nested Hyprland
  t.after(() => { for (const c of ours) try { process.kill(c.pid) } catch {} })

  const failed = []
  for (const [keymap, xkb] of Object.entries(KEYMAPS)) {
    for (const [name, steps, commits] of CASES) {
      const what = `${keymap}, ${name}`
      // b, then a: a is focused and b is the next window
      assert.ok(await until(() => {
        nested(["run", "nagi", "window", "focus", b])
        nested(["run", "nagi", "window", "focus", a])
        return active() === a
      }, 5000), `${what}: a focused first`)
      await sleep(300)
      const r = nested(["press", ...steps], { NAGI_VKB_XKB: xkb })
      assert.equal(r.status, 0, `${what}: nested press: ${r.stderr}`)
      const closed = await until(() => altTab().open === false, 2000)
      if (!closed) {
        nested(["run", "nagi", "alttab", "cancel"])
        failed.push(`${what}: still open after ALT was let go`)
      } else if (commits && !(await until(() => active() !== a))) failed.push(`${what}: the focus didn't move`)
      else if (!commits) {
        await sleep(400)
        if (active() !== a) failed.push(`${what}: the focus moved`)
      }
    }
  }
  assert.deepEqual(failed, [])
})
