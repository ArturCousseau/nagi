// The keyboard layouts: shell/settings/js/xkb.js, and `nagi keyboard` / `nagi settings` on them
// against a fake hyprctl (never the real session)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const X = load("settings/js/xkb.js")
const nagi = fileURLToPath(new URL("../../bin/nagi", import.meta.url))

const LST = `! model
  pc105           Generic 105-key PC
  abnt2           Brazilian ABNT2

! layout
  us              English (US)
  br              Portuguese (Brazil)
  de              German
  fr              French
  custom          A user-defined custom Layout

! variant
  intl            us: English (US, intl., with dead keys)
  dvorak          us: English (Dvorak)
  nodeadkeys      br: Portuguese (Brazil, no dead keys)

! option
  grp                  Switching to another layout
  grp:alts_toggle      Both Alts together
  grp:caps_toggle      Caps Lock
  compose:ralt         Right Alt
`
const rules = X.parseRules(LST)
const br_us = X.pairsOf("br,us", "abnt2,intl")

test("evdev.lst: layouts, variants by layout, options, names", () => {
  assert.equal(rules.layouts.br, "Portuguese (Brazil)")
  assert.equal(rules.variants.us.intl, "English (US, intl., with dead keys)")
  assert.equal(rules.options["grp:caps_toggle"], "Caps Lock")
  assert.equal(X.nameOf(rules, "us", ""), "English (US)")
  assert.equal(X.nameOf(rules, "br", "nodeadkeys"), "Portuguese (Brazil, no dead keys)")
  assert.equal(X.nameOf(rules, "br", "abnt2"), "Portuguese (Brazil), ABNT2")
  assert.equal(X.nameOf(rules, "br", "odd"), "Portuguese (Brazil), odd")
  assert.equal(X.nameOf(rules, "xx", ""), "xx")
  assert.equal(X.nameOf(rules, "xx", "foo"), "xx (foo)")
  assert.equal(X.nameOf(rules, "constructor", ""), "constructor")
})

test("no evdev.lst: the codes, an empty list", () => {
  const none = X.parseRules("")
  assert.equal(X.nameOf(none, "br", "abnt2"), "br (abnt2)")
  assert.deepEqual(plain(X.available(none)), [])
})

test("pairs: as many variants as layouts, an empty one in the middle kept", () => {
  assert.deepEqual(plain(X.pairsOf("us,br,de", "intl,,nodeadkeys")), [{ layout: "us", variant: "intl" }, { layout: "br", variant: "" }, { layout: "de", variant: "nodeadkeys" }])
  assert.deepEqual(plain(X.written(X.pairsOf("us,br,de", "intl,,nodeadkeys"))), { layout: "us,br,de", variant: "intl,,nodeadkeys" })
  assert.deepEqual(plain(X.written(X.pairsOf("us,br", "intl"))), { layout: "us,br", variant: "intl," })
  assert.deepEqual(plain(X.written(X.pairsOf("us", "intl,abnt2"))), { layout: "us", variant: "intl" })
  assert.deepEqual(plain(X.written(X.pairsOf("us,,br", "a,b,c"))), { layout: "us,br", variant: "a,c" })
})

test("add, move, remove; four at most, never none", () => {
  const four = X.pairsOf("br,us,de,fr", "")
  assert.deepEqual(plain(X.written(X.added(br_us, "de").pairs)), { layout: "br,us,de", variant: "abnt2,intl," })
  assert.match(X.added(four, "it").error, /at most 4/)
  assert.match(X.added(br_us, "us", "intl").error, /already there/)
  assert.ok(X.added(br_us, "us", "").pairs, "the same layout with another variant is another one")
  assert.deepEqual(plain(X.written(X.moved(br_us, "us", undefined, "up").pairs)), { layout: "us,br", variant: "intl,abnt2" })
  assert.match(X.moved(br_us, "br", "abnt2", "up").error, /already first/)
  assert.match(X.moved(br_us, "us", undefined, "down").error, /already last/)
  assert.deepEqual(plain(X.written(X.removed(br_us, "br").pairs)), { layout: "us", variant: "intl" })
  assert.match(X.removed(X.pairsOf("us", ""), "us").error, /last layout/)
  assert.match(X.removed(br_us, "de").error, /not one of/)
  assert.match(X.removed(X.pairsOf("us,us", "intl,dvorak"), "us").error, /say its variant/)
  assert.deepEqual(plain(br_us), [{ layout: "br", variant: "abnt2" }, { layout: "us", variant: "intl" }], "the input isn't touched")
})

test("one key set alone keeps the pairs", () => {
  assert.deepEqual(plain(X.written(X.withLayouts(br_us, "us,br").pairs)), { layout: "us,br", variant: "intl,abnt2" })
  assert.deepEqual(plain(X.written(X.withLayouts(br_us, "de,us").pairs)), { layout: "de,us", variant: ",intl" })
  assert.match(X.withLayouts(br_us, "a,b,c,d,e").error, /at most 4/)
  assert.deepEqual(plain(X.written(X.withVariants(br_us, ",intl").pairs)), { layout: "br,us", variant: ",intl" })
  assert.deepEqual(plain(X.written(X.withVariants(br_us, "").pairs)), { layout: "br,us", variant: "," })
  assert.match(X.withVariants(br_us, "a,b,c").error, /3 variants for 2 layouts/)
})

