// `nagi-dev wallpapers [--out <dir>]`: Nagi's wallpapers, from default/wallpapers/src/*.svg
// (drawn at 1920x1080) to <dir>/<name>/<width>x<height>.png (default: default/wallpapers,
// versioned), with rsvg-convert. Nothing is stretched: the canvas keeps its 1080 height and
// gets as wide as the ratio asks. What spans the 1920 spans the new width; the rest keeps
// its size and moves by its anchor: the same fraction of the width from the sides.
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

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

function render(src, out) {
  for (const file of fs.readdirSync(src).filter(f => f.endsWith(".svg")).sort()) {
    const name = file.slice(0, -4)
    const svg = fs.readFileSync(path.join(src, file), "utf8")
    fs.mkdirSync(path.join(out, name), { recursive: true })
    for (const [w, h] of SIZES) {
      const png = path.join(out, name, w + "x" + h + ".png")
      const r = spawnSync("rsvg-convert", ["-o", png], { input: widen(svg, name.split("-")[1], w, h), encoding: "utf8" })
      if (r.status !== 0) throw new Error("wallpapers: rsvg-convert: " + (r.error?.message || r.stderr))
    }
    console.log(name)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = fileURLToPath(new URL("..", import.meta.url))
  const args = process.argv.slice(2)
  if (args.length && !(args[0] === "--out" && args[1] && args.length === 2)) {
    console.error("usage: nagi-dev wallpapers [--out <dir>]")
    process.exit(1)
  }
  const dir = path.join(repo, "default/wallpapers")
  render(path.join(dir, "src"), args[1] ? path.resolve(args[1]) : dir)
}
