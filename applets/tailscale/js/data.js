// Tailscale applet: `tailscale status --json` → this device, the machines, the exit nodes.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

// the MagicDNS label, else the host name
function nodeName(n) {
  const dns = String((n && n.DNSName) || "").split(".")[0]
  return dns || String((n && n.HostName) || "")
}

function ipv4(n) {
  const ips = (n && n.TailscaleIPs) || []
  return ips.filter(i => i.indexOf(":") < 0)[0] || ips[0] || ""
}

// a host `nagi tailscale ssh` / `exit-node` accepts (never read as an option)
function validHost(h) {
  return /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(String(h || ""))
}

// "offline 9 d"; no date (never seen): "offline"
function offlineFor(lastSeen, now) {
  const t = Date.parse(lastSeen || "")
  if (isNaN(t) || t <= 0) return "offline"
  const min = Math.max(1, Math.floor((now - t) / 60000))
  if (min < 60) return "offline " + min + " min"
  if (min < 1440) return "offline " + Math.floor(min / 60) + " h"
  return "offline " + Math.floor(min / 1440) + " d"
}

// → { state, up, self: { name, ip }, machines: [{ name, ip, online, meta, exitOption,
//     exit }], exitNode: name or "" }. Mullvad nodes are exit nodes, not machines
function parse(json, now) {
  const st = json || {}
  const up = st.BackendState === "Running"
  const peers = Object.keys(st.Peer || {}).map(k => st.Peer[k])
  const all = peers.map(p => ({ name: nodeName(p), ip: ipv4(p), online: p.Online === true,
    meta: p.Online === true ? "online" : offlineFor(p.LastSeen, now),
    exitOption: p.ExitNodeOption === true, exit: p.ExitNode === true,
    mullvad: /\.mullvad\.ts\.net\.?$/.test(p.DNSName || "") }))
    .filter(p => validHost(p.name))
    .sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name))
  const exit = all.filter(p => p.exit)[0]
  return { state: String(st.BackendState || ""), up: up,
    self: { name: nodeName(st.Self), ip: ipv4(st.Self) },
    machines: all.filter(p => !p.mullvad),
    exitNodes: all.filter(p => p.exitOption).map(p => ({ name: p.name, online: p.online, exit: p.exit })),
    exitNode: exit ? exit.name : "" }
}

// an address without brackets, zone or the IPv4-mapped prefix
function bareAddress(a) {
  return String(a || "").replace(/^\[|\]$/g, "").replace(/%.*$/, "").replace(/^::ffff:/i, "").toLowerCase()
}

// The connections that `tailscale down` would cut: `ss -Htn state established` lines
// (… local:port peer:port) between an address of this device and one of a machine of the
// tailnet, either way (SSH out, SSH in, anything else). Not counted: MagicDNS
// (100.100.100.100), other traffic through an exit node (its far end is no machine), and
// Tailscale SSH sessions (tailscaled serves them itself: no socket of the system's).
// json: `tailscale status --json` → [{ name, port, incoming }]
function connections(json, ss) {
  const st = json || {}
  const mine = ((st.Self && st.Self.TailscaleIPs) || []).map(bareAddress)
  const peers = {}
  for (const k of Object.keys(st.Peer || {})) {
    const p = st.Peer[k]
    for (const ip of p.TailscaleIPs || []) peers[bareAddress(ip)] = nodeName(p)
  }
  const out = []
  for (const line of String(ss || "").split("\n")) {
    const f = line.trim().split(/\s+/)
    if (f.length < 4) continue
    const end = s => {
      const i = s.lastIndexOf(":")
      return { ip: bareAddress(s.slice(0, i)), port: Number(s.slice(i + 1)) }
    }
    const local = end(f[2]), peer = end(f[3])
    if (mine.indexOf(local.ip) < 0 || peers[peer.ip] === undefined) continue
    // the well-known port is the service's side
    const incoming = local.port < peer.port
    out.push({ name: peers[peer.ip], port: incoming ? local.port : peer.port, incoming: incoming })
  }
  return out
}

// the dialog's line: "SSH to test-mini · SSH from test-box"
function describeConnections(list) {
  const seen = {}
  const out = []
  for (const c of list || []) {
    const what = c.port === 22 ? "SSH" : "port " + c.port
    const text = what + (c.incoming ? " from " : " to ") + c.name
    if (!seen[text]) {
      seen[text] = true
      out.push(text)
    }
  }
  return out.slice(0, 3).join(" · ") + (out.length > 3 ? " · and " + (out.length - 3) + " more" : "")
}
