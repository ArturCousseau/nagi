#!/usr/bin/env node
// Runs one function of shell/services/js/capture.js for bin/nagi:
//   nagi-capture.mjs <function> '<json array of its arguments>'   → its result, as JSON
//   nagi-capture.mjs crop <frames dir> <"X,Y WxH" | monitor> <out.png>
//     a rectangle (or a whole monitor) out of the frozen frames (`nagi capture _freeze`:
//     frames.json and one PPM per monitor)
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { deflateSync, crc32 } from "node:zlib"
import vm from "node:vm"

const ctx = vm.createContext({})
vm.runInContext(readFileSync(new URL("../shell/services/js/capture.js", import.meta.url), "utf8"), ctx)

function die(message) {
  console.error("nagi-capture: " + message)
  process.exit(1)
}

// a binary PPM (P6, 8 bit), as grim -t ppm writes it
function readPpm(file) {
  const b = readFileSync(file)
  const head = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(b.subarray(0, 64).toString("latin1"))
  if (!head) die("not a PPM frame: " + file)
  const w = Number(head[1]), h = Number(head[2]), data = b.subarray(head[0].length)
  if (data.length < w * h * 3) die("short frame: " + file)
  return { w, h, data }
}

function png(w, h, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  const rows = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) rgb.copy(rows, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(rows, { level: 6 })), chunk("IEND", Buffer.alloc(0))])
}

function crop([dir, what, out]) {
  const meta = JSON.parse(readFileSync(join(dir, "frames.json"), "utf8"))
  const images = {}
  const frames = meta.frames.map(f => {
    images[f.name] = readPpm(join(dir, f.name + ".ppm"))
    return { ...f, pw: images[f.name].w, ph: images[f.name].h }
  })
  const whole = frames.find(f => f.name === what)
  const plan = ctx.cropPlan(whole ? [whole] : frames, whole ? ctx.formatGeometry(whole) : what)
  if (plan.error) die(plan.error)
  // a whole monitor: its frame as it is
  const w = whole ? whole.pw : plan.w, h = whole ? whole.ph : plan.h
  const rgb = Buffer.alloc(w * h * 3)
  for (const p of plan.pieces) {
    const img = images[p.name]
    const at = (v, max) => Math.max(0, Math.min(max - 1, Math.floor(v)))
    for (let y = 0; y < p.dh && p.dy + y < h; y++) {
      const sy = at(p.sy + (y + 0.5) * p.step, img.h)
      for (let x = 0; x < p.dw && p.dx + x < w; x++) {
        const from = (sy * img.w + at(p.sx + (x + 0.5) * p.step, img.w)) * 3
        img.data.copy(rgb, ((p.dy + y) * w + p.dx + x) * 3, from, from + 3)
      }
    }
  }
  writeFileSync(out, png(w, h, rgb))
  process.stdout.write(w + " × " + h + "\n")
}

const [name, ...rest] = process.argv.slice(2)
if (name === "crop") crop(rest)
else {
  if (typeof ctx[name] !== "function") die("no function '" + name + "'")
  process.stdout.write(JSON.stringify(ctx[name](...JSON.parse(rest[0] || "[]"))) + "\n")
}
