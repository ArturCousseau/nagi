// `nagi theme icons` (bin/nagi-theme.mjs) in a temporary HOME: fake gsettings, fake icon
// themes (a small Gruvbox with colored folders). The real gsettings, qt6ct, GTK files and
// ~/.local/share/icons are never touched.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, symlinkSync, readlinkSync, readdirSync, renameSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")

// as the package: every folder icon once per color, the names apps ask for linked to "plasma"
function gruvbox(dir) {
  const places = join(dir, "places")
  const s = join(places, "scalable"), small = join(places, "16")
  mkdirSync(s, { recursive: true })
  mkdirSync(small)
  for (const c of ["plasma", "blue", "red"])
    for (const f of ["folder-" + c, "folder-" + c + "-documents", "user-" + c + "-desktop", "user-" + c + "-trash"])
      writeFileSync(join(s, f + ".svg"), "<svg/>")
  writeFileSync(join(s, "folder-red-extra.svg"), "<svg/>")
  writeFileSync(join(s, "folder-mail.svg"), "<svg/>")
  symlinkSync("folder-plasma.svg", join(s, "folder.svg"))
  symlinkSync("folder-plasma-documents.svg", join(s, "folder-documents.svg"))
  symlinkSync("folder-documents.svg", join(s, "folder-docs.svg"))
  symlinkSync("user-plasma-desktop.svg", join(s, "user-desktop.svg"))
  symlinkSync("user-plasma-trash.svg", join(s, "user-trash.svg"))
  for (const f of ["folder", "folder-blue", "folder-documents"]) writeFileSync(join(small, f + ".svg"), "<svg/>")
  symlinkSync("folder.svg", join(small, "inode-directory.svg"))
  symlinkSync("16", join(places, "22"))
  symlinkSync("scalable", join(places, "48"))
  writeFileSync(join(dir, "index.theme"), "[Icon Theme]\nName=Gruvbox Plus Dark\nInherits=breeze-dark,hicolor\n" +
    "Directories=apps/16,places/16,places/22,places/48,places/scalable\n\n[apps/16]\nSize=16\n\n" +
    "[places/16]\nSize=16\nType=Fixed\n\n[places/22]\nSize=22\n\n[places/48]\nSize=48\n\n[places/scalable]\nSize=256\nType=Scalable\n")
}

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-theme-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const icons = join(dir, "icons")
  for (const [id, name] of [["Gruvbox-Plus-Dark", "Gruvbox Plus Dark"], ["Papirus-Dark", "Papirus Dark"], ["Bibata", ""]]) {
    mkdirSync(join(icons, id), { recursive: true })
    writeFileSync(join(icons, id, "index.theme"), "[Icon Theme]\nName=" + name + "\n" + (id === "Bibata" ? "" : "Directories=16/apps\n"))
  }
  mkdirSync(join(icons, "hicolor"))
  writeFileSync(join(icons, "hicolor/index.theme"), "[Icon Theme]\nDirectories=16/apps\n")
  for (const d of ["config", "xdg/gtk-3.0", "xdg/gtk-4.0", "xdg/qt6ct", "fake"]) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, "xdg/gtk-3.0/settings.ini"), "[Settings]\ngtk-theme-name=adw-gtk3-dark\ngtk-icon-theme-name=Papirus-Dark\n")
  writeFileSync(join(dir, "xdg/gtk-4.0/settings.ini"), "[Settings]\ngtk-icon-theme-name=Papirus-Dark\n")
  writeFileSync(join(dir, "xdg/qt6ct/qt6ct.conf"), "[Appearance]\nstyle=Fusion\nicon_theme=Papirus-Dark\n")
  gruvbox(join(icons, "Gruvbox-Plus-Dark"))
  const env = { PATH: fakeBin + ":" + process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: join(dir, "config"),
    XDG_CONFIG_HOME: join(dir, "xdg"), NAGI_ICON_DIRS: icons, NAGI_FAKE_SYSTEM: join(dir, "fake"),
    XDG_DATA_HOME: join(dir, "data"), XDG_RUNTIME_DIR: dir }
  assertFakes(env)
  const sh = (...a) => spawnSync(nagi, ["theme", "icons", ...a], { env, encoding: "utf8" })
  const read = f => readFileSync(join(dir, f), "utf8")
  return { dir, sh, read, env, icons, overlay: join(dir, "data/icons/Nagi-Gruvbox") }
}

