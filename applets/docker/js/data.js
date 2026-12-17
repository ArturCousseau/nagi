// Docker applet: `docker ps -a --format '{{json .}}'` → the panel's containers.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

// "Up 2 hours (healthy)" → "up 2 h"; "Exited (0) 2 days ago" → "exited 2 d ago"
function shortStatus(status) {
  const s = String(status || "").replace(/\s*\([^)]*\)/g, "").trim()
  return s.replace(/^Up /, "up ").replace(/^Exited/, "exited").replace(/^Created/, "created")
    .replace(/Less than a second/, "< 1 s").replace(/About an? /, "1 ").replace(/\ban? (?=(second|minute|hour|day|week|month|year))/, "1 ")
    .replace(/(\d+) seconds?/, "$1 s").replace(/(\d+) minutes?/, "$1 min").replace(/(\d+) hours?/, "$1 h")
    .replace(/(\d+) days?/, "$1 d").replace(/(\d+) weeks?/, "$1 w").replace(/(\d+) months?/, "$1 mo").replace(/(\d+) years?/, "$1 y")
}

// "0.0.0.0:5432->5432/tcp, :::5432->5432/tcp" → ["5432"]: the published host ports
function hostPorts(ports) {
  const out = []
  const re = /:(\d+(?:-\d+)?)->/g
  let m
  while ((m = re.exec(String(ports || ""))) !== null) if (out.indexOf(m[1]) < 0) out.push(m[1])
  return out
}

// a name `nagi docker start|stop|logs` accepts (never read as an option)
function validName(n) {
  return /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(String(n || ""))
}

// the lines of `docker ps -a` → [{ name, image, running, status, ports }], by name
function parse(text) {
  const out = []
  String(text || "").split("\n").forEach(line => {
    if (line.trim() === "") return
    let c
    try { c = JSON.parse(line) } catch (e) { return }
    const name = String(c.Names || "").split(",")[0]
    if (!validName(name)) return
    const state = String(c.State || "").toLowerCase()
    out.push({ name: name, image: String(c.Image || ""),
      running: state ? state === "running" || state === "restarting" || state === "paused" : /^Up /.test(c.Status || ""),
      status: shortStatus(c.Status), ports: hostPorts(c.Ports) })
  })
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

function sections(containers) {
  const list = containers || []
  return { running: list.filter(c => c.running), stopped: list.filter(c => !c.running) }
}
