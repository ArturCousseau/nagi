// branding/ (docs/agents/branding.md): the files the spec lists, the symbol's single source
// (NagiSymbol.qml draws the same paths), the wordmark's text as outlines, no stray literals.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs"

const repo = new URL("../../", import.meta.url)
const read = rel => readFileSync(new URL(rel, repo), "utf8")
const pathsOf = text => [...text.matchAll(/\bd="([^"]+)"|path:\s*"([^"]+)"/g)].map(m => m[1] || m[2])

test("the files of the spec are there", () => {
  const files = ["symbol.svg", "emblem.svg", "emblem-light.svg", "wordmark.svg", "wordmark.png", "ascii.txt", "logo.txt", "README.md", "LICENSE",
    ...[16, 24, 32, 48, 64, 128, 256, 512].map(n => `symbol-${n}.png`)]
  for (const f of files) assert.ok(existsSync(new URL("branding/" + f, repo)) && statSync(new URL("branding/" + f, repo)).size > 0, f)
})

test("the terminal's logo: 9 lines of 40 columns at most, blocks only, in the release; one copy of it", () => {
  const lines = read("branding/logo.txt").split("\n")
  assert.equal(lines.pop(), "")
  assert.equal(lines.length, 9)
  assert.equal(Math.max(...lines.map(l => l.length)), 40)
  assert.match(lines.join(""), /^[█▀▄ ]+$/)
  // the dot of the i: what the screens draw in red
  assert.deepEqual(lines.slice(0, 2).map(l => l.trim()), ["████", "▀▀▀▀"])
  assert.match(read("dev/release/files.txt"), /^branding\/logo\.txt$/m)
  for (const f of ["install/screen.sh", "install.sh", "bin/nagi-ui.sh", "bin/nagi-steps.mjs"]) assert.doesNotMatch(read(f), /▄██|██▄/, f)
})

test("the symbol: currentColor, stroke 4, no fill; NagiSymbol.qml has the same paths", () => {
  const svg = read("branding/symbol.svg")
  assert.match(svg, /stroke="currentColor"/)
  assert.match(svg, /stroke-width="4"/)
  assert.match(svg, /stroke-linecap="square"/)
  assert.match(svg, /stroke-linejoin="miter"/)
  assert.match(svg, /fill="none"/)
  const qml = read("shell/components/NagiSymbol.qml")
  assert.deepEqual(pathsOf(qml), pathsOf(svg))
  assert.match(qml, /Theme\.color\.fg/)
  assert.doesNotMatch(qml, /#[0-9a-fA-F]{6}/)
})

test("the emblems: ocean palette, light palette", () => {
  const dark = read("branding/emblem.svg"), light = read("branding/emblem-light.svg")
  for (const c of ["#b4f9f8", "#7dcfff", "#7aa2f7", "#3d59a1", "#394b70"]) assert.ok(dark.includes(c), c)
  for (const c of ["#7dcfff", "#2ac3de", "#2e7de9", "#3d59a1", "#283457"]) assert.ok(light.includes(c), c)
  assert.equal(pathsOf(dark)[0], pathsOf(light)[0])
})

test("the wordmark: text is outlines (no <text>, no font name), sun #db4b4b, the worn filter", () => {
  const svg = read("branding/wordmark.svg")
  assert.doesNotMatch(svg, /<text|font-family|Titan/)
  assert.match(svg, /#db4b4b/)
  assert.match(svg, /feTurbulence[^>]*baseFrequency="0\.85"[^>]*numOctaves="2"[^>]*seed="7"/)
  assert.match(svg, /values="[^"]*-9 5\.4"/)
})

test("the brand art is CC BY-SA 4.0, the code MIT", () => {
  for (const f of ["branding/LICENSE", "default/wallpapers/LICENSE"])
    assert.match(read(f), /SPDX-License-Identifier: CC-BY-SA-4\.0/, f)
  assert.match(read("LICENSE"), /^MIT License/)
  const svgs = ["branding/", "default/wallpapers/src/"].flatMap(d =>
    readdirSync(new URL(d, repo)).filter(f => f.endsWith(".svg")).map(f => d + f))
  for (const f of svgs) assert.match(read(f), /SPDX-License-Identifier: CC-BY-SA-4\.0/, f)
})

test("the bar and About use the symbol, the greeter the emblem file", () => {
  assert.match(read("applets/system/Widget.qml"), /NagiSymbol/)
  assert.match(read("shell/settings/AboutView.qml"), /NagiSymbol/)
  assert.match(read("shell/greeter/GreeterEmblem.qml"), /branding\/" \+ \(Theme\.scheme === "light" \? "emblem-light\.svg" : "emblem\.svg"\)/)
  assert.match(read("install/greeter-files.sh"), /branding/)
})
