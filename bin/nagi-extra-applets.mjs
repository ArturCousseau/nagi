#!/usr/bin/env node
// The commands behind the extra applets (docs/agents/extra-applets.md): Docker, Tailscale, GitHub
// (gh), LocalSend, Agents (Claude Code, Codex) and removable media (lsblk, udisksctl).
//   nagi-extra-applets.mjs docker list [--json] | start|stop <name> [--json] | watch
//   nagi-extra-applets.mjs tailscale status|connections|up|down [--json] | exit-node <host|none> [--json]
//   nagi-extra-applets.mjs github status|read <id>|read-all [--before <ISO>] [--json]
//   nagi-extra-applets.mjs localsend status [--json] | folder
//   nagi-extra-applets.mjs agents status [--json]
//   nagi-extra-applets.mjs media list [--json] | mount|unmount <dev> | eject <dev|--all> | watch
// `watch` prints one JSON line per change (the applets' stream backends). A status that
// fails still prints its JSON (with "error") and exits 1. No token is ever read or printed:
// GitHub goes through `gh`'s own sign-in.
// Test folders: NAGI_CLAUDE_DIR, NAGI_CODEX_DIR, NAGI_LOCALSEND_DIR, NAGI_PROC_DIR.
// bin/nagi runs the ones that open a window (docker logs, tailscale ssh, localsend open).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import vm from "node:vm"
import { execFile, spawn, spawnSync } from "node:child_process"

const root = process.env.NAGI_PATH || path.resolve(import.meta.dirname, "..")
const HOME = process.env.HOME || os.homedir()
const PROC = process.env.NAGI_PROC_DIR || "/proc"

function lib(id) {
  const ctx = vm.createContext({})
  vm.runInContext(fs.readFileSync(path.join(root, "applets", id, "js/data.js"), "utf8"), ctx)
  return ctx
}

function fail(m) {
  console.error("nagi: " + m)
  process.exit(1)
}

// → { code, out, err, missing }
function run(cmd, args, timeout) {
  const r = spawnSync(cmd, args, { encoding: "utf8", input: "", timeout: timeout || 20000, maxBuffer: 32 << 20 })
  if (r.error) {
    return { code: 1, out: "", missing: r.error.code === "ENOENT",
      err: r.error.code === "ENOENT" ? "needs '" + cmd + "' (not in PATH)"
        : r.error.code === "ETIMEDOUT" ? cmd + " took too long" : r.error.message }
  }
  return { code: r.status, out: r.stdout || "", err: r.stderr || "" }
}

// the reason a command gives, on one line
function reason(r) {
  const lines = (r.err.trim() || r.out.trim()).split("\n").map(l => l.trim()).filter(Boolean)
  return (lines.length ? lines[0] : "failed (" + r.code + ")").replace(/^(Error|error):\s*/, "").slice(0, 200)
}

function parseJson(text, fallback) {
  try { return JSON.parse(text) } catch (e) { return fallback }
}

const readJson = file => { try { return JSON.parse(fs.readFileSync(file, "utf8")) } catch (e) { return null } }
const print = v => console.log(JSON.stringify(v))

// a status: JSON or text; exit 1 when it carries an error
function report(data, json, text) {
  if (json) print(data)
  else if (data.error) console.error("nagi: " + data.error)
  else text(data)
  if (data.error) process.exitCode = 1
}

// an action's end: `done` said, or `{ ok, error }`
function acted(r, json, done, explain) {
  if (r.code !== 0) {
    const error = explain ? explain(reason(r)) : reason(r)
    if (json) { print({ ok: false, error }); process.exit(1) }
    fail(error)
  }
  if (json) print({ ok: true })
  else console.log("nagi: " + done)
}

// stream backends: emit() now, on each (debounced) line of `source`, and every `every` ms;
// `source` is started again 10 s after it ends. Only changes are printed. Ends with its
// reader: bin/nagi gives it a parent-death signal (and `source` gets its own), and a new
// parent pid ends it too. Nothing is left behind by a shell stop or restart.
function watch(read, source, every) {
  let last = "", child = null, pending = null, stopped = false
  const emit = () => {
    const data = read()
    const line = JSON.stringify(data)
    if (line !== last) { last = line; process.stdout.write(line + "\n") }
    if (!child && !stopped && source(data)) {
      const [cmd, args] = source(data)
      child = spawn("setpriv", ["--pdeathsig", "TERM", "--", cmd, ...args], { stdio: ["ignore", "pipe", "ignore"] })
      child.stdout.on("data", () => { clearTimeout(pending); pending = setTimeout(emit, 400) })
      child.on("error", () => {})
      child.on("close", () => { child = null; if (!stopped) setTimeout(emit, 400) })
    }
  }
  const stop = () => { stopped = true; if (child) child.kill("SIGTERM"); process.exit(0) }
  process.on("SIGTERM", stop)
  process.on("SIGINT", stop)
  process.stdout.on("error", stop)
  const parent = process.ppid
  setInterval(() => { if (process.ppid !== parent) stop() }, 2000)
  emit()
  setInterval(emit, every)
}

