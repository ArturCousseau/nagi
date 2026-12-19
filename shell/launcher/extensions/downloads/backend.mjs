#!/usr/bin/env node
// Downloads: the files of the downloads folder (XDG, or the `folder` preference), newest
// first. The request is the format's one JSON argument (docs/agents/launcher-extensions.md).
import { request, say, downloadsDir, listFolder, mimeOf, typeName, iconFor, sizeText, ago, bucket,
         fullDate, tilde, ensureInside, copyFile, trash, restore, now } from "../../lib/files.mjs"

const req = request()
const dir = downloadsDir(req.preferences && req.preferences.folder)

const DOCS = /^(application\/(pdf|msword|rtf|epub\+zip|json|xml|x-latex|vnd\.(ms-|openxmlformats|oasis))|text\/)/
const ARCHIVES = /^application\/(zip|gzip|x-(tar|compressed-tar|7z-compressed|rar|xz|bzip2|bzip-compressed-tar|xz-compressed-tar|zstd-compressed-tar|iso9660-image|cd-image|raw-disk-image|apple-diskimage)|vnd\.(rar|appimage|debian\.binary-package)|zstd|x-appimage|x-deb|x-rpm)/
const FILTERS = {
  all: () => true,
  images: m => m.startsWith("image/"),
  documents: m => DOCS.test(m),
  archives: m => ARCHIVES.test(m),
  media: m => m.startsWith("audio/") || m.startsWith("video/")
}

function items() {
  const files = listFolder(dir)
  if (files === null) return { error: "can't read " + tilde(dir) }
  const words = String(req.query || "").toLowerCase().split(/\s+/).filter(Boolean)
  const filter = FILTERS[req.filter] || FILTERS.all
  const at = now()
  const out = []
  for (const f of files) {
    const mime = mimeOf(f)
    if (!filter(mime)) continue
    if (words.length && !words.every(w => f.name.toLowerCase().includes(w))) continue
    out.push({ f, mime })
  }
  const limit = Number.isInteger(req.limit) ? req.limit : 200
  const shown = out.slice(0, limit).map(({ f, mime }) => {
    const type = typeName(mime)
    return {
      id: f.path,
      title: f.name,
      icon: iconFor(mime),
      section: bucket(f.mtime, at),
      accessories: [f.dir ? "Folder" : sizeText(f.size), ago(f.mtime, at)],
      keywords: [type],
      drag: { file: f.path },
      detail: {
        image: mime.startsWith("image/") && !mime.includes("svg") ? f.path : "",
        metadata: [
          { label: "File", value: f.name },
          { label: "Size", value: f.dir ? "—" : sizeText(f.size) },
          { label: "Type", value: type },
          { label: "Modified", value: fullDate(f.mtime, at) },
          { label: "Where", value: tilde(dir) }
        ]
      },
      actions: [
        { title: "Open File", type: "run", argv: ["nagi", "open", f.path] },
        { title: "Show in Folder", type: "run", argv: ["nagi", "open", "--folder", f.path], key: "ctrl return" },
        { title: "Copy File", type: "backend", id: "copy-file", key: "ctrl c" },
        { title: "Copy Path", type: "copy", text: f.path, key: "ctrl shift c" },
        { title: "Move to Trash", type: "backend", id: "trash", key: "ctrl x" }
      ]
    }
  })
  return { items: shown, total: out.length, watch: dir }
}

function action() {
  const path = String(req.item || "")
  if (!ensureInside(dir, path)) return { notice: "That file is gone", close: false }
  if (req.action === "copy-file") return copyFile(path) ? { notice: "File copied", close: false } : { notice: "Could not copy (is wl-copy installed?)", close: false }
  if (req.action === "trash") {
    const e = trash(path)
    return e === "" ? { notice: "Moved to trash · Undo", close: false, undo: { id: "restore", item: path } } : { notice: e, close: false }
  }
  return { notice: "Unknown action", close: false }
}

if (req.context === "action") {
  // a file that was just trashed isn't in the folder any more: restoring asks the trash
  if (req.action === "restore") {
    const e = restore(String(req.item || ""))
    say({ notice: e === "" ? "Restored" : e, close: false })
  } else say(action())
} else {
  say(items())
}
