// `nagi-dev wallpapers [--out <dir>] [<name>…]`: Nagi's wallpapers, from default/wallpapers/src/*.svg
// (drawn at 1920x1080) to <dir>/<name>/<width>x<height>.png (default: default/wallpapers,
// versioned), with rsvg-convert. A src/<name>.mjs is drawn by code instead (its draw(width,
// height) gives the RGB pixels, already as wide as the ratio asks): PNG written here, zlib.
// Names given: only those. Nothing is stretched: the canvas keeps its 1080 height and
// gets as wide as the ratio asks. What spans the 1920 spans the new width; the rest keeps
// its size and moves by its anchor: the same fraction of the width from the sides.
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"
import { spawnSync } from "node:child_process"
import { fileURLToPath, pathToFileURL } from "node:url"

export const SIZES = [[1920, 1080], [2560, 1440], [3440, 1440]]

// the centre (x, in the 1920) of what an element belongs to, by concept: centred ones all
// at 960; minimal has the sun and the symbol in the corner; quiet the faint emblem
const ANCHORS = {
  emblem: () => 960,
  horizon: () => 960,
  minimal: x => x < 1650 ? 1500 : 1800,
  quiet: () => 1528
}

const attr = (tag, name) => tag.match(new RegExp("\\s" + name + '="([^"]*)"'))?.[1]

// where the element starts: x, a path's first point, or a group's translation
function startX(name, tag) {
  if (name === "rect") return Number(attr(tag, "x") ?? 0)
  if (name === "path") return Number(attr(tag, "d").match(/^M\s*([\d.]+)/)[1])
  return Number(attr(tag, "transform").match(/^translate\(([\d.]+)/)[1])
}

export function widen(svg, concept, width, height) {
  const anchor = ANCHORS[concept]
  if (!anchor) throw new Error("wallpapers: no anchor for the concept " + concept)
  const canvas = width * 1080 / height
  const k = canvas / 1920
  const num = n => String(Math.round(n * 1000) / 1000)
  // one entry per open element: are its children in the 1920's own coordinates?
  const open = []
  return svg.replace(/<(\/?)([\w]+)([^>]*?)(\/?)>/g, (tag, close, name, rest, self) => {
    if (close) { open.pop(); return tag }
    if (name === "svg") {
      open.push(true)
      return tag.replace(/\swidth="1920"/, ' width="' + width + '"').replace(/\sheight="1080"/, ' height="' + height + '"')
        .replace('viewBox="0 0 1920 1080"', 'viewBox="0 0 ' + num(canvas) + ' 1080"')
    }
    const ours = open[open.length - 1]
    const full = attr(tag, "width") === "1920"
    const moved = attr(tag, "transform") !== undefined
    // a group with its own transform, a small mask or a pattern: coordinates of their own
    const inside = ours && !(name === "g" && moved) && name !== "pattern" && !(name === "mask" && !full)
    if (!self) open.push(inside)
    if (!ours) return tag
    if (full) return tag.replace(/\swidth="1920"/, ' width="' + num(canvas) + '"')
    if (!(name === "rect" || name === "path" || (name === "g" && moved)) || k === 1) return tag
    const shift = "translate(" + num((k - 1) * anchor(startX(name, tag))) + " 0)"
    return moved ? tag.replace('transform="', 'transform="' + shift + " ")
      : tag.replace("<" + name, "<" + name + ' transform="' + shift + '"')
  })
}

// a PNG (8-bit RGB, no interlace) of `rgb`, width × height × 3 bytes
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, "ascii")
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}
export function png(rgb, width, height) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  // each row: filter 1 (sub), so flat runs of the sky compress to almost nothing
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    const o = y * (width * 3 + 1), r = y * width * 3
    raw[o] = 1
    for (let i = 0; i < width * 3; i++) raw[o + 1 + i] = (rgb[r + i] - (i >= 3 ? rgb[r + i - 3] : 0)) & 0xff
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))])
}

// the sources: <name>.svg or <name>.mjs
export const sources = src => fs.readdirSync(src).filter(f => /\.(svg|mjs)$/.test(f)).sort()

async function render(src, out, only) {
  for (const file of sources(src)) {
    const name = file.replace(/\.(svg|mjs)$/, "")
    if (only.length && !only.includes(name)) continue
    fs.mkdirSync(path.join(out, name), { recursive: true })
    const code = file.endsWith(".mjs") ? await import(pathToFileURL(path.join(src, file)).href) : null
    const svg = code ? "" : fs.readFileSync(path.join(src, file), "utf8")
    for (const [w, h] of SIZES) {
      const target = path.join(out, name, w + "x" + h + ".png")
      if (code) {
        fs.writeFileSync(target, png(code.draw(w, h), w, h))
        continue
      }
      const r = spawnSync("rsvg-convert", ["-o", target], { input: widen(svg, name.split("-")[1], w, h), encoding: "utf8" })
      if (r.status !== 0) throw new Error("wallpapers: rsvg-convert: " + (r.error?.message || r.stderr))
    }
    console.log(name)
    // pictures of the same art (lock/<name>: the lock screen's)
    for (const [variant, drawVariant] of Object.entries(code?.variants || {})) {
      fs.mkdirSync(path.join(out, variant), { recursive: true })
      for (const [w, h] of SIZES) fs.writeFileSync(path.join(out, variant, w + "x" + h + ".png"), png(drawVariant(w, h), w, h))
      console.log(variant)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = fileURLToPath(new URL("..", import.meta.url))
  const args = process.argv.slice(2)
  let out = null
  if (args[0] === "--out") {
    if (!args[1]) {
      console.error("usage: nagi-dev wallpapers [--out <dir>] [<name>…]")
      process.exit(1)
    }
    out = path.resolve(args[1])
    args.splice(0, 2)
  }
  const dir = path.join(repo, "default/wallpapers")
  await render(path.join(dir, "src"), out || dir, args)
}
