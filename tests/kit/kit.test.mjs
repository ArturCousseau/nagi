// The kit (task 54a): `nagi kit`, its preview option and `kit setup`, and that the guides in
// kit/ hold: every example resolves, every value and command they name exists. Temporary
// folders only; `gum` is the fake one.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { LAYOUTS, SCREENS } from "../../bin/nagi-theme-preview.mjs"
import { fakeBin, assertFakes } from "../fake-guard.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const read = f => readFileSync(join(repo, f), "utf8")
const theme = id => JSON.parse(read("themes/" + id + "/theme.json"))
const guide = read("kit/themes.md"), applets = read("kit/applets.md"), agents = read("kit/AGENTS.md")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-kit-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, "config")
  const env = { PATH: fakeBin + ":" + process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: config, NAGI_HYPR: "", NAGI_NESTED: "", XDG_RUNTIME_DIR: dir, NAGI_FAKE_SYSTEM: dir }
  assertFakes(env)
  const nagi = (args, more = {}) => spawnSync(join(repo, "bin/nagi"), args, { encoding: "utf8", env: { ...env, ...more } })
  const answers = list => { const f = join(dir, "answers.json"); writeFileSync(f, JSON.stringify(list)); return { NAGI_FAKE_ANSWERS: f } }
  return { dir, config, nagi, answers }
}

test("nagi kit says where the kit is and what to paste", t => {
  const r = setup(t).nagi(["kit"])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.includes("Read " + repo + "/kit/AGENTS.md"), r.stdout)
  for (const f of ["themes.md", "applets.md"]) assert.ok(r.stdout.includes(repo + "/kit/" + f), f)
})

test("kit preview: on until changed; the rest of settings.json stays; a broken file is left alone", t => {
  const s = setup(t)
  assert.equal(s.nagi(["kit", "preview"]).stdout, "on\n")
  assert.ok(!existsSync(s.config), "reading writes nothing")
  mkdirSync(s.config, { recursive: true })
  const file = join(s.config, "settings.json")
  writeFileSync(file, JSON.stringify({ appearance: { theme: "nagi-akane" } }))
  for (const v of ["off", "ask", "on"]) {
    assert.equal(s.nagi(["kit", "preview", v]).status, 0)
    assert.equal(s.nagi(["kit", "preview"]).stdout, v + "\n")
  }
  assert.equal(JSON.parse(readFileSync(file, "utf8")).appearance.theme, "nagi-akane")
  assert.notEqual(s.nagi(["kit", "preview", "maybe"]).status, 0)
  writeFileSync(file, "{ nope")
  assert.notEqual(s.nagi(["kit", "preview", "off"]).status, 0)
  assert.equal(readFileSync(file, "utf8"), "{ nope")
})

test("kit setup: shows, asks, writes both; refused: nothing; what is there stays", t => {
  const s = setup(t)
  const no = s.nagi(["kit", "setup"], s.answers(["no"]))
  assert.equal(no.status, 130, no.stderr)
  assert.ok(no.stdout.includes(join(s.config, "AGENTS.md")) && no.stdout.includes("@AGENTS.md"))
  assert.ok(!existsSync(join(s.config, "AGENTS.md")))
  const yes = s.nagi(["kit", "setup"], s.answers(["yes"]))
  assert.equal(yes.status, 0, yes.stderr)
  const text = readFileSync(join(s.config, "AGENTS.md"), "utf8")
  assert.ok(text.includes(repo + "/kit/AGENTS.md") && text.includes("## Never"))
  assert.ok(text.includes(s.config + "/themes/") && text.includes(s.config + "/applets/"))
  assert.match(text, /If that path is gone.*`nagi kit`/)
  assert.equal(readFileSync(join(s.config, "CLAUDE.md"), "utf8"), "@AGENTS.md\n")
  writeFileSync(join(s.config, "AGENTS.md"), "mine\n")
  const again = s.nagi(["kit", "setup"], s.answers([]))
  assert.equal(again.status, 0, again.stderr)
  assert.equal(readFileSync(join(s.config, "AGENTS.md"), "utf8"), "mine\n")
})

