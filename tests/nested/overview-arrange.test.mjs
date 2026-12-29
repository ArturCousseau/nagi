// The overview's windows where they are, swapped and resized there (task 52c): by the keys, the
// pointer and `nagi overview …`, each compared with what Hyprland says of the windows, and with the
// focus, the pointer and the workspace, which must not move. Opt-in, in click mode with one output:
// `dev/bin/nagi-dev nested start --base --fake-system`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/overview-arrange.test.mjs`.
import "../env-guard.mjs"
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nested = args => spawnSync(dev, ["nested", ...args], { encoding: "utf8" })
const json = args => { try { return JSON.parse(nested(["run", ...args]).stdout) } catch { return null } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const status = process.env.NAGI_TEST_NESTED === "1" ? (() => {
  try { return JSON.parse(nested(["status", "--json"]).stdout) } catch { return null }
})() : null
const skip = status?.running ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"

const hypr = lua => nested(["run", "hyprctl", "dispatch", lua]).stdout.trim()
const clients = () => json(["hyprctl", "-j", "clients"]) || []
const overview = () => json(["nagi", "overview", "status"]) || {}
const cmd = (...a) => nested(["run", "nagi", "overview", ...a])
const press = (...steps) => { const r = nested(["press", "--on", "layer:nagi-overview", ...steps]); assert.equal(r.status, 0, r.stderr) }
const pointer = (...a) => nested(["pointer", ...a.map(String)])
const active = () => json(["hyprctl", "-j", "activewindow"])?.address || ""
const cursor = () => nested(["run", "hyprctl", "cursorpos"]).stdout.trim()
async function until(check, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = check()
    if (v) return v
    await sleep(60)
  }
  return check()
}

// asked again: a layer that is going gives the focus back over one asked meanwhile
async function focus(title) {
  assert.ok(await until(() => { if (active() === id(title)) return true; hypr(`hl.dsp.focus({ window = "address:${id(title)}" })`) }), "focus on " + title)
  await sleep(150)
  assert.equal(active(), id(title), "focus stays on " + title)
}

const WS = 7
const mine = () => clients().filter(c => c.workspace.id === WS || c.title.startsWith("ar-"))
const at = title => { const c = clients().find(x => x.title === title); return c ? { x: c.at[0], y: c.at[1], w: c.size[0], h: c.size[1] } : null }
const id = title => clients().find(x => x.title === title)?.address
async function open(title) {
  hypr(`hl.dsp.exec_cmd("foot -T ${title} sh -c 'sleep 900'")`)
  assert.ok(await until(() => id(title), 5000), title + " opened")
  await sleep(120)
}
async function start(n) {
  cmd("close")
  for (const c of mine()) hypr(`hl.dsp.window.close({ window = "address:${c.address}" })`)
  assert.ok(await until(() => mine().length === 0), "an empty workspace")
  hypr(`hl.dsp.focus({ workspace = "${WS}" })`)
  for (const t of ["ar-a", "ar-b", "ar-c", "ar-d", "ar-e", "ar-f"].slice(0, n)) await open(t)
  pointer("move", 5, 5)
}
async function show() {
  cmd("open")
  assert.ok(await until(() => overview().open && Object.keys(overview().placed).length === overview().windows.length), "the overview")
  await sleep(250)
}
// the centre of a window's cell on the screen
const centre = (o, a) => { const p = o.placed[a]; return [Math.round(o.area.x + p.x + p.width / 2), Math.round(o.area.y + p.y + p.height / 2)] }
const near = (a, b, by = 2) => a && b && ["x", "y", "w", "h"].every(k => Math.abs(a[k] - b[k]) <= by)
const same = (a, b, why) => assert.ok(near(a, b), `${why}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`)
// what must not move
function still() {
  const was = { focus: active(), workspace: json(["hyprctl", "-j", "activeworkspace"]).id }
  return () => assert.deepEqual({ focus: active(), workspace: json(["hyprctl", "-j", "activeworkspace"]).id }, was, "focus and workspace")
}
// the miniature agrees with Hyprland, window by window
async function agrees() {
  const ok = await until(() => {
    const o = overview(), m = json(["hyprctl", "-j", "monitors"]).find(x => x.focused)
    return Object.entries(o.placed).filter(([, p]) => p.aside === "").every(([a, p]) => {
      const c = clients().find(x => x.address === a), k = o.stage.k
      return c && near({ x: p.x, y: p.y, w: p.width, h: p.height },
        { x: o.stage.x + (c.at[0] - m.x) * k, y: o.stage.y + (c.at[1] - m.y) * k, w: c.size[0] * k, h: c.size[1] * k }, 1)
    })
  })
  assert.ok(ok, "the overview shows them where Hyprland has them")
}