// ── docker ──────────────────────────────────────────────────────────────

const sleeping = () => {
  // docker.socket would start the daemon just because we asked: a stopped service behind
  // a listening socket stays stopped
  if (process.env.DOCKER_HOST) return false
  const is = unit => run("systemctl", ["is-active", unit], 5000).out.trim()
  return is("docker.socket") === "active" && is("docker.service") !== "active"
}

function dockerList() {
  const D = lib("docker")
  const stopped = { daemon: false, containers: [], running: 0 }
  if (sleeping()) return stopped
  const r = run("docker", ["ps", "-a", "--no-trunc", "--format", "{{json .}}"], 10000)
  if (r.code !== 0) {
    const why = reason(r)
    return /cannot connect|failed to connect|is the docker daemon running/i.test(why) ? stopped : { ...stopped, error: why }
  }
  const containers = D.parse(r.out)
  return { daemon: true, containers, running: containers.filter(c => c.running).length }
}

function docker([verb, name], json) {
  if (verb === "list") {
    return report(dockerList(), json, d => {
      if (!d.daemon) return console.log("docker: daemon stopped")
      for (const c of d.containers) console.log([c.running ? "*" : " ", c.name, c.image, c.status, c.ports.join(",")].join("\t"))
    })
  }
  if (verb === "watch") return watch(dockerList, d => d.daemon ? ["docker", ["events", "--filter", "type=container", "--format", "{{json .}}"]] : null, 10000)
  if ((verb === "start" || verb === "stop") && name) {
    if (!lib("docker").validName(name)) fail("not a container name: " + name)
    if (sleeping()) fail("docker: the daemon is stopped")
    return acted(run("docker", [verb, name], 60000), json, (verb === "start" ? "started " : "stopped ") + name)
  }
  fail("usage: nagi docker list|start <name>|stop <name>|logs <name> [--json]")
}

// ── tailscale ───────────────────────────────────────────────────────────

function tailscaleStatus() {
  const T = lib("tailscale")
  const r = run("tailscale", ["status", "--json"], 10000)
  const json = parseJson(r.out, null)
  if (!json) return { ...T.parse({}, Date.now()), error: reason(r) }
  return T.parse(json, Date.now())
}

function tailscaleConnections() {
  const T = lib("tailscale")
  const st = run("tailscale", ["status", "--json"], 10000)
  const json = parseJson(st.out, null)
  if (!json) return { active: [], text: "", error: reason(st) }
  const ss = run("ss", ["-Htn", "state", "established"], 10000)
  if (ss.code !== 0) return { active: [], text: "", error: reason(ss) }
  const active = T.connections(json, ss.out)
  return { active, text: T.describeConnections(active) }
}

const operator = why => /access denied|permission denied|operator/i.test(why)
  ? "access denied: run once `sudo tailscale set --operator=$USER`" : why

function tailscale([verb, target], json) {
  if (verb === "status") {
    return report(tailscaleStatus(), json, d => {
      console.log((d.up ? "up" : d.state || "down") + "  " + d.self.name + "  " + d.self.ip)
      for (const m of d.machines) console.log((m.exit ? "> " : "  ") + m.name + "\t" + m.meta)
    })
  }
  if (verb === "connections") {
    return report(tailscaleConnections(), json, d => {
      console.log(d.active.length ? d.text : "no connection over the tailnet")
    })
  }
  if (verb === "up") return acted(run("tailscale", ["up", "--timeout=15s"], 20000), json, "tailscale up", operator)
  if (verb === "down") return acted(run("tailscale", ["down"]), json, "tailscale down", operator)
  if (verb === "exit-node" && target) {
    let value = ""
    if (target !== "none") {
      const node = tailscaleStatus().exitNodes?.find(n => n.name === target)
      if (!node) fail("no exit node '" + target + "' (nagi tailscale status)")
      value = node.name
    }
    return acted(run("tailscale", ["set", "--exit-node=" + value]), json, "exit node: " + target, operator)
  }
  fail("usage: nagi tailscale status|connections|up|down|exit-node <host|none>|ssh <host>|copy-ip [--json]")
}