test("list: installed themes only (no hicolor, no cursor theme)", t => {
  const { sh } = setup(t)
  const r = sh("list", "--json")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout).map(x => x.value), ["Gruvbox-Plus-Dark", "Papirus-Dark"])
})

test("set, back and forth: every place follows", t => {
  const { sh, read, dir } = setup(t)
  for (const name of ["Gruvbox-Plus-Dark", "Papirus-Dark", "Gruvbox-Plus-Dark"]) {
    const r = sh(name)
    assert.equal(r.status, 0, r.stderr)
    assert.match(read("xdg/gtk-3.0/settings.ini"), new RegExp("gtk-icon-theme-name=" + name + "\\n"))
    assert.match(read("xdg/gtk-3.0/settings.ini"), /gtk-theme-name=adw-gtk3-dark/)
    assert.match(read("xdg/gtk-4.0/settings.ini"), new RegExp("gtk-icon-theme-name=" + name))
    assert.match(read("xdg/qt6ct/qt6ct.conf"), new RegExp("icon_theme=" + name + "\\n"))
    assert.match(read("xdg/qt6ct/qt6ct.conf"), /style=Fusion/)
    assert.equal(JSON.parse(read("config/theme.json")).iconTheme, name)
    const s = JSON.parse(sh("--json").stdout)
    assert.deepEqual([s.state, s.gtk, s["gtk-3.0"], s["gtk-4.0"], s.qt6ct, s.shell, s.consistent], [name, name, name, name, name, name, true])
  }
  assert.ok(existsSync(dir))
})

test("an unknown theme is refused and changes nothing", t => {
  const { sh, read } = setup(t)
  const r = sh("Nope")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no icon theme 'Nope'/)
  assert.match(read("xdg/qt6ct/qt6ct.conf"), /icon_theme=Papirus-Dark/)
})

test("Papirus is optional: not installed, it isn't offered and the refusal says how to get it", t => {
  const { sh, read, icons } = setup(t)
  sh("Gruvbox-Plus-Dark")
  rmSync(join(icons, "Papirus-Dark"), { recursive: true })
  assert.deepEqual(JSON.parse(sh("list", "--json").stdout).map(x => x.value), ["Gruvbox-Plus-Dark"])
  const r = sh("Papirus-Dark")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /'Papirus-Dark' is not installed: sudo pacman -S --needed papirus-icon-theme/)
  assert.equal(JSON.parse(read("config/theme.json")).iconTheme, "Gruvbox-Plus-Dark")
})

test("status says when the places differ", t => {
  const { sh, dir } = setup(t)
  sh("Gruvbox-Plus-Dark")
  writeFileSync(join(dir, "xdg/qt6ct/qt6ct.conf"), "[Appearance]\nicon_theme=Papirus-Dark\n")
  const s = JSON.parse(sh("--json").stdout)
  assert.equal(s.consistent, false)
  assert.match(sh().stdout, /the places differ/)
})

