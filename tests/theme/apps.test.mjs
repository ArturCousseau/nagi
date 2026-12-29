// `nagi theme apps` (bin/nagi-theme-apps.mjs) on temporary XDG folders with fake gsettings:
// the files it makes, the one line it adds to each of the user's, --reset leaving them byte for
// byte, no app's own theme (40b's Ghostty one and Vicinae's taken out, 47a). The real gtk.css, qt6ct, Ghostty and Vicinae are never touched.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, symlinkSync, lstatSync, readdirSync } from "node:fs"
import { tmpdir, userInfo } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const tokens = JSON.parse(readFileSync(join(repo, "themes/nagi-shizuka/theme.json"), "utf8"))

const USER = {
  "gtk-3.0/gtk.css": "/* mine */\n.window { margin: 0; }\n",
  "gtk-3.0/settings.ini": "# mine\n[Settings]\ngtk-theme-name=Adwaita\ngtk-icon-theme-name=Papirus-Dark",
  "qt6ct/qt6ct.conf": "[Appearance]\ncolor_scheme_path=/usr/share/qt6ct/colors/darker.conf\nstyle=Fusion\n\n[Fonts]\nfixed=x\n",
  "ghostty/config": "font-size = 11\nkeybind = ctrl+f=start_search",
  "vicinae/settings.json": "// mine, { with a brace\n\n{\n   \"$schema\": \"https://vicinae.com/schemas/config.json\",\n   \"providers\": { \"theme\": { \"enabled\": false } }\n}\n",
}

function setup(t, files = USER, links = []) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-apps-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const xdg = join(dir, "xdg")
  mkdirSync(join(dir, "fake"), { recursive: true })
  for (const [name, text] of Object.entries(files)) {
    // a config kept in a dotfiles repo
    const at = links.includes(name) ? join(dir, "dotfiles", name) : join(xdg, name)
    mkdirSync(dirname(at), { recursive: true })
    writeFileSync(at, text)
    if (links.includes(name)) {
      mkdirSync(dirname(join(xdg, name)), { recursive: true })
      symlinkSync(at, join(xdg, name))
    }
  }
  const env = { PATH: fakeBin + ":" + process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: join(dir, "config"),
    XDG_CONFIG_HOME: xdg, XDG_DATA_HOME: join(dir, "data"), NAGI_FAKE_SYSTEM: join(dir, "fake"), XDG_RUNTIME_DIR: dir }
  assertFakes(env)
  const nagi = (...a) => spawnSync(join(repo, "bin/nagi"), ["theme", "apps", ...a], { env, encoding: "utf8" })
  const ok = (...a) => {
    const r = nagi(...a)
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  const read = f => readFileSync(join(xdg, f), "utf8")
  const hashes = () => Object.fromEntries(Object.keys(files).map(f => [f, createHash("sha256").update(readFileSync(join(xdg, f))).digest("hex")]))
  const states = () => Object.fromEntries(JSON.parse(ok("status", "--json")).targets.map(x => [x.id, x.state]))
  return { dir, xdg, env, nagi, ok, read, hashes, states }
}

