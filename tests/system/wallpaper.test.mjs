// `nagi theme wallpaper` (and its older name `nagi wallpaper`) on temporary folders, and the
// setting as a URL
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, existsSync, readdirSync, renameSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const { url, path } = new Function(readFileSync(join(repo, "shell/wallpaper/js/source.js"), "utf8") + "\nreturn { url, path }")()

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-wallpaper-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { PATH: process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: join(dir, "config"), XDG_DATA_HOME: join(dir, "data"),
    XDG_CACHE_HOME: join(dir, "cache"), XDG_RUNTIME_DIR: dir }
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), args, { encoding: "utf8", env, cwd: dir })
  const run = (...args) => nagi("wallpaper", ...args)
  const theme = (...args) => nagi("theme", "wallpaper", ...args)
  const json = f => JSON.parse(readFileSync(join(dir, f), "utf8"))
  const list = () => JSON.parse(theme("--list", "--json").stdout)
  return { dir, env, run, theme, json, list }
}

const standard = join(repo, "default/wallpapers/nagi-horizon-ocean/1920x1080.png")

test("the default without theme.json; a choice, the plain color too, is kept", t => {
  const s = setup(t)
  assert.equal(s.theme().stdout, standard + "\n")
  assert.ok(!existsSync(join(s.dir, "config/theme.json")))
  // a theme.json that says nothing of the wallpaper
  mkdirSync(join(s.dir, "config"))
  writeFileSync(join(s.dir, "config/theme.json"), JSON.stringify({ iconTheme: "x" }))
  assert.equal(s.theme().stdout, standard + "\n")
  const nagi = s.list().filter(p => p.origin === "nagi")
  assert.equal(nagi.length, 14)
  assert.deepEqual(s.list().slice(0, 14), nagi)
  assert.deepEqual(nagi.filter(p => p.default).map(p => [p.name, p.current, p.path]), [["Horizon · Ocean", true, standard]])
  assert.equal(s.theme("none").status, 0)
  assert.equal(s.theme().stdout, "\n")
  // another size of Nagi's is still its one entry
  assert.equal(s.theme(join(repo, "default/wallpapers/nagi-quiet-dusk/3440x1440.png")).status, 0)
  assert.deepEqual(s.list().filter(p => p.current).map(p => p.name), ["Quiet · Dusk"])
  assert.equal(s.list().length, 14)
})

test("set writes a full path into theme.json; clear empties it", t => {
  const s = setup(t)
  writeFileSync(join(s.dir, "a picture.PNG"), "")
  assert.equal(s.run().stdout, standard + "\n")
  const r = s.run("set", "a picture.PNG")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(s.json("config/theme.json"), { wallpaper: join(s.dir, "a picture.PNG") })
  assert.equal(s.theme().stdout, join(s.dir, "a picture.PNG") + "\n")
  // a link stays the link; ~/ is the home
  symlinkSync("a picture.PNG", join(s.dir, "current.jpg"))
  assert.equal(s.theme("~/current.jpg").status, 0)
  assert.equal(s.json("config/theme.json").wallpaper, join(s.dir, "current.jpg"))
  assert.equal(s.run("clear").status, 0)
  assert.equal(s.json("config/theme.json").wallpaper, "")
  assert.equal(s.theme().stdout, "\n")
})

test("settings.json's wallpaper (the older place) is read until one is set, then dropped", t => {
  const s = setup(t)
  mkdirSync(join(s.dir, "config"))
  writeFileSync(join(s.dir, "config/settings.json"), JSON.stringify({ wallpaper: "/x.png", clock: { format: "12h" } }))
  assert.equal(s.theme().stdout, "/x.png\n")
  assert.equal(s.theme("none").status, 0)
  assert.deepEqual(s.json("config/settings.json"), { clock: { format: "12h" } })
  assert.equal(s.theme().stdout, "\n")
})

test("refused: no file, not an image, bad arguments", t => {
  const s = setup(t)
  writeFileSync(join(s.dir, "notes.txt"), "")
  assert.match(s.theme("nothing.png").stderr, /no such file/)
  assert.match(s.theme("notes.txt").stderr, /not a png, jpg or webp/)
  assert.match(s.run("set").stderr, /usage/)
  assert.match(s.run("next").stderr, /usage/)
  assert.match(s.theme("--next").stderr, /usage/)
  assert.ok(!existsSync(join(s.dir, "config/theme.json")))
})

