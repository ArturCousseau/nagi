// The applets of kit/applets.md on a nested bar (task 65a): "In 5 minutes" and each recipe, as the
// guide has them, load and do what they say; an edited backend.sh reloads a `poll` and a `stream`
// applet, with no old process left, and runs in the applet's folder. Everything goes in the nested
// session's test config and data folders, never ~/.config. Opt-in: `dev/bin/nagi-dev nested start
// --fake-system`, then `NAGI_TEST_NESTED=1 node --test tests/nested/kit-applets.test.mjs`.
import "../env-guard.mjs"
import { after, before, test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { guide, recipes } from "../kit/recipes.mjs"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const nestedDir = join(process.env.XDG_RUNTIME_DIR || "", "nagi-dev/nested")
const config = join(nestedDir, "config"), applets = join(config, "applets"), bar = join(config, "bar.json")
const todo = join(nestedDir, "xdg/data/nagi-todo.txt")
const opted = process.env.NAGI_TEST_NESTED === "1"
const options = { skip: opted ? false : "opt-in: NAGI_TEST_NESTED=1, with a nested session" }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", timeout: 30000 })
const nagi = (...args) => nested("run", "nagi", ...args)
const ok = r => { assert.equal(r.status, 0, r.stderr); return r.stdout }
const log = () => readFileSync(join(nestedDir, "shell.log"), "utf8").replace(/\x1b\[[0-9;]*m/g, "")
const state = id => JSON.parse(ok(nagi("applet", "list", "--json"))).find(a => a.id === id)
// processes that run this applet's backend
const running = id => readdirSync("/proc").filter(p => /^\d+$/.test(p)).filter(p => {
  try { return readFileSync(`/proc/${p}/cmdline`, "utf8").includes(join(applets, id, "backend.sh")) } catch (e) { return false }
})
async function until(what, check, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (check()) return
  assert.fail("waited for: " + what + "\n" + log().split("\n").slice(-15).join("\n"))
}
// what the shell said of this applet that isn't information
const complaints = (from, id) => log().slice(from).split("\n").filter(l => /WARN|ERROR/.test(l) && l.includes(id))
function write(id, files) {
  mkdirSync(join(applets, id), { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(applets, id, name), text)
}

const ids = [...Object.keys(recipes), "my-load", "my-probe"]
let saved = false
before(async () => {
  if (!opted) return
  assert.ok(existsSync(join(nestedDir, "env")) && existsSync(config), "a nested session")
  saved = existsSync(bar)
  if (saved) copyFileSync(bar, bar + ".before-test")
  rmSync(todo, { force: true })
  for (const id of ids) rmSync(join(applets, id), { recursive: true, force: true })
  // a shell that hasn't seen these folders: it keeps what it read of one
  ok(nested("shell-restart"))
  await sleep(3000)
})
after(() => {
  if (!opted) return
  for (const id of ids) { nagi("applet", "disable", id); rmSync(join(applets, id), { recursive: true, force: true }) }
  if (saved) { copyFileSync(bar + ".before-test", bar); rmSync(bar + ".before-test") }
  else rmSync(bar, { force: true })
  rmSync(todo, { force: true })
})

test("In 5 minutes, pasted: on the bar with its value, and off it again", options, async () => {
  const from = log().length
  const [paste, back] = [...guide.slice(0, guide.indexOf("## How an applet works")).matchAll(/```sh\n([\s\S]*?)```/g)].map(m => m[1].replaceAll("~/.config/nagi", "$NAGI_CONFIG_DIR"))
  assert.ok(!paste.includes("~") && !back.includes("~"))
  ok(nested("run", "bash", "-c", `[[ $NAGI_CONFIG_DIR == "${config}" ]] && ` + "{ " + paste + "\n}"))
  await until("my-load loaded", () => state("my-load")?.status === "loaded")
  assert.deepEqual(complaints(from, "my-load"), [])
  ok(nested("run", "bash", "-c", back))
  assert.ok(!existsSync(join(applets, "my-load")))
  assert.ok(!readFileSync(bar, "utf8").includes("my-load"))
})

test("the recipes load, with their panels, and nothing is said in the log", options, async () => {
  const from = log().length
  for (const [id, files] of Object.entries(recipes)) {
    ok(nagi("applet", "new", id))
    for (const f of ["Panel.qml", "backend.sh"]) if (!(f in files)) rmSync(join(applets, id, f))
    write(id, files)
    ok(nagi("applet", "enable", id, "right"))
    await until(id + " loaded", () => state(id)?.status === "loaded")
  }
  await sleep(1500)
  for (const id of ["my-system", "my-todo"]) {
    ok(nagi("panel", "open", id))
    await sleep(900)
    ok(nagi("panel", "close", id))
  }
  for (const id of Object.keys(recipes)) assert.deepEqual(complaints(from, id), [], id)
  assert.ok(!/failed to load|TypeError|ReferenceError|binding loop/i.test(log().slice(from)))
  assert.equal(running("my-todo").length, 1, "one stream")
})

test("the emoji recipe: a click opens the list", options, async () => {
  // alone at the left, right after the workspaces: its place doesn't depend on a font's widths
  ok(nagi("applet", "move", "my-emoji", "left"))
  await sleep(1200)
  const open = () => JSON.parse(ok(nagi("launcher", "status", "--json"))).open === true
  nagi("launcher", "close")
  for (let x = 90; x <= 150 && !open(); x += 10) {
    nested("pointer", "move", String(x - 2), "18")
    nested("pointer", "click", String(x), "18")
    await sleep(700)
  }
  assert.ok(open(), "the launcher")
  ok(nagi("launcher", "close"))
})

test("the to-do recipe: a click on an item marks it done, and the bar hears of it", options, async () => {
  assert.match(readFileSync(todo, "utf8"), /^\[ \] Water the plants$/m)
  ok(nagi("panel", "open", "my-todo"))
  await sleep(900)
  const marked = () => /^\[x\] Water the plants$/m.test(readFileSync(todo, "utf8"))
  const layers = JSON.parse(ok(nested("run", "hyprctl", "layers", "-j")))
  assert.ok(Object.keys(layers).length > 0)
  // the panel: 340 wide, 16 from the right edge, its first item about 110 under the top
  for (let y = 104; y <= 124 && !marked(); y += 10) {
    nested("pointer", "move", "972", String(y - 1))
    nested("pointer", "click", "975", String(y))
    await sleep(600)
  }
  assert.ok(marked(), readFileSync(todo, "utf8"))
  nagi("panel", "close", "my-todo")
})

// a widget that says in the log what its backend gave it
const probe = (mode, more) => ({
  "manifest.json": JSON.stringify({ id: "my-probe", name: "Probe", version: "0.1.0", requires: [], mode, ...more, section: "right", collapsible: true, settings: {} }),
  "Widget.qml": `import QtQuick
import qs.components
AppletWidget {
  implicitWidth: 10; implicitHeight: 10
  onBackendDataChanged: if (backendData) console.info("probe: " + backendData.say + " in " + backendData.pwd)
}
`,
})
const line = say => `printf '{"say": "${say}", "pwd": "%s"}\\n' "$PWD"`
const backend = { poll: say => line(say) + "\n", stream: say => line(say) + "\nwhile :; do sleep 1; done\n" }

for (const [mode, more] of [["poll", { interval: 3600 }], ["stream", {}]])
  test(`${mode}: an edited backend.sh reloads the applet, in its folder, with no old process left`, options, async () => {
    const from = log().length, where = " in " + join(applets, "my-probe")
    const said = text => log().slice(from).includes("probe: " + text + where)
    write("my-probe", { ...probe(mode, more), "backend.sh": backend[mode]("first") })
    ok(nagi("applet", "enable", "my-probe", "right"))
    await until("the first answer", () => said("first"))
    const old = running("my-probe")
    assert.equal(old.length, mode === "stream" ? 1 : 0)
    writeFileSync(join(applets, "my-probe/backend.sh"), backend[mode]("second"))
    await until("the edited backend's answer", () => said("second"))
    await until("the old process to end", () => !running("my-probe").some(p => old.includes(p)))
    assert.equal(running("my-probe").length, mode === "stream" ? 1 : 0)
    ok(nagi("applet", "disable", "my-probe"))
    await until("no process after disable", () => running("my-probe").length === 0)
    assert.deepEqual(complaints(from, "my-probe"), [])
    rmSync(join(applets, "my-probe"), { recursive: true })
  })
