// The most descriptive name PipeWire has for an output or input. Pure (no Qt globals, no
// imports; tests/services/audio.test.mjs).

// "Ryzen HD Audio Controller Analog Stereo" → "Ryzen HD Audio Controller"
function withoutProfile(description) {
  return String(description || "").replace(/\s+(Analog|Digital)\s+(Stereo|Mono|Surround[ 0-9.]*)(\s+\([^)]*\))?(?=$|\s+\[)/i, "").trim()
}

// node: { name, description, nickname }, port: the active port's description or ""
//   Bluetooth, USB: the device's own name ("WH-1000XM4", "Blue Yeti")
//   HDMI / DisplayPort: the screen's name, then the kind ("LG ULTRAWIDE · HDMI")
//   built in: the port, then the codec ("Speakers · ALC256")
//   no port: the description
function deviceName(node, port) {
  const name = String(node.name || "")
  const description = String(node.description || "")
  const nick = String(node.nickname || "").trim()
  if (/^bluez_/.test(name) || /\.usb-/.test(name)) return withoutProfile(description) || nick || name
  const p = String(port || "").trim()
  if (p === "") return description || nick || name
  const short = nick.replace(/\s+(Analog|Digital)$/i, "")
  const generic = short === "" || /^(HD-Audio|HDMI\b|Analog|Digital)/i.test(short) || short.toLowerCase() === p.toLowerCase()
  if (/HDMI|DisplayPort/i.test(p)) return generic ? p : short + " · " + (/HDMI/i.test(p) ? "HDMI" : "DisplayPort")
  return generic ? p : p + " · " + short
}