// ── github ──────────────────────────────────────────────────────────────

const SEARCH = ["--state=open", "--sort=updated", "--json", "title,number,repository,url,updatedAt"]
const mineQuery = limit => `query { search(query: "is:pr is:open author:@me sort:updated-desc", type: ISSUE, first: ${limit}) { nodes { ... on PullRequest {
  title number url isDraft repository { name } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }`

const ghReason = why => /auth login|not logged|authentication|HTTP 401/i.test(why) ? "gh is not signed in (gh auth login)" : why.replace(/^gh: /, "")

// → its JSON; rejects with the reason, on one line
function askGh(args) {
  return new Promise((resolve, reject) => {
    const child = execFile("gh", args, { encoding: "utf8", timeout: 30000, maxBuffer: 32 << 20 }, (e, out, err) => {
      const data = e ? null : parseJson(out, null)
      if (data !== null) return resolve(data)
      reject(new Error(!e ? "gh: an answer that isn't JSON" : e.code === "ENOENT" ? "needs 'gh' (not in PATH)"
        : e.killed ? "gh took too long" : ghReason(reason({ code: e.code, out, err }))))
    })
    child.stdin.end()
  })
}

// four questions at once, each on its own: `errors` has the ones without an answer ({ mine:
// "HTTP 502" }); `error` only when none has one. `until`: how far the unread ones go
// (`read-all --before`)
async function githubStatus() {
  const G = lib("github")
  const limit = G.LIMIT
  const questions = {
    review: () => askGh(["search", "prs", "--review-requested=@me", "--limit", String(limit), ...SEARCH]).then(G.found),
    notifications: () => askGh(["api", "notifications?per_page=" + limit]).then(G.notifications),
    mine: () => askGh(["api", "graphql", "-f", "query=" + mineQuery(limit)]).then(G.mine),
    issues: () => askGh(["search", "issues", "--assignee=@me", "--limit", String(limit), ...SEARCH]).then(G.found),
  }
  const names = Object.keys(questions)
  const data = {}, errors = {}
  const answers = await Promise.allSettled(names.map(n => questions[n]()))
  answers.forEach((a, i) => {
    data[names[i]] = a.status === "fulfilled" ? a.value : []
    if (a.status === "rejected") errors[names[i]] = a.reason.message
  })
  const status = { ...data, unread: data.notifications.length, until: G.reach(data.notifications), errors }
  if (Object.keys(errors).length === names.length) status.error = errors.notifications
  return status
}

async function github([verb, ...args], json) {
  const G = lib("github")
  if (verb === "status" && !args.length) {
    return report(await githubStatus(), json, d => {
      for (const [name, why] of Object.entries(d.errors)) console.error("nagi: " + name + ": " + why)
      if (!d.errors.notifications) console.log(G.count(d.unread) + " unread")
      for (const p of d.review) console.log("review\t" + p.repo + " #" + p.number + "\t" + p.title)
      for (const n of d.notifications) console.log("unread\t" + n.repo + "\t" + n.title + "\t" + G.reasonText(n.reason) + "\t" + n.id)
      for (const p of d.mine) console.log("mine\t" + p.repo + " #" + p.number + "\t" + p.title)
      for (const p of d.issues) console.log("issue\t" + p.repo + " #" + p.number + "\t" + p.title)
    })
  }
  if (verb === "read" && args.length === 1) {
    if (!G.validId(args[0])) fail("not a notification's id: " + args[0])
    return acted(run("gh", ["api", "--method", "PATCH", "notifications/threads/" + args[0]], 30000), json, "notification marked read", ghReason)
  }
  if (verb === "read-all" && (!args.length || args[0] === "--before" && args.length === 2)) {
    const before = args.length ? G.moment(args[1]) : ""
    if (args.length && !before) fail("not a date (2026-12-05T10:00:00Z): " + args[1])
    return acted(run("gh", ["api", "--method", "PUT", "notifications", ...(before ? ["-f", "last_read_at=" + before] : [])], 30000), json,
      "notifications marked read", ghReason)
  }
  fail("usage: nagi github status|read <id>|read-all [--before <ISO date>] [--json]")
}

// ── localsend ───────────────────────────────────────────────────────────

