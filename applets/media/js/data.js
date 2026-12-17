// Removable media applet: `lsblk -J -b` → the volumes of removable drives.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

const SYSTEM = ["/", "/boot", "/boot/efi", "/efi", "/home", "/usr", "/var"]

function truthy(v) {
  return v === true || v === "1" || v === 1
}

function mounts(n) {
  return (n.mountpoints || [n.mountpoint]).filter(Boolean)
}

function walk(n, fn) {
  fn(n)
  ;(n.children || []).forEach(c => walk(c, fn))
}

// "32 GB", "1 TB" (decimal, as the labels on the drives)
function size(bytes) {
  let v = Number(bytes)
  if (!(v >= 0)) return ""
  const units = ["B", "kB", "MB", "GB", "TB"]
  let i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return (v >= 10 || i === 0 ? Math.round(v) : Math.round(v * 10) / 10) + " " + units[i]
}

// → [{ dev, drive, name, size, fstype, mounted, path, free }]. A drive is removable when
// it says so (rm, hotplug, usb); one that holds a system mount or swap is never listed.
// Locked (crypto_LUKS) volumes are left out
function parse(json) {
  const out = []
  ;((json && json.blockdevices) || []).forEach(disk => {
    if (disk.type !== "disk" || /^zram|^loop/.test(disk.name || "")) return
    if (!truthy(disk.rm) && !truthy(disk.hotplug) && disk.tran !== "usb") return
    let system = false
    walk(disk, n => { if (mounts(n).some(m => SYSTEM.indexOf(m) >= 0 || m === "[SWAP]")) system = true })
    if (system) return
    walk(disk, n => {
      if (!n.fstype || n.fstype === "swap" || n.fstype === "crypto_LUKS") return
      const path = mounts(n)[0] || ""
      out.push({ dev: n.path, drive: disk.path, name: n.label || String(disk.model || "").trim() || n.name,
        size: size(n.size), fstype: n.fstype, mounted: path !== "", path: path,
        free: path !== "" && n.fsavail !== null && n.fsavail !== undefined ? size(n.fsavail) : "" })
    })
  })
  return out.sort((a, b) => a.dev.localeCompare(b.dev))
}

function sections(list) {
  const all = list || []
  return { mounted: all.filter(v => v.mounted), unmounted: all.filter(v => !v.mounted) }
}
