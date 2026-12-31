// The keys of the user's apps (56b), in the nested session: a real key press opens the app when it is
// closed and goes to its last used window when it isn't (another workspace, another monitor, minimized,
// one of several), again goes to the next one; web apps, terminal programs, two entries of one class,
// odd ids, an app removed and installed again, the shell stopped. Opt-in, as launcher-speed.test.mjs
// (`nested start --base`): `NAGI_TEST_NESTED=1 node --test tests/nested/app-keys.test.mjs`.
import "../env-guard.mjs"
import { test, before, after, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, spawn } from "node:child_process"
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const dev = join(repo, "dev/bin/nagi-dev")
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 40000 })
const on = process.env.NAGI_TEST_NESTED === "1" && nested("run", "nagi", "launcher", "status", "--json").status === 0
const skip = on ? false : "needs NAGI_TEST_NESTED=1 and a running nested session (--base)"
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(check, ms = 6000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) {
    const v = check()
    if (v) return v
  }
  return check()
}

let data, dirs
const run = (...args) => nested("run", "env", "NAGI_APP_DIRS=" + dirs, ...args)
const ok = r => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout }
const hypr = what => JSON.parse(ok(run("hyprctl", what, "-j")))
const windows = cls => hypr("clients").filter(c => c.class === cls && c.mapped)
const active = () => hypr("activewindow")
const eval_ = lua => ok(run("hyprctl", "eval", lua))
const file = id => join(data, "applications", id + ".desktop")
const FAKE = join(repo, "tests/windows/fake-window.py")
function app(id, lines) {
  writeFileSync(file(id), "[Desktop Entry]\nType=Application\n" + Object.entries({ Name: id, ...lines }).map(([k, v]) => k + "=" + v).join("\n") + "\n")
}
const opened = []
async function window(cls, title = cls) {
  const before = windows(cls).length
  opened.push(spawn(dev, ["nested", "run", "python3", FAKE, cls, "--title", title], { stdio: "ignore" }))
  assert.ok(await until(() => windows(cls).length === before + 1), "no window: " + cls)
  await sleep(250)
  return windows(cls).find(w => w.title === title).address
}
// back to the test terminal, on the first workspace: the keys go only there
async function home() {
  const t = hypr("clients").find(c => /ghostty|foot|kitty|alacritty/i.test(c.class))
  assert.ok(t, "no test terminal")
  eval_(`hl.dispatch(hl.dsp.focus({ window = "address:${t.address}" }))`)
  assert.ok(await until(() => active().address === t.address), "the terminal isn't focused")
  await sleep(150)
}
const press = key => ok(nested("press", "+super", "+ctrl", "+alt", key, "-alt", "-ctrl", "-super"))
const focused = async (address, why) => assert.ok(await until(() => active().address === address), why + ": " + JSON.stringify(active().title))
const set = (id, key) => ok(run("nagi", "keys", "set", "app/" + id, "HYPR + " + key))
const bound = id => hypr("binds").some(b => b.description && b.description.includes(id))
const IDS = ["t.Keyed", "t-web", "t-tui", "t-one", "t-two", `t it's "odd" $(id)`]

before(async () => {
  if (!on) return
  data = nested("run", "sh", "-c", "echo $XDG_DATA_HOME").stdout.trim()
  assert.match(data, /nagi-dev\/nested/)
  mkdirSync(join(data, "applications"), { recursive: true })
  dirs = join(repo, "tests/fake-apps") + ":" + data
  app("t.Keyed", { Exec: `python3 ${FAKE} t.Keyed --title opened` })
  app("t-web", { Exec: "chromium --app=https://t.example/x" })
  app("t-tui", { Exec: "true", Terminal: "true" })
  app("t-one", { Exec: "true", StartupWMClass: "t-same" })
  app("t-two", { Exec: "true", StartupWMClass: "t-same" })
  app(IDS[5], { Name: `Odd "]] = os.exit() ' \\\\ $(id)`, Exec: `python3 ${FAKE} t-odd --title odd`, StartupWMClass: "t-odd" })
  ok(nested("shell-restart", "NAGI_APP_DIRS=" + dirs))
  await until(() => nested("run", "nagi", "launcher", "status", "--json").status === 0, 15000)
  await sleep(2500)
})
async function closeAll() {
  const ours = () => hypr("clients").filter(w => /^t[.-]|^chrome-t|^chromium$/.test(w.class))
  for (const w of ours()) eval_(`hl.dispatch(hl.dsp.window.close({ window = "address:${w.address}" }))`)
  await until(() => ours().length === 0)
}
beforeEach(async () => {
  if (!on) return
  await closeAll()
  await home()
})
after(async () => {
  if (!on) return
  await closeAll()
  for (const id of IDS) run("nagi", "keys", "reset", "app/" + id)
  for (const id of IDS) rmSync(file(id), { force: true })
  for (const p of opened) p.kill()
  nested("shell-restart")
})

