// Alt-tab and the overview by their keys (task 52c), with real key presses in the nested Hyprland
// (`nagi-dev nested press`): held keys, let go at any moment, turned round midway, two quick taps,
// other layouts, a busy machine. What must hold: the window (or workspace) chosen is the one that
// was marked on the screen when the modifier went up, and nothing moves after a key is up.
// Opt-in: `dev/bin/nagi-dev nested start --base --fake-system`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/switcher.test.mjs`. NAGI_TEST_ROUNDS: more of the
// random part.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { availableParallelism } from "node:os"
import { fileURLToPath } from "node:url"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nested = (args, env = {}) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: { ...process.env, ...env } })
const json = args => { try { return JSON.parse(nested(["run", ...args]).stdout) } catch { return null } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const status = process.env.NAGI_TEST_NESTED === "1" ? (() => {
  try { return JSON.parse(nested(["status", "--json"]).stdout) } catch { return null }
})() : null
const skip = status?.running ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"
const rounds = Number(process.env.NAGI_TEST_ROUNDS) || 12

const hypr = lua => nested(["run", "hyprctl", "dispatch", lua])
const clients = () => json(["hyprctl", "clients", "-j"]) || []
const active = () => json(["hyprctl", "activewindow", "-j"])?.address || ""
const workspace = () => json(["hyprctl", "activeworkspace", "-j"])?.id
const altTab = () => json(["nagi", "alttab", "status"]) || {}
const overview = () => json(["nagi", "overview", "status"]) || {}
async function until(check, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return true
    await sleep(60)
  }
  return check()
}
function press(steps, env = {}) {
  const r = nested(["press", ...steps], env)
  assert.equal(r.status, 0, `nested press ${steps.join(" ")}: ${r.stderr}`)
}

const KEYMAPS = {
  us: {},
  br: { NAGI_VKB_XKB: "--layout br --variant abnt2" },
  "us,br alts_toggle": { NAGI_VKB_XKB: "--layout us,br --variant intl,abnt2 --options grp:alts_toggle" },
}

// four test terminals on workspaces 1, 1, 2, 5 and one on a named one; workspace 1 in front
async function windows(t) {
  assert.ok(await until(() => typeof altTab().open === "boolean", 20000), "the nested shell answers")
  const pids = []
  for (const [title, ws] of [["sw-a", "1"], ["sw-b", "1"], ["sw-c", "2"], ["sw-d", "5"], ["sw-e", "name:web"]]) {
    nested(["run", "hyprctl", "eval", `hl.exec_cmd("foot -T ${title} sh -c 'sleep 600'", { workspace = "${ws} silent" })`])
  }
  assert.ok(await until(() => clients().filter(c => c.title.startsWith("sw-")).length === 5, 8000), "test terminals")
  for (const c of clients()) if (c.title.startsWith("sw-")) pids.push(c.pid)
  t.after(() => {
    nested(["run", "nagi", "alttab", "cancel"])
    nested(["run", "nagi", "overview", "close"])
    for (const p of pids) try { process.kill(p) } catch {}
  })
  const by = Object.fromEntries(clients().filter(c => c.title.startsWith("sw-")).map(c => [c.title, c.address]))
  return { by, order: ["sw-a", "sw-b", "sw-c", "sw-d", "sw-e"].map(x => by[x]) }
}

// the order of recency becomes a, b, c, d, e
async function settle(order) {
  // twice: going to a workspace gives its last window the focus for a moment, which may be another one
  for (const a of [...order.slice().reverse(), ...order.slice().reverse()]) {
    hypr(`hl.dsp.focus({ window = "address:${a}" })`)
    assert.ok(await until(() => active() === a), "focus before a case")
  }
  assert.ok(await until(() => { const l = json(["nagi", "window", "list", "--mru", "--json"]) || []; return order.every((a, i) => l[i]?.address === a) }), `the order before a case: ${JSON.stringify(json(["nagi", "window", "list", "--mru", "--json"]))} is not ${order}`)
}

