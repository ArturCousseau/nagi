// A click on a notification (58b), in the nested session: with no action, the app's last used window
// (another workspace, minimized) or the app opened; with one, the window the app opens or asks
// attention for; from the card, the bell's list and `nagi notify open`; senders that can't be told.
// Opt-in, as app-keys.test.mjs (`nested start --base --fake-system`):
// `NAGI_TEST_NESTED=1 node --test tests/nested/notification-click.test.mjs`.
import "../env-guard.mjs"
import { test, before, after, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, spawn } from "node:child_process"
import { mkdirSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const dev = join(repo, "dev/bin/nagi-dev")
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 40000 })
const on = process.env.NAGI_TEST_NESTED === "1" && nested("run", "nagi", "launcher", "status", "--json").status === 0
const skip = on ? false : "needs NAGI_TEST_NESTED=1 and a running nested session (--base)"
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) {
    const v = check()
    if (v) return v
  }
  return check()
}

let data, dirs
// what `nested run` gives a command, read once: many short calls
let env
const run = (...args) => spawnSync(args[0], args.slice(1), { encoding: "utf8", env: { ...env, NAGI_APP_DIRS: dirs }, timeout: 20000 })
const ok = r => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout }
const hypr = what => JSON.parse(ok(run("hyprctl", what, "-j")))
const eval_ = lua => ok(run("hyprctl", "eval", `hl.dispatch(${lua})`))
const clients = () => hypr("clients").filter(c => c.mapped)
const find = title => clients().find(c => c.title === title)
const active = () => hypr("activewindow").title
const list = () => JSON.parse(ok(run("nagi", "notify", "list", "--json")))
const FAKE = join(repo, "tests/windows/fake-notifier.py")
const APPS = { "t-plain": {}, "t-cold": { Name: "T Cold" }, "t-browser": { Categories: "Network;WebBrowser;" },
  "t-web": { Exec: "true --app=https://t.example/x", StartupWMClass: "t-webclass" } }

const procs = []
// an app with these windows → a function that makes it notify, → the notification's id
async function app(cls, titles, ...options) {
  const p = spawn(dev, ["nested", "run", "python3", "-u", FAKE, cls, ...titles.flatMap(t => ["--window", t]), ...options], { stdio: "ignore" })
  procs.push(p)
  assert.ok(await until(() => titles.every(t => find(t))), "no window of " + cls)
  if (titles.length === 0) await sleep(900)
  await sleep(250)
  return async () => {
    const last = list().at(-1)?.id ?? 0
    spawnSync("pkill", ["-USR1", "-f", `^python3 -u ${FAKE} ${cls}( |$)`])
    return (await until(() => list().find(n => n.id > last))).id
  }
}
const focus = title => eval_(`hl.dsp.focus({ window = "address:${find(title).address}" })`)
const toWorkspace = (title, ws) => eval_(`hl.dsp.window.move({ window = "address:${find(title).address}", workspace = "${ws}", follow = false })`)
// ends there and stays there (something giving the focus back would come a moment later)
async function inFront(title) {
  assert.ok(await until(() => active() === title, 3000), `in front: ${active()}, not ${title}`)
  await sleep(500)
  assert.equal(active(), title, "the focus went elsewhere")
}
const open = id => ok(run("nagi", "notify", "open", String(id)))
const gone = id => assert.ok(!list().some(n => n.id === id), "not dismissed")
// real clicks: the card, and the first line of the bell's list
// (a layer that comes up under a still pointer needs a motion first)
function clickToast() {
  ok(nested("pointer", "move", "1090", "110"))
  ok(nested("pointer", "click", "1100", "100"))
}
async function clickList() {
  ok(run("nagi", "panel", "open", "notifications"))
  await sleep(700)
  ok(nested("pointer", "click", "1000", "150"))
}

before(async () => {
  if (!on) return
  env = Object.fromEntries(nested("run", "env", "-0").stdout.split("\0").filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]))
  assert.equal(env.NAGI_NESTED, "1")
  data = env.XDG_DATA_HOME
  assert.match(data, /nagi-dev\/nested/)
  mkdirSync(join(data, "applications"), { recursive: true })
  dirs = join(repo, "tests/fake-apps") + ":" + data
  for (const [id, lines] of Object.entries(APPS))
    writeFileSync(join(data, "applications", id + ".desktop"), "[Desktop Entry]\nType=Application\n"
      + Object.entries({ Name: id, Exec: `python3 -u ${FAKE} ${id} --window ${id}-opened`, ...lines }).map(([k, v]) => k + "=" + v).join("\n") + "\n")
  ok(nested("shell-restart", "NAGI_APP_DIRS=" + dirs))
  await until(() => nested("run", "nagi", "launcher", "status", "--json").status === 0, 15000)
  await sleep(2000)
})
async function clean() {
  spawnSync("pkill", ["-TERM", "-f", `python3 -u ${FAKE} t-`])
  await until(() => !clients().some(c => c.class.startsWith("t-")))
  run("nagi", "panel", "close", "notifications")
  ok(run("nagi", "notify", "clear"))
}
beforeEach(async () => {
  if (!on) return
  await clean()
  eval_(`hl.dsp.focus({ workspace = "1" })`)
  await app("t-else", ["else"])
})
after(async () => {
  if (!on) return
  await clean()
  for (const id of Object.keys(APPS)) rmSync(join(data, "applications", id + ".desktop"), { force: true })
  for (const p of procs) p.kill()
  nested("shell-restart")
})