// how much of the overview's screen is of each colour (share of the pixels)
function colours(file, ...list) {
  nested(["run", "grim", file])
  const h = spawnSync("magick", [file, "-format", "%c", "histogram:info:"], { encoding: "utf8", maxBuffer: 1 << 28 }).stdout
  return list.map(c => { const m = [...h.matchAll(/^\s*(\d+):.*#([0-9A-F]{6})/gm)].filter(x => x[2] === c); return m.reduce((n, x) => n + Number(x[1]), 0) / (1280 * 720) })
}

let log = 0
const shellLog = () => nested(["run", "sh", "-c", "cat $XDG_RUNTIME_DIR/nagi-dev/nested/shell.log"]).stdout
before(async () => {
  if (skip) return
  assert.ok(await until(() => typeof overview().open === "boolean", 20000), "the nested shell answers")
  log = shellLog().length
})
after(() => {
  if (skip) return
  cmd("close")
  for (const c of clients()) if (c.title.startsWith("ar-")) hypr(`hl.dsp.window.close({ window = "address:${c.address}" })`)
})

test("nested: swap by keys, command and pointer", { skip, timeout: 90000 }, async () => {
  await start(3)   // a | (b / c), c has the focus
  await show()
  await agrees()
  const fixed = still(), A = at("ar-a"), B = at("ar-b"), C = at("ar-c")
  cmd("select", id("ar-b"))
  const where = cursor()
  press("+super", "+shift", "left", "-shift", "-super")
  assert.ok(await until(() => near(at("ar-b"), A)), "b went to a's place")
  same(at("ar-a"), B, "a took b's")
  assert.equal(cursor(), where, "the pointer")
  assert.equal(overview().selected, id("ar-b"), "still selected")
  assert.ok(overview().open, "still open")
  await agrees()
  cmd("swap", id("ar-c"))
  assert.ok(await until(() => near(at("ar-b"), C) && near(at("ar-c"), A)), "by command, a chosen one")
  assert.match(cmd("swap", "down").stderr, /no window on that side/)
  fixed()
  // the pointer: c onto a
  await agrees()
  const o = overview(), ca = at("ar-a"), cc = at("ar-c")
  pointer("drag", ...centre(o, id("ar-c")), ...centre(o, id("ar-a")))
  assert.ok(await until(() => near(at("ar-c"), ca) && near(at("ar-a"), cc)), "dragged onto another: both swap")
  assert.equal(overview().selected, id("ar-c"))
  fixed()
  // dropped on nothing, and let go of in the middle with Esc
  const all = ["ar-a", "ar-b", "ar-c"].map(at)
  pointer("drag", ...centre(o, id("ar-c")), 60, 300)
  const p = spawn(dev, ["nested", "pointer", "drag", ...centre(overview(), id("ar-c")), ...centre(overview(), id("ar-b")), 60].map(String), { stdio: "ignore" })
  await sleep(900)
  press("escape")
  await new Promise(r => p.on("exit", r))
  await sleep(200)
  assert.ok(overview().open, "Esc ends the drag, not the overview")
  ;["ar-a", "ar-b", "ar-c"].forEach((t, i) => same(at(t), all[i], t + " stays"))
})

test("nested: resize by keys, command and an edge dragged", { skip, timeout: 90000 }, async () => {
  await start(3)
  await show()
  const fixed = still(), A = at("ar-a"), B = at("ar-b")
  cmd("select", id("ar-a"))
  press("+super", "equal", "-super")
  assert.ok(await until(() => Math.abs(at("ar-a").w - A.w - 100) <= 2), "SUPER + = widens the selected one, not the focused")
  assert.ok(Math.abs(at("ar-b").w - B.w + 100) <= 2, "its neighbour gives way")
  await agrees()
  press("+super", "+equal", "sleep:900", "-equal", "-super")
  assert.ok(await until(() => at("ar-b").w <= 220), "it repeats while held")
  await sleep(200)
  assert.ok(at("ar-b").w >= 99, "never under the minimum: " + at("ar-b").w)
  cmd("resize", "narrower")
  await agrees()
  cmd("edge", "right", String(A.x + A.w - at("ar-a").x - at("ar-a").w))
  assert.ok(await until(() => near(at("ar-a"), A)), "nagi overview edge: back")
  // the pointer on the edge between a and b, c
  await agrees()
  let o = overview()
  const p = o.placed[id("ar-a")], x = Math.round(o.area.x + p.x + p.width + 3), y = Math.round(o.area.y + p.y + 40)
  pointer("drag", x, y, x + 60, y)
  const want = A.w + 60 / o.stage.k
  assert.ok(await until(() => Math.abs(at("ar-a").w - want) <= 4), `dragged: ${at("ar-a").w}, wanted ${want}`)
  await agrees()
  // Esc in the middle: back where it was
  const now = at("ar-a")
  o = overview()
  const q = o.placed[id("ar-a")], x2 = Math.round(o.area.x + q.x + q.width + 3)
  const d = spawn(dev, ["nested", "pointer", "drag", x2, y, x2 - 120, y, 60].map(String), { stdio: "ignore" })
  await sleep(1000)
  assert.ok(Math.abs(at("ar-a").w - now.w) > 4, "Hyprland's windows go along during the drag")
  press("escape")
  await new Promise(r => d.on("exit", r))
  assert.ok(await until(() => near(at("ar-a"), now)), "cancelled: " + JSON.stringify(at("ar-a")))
  assert.ok(overview().open)
  fixed()
})

test("nested: the edge between two pairs side by side", { skip, timeout: 60000 }, async () => {
  await start(0)
  await open("ar-a")
  await open("ar-c")
  hypr(`hl.dsp.focus({ window = "address:${id("ar-a")}" })`)
  await open("ar-b")
  if (at("ar-a").y !== at("ar-b").y) hypr('hl.dsp.layout("togglesplit")')
  hypr(`hl.dsp.focus({ window = "address:${id("ar-c")}" })`)
  await open("ar-d")
  if (at("ar-c").y !== at("ar-d").y) hypr('hl.dsp.layout("togglesplit")')
  await sleep(300)
  await show()
  const fixed = still(), was = ["ar-a", "ar-b", "ar-c", "ar-d"].map(at)
  cmd("select", id("ar-b"))
  cmd("edge", "right", "60")
  assert.ok(await until(() => Math.abs(at("ar-c").x - was[2].x - 60) <= 2), "the middle edge moved")
  assert.ok(Math.abs(at("ar-a").w - was[0].w - 30) <= 2 && Math.abs(at("ar-d").w - was[3].w + 30) <= 2, "both pairs keep their halves")
  cmd("edge", "right", "-60")
  assert.ok(await until(() => ["ar-a", "ar-b", "ar-c", "ar-d"].every((t, i) => near(at(t), was[i]))), "and back")
  fixed()
})

test("nested: a floating window: moved, pulled, never swapped", { skip, timeout: 60000 }, async () => {
  await start(2)
  await open("ar-f")
  const f = id("ar-f")
  hypr(`hl.dsp.window.float({ action = "on", window = "address:${f}" })`)
  hypr(`hl.dsp.window.resize({ x = 400, y = 300, window = "address:${f}" })`)
  hypr(`hl.dsp.window.move({ x = 300, y = 200, window = "address:${f}" })`)
  hypr(`hl.dsp.focus({ window = "address:${id("ar-a")}" })`)
  await sleep(300)
  await show()
  const fixed = still(), was = ["ar-a", "ar-b"].map(at)
  await agrees()
  let o = overview()
  const c = centre(o, f), F = at("ar-f")
  pointer("drag", ...c, c[0] + 80, c[1] + 40)
  assert.ok(await until(() => near(at("ar-f"), { x: F.x + 80 / o.stage.k, y: F.y + 40 / o.stage.k, w: F.w, h: F.h }, 4)), "moved: " + JSON.stringify(at("ar-f")))
  await agrees()
  // its right side
  o = overview()
  const p = o.placed[f], G = at("ar-f"), x = Math.round(o.area.x + p.x + p.width - 3), y = Math.round(o.area.y + p.y + p.height / 2)
  pointer("drag", x, y, x + 50, y)
  assert.ok(await until(() => near(at("ar-f"), { x: G.x, y: G.y, w: G.w + 50 / o.stage.k, h: G.h }, 4)), "pulled: " + JSON.stringify(at("ar-f")))
  // off the screen: it stays whole
  cmd("select", f)
  cmd("place", "5000", "5000")
  const m = json(["hyprctl", "-j", "monitors"])[0]
  assert.ok(await until(() => at("ar-f").x + at("ar-f").w === m.width && at("ar-f").y + at("ar-f").h === m.height), "inside: " + JSON.stringify(at("ar-f")))
  cmd("place", "100", "100", "10", "10")
  assert.ok(await until(() => near(at("ar-f"), { x: 100, y: 100, w: 100, h: 100 })), "the minimum")
  assert.match(cmd("swap", "left").stderr, /floating/)
  // a tiled one dropped onto it: nothing
  cmd("place", "100", "100", "400", "300")
  await agrees()
  o = overview()
  pointer("drag", ...centre(o, id("ar-b")), ...centre(o, f))
  await sleep(300)
  ;["ar-a", "ar-b"].forEach((t, i) => same(at(t), was[i], t + " stays"))
  fixed()
})

test("nested: every window can be reached: minimized, behind a full one, in a group; none", { skip, timeout: 90000 }, async () => {
  await start(3)
  nested(["run", "nagi", "window", "minimize", id("ar-b")])
  assert.ok(await until(() => clients().find(c => c.title === "ar-b")?.workspace.name === "special:minimized"))
  await show()
  assert.deepEqual(overview().aside.map(a => a.why), ["minimized"])
  cmd("select", "down")
  assert.equal(overview().selected, id("ar-b"), "the arrows get there")
  assert.match(cmd("resize", "wider").stderr, /not in the arrangement/)
  cmd("close")
  for (const [mode, name] of [["maximized", "maximized"], ["fullscreen", "full screen"]]) {
    await focus("ar-a")
    hypr(`hl.dsp.window.fullscreen({ mode = "${mode}" })`)
    await sleep(300)
    await show()
    const o = overview()
    assert.deepEqual(o.aside.map(a => a.why).sort(), ["hidden", "minimized"], name)
    cmd("select", id("ar-a"))
    assert.match(cmd("swap", "right").stderr, /full screen or maximized/)
    // the hidden one, chosen: it gets the focus
    cmd("select", id("ar-c"))
    cmd("commit")
    assert.ok(await until(() => active() === id("ar-c")), "the one behind it can be chosen, " + name)
    hypr(`hl.dsp.focus({ window = "address:${id("ar-a")}" })`)
    if (clients().find(c => c.title === "ar-a").fullscreen) hypr(`hl.dsp.window.fullscreen({ mode = "${mode}" })`)
    await sleep(200)
  }
  // a group of two
  await focus("ar-a")
  hypr("hl.dsp.group.toggle()")
  await focus("ar-c")
  hypr('hl.dsp.window.move({ into_group = "left" })')
  await sleep(300)
  assert.equal(clients().find(c => c.title === "ar-a").grouped.length, 2, "grouped")
  await show()
  const g = overview()
  assert.deepEqual(g.aside.map(a => a.why).sort(), ["group", "minimized"])
  const other = g.aside.find(a => a.why === "group").address
  cmd("select", other)
  cmd("commit")
  assert.ok(await until(() => active() === other), "the other of the group can be chosen")
  // nothing at all
  await start(0)
  await show()
  assert.deepEqual([overview().windows, overview().selected], [[], ""])
  press("left", "return", "escape")
  assert.ok(await until(() => overview().open === false))
})

test("nested: the pictures stay while windows are resized, and go on afterwards", { skip, timeout: 90000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-arrange-")), file = join(dir, "shot.png")
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  await start(0)
  const RED = "C02020", GREEN = "20C020", BLUE = "2020C0"
  // each repaints all the time; the first turns blue when told
  for (const [title, c] of [["ar-a", RED], ["ar-b", GREEN]]) {
    writeFileSync(join(dir, title), `while :; do [ -e ${dir}/go ] && [ ${title} = ar-a ] && printf '\\033]11;#${BLUE}\\007'; printf .; printf '\\r'; sleep 0.03; done`)
    hypr(`hl.dsp.exec_cmd("foot -o colors-dark.background=${c} -o colors-dark.foreground=${c} -T ${title} sh ${join(dir, title)}")`)
    assert.ok(await until(() => id(title), 5000), title + " opened")
    await sleep(120)
  }
  await show()
  const there = why => { const [r, g] = colours(file, RED, GREEN); assert.ok(r > 0.01 && g > 0.01, `${why}: red ${r}, green ${g}`) }
  await sleep(400)
  there("open")
  cmd("select", id("ar-a"))
  const during = async (what, child) => {
    let done = false, n = 0
    child.on("exit", () => { done = true })
    while (!done) { there(what); n++; await sleep(5) }
    assert.ok(n > 3, what + ": looked at " + n)
    await sleep(500)
    there("after " + what)
  }
  const go = (...a) => spawn(dev, ["nested", ...a], { stdio: "ignore" })
  const width = at("ar-a").w
  await during("a key held", go("press", "--on", "layer:nagi-overview", "+super", "+minus", "sleep:1000", "-minus", "-super"))
  assert.ok(at("ar-a").w < width - 100, "it was resized")
  const o = overview(), p = o.placed[id("ar-a")]
  const x = Math.round(o.area.x + p.x + p.width + 2), y = Math.round(o.area.y + p.y + p.height / 2), was = at("ar-a").w
  await during("an edge dragged", go("pointer", "drag", String(x), String(y), String(x + 150), String(y), "60"))
  assert.ok(at("ar-a").w > was + 50, "its edge moved")
  // a picture that goes on, not the last one kept
  writeFileSync(join(dir, "go"), "")
  assert.ok(await until(() => colours(file, BLUE)[0] > 0.03, 4000), "still live")
  cmd("close")
})

test("nested: a workspace of another monitor, at another scale, without going there", { skip, timeout: 90000 }, async t => {
  await start(3)
  await focus("ar-c")
  nested(["run", "hyprctl", "output", "create", "headless", "NAGI-B"])
  nested(["run", "hyprctl", "eval", 'hl.monitor({ output = "NAGI-B", mode = "1920x1080", position = "1280x0", scale = 1.5 })'])
  t.after(() => nested(["run", "hyprctl", "output", "remove", "NAGI-B"]))
  assert.ok(await until(() => json(["hyprctl", "-j", "monitors"])?.some(m => m.name === "NAGI-B" && m.scale === 1.5)))
  hypr('hl.dsp.focus({ monitor = "NAGI-B" })')
  await sleep(300)
  const fixed = still(), where = cursor(), monitor = () => json(["hyprctl", "-j", "monitors"]).find(m => m.focused).name
  assert.equal(monitor(), "NAGI-B")
  await show()
  for (let i = 0; i < 12 && overview().workspace !== String(WS); i++) cmd("next")
  assert.equal(overview().workspace, String(WS), "stepped there")
  assert.ok(await until(() => overview().windows.length === 3 && Object.keys(overview().placed).length === 3))
  const A = at("ar-a"), B = at("ar-b")
  cmd("select", id("ar-b"))
  assert.equal(cmd("swap", "left").stderr, "")
  assert.ok(await until(() => near(at("ar-b"), A)), "swapped there")
  same(at("ar-a"), B, "the other one")
  cmd("resize", "narrower")
  assert.ok(await until(() => at("ar-b").w === A.w - 100), "resized there")
  const right = at("ar-b").w
  cmd("edge", "right", "50")
  assert.ok(await until(() => at("ar-b").w === right + 50), "its edge moved")
  await sleep(500)
  assert.equal(overview().workspace, String(WS), "still showing it")
  assert.equal(monitor(), "NAGI-B", "the focused monitor")
  assert.equal(cursor(), where, "the pointer")
  fixed()
  cmd("close")
  hypr('hl.dsp.focus({ monitor = "WAYLAND-1" })')
})

test("nested: no warning from any of it", { skip }, () => {
  assert.deepEqual(shellLog().slice(log).split("\n").filter(l => /WARN|ERROR/.test(l) && !/portal|screencopy/.test(l)).map(l => l.slice(0, 300)), [])
})
