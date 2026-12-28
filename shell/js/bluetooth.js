// The Bluetooth model the bar's panel and Settings › Bluetooth share: which devices go in
// which group, how each stands and which one heads the list (layout.connection headline),
// from `nagi bluetooth devices --json` and what the owner is doing to it (`ui`: { busy,
// error, code }). Plain JS, no Qt globals, no imports (tests/components/panel-rows.test.mjs).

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

// ---- layout.connection headline (44c): one connected device on top, the rest "also connected" ----

// "AA:BB:CC:00:00:01" → the way PipeWire writes it in a sink's name, "AA_BB_CC_00_00_01"
function sinkAddress(address) {
  return String(address || "").toUpperCase().replace(/:/g, "_")
}

// the address of the connected device that is the default audio output (`nagi audio outputs
// --json`: { id, default }), or "": a bluez sink's name carries the device's address
function playingAddress(outputs, devices) {
  const out = (outputs || []).find(o => o.default && /bluez/i.test(String(o.id)))
  if (!out) return ""
  const d = (devices || []).find(d => d.connected && String(out.id).toUpperCase().indexOf(sinkAddress(d.address)) >= 0)
  return d ? d.address : ""
}

// the order in which the devices were seen connected: those still connected keep their place,
// the new ones come after (several at once: in the list's order, by name). The panel keeps it
// while it is open; BlueZ itself has no connection time
function trackOrder(order, connectedAddresses) {
  const now = connectedAddresses || []
  return (order || []).filter(a => now.indexOf(a) >= 0).concat(now.filter(a => (order || []).indexOf(a) < 0))
}

// the one device in the headline: the one playing audio; none playing: the last connected (by
// `order`); null when none is connected
function pickHeadline(connected, playing, order) {
  const list = connected || []
  if (list.length === 0) return null
  const playingOne = list.find(d => d.address === playing)
  if (playingOne) return playingOne
  const rank = d => (order || []).indexOf(d.address)
  return list.slice().sort((a, b) => rank(a) - rank(b))[list.length - 1]
}

// whether the headline block is drawn (44c2): only once the first list arrived (the power answer
// comes first, so "on" with no list yet used to draw an empty "Not connected" until the list
// came) and only with a connected device; nothing connected: no block, the panel starts at "paired"
function headlineShown(loaded, on, current) {
  return !!loaded && !!on && !!current
}

// the state line { lead, strong, tail }: "Connected, 20% battery" / "Playing audio, 70% battery"
// (strong: the highlighted part); the panel's own work or a failure replaces it
function headlineState(d, playing, ui, on) {
  if (!d) return { lead: "", strong: "", tail: "", error: false, busy: false, buttons: false }
  const st = itemState(d, ui, on)
  if (st.meta !== "") return { lead: st.meta, strong: "", tail: "", error: st.error, busy: !!(ui && ui.busy), buttons: true }
  const what = playing ? "Playing audio" : "Connected"
  return st.battery === null ? { lead: what, strong: "", tail: "", error: false, busy: false, buttons: true }
    : { lead: what + ", ", strong: st.battery + "%", tail: " battery", error: false, busy: false, buttons: true }
}

// ---- the power (services/BluetoothPower.qml, 52a)

// a line of `gdbus monitor --system --dest org.bluez` that may change it: BlueZ came or went, an
// adapter came or went, an adapter's power changed (not a device's signals, many during a scan)
function powerSignal(line) {
  const s = String(line)
  if (/^The name org\.bluez /.test(s)) return true
  return s.indexOf("'org.bluez.Adapter1'") >= 0 && /InterfacesAdded|InterfacesRemoved|'Powered'/.test(s)
}

// `nagi bluetooth power`: "on", "off", "" (no adapter), or null: it could not be read
function powerRead(code, out, err) {
  const v = String(out).trim()
  if (code === 0 && (v === "on" || v === "off")) return v
  return /no Bluetooth adapter/.test(err) ? "" : null
}
