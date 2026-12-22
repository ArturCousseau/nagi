// The Bluetooth panel's own rows: its commands, a failure in short and the empty line. The
// groups and how a device stands are shell/js/bluetooth.js (shared with Settings).
// Plain JS, no Qt globals, no imports (tests/components/panel-rows.test.mjs).

function args(d, action) {
  if (action === "on" || action === "off") return ["bluetooth", "power", action]
  return ["bluetooth", action, d.address]
}

// "nagi: connect AA:…: Failed to connect: org.bluez.Error.X" → "Failed to connect"
function reason(out) {
  const t = String(out || "").split("\n")[0].replace(/^nagi: /, "").replace(/^\w+ [0-9A-Fa-f:]{17}: /, "")
  return (t.split(":")[0] || "failed").trim()
}

// "no devices" is said only after the first list arrived
function emptyShown(loaded, count) {
  return !!loaded && count === 0
}
