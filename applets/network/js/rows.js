// The Wi-Fi panel's rows (35b): its sections and how each item stands, from
// `nagi wifi list --json` and what the panel is doing to it (`ui`: { busy, error }).
// Plain JS, no Qt globals, no imports (tests/components/panel-rows.test.mjs).

// below this signal (%) a network is weak: its signal icon is dimmer
var WEAK_SIGNAL = 34

// the signal icon, three levels: "wifi", "wifi-2", "wifi-1"
function signalIcon(n) {
  return n.signal >= 67 ? "wifi" : n.signal >= WEAK_SIGNAL ? "wifi-2" : "wifi-1"
}

function isWeak(n) {
  return n.signal < WEAK_SIGNAL
}

// how an item stands: { away (saved, out of reach: color off, no signal icon, no click), chosen (the stamp), portal (name and login in warning), meta (busy /
// error text, "" else), error (the meta is an error), forget (the × column), locked (the
// lock column), signal (the last column's icon: a signal level, or "login"), weak, action
// (a click on the name: "disconnect", "connect", "password", "login" or "") }
function itemState(n, ui) {
  const busy = ui && ui.busy ? ui.busy : ""
  const error = ui && ui.error ? ui.error : ""
  const portal = !!n.active && !!n.portal
  const meta = busy === "connect" ? "connecting…"
    : busy === "disconnect" ? "disconnecting…"
    : busy === "forget" ? "forgetting…"
    : error
  let action = ""
  if (busy === "" && n.inRange !== false) {
    if (portal) action = "login"
    else if (n.active) action = "disconnect"
    else if (n.known || !n.security) action = "connect"
    else action = "password"
  }
  return {
    away: n.inRange === false,
    chosen: !!n.active,
    portal: portal,
    meta: meta,
    error: busy === "" && error !== "",
    forget: !!n.known && busy === "",
    locked: !!n.security,
    signal: n.inRange === false ? "" : portal ? "login" : signalIcon(n),
    weak: !portal && n.inRange !== false && isWeak(n),
    action: action
  }
}

// the command of an action: connect (the password on stdin when `password`), disconnect,
// forget, login; the radio: "on" / "off"
function args(n, action, password) {
  if (action === "forget") return ["wifi", "forget", n.ssid]
  if (action === "disconnect") return ["wifi", "disconnect"]
  if (action === "login") return ["wifi", "login"]
  if (action === "on" || action === "off") return ["wifi", "radio", action]
  return ["wifi", "connect", n.ssid].concat(password ? ["--password-stdin"] : [])
}

// a failed connect's reason, short: a refused secret is "wrong password"
function reason(text) {
  const t = String(text || "").trim().replace(/^nagi: /, "")
  if (/Secrets were required|secrets|802-11-wireless-security|wrong password|psk/i.test(t)) return "wrong password"
  return "couldn't connect"
}
