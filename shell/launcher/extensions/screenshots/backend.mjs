#!/usr/bin/env node
// Screenshots: the pictures in the folder Nagi's capture saves to (read from the capture's
// own config: `nagi capture config get folder`), newest first, as tiles. It answers with the list at
// once: the launcher makes the thumbnails (`thumbnails` in the manifest); the ones there are
// already go along. The request is the format's one JSON argument.
import { request, say, capturesDir, listFolder, dayLabel, ensureInside,
         copyImage, trash, restore, now } from "../../lib/files.mjs"
import * as thumbs from "../../lib/thumbs.mjs"

const req = request()
const IMAGE = /\.(png|jpe?g|webp)$/i

function items() {
  const dir = capturesDir()
  if (dir === "") return { error: "can't find the captures folder" }
  const files = listFolder(dir, n => IMAGE.test(n))
  if (files === null) return { items: [], total: 0, watch: "" }
  const words = String(req.query || "").toLowerCase().split(/\s+/).filter(Boolean)
  const at = now()
  const matches = files.filter(f => {
    if (!words.length) return true
    const hay = (f.name + " " + dayLabel(f.mtime, at) + " " + new Date(f.mtime).toISOString().slice(0, 16)).toLowerCase()
    return words.every(w => hay.includes(w))
  })
  const limit = Number.isInteger(req.limit) ? req.limit : 200
  const page = matches.slice(0, limit)
  const store = req.tile && req.tile.store ? thumbs.peek(req.tile.store) : { box: null }
  return {
    total: matches.length,
    watch: dir,
    items: page.map(f => ({
      id: f.path,
      title: dayLabel(f.mtime, at),
      subtitle: f.name,
      icon: "image",
      keywords: [f.name],
      image: f.path,
      thumb: thumbs.ready(store, f) || undefined,
      drag: /\.png$/i.test(f.name) ? { image: f.path } : { file: f.path },
      actions: [
        { title: "Copy to Clipboard", type: "backend", id: "copy-image", key: "ctrl c", icon: "copy" },
        { title: "Open", type: "run", argv: ["nagi", "open", f.path], key: "ctrl o" },
        { title: "Edit", type: "run", argv: ["nagi", "capture", "edit", f.path], key: "ctrl e", icon: "pencil" },
        { title: "Show in Folder", type: "run", argv: ["nagi", "open", "--folder", f.path], key: "ctrl return", icon: "folder" },
        { title: "Move to Trash", type: "backend", id: "trash", key: "ctrl x", icon: "trash" }
      ]
    }))
  }
}

function action() {
  const dir = capturesDir()
  const path = String(req.item || "")
  if (req.action === "restore") {
    const e = restore(path)
    return { notice: e === "" ? "Restored" : e, close: false }
  }
  if (dir === "" || !ensureInside(dir, path)) return { notice: "That picture is gone", close: false }
  if (req.action === "copy-image") return copyImage(path) ? {} : { notice: "Could not copy (is wl-copy installed?)", close: false }
  if (req.action === "trash") {
    const e = trash(path)
    return e === "" ? { notice: "Moved to trash · Undo", close: false, undo: { id: "restore", item: path } } : { notice: e, close: false }
  }
  return { notice: "Unknown action", close: false }
}

if (req.context === "action") say(action())
else say(items())
