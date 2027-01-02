// `nagi applet preview` (task 65a): one file with nothing from outside, every piece drawn, what
// can't be drawn said and the rest drawn, a draft's text never markup, nothing else written.
// Temporary folders only.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const icons = JSON.parse(readFileSync(join(repo, "shell/icons/icons.json"), "utf8"))

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-applet-preview-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, "config")
  mkdirSync(config)
  const out = join(dir, "out.html")
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["applet", "preview", ...args], { encoding: "utf8", cwd: dir, env: { PATH: process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: config, NAGI_HYPR: "", NAGI_NESTED: "" } })
  const draft = (content, name = "draft.json") => {
    writeFileSync(join(dir, name), typeof content === "string" ? content : JSON.stringify(content))
    return name
  }
  return { dir, config, out, nagi, draft, html: () => readFileSync(out, "utf8"),
    drawn: (content, ...more) => { const r = nagi(draft(content), "--out", out, ...more); assert.equal(r.status, 0, r.stderr); return { html: readFileSync(out, "utf8"), said: r.stderr } } }
}
const bar = { icon: "gauge", text: "37%" }
const row = (...rows) => ({ name: "One", bar, panel: { title: "T", sections: [{ rows }] } })
// what is drawn, without the fonts and pictures
const scene = html => html.slice(html.indexOf("<main"), html.indexOf("</main>"))

test("the arguments and the limits", t => {
  const s = setup(t)
  s.draft({ bar }); s.draft({ bar }, "b.json")
  const four = ["nagi-shizuka", "nagi-akane", "nagi-shizuka-light", "nagi-akane-light"].flatMap(id => ["--theme", id])
  const no = (why, ...args) => { const r = s.nagi(...args); assert.equal(r.status, 1, args.join(" ")); assert.match(r.stderr, why); assert.equal(r.stdout, "") }
  no(/usage: nagi applet preview/)
  no(/usage/, "draft.json", "--what")
  no(/usage/, "draft.json", "--theme")
  no(/6 drawings at most \(2 × 4 is 8\)/, "draft.json", "b.json", ...four)
  no(/--out takes a \.html file/, "draft.json", "--out", join(s.config, "bar.json"))
  no(/no theme, folder or file "nope"/, "draft.json", "--theme", "nope")
  no(/no file .*none\.json/, "none.json")
  no(/is a folder/, "config")
  const six = s.nagi("draft.json", "b.json", "draft.json", ...four.slice(0, 4), "--out", s.out)
  assert.equal(six.status, 0, six.stderr)
  assert.equal(six.stdout, s.out + "\n")
  assert.equal(s.html().match(/<section>/g).length, 6)
  // no --out: a file of its own in /tmp
  const own = s.nagi("draft.json").stdout.trim()
  assert.ok(own.endsWith("/preview.html") && existsSync(own))
  rmSync(join(own, ".."), { recursive: true })
})

test("not JSON, or not a draft: a clear error and no file", t => {
  const s = setup(t)
  for (const [text, why] of [["{ nope", /draft\.json is not valid JSON: /], ["[1]", /is not a draft: it holds a list/], ["null", /is not a draft/], ['"x"', /is not a draft/], ["", /not valid JSON/]]) {
    const r = s.nagi(s.draft(text), "--out", s.out)
    assert.equal(r.status, 1)
    assert.match(r.stderr, why)
    assert.ok(!existsSync(s.out))
  }
})