test("nested: alt-tab held, let go, turned, tapped twice", { skip, timeout: 240000 }, async t => {
  const { order } = await windows(t)
  const failed = []
  const CASES = [
    // [name, steps, index of the window that takes the focus]
    ["tap", ["+alt", "tab", "-alt"], 1],
    ["two taps", ["+alt", "tab", "-alt", "+alt", "tab", "-alt"], 0],
    ["three taps", ["+alt", "tab", "-alt", "+alt", "tab", "-alt", "+alt", "tab", "-alt"], 1],
    ["three presses, ALT held", ["+alt", "tab", "tab", "tab", "-alt"], 3],
    ["forth and back", ["+alt", "tab", "tab", "sleep:200", "+shift", "tab", "-shift", "-alt"], 1],
    ["back from the start", ["+alt", "+shift", "tab", "sleep:300", "-shift", "-alt"], -1],
    ["held under the delay", ["+alt", "+tab", "sleep:400", "-tab", "-alt"], 1],
    ["right ALT", ["+ralt", "tab", "sleep:200", "tab", "-ralt"], 2],
  ]
  for (const [map, env] of Object.entries(KEYMAPS).filter(([m]) => !process.env.NAGI_TEST_MAP || m === process.env.NAGI_TEST_MAP)) {
    for (const [name, steps, to] of CASES) {
      if (name === "right ALT" && map !== "us") continue
      await settle(order)
      const n = (json(["nagi", "window", "list", "--json"]) || []).length
      const last = (json(["nagi", "window", "list", "--mru", "--json"]) || [])[n - 1]?.address
      const want = to < 0 ? last : order[to]
      press(steps, env)
      if (!(await until(() => active() === want && altTab().open === false, 1500))) failed.push(`${map}, ${name}: on ${active()}, wanted ${want}`)
      await sleep(350)
      if (active() !== want) failed.push(`${map}, ${name}: moved afterwards`)
    }
  }
  assert.deepEqual(failed, [])
})

test("nested: what is marked when ALT goes up is what gets the focus, at any moment", { skip, timeout: 300000 }, async t => {
  const { order } = await windows(t)
  const failed = []
  const load = process.env.NAGI_TEST_LOAD === "0" ? [] : Array.from({ length: availableParallelism() }, () => spawn("sh", ["-c", "while :; do :; done"], { stdio: "ignore" }))
  t.after(() => load.forEach(p => p.kill()))
  for (let i = 0; i < rounds; i++) {
    if (i % 4 === 0) await settle(order)
    // Tab held past the keyboard's delay for a random time; ALT up a random time after it (or before)
    const held = 650 + Math.floor(Math.random() * 700)
    const key = i % 3 === 2 ? "grave" : "tab"
    const alt = i % 2 ? ["-alt", "-" + key] : ["-" + key, "sleep:" + Math.floor(Math.random() * 60), "-alt"]
    const before = nested(["run", "sh", "-c", "wc -c < $XDG_RUNTIME_DIR/nagi-dev/nested/shell.log"]).stdout.trim()
    press(["+alt", ...(i % 5 === 4 ? ["+shift"] : []), "+" + key, "sleep:" + held, ...alt, ...(i % 5 === 4 ? ["-shift"] : [])])
    if (!(await until(() => altTab().open === false, 1500))) { failed.push(`round ${i}: still open`); continue }
    await sleep(150)
    const log = nested(["run", "sh", "-c", `tail -c +$((${before} + 1)) $XDG_RUNTIME_DIR/nagi-dev/nested/shell.log`]).stdout
    const chose = [...log.matchAll(/alttab: commit (0x\w+)/g)].pop()?.[1]
    if (!chose || active() !== chose) failed.push(`round ${i}: chose ${chose}, the focus is on ${active()}`)
    if (!/alttab: (next|prev), on/.test(log)) failed.push(`round ${i}: nothing repeated in ${held} ms`)
    const after = log.slice(log.indexOf("alttab: commit"))
    if (/alttab: (next|prev|open)/.test(after)) failed.push(`round ${i}: a step after ALT went up`)
  }
  assert.deepEqual(failed, [])
})

