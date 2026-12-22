// The Network and Bluetooth pages' lists (docs/agents/settings.md, "Network" and
// "Bluetooth"): their order, and how each line stands (detail, stamp, dimmed, its click and
// its button) from `nagi wifi list --json` / `nagi bluetooth devices --json` and what the
// page is doing to it (`ui`: { busy, error, code }). Plain JS, no Qt globals, no imports
// (tests/settings/lists.test.mjs).

// below this signal (%) a network in range is weak: its line is dimmed
var WEAK_SIGNAL = 30

// one word of a shown command: quoted when empty or when it has spaces or quotes
function quote(s) {
  s = String(s)
  return s === "" || /[\s'"\\]/.test(s) ? "'" + s.replace(/'/g, "'\\''") + "'" : s
}

// `nagi` + args, as the header shows it
function line(args) {
  return ["nagi"].concat(args.map(quote)).join(" ")
}

function byName(a, b) {
  return String(a).localeCompare(String(b))
}

// ------------------------------------------------------------ Wi-Fi

// the signal icon: "wifi" (strong), "wifi-2", "wifi-1"; out of range: ""
function signalIcon(n) {
  if (n.inRange === false) return ""
  return n.signal >= 67 ? "wifi" : n.signal >= 34 ? "wifi-2" : "wifi-1"
}

function isWeak(n) {
  return n.inRange !== false && n.signal < WEAK_SIGNAL
}

// what a click on the line does: "connect", "password" (a secured network not saved: the
// line opens the password field) or "" (the active one, a saved one out of range, busy)
function wifiClick(n, ui) {
  if (ui && ui.busy) return ""
  if (n.active || n.inRange === false) return ""
  if (n.known || n.security === "") return "connect"
  return "password"
}

// what is known of the active network: state, security, IP (only what `nagi wifi` gives)
function wifiFacts(n) {
  return ["Connected", n.security || "", n.ip || ""].filter(x => x !== "")
}

// how a line stands: { stamp, detail, warning (the detail is an error), dim, locked, forget
// (×: a saved one, the active one too), disconnect (the Disconnect button: the active one) }
function wifiRow(n, ui) {
  const busy = ui && ui.busy ? ui.busy : ""
  const error = ui && ui.error ? ui.error : ""
  const detail = busy === "connect" ? "Connecting…"
    : busy === "disconnect" ? "Disconnecting…"
    : busy === "forget" ? "Forgetting…"
    : error !== "" ? error
    : n.active ? wifiFacts(n).join(" · ")
    : n.known ? "Saved" : ""
  return {
    stamp: !!n.active,
    detail: detail,
    warning: busy === "" && error !== "",
    dim: !n.active && (n.inRange === false || isWeak(n)),
    locked: !!n.security,
    forget: !!n.known && busy === "",
    disconnect: !!n.active && busy === ""
  }
}

// the command of an action on a network: connect (with the password on stdin when
// `password`), disconnect, forget
function wifiArgs(n, action, password) {
  if (action === "forget") return ["wifi", "forget", n.ssid]
  if (action === "disconnect") return ["wifi", "disconnect"]
  return ["wifi", "connect", n.ssid].concat(password ? ["--password-stdin"] : [])
}

// a failed connect's reason, short: a refused secret is "Wrong password"
function wifiReason(text) {
  const t = String(text || "").trim().replace(/^nagi: /, "").replace(/^connect to .*?: /, "")
  if (/Secrets were required|secrets|802-11-wireless-security|wrong password|psk/i.test(t)) return "Wrong password"
  return t === "" ? "Couldn't connect" : t
}

// ------------------------------------------------------------ Bluetooth

// BlueZ's icon name → the type, in words ("" unknown)
function deviceKind(icon) {
  const i = String(icon || "")
  if (/^audio-head(phones|set)/.test(i)) return "headphones"
  if (/^input-keyboard/.test(i)) return "keyboard"
  if (/^input-(mouse|tablet)/.test(i)) return "mouse"
  if (/^phone/.test(i)) return "phone"
  if (/^audio-(card|speakers)/.test(i) || /^multimedia/.test(i)) return "speaker"
  return ""
}

// "482913" → "482 913"
function formatCode(c) {
  const s = String(c || "")
  return /^\d{6}$/.test(s) ? s.slice(0, 3) + " " + s.slice(3) : s
}

// how a device's line stands: { label, detail (type · battery, or what is being done),
// warning, stamp, action (a click: "disconnect", "connect", "pair", "cancel" or "" while
// busy), forget, pairing }
function btRow(d, ui) {
  const busy = ui && ui.busy ? ui.busy : ""
  const error = ui && ui.error ? ui.error : ""
  let detail
  if (busy === "connect") detail = "Connecting…"
  else if (busy === "disconnect") detail = "Disconnecting…"
  else if (busy === "forget") detail = "Forgetting…"
  else if (busy === "pair") detail = ui.code ? "Pairing… confirm the code " + formatCode(ui.code) + " on the device" : "Pairing…"
  else if (error !== "") detail = error
  else detail = [deviceKind(d.icon), d.connected && typeof d.battery === "number" ? d.battery + "%" : ""].filter(x => x !== "").join(" · ")
  return {
    label: d.name,
    detail: detail,
    warning: busy === "" && error !== "",
    stamp: !!d.paired && !!d.connected && busy === "",
    action: busy === "pair" ? "cancel" : busy !== "" ? "" : d.paired ? (d.connected ? "disconnect" : "connect") : "pair",
    forget: !!d.paired && busy === "",
    pairing: busy === "pair"
  }
}

function btArgs(d, action) {
  return ["bluetooth", action, d.address]
}
