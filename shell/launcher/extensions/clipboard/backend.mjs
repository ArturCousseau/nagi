#!/usr/bin/env node
// Clipboard: the history cliphist keeps (fed by nagi-clipboard.service), newest first, with
// the entry beside the list. lib/clipboard.mjs is what it shares with `nagi clipboard store`.
// The request is the format's one JSON argument.
import { existsSync, readdirSync, writeFileSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { execFile } from "node:child_process"
import { request, say, now, sizeText, fullDate, hhmm } from "../../lib/files.mjs"
import * as clip from "../../lib/clipboard.mjs"

const req = request()
const given = req.preferences || {}
const prefs = Object.assign(clip.preferences(), given["close-on-paste"] !== undefined ? { closeOnPaste: given["close-on-paste"] } : {},
  given.keep !== undefined ? { keep: given.keep } : {}, given.images !== undefined ? { images: given.images } : {})
const BINARY_NOTE = /^\[\[ binary data ([\d.,]+) (\S+) (\w+) (\d+)x(\d+) \]\]$/

// ---- reading
function decodeAsync(id) {
  return new Promise(resolve =>
    execFile("cliphist", ["-db-path", join(clip.dbDir(), "db"), "decode", id], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
      (err, out) => resolve(err ? null : out)))
}

async function pool(entries, fn, parallel = 8) {
  const out = new Array(entries.length)
  let next = 0
  async function worker() {
    for (let i = next++; i < entries.length; i = next++) out[i] = await fn(entries[i])
  }
  await Promise.all(Array.from({ length: Math.min(parallel, entries.length) }, worker))
  return out
}

function cachedImage(id) {
  try {
    const f = readdirSync(clip.cacheDir()).find(n => n.startsWith(id + "."))
    return f ? join(clip.cacheDir(), f) : ""
  } catch {
    return ""
  }
}

// "com.mitchellh.ghostty" → "Ghostty"; "firefox" → "Firefox"
function appName(cls) {
  const last = String(cls || "").split(".").filter(Boolean).pop() || ""
  return last === "" ? "" : last.charAt(0).toUpperCase() + last.slice(1)
}

function section(at, today) {
  if (!at) return "Earlier"
  const day = ms => new Date(new Date(ms).getFullYear(), new Date(ms).getMonth(), new Date(ms).getDate()).getTime()
  const days = Math.round((day(today) - day(at)) / 86400000)
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : days < 31 ? "This month" : "Older"
}

function oneLine(text, max = 100) {
  const t = text.replace(/\s+/g, " ").trim()
  return t.length > max ? t.slice(0, max - 1) + "…" : t
}

function build(entry, info, bytes, meta, at) {
  const m = meta.get(entry.id)
  const app = m ? appName(m.app) : ""
  const copied = m ? fullDate(m.at, at) : ""
  const rows = (kind, extra) => [].concat(app ? [{ label: "Source", value: app }] : [], [{ label: "Type", value: kind }], extra,
    copied ? [{ label: "Copied", value: copied }] : [])
  const base = { id: entry.id, section: section(m ? m.at : 0, at), accessories: [] }
  const ICONS = { paste: "clipboard", copy: "copy", "paste-terminal": "terminal", delete: "trash", wipe: "trash" }
  const act = (title, id, key, extra) => Object.assign({ title, type: "backend", id, key, icon: ICONS[id] }, extra || {})
  const common = [
    act("Paste", "paste"),
    act("Copy", "copy", "ctrl c"),
    act("Paste in Terminal", "paste-terminal", "ctrl shift return"),
    act("Delete Entry", "delete", "ctrl x"),
    act("Delete All Entries", "wipe", "ctrl shift x",
      { confirm: { title: "Clear the clipboard history?", detail: "Every entry is deleted. This can't be undone.", button: "Delete All" } })
  ]
  if (info.kind === "image") {
    const file = bytes ? clip.imageFile(entry.id, bytes) : cachedImage(entry.id)
    const dims = info.width ? info.width + "×" + info.height : ""
    return Object.assign(base, {
      title: "Image" + (dims ? " (" + dims + ")" : ""), icon: "image", keywords: ["image", "picture", info.type],
      actions: common,
      drag: file && info.type === "png" ? { image: file } : file ? { file } : undefined,
      detail: { image: file || undefined, metadata: rows("Image (" + info.type.toUpperCase() + ")",
        [].concat(dims ? [{ label: "Dimensions", value: dims }] : [], info.sizeText || info.size ? [{ label: "Size", value: info.sizeText || sizeText(info.size) }] : [])) }
    })
  }
  if (info.kind === "files") {
    const first = info.paths[0]
    const name = first.split("/").filter(Boolean).pop() || first
    return Object.assign(base, {
      title: name + (info.paths.length > 1 ? " and " + (info.paths.length - 1) + " more" : ""), icon: "file",
      keywords: ["file", "files"].concat(info.paths), actions: common,
      drag: existsSync(first) ? { file: first } : undefined,
      detail: { text: info.paths.join("\n"), mono: true,
        metadata: rows(info.paths.length > 1 ? "Files" : "File", [{ label: "Items", value: String(info.paths.length) }]) }
    })
  }
  const text = info.text.replace(/\r?\n$/, "")
  const link = info.kind === "link"
  const lines = text.split(/\r?\n/).length
  return Object.assign(base, {
    title: link ? oneLine(text.trim().replace(/^https?:\/\//, "").replace(/\/$/, "")) : oneLine(text),
    icon: link ? "link" : "type", keywords: link ? ["link", "url"] : [], actions: common, drag: { text },
    detail: { text: text.length > 6000 ? text.slice(0, 6000) + "…" : text, mono: !link,
      metadata: rows(link ? "Link" : "Text", [{ label: "Characters", value: String(text.length) }].concat(lines > 1 ? [{ label: "Lines", value: String(lines) }] : [])) }
  })
}

async function items() {
  if (!clip.available()) {
    return { error: "cliphist is not installed. In a terminal: sudo pacman -S --needed cliphist" }
  }
  const at = now()
  const limit = Number.isInteger(req.limit) ? req.limit : 200
  const filter = req.filter || "all"
  const words = String(req.query || "").toLowerCase().split(/\s+/).filter(Boolean)
  const all = clip.list(160)
  clip.pruneMeta(all.map(e => e.id))
  clip.pruneCache(all.map(e => e.id))
  const meta = clip.readMeta()
  // images are told apart by cliphist's own preview, the rest from the content: only what
  // may be shown (the page) or has to be searched is decoded
  const isImage = e => BINARY_NOTE.test(e.preview)
  let pool_ = all
  if (filter === "images") pool_ = all.filter(isImage)
  else if (filter !== "all") pool_ = all.filter(e => !isImage(e))
  if (words.length) pool_ = pool_.filter(e => !isImage(e) || "image picture".includes(words[0]) || words.every(w => ("image " + e.preview).toLowerCase().includes(w)))
  const searching = words.length > 0 || filter !== "all"
  const scan = searching ? pool_.slice(0, 2000) : pool_.slice(0, limit)
  const decoded = await pool(scan, async e => {
    if (isImage(e)) {
      const hit = cachedImage(e.id)
      return hit ? { bytes: null, cached: hit } : { bytes: await decodeAsync(e.id) }
    }
    return { bytes: await decodeAsync(e.id) }
  })
  const out = []
  scan.forEach((e, i) => {
    const d = decoded[i]
    if (!d || (!d.bytes && !d.cached)) return
    const info = clip.classify(e.preview, d.bytes)
    if (info.kind === "image" && !info.width) {
      const m = BINARY_NOTE.exec(e.preview)
      if (m) Object.assign(info, { width: Number(m[4]), height: Number(m[5]), sizeText: m[1] + " " + m[2] })
    }
    if (filter === "text" && info.kind !== "text") return
    if (filter === "links" && info.kind !== "link") return
    if (filter === "files" && info.kind !== "files") return
    if (filter === "images" && info.kind !== "image") return
    if (words.length && info.kind !== "image") {
      const hay = (info.kind === "files" ? info.paths.join(" ") : info.text).toLowerCase()
      if (!words.every(w => hay.includes(w))) return
    }
    out.push(build(e, info, d.bytes, meta, at))
  })
  const page = out.slice(0, limit)
  return { items: page, total: out.length, watch: clip.dbDir() }
}

// ---- actions
async function entryBytes(id) {
  const bytes = await decodeAsync(id)
  if (!bytes) return null
  const preview = clip.list(160).find(e => e.id === id)
  return { bytes, info: clip.classify(preview ? preview.preview : "", bytes) }
}

async function act() {
  const id = String(req.item || "")
  const action = String(req.action || "")
  if (action === "wipe") {
    return clip.wipe() ? { notice: "Clipboard history cleared", close: false } : { notice: "Could not clear the history", close: false }
  }
  if (!/^\d+$/.test(id)) return { notice: "No entry", close: false }
  if (action === "delete") {
    const e = await entryBytes(id)
    const meta = clip.readMeta().get(id)
    if (!clip.remove(id)) return { notice: "Could not delete it", close: false }
    clip.ensureDir(clip.cacheDir())
    if (e) writeFileSync(join(clip.cacheDir(), "undo-" + id), e.bytes, { mode: 0o600 })
    if (meta) writeFileSync(join(clip.cacheDir(), "undo-" + id + ".meta"), meta.at + "\t" + meta.app, { mode: 0o600 })
    return { notice: "Entry deleted · Undo", close: false, undo: { id: "undo-delete", item: id } }
  }
  if (action === "undo-delete") {
    const file = join(clip.cacheDir(), "undo-" + id)
    if (!existsSync(file)) return { notice: "Nothing to undo", close: false }
    const bytes = readFileSync(file)
    if (clip.store(bytes, prefs.keep).status === 0) {
      const top = clip.list(10)[0]
      let m = { at: now(), app: "" }
      try {
        const [at, app] = readFileSync(file + ".meta", "utf8").split("\t")
        m = { at: Number(at), app: app || "" }
      } catch { /* no date kept */ }
      if (top) clip.remember(top.id, m.at, m.app)
    }
    rmSync(file, { force: true })
    rmSync(file + ".meta", { force: true })
    return { notice: "Entry restored", close: false }
  }
  const e = await entryBytes(id)
  if (!e) return { notice: "That entry is gone", close: false }
  if (!clip.copyEntry(e.info, e.bytes)) return { notice: "wl-copy failed", close: false }
  if (action === "copy") return { notice: "Copied", close: false }
  if (action === "paste" || action === "paste-terminal") {
    const close = prefs.closeOnPaste !== false
    clip.pasteSoon(action === "paste-terminal", close ? 150 : 30)
    return close ? { notice: "Pasted" } : { notice: "Pasted", close: false }
  }
  return { notice: "Unknown action", close: false }
}

try {
  if (req.context === "action") say(await act())
  else say(await items())
} catch (err) {
  console.error(String(err && err.stack || err))
  process.exit(1)
}