test("nested: Tab let go stops at once; about 8 windows a second", { skip, timeout: 120000 }, async t => {
  const { order } = await windows(t)
  await settle(order)
  const p = spawn(dev, ["nested", "press", "+alt", "+tab", "sleep:1700", "-tab", "sleep:2500", "escape", "-alt"], { stdio: "ignore" })
  const ended = new Promise(r => p.on("exit", r))
  assert.ok(await until(() => altTab().shown === true), "shown")
  await sleep(2100)
  const seen = [altTab().index]
  for (let i = 0; i < 4; i++) { await sleep(90); seen.push(altTab().index) }
  assert.equal(new Set(seen).size, 1, "still after Tab is up: " + seen)
  await ended
  const log = nested(["run", "sh", "-c", "tail -n 60 $XDG_RUNTIME_DIR/nagi-dev/nested/shell.log"]).stdout
  const steps = log.slice(log.lastIndexOf("alttab: open")).match(/alttab: next/g)?.length || 0
  // the first at the delay (600), then every 125 ms until 1700
  assert.ok(steps >= 8 && steps <= 10, `${steps} steps`)
  assert.equal(active(), order[0], "Esc: the focus stays")
})

test("nested: the overview's key: a tap, held, let go, Esc", { skip, timeout: 240000 }, async t => {
  const { order } = await windows(t)
  const failed = []
  const spaces = () => overview().strip.filter(w => !w.isNew).map(w => w.target)
  const CASES = [
    // [name, steps, open afterwards, how far the workspace moved along the strip]
    ["a tap opens it and it stays", ["+super", "tab", "-super"], true, 0],
    ["one step", ["+super", "tab", "sleep:150", "tab", "-super"], false, 1],
    ["quick", ["+super", "tab", "tab", "tab", "-super"], false, 2],
    ["the other SUPER, back", ["+rsuper", "tab", "+shift", "tab", "-shift", "-rsuper"], false, -1],
    ["Esc stays here", ["+super", "tab", "tab", "tab", "escape", "sleep:100", "-super"], false, 0],
    ["held", ["+super", "+tab", "sleep:900", "-tab", "sleep:200", "-super"], false, null],
    ["after an arrow it stays open", ["+super", "tab", "tab", "left", "sleep:50", "-super"], true, 0],
  ]
  for (const [map, env] of Object.entries(KEYMAPS).filter(([m]) => !process.env.NAGI_TEST_MAP || m === process.env.NAGI_TEST_MAP)) {
    for (const [name, steps, open, by] of CASES) {
      nested(["run", "nagi", "overview", "close"])
      await settle(order)
      nested(["run", "nagi", "overview", "open"])
      assert.ok(await until(() => overview().open))
      const all = spaces()
      nested(["run", "nagi", "overview", "close"])
      await sleep(200)
      press(steps, env)
      await sleep(500)
      const o = overview()
      if (o.open !== open) failed.push(`${map}, ${name}: open is ${o.open}`)
      const at = all.indexOf("1")
      const want = by === null ? null : all[(at + by + all.length) % all.length]
      const here = o.current
      if (want !== null && here !== want) failed.push(`${map}, ${name}: on ${here}, wanted ${want}`)
      if (want === null && here === "1") failed.push(`${map}, ${name}: didn't move`)
    }
  }
  // opened by a tap, then stepped the same way
  nested(["run", "nagi", "overview", "close"])
  await settle(order)
  press(["+super", "tab", "-super", "sleep:300", "+super", "tab", "-super"], {})
  assert.ok(await until(() => overview().open === false && workspace() === 2), "a step after a tap")
  assert.deepEqual(failed, [])
})