test("apply ↔ reset: the user's files back byte for byte, ours gone", t => {
  const s = setup(t)
  const before = s.hashes()
  assert.equal(s.states().gtk3, "off")
  s.ok()
  assert.match(s.read("gtk-3.0/gtk.css"), /^@import url\("nagi\.css"\); \/\* nagi theme apps \*\/\n\/\* mine \*\//)
  assert.equal(s.read("gtk-4.0/gtk.css"), "@import url(\"nagi.css\"); /* nagi theme apps */\n")
  // an app's own theme is not Nagi's business
  assert.equal(s.read("ghostty/config"), USER["ghostty/config"])
  assert.ok(!existsSync(join(s.xdg, "ghostty/nagi-theme")))
  assert.match(s.read("gtk-3.0/settings.ini"), /^gtk-theme-name=adw-gtk3-dark$/m)
  assert.ok(s.read("qt6ct/qt6ct.conf").includes("color_scheme_path=" + join(s.xdg, "qt6ct/colors/nagi.conf") + "\n"))
  assert.match(s.read("qt6ct/qt6ct.conf"), /\[Appearance\]\ncustom_palette=true\n/)
  assert.equal(s.read("vicinae/settings.json"), USER["vicinae/settings.json"])
  for (const f of ["gtk-3.0/nagi.css", "gtk-4.0/nagi.css", "qt6ct/colors/nagi.conf"])
    assert.match(s.read(f).split("\n")[0], /gerado por nagi theme apps — não edite/, f)
  for (const f of [join(s.xdg, "vicinae/nagi-theme.json"), join(s.dir, "data/vicinae")]) assert.ok(!existsSync(f), f)
  // the colors are the tokens'
  assert.ok(s.read("gtk-4.0/nagi.css").includes("@define-color accent_bg_color " + tokens.color.active + ";"))
  assert.ok(s.read("gtk-4.0/nagi.css").includes("--window-bg-color: " + tokens.color.bgAlt + ";"))
  assert.deepEqual(s.states(), { gtk3: "applied", gtk4: "applied", qt: "applied" })
  const once = s.hashes()
  s.ok()
  assert.deepEqual(s.hashes(), once, "applying again changes nothing")

  s.ok("--reset")
  assert.deepEqual(s.hashes(), before)
  for (const f of ["gtk-3.0/nagi.css", "gtk-4.0", "qt6ct/colors"])
    assert.ok(!existsSync(join(s.xdg, f)), f)
  assert.equal(JSON.parse(readFileSync(join(s.dir, "config/theme.json"), "utf8")).apps, undefined)
  assert.equal(s.states().gtk3, "off")
})

test("a linked config stays a link and gets the line; reset restores the repo's file", t => {
  const s = setup(t, USER, ["qt6ct/qt6ct.conf"])
  const before = s.hashes()
  const out = s.ok()
  assert.match(out, /a link to .*dotfiles\/qt6ct\/qt6ct\.conf/)
  assert.ok(lstatSync(join(s.xdg, "qt6ct/qt6ct.conf")).isSymbolicLink())
  s.ok("--reset")
  assert.deepEqual(s.hashes(), before)
  assert.ok(lstatSync(join(s.xdg, "qt6ct/qt6ct.conf")).isSymbolicLink())
})

test("with none of the user's files: made, then removed", t => {
  const s = setup(t, {})
  s.ok()
  assert.ok(existsSync(join(s.xdg, "gtk-4.0/gtk.css")))
  s.ok("--reset")
  assert.deepEqual(existsSync(s.xdg) ? readdirSync(s.xdg) : [], [])
})

test("what the user changed after stays theirs", t => {
  const s = setup(t)
  s.ok()
  writeFileSync(join(s.xdg, "qt6ct/qt6ct.conf"), s.read("qt6ct/qt6ct.conf").replace(/color_scheme_path=.*/, "color_scheme_path=/mine.conf"))
  s.ok("--reset")
  assert.match(s.read("qt6ct/qt6ct.conf"), /color_scheme_path=\/mine\.conf/)
})

test("outdated when the tokens change; incomplete without the line; blocked on a user's file", t => {
  const s = setup(t)
  s.ok()
  const other = join(s.dir, "tokens.json")
  writeFileSync(other, JSON.stringify({ ...tokens, color: { ...tokens.color, fg: "#ffffff" } }))
  const with_ = JSON.parse(spawnSync(join(repo, "bin/nagi"), ["theme", "apps", "status", "--json"], { env: { ...s.env, NAGI_THEME_FILE: other }, encoding: "utf8" }).stdout)
  assert.deepEqual(with_.targets.map(x => x.state), Array(3).fill("outdated"))
  const doctor = env => JSON.parse(spawnSync(join(repo, "bin/nagi-doctor"), ["--json"], { env: { ...s.env, NAGI_SYSROOT: join(s.dir, "sys"), ...env }, encoding: "utf8" }).stdout)
    .checks.find(c => c.id === "theme-apps")
  assert.equal(doctor().status, "ok")
  assert.equal(doctor({ NAGI_THEME_FILE: other }).status, "warn")
  writeFileSync(join(s.xdg, "gtk-3.0/gtk.css"), "mine {}\n")
  assert.equal(s.states().gtk3, "incomplete")
  writeFileSync(join(s.xdg, "gtk-4.0/nagi.css"), "mine {}\n")
  assert.equal(s.states().gtk4, "blocked")
  s.ok("--reset")
  assert.equal(s.read("gtk-4.0/nagi.css"), "mine {}\n")
  assert.match(s.ok("status", "--line"), /GTK 3: not applied {2}· {2}GTK 4: blocked/)
})

// the nested Settings page runs with the real ~/.config unless told otherwise
test("a nested session never writes the real config", t => {
  const s = setup(t)
  for (const args of [["theme", "apps"], ["theme", "apps", "--reset"], ["theme", "icons", "Gruvbox-Plus-Dark"]]) {
    const r = spawnSync(join(repo, "bin/nagi"), args, { encoding: "utf8", env: { ...s.env, NAGI_NESTED: "1", XDG_CONFIG_HOME: join(userInfo().homedir, ".config") } })
    assert.equal(r.status, 1, args.join(" "))
    assert.match(r.stderr, /nested session: this would change the real/)
  }
})

// ── 40b's Ghostty theme, taken out ──────────────────────────────────────

const LINE = "config-file = ?nagi-theme"
const GENERATED = "# gerado por nagi theme apps — não edite\nbackground = black\n"

// the folders as 40b left them: the generated file, the line, and the record of the line
function as40b(t, original, { link = false, record = true } = {}) {
  const insert = (original && !original.endsWith("\n") ? "\n" : "") + LINE + "\n"
  const s = setup(t, { "ghostty/config": (original || "") + insert, "ghostty/nagi-theme": GENERATED }, link ? ["ghostty/config"] : [])
  mkdirSync(join(s.dir, "config"), { recursive: true })
  const edits = [{ id: "ghostty.include", file: join(s.xdg, "ghostty/config"), insert, created: original === null }]
  if (record) writeFileSync(join(s.dir, "config/theme.json"), JSON.stringify({ apps: { edits } }))
  return s
}

const state = s => JSON.parse(readFileSync(join(s.dir, "config/theme.json"), "utf8"))

for (const args of [[], ["--reset"]]) {
  const name = ["theme apps", ...args].join(" ")
  test(name + " takes 40b's Ghostty theme out: the config byte for byte, the file gone", t => {
    for (const original of [USER["ghostty/config"], USER["ghostty/config"] + "\n", "a = 1\n\n\n", ""]) {
      for (const link of [false, true]) {
        const s = as40b(t, original, { link })
        const out = s.ok(...args)
        assert.equal(s.read("ghostty/config"), original)
        assert.equal(lstatSync(join(s.xdg, "ghostty/config")).isSymbolicLink(), link)
        assert.ok(!existsSync(join(s.xdg, "ghostty/nagi-theme")))
        assert.match(out, /Ghostty +taken out/)
        assert.ok(!(state(s).apps?.edits || []).some(e => e.id === "ghostty.include"))
        assert.doesNotMatch(s.ok(...args), /Ghostty/, "nothing left to do")
        assert.equal(s.read("ghostty/config"), original)
      }
    }
  })

  test(name + ": a config 40b made goes; without the record, the line still does", t => {
    const made = as40b(t, null)
    made.ok(...args)
    assert.ok(!existsSync(join(made.xdg, "ghostty")))
    const lost = as40b(t, "font-size = 11\n", { record: false })
    lost.ok(...args)
    assert.equal(lost.read("ghostty/config"), "font-size = 11\n")
    assert.ok(!existsSync(join(lost.xdg, "ghostty/nagi-theme")))
  })
}

test("only one of the two left; written after the line; a nagi-theme of the user's own", t => {
  const noFile = as40b(t, "a = 1\n")
  rmSync(join(noFile.xdg, "ghostty/nagi-theme"))
  noFile.ok()
  assert.equal(noFile.read("ghostty/config"), "a = 1\n")
  const noLine = as40b(t, "a = 1\n")
  writeFileSync(join(noLine.xdg, "ghostty/config"), "a = 2\n")
  noLine.ok()
  assert.equal(noLine.read("ghostty/config"), "a = 2\n")
  assert.ok(!existsSync(join(noLine.xdg, "ghostty/nagi-theme")))
  const after = as40b(t, "a = 1")
  writeFileSync(join(after.xdg, "ghostty/config"), after.read("ghostty/config") + "theme = x\n")
  after.ok("--reset")
  assert.equal(after.read("ghostty/config"), "a = 1\ntheme = x\n")
  const own = setup(t, { "ghostty/config": LINE + "\n", "ghostty/nagi-theme": "background = red\n" })
  own.ok()
  own.ok("--reset")
  assert.equal(own.read("ghostty/config"), LINE + "\n")
  assert.equal(own.read("ghostty/nagi-theme"), "background = red\n")
})

// ── Vicinae, themed until 47a ───────────────────────────────────────────

const IMPORT = "\n  \"imports\": [\"nagi-theme.json\"],"
const MINE = USER["vicinae/settings.json"]

// the folders as they were before 47a: two generated files, the entry in `imports`, its record
function themedVicinae(t, { link = false, record = true, text = MINE.replace("\n{\n", "\n{" + IMPORT + "\n") } = {}) {
  const s = setup(t, { "vicinae/settings.json": text, "vicinae/nagi-theme.json": "// gerado por nagi theme apps — não edite\n{}\n" }, link ? ["vicinae/settings.json"] : [])
  mkdirSync(join(s.dir, "data/vicinae/themes"), { recursive: true })
  writeFileSync(join(s.dir, "data/vicinae/themes/nagi.toml"), "# gerado por nagi theme apps — não edite\n")
  mkdirSync(join(s.dir, "config"), { recursive: true })
  const edits = [{ id: "vicinae.import", file: join(s.xdg, "vicinae/settings.json"), insert: IMPORT }]
  if (record) writeFileSync(join(s.dir, "config/theme.json"), JSON.stringify({ apps: { edits } }))
  return s
}

for (const args of [[], ["--reset"]]) {
  const name = ["theme apps", ...args].join(" ")
  test(name + " takes Vicinae's theme out: settings.json byte for byte, the files gone (47a)", t => {
    for (const record of [true, false]) {
      const s = themedVicinae(t, { record })
      const out = s.ok(...args)
      if (record) assert.equal(s.read("vicinae/settings.json"), MINE)
      else assert.doesNotMatch(s.read("vicinae/settings.json"), /nagi-theme/)
      assert.ok(!existsSync(join(s.xdg, "vicinae/nagi-theme.json")))
      assert.ok(!existsSync(join(s.dir, "data/vicinae/themes")))
      assert.match(out, /Vicinae +taken out/)
      assert.ok(!(state(s).apps?.edits || []).some(e => e.id === "vicinae.import"))
      assert.doesNotMatch(s.ok(...args), /Vicinae/, "nothing left to do")
    }
  })

  test(name + ": a linked settings.json (dotfiles) isn't written, the entry is named (47a)", t => {
    const s = themedVicinae(t, { link: true })
    const before = s.read("vicinae/settings.json")
    const out = s.ok(...args)
    assert.equal(s.read("vicinae/settings.json"), before)
    assert.match(out, /Vicinae +left for you: take "nagi-theme\.json" out of "imports" in .*a link to .*dotfiles/)
    assert.ok(!existsSync(join(s.xdg, "vicinae/nagi-theme.json")))
  })
}

test("Vicinae: rewritten by its own window, and an import of that name that is the user's (47a)", t => {
  const s = themedVicinae(t, { text: JSON.stringify({ imports: ["nagi-theme.json", "mine.json"], x: 1 }, null, 3) })
  s.ok()
  assert.deepEqual(JSON.parse(s.read("vicinae/settings.json")), { imports: ["mine.json"], x: 1 })
  const own = setup(t, { "vicinae/settings.json": "{ \"imports\": [\"nagi-theme.json\"] }\n", "vicinae/nagi-theme.json": "{}\n" })
  const before = own.hashes()
  own.ok()
  own.ok("--reset")
  assert.deepEqual(own.hashes(), before)
})

// ── the theme in use (53a) ──────────────────────────────────────────────

const LIGHT = { scheme: "light", color: { bg: "#eceae4", bgAlt: "#f6f4ef", surface: "#e0ddd4", fg: "#23252d", border: "#b9b4a7", active: "#c23b34" },
  accents: [{ id: "red", active: "#c23b34" }, { id: "blue", active: "#2f6fd0" }] }

function themed(t, files, links) {
  const s = setup(t, files, links)
  const theme = (...a) => {
    const r = spawnSync(join(repo, "bin/nagi"), ["theme", ...a], { env: s.env, encoding: "utf8" })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }
  mkdirSync(join(s.dir, "config/themes/day"), { recursive: true })
  writeFileSync(join(s.dir, "config/themes/day/theme.json"), JSON.stringify(LIGHT))
  const gsettings = key => spawnSync("gsettings", ["get", "org.gnome.desktop.interface", key], { env: s.env, encoding: "utf8" }).stdout.trim()
  return { ...s, theme, gsettings }
}

test("the theme in use, its accent and its scheme; a switch writes them again", t => {
  const s = themed(t)
  s.theme("set", "nagi-akane")
  s.ok()
  const akane = JSON.parse(readFileSync(join(repo, "themes/nagi-akane/theme.json"), "utf8")).color
  assert.ok(s.read("gtk-4.0/nagi.css").includes("@define-color view_bg_color " + akane.bg + ";"))
  s.theme("set", "day")
  assert.deepEqual(s.states(), { gtk3: "applied", gtk4: "applied", qt: "applied" })
  assert.match(s.read("gtk-3.0/settings.ini"), /^gtk-theme-name=adw-gtk3$/m)
  assert.deepEqual([s.gsettings("gtk-theme"), s.gsettings("color-scheme")], ["'adw-gtk3'", "'prefer-light'"])
  s.theme("accent", "set", "blue")
  const css = s.read("gtk-4.0/nagi.css")
  assert.ok(css.includes("@define-color accent_bg_color #2f6fd0;"))
  assert.ok(css.includes("@define-color destructive_bg_color #db4b4b;"), "danger is not the accent")
  assert.match(s.read("qt6ct/colors/nagi.conf"), /#ff2f6fd0/)
  s.theme("set", "nagi-shizuka")
  assert.match(s.read("gtk-3.0/settings.ini"), /^gtk-theme-name=adw-gtk3-dark$/m)
  assert.equal(s.gsettings("color-scheme"), "'prefer-dark'")
})

test("reset after many switches: byte for byte, links too, whatever was there", t => {
  const cases = [[USER, []], [USER, ["qt6ct/qt6ct.conf", "gtk-3.0/settings.ini", "gtk-3.0/gtk.css"]],
    // the key not there; no newline at the end; already Nagi's dark one
    [{ "gtk-3.0/settings.ini": "[Settings]\ngtk-font-name=x" }, []], [{ "gtk-3.0/settings.ini": "" }, []],
    [{ "gtk-3.0/settings.ini": "[Settings]\ngtk-theme-name=adw-gtk3-dark\n" }, []], [{ "gtk-3.0/settings.ini": "[Settings]\ngtk-theme-name=adw-gtk3\n" }, []]]
  for (const [files, links] of cases) {
    const s = themed(t, files, links)
    const before = s.hashes(), was = [s.gsettings("gtk-theme"), s.gsettings("color-scheme")]
    s.ok()
    for (const id of ["day", "nagi-akane", "day", "day", "nagi-shizuka", "day"]) s.theme("set", id)
    assert.deepEqual(s.states(), { gtk3: "applied", gtk4: "applied", qt: "applied" })
    for (const l of links) assert.ok(lstatSync(join(s.xdg, l)).isSymbolicLink(), l)
    s.ok("--reset")
    assert.deepEqual(s.hashes(), before, JSON.stringify(files))
    assert.deepEqual([s.gsettings("gtk-theme"), s.gsettings("color-scheme")], was)
    // and it stays out
    s.theme("set", "nagi-akane")
    assert.deepEqual(s.hashes(), before)
    assert.equal(s.states().gtk3, "off")
  }
})

test("never applied: a switch writes nothing; what the user took out or changed stays so", t => {
  const s = themed(t)
  const before = s.hashes(), was = s.gsettings("color-scheme")
  s.theme("set", "day")
  s.theme("accent", "set", "blue")
  assert.deepEqual(s.hashes(), before)
  assert.equal(s.gsettings("color-scheme"), was)
  assert.ok(!existsSync(join(s.xdg, "gtk-4.0")))
  s.ok()
  writeFileSync(join(s.xdg, "gtk-3.0/gtk.css"), "mine {}\n")
  writeFileSync(join(s.xdg, "gtk-3.0/settings.ini"), "[Settings]\ngtk-theme-name=Mine\n")
  s.theme("set", "nagi-shizuka")
  assert.equal(s.read("gtk-3.0/gtk.css"), "mine {}\n")
  assert.equal(s.read("gtk-3.0/settings.ini"), "[Settings]\ngtk-theme-name=Mine\n")
})

test("a record from before 53a (no `to`, always dark): switched and reset right", t => {
  const s = themed(t)
  const before = s.hashes(), was = s.gsettings("color-scheme")
  s.ok()
  const file = join(s.dir, "config/theme.json")
  const old = JSON.parse(readFileSync(file, "utf8"))
  for (const e of old.apps.edits) if (e.before !== undefined) delete e.to
  writeFileSync(file, JSON.stringify(old))
  s.theme("set", "day")
  assert.equal(s.gsettings("color-scheme"), "'prefer-light'")
  s.ok("--reset")
  assert.deepEqual(s.hashes(), before)
  assert.equal(s.gsettings("color-scheme"), was)
})

test("a color with alpha: what it looks like on the background; the light GTK theme is in the package", t => {
  const s = themed(t)
  writeFileSync(join(s.dir, "config/themes/day/theme.json"), JSON.stringify({ color: { bg: "#000000", surface: "#80ffffff" } }))
  s.theme("set", "day")
  s.ok()
  assert.ok(s.read("gtk-4.0/nagi.css").includes("@define-color card_bg_color #808080;"))
  assert.match(readFileSync(join(repo, "packages.txt"), "utf8"), /^adw-gtk-theme\b/m)
})
