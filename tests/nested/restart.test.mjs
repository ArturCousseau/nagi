// The shell ends and another starts: no window moves, on any monitor (52d, default/hypr/space.lua).
// The windows are read from Hyprland every few ms meanwhile, so a change that lasts one
// frame counts. Opt-in, as launcher-drag.test.mjs: `dev/bin/nagi-dev nested start --base
// --fake-system`, then `NAGI_TEST_NESTED=1 node --test tests/nested/restart.test.mjs`.
//   NAGI_TEST_ROUNDS  restarts of the repeated case: default 20
//   NAGI_TEST_BUSY=1  every core kept busy meanwhile
import "../env-guard.mjs"
import { after, before, test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { openSync } from "node:fs"
import net from "node:net"
import { availableParallelism } from "node:os"
import { fileURLToPath } from "node:url"

const dev = process.env.NAGI_TEST_DEV || fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const shell = fileURLToPath(new URL("../../shell", import.meta.url))
const nested = (args, o = {}) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 20000, ...o })
const skip = process.env.NAGI_TEST_NESTED !== "1" ? "opt-in: NAGI_TEST_NESTED=1, with a nested session" : false
const sleep = ms => new Promise(r => setTimeout(r, ms))
const ROUNDS = Number(process.env.NAGI_TEST_ROUNDS || 20)

let env = {}, sockets = "", log = "ignore"
const mine = new Set()
const busy = []

const ask = q => new Promise((ok, no) => {
  let b = ""
  const s = net.connect(sockets + "/.socket.sock", () => s.write(q))
  s.on("data", d => b += d)
  s.on("end", () => ok(b))
  s.on("error", no)
})
const json = async q => JSON.parse(await ask("j/" + q))
const lua = code => ask("/eval " + code)
const dispatch = d => lua(`hl.dispatch(${d})`)
const nagi = (...a) => nested(["run", "nagi", ...a]).stdout

async function until(check, ms = 6000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
    const v = await check()
    if (v) return v
  }
  return check()
}

const count = async f => (await json("clients")).filter(c => mine.has(c.pid) && f(c)).length
const layers = async () => Object.values(await json("layers")).flatMap(m => Object.values(m.levels).flat())
const shellPid = async () => (await layers()).find(l => l.namespace === "nagi-bar")?.pid
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const start = () => spawn(dev, ["nested", "run", "env", "-u", "QS_ICON_THEME", "quickshell", "-p", shell],
  { detached: true, stdio: ["ignore", log, log] }).unref()

async function end(signal = "SIGTERM") {
  const pid = await shellPid()
  assert.ok(pid, "a shell to end")
  process.kill(pid, signal)
  while (alive(pid)) await sleep(2)
}

// every bar and the dock on the screen, and their space given
async function ready() {
  const n = (await json("monitors")).length
  await until(async () => {
    const l = (await layers()).map(l => l.namespace)
    return l.filter(x => x === "nagi-bar").length === n && l.includes("nagi-dock")
  }, 15000)
  await sleep(400)
}

const windows = async () => new Map((await json("clients")).filter(c => c.mapped)
  .map(c => [c.address, [c.workspace.name, c.monitor, ...c.at, ...c.size, c.floating, c.fullscreen, c.focusHistoryID].join(" ")]))
const place = async () => ({ windows: Object.fromEntries(await windows()),
  workspaces: (await json("monitors")).map(m => [m.name, m.activeWorkspace.name, m.focused, ...m.reserved]) })

// what changed while `work` ran: [ms, address, before, after]
async function watch(work) {
  const changes = [], t0 = performance.now()
  const last = await windows()
  let over = false
  const done = work().finally(() => over = true)
  while (!over) {
    for (const [a, w] of await windows()) {
      if (last.has(a) && last.get(a) !== w) changes.push([Math.round(performance.now() - t0), a, last.get(a), w])
      last.set(a, w)
    }
    await sleep(1)
  }
  await done
  return changes
}

const again = async () => { await end(); start(); await ready() }
async function still(name, work = again) {
  const first = await place()
  const changes = await watch(work)
  assert.deepEqual(changes, [], name + ": no window moves")
  assert.deepEqual(await place(), first, name + ": everything as it was")
}