test("the guide's theme files resolve with nothing to say", t => {
  const s = setup(t)
  const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1])
  const heredoc = guide.match(/<<'EOF'\n([\s\S]*?)\nEOF/)[1]
  assert.ok(blocks.length >= 5)
  ;[heredoc, ...blocks].forEach((text, i) => {
    const id = "example-" + i
    const dir = join(s.config, "themes", id)
    mkdirSync(dir, { recursive: true })
    // a block may lean on a font of the machine: that one isn't asked for here
    writeFileSync(join(dir, "theme.json"), JSON.stringify(JSON.parse(text)).replace("Cantarell", "Zen Kaku Gothic New"))
    writeFileSync(join(s.config, "settings.json"), JSON.stringify({ appearance: { theme: id } }))
    const r = s.nagi(["theme", "check"])
    assert.equal(r.stdout.trim(), "", text + "\n" + r.stdout)
  })
})

test("every value the guide names is in a theme.json; every window range is the code's", () => {
  const tokens = theme("nagi-shizuka")
  const groups = Object.keys(tokens)
  for (const [, name] of guide.matchAll(/`([a-z][A-Za-z]*(?:\.[A-Za-z]+)+)`/g)) {
    const [group, key] = name.split(".")
    if (!groups.includes(group)) continue
    assert.ok(tokens[group][key] !== undefined, name)
  }
  const themes = read("shell/js/themes.js")
  for (const [key, [least, most]] of Object.entries(JSON.parse(themes.match(/var WINDOW = (\{[\s\S]*?\n\})/)[1].replace(/(\w+):/g, '"$1":').replace(/, true|, false/g, "")))) {
    assert.ok(guide.includes(`\`${key}\``), "window." + key)
    assert.ok(guide.includes(`${least}–${most}`), `window.${key} ${least}–${most}`)
  }
  for (const k of Object.keys(tokens.layout)) {
    const row = guide.split("\n").find(l => l.startsWith("| `" + k + "` | `"))
    assert.ok(row, "layout." + k)
    assert.deepEqual([...row.matchAll(/\| `(\w+)`: /g)].map(m => m[1]), LAYOUTS[k], "layout." + k + "'s values")
  }
  for (const [, id] of guide.matchAll(/`(nagi-(?:quiet-stamp|sun-akane))`/g)) assert.ok(existsSync(join(repo, "default/wallpapers", id)), id)
})

test("the screens the guide marks with preview are the ones it draws", () => {
  const table = guide.slice(guide.indexOf("## Every screen a theme changes"), guide.indexOf("## Check"))
  const rows = table.split("\n").filter(l => /^\| [^-]/.test(l)).slice(1).map(l => l.split(/ \| /))
  const marked = rows.filter(r => /\bpreview\b/.test(r.at(-1))).map(r => r[0].slice(2))
  assert.deepEqual(marked.sort(), [...new Set(Object.values(SCREENS).flat())].sort())
})

test("every nagi command the kit names is one of the CLI's", () => {
  const cli = read("bin/nagi")
  const main = cli.slice(cli.indexOf("\nmain() {"))
  const known = new Set([...main.matchAll(/^ {4}([a-z |_-]+)\)/gm)].flatMap(m => m[1].split("|").map(w => w.trim())))
  for (const [, command] of (guide + applets + agents).matchAll(/(?:^|`)nagi ([a-z-]+)/gm)) assert.ok(known.has(command), "nagi " + command)
  const verbs = new Set([...main.slice(main.indexOf("    applet)"), main.indexOf("    bar)")).matchAll(/^ {8}([a-z]+)\)/gm)].map(m => m[1]))
  for (const [, verb] of (guide + applets + agents).matchAll(/nagi applet ([a-z]+)/g)) assert.ok(verbs.has(verb), "nagi applet " + verb)
})

test("AGENTS.md stays short and names what to read", () => {
  assert.ok(agents.trimEnd().split("\n").length <= 110)
  let named = 0
  for (const [file, text] of [["themes", guide], ["applets", applets]])
    for (const [, headings] of agents.matchAll(new RegExp("`" + file + "\\.md`: (.*) \\|", "g")))
      for (const [, h] of headings.matchAll(/"([^"]+)"/g)) {
        named++
        assert.ok(new RegExp("^#{2,3} " + h + "$", "m").test(text), file + ".md: " + h)
      }
  assert.ok(named >= 15, String(named))
})

// it follows the log and never ends: an agent would be stuck
test("the kit never has an agent run nagi shell log without a timeout", () => {
  const all = [...agents.matchAll(/(timeout \d+ )?nagi shell log/g)]
  assert.ok(all.length > 0)
  for (const m of all) assert.ok(m[1], agents.slice(Math.max(0, m.index - 60), m.index + 20))
  assert.match(applets, /^timeout \d+ nagi shell log/m)
})