test("closed: the key opens it; open: it is focused, from another workspace", { skip }, async () => {
  set("t.Keyed", "Z")
  assert.ok(await until(() => bound("t.Keyed")))
  press("z")
  const w = await until(() => windows("t.Keyed")[0], 9000)
  assert.ok(w, "not opened")
  eval_(`hl.dispatch(hl.dsp.window.move({ window = "address:${w.address}", workspace = "4", follow = false }))`)
  await home()
  assert.notEqual(hypr("activeworkspace").id, 4)
  press("z")
  await focused(w.address, "on another workspace")
  assert.equal(hypr("activeworkspace").id, 4)
  assert.equal(windows("t.Keyed").length, 1)
})

test("minimized: brought back", { skip }, async () => {
  const a = await window("t.Keyed")
  ok(run("nagi", "window", "minimize", a))
  await home()
  press("z")
  await focused(a, "minimized")
  assert.doesNotMatch(windows("t.Keyed")[0].workspace.name, /special/)
})

test("several: the last used one, then the next, round", { skip }, async () => {
  const a = await window("t.Keyed", "a"), b = await window("t.Keyed", "b"), c = await window("t.Keyed", "c")
  eval_(`hl.dispatch(hl.dsp.focus({ window = "address:${b}" }))`)
  await sleep(400)
  await home()
  press("z")
  await focused(b, "the last used")
  const seen = [b]
  for (let i = 0; i < 2; i++) {
    ok(run("nagi", "app", "focus", "t.Keyed"))
    await until(() => !seen.includes(active().address))
    seen.push(active().address)
  }
  assert.deepEqual([...seen].sort(), [a, b, c].sort())
  ok(run("nagi", "app", "focus", "t.Keyed"))
  await focused(b, "round")
})

test("on another monitor", { skip }, async () => {
  ok(run("hyprctl", "output", "create", "headless", "T-1"))
  try {
    const a = await window("t.Keyed")
    await until(() => hypr("monitors").some(m => m.name === "T-1"))
    eval_(`hl.dispatch(hl.dsp.window.move({ window = "address:${a}", monitor = "T-1", follow = false }))`)
    await sleep(300)
    await home()
    press("z")
    await focused(a, "on another monitor")
    assert.equal(hypr("monitors").find(m => m.focused).name, "T-1")
  } finally {
    await home()
    ok(run("hyprctl", "output", "remove", "T-1"))
  }
})

test("a web app and its browser: each its own window", { skip }, async () => {
  set("t-web", "X")
  const browser = await window("chromium")
  const web = await window("chrome-t.example__x-Default")
  eval_(`hl.dispatch(hl.dsp.focus({ window = "address:${browser}" }))`)
  await sleep(400)
  await home()
  press("x")
  await focused(web, "the web app")
})

test("a program in the terminal always opens; two entries of one class share its window", { skip }, async () => {
  for (const id of ["t-one", "t-two"]) {
    const w = windows("t-same")[0]?.address || await window("t-same")
    await home()
    ok(run("nagi", "app", "focus", id))
    await focused(w, id)
  }
  await window("t-tui")
  await home()
  const before = hypr("clients").length
  ok(run("nagi", "app", "focus", "t-tui"))
  await sleep(500)
  assert.notEqual(active().class, "t-tui")
  assert.ok(hypr("clients").length >= before)
})

test("an odd id and name: a key as any other, no code of theirs", { skip }, async () => {
  set(IDS[5], "A")
  await sleep(300)
  assert.equal(ok(run("hyprctl", "configerrors")).trim(), "")
  press("a")
  assert.ok(await until(() => windows("t-odd")[0], 9000), "not opened")
})

test("removed: the bind goes, the row says so; installed again: it is back", { skip }, async () => {
  const lines = { Exec: "true" }
  app("t-one", lines)
  set("t-one", "S")
  assert.ok(await until(() => bound("t-one")))
  rmSync(file("t-one"))
  assert.ok(await until(() => !bound("t-one"), 12000), "still bound")
  const row = JSON.parse(ok(run("nagi", "keys", "list", "--json"))).find(r => r.id === "app/t-one")
  assert.equal(row.missing, true)
  app("t-one", lines)
  assert.ok(await until(() => bound("t-one"), 12000), "not bound again")
})

test("the shell stopped: the key only opens it", { skip }, async () => {
  const pid = JSON.parse(spawnSync("qs", ["list", "-a", "-j"], { encoding: "utf8" }).stdout).find(x => x.config_path === join(repo, "shell/shell.qml")).pid
  process.kill(pid, "SIGTERM")
  await until(() => !existsSync("/proc/" + pid))
  await window("t.Keyed", "first")
  await home()
  press("z")
  assert.ok(await until(() => windows("t.Keyed").length === 2, 9000), "not opened")
})