// A view had the keyboard: Hyprland may give the focus to the window under the pointer for a moment,
// and space.lua gives it back. So the focus counts at the end, and the order behind it doesn't
async function stillWithView(name) {
  const at = w => w.split(" ").slice(0, -1).join(" ")
  const focus = async () => (await json("clients")).find(c => c.focusHistoryID === 0)?.address
  const first = await focus()
  const changes = await watch(again)
  assert.deepEqual(changes.filter(([, , a, b]) => at(a) !== at(b)), [], name + ": no window moves")
  assert.equal(await focus(), first, name + ": the focus")
}

async function open(n) {
  const had = (await windows()).size
  for (let i = 0; i < n; i++) {
    spawn(dev, ["nested", "run", "foot", "-T", "nagi-restart", "sh", "-c", "sleep 1800"], { detached: true, stdio: "ignore" }).unref()
    await until(async () => (await windows()).size === had + i + 1)
  }
  for (const c of await json("clients")) if (c.title === "nagi-restart") mine.add(c.pid)
  await sleep(400)
}
async function close() {
  for (const pid of mine) try { process.kill(pid) } catch {}
  mine.clear()
  await until(async () => !(await json("clients")).some(c => c.title === "nagi-restart"))
  await sleep(300)
}
const focusWorkspace = w => dispatch(`hl.dsp.focus({ workspace = "${w}" })`)

before(async () => {
  if (skip) return
  env = Object.fromEntries(nested(["run", "env"]).stdout.split("\n").map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]))
  assert.equal(env.NAGI_NESTED, "1", "a nested session")
  sockets = env.XDG_RUNTIME_DIR + "/hypr/" + env.HYPRLAND_INSTANCE_SIGNATURE
  log = openSync(env.XDG_RUNTIME_DIR + "/nagi-dev/nested/shell.log", "a")
  if (process.env.NAGI_TEST_BUSY === "1")
    for (let i = 0; i < availableParallelism(); i++) busy.push(spawn("sh", ["-c", "while :; do :; done"], { stdio: "ignore" }))
  await focusWorkspace(7)
  await ready()
})
after(async () => {
  if (skip) return
  for (const b of busy) b.kill()
  nagi("dock", "autohide", "off")
  await close()
  await focusWorkspace(1)
})

for (const mode of ["off", "always", "smart"])
  test("the dock " + mode + ": 0, 1 and 4 windows", { skip, timeout: 60000 }, async () => {
    nagi("dock", "autohide", mode)
    await sleep(900)
    for (const n of [0, 1, 3]) {
      await open(n)
      await still(`${mode}, ${mine.size} windows`)
    }
    await close()
  })

test("floating, fullscreen, maximized, minimized, on another workspace", { skip, timeout: 60000 }, async () => {
  nagi("dock", "autohide", "off")
  await focusWorkspace(8)
  await open(2)
  await focusWorkspace(7)
  await open(3)
  await dispatch(`hl.dsp.window.float({ action = "on" })`)
  await sleep(400)
  assert.equal(await count(c => c.floating), 1)
  assert.equal(await count(c => c.workspace.name === "8"), 2)
  await still("a floating one, and two on a hidden workspace")
  nagi("window", "minimize")
  await sleep(700)
  assert.equal(await count(c => c.workspace.name === "special:minimized"), 1)
  await still("a minimized one")
  await dispatch(`hl.dsp.window.fullscreen({ mode = "maximized" })`)
  await sleep(400)
  assert.equal(await count(c => c.fullscreen === 1), 1)
  await still("a maximized one")
  await dispatch(`hl.dsp.window.fullscreen({ mode = "maximized" })`)
  await dispatch(`hl.dsp.window.fullscreen({ mode = "fullscreen" })`)
  await sleep(400)
  assert.equal(await count(c => c.fullscreen === 2), 1)
  await still("a fullscreen one")
  await close()
})

