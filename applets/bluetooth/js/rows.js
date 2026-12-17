// The Bluetooth panel's rows (35b): its sections and how each item stands, from
// `nagi bluetooth devices --json` and what the panel is doing to it (`ui`: { busy, error,
// code }). Plain JS, no Qt globals, no imports (tests/components/panel-rows.test.mjs).

function byName(a, b) {
  return String(a).localeCompare(String(b))
}

// { connected, paired, available }: by name; available = not paired and with a real name
// (only while scanning). Off: the paired ones only (shown grey)
function sections(list, on, scanning) {
  const all = (list || []).slice().sort((a, b) => byName(a.name, b.name))
  return {
    connected: on ? all.filter(d => d.paired && d.connected) : [],
    paired: all.filter(d => d.paired && (!on || !d.connected)),
    available: on && scanning ? all.filter(d => !d.paired && d.named !== false) : []
  }
}

// "482913" → "482 913"
function formatCode(c) {
  const s = String(c || "")
  return /^\d{6}$/.test(s) ? s.slice(0, 3) + " " + s.slice(3) : s
}

// how an item stands: { chosen (the stamp: connected), battery (0–100 or null: the line
// under the name), meta (busy / error text), error, forget (the × column), pair (the pair
// icon column), action (a click on the name: "disconnect", "connect", "pair" or "") }
function itemState(d, ui, on) {
  const busy = ui && ui.busy ? ui.busy : ""
  const error = ui && ui.error ? ui.error : ""
  const meta = busy === "connect" ? "connecting…"
    : busy === "disconnect" ? "disconnecting…"
    : busy === "forget" ? "forgetting…"
    : busy === "pair" ? (ui.code ? "code " + formatCode(ui.code) : "pairing…")
    : error
  const idle = busy === "" && on
  return {
    chosen: on && !!d.paired && !!d.connected,
    battery: on && d.connected && typeof d.battery === "number" ? d.battery : null,
    meta: meta,
    error: busy === "" && error !== "",
    forget: idle && !!d.paired,
    pair: idle && !d.paired,
    action: !idle ? "" : d.paired ? (d.connected ? "disconnect" : "connect") : "pair"
  }
}

function args(d, action) {
  if (action === "on" || action === "off") return ["bluetooth", "power", action]
  return ["bluetooth", action, d.address]
}

// "nagi: connect AA:…: Failed to connect: org.bluez.Error.X" → "Failed to connect"
function reason(out) {
  const t = String(out || "").split("\n")[0].replace(/^nagi: /, "").replace(/^\w+ [0-9A-Fa-f:]{17}: /, "")
  return (t.split(":")[0] || "failed").trim()
}
