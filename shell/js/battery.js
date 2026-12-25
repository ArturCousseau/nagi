// What the battery panel and Settings › Power say about the battery. Plain JS, no Qt
// globals, no imports (tests/shell/battery.test.mjs).

// seconds, rounded to 10 min with "~": "~4 h 40 min", "~50 min", "~2 h"; under 10 min
// "< 10 min"; "" when unknown
function duration(seconds) {
  if (!(seconds > 0)) return ""
  if (seconds < 600) return "< 10 min"
  const total = Math.round(seconds / 600) * 10
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return "~" + m + " min"
  return "~" + (m === 0 ? h + " h" : h + " h " + m + " min")
}

// state: "charging", "full", "discharging", else plugged in
function status(state, timeToEmpty, timeToFull) {
  if (state === "charging") {
    const t = duration(timeToFull)
    return t ? "charging · full in " + t.replace(/^~/, "") : "charging"
  }
  if (state === "full") return "full"
  if (state === "discharging") {
    const t = duration(timeToEmpty)
    return t ? t.replace(/^~/, "") + " left" : "on battery"
  }
  return "plugged in"
}

// Settings' row, from `nagi battery info --json` ({ present, percent, state, timeToEmpty,
// timeToFull, health }): `level` the charge at its right, `rest` status · health under its name,
// only what there is
function level(b) {
  if (!b) return ""
  return !b.present ? "No battery" : typeof b.percent === "number" ? b.percent + "%" : ""
}

function rest(b) {
  if (!b || !b.present) return ""
  const state = b.state === "fully-charged" ? "full" : b.state || ""
  const out = [status(state, b.timeToEmpty, b.timeToFull)]
  if (typeof b.health === "number") out.push("health " + b.health + "%")
  return out.join(" · ")
}
