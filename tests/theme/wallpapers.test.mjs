// Nagi's wallpapers: the renderer (dev/wallpapers.mjs), the PNGs in the repo and the size
// the shell takes for a screen
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { widen, SIZES } from "../../dev/wallpapers.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const dir = join(repo, "default/wallpapers")
const source = name => readFileSync(join(dir, "src", name + ".svg"), "utf8")
const names = readdirSync(join(dir, "src")).map(f => f.replace(/\.(svg|mjs)$/, ""))
const svgNames = readdirSync(join(dir, "src")).filter(f => f.endsWith(".svg")).map(f => f.replace(/\.svg$/, ""))
const { resolve, sized, lockPicture, SIZES: shellSizes } = new Function(readFileSync(join(repo, "shell/wallpaper/js/source.js"), "utf8") + "\nreturn { resolve, sized, lockPicture, SIZES }")()

test("every source has its three PNGs, at their sizes", () => {
  assert.equal(names.length, 16)
  for (const name of names)
    for (const [w, h] of SIZES) {
      const png = readFileSync(join(dir, name, w + "x" + h + ".png"))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w, h], name)
    }
})

test("16:9 is the drawing itself; wider keeps the ratio of the canvas", () => {
  for (const name of svgNames) {
    const concept = name.split("-")[1]
    assert.equal(widen(source(name), concept, 1920, 1080), source(name))
    const wide = widen(source(name), concept, 3440, 1440)
    assert.match(wide, /width="3440" height="1440" viewBox="0 0 2580 1080"/)
    assert.doesNotMatch(wide, /width="1920"/)
  }
})

test("centred pieces move by half the extra width, the others by their share of it", () => {
  const horizon = widen(source("nagi-horizon-ocean"), "horizon", 3440, 1440)
  assert.match(horizon, /<path transform="translate\(330 0\)" d="M750 640/)
  const minimal = widen(source("nagi-minimal-ocean"), "minimal", 3440, 1440)
  assert.match(minimal, /<path transform="translate\(515\.625 0\)"/)
  assert.match(minimal, /transform="translate\(618\.75 0\) translate\(1776 948\)/)
  // inside the emblem's own 200x200 nothing moves
  const emblem = widen(source("nagi-emblem-ocean"), "emblem", 3440, 1440)
  assert.match(emblem, /<rect x="78" y="129"/)
  assert.match(emblem, /transform="translate\(330 0\) translate\(780 330\)/)
})

// the lit pixels' box: round stays round (twice as wide as high for the half sun)
test("ultrawide is not stretched: the sun stays round and centred", t => {
  const tmp = mkdtempSync(join(tmpdir(), "nagi-wallpapers-"))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const svg = widen(source("nagi-minimal-ocean"), "minimal", 3440, 1440).replace(/<g [\s\S]*<\/g>/, "")
    .replace(/<rect(?![^>]*width="2580")[^>]*\/>/g, "").replace(/#(1a1b26|292e42)/g, "#000000").replace("#7dcfff", "#ffffff")
  const png = join(tmp, "sun.png")
  assert.equal(spawnSync("rsvg-convert", ["-o", png], { input: svg }).status, 0)
  const raw = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 24 }).stdout
  let left = 3440, right = 0, top = 1440, bottom = 0
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] < 128) continue
    const x = i % 3440, y = Math.floor(i / 3440)
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  const width = right - left + 1, height = bottom - top + 1
  assert.ok(Math.abs(width - 2 * height) <= 2, width + "x" + height)
  assert.ok(Math.abs((left + right + 1) / 2 / 3440 - 1500 / 1920) < 0.001)
})

test("the shell takes the size of the screen's ratio", () => {
  assert.deepEqual(shellSizes, SIZES)
  const at = size => "/x/default/wallpapers/nagi-horizon-ocean/" + size + ".png"
  const pick = (w, h) => sized(at("1920x1080"), w, h)
  assert.equal(pick(1920, 1080), at("1920x1080"))
  assert.equal(pick(1280, 720), at("1920x1080"))
  assert.equal(pick(2560, 1440), at("2560x1440"))
  assert.equal(pick(3840, 2160), at("2560x1440"))
  assert.equal(pick(1920, 1200), at("2560x1440"))
  assert.equal(pick(3440, 1440), at("3440x1440"))
  assert.equal(pick(2560, 1080), at("3440x1440"))
  assert.equal(sized("/home/u/pics/1920x1080.png", 3440, 1440), "/home/u/pics/1920x1080.png")
  assert.equal(resolve("nagi-horizon-ocean", "/x/default/wallpapers"), at("1920x1080"))
  assert.equal(resolve("", "/x"), "")
  assert.equal(resolve("~/a.png", "/x"), "~/a.png")
})