test("KILL, two in a row, the views open, both themes", { skip, timeout: 90000 }, async () => {
  await open(4)
  await still("KILL", async () => { await end("SIGKILL"); start(); await ready() })
  await still("two in a row", async () => {
    await end(); start()
    await until(shellPid)
    await end(); start()
    await ready()
  })
  for (const view of ["launcher", "overview"]) {
    // the pointer over another window than the one with the focus
    await dispatch("hl.dsp.cursor.move({ x = 300, y = 300 })")
    nagi(view, "open")
    await sleep(700)
    await stillWithView(view + " open")
  }
  // from one of Nagi's themes: Hyprland gives other gaps to a hidden workspace only when it is shown
  for (const theme of ["nagi-akane", "nagi-shizuka"]) {
    nagi("theme", "set", theme)
    await sleep(1500)
    await still(theme)
  }
  await close()
})

test("two monitors of different scales, one taken away in the middle", { skip, timeout: 90000 }, async t => {
  t.after(() => ask("/output remove NAGI-A"))
  await ask("/output create headless NAGI-A")
  await lua(`hl.monitor({ output = "NAGI-A", mode = "1920x1080", position = "1280x-200", scale = 1.5 })`)
  await until(async () => (await json("monitors")).some(m => m.name === "NAGI-A" && m.scale === 1.5))
  await ready()
  await dispatch(`hl.dsp.focus({ monitor = "NAGI-A" })`)
  await open(2)
  await dispatch(`hl.dsp.focus({ monitor = "WAYLAND-1" })`)
  await open(2)
  assert.equal(new Set((await json("clients")).filter(c => mine.has(c.pid)).map(c => c.monitor)).size, 2)
  await still("two monitors")
  await end()
  await sleep(200)
  await ask("/output remove NAGI-A")
  await sleep(300)
  start()
  await ready()
  assert.ok(await free(), "nothing kept")
  await close()
})

// a tiled window reaches the edges of what the layers leave: nothing is kept
async function free() {
  await sleep(500)
  const gap = 8
  for (const m of (await json("monitors"))) {
    const tiled = (await json("clients")).filter(c => c.workspace.id === m.activeWorkspace.id && c.monitor === m.id && !c.floating && !c.fullscreen)
    if (!tiled.length) continue
    const top = Math.min(...tiled.map(c => c.at[1])) - m.y - m.reserved[1]
    const bottom = m.y + m.height / m.scale - m.reserved[3] - Math.max(...tiled.map(c => c.at[1] + c.size[1]))
    if (top > gap * 2 || bottom > gap * 2) return false
  }
  return true
}

test("let go: a stop, a shell that doesn't come back, a reload", { skip, timeout: 90000 }, async () => {
  await focusWorkspace(7)
  await open(3)
  const first = await place()
  assert.ok(await free())

  await end()
  await sleep(300)
  assert.ok(!await free(), "kept while no shell is there")
  await lua("if nagi_space_release then nagi_space_release() end")
  assert.ok(await free(), "nagi shell stop's call")
  start(); await ready()
  assert.deepEqual(await place(), first)

  // a lock taken over from the shell that ended never shows the windows (space.lua, "still locked")
  const delay = async () => (await json("getoption misc:lockdead_screen_delay")).int
  await sleep(2200)
  const own = await delay()
  assert.ok(own > 0)

  await end()
  await sleep(100)
  assert.equal(await delay(), 0, "no window behind a lock that starts again")
  await sleep(7900)
  assert.ok(!await free(), "still kept after 8 s")
  await sleep(2500)
  assert.ok(await free(), "gone after 10 s")
  start(); await ready()
  assert.ok(await until(async () => await delay() === own), "the config's delay is back")
  assert.deepEqual(await place(), first)

  await end()
  await sleep(200)
  await ask("/reload")
  assert.ok(await free(), "a reload")
  start(); await ready()
  assert.deepEqual(await place(), first)
  await still("the restart after it")
  await close()
})

test(`${ROUNDS} times`, { skip, timeout: 20000 + ROUNDS * 10000 }, async () => {
  await open(4)
  for (let i = 1; i <= ROUNDS; i++) await still("round " + i)
  await close()
})
