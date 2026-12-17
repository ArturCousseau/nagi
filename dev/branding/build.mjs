#!/usr/bin/env node
// Builds branding/wordmark.svg (text converted to outlines) and branding/ascii.txt.
// The other branding files are plain SVG written by hand from docs/agents/branding.md.
//   node dev/branding/build.mjs <TitanOne-Regular.ttf> <dir with node_modules/opentype.js>
// Titan One is OFL (THIRD_PARTY.md); the font is not kept in the repo, only its outlines are.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { spawnSync } from "node:child_process"

const [fontFile, libDir] = process.argv.slice(2)
if (!fontFile || !libDir) {
  console.error("usage: build.mjs <TitanOne-Regular.ttf> <dir with node_modules/opentype.js>")
  process.exit(2)
}
const opentype = createRequire(path.join(path.resolve(libDir), "x.js"))("opentype.js")
const out = path.resolve(import.meta.dirname, "../../branding")

// ── wordmark: badge retro V3 (640 × 640) ────────────────────────────────
const BG = "#16161e", INK = "#c0caf5", SUN = "#db4b4b"
const font = opentype.parse(fs.readFileSync(fontFile).buffer.slice(0))
const size = 184
const width = font.getAdvanceWidth("nagi", size)
const textPath = font.getPath("nagi", 320 - width / 2, 362, size).toPathData(2)
const line = (y, half, w) => `<line x1="${320 - half}" y1="${y}" x2="${320 + half}" y2="${y}" stroke-width="${w}"/>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width="640" height="640">
<!-- SPDX-FileCopyrightText: 2026 Artur Cousseau | SPDX-License-Identifier: CC-BY-SA-4.0 -->
  <title>nagi</title>
  <defs>
    <clipPath id="above-horizon"><rect x="0" y="0" width="640" height="336"/></clipPath>
    <filter id="worn" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 5.4" result="mask"/>
      <feComposite in="SourceGraphic" in2="mask" operator="in"/>
    </filter>
  </defs>
  <rect width="640" height="640" fill="${BG}"/>
  <g filter="url(#worn)">
    <circle cx="320" cy="290" r="180" fill="${SUN}" clip-path="url(#above-horizon)"/>
    <g stroke="${INK}" stroke-linecap="round" fill="none">
      ${line(336, 230, 7)}
      ${line(378, 190, 5)}
      ${line(410, 150, 5)}
      ${line(438, 110, 5)}
      ${line(462, 70, 5)}
    </g>
    <g stroke="${SUN}" stroke-linecap="round" fill="none">
      ${line(394, 60, 5)}
      ${line(424, 42, 5)}
      ${line(450, 26, 5)}
    </g>
    <path d="${textPath}" fill="${INK}" stroke="${BG}" stroke-width="16" stroke-linejoin="round" paint-order="stroke"/>
  </g>
</svg>
`
fs.writeFileSync(path.join(out, "wordmark.svg"), svg)

// ── ascii: the symbol as half blocks, from a 48 px render ───────────────
const css = path.join(os.tmpdir(), "nagi-symbol-" + process.pid + ".css")
fs.writeFileSync(css, "svg { color: #000 }")
const png = spawnSync("rsvg-convert", ["-w", "48", "-h", "48", "--stylesheet", css, path.join(out, "symbol.svg")])
fs.rmSync(css)
if (png.status !== 0) throw new Error("rsvg-convert: " + png.stderr)
const pbm = spawnSync("magick", ["png:-", "-background", "white", "-alpha", "remove", "-threshold", "50%", "-depth", "8", "gray:-"], { input: png.stdout })
const px = pbm.stdout
const on = (x, y) => px[y * 48 + x] < 128
let art = ""
for (let y = 0; y < 48; y += 2) {
  let row = ""
  for (let x = 0; x < 48; x++) row += on(x, y) ? (on(x, y + 1) ? "█" : "▀") : on(x, y + 1) ? "▄" : " "
  art += row.replace(/\s+$/, "") + "\n"
}
fs.writeFileSync(path.join(out, "ascii.txt"), art)