for (const [how, click] of [["the card", clickToast], ["the list", clickList], ["the command", open]]) {
  test(`no action, ${how}: the last used window, on another workspace`, { skip }, async () => {
    const notify = await app("t-plain", ["one", "two"], "--desktop", "t-plain")
    toWorkspace("one", 3); toWorkspace("two", 3)
    await focus("one"); await sleep(200)
    await focus("else"); await sleep(200)
    const id = await notify()
    await sleep(500)
    await click(id)
    await inFront("one")
    gone(id)
  })

  test(`an action, ${how}: the window the app asks attention for, not the last used`, { skip }, async () => {
    const notify = await app("t-plain", ["one", "two"], "--desktop", "t-plain", "--on-default", "present:two")
    await focus("one"); await sleep(200)
    toWorkspace("two", 4)
    await focus("else"); await sleep(200)
    const id = await notify()
    await sleep(500)
    await click(id)
    await inFront("two")
    gone(id)
  })
}

// the card and the list go away under the pointer, over "else": Hyprland gives the focus to what is there
for (const [how, click] of [["the card", clickToast], ["the list", clickList]]) {
  test(`${how}, clicked over another window: in front it stays, an action is still waited for`, { skip }, async () => {
    const left = clients().find(c => c.class.includes("ghostty") || c.class === "foot")
    eval_(`hl.dsp.window.close({ window = "address:${find("else").address}" })`)
    await until(() => !find("else"))
    const notify = await app("t-plain", ["one"], "--on-default", "none")
    toWorkspace(left.title, 5)
    await app("t-else", ["else"])        // at the right of "one", under the card
    await focus("one"); await sleep(200)
    await notify(); await sleep(500)
    await click()
    await inFront("one")
    eval_(`hl.dsp.window.move({ window = "address:${left.address}", workspace = "1", follow = false })`)
  })
}

test("on another monitor: the focus goes there", { skip }, async t => {
  ok(run("hyprctl", "output", "create", "headless", "SECOND"))
  t.after(() => run("hyprctl", "output", "remove", "SECOND"))
  const second = await until(() => hypr("monitors").find(m => m.name === "SECOND"))
  const notify = await app("t-plain", ["one"])
  toWorkspace("one", second.activeWorkspace.id)
  await focus("else"); await sleep(200)
  await notify(); await sleep(500)
  clickToast()
  await inFront("one")
  assert.equal(hypr("monitors").find(m => m.focused).name, "SECOND")
})

const full = title => eval_(`hl.dsp.window.fullscreen({ window = "address:${find(title).address}" })`)
for (const where of ["the same workspace", "another workspace"]) {
  test(`another window full screen, the app on ${where}: it is seen, not left behind`, { skip }, async () => {
    const notify = await app("t-plain", ["one"], "--on-default", "none")
    if (where === "another workspace") toWorkspace("one", 3)
    await focus("else"); await sleep(200)
    full("else")
    await until(() => find("else").fullscreen > 0)
    await notify(); await sleep(500)
    clickToast()
    await inFront("one")
    if (where === "the same workspace") assert.equal(find("else").fullscreen, 0, "the full screen window still covers it")
    else assert.ok(find("else").fullscreen > 0, "it lost its full screen")
  })
}

test("a critical one: the same", { skip }, async () => {
  const notify = await app("t-plain", ["one"], "--critical")
  toWorkspace("one", 3)
  await focus("else"); await sleep(200)
  const id = await notify()
  assert.equal(list().at(-1).urgency, "critical")
  await sleep(500)
  clickToast()
  await inFront("one")
  gone(id)
})

for (const action of [[], ["--on-default", "none"]]) {
  test(`two quick clicks${action.length ? ", with an action" : ""}: as one`, { skip }, async () => {
    const notify = await app("t-plain", ["one"], ...action)
    toWorkspace("one", 3)
    await focus("else"); await sleep(200)
    const id = await notify(); await sleep(500)
    ok(nested("pointer", "move", "1090", "110"))
    ok(nested("pointer", "dblclick", "1100", "100"))
    await inFront("one")
    gone(id)
  })
}