test("folders blue ↔ default: the overlay holds the colored names only, then is gone", t => {
  const { sh, read, overlay, icons } = setup(t)
  sh("Gruvbox-Plus-Dark")
  assert.deepEqual(JSON.parse(sh("folders", "list", "--json").stdout).map(x => x.value), ["default", "blue", "red"])
  const before = ["xdg/gtk-3.0/settings.ini", "xdg/gtk-4.0/settings.ini", "xdg/qt6ct/qt6ct.conf"].map(read)
  const r = sh("Gruvbox-Plus-Dark", "--folders", "blue")
  assert.equal(r.status, 0, r.stderr)
  const index = readFileSync(join(overlay, "index.theme"), "utf8")
  assert.match(index, /^Inherits=Gruvbox-Plus-Dark,breeze-dark,hicolor$/m)
  assert.match(index, /^Directories=places\/16,places\/22,places\/48,places\/scalable$/m)
  assert.doesNotMatch(index, /apps\/16/)
  assert.deepEqual(readdirSync(join(overlay, "places/scalable")).sort(), ["folder-docs.svg", "folder-documents.svg", "folder.svg", "user-desktop.svg"])
  assert.deepEqual(readdirSync(join(overlay, "places/16")).sort(), ["folder.svg", "inode-directory.svg"])
  assert.equal(readlinkSync(join(overlay, "places/scalable/folder-docs.svg")), join(icons, "Gruvbox-Plus-Dark/places/scalable/folder-blue-documents.svg"))
  assert.equal(readlinkSync(join(overlay, "places/48")), "scalable")
  for (const f of ["xdg/gtk-3.0/settings.ini", "xdg/gtk-4.0/settings.ini", "xdg/qt6ct/qt6ct.conf"]) assert.match(read(f), /=Nagi-Gruvbox\n/)
  assert.deepEqual(JSON.parse(read("config/theme.json")), { iconTheme: "Nagi-Gruvbox", iconBase: "Gruvbox-Plus-Dark", folderColor: "blue" })
  // the choice shown is the package's theme, and the overlay is never one to pick
  assert.equal(sh("get").stdout.trim(), "Gruvbox-Plus-Dark")
  assert.equal(sh("folders", "get").stdout.trim(), "blue")
  assert.ok(!JSON.parse(sh("list", "--json").stdout).some(x => x.value === "Nagi-Gruvbox"))
  assert.equal(JSON.parse(sh("--json").stdout).consistent, true)
  // another color replaces it; the same command again is fine
  assert.equal(sh("folders", "red").status, 0)
  assert.equal(readlinkSync(join(overlay, "places/scalable/folder.svg")), join(icons, "Gruvbox-Plus-Dark/places/scalable/folder-red.svg"))
  assert.equal(sh("Nagi-Gruvbox").status, 0)

  assert.equal(sh("--folders", "default").status, 0)
  assert.ok(!existsSync(overlay))
  assert.deepEqual(JSON.parse(read("config/theme.json")), { iconTheme: "Gruvbox-Plus-Dark" })
  assert.deepEqual(["xdg/gtk-3.0/settings.ini", "xdg/gtk-4.0/settings.ini", "xdg/qt6ct/qt6ct.conf"].map(read), before)
})

test("folders: another theme drops the overlay and remembers the color", t => {
  const { sh, read, overlay } = setup(t)
  sh("Gruvbox-Plus-Dark", "--folders", "blue")
  assert.equal(sh("Papirus-Dark").status, 0)
  assert.ok(!existsSync(overlay))
  assert.equal(JSON.parse(read("config/theme.json")).iconTheme, "Papirus-Dark")
  assert.deepEqual(JSON.parse(sh("folders", "list", "--json").stdout), [])
  const r = sh("--folders", "blue")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no folder colors/)
  sh("Gruvbox-Plus-Dark")
  assert.ok(existsSync(overlay))
})

test("folders: an unknown color is refused; a folder of the user's is never replaced", t => {
  const { sh, overlay } = setup(t)
  sh("Gruvbox-Plus-Dark")
  assert.match(sh("--folders", "pink").stderr, /no folder color 'pink'/)
  mkdirSync(overlay, { recursive: true })
  writeFileSync(join(overlay, "index.theme"), "[Icon Theme]\n")
  assert.match(sh("--folders", "blue").stderr, /is not Nagi's/)
  sh("Papirus-Dark")
  assert.ok(existsSync(join(overlay, "index.theme")))
})

test("doctor: a link of the overlay to a renamed file is a warn", t => {
  const { sh, env, dir, icons } = setup(t)
  const doctor = () => {
    const r = spawnSync(join(repo, "bin/nagi-doctor"), ["--json"], { env: { ...env, NAGI_SYSROOT: join(dir, "sys") }, encoding: "utf8" })
    return JSON.parse(r.stdout).checks.find(c => c.id === "icon-overlay")
  }
  assert.equal(doctor(), undefined)
  sh("Gruvbox-Plus-Dark", "--folders", "blue")
  assert.equal(doctor().status, "ok")
  renameSync(join(icons, "Gruvbox-Plus-Dark/places/scalable/folder-blue.svg"), join(icons, "Gruvbox-Plus-Dark/places/scalable/folder-azure.svg"))
  const d = doctor()
  assert.equal(d.status, "warn")
  assert.match(d.fix, /nagi theme icons --folders blue/)
})
