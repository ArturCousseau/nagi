// The trashes of the mounted disks (task 37a), the pure part: which mounts are disks, their
// names, and picking one by name. Plain JS, no Qt globals, no imports: bin/nagi-trash.mjs
// loads it (tests/dock/trash.test.mjs).

// /proc/self/mounts writes spaces, tabs, newlines and backslashes as \040…
function unescapeMount(s) {
  return String(s).replace(/\\([0-7]{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8)))
}

// the mount points that hold a disk's own files: a block device as source (network and
// pseudo filesystems are left alone: asking a dead server would hang), not read-only
// images. A mount point listed twice counts once
function disks(text) {
  const out = []
  for (const line of String(text || "").split("\n")) {
    const f = line.split(" ")
    if (f.length < 3 || f[0].indexOf("/dev/") !== 0) continue
    if (f[2] === "squashfs" || f[2] === "iso9660" || f[2] === "udf") continue
    const mount = unescapeMount(f[1])
    if (mount.charAt(0) === "/" && out.indexOf(mount) < 0) out.push(mount)
  }
  return out
}

function diskName(mount) {
  if (mount === "/") return "System"
  return String(mount).replace(/\/+$/, "").replace(/^.*\//, "")
}

// names for [mount…]: the folder's name; two alike get their whole path
function names(mounts) {
  const count = {}
  for (const m of mounts) count[diskName(m)] = (count[diskName(m)] || 0) + 1
  return mounts.map(m => count[diskName(m)] > 1 || diskName(m) === "Home" ? m : diskName(m))
}

// the location `what` names: "home", a mount point or a disk's name (any case) → it, or null
function find(locations, what) {
  const w = String(what || "")
  const exact = locations.find(l => l.id === w)
  if (exact) return exact
  const slash = w.length > 1 ? w.replace(/\/+$/, "") : w
  const byPath = locations.find(l => l.id === slash)
  if (byPath) return byPath
  const byName = locations.filter(l => l.name.toLowerCase() === w.toLowerCase())
  return byName.length === 1 ? byName[0] : null
}
