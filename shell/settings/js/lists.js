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

// BlueZ's icon name → the shell's icon
function deviceIcon(icon) {
  const i = String(icon || "")
  if (/^audio-head(phones|set)/.test(i)) return "headphones"
  if (/^input-keyboard/.test(i)) return "keyboard"
  if (/^input-(mouse|tablet)/.test(i)) return "mouse"
  if (/^phone/.test(i)) return "phone"
  if (/^audio-(card|speakers)/.test(i) || /^multimedia/.test(i)) return "speaker"
  return "bluetooth"
}

// "4C:7A:00:00:00:1F" → "4C:7A:…:1F"
function shortAddress(a) {
  const p = String(a || "").split(":")
  return p.length === 6 ? p[0] + ":" + p[1] + ":…:" + p[5] : String(a || "")
}

// "482913" → "482 913"
function formatCode(c) {
  const s = String(c || "")
  return /^\d{6}$/.test(s) ? s.slice(0, 3) + " " + s.slice(3) : s
}

// { mine, other }: mine = the paired ones, connected first, then by name; other = the rest,
// named ones by name, then the nameless ones by address
function btSections(list) {
  const all = list || []
  const named = d => d.named !== false
  return {
    mine: all.filter(d => d.paired).sort((a, b) => (b.connected - a.connected) || byName(a.name, b.name)),
    other: all.filter(d => !d.paired).sort((a, b) => (named(b) - named(a))
      || (named(a) ? byName(a.name, b.name) : byName(a.address, b.address)))
  }
}

// how a device's line stands: { label, detail, warning, stamp, dim, icon, button,
// buttonEnabled, action (the button's), forget }
function btRow(d, ui) {
  const busy = ui && ui.busy ? ui.busy : ""
  const error = ui && ui.error ? ui.error : ""
  const nameless = d.named === false
  let detail
  if (busy === "connect") detail = "Connecting…"
  else if (busy === "disconnect") detail = "Disconnecting…"
  else if (busy === "forget") detail = "Forgetting…"
  else if (busy === "pair") detail = ui.code ? "Pairing… confirm the code " + formatCode(ui.code) + " on the device" : "Pairing…"
  else if (error !== "") detail = error
  else if (d.paired) detail = d.connected ? "Connected" + (d.battery !== null && d.battery !== undefined ? " · " + d.battery + "%" : "") : "Not connected"
  else detail = nameless ? shortAddress(d.address) : ""
  const action = d.paired ? (d.connected ? "disconnect" : "connect") : busy === "pair" ? "cancel" : "pair"
  return {
    label: nameless ? "Unknown device" : d.name,
    detail: detail,
    warning: busy === "" && error !== "",
    stamp: !!d.connected && busy === "",
    dim: nameless,
    icon: deviceIcon(d.icon),
    action: action,
    button: { connect: "Connect", disconnect: "Disconnect", pair: "Pair", cancel: "Cancel" }[action],
    // connecting, disconnecting, forgetting: the button waits; pairing: it cancels
    buttonEnabled: busy === "" || busy === "pair",
    forget: !!d.paired && busy === ""
  }
}

function btArgs(d, action) {
  return ["bluetooth", action, d.address]
}