test("one file, nothing from outside, a strict policy, and it says it is an approximation", t => {
  const s = setup(t)
  const { html, said } = s.drawn(row({ text: "Home" }), "--theme", "nagi-akane")
  assert.equal(said, "")
  assert.equal(html.match(/https?:\/\/|<script|<link|<iframe|<img|url\((?!data:)/), null)
  assert.ok(html.includes(`content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"`))
  assert.match(html.slice(html.indexOf("<footer>")), /An approximation/)
  assert.ok(html.length < 2 * 1024 * 1024, "size " + html.length)
  assert.deepEqual(readdirSync(s.config), [])
  // (.cache: fontconfig's own)
  assert.deepEqual(readdirSync(s.dir).filter(f => f !== ".cache").sort(), ["config", "draft.json", "out.html"])
})

test("every piece draws something, and each field changes it", t => {
  const s = setup(t)
  const draw = d => { const { html, said } = s.drawn(d, "--theme", "nagi-shizuka"); assert.equal(said, "", JSON.stringify(d)); return scene(html) }
  const panel = more => ({ name: "One", bar, panel: { title: "T", sections: [{ label: "a", rows: [{ note: "n" }] }, { label: "b", rows: [{ note: "n" }] }], ...more } })
  const pairs = [
    [{ name: "One", bar }, { name: "One", bar: { icon: "gauge" } }, { name: "One", bar: { text: "37%" } }, { name: "One", bar: { ...bar, tone: "warning" } }, { name: "One", bar: { ...bar, section: "left" } }, { name: "One", bar: { ...bar, section: "center" } }, row()],
    [panel(), panel({ title: "U" }), panel({ kanji: "機" }), panel({ status: "busy" }), panel({ switch: true }), panel({ switch: false }), panel({ action: "Clear" }), panel({ footer: "Open" }),
      panel({ sections: [{ label: "a", rows: [{ note: "n" }] }, { label: "b", divider: false, rows: [{ note: "n" }] }] })],
    [row({ value: "37" }), row({ value: 38 }), row({ value: "37", unit: "%" }), row({ value: "37", meter: 0.37 }), row({ value: "37", meter: 0.9 }), row({ value: "37", caption: "left" }), row({ value: "37", meter: 0.37, tone: "danger" })],
    [row({ text: "Home" }), row({ text: "Home", meta: "212 GB" }), row({ text: "Home", below: "ext4" }), row({ text: "Home", chosen: true }), row({ text: "Home", icon: "folder" }), row({ text: "Home", tone: "off" }), row({ text: "Home", switch: true }),
      row({ text: "Home", switch: false }), row({ text: "Home", icons: ["close"] }), row({ text: "Home", button: "Stop" }), row({ text: "Home", button: { text: "Stop", variant: "destructive" } }), row({ text: "Home", meter: 0.5 })],
    [row({ note: "n" }), row({ note: "n", error: true }), row({ buttons: ["A"] }), row({ buttons: ["A", { text: "B", variant: "primary" }] }), row({ meter: 0.5 }), row({ meter: 0.5, tone: "warning" })],
  ]
  for (const group of pairs) {
    const all = group.map(draw)
    assert.equal(new Set(all).size, all.length, JSON.stringify(group[all.findIndex((x, i) => all.indexOf(x) !== i)]))
  }
})

test("no panel: only the bar", t => {
  const s = setup(t)
  const has = d => scene(s.drawn(d, "--theme", "nagi-shizuka").html).includes("width:340px")
  assert.equal(has({ bar }), false)
  assert.equal(has({ bar, panel: {} }), true)
})

test("the theme's arrangement and meter are followed", t => {
  const s = setup(t)
  const d = { bar, panel: { title: "T", sections: [{ label: "cpu", rows: [{ value: "37", unit: "%", meter: 0.37, settable: true }] }, { rows: [{ text: "Home", chosen: true }] }] } }
  const theme = (name, more) => {
    mkdirSync(join(s.dir, name), { recursive: true })
    writeFileSync(join(s.dir, name, "theme.json"), JSON.stringify({ name: "One", base: "nagi-shizuka", color: { fgStrong: "#ffffff" }, ...more }))
    return scene(s.drawn(d, "--theme", "./" + name).html).replace(/<p class="meta">.*?<\/p>/, "")
  }
  const plain = theme("plain", {})
  for (const layout of [{ headline: "stacked" }, { meter: "full", headline: "stacked" }, { divider: "line" }, { focus: "square" }]) assert.ok(theme("t", { layout }) !== plain, JSON.stringify(layout))
  const styles = ["blocks", "bar", "slider"].map(style => theme("t", { meter: { style } }))
  assert.equal(new Set(styles).size, 3)
  assert.ok(styles[0].includes("▓") && !styles[1].includes("▓"))
})

test("what can't be drawn is said on the page and in the terminal, and the rest is drawn", t => {
  const s = setup(t)
  const { html, said } = s.drawn({
    name: "Odd", color: "red",
    bar: { icon: "no-such-icon", text: "still here", tone: "pink" },
    panel: { title: 7, kanji: "機", widget: {}, sections: [
      { label: "kept", rows: [{ chart: [1, 2] }, { text: "Home", size: 9, switch: "yes" }, { value: true }, { value: "5", meter: 4 }, { text: "x", icons: ["close", "constructor", 3], button: {} }, "row", { buttons: ["Go", 5] }] }, 4] },
  }, "--theme", "nagi-shizuka")
  for (const why of [/color: unknown/, /bar\.icon: no icon "no-such-icon"/, /bar\.tone: "pink" is not "off"/, /panel\.title: 7 is not a text/, /panel\.widget: unknown/, /rows\[0\]: unknown piece/, /rows\[1\]\.size: unknown/,
    /rows\[1\]\.switch: "yes" is not true or false/, /rows\[2\]\.value: true is not a text or a number/, /rows\[3\]\.meter: 4 is not from 0 to 1/, /icons\[1\]: no icon "constructor"/, /icons\[2\]: 3 is not an icon's name/, /rows\[4\]\.button: /,
    /rows\[5\]: "row" is not an object/, /buttons\[1\]: 5 is not a button/, /sections\[1\]: 4 is not an object/]) {
    assert.match(said, why)
    assert.match(html.replace(/&quot;/g, '"').replace(/&#39;/g, "'"), why)
  }
  for (const text of ["still here", "kept", "Home", "機", "Go"]) assert.ok(scene(html).includes(">" + text + "<"), text)
  assert.match(s.drawn({}).said, /bar: missing/)
  assert.match(s.drawn({ bar: {} }).said, /bar: empty/)
  assert.match(s.drawn({ bar: 3, panel: [] }).said, /bar: 3 is not an object[\s\S]*panel: \[\] is not an object/)
})

test("a draft's text is data: never markup, never CSS, in every field", t => {
  const s = setup(t)
  const bad = '"><script>alert(1)</script><img src=x onerror=alert(1)></style>;}body{display:none}\''
  const { html } = s.drawn({
    name: bad, [bad]: 1, bar: { icon: bad, text: bad, tone: bad, section: bad },
    panel: { title: bad, kanji: bad, status: bad, action: bad, footer: bad, sections: [{ label: bad, rows: [{ value: bad, unit: bad, caption: bad, meter: 0.2, tone: bad }, { text: bad, meta: bad, below: bad, icon: bad, icons: [bad], button: { text: bad, variant: bad } }, { note: bad }, { buttons: [bad, { text: bad }] }, { [bad]: bad }] }] },
  }, "--theme", "nagi-akane")
  assert.ok(!/<script|<img/.test(html))
  assert.equal(html.match(/<\/style>/g).length, 1)
  assert.ok(html.includes("&lt;script&gt;"))
  // in no style attribute
  assert.ok(![...html.matchAll(/style="([^"]*)"/g)].some(m => m[1].includes("alert") || m[1].includes("display:none")))
})

test("long text is cut, as in a panel", t => {
  const { html } = setup(t).drawn(row({ text: "long ".repeat(200), meta: "m" }, { note: "wraps ".repeat(50) }), "--theme", "nagi-shizuka")
  assert.match(scene(html), /text-overflow:ellipsis[^>]*>long long/)
  assert.match(scene(html), /white-space:normal[^>]*>wraps/)
})

test("no --theme: the one in use with the accent chosen, a theme of the person's included; nothing written", t => {
  const s = setup(t)
  const d = { bar, panel: { title: "T", sections: [{ rows: [{ text: "Home", chosen: true }] }] } }
  assert.ok(scene(s.drawn(d).html).includes("nagi-shizuka"))
  mkdirSync(join(s.config, "themes/mine"), { recursive: true })
  writeFileSync(join(s.config, "themes/mine/theme.json"), JSON.stringify({ name: "Mine", accents: [{ id: "a", active: "#111111" }, { id: "b", active: "#abcdef" }] }))
  const settings = JSON.stringify({ appearance: { theme: "mine", accents: { mine: "b" } } })
  writeFileSync(join(s.config, "settings.json"), settings)
  const { html } = s.drawn(d)
  assert.ok(scene(html).includes("Mine · mine · accent b") && scene(html).includes("background:#abcdef"))
  assert.ok(scene(s.drawn(d, "--theme", "mine").html).includes("background:#abcdef"))
  assert.equal(readFileSync(join(s.config, "settings.json"), "utf8"), settings)
  assert.deepEqual(readdirSync(s.config).sort(), ["settings.json", "themes"])
})

test("every icon of the shell can be drawn", t => {
  const names = Object.keys(icons).filter(k => !k.startsWith("_"))
  assert.equal(setup(t).drawn(row({ text: "x", icons: names }), "--theme", "nagi-shizuka").said, "")
})

test("icons of the draft's own (66a): wherever an icon goes, over Nagi's of the same name; only a drawing gets in", t => {
  const s = setup(t)
  const sun = "M12 8 A4 4 0 1 0 12 16 A4 4 0 1 0 12 8 M12 2 V4", bell = "M5 12 H19"
  const draft = { ...row({ text: "a", icon: "sun", icons: ["bell", "check"] }), icons: { sun, bell } }
  draft.bar = { icon: "sun", text: "3" }
  const { html, said } = s.drawn(draft)
  assert.equal(said, "")
  const count = (text, d) => scene(text).split(`<path d="${d}"/>`).length - 1
  assert.equal(count(html, sun), 2)
  assert.equal(count(html, bell), 1)
  // the bar's neighbors keep Nagi's
  assert.equal(count(html, icons.bell), 1)
  assert.equal(count(html, icons.check), 1)
  // each draft has its own
  s.draft({ bar: { icon: "sun" } }, "b.json")
  const two = s.nagi(s.draft(draft), "b.json", "--out", s.out)
  assert.match(two.stderr, /b\.json: bar\.icon: no icon "sun"/)

  const bad = { html: 'M1 2"/><script>alert(1)</script>', url: "url(x)", empty: "", start: "L1 2", count: "M1 2 L3", close: "M1 2 Z3", big: "M1e99 2", kind: 5, long: "M1 2 " + "L1 2 ".repeat(1000) }
  const r = s.drawn({ name: "x", icons: { ...bad, ok: "M1,2l3-4.5.5-1zM8 12a4 4 0 016 6" }, bar: { icon: "ok" }, panel: { sections: [{ rows: [{ text: "still here", icon: "html" }] }] } })
  for (const k of Object.keys(bad)) assert.match(r.said, new RegExp(`icons\\.${k}: `), k)
  assert.doesNotMatch(r.said, /icons\.ok|bar\.icon/)
  assert.match(r.said, /rows\[0\]\.icon: no icon "html"/)
  assert.ok(scene(r.html).includes("still here") && count(r.html, "M1,2l3-4.5.5-1zM8 12a4 4 0 016 6") === 1)
  assert.ok(!r.html.includes("<script"))
  assert.match(s.drawn({ bar, icons: ["a"] }).said, /icons: \["a"\] is not an object of drawings/)
})
