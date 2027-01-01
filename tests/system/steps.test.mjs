// The steps screen (bin/nagi-steps.mjs) in a terminal, by what it shows: nothing here is about apps.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { writeFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { cut, pad, readKeys, width, wrap } from "../../bin/nagi-look.mjs"
import { logoAt, terminal } from "../terminal.mjs"

const MODULE = fileURLToPath(new URL("../../bin/nagi-steps.mjs", import.meta.url))
const DEMO = `
import { runSteps } from ${JSON.stringify(MODULE)}
const o = (id, more) => ({ id, name: id[0].toUpperCase() + id.slice(1), about: "About " + id, ...more })
const steps = [
  { id: "shells", label: "Shells", about: "Several of them", many: true,
    options: () => [o("bash", { locked: "always there", tag: "installed" }), o("zsh"), o("fish")],
    more: said => said.shells.length < 2 ? null : { id: "login", about: "Which one opens?", options: s => s.shells.map(x => o(x)), start: () => "bash" } },
  { id: "color", label: "Color", about: "Just one", start: () => "green",
    options: () => [o("red"), o("green", { tag: "in use" }), o("blue", { blocked: "no paint left" }), o("none", { last: true })] },
  { id: "size", label: "Size", about: "How big", start: () => "s3", options: () => Array.from({ length: 6 }, (_, i) => o("s" + (i + 1))) },
]
if (process.env.SLOW) { console.log("WAITING"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800) }
const r = await runSteps({ title: ["Test", "Steps"], steps: process.env.ONE ? steps.slice(1, 2) : steps, summary: said => {
  if (process.env.FAIL) throw new Error("it broke")
  const n = said.color !== "green"
  return { changes: n ? { color: ["+ paint"] } : {}, total: "1 thing", yes: "Paint", nothing: n ? "" : "Nothing to change.",
    later: () => new Promise(done => setTimeout(done, 300, { total: "1 thing, 4 MiB", detail: "a detail" })) }
} })
console.log("RESULT " + JSON.stringify(r))
`

async function demo(t, { env, ...size } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-steps-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, "demo.mjs"), DEMO)
  const m = terminal(t, [process.execPath, join(dir, "demo.mjs")], { env: { PATH: process.env.PATH, LANG: "C.UTF-8", ...env }, ...size })
  await m.until(() => m.screen.frames > 0, "the first screen")
  m.keys = async (...keys) => { for (const k of keys) await m.step(k) }
  m.over = async status => {
    const end = await m.ended()
    assert.deepEqual(end, { status, restored: true }, m.raw)
    assert.ok(!m.screen.alternate && m.screen.cursor && m.screen.wrap && !m.screen.style, "the terminal is back " + JSON.stringify(m.raw.slice(-300)))
    const r = /RESULT (.*?)\r?\n/.exec(m.raw)
    return r && JSON.parse(r[1])
  }
  return m
}

test("the text's width, the keys", () => {
  assert.deepEqual([width("凪  a"), pad("凪", 4), cut("凪凪凪", 4), cut("abc", 3), wrap("one two three", 7)], [5, "凪  ", "凪…", "abc", ["one two", "three"]])
  assert.deepEqual(wrap(["+ install", "new default", "with a"], 24, " · "), ["+ install · new default", "with a"])
  assert.deepEqual(readKeys("\x1b[A\x1bOBj\r \t\x03"), { keys: ["up", "down", "j", "enter", "space", "tab", "ctrl+c"], rest: "" })
  for (const half of ["\x1b", "\x1b[", "\x1bO", "\x1b[1;5"]) assert.deepEqual(readKeys(half), { keys: [], rest: half })
  assert.deepEqual(readKeys("\x1b\x1b[A"), { keys: ["esc", "up"], rest: "" })
  assert.deepEqual(readKeys("\x1b[200~\x1bx"), { keys: [], rest: "" })
})