function processes(comm) {
  let list = []
  try { list = fs.readdirSync(PROC) } catch (e) { return [] }
  return list.filter(n => /^\d+$/.test(n)).filter(pid => {
    try { return fs.readFileSync(path.join(PROC, pid, "comm"), "utf8").trim() === comm } catch (e) { return false }
  })
}

function downloads() {
  if (process.env.NAGI_DOWNLOADS_DIR) return process.env.NAGI_DOWNLOADS_DIR
  const r = run("xdg-user-dir", ["DOWNLOAD"], 5000)
  return (r.code === 0 && r.out.trim()) || path.join(HOME, "Downloads")
}

function localsendStatus() {
  const dir = process.env.NAGI_LOCALSEND_DIR || path.join(process.env.XDG_DATA_HOME || path.join(HOME, ".local/share"), "org.localsend.localsend_app")
  const file = path.join(dir, "shared_preferences.json")
  const prefs = readJson(file)
  const data = lib("localsend").parse(prefs, 20)
  const folder = data.destination || downloads()
  const status = { alias: data.alias || os.hostname(), running: processes("localsend").length > 0, folder,
    received: data.received.map(f => ({ ...f, path: f.path || path.join(folder, f.name) })) }
  if (prefs === null && fs.existsSync(file)) status.error = "can't read LocalSend's preferences"
  return status
}

function localsend([verb], json) {
  if (verb === "status") {
    return report(localsendStatus(), json, d => {
      console.log(d.alias + "  " + (d.running ? "running" : "not running") + "  " + d.folder)
      for (const f of d.received) console.log(f.time + "\t" + f.name)
    })
  }
  if (verb === "folder") return console.log(localsendStatus().folder)
  fail("usage: nagi localsend status [--json]|open|folder")
}

// ── agents ──────────────────────────────────────────────────────────────

function files(dir, suffix) {
  let list
  try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch (e) { return [] }
  return list.flatMap(e => e.isDirectory() ? files(path.join(dir, e.name), suffix)
    : e.name.endsWith(suffix) ? [path.join(dir, e.name)] : [])
}

function alive(pid, start) {
  try {
    const stat = fs.readFileSync(path.join(PROC, String(pid), "stat"), "utf8")
    return !start || stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] === String(start)
  } catch (e) { return false }
}

// a transcript's summary, parsed again only when the file or the day changed
function cached(cache, file, since, parse) {
  let s
  try { s = fs.statSync(file) } catch (e) { return null }
  const key = [s.size, s.mtimeMs, since].join(":")
  if (!cache[file] || cache[file].key !== key) {
    try { cache[file] = { key, data: parse(fs.readFileSync(file, "utf8"), since) } } catch (e) { return null }
  }
  return { mtime: s.mtimeMs, data: cache[file].data }
}

function agentsStatus() {
  const A = lib("agents")
  const claudeDir = process.env.NAGI_CLAUDE_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(HOME, ".claude")
  const codexDir = process.env.NAGI_CODEX_DIR || process.env.CODEX_HOME || path.join(HOME, ".codex")
  const since = new Date().setHours(0, 0, 0, 0)
  const cacheFile = process.env.XDG_RUNTIME_DIR ? path.join(process.env.XDG_RUNTIME_DIR, "nagi-agents-cache.json") : ""
  const cache = (cacheFile && readJson(cacheFile)) || {}
  const sessions = [], today = []

  const transcripts = files(path.join(claudeDir, "projects"), ".jsonl")
  const read = file => cached(cache, file, since, (t, s) => JSON.parse(JSON.stringify(A.transcript(t, s))))

  for (const file of files(path.join(claudeDir, "sessions"), ".json")) {
    const s = readJson(file)
    if (!s || !s.pid || !alive(s.pid, s.procStart)) continue
    const own = transcripts.find(f => path.basename(f) === s.sessionId + ".jsonl")
    const t = own ? read(own) : null
    sessions.push({ agent: "Claude Code", project: path.basename(s.cwd || "/"), title: t?.data.title || "",
      model: A.modelName(t?.data.model), startedAt: s.startedAt || 0, busy: s.status === "busy" })
  }

  const usage = []
  for (const file of transcripts) {
    let mtime = 0
    try { mtime = fs.statSync(file).mtimeMs } catch (e) { continue }
    if (mtime >= since) usage.push(...(read(file)?.data.usage || []))
  }
  if (fs.existsSync(claudeDir)) today.push({ agent: "Claude Code", ...A.totals(usage) })

  // Codex: running processes, and today's rollouts
  if (fs.existsSync(codexDir)) {
    for (const pid of processes("codex")) {
      let cwd = "", startedAt = 0
      try {
        cwd = fs.readlinkSync(path.join(PROC, pid, "cwd"))
        startedAt = fs.statSync(path.join(PROC, pid)).ctimeMs
      } catch (e) { continue }
      sessions.push({ agent: "Codex", project: path.basename(cwd), title: "", model: "", startedAt: Math.round(startedAt), busy: true })
    }
    const total = { agent: "Codex", sessions: 0, tokens: 0, cacheRead: 0 }
    for (const file of files(path.join(codexDir, "sessions"), ".jsonl")) {
      const r = cached(cache, file, since, (t, s) => JSON.parse(JSON.stringify(A.codexRollout(t, s))))
      if (!r || r.mtime < since || !r.data.today) continue
      total.sessions++
      total.tokens += r.data.tokens
      total.cacheRead += r.data.cacheRead
    }
    today.push(total)
  }

  if (cacheFile) {
    for (const f of Object.keys(cache)) if (!fs.existsSync(f)) delete cache[f]
    try { fs.writeFileSync(cacheFile, JSON.stringify(cache), { mode: 0o600 }) } catch (e) {}
  }
  sessions.sort((a, b) => a.startedAt - b.startedAt)
  return { sessions, today, active: sessions.length }
}

