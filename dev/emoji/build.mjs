#!/usr/bin/env node
// Builds shell/launcher/extensions/emoji/data.json from two Unicode files (not kept in the repo):
//   emoji-test.txt   https://www.unicode.org/Public/emoji/latest/emoji-test.txt  (Emoji 18.0)
//   en.xml           https://github.com/unicode-org/cldr  common/annotations/en.xml  (tag release-49)
// usage: node dev/emoji/build.mjs <emoji-test.txt> <en.xml>
// Licence: Unicode License v3 (shell/launcher/extensions/emoji/LICENSE-unicode.txt), THIRD_PARTY.md.
// Output: { version, cldr, groups: [name], tones: ["light", …], emoji: [[char, name, group, keywords, tones]] }
// `tones`: the five single-tone variants of that emoji, space separated, "" when it has none.
import { readFileSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const [testFile, xmlFile] = process.argv.slice(2)
if (!testFile || !xmlFile) {
  console.error("usage: node dev/emoji/build.mjs <emoji-test.txt> <en.xml>")
  process.exit(2)
}
const out = join(dirname(fileURLToPath(import.meta.url)), "../../shell/launcher/extensions/emoji/data.json")

const test = readFileSync(testFile, "utf8")
const xml = readFileSync(xmlFile, "utf8")
const version = (test.match(/# Version: (\S+)/) || [])[1]
const date = (test.match(/# Date: (\d{4}-\d\d-\d\d)/) || [])[1]
const sha = createHash("sha256").update(test).digest("hex").slice(0, 12)

// CLDR: cp (U+FE0F removed) → keywords, tts name
const clean = s => s.replace(/\uFE0F/g, "")
const keywords = new Map()
const unescape = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
for (const m of xml.matchAll(/<annotation cp="([^"]+)"( type="tts")?>([^<]*)<\/annotation>/g)) {
  if (m[2]) continue
  keywords.set(clean(m[1]), unescape(m[3]).split("|").map(s => s.trim()).filter(Boolean))
}

const TONES = ["light", "medium-light", "medium", "medium-dark", "dark"]
const groups = []
const emoji = []
let group = -1
const variants = new Map()  // base char → [5 tones]
const lines = test.split("\n")
for (const line of lines) {
  const g = line.match(/^# group: (.+)$/)
  if (g) {
    if (g[1] === "Component") { group = -2; continue }
    groups.push(g[1])
    group = groups.length - 1
    continue
  }
  if (group < 0 || line.startsWith("#") || !line.includes(";")) continue
  const m = line.match(/^([0-9A-F ]+?)\s*;\s*(fully-qualified)\s*# (\S+) E[\d.]+ (.+)$/)
  if (!m) continue
  const char = String.fromCodePoint(...m[1].trim().split(/\s+/).map(h => parseInt(h, 16)))
  const t = m[4].match(/^(.*): ([a-z-]+) skin tone$/)
  if (t && TONES.includes(t[2])) {
    // a single-tone variant of `base name`: kept with its base, not as an emoji of its own
    const key = t[1]
    if (!variants.has(key)) variants.set(key, new Array(5).fill(""))
    variants.get(key)[TONES.indexOf(t[2])] = char
    continue
  }
  if (/skin tone/.test(m[4])) continue  // two tones (people holding hands): left out
  emoji.push({ char, name: m[4], group })
}

const rows = emoji.map(e => {
  const v = variants.get(e.name)
  const kw = keywords.get(clean(e.char)) || []
  const have = new Set(e.name.toLowerCase().split(/[^a-z0-9]+/))
  return [e.char, e.name, e.group, kw.filter(k => !have.has(k.toLowerCase())).join(", "), v && v.every(Boolean) ? v.join(" ") : ""]
})
writeFileSync(out, JSON.stringify({ version, date, cldr: "release-49", source: "emoji-test.txt sha256 " + sha + "…", groups, tones: TONES, emoji: rows }) + "\n")
console.log(`wrote ${out}: ${rows.length} emoji, ${groups.length} groups, ${rows.filter(r => r[4]).length} with skin tones, Emoji ${version}`)