test("the layout in use is followed; removed: the first", () => {
  assert.equal(X.follow(br_us, 0, X.moved(br_us, "br", undefined, "down").pairs), 1)
  assert.equal(X.follow(br_us, 1, X.removed(br_us, "br").pairs), 0)
  assert.equal(X.follow(br_us, 1, X.removed(br_us, "us").pairs), 0)
})

test("the switch key: only the grp: part changes", () => {
  assert.equal(X.switchKey("grp:alts_toggle,compose:ralt"), "alt+alt")
  assert.equal(X.switchKey("compose:ralt"), "none")
  assert.equal(X.switchKey("grp:caps_toggle,grp_led:scroll"), "grp:caps_toggle")
  assert.equal(X.withSwitchKey("compose:ralt,grp:alts_toggle,caps:escape", "super+space"), "compose:ralt,grp:win_space_toggle,caps:escape")
  assert.equal(X.withSwitchKey("compose:ralt, grp:alts_toggle ,caps:escape", "none"), "compose:ralt,caps:escape")
  assert.equal(X.withSwitchKey("grp:a,grp_led:scroll,grp:b", "alt+alt"), "grp:alts_toggle,grp_led:scroll")
  assert.equal(X.withSwitchKey("compose:ralt", "alt+alt"), "compose:ralt,grp:alts_toggle")
  assert.equal(X.withSwitchKey("", "none"), "")
  const labels = (o, taken) => plain(X.switchChoices(rules, o, taken)).map(c => c.label)
  assert.deepEqual(labels("", false), ["None", "Alt + Alt", "Super + Space"])
  assert.deepEqual(labels("", true), ["None", "Alt + Alt"])
  assert.deepEqual(labels("grp:win_space_toggle", true), ["None", "Alt + Alt", "Super + Space"])
  assert.deepEqual(labels("grp:caps_toggle", true), ["None", "Alt + Alt", "Caps Lock"])
  assert.deepEqual(labels("grp:odd", true), ["None", "Alt + Alt", "grp:odd"])
})

test("search: words in names and codes, the ones in use left out, the best first", () => {
  const all = X.available(rules, { br: "abnt2" })
  assert.ok(!all.some(o => o.layout === "custom"))
  assert.deepEqual(plain(X.search(all, "abnt2", [])).map(o => o.layout), ["br"])
  assert.deepEqual(plain(X.search(all, "brazil dead", [])).map(o => o.variant), ["nodeadkeys"])
  assert.equal(X.search(all, "us", [])[0].variant, "")
  assert.ok(!X.search(all, "", br_us).some(o => o.layout === "us" && o.variant === "intl"))
  assert.deepEqual(plain(X.search(all, "abnt2", br_us)), [], "br abnt2 in use: br is the same one")
})

// ── the commands ────────────────────────────────────────────────────────

// a hyprctl with user.lua's br,us: hypr.json's keys win over it, a reload goes back to the
// first layout (as Hyprland does with a new keymap)
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-xkb-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cfg = join(dir, "cfg"), bin = join(dir, "bin"), log = join(dir, "log")
  for (const d of [cfg, bin, join(dir, "xkb/rules"), join(dir, "xkb/symbols"), join(dir, "greeter")]) mkdirSync(d, { recursive: true })
  writeFileSync(join(dir, "xkb/rules/evdev.lst"), LST)
  writeFileSync(join(dir, "xkb/symbols/br"), 'default partial alphanumeric_keys\nxkb_symbols "abnt2" {\n')
  writeFileSync(join(dir, "index"), "1")
  writeFileSync(log, "")
  writeFileSync(join(bin, "hyprctl"), `#!${process.execPath}
const fs = require("fs"), a = process.argv.slice(2), dir = ${JSON.stringify(dir)}
fs.appendFileSync(dir + "/log", a.join(" ") + "\\n")
let mine = {}
try { mine = JSON.parse(fs.readFileSync(dir + "/cfg/hypr.json")).input || {} } catch (e) {}
const kb = Object.assign({ kb_layout: "br,us", kb_variant: "abnt2,intl", kb_options: "grp:alts_toggle,compose:ralt" }, mine)
if (a[0] === "getoption") console.log(JSON.stringify({ option: a[1], str: kb[a[1].split(":")[1]] || "[[EMPTY]]" }))
else if (a[0] === "devices") console.log(JSON.stringify({ keyboards: [{ main: true, layout: kb.kb_layout, variant: kb.kb_variant, active_layout_index: Number(fs.readFileSync(dir + "/index")) }] }))
else if (a[0] === "reload") fs.writeFileSync(dir + "/index", "0")
else if (a[0] === "switchxkblayout") fs.writeFileSync(dir + "/index", a[2])
else if (a[0] === "binds") console.log("[]")
`, { mode: 0o755 })
  const env = { PATH: bin + ":" + process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: cfg, XDG_RUNTIME_DIR: dir, NAGI_NESTED: "1",
    NAGI_XKB_DIR: join(dir, "xkb"), NAGI_GREETER_SHARE: join(dir, "greeter") }
  const run = (...args) => spawnSync(nagi, args, { encoding: "utf8", env })
  const ok = (...args) => {
    const r = run(...args)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }
  const input = () => existsSync(join(cfg, "hypr.json")) ? JSON.parse(readFileSync(join(cfg, "hypr.json"), "utf8")).input : undefined
  return { dir, cfg, run, ok, input, log: () => readFileSync(log, "utf8"), index: () => readFileSync(join(dir, "index"), "utf8") }
}