test("forward, back and another answer; what was answered stays on top; only the lines that changed are drawn", async t => {
  const m = await demo(t), { screen } = m
  assert.match(screen.text, /^\n {2}凪 {2}Test › Steps +1 of 3\n\n {2}■ Shells {3}Several of them\n\n {4}› \[✓\] Bash +About bash +installed\n {6}\[ \] Zsh/)
  // in the first one Esc cancels; the bottom is the window's
  assert.match(screen.text, /\n {4}Color · Size\n {2}─+\n {2}↑↓ move · space mark · enter continue · esc cancel\n$/)
  assert.match(screen.line(23), /esc cancel/)
  await m.keys("space")
  assert.match(screen.text, / {4}Bash: always there\n/)
  await m.keys("down", "space", "enter")
  assert.match(screen.text, /1 of 3\n\n {2}■ Shells {3}Bash, Zsh\n {13}Which one opens\?\n\n {4}› Bash/)
  await m.keys("j", "enter")
  assert.match(screen.text, /2 of 3\n\n {2}✓ Shells {3}Bash, Zsh\n\n {2}■ Color {4}Just one\n\n {6}Red .*\n {4}› Green .*in use\n {6}Blue .*\n\n {6}None/)
  assert.match(screen.line(screen.lines.length - 1) + screen.text, /esc back/)
  // a move draws two rows, on the same screen
  screen.writes.length = 0
  const clears = screen.clears, row = screen.band
  await m.keys("down")
  assert.deepEqual([...new Set(screen.writes)], [row, row + 1])
  await m.keys("enter")
  assert.match(screen.text, /2 of 3[\s\S]*› Blue[\s\S]*\n {4}Blue: no paint left\n/)
  const foot = screen.lines.findLastIndex(l => /─/.test(l))
  await m.keys("up", "up", "enter")
  assert.match(screen.text, /3 of 3\n\n.*Shells.*\n {2}✓ Color {4}Red\n\n {2}■ Size[\s\S]*› S3/)
  // the bottom didn't move
  assert.match(screen.line(22) + screen.line(23), /─.*esc back · ctrl\+c cancel/)
  assert.equal(screen.lines.findLastIndex(l => /─/.test(l)), foot)
  // back: at the answer it had, and inside the first step
  await m.keys("esc")
  assert.match(screen.text, /2 of 3[\s\S]*› Red/)
  await m.keys("esc")
  assert.match(screen.text, /Which one opens\?\n\n {6}Bash.*\n {4}› Zsh/)
  await m.keys("esc")
  assert.match(screen.text, /\[✓\] Zsh/)
  await m.keys("down", "space", "enter")
  assert.match(screen.text, /Shells {3}Bash\n/, "one left: no second question")
  await m.keys("enter", "enter")
  // the summary, before the size and after it: nothing moves
  assert.match(screen.text, /Summary\n\n {2}✓ Shells {3}Bash\n {2}✓ Color {4}Red +\+ paint\n {2}✓ Size {5}S3\n {2}─+\n {2}1 thing\n {2}Working out the size…\n\n {4}Paint {6}Back\n+ {2}─+\n {2}←→ move/)
  const button = screen.band
  await m.sees("1 thing, 4 MiB")
  assert.equal(screen.band, button)
  assert.match(screen.text, /\n {2}a detail\n/)
  assert.match(screen.line(22) + screen.line(23), /─.*esc back · ctrl\+c cancel/)
  await m.keys("right", "enter")
  assert.match(screen.text, /3 of 3/)
  assert.equal(screen.clears, clears, "never cleared")
  await m.keys("enter")
  m.send("\r")
  assert.deepEqual(await m.over(0), { status: "done", answers: { shells: ["bash"], login: "zsh", color: "red", size: "s3" } })
})

test("nothing to change: said there, and a key ends it", async t => {
  const m = await demo(t)
  await m.keys("enter", "enter", "enter")
  assert.match(m.screen.text, /Summary[\s\S]*Nothing to change\.\n+ {2}─+\n {2}enter close · esc back\n/)
  m.send("x")
  assert.equal((await m.over(0)).status, "nothing")
})

