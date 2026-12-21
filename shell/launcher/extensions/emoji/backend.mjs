#!/usr/bin/env node
// Emoji: a grid of every emoji of Unicode Emoji 18.0 (data.json, built by dev/emoji/build.mjs
// from emoji-test.txt and CLDR 49's English annotations), searched by name and keyword, the
// ones used lately first. ↵ copies the emoji and pastes it into the window the launcher was
// opened over (the Clipboard's way: lib/clipboard.mjs pasteSoon, and its "Close after pasting").
// Env (tests): NAGI_STATE_DIR / NAGI_EMOJI_DIR (the recent ones), NAGI_NOW.
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { request, say } from "../../lib/files.mjs"
import { stateDir } from "../../lib/paths.mjs"
import * as clip from "../../lib/clipboard.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const DATA = JSON.parse(readFileSync(join(here, "data.json"), "utf8"))
const req = request()
const KEEP = 60

// the manifest's filter ids, in the order of DATA.groups
export const FILTERS = ["smileys", "people", "animals", "food", "travel", "activities", "objects", "symbols", "flags"]

const words = s => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const ENTRIES = DATA.emoji.map((e, i) => ({
  i, char: e[0], name: e[1], group: e[2], keywords: e[3], tones: e[4] ? e[4].split(" ") : null,
  nameWords: words(e[1]), kwWords: words(e[3])
}))

// ---- recent ones
function recentFile() {
  const dir = stateDir("emoji", "NAGI_EMOJI_DIR")
  return { dir, file: join(dir, "recent.json") }
}

function readRecent() {
  try {
    const r = JSON.parse(readFileSync(recentFile().file, "utf8"))
    return Array.isArray(r) ? r.filter(c => typeof c === "string").slice(0, KEEP) : []
  } catch {
    return []
  }
}

function remember(char) {
  const { dir, file } = recentFile()
  const list = [char].concat(readRecent().filter(c => c !== char)).slice(0, KEEP)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(file + ".tmp", JSON.stringify(list) + "\n", { mode: 0o600 })
  renameSync(file + ".tmp", file)
}

// ---- search: every word of the query must match; a name's first word beats a later one,
// a word start beats the middle, a keyword comes after the name
function score(e, terms) {
  let total = 0
  for (const t of terms) {
    let best = 0
    e.nameWords.forEach((w, k) => {
      if (w === t) best = Math.max(best, k === 0 ? 100 : 90)
      else if (w.startsWith(t)) best = Math.max(best, k === 0 ? 80 : 70)
    })
    if (best === 0) for (const w of e.kwWords) {
      if (w === t) best = Math.max(best, 50)
      else if (w.startsWith(t)) best = Math.max(best, 40)
    }
    if (best === 0 && t.length >= 3 && e.name.includes(t)) best = 20
    if (best === 0) return 0
    total += best
  }
  // the shorter name first: "cat", "cat face", then "cat with tears of joy"
  return total - e.nameWords.length
}

function tone(pref) {
  const k = DATA.tones.indexOf(pref)
  return k
}

function item(e, toneIndex) {
  const char = toneIndex >= 0 && e.tones ? e.tones[toneIndex] : e.char
  return {
    id: e.char, title: e.name, glyph: char, subtitle: DATA.groups[e.group],
    keywords: e.keywords === "" ? [] : e.keywords.split(", "),
    drag: { text: char },
    actions: [
      { title: "Paste Emoji", type: "backend", id: "paste", icon: "clipboard" },
      { title: "Copy Emoji", type: "backend", id: "copy", key: "ctrl c", icon: "copy" },
      { title: "Copy Name", type: "backend", id: "copy-name", key: "ctrl shift c", icon: "copy" }
    ]
  }
}

function items() {
  const prefs = req.preferences || {}
  const toneIndex = tone(prefs["skin-tone"])
  const limit = Math.max(1, Math.min(2000, Number(req.limit) || 200))
  const filterIndex = FILTERS.indexOf(req.filter)
  let pool = filterIndex >= 0 ? ENTRIES.filter(e => e.group === filterIndex) : ENTRIES
  const q = String(req.query || "").trim().toLowerCase()
  const recent = readRecent()
  const rank = new Map(recent.map((c, k) => [c, k]))
  let list
  if (q === "") {
    const n = Number.isFinite(prefs.recents) ? Math.max(0, Math.min(KEEP, Math.floor(prefs.recents))) : 4
    const first = recent.slice(0, n).map(c => pool.find(e => e.char === c)).filter(Boolean)
    const taken = new Set(first.map(e => e.char))
    list = first.concat(pool.filter(e => !taken.has(e.char)))
  } else {
    const terms = words(q)
    list = pool.map(e => ({ e, s: score(e, terms) })).filter(x => x.s > 0)
      .sort((a, b) => (b.s + (rank.has(b.e.char) ? 15 - Math.min(14, rank.get(b.e.char)) : 0)) -
                      (a.s + (rank.has(a.e.char) ? 15 - Math.min(14, rank.get(a.e.char)) : 0)) || a.e.i - b.e.i)
      .map(x => x.e)
  }
  return { items: list.slice(0, limit).map(e => item(e, toneIndex)), total: list.length }
}

function act() {
  const char = req.item
  const e = ENTRIES.find(x => x.char === char)
  if (!e) return { notice: "Unknown emoji", close: false }
  // the item's id is the plain emoji; the one to put on the clipboard wears the chosen tone
  const toneIndex = tone((req.preferences || {})["skin-tone"])
  const out = toneIndex >= 0 && e.tones ? e.tones[toneIndex] : e.char
  const text = req.action === "copy-name" ? e.name : out
  const r = spawnSync("wl-copy", ["--type", "text/plain;charset=utf-8"], { input: text, stdio: ["pipe", "ignore", "ignore"] })
  if (r.status !== 0) return { notice: "wl-copy failed", close: false }
  remember(e.char)
  if (req.action === "copy") return { notice: "Copied " + out, close: false }
  if (req.action === "copy-name") return { notice: "Copied “" + e.name + "”", close: false }
  if (req.action === "paste") {
    const close = clip.preferences().closeOnPaste !== false
    clip.pasteSoon(false, close ? 150 : 30)
    return close ? { notice: "Pasted" } : { notice: "Pasted", close: false }
  }
  return { notice: "Unknown action", close: false }
}

if (import.meta.url === "file://" + process.argv[1]) {
  try {
    say(req.context === "action" ? act() : items())
  } catch (err) {
    console.error(String(err && err.stack || err))
    process.exit(1)
  }
}