const picture = (s, f, color = "blue") => {
  mkdirSync(dirname(join(s.dir, f)), { recursive: true })
  const r = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=" + color + ":s=640x400", "-frames:v", "1", join(s.dir, f)])
  assert.equal(r.status, 0)
  return join(s.dir, f)
}
// the repo's own pictures (none today) are left out
const mine = s => s.list().filter(p => p.path.startsWith(s.dir))
const ok = r => { assert.equal(r.status, 0, r.stderr); return r.stdout }

test("list: custom folder and references with their origin; thumbnails in the cache; there and back", t => {
  const s = setup(t)
  assert.deepEqual(mine(s), [])
  const a = picture(s, "data/nagi/wallpapers/sea.png")
  const b = picture(s, "elsewhere/dune.jpg", "red")
  // never offered by itself: no folder of the home is looked at
  picture(s, "Pictures/Wallpapers/old.png")
  ok(s.theme("--add", b))
  assert.deepEqual(mine(s).map(p => [p.name, p.origin, p.removable, p.thumb, p.current]),
    [["sea", "custom", false, "", false], ["dune", "reference", true, "", false]])
  ok(s.theme("thumbs"))
  for (const p of mine(s)) assert.ok(p.thumb.startsWith(join(s.dir, "cache/nagi/wallpapers/")) && existsSync(p.thumb), p.name)
  assert.equal(s.theme("thumbs").stdout.trim(), "0")

  ok(s.theme(a))
  assert.deepEqual(mine(s).map(p => p.current), [true, false])
  ok(s.theme(b))
  assert.deepEqual(mine(s).map(p => p.current), [false, true])
  // one set by its path is listed while it is the one in use
  const c = picture(s, "other/x.webp.png", "green")
  ok(s.theme(c))
  assert.ok(mine(s).some(p => p.path === c && p.current && p.origin === "reference" && !p.removable))
  assert.match(s.theme("--list").stdout, new RegExp("^\\* reference +" + c + "$", "m"))
  assert.match(s.theme("--list").stdout, new RegExp("^  custom +" + a + "$", "m"))

  // a file that isn't a picture: a message, no thumbnail left behind
  writeFileSync(join(s.dir, "data/nagi/wallpapers/broken.png"), "no")
  assert.match(s.theme("thumbs").stderr, /no thumbnail for .*broken\.png/)
  assert.ok(!readdirSync(join(s.dir, "cache/nagi/wallpapers")).some(f => f.includes("tmp")))
})

test("add and remove a file and a folder: only the paths are kept, no file is touched", t => {
  const s = setup(t)
  const file = picture(s, "anywhere/one file.png")
  const inFolder = picture(s, "album/two.jpg", "red")
  writeFileSync(join(s.dir, "album/notes.txt"), "")
  const tree = () => readdirSync(s.dir, { recursive: true }).filter(f => !f.startsWith("config")).sort()
  const before = tree()

  ok(s.run("set", file))
  ok(s.theme("--add", "anywhere/one file.png"))
  ok(s.theme("--add", "~/album/"))
  ok(s.theme("--add", "~/album"))
  assert.deepEqual(s.json("config/theme.json").wallpaperRefs, [{ path: file, folder: false }, { path: join(s.dir, "album"), folder: true }])
  assert.deepEqual(mine(s).map(p => [p.path, p.folder, p.removable]),
    [[file, false, true], [inFolder, false, false], [join(s.dir, "album"), true, true]])
  assert.match(s.theme("--list").stdout, /^  reference +.*album\/$/m)

  assert.match(s.theme("--remove", inFolder).stderr, /comes with the folder .*album: remove that/)
  assert.match(s.theme("--remove", "~/nothing").stderr, /not in your list/)
  ok(s.theme("--remove", file))
  // still the one in use: it stays, and stays set
  assert.equal(s.theme().stdout.trim(), file)
  assert.deepEqual(mine(s).filter(p => p.path === file).map(p => p.removable), [false])
  ok(s.theme("none"))
  ok(s.theme("--remove", join(s.dir, "album")))
  assert.deepEqual(mine(s), [])
  assert.deepEqual(tree(), before, "nothing copied, moved, deleted or made")
})

