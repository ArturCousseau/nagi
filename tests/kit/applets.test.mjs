// kit/applets.md holds (task 65a): every draft is drawn with nothing to say, the recipes are whole
// applets with a valid manifest and a backend that answers, "In 5 minutes" makes what it says, and
// the draft's tables are the code's. Temporary folders only; nothing here talks to a shell.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PIECES, ROWS } from "../../bin/nagi-applet-preview.mjs"
import { fakeBin, assertFakes } from "../fake-guard.mjs"
import { guide, drafts, recipes, quick } from "./recipes.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const icons = JSON.parse(readFileSync(join(repo, "shell/icons/icons.json"), "utf8"))
const tokens = JSON.parse(readFileSync(join(repo, "themes/nagi-shizuka/theme.json"), "utf8"))

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-kit-applets-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, ".config/nagi")
  // no WAYLAND_DISPLAY and a runtime folder of its own: `nagi applet enable` finds no shell to reload
  const env = { PATH: join(repo, "bin") + ":" + fakeBin + ":" + process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir, NAGI_FAKE_SYSTEM: dir, NAGI_PATH: repo, NAGI_HYPR: "", NAGI_NESTED: "" }
  return { dir, config, env, sh: (script, cwd = dir) => spawnSync("bash", ["-c", script], { encoding: "utf8", env, cwd, timeout: 20000 }) }
}

test("every draft of the guide is drawn with no warning, in Nagi's four themes", t => {
  const s = setup(t)
  assert.ok(drafts.length >= 3)
  drafts.forEach((text, i) => {
    writeFileSync(join(s.dir, i + ".json"), text)
    const r = s.sh(`nagi applet preview ${i}.json --theme nagi-shizuka --theme nagi-akane --theme nagi-shizuka-light --theme nagi-akane-light --out ${i}.html`)
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stderr, "", text)
    assert.ok(!readFileSync(join(s.dir, i + ".html"), "utf8").includes('class="warnings"'))
  })
})

test("the guide's tables name every field and row of a draft, and no other", () => {
  const part = guide.slice(guide.indexOf("| In | Field |"), guide.indexOf("- `meter` goes from 0 to 1"))
  const [fields, rows] = part.split("| Row |")
  const cells = [...fields.matchAll(/^\| [^|]*\| ((?:`\w+`(?:, )?)+) \|/gm)].flatMap(m => [...m[1].matchAll(/`(\w+)`/g)].map(x => x[1]))
  const real = ["draft", "bar", "panel", "section"].flatMap(k => Object.keys(PIECES[k])).filter(k => !["bar", "panel"].includes(k))
  assert.deepEqual(cells.sort(), real.sort())
  const lines = [...rows.matchAll(/^\| `(\w+)`[^|]*\| ([^|]*)\|/gm)]
  assert.deepEqual(lines.map(m => m[1]), Object.keys(ROWS))
  for (const [, kind, others] of lines)
    assert.deepEqual([...others.matchAll(/`(\w+)`/g)].map(m => m[1]).sort(), Object.keys(ROWS[kind]).filter(k => k !== kind).sort(), kind)
  for (const v of [...PIECES.bar.tone, ...PIECES.bar.section, ...PIECES.button.variant]) assert.ok(guide.includes("`" + v + "`"), v)
})

const FIELDS = ["collapsible", "description", "icon", "id", "mode", "name", "requires", "section", "settings", "tint", "version"]

test("the recipes' manifests are valid, and each has the files its mode asks for", () => {
  const all = { ...recipes, ...quick }
  assert.deepEqual(Object.keys(all).sort(), ["my-emoji", "my-load", "my-rates", "my-system", "my-todo"])
  for (const [id, files] of Object.entries(all)) {
    const m = JSON.parse(files["manifest.json"])
    assert.deepEqual(Object.keys(m).filter(k => k !== "interval").sort(), FIELDS, id)
    assert.equal(m.id, id)
    assert.ok(typeof icons[m.icon] === "string", m.icon)
    assert.ok("color" in tokens && ("tint" + m.tint[0].toUpperCase() + m.tint.slice(1)) in tokens.color, m.tint)
    assert.ok(["none", "poll", "stream"].includes(m.mode) && ["left", "center", "right"].includes(m.section))
    assert.equal("interval" in m, m.mode === "poll", id)
    assert.equal("backend.sh" in files, m.mode !== "none", id)
  }
})

