// LocalSend applet: what the app itself writes in its preferences. Only the alias, the
// destination folder and the receive history are read (the file also holds its key).
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

// → { alias, destination ("" = Downloads), received: [{ name, path, time }] }, newest first
function parse(prefs, max) {
  const p = prefs || {}
  const history = Array.isArray(p["flutter.ls_receive_history"]) ? p["flutter.ls_receive_history"] : []
  const received = []
  history.forEach(entry => {
    let e = entry
    if (typeof e === "string") {
      try { e = JSON.parse(e) } catch (err) { return }
    }
    if (!e || !e.fileName || e.isMessage === true) return
    received.push({ name: String(e.fileName), path: String(e.path || ""), time: String(e.timestamp || "") })
  })
  received.sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0))
  return { alias: String(p["flutter.ls_alias"] || ""), destination: String(p["flutter.ls_destination"] || ""),
    received: received.slice(0, max || 20) }
}

function pad(n) {
  return (n < 10 ? "0" : "") + n
}

// today "16:45", "yesterday", else "9 d"
function when(iso, now) {
  const t = Date.parse(iso || "")
  if (isNaN(t)) return ""
  const d = new Date(t), n = new Date(now)
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000)
  if (days <= 0) return pad(d.getHours()) + ":" + pad(d.getMinutes())
  return days === 1 ? "yesterday" : days + " d"
}