test("a reference that is gone is marked, can be removed, and never breaks the list", t => {
  const s = setup(t)
  const file = picture(s, "anywhere/one.png")
  picture(s, "album/two.png", "red")
  ok(s.theme("--add", file))
  ok(s.theme("--add", join(s.dir, "album")))
  ok(s.theme(file))
  rmSync(file)
  renameSync(join(s.dir, "album"), join(s.dir, "moved"))
  assert.deepEqual(mine(s).map(p => [p.name, p.folder, p.missing, p.current, p.thumb]),
    [["one", false, true, true, ""], ["album", true, true, false, ""]])
  // only Nagi's own get one
  assert.equal(ok(s.theme("thumbs")).trim(), "14")
  assert.match(s.theme("--list").stdout, /one\.png  \(missing\)$/m)
  ok(s.theme("--remove", file))
  ok(s.theme("--remove", join(s.dir, "album")))
  // it was the one in use and is gone: nothing to point at
  assert.equal(s.json("config/theme.json").wallpaper, "")
  assert.deepEqual(mine(s), [])
})

test("no folder is made for pictures; add refuses what is not one; Nagi's own need no entry", t => {
  const s = setup(t)
  writeFileSync(join(s.dir, "notes.txt"), "")
  assert.match(s.theme("--add", "nothing.png").stderr, /no such file or folder/)
  assert.match(s.theme("--add", "notes.txt").stderr, /not a png, jpg or webp/)
  assert.match(s.theme("--add").stderr, /usage/)
  assert.match(s.theme("--remove", "a", "b").stderr, /usage/)
  s.list()
  ok(s.theme("thumbs"))
  for (const d of ["data", "Pictures", "Wallpapers"]) assert.ok(!existsSync(join(s.dir, d)), d)
  const own = picture(s, "data/nagi/wallpapers/sea.png")
  assert.match(s.theme("--add", own).stdout, /already offered/)
  assert.match(s.theme("--add", join(s.dir, "data/nagi/wallpapers")).stdout, /already offered/)
  assert.ok(!existsSync(join(s.dir, "config/theme.json")))
})

test("doctor warns when the wallpaper's file is gone", t => {
  const s = setup(t)
  const doctor = () => JSON.parse(spawnSync(join(repo, "bin/nagi-doctor"), ["--json"],
    { env: { ...s.env, XDG_CONFIG_HOME: join(s.dir, "xdg"), NAGI_SYSROOT: join(s.dir, "sys") }, encoding: "utf8" }).stdout)
    .checks.find(c => c.id === "wallpaper")
  assert.equal(doctor().status, "ok")   // the default
  ok(s.theme("none"))
  assert.equal(doctor(), undefined)
  const file = picture(s, "anywhere/one.png")
  ok(s.theme(file))
  assert.equal(doctor().status, "ok")
  rmSync(file)
  assert.equal(doctor().status, "warn")
  assert.match(doctor().text, /gone: .*one\.png/)
})

test("the setting as a URL", () => {
  assert.equal(url("", "/h"), "")
  assert.equal(url("relative.png", "/h"), "")
  assert.equal(url("~/a b#.png", "/h"), "file:///h/a%20b%23.png")
  assert.equal(url("/x/ç.jpg", "/h"), "file:///x/%C3%A7.jpg")
  assert.equal(path("file:///h/a%20b%23.png"), "/h/a b#.png")
})

test("with no choice of the user's, the active theme's own; a choice stays across themes; default clears it", t => {
  const s = setup(t)
  const akane = join(repo, "default/wallpapers/nagi-sun-akane/1920x1080.png")
  const setTheme = id => assert.equal(spawnSync(join(repo, "bin/nagi"), ["theme", "set", id], { encoding: "utf8", env: s.env, cwd: s.dir }).status, 0)
  setTheme("nagi-akane")
  assert.equal(s.theme().stdout, akane + "\n")
  assert.deepEqual(s.list().filter(p => p.default).map(p => p.path), [akane])
  setTheme("nagi-shizuka")
  assert.equal(s.theme().stdout, standard + "\n")
  // the user's own (one of Nagi's, the plain color, a settings.json value): kept by a theme switch
  assert.equal(s.theme(join(repo, "default/wallpapers/nagi-quiet-dusk/1920x1080.png")).status, 0)
  setTheme("nagi-akane")
  assert.equal(s.theme().stdout, join(repo, "default/wallpapers/nagi-quiet-dusk/1920x1080.png") + "\n")
  assert.equal(s.theme("default").status, 0)
  assert.equal(s.json("config/theme.json").wallpaper, undefined)
  assert.equal(s.theme().stdout, akane + "\n")
  writeFileSync(join(s.dir, "config/settings.json"), JSON.stringify({ appearance: { theme: "nagi-akane" }, wallpaper: "" }))
  assert.equal(s.theme().stdout, "\n")
  assert.equal(s.theme("default").status, 0)
  assert.equal(s.json("config/settings.json").wallpaper, undefined)
  assert.equal(s.theme().stdout, akane + "\n")
})