test("nagi keyboard: both keys in one write, the layout in use kept, back to user.lua's", t => {
  const s = setup(t)
  assert.deepEqual(JSON.parse(s.ok("keyboard", "list", "--json")).layouts.map(l => l.name), ["Portuguese (Brazil), ABNT2", "English (US, intl., with dead keys)"])
  s.ok("keyboard", "move", "us", "up")
  assert.deepEqual(s.input(), { kb_layout: "us,br", kb_variant: "intl,abnt2" })
  assert.equal(s.index(), "0", "us was in use and is now the first")
  assert.equal(s.log().split("\n").filter(l => l === "reload").length, 1)
  s.ok("keyboard", "move", "us", "down")
  assert.equal(s.index(), "1", "us stays in use")
  s.ok("keyboard", "add", "de")
  assert.deepEqual(s.input(), { kb_layout: "br,us,de", kb_variant: "abnt2,intl," })
  s.ok("keyboard", "remove", "br")
  s.ok("keyboard", "add", "br", "abnt2")
  assert.deepEqual(s.input(), { kb_layout: "us,de,br", kb_variant: "intl,,abnt2" })
  assert.match(s.run("keyboard", "add", "zz").stderr, /no layout 'zz'/)
  assert.match(s.run("keyboard", "add", "br", "nope").stderr, /no layout 'br nope'/)
  assert.match(s.run("keyboard", "add", "us;reboot").stderr, /usage/)
  s.ok("settings", "reset", "input")
  assert.equal(s.input(), undefined)
  assert.equal(JSON.parse(s.ok("keyboard", "list", "--json")).layouts[0].layout, "br")
})

test("settings get|set hypr.input.kb_*: the pairs hold", t => {
  const s = setup(t)
  assert.equal(s.ok("settings", "get", "hypr.input.kb_layout"), "br,us")
  s.ok("settings", "set", "hypr.input.kb_layout", "us,br")
  assert.deepEqual(s.input(), { kb_layout: "us,br", kb_variant: "intl,abnt2" })
  s.ok("settings", "set", "hypr.input.kb_variant", ",abnt2")
  assert.deepEqual(s.input(), { kb_layout: "us,br", kb_variant: ",abnt2" })
  assert.match(s.run("settings", "set", "hypr.input.kb_layout", "a,b,c,d,e").stderr, /at most 4/)
  s.ok("settings", "reset", "hypr.input.kb_layout")
  assert.equal(s.input(), undefined)
})

test("switch-key: the other options stay; Super + Space only when free", t => {
  const s = setup(t)
  assert.equal(s.ok("keyboard", "switch-key"), "alt+alt")
  // the launcher has it by default (49a)
  assert.match(s.run("keyboard", "switch-key", "super+space").stderr, /used by Launcher/)
  s.ok("keys", "set", "launcher", "SUPER + R")
  s.ok("settings", "set", "input.switchKey", "super+space")
  assert.deepEqual(s.input(), { kb_options: "grp:win_space_toggle,compose:ralt" })
  s.ok("keyboard", "switch-key", "none")
  assert.deepEqual(s.input(), { kb_options: "compose:ralt" })
  s.ok("keys", "set", "terminal", "SUPER + SPACE")
  assert.equal(s.ok("keys", "who", "SUPER + SPACE"), "Terminal")
  assert.deepEqual(JSON.parse(s.ok("keyboard", "switch-key", "--list", "--json")).map(o => o.value), ["none", "alt+alt"])
  assert.match(s.run("keyboard", "switch-key", "super+space").stderr, /used by Terminal/)
  assert.match(s.run("keyboard", "switch-key", "caps").stderr, /not one of/)
  assert.equal(s.ok("keys", "opens", "terminal", "browser"), "Opens with Super + Space or Super + Shift + Return")
})

test("the login screen's note: only when an installed greeter has other layouts", t => {
  const s = setup(t)
  const note = () => JSON.parse(s.ok("keyboard", "list", "--json")).note
  assert.equal(note(), "")
  writeFileSync(join(s.dir, "greeter/machine.lua"), 'hl.config({ input = { kb_layout = "br,us", kb_variant = "abnt2,intl", kb_options = "", kb_model = "" } })\n')
  assert.equal(note(), "")
  s.ok("keyboard", "remove", "us")
  assert.match(note(), /nagi greeter install/)
})
