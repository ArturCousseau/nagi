// `nagi theme preview` (task 54a): one file with nothing from outside, drafts in any folder,
// nothing written in the config, a theme's text never markup, no file of outside a draft
// embedded. Temporary folders only.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { LAYOUTS, SCREENS } from "../../bin/nagi-theme-preview.mjs"
import { parse, subset, advance } from "../../bin/nagi-theme-font.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-preview-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, "config")
  mkdirSync(config)
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: config, NAGI_HYPR: "", NAGI_NESTED: "" }
  const out = join(dir, "out.html")
  const preview = (...args) => spawnSync(join(repo, "bin/nagi"), ["theme", "preview", ...args, "--out", out], { encoding: "utf8", env, cwd: dir })
  const draft = (name, content, file = "theme.json") => {
    mkdirSync(join(dir, name), { recursive: true })
    writeFileSync(join(dir, name, file), typeof content === "string" ? content : JSON.stringify(content))
    return join(dir, name)
  }
  return { dir, config, out, preview, draft, html: () => readFileSync(out, "utf8") }
}
// what a page would ask the network for
const outside = html => html.replaceAll("http://www.w3.org/1999/xhtml", "").match(/https?:\/\/|<script|<link|<iframe|url\((?!data:)/)

// title → what is drawn, of the last theme on the page
const figures = html => Object.fromEntries([...html.matchAll(/<figure[^>]*>([\s\S]*?)<figcaption>([^<.]*)/g)].map(m => [m[2], m[1]]))

test("two of Nagi's and a draft side by side, one file, nothing from outside, nothing in the config", t => {
  const s = setup(t)
  const draft = s.draft("sea", { name: "My Sea", base: "nagi-akane", color: { active: "#e8a33d" } })
  s.draft("file", { name: "By File", base: "nagi-shizuka" }, "other.json")
  const r = s.preview("nagi-shizuka", "nagi-akane", draft, join(s.dir, "file/other.json"))
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, s.out + "\n")
  const html = s.html()
  for (const name of ["Nagi Shizuka", "Nagi Akane", "My Sea", "By File"]) assert.ok(html.includes("<h2>" + name + "</h2>"), name)
  assert.ok(html.includes("#e8a33d"))
  assert.equal(outside(html), null)
  assert.ok(html.includes("@font-face"))
  assert.ok(html.length < 4 * 1024 * 1024, "size " + html.length)
  assert.deepEqual(readdirSync(s.config), [])
  assert.deepEqual(Object.keys(figures(html)), Object.keys(SCREENS))
  // the login screen: only a theme of the user's says the real one is another
  assert.equal(html.match(/<figcaption>Login screen<\/figcaption>/g).length, 2)
  assert.ok(html.includes("the real one shows its base, nagi-akane"))
})

test("every arrangement changes something drawn", t => {
  const s = setup(t)
  const themes = Object.entries(LAYOUTS).flatMap(([key, [first, second]]) =>
    [first, second].map(v => ({ key, folder: s.draft(key + "-" + v, { name: "One", base: "nagi-akane", layout: { [key]: v } }) })))
  // six in one file: a run each would take ten seconds
  for (let i = 0; i < themes.length; i += 6) {
    const some = themes.slice(i, i + 6)
    assert.equal(s.preview(...some.map(x => x.folder)).status, 0)
    const drawn = s.html().split("<section>").slice(1).map(h => JSON.stringify(figures(h)))
    assert.equal(drawn.length, some.length)
    for (let j = 0; j < some.length; j += 2) assert.notEqual(drawn[j], drawn[j + 1], "layout." + some[j].key)
  }
})

test("the new screens with a light theme, a broken one and one with a hostile name", t => {
  const s = setup(t)
  const bad = '"><img src=x onerror=alert(1)>'
  const group = (color) => ({ alttab: { cellWidth: 0, cellHeight: "x" }, overview: { stripCellWidth: 0, marginX: 9999 }, capture: { sizeSize: bad }, greeter: { wallpaper: "../../secret.png" }, color })
  const light = s.draft("light", { name: "Light", base: "nagi-akane", scheme: "light", color: { bg: "#eceae4", bgAlt: "#f6f4ef", surface: "#e0ddd4", border: "#b9b4a7", fg: "#23252d", active: "#c23b34" } })
  const broken = s.draft("broken", { name: "Broken", base: "nagi-akane", ...group({ scrim: "red", selection: 7 }) })
  const hostile = s.draft("hostile", { name: bad, base: "nagi-shizuka", layout: { switcher: bad, capture: bad, greeter: bad } })
  for (const draft of [light, broken, hostile]) {
    const r = s.preview(draft)
    assert.equal(r.status, 0, r.stderr)
    const html = s.html()
    assert.deepEqual(Object.keys(figures(html)), Object.keys(SCREENS), draft)
    assert.ok(!/NaN|Infinity|undefined/.test(html.replace(/base64,[A-Za-z0-9+/=]+/g, "")), draft)
    assert.ok(!html.includes("<img"))
    assert.equal(outside(html), null)
  }
})