test("the recipes' QML: the contract's roots, no literal color, no bare Text, tokens and icons that exist", () => {
  for (const [id, files] of Object.entries({ ...recipes, ...quick })) for (const [name, text] of Object.entries(files)) {
    if (!name.endsWith(".qml")) continue
    const at = id + "/" + name
    assert.match(text, name === "Widget.qml" ? /^AppletWidget \{/m : /^AppletPanel \{/m, at)
    assert.doesNotMatch(text, /property \w+ (data|backendData|settings|theme|screen|panelOpen)\b|#[0-9a-fA-F]{6}|\bText\s*\{|pixelSize: \d/, at)
    for (const [, group, key] of text.matchAll(/theme\.(\w+)\.(\w+)/g)) assert.ok(tokens[group]?.[key] !== undefined, `${at}: ${group}.${key}`)
    for (const [, icon] of text.matchAll(/Icon \{[^}]*?name: "([^"]+)"/g)) assert.ok(typeof icons[icon] === "string", `${at}: ${icon}`)
  }
})

test("the recipes' backends answer by themselves", t => {
  const s = setup(t)
  const write = (id, files) => {
    const dir = join(s.dir, id)
    mkdirSync(dir)
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
    return dir
  }
  // the machine's own awk, df and jq: they only read
  s.env.PATH = process.env.PATH
  const system = s.sh("bash backend.sh", write("my-system", recipes["my-system"]))
  assert.equal(system.status, 0, system.stderr)
  const now = JSON.parse(system.stdout)
  for (const k of ["cpu", "memory", "disk"]) assert.ok(now[k] >= 0 && now[k] <= 100, k + " " + now[k])
  assert.match(now.free, /^\d+ GB$/)

  const todo = write("my-todo", recipes["my-todo"])
  const run = () => s.sh("timeout 2 bash backend.sh", todo).stdout.trim().split("\n").map(l => JSON.parse(l))
  const first = run()
  assert.equal(first.length, 1, "a line only when it changes")
  assert.deepEqual(first[0].items.map(i => [i.line, i.done]), [[1, false], [2, false], [3, true]])
  const list = first[0].file
  assert.ok(list.startsWith(s.dir))
  assert.equal(s.sh("bash toggle.sh 1 && bash toggle.sh 3", todo).status, 0)
  assert.deepEqual(run()[0].items.map(i => i.done), [true, false, false])
  assert.equal(s.sh("bash toggle.sh '1d;2'", todo).status, 2)
  writeFileSync(list, '[ ] "quotes" \\ and <b>\nnot an item\n[x] b\n')
  assert.deepEqual(run()[0].items, [{ line: 1, text: '"quotes" \\ and <b>', done: false }, { line: 3, text: "b", done: true }])
})

test("the rates recipe: its options, the last answer kept, and why it is old; the network is a fake curl", t => {
  const s = setup(t)
  const dir = join(s.dir, "my-rates"), bin = join(s.dir, "bin"), asked = join(s.dir, "asked"), answer = join(s.dir, "answer")
  mkdirSync(dir); mkdirSync(bin)
  for (const [name, text] of Object.entries(recipes["my-rates"])) writeFileSync(join(dir, name), text)
  writeFileSync(join(bin, "curl"), `#!/bin/sh\necho "$@" >>"${asked}"\ncat "${answer}"\n`, { mode: 0o755 })
  s.env.PATH = bin + ":" + process.env.PATH
  const run = settings => {
    if (settings) s.env.NAGI_APPLET_SETTINGS = typeof settings === "string" ? settings : JSON.stringify(settings)
    else delete s.env.NAGI_APPLET_SETTINGS
    const r = s.sh("bash backend.sh", dir)
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout.trim().split("\n").length, 1)
    return JSON.parse(r.stdout)
  }
  // never an answer yet
  assert.deepEqual(run(), { rates: [], error: "No answer from frankfurter.dev" })
  writeFileSync(answer, JSON.stringify({ base: "EUR", rates: { "2026-12-31": { USD: 1.1, BRL: 6 }, "2026-12-30": { USD: 1, BRL: 6 } } }))
  const now = run()
  assert.equal(now.day, "31 Dec"); assert.equal(now.error, "")
  assert.deepEqual(now.rates.map(r => [r.code, r.rate, Math.round(r.change * 10) / 10]), [["USD", 1.1, 10], ["BRL", 6, 0]])
  assert.match(readFileSync(asked, "utf8"), /--max-time 10 https:\/\/api\.frankfurter\.dev\/v1\/\d{4}-\d\d-\d\d\.\.\?base=EUR&symbols=USD,GBP,JPY,BRL\n$/)
  // gone, or not what was asked for: the one kept
  for (const text of ["", "<html>", '{"message":"not found"}']) {
    writeFileSync(answer, text)
    assert.deepEqual(run(), { ...now, error: "No answer from frankfurter.dev" })
  }
  // another choice is another answer
  assert.deepEqual(run({ base: "BRL", codes: ["EUR"] }), { rates: [], error: "No answer from frankfurter.dev" })
  assert.match(readFileSync(asked, "utf8"), /base=BRL&symbols=EUR\n$/)
  const calls = readFileSync(asked, "utf8")
  for (const bad of [{ base: "EUR&x=1", codes: ["USD"] }, { base: "EUR", codes: [] }, { base: "EUR" }, { base: "eur", codes: ["USD"] }, { base: "EUR", codes: ['"; rm'] }, "nope"])
    assert.match(run(bad).error, /^base and codes take/)
  assert.equal(readFileSync(asked, "utf8"), calls, "a wrong option goes nowhere")
})

test("a backend by hand: the guide's way to read the options without the variable", t => {
  const s = setup(t)
  s.env.PATH = process.env.PATH
  const text = guide.match(/```sh\n(settings=\$\{NAGI_APPLET_SETTINGS[\s\S]*?)```/)[1] + 'echo "$city"'
  writeFileSync(join(s.dir, "manifest.json"), '{"settings": {"city": "Évora"}}')
  assert.equal(s.sh(text).stdout, "Évora\n")
  s.env.NAGI_APPLET_SETTINGS = JSON.stringify({ city: 'São "João"' })
  assert.equal(s.sh(text).stdout, 'São "João"\n')
  s.env.NAGI_APPLET_SETTINGS = "{}"
  assert.equal(s.sh(text).stdout, "Lisbon\n")
})

test("In 5 minutes: pasted, it makes an applet and puts it on the bar; the way back takes both away", t => {
  const s = setup(t)
  assertFakes(s.env)
  const [paste, back] = [...guide.slice(0, guide.indexOf("## How an applet works")).matchAll(/```sh\n([\s\S]*?)```/g)].map(m => m[1])
  const made = s.sh(paste)
  assert.equal(made.status, 0, made.stderr)
  assert.deepEqual(readdirSync(join(s.config, "applets/my-load")).sort(), ["Widget.qml", "backend.sh", "manifest.json"])
  const bar = () => JSON.parse(readFileSync(join(s.config, "bar.json"), "utf8"))
  assert.ok(bar().right.includes("my-load"))
  const out = s.sh("bash backend.sh | jq -r .load", join(s.config, "applets/my-load"))
  assert.match(out.stdout, /^\d+\.\d+\n$/)
  assert.equal(s.sh(back).status, 0)
  assert.ok(!bar().right.includes("my-load") && !existsSync(join(s.config, "applets/my-load")))
})