test("the styles: red for ■ only, a band to the edge with nothing dimmed, none with NO_COLOR", async t => {
  const m = await demo(t), { screen } = m
  await m.keys("enter")
  const at = text => screen.lines.findIndex(l => l.includes(text))
  assert.equal(screen.styleOf(at("■"), "■"), "1;31")
  assert.equal(screen.styleOf(at("■"), "Color"), "1")
  assert.equal(screen.styleOf(at("✓ Shells"), "Shells"), "2")
  assert.equal(screen.styleOf(at("Bash"), "Bash"), "1")
  assert.equal(screen.styleOf(at("None"), "None"), "2")
  const band = screen.cells[screen.band]
  assert.equal(band.length, 78)
  assert.ok(band.slice(2).every(c => ["7", "1;7"].includes(c.style)) && screen.band === at("Green"))

  const plain = await demo(t, { env: { NO_COLOR: "1" } })
  await plain.keys("enter", "down")
  assert.doesNotMatch(plain.raw, /\x1b\[[0-9;]+m/)
  assert.match(plain.screen.text, /› Blue/)
})

test("arrows and Esc by themselves: a key cut in half is one key", async t => {
  const m = await demo(t), { screen } = m
  await m.keys("enter")
  m.send("\x1b"); await new Promise(r => setTimeout(r, 10)); m.send("[B")
  await m.sees("› Blue")
  m.send("\x1b[1;5A\x1bOA")
  await m.sees("› Red")
  assert.match(screen.text, /2 of 3/)
  m.send("\x1b")
  await m.sees("1 of 3")
})

test("cancelled in every step and at the summary, and by a signal: the terminal comes back", async t => {
  await Promise.all([0, 1, 2, 3].map(async n => {
    const m = await demo(t)
    await m.keys(...["enter", "enter", "enter"].slice(0, n))
    m.send("\x03")
    assert.equal((await m.over(0)).status, "cancelled")
  }))
  const esc = await demo(t)
  esc.send("\x1b")
  assert.equal((await esc.over(0)).status, "cancelled")
  await Promise.all([[15, 143], [1, 129]].map(async ([signal, status]) => {
    const m = await demo(t)
    await m.keys("enter")
    m.signal(signal)
    assert.equal(await m.over(status), null)
  }))
  // an error of a step's own
  const m = await demo(t, { env: { FAIL: "1" } })
  await m.keys("enter", "enter")
  m.send("\r")
  await m.over(1)
  assert.match(m.raw.slice(m.raw.lastIndexOf("\x1b[?1049l")), /it broke/)
})

test("low and narrow: the answers and the next ones give way before the options, which scroll; a resize draws it right", async t => {
  const m = await demo(t, { rows: 24, columns: 80 }), { screen } = m
  await m.keys("enter", "enter")
  const all = screen.text
  assert.match(all, /✓ Shells[\s\S]*✓ Color[\s\S]*S1[\s\S]*S6/)
  const resize = async (r, c) => { const n = screen.frames; await m.resize(r, c); await m.until(() => screen.frames > n, "the resize") }
  await resize(16, 80)
  assert.match(screen.line(0), /凪/, "the line over the title goes first")
  assert.match(screen.text, /✓ Shells[\s\S]*✓ Color/)
  await resize(13, 80)
  assert.match(screen.text, /✓ 2 done {3}Bash · Green\n[\s\S]*S1[\s\S]*S6[\s\S]*ctrl\+c cancel\n$/)
  await resize(7, 80)
  assert.ok(!/✓/.test(screen.text))
  assert.match(screen.text, /■ Size .* \d-\d of 6\n[\s\S]*› S3/)
  await m.keys("down", "down", "down")
  assert.match(screen.text, /› S6/)
  await resize(3, 30)
  assert.match(screen.text, /■ Size[\s\S]*› S6/)
  assert.ok(screen.lines.every(l => width(l) <= 30))
  await resize(1, 10)
  await resize(40, 130)
  assert.match(screen.text, /✓ Shells[\s\S]*✓ Color[\s\S]*› S6/)
  await m.keys("home", "down", "down")
  await resize(24, 80)
  assert.equal(screen.text, all)
})

test("a single step has no place to tell; the summary keeps its name", async t => {
  const m = await demo(t, { env: { ONE: "1" } }), { screen } = m
  assert.match(screen.text, /▀████████▀\n\n {2}Test › Steps *\n\n {2}■ Color {3}Just one\n/)
  assert.doesNotMatch(screen.text, /\d of \d/)
  await m.keys("up", "enter")
  assert.match(screen.text, /Test › Steps +Summary\n/)
  await m.keys("esc")
  assert.doesNotMatch(screen.text, /\d of \d/)
  m.send("\x03")
  assert.equal((await m.over(0)).status, "cancelled")
})

test("typed before it opens, a key answers nothing", async t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-steps-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, "demo.mjs"), DEMO)
  const m = terminal(t, [process.execPath, join(dir, "demo.mjs")], { env: { PATH: process.env.PATH, LANG: "C.UTF-8", SLOW: "1" } })
  await m.sees("WAITING")
  for (const k of ["\r", "y", "\x1b[B", "\r"]) m.send(k)
  await m.sees("1 of 3")
  await m.still(300)
  assert.match(m.screen.text, /1 of 3/)
  await m.step("enter")
  assert.doesNotMatch(m.screen.text, /1 of 3/)
  await m.press("cancel")
  assert.equal((await m.ended()).status, 0)
})

test("without a terminal it doesn't open", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", DEMO], { encoding: "utf8", input: "" })
  assert.equal(r.status, 1)
  assert.equal(r.stdout, "")
  assert.match(r.stderr, /it asks in a terminal/)
})

test("the logo over the steps: decided once for a window's size, by the tallest of them", async t => {
  for (const [rows, over] of [[24, false], [26, false], [27, true], [30, true]]) {
    const m = await demo(t, { rows, columns: 80 }), seen = []
    const look = () => seen.push(logoAt(m.screen) >= 0)
    look()
    await m.keys("down", "space", "enter"); look()
    await m.keys("enter"); look()
    await m.keys("up", "enter"); look()
    assert.deepEqual(seen, seen.map(() => over), rows + " rows\n" + m.screen.text)
    assert.equal(/^ {2}凪/m.test(m.screen.text), !over)
    assert.match(m.screen.text, /S6/, "every option is there")
    await m.keys("enter")
    assert.ok(logoAt(m.screen) >= 0, "the summary has room")
    assert.equal(m.screen.button, "Paint")
    m.send("\x03"); await m.over(0)
  }
})