// the second click lands on what was under the card: another window, or the next card
for (const gap of ["100", "250"]) {
  test(`two quick clicks (${gap} ms) over another window, or a second card: still as one`, { skip }, async () => {
    const left = clients().find(c => c.class.includes("ghostty") || c.class === "foot")
    eval_(`hl.dsp.window.close({ window = "address:${find("else").address}" })`)
    await until(() => !find("else"))
    const notify = await app("t-plain", ["one"])
    toWorkspace(left.title, 5)
    const other = await app("t-else", ["else"])        // at the right of "one", under the card
    await focus("else"); await sleep(200)
    const twice = () => {
      ok(nested("pointer", "move", "1090", "110"))
      ok(nested("pointer", "dblclick", "1100", "100", gap))
    }
    await notify(); await sleep(500)
    twice()
    await inFront("one")
    await focus("else"); await sleep(200)
    const below = await other(), id = await notify()
    await sleep(500)
    twice()
    await inFront("one")
    gone(id)
    assert.ok(list().some(n => n.id === below), "the second click took the next card")
    eval_(`hl.dsp.window.move({ window = "address:${left.address}", workspace = "1", follow = false })`)
  })
}

test("two quick clicks, the app closed: it opens once", { skip }, async () => {
  const notify = await app("t-sender", [], "--sender", "T Cold")
  await notify(); await sleep(500)
  ok(nested("pointer", "move", "1090", "110"))
  ok(nested("pointer", "dblclick", "1100", "100"))
  await inFront("t-cold-opened")
  assert.equal(clients().filter(c => c.title === "t-cold-opened").length, 1)
})

test("minimized: it comes back", { skip }, async () => {
  const notify = await app("t-plain", ["one"])
  ok(run("nagi", "window", "minimize", find("one").address))
  await until(() => find("one").workspace.name === "special:minimized")
  open(await notify())
  await inFront("one")
})

test("no window: the app opens, by the name sent; `notify action` opens nothing", { skip }, async () => {
  const notify = await app("t-sender", [], "--sender", "T Cold")
  const id = await notify()
  assert.notEqual(run("nagi", "notify", "action", String(id)).status, 0)
  open(id)
  await inFront("t-cold-opened")
})

test("in front already: it stays, no next window", { skip }, async () => {
  const notify = await app("t-plain", ["one", "two"])
  await focus("one")
  open(await notify())
  await inFront("one")
})

test("an action that opens a window; one that does nothing: the last used; with no window: nothing opens", { skip }, async () => {
  let notify = await app("t-plain", ["one"], "--on-default", "new")
  await focus("else")
  open(await notify())
  await inFront("new")
  await clean()
  await app("t-else", ["else"])
  notify = await app("t-plain", ["one"], "--on-default", "none")
  await focus("else")
  open(await notify())
  await inFront("one")
  await clean()
  await app("t-else", ["else"])
  notify = await app("t-sender", [], "--sender", "T Cold", "--on-default", "none")
  open(await notify())
  await sleep(1200)
  assert.ok(!find("t-cold-opened"))
  assert.equal(active(), "else")
})

test("another window taken during the wait: it stays there", { skip }, async () => {
  const notify = await app("t-plain", ["one"], "--on-default", "none")
  await app("t-else2", ["third"])
  await focus("else"); await sleep(200)
  const id = await notify()
  ok(run("sh", "-c", `nagi notify open ${id}; sleep 0.2; hyprctl eval 'hl.dispatch(hl.dsp.focus({ window = "address:${find("third").address}" }))'`))
  await sleep(900)
  assert.equal(active(), "third")
})

test("a sender that can't be told: only dismissed", { skip }, async () => {
  await app("t-plain", ["one"])
  const notify = await app("t-sender", [], "--sender", "t-plain helper")
  await focus("else"); await sleep(200)
  const id = await notify()
  open(id)
  await sleep(700)
  assert.equal(active(), "else")
  gone(id)
  assert.notEqual(run("nagi", "notify", "open", "99999").status, 0)
})

test("a web app, by the site its browser names; another site: the browser", { skip }, async () => {
  await app("t-webclass", ["web"])
  let notify = await app("t-browser", ["browser"], "--desktop", "t-browser", "--on-default", "none", "--body", "t.example\n\nHi")
  await focus("else"); await sleep(200)
  open(await notify())
  await inFront("web")
  await clean()
  await app("t-else", ["else"])
  await app("t-webclass", ["web"])
  notify = await app("t-browser", ["browser"], "--desktop", "t-browser", "--on-default", "none", "--body", "other.example\n\nHi")
  await focus("else"); await sleep(200)
  open(await notify())
  await inFront("browser")
})

test("an old one of the history, after a shell restart: the same", { skip }, async () => {
  const notify = await app("t-plain", ["one"], "--desktop", "t-plain", "--on-default", "none")
  await notify()
  await sleep(700)
  ok(nested("shell-restart", "NAGI_APP_DIRS=" + dirs))
  await until(() => nested("run", "nagi", "launcher", "status", "--json").status === 0, 15000)
  await sleep(1500)
  await focus("else"); await sleep(200)
  assert.equal(list()[0].live, false)
  await clickList()
  await inFront("one")
  assert.equal(list().length, 0)
})