test("a draft's own login picture is drawn; one outside its folder isn't", t => {
  const s = setup(t)
  const png = readFileSync(join(repo, "default/wallpapers/nagi-quiet-stamp/1920x1080.png"))
  const draft = s.draft("login", { base: "nagi-akane", greeter: { wallpaper: "in.png" } })
  const login = () => figures(s.html())["Login screen"]
  assert.equal(s.preview(draft).status, 0)
  assert.ok(!/class="wp/.test(login()))
  writeFileSync(join(s.dir, "out.png"), png)
  symlinkSync(join(s.dir, "out.png"), join(draft, "in.png"))
  assert.equal(s.preview(draft).status, 0)
  assert.ok(!/class="wp/.test(login()))
  rmSync(join(draft, "in.png"))
  writeFileSync(join(draft, "in.png"), png)
  assert.equal(s.preview(draft).status, 0)
  assert.ok(/class="wp/.test(login()))
})

test("an installed theme by its id, with the accent chosen", t => {
  const s = setup(t)
  mkdirSync(join(s.config, "themes/mine"), { recursive: true })
  writeFileSync(join(s.config, "themes/mine/theme.json"), JSON.stringify({ name: "Mine", accents: [{ id: "a", active: "#111111" }, { id: "b", name: "Beta", active: "#abcdef" }] }))
  writeFileSync(join(s.config, "settings.json"), JSON.stringify({ appearance: { accents: { mine: "b" } } }))
  assert.equal(s.preview("mine").status, 0)
  assert.ok(s.html().includes("<b>active</b><code>#abcdef</code>"))
})

test("a theme's text is data: never markup, never CSS", t => {
  const s = setup(t)
  const bad = '"><script>alert(1)</script><style>'
  const draft = s.draft("bad", { name: bad, base: "nagi-shizuka", font: { display: bad.replaceAll("/", ""), text: 'x");}body{display:none}' }, wallpaper: bad, layout: { headline: bad }, accents: [{ id: "a", name: bad, active: "#123456" }], color: { fg: bad } })
  const r = s.preview(draft)
  assert.equal(r.status, 0, r.stderr)
  const html = s.html()
  assert.ok(!html.includes("<script"))
  assert.ok(!html.includes("body{display:none}") || !/<style>[\s\S]*body\{display:none\}[\s\S]*<\/style>/.test(html))
  assert.equal(html.match(/<style>/g).length, 1)
  assert.ok(html.includes("&lt;script&gt;"))
})

test("a picture or a font that leads out of the draft isn't put in the file", t => {
  const s = setup(t)
  const png = readFileSync(join(repo, "default/wallpapers/nagi-quiet-stamp/1920x1080.png"))
  writeFileSync(join(s.dir, "secret.png"), png)
  const draft = s.draft("leak", { base: "nagi-shizuka", wallpaper: "w.png", font: { text: "f.ttf" } })
  symlinkSync(join(s.dir, "secret.png"), join(draft, "w.png"))
  symlinkSync(join(repo, "shell/fonts/jetbrains-mono/JetBrainsMono-Regular.ttf"), join(draft, "f.ttf"))
  const r = s.preview(draft)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!/\.wp\d\{background/.test(s.html()))
  assert.match(r.stderr, /leads out of the theme's folder/)
})

test("what it can't do is said", t => {
  const s = setup(t)
  assert.notEqual(s.preview("no-such-theme").status, 0)
  assert.match(s.preview(s.draft("broken", "{ nope")).stderr, /not valid JSON/)
  assert.match(s.preview(s.draft("odd", { layout: { headline: "sideways" } })).stderr, /layout\.headline "sideways"/)
  const nagi = (...a) => spawnSync(join(repo, "bin/nagi"), ["theme", "preview", ...a], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: s.dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: s.config } })
  assert.notEqual(nagi().status, 0)
  assert.notEqual(nagi("nagi-shizuka", "--out", join(s.dir, "settings.json")).status, 0)
})

test("the arrangements drawn are the shell's", () => {
  const qml = readFileSync(join(repo, "shell/Theme.qml"), "utf8")
  const drawn = Object.fromEntries([...qml.matchAll(/root\._layout\("(\w+)", (\[[^\]]*\]), \[[^\]]*\]\)/g)].map(m => [m[1], JSON.parse(m[2])]))
  assert.deepEqual(LAYOUTS, drawn)
})

test("a font is cut to the characters asked for and stays a font", t => {
  const whole = readFileSync(join(repo, "shell/fonts/shippori-mincho/ShipporiMincho-Medium.ttf"))
  const cut = subset(whole, "Nagi 凪 19:37 é")
  assert.ok(cut.length < 400 * 1024, "size " + cut.length)
  assert.ok(parse(cut).tables.has("glyf"))
  for (const c of "N凪é") assert.equal(advance(cut, c, -1), advance(whole, c, -2), c)
  const file = join(setup(t).dir, "cut.ttf")
  writeFileSync(file, cut)
  const scan = spawnSync("fc-scan", ["--format", "%{family[0]}", file], { encoding: "utf8" })
  if (!scan.error) assert.equal(scan.stdout, "Shippori Mincho")
})
