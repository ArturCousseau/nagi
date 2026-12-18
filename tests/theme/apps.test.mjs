// `nagi theme apps` (bin/nagi-theme-apps.mjs) on temporary XDG folders with fake gsettings:
// the files it makes, the one line it adds to each of the user's, --reset leaving them byte for
// byte, no app's own theme (and 40b's Ghostty one taken out). The real gtk.css, qt6ct, Ghostty and Vicinae are never touched.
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
  assert.match(s.read("vicinae/settings.json"), /\{\n  "imports": \["nagi-theme\.json"\],\n/)
  for (const f of ["gtk-3.0/nagi.css", "gtk-4.0/nagi.css", "qt6ct/colors/nagi.conf", "vicinae/nagi-theme.json"])
    assert.match(s.read(f).split("\n")[0], /gerado por nagi theme apps — não edite/, f)
  assert.match(readFileSync(join(s.dir, "data/vicinae/themes/nagi.toml"), "utf8"), /^# gerado por nagi theme apps/)
  // the colors are the tokens'
  assert.ok(s.read("gtk-4.0/nagi.css").includes("@define-color accent_bg_color " + tokens.color.active + ";"))
  assert.ok(s.read("gtk-4.0/nagi.css").includes("--window-bg-color: " + tokens.color.bgAlt + ";"))
  assert.ok(readFileSync(join(s.dir, "data/vicinae/themes/nagi.toml"), "utf8").includes("blue = \"" + tokens.ansi.blue + "\""))
  assert.deepEqual(s.states(), { gtk3: "applied", gtk4: "applied", qt: "applied", vicinae: "applied" })
  const once = s.hashes()
  s.ok()
  assert.deepEqual(s.hashes(), once, "applying again changes nothing")

  s.ok("--reset")
  assert.deepEqual(s.hashes(), before)
  for (const f of ["gtk-3.0/nagi.css", "gtk-4.0", "qt6ct/colors", "vicinae/nagi-theme.json"])
    assert.ok(!existsSync(join(s.xdg, f)), f)
  assert.ok(!existsSync(join(s.dir, "data/vicinae/themes/nagi.toml")))
  assert.equal(JSON.parse(readFileSync(join(s.dir, "config/theme.json"), "utf8")).apps, undefined)
  assert.equal(s.states().gtk3, "off")
})

test("a linked config stays a link and gets the line; reset restores the repo's file", t => {
  const s = setup(t, USER, ["vicinae/settings.json"])
  const before = s.hashes()
  const out = s.ok()
  assert.match(out, /a link to .*dotfiles\/vicinae\/settings\.json/)
  assert.ok(lstatSync(join(s.xdg, "vicinae/settings.json")).isSymbolicLink())
  s.ok("--reset")
  assert.deepEqual(s.hashes(), before)
  assert.ok(lstatSync(join(s.xdg, "vicinae/settings.json")).isSymbolicLink())
})

test("with none of the user's files: made, then removed", t => {
  const s = setup(t, {})
  mkdirSync(join(s.xdg, "vicinae"), { recursive: true })
  s.ok()
  assert.equal(JSON.parse(s.read("vicinae/settings.json")).imports[0], "nagi-theme.json")
  s.ok("--reset")
  assert.deepEqual(existsSync(s.xdg) ? readdirSync(s.xdg) : [], [])
})

test("what the user changed after stays theirs", t => {
  const s = setup(t)
  s.ok()
  writeFileSync(join(s.xdg, "qt6ct/qt6ct.conf"), s.read("qt6ct/qt6ct.conf").replace(/color_scheme_path=.*/, "color_scheme_path=/mine.conf"))
  // Vicinae's own window rewrites the file, comments and all
  writeFileSync(join(s.xdg, "vicinae/settings.json"), JSON.stringify({ imports: ["nagi-theme.json", "mine.json"], x: 1 }, null, 3))
  s.ok("--reset")
  assert.match(s.read("qt6ct/qt6ct.conf"), /color_scheme_path=\/mine\.conf/)
  assert.deepEqual(JSON.parse(s.read("vicinae/settings.json")), { imports: ["mine.json"], x: 1 })
})

test("outdated when the tokens change; incomplete without the line; blocked on a user's file; overridden", t => {
  const s = setup(t)
  s.ok()
  const other = join(s.dir, "tokens.json")
  writeFileSync(other, JSON.stringify({ ...tokens, color: { ...tokens.color, fg: "#ffffff" } }))
  const with_ = JSON.parse(spawnSync(join(repo, "bin/nagi"), ["theme", "apps", "status", "--json"], { env: { ...s.env, NAGI_THEME_FILE: other }, encoding: "utf8" }).stdout)
  assert.deepEqual(with_.targets.map(x => x.state), Array(4).fill("outdated"))
  const doctor = env => JSON.parse(spawnSync(join(repo, "bin/nagi-doctor"), ["--json"], { env: { ...s.env, NAGI_SYSROOT: join(s.dir, "sys"), ...env }, encoding: "utf8" }).stdout)
    .checks.find(c => c.id === "theme-apps")
  assert.equal(doctor().status, "ok")
  assert.equal(doctor({ NAGI_THEME_FILE: other }).status, "warn")
  writeFileSync(join(s.xdg, "gtk-3.0/gtk.css"), "mine {}\n")
  assert.equal(s.states().gtk3, "incomplete")
  writeFileSync(join(s.xdg, "gtk-4.0/nagi.css"), "mine {}\n")
  assert.equal(s.states().gtk4, "blocked")
  writeFileSync(join(s.xdg, "vicinae/settings.json"), s.read("vicinae/settings.json").replace("\"providers\"", "\"theme\": {}, \"providers\""))
  assert.equal(s.states().vicinae, "overridden")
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