test("a wallpaper drawn by code (src/<name>.mjs) is the same every time, at any size", async () => {
  const { draw } = await import(join(dir, "src", "nagi-sun-akane.mjs"))
  const { png } = await import(join(repo, "dev/wallpapers.mjs"))
  const a = draw(192, 108), b = draw(192, 108)
  assert.equal(a.length, 192 * 108 * 3)
  assert.ok(a.equals(b), "deterministic")
  // the PNG writer: the signature, IHDR with the size
  const file = png(a, 192, 108)
  assert.deepEqual([...file.subarray(1, 4)], [0x50, 0x4e, 0x47])
  assert.equal(file.readUInt32BE(16), 192)
  assert.equal(file.readUInt32BE(20), 108)
})

test("a wallpaper's variants (the lock screen's and the greeter's sun) are drawn from the same script", async () => {
  const { draw, variants } = await import(join(dir, "src", "nagi-sun-akane.mjs"))
  assert.deepEqual(Object.keys(variants), ["lock/nagi-sun-akane", "greeter/nagi-sun-akane"])
  const desktop = draw(192, 108)
  const seen = []
  for (const name of Object.keys(variants)) {
    const pixels = variants[name](192, 108)
    assert.equal(pixels.length, 192 * 108 * 3)
    assert.ok(pixels.equals(variants[name](192, 108)), name + ": deterministic")
    assert.ok(!pixels.equals(desktop), name + ": not the desktop's picture")
    assert.ok(seen.every(p => !p.equals(pixels)), name + ": not another variant's")
    seen.push(pixels)
    for (const [w, h] of SIZES) {
      const png = readFileSync(join(dir, name, w + "x" + h + ".png"))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w, h])
    }
  }
})

test("the dawn: the same sun in another light, its gradient dithered by one level at most", async () => {
  const akane = await import(join(dir, "src", "nagi-sun-akane.mjs"))
  const dawn = await import(join(dir, "src", "nagi-sun-dawn.mjs"))
  assert.deepEqual(Object.keys(dawn.variants), ["lock/nagi-sun-dawn", "greeter/nagi-sun-dawn"])
  const a = dawn.draw(192, 108)
  assert.ok(a.equals(dawn.draw(192, 108)), "deterministic")
  assert.ok(!a.equals(akane.draw(192, 108)))
  for (const name of Object.keys(dawn.variants)) {
    assert.ok(!dawn.variants[name](192, 108).equals(a), name)
    for (const [w, h] of SIZES) assert.equal(readFileSync(join(dir, name, w + "x" + h + ".png")).readUInt32BE(16), w)
  }
  // a flat light, dithered or not: the two never differ by more than one level
  const flat = Object.fromEntries(["NIGHT", "DUSK", "WATER", "CORE", "RIM", "PEACH", "GOLD", "FRINGE", "GLINT"].map((k, i) => [k, [200.4 + i, 180.6, 160.5]]))
  const plain = akane.draw(192, 108, undefined, { ...flat, dither: false }), dithered = akane.draw(192, 108, undefined, { ...flat, dither: true })
  assert.ok(!plain.equals(dithered))
  assert.ok(plain.every((v, i) => Math.abs(v - dithered[i]) <= 1))
})

test("the shell takes the lock and greeter variants' size for a screen like Nagi's other wallpapers", () => {
  for (const variant of ["lock", "greeter"]) {
    const at = size => "/x/default/wallpapers/" + variant + "/nagi-sun-akane/" + size + ".png"
    assert.equal(sized(at("1920x1080"), 3440, 1440), at("3440x1440"))
    assert.equal(sized(at("1920x1080"), 1280, 720), at("1920x1080"))
  }
})

test("the lock's picture: a user theme's own, then the wallpaper chosen, then Nagi's by name", () => {
  const dir = "/n/default/wallpapers/lock"
  const own = "/home/me/.config/nagi/themes/mine/lock.png", chosen = "/home/me/chosen.png"
  assert.equal(lockPicture(own, true, chosen, dir), own)
  assert.equal(lockPicture(own, true, null, dir), own)
  // Nagi's, by its name or as the shell found it, gives way
  for (const nagis of ["nagi-sun-akane", dir + "/nagi-sun-akane/1920x1080.png"]) {
    assert.equal(lockPicture(nagis, false, chosen, dir), chosen)
    assert.equal(lockPicture(nagis, false, null, dir), dir + "/nagi-sun-akane/1920x1080.png")
  }
  // the plain color chosen: no picture; a theme that draws none: none, whatever was chosen
  assert.equal(lockPicture("nagi-sun-akane", false, "", dir), "")
  assert.equal(lockPicture("", false, chosen, dir), "")
})