function agents([verb], json) {
  if (verb !== "status") fail("usage: nagi agents status [--json]")
  report(agentsStatus(), json, d => {
    for (const s of d.sessions) console.log([s.agent, s.project, s.busy ? "busy" : "idle", s.model, s.title].join("\t"))
    for (const t of d.today) console.log("today\t" + t.agent + "\t" + t.sessions + " sessions\t" + t.tokens + " tokens\t" + t.cacheRead + " cache read")
  })
}

// ── removable media ─────────────────────────────────────────────────────

function mediaList() {
  const r = run("lsblk", ["-J", "-b", "-o", "NAME,PATH,TYPE,RM,HOTPLUG,TRAN,MODEL,LABEL,FSTYPE,SIZE,FSAVAIL,MOUNTPOINTS"], 10000)
  const json = r.code === 0 ? parseJson(r.out, null) : null
  if (!json) return { volumes: [], error: "lsblk: " + reason(r) }
  return { volumes: lib("media").parse(json) }
}

const udisks = (verb, dev) => run("udisksctl", [verb, "-b", dev, "--no-user-interaction"], 90000)

// every volume of the drive unmounted, then the drive powered off
function ejectDrive(drive, volumes) {
  for (const v of volumes.filter(v => v.drive === drive && v.mounted)) {
    const r = udisks("unmount", v.dev)
    if (r.code !== 0) return r
  }
  return udisks("power-off", drive)
}

function media([verb, dev], json) {
  if (verb === "list") {
    return report(mediaList(), json, d => {
      for (const v of d.volumes) console.log([v.dev, v.name, v.size, v.fstype, v.mounted ? v.path : "not mounted", v.free].join("\t"))
    })
  }
  if (verb === "watch") return watch(mediaList, () => ["udisksctl", ["monitor"]], 30000)
  if (["mount", "unmount", "eject"].includes(verb) && dev) {
    const list = mediaList()
    if (list.error) fail(list.error)
    // only what the list shows (removable drives) is ever touched
    if (verb === "eject") {
      const drives = dev === "--all" ? [...new Set(list.volumes.map(v => v.drive))]
        : list.volumes.filter(v => v.dev === dev || v.drive === dev).map(v => v.drive).slice(0, 1)
      if (!drives.length) fail(dev === "--all" ? "no removable media" : "not a removable device: " + dev)
      let bad = null
      for (const d of drives) {
        const r = ejectDrive(d, list.volumes)
        if (r.code !== 0) bad = r
      }
      return acted(bad || { code: 0 }, json, "ejected " + drives.join(" "))
    }
    if (!list.volumes.some(v => v.dev === dev)) fail("not a removable device: " + dev)
    return acted(udisks(verb, dev), json, verb + "ed " + dev)
  }
  fail("usage: nagi media list|mount <dev>|unmount <dev>|eject <dev|--all> [--json]")
}

const [area, ...rest] = process.argv.slice(2)
const json = rest.includes("--json")
const words = rest.filter(w => w !== "--json")
const areas = { docker, tailscale, github, localsend, agents, media }
if (!areas[area]) fail("nagi-extra-applets: unknown command " + area)
await areas[area](words, json)
