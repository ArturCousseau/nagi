#!/usr/bin/env node
// `nagi monitor list | status | apply | keep | revert | profile …` (docs/agents/monitors.md):
// hyprctl for the monitors, hyprmoncfgd (its Unix socket) for changes and profiles. The
// rules and the guards are in shell/js/monitors.js (pure).
// NAGI_PATH: the repo; NAGI_MONITOR_SOCKET: another daemon (nested: required).
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import vm from "node:vm"
import { spawn, spawnSync } from "node:child_process"

const root = process.env.NAGI_PATH || path.resolve(import.meta.dirname, "..")
const nested = process.env.NAGI_NESTED === "1"
const M = vm.createContext({})
vm.runInContext(fs.readFileSync(path.join(root, "shell/js/monitors.js"), "utf8"), M, { filename: "js/monitors.js" })
// values made inside the vm context, as this realm's own
const own = v => JSON.parse(JSON.stringify(v))

class Failure extends Error {}
const fail = m => { throw new Failure(m) }

// ── daemon ──────────────────────────────────────────────────────────────

// hyprmoncfgd's protocol: one JSON object per line
function connect() {
  const s = own(M.socketPath(process.env))
  if (s.error) fail(s.error)
  const hint = nested ? "a test hyprmoncfgd, for this nested session" : "systemctl --user start hyprmoncfgd"
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(s.path)
    const waiting = new Map()
    let buffer = "", next = 0
    const lost = () => {
      for (const w of waiting.values()) w.reject(new Failure("hyprmoncfgd closed the connection"))
      waiting.clear()
    }
    sock.setEncoding("utf8")
    sock.on("data", d => {
      buffer += d
      let i
      while ((i = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, i)
        buffer = buffer.slice(i + 1)
        let msg
        try { msg = JSON.parse(line) } catch { continue }
        const w = msg.type === "response" && waiting.get(msg.id)
        if (!w) continue
        waiting.delete(msg.id)
        if (msg.error) w.reject(new Failure("hyprmoncfgd: " + msg.error.message))
        else w.resolve(msg.result)
      }
    })
    sock.on("close", lost)
    sock.once("error", () => reject(new Failure("hyprmoncfgd is not running (" + hint + ")")))
    sock.once("connect", () => {
      sock.on("error", lost)
      resolve({
        call(method, params) {
          const id = String(++next)
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Failure("hyprmoncfgd didn't answer " + method)), 15000)
            waiting.set(id, {
              resolve: v => { clearTimeout(timer); res(v) },
              reject: e => { clearTimeout(timer); rej(e) }
            })
            sock.write(JSON.stringify({ type: "request", protocol_version: 1, id, method, params }) + "\n")
          })
        },
        close: () => sock.end()
      })
    })
  })
}

// the daemon's status; in nested, refused unless it sees only nested outputs
async function status(d) {
  const st = await d.call("status")
  if (nested) {
    const e = M.nestedError(st.monitors || [])
    if (e) fail(e)
  }
  return st
}

// everything a change needs: status, the live layout, the saved profiles, the modes
async function state(d) {
  const st = await status(d)
  const ed = await d.call("editor_state")
  const modes = {}
  for (const x of ed.displays || []) modes[x.key] = x.available_modes || []
  return { st, live: ed.profile, profiles: ed.profiles || [], displays: ed.displays || [], modes }
}

function pendingOf(st) {
  const p = st.daemon && st.daemon.preview
  if (!p) return null
  const left = Math.max(0, Math.ceil((Date.parse(p.deadline) - Date.now()) / 1000))
  return { id: p.transaction_id, profile: p.profile_name, deadline: p.deadline, secondsLeft: left, saves: !!p.save_on_commit }
}

// ── the shell ───────────────────────────────────────────────────────────

function scaleChanged() {
  spawnSync(path.join(root, "bin/nagi"), ["monitor", "scale-changed"], { stdio: "ignore", timeout: 5000 })
}

// the daemon reverts by itself at the deadline: tell the shell then, from a process that
// outlives this one
function scaleChangedLater(ms) {
  spawn(process.execPath, [import.meta.filename, "_settle", String(ms)], { detached: true, stdio: "ignore" }).unref()
}

// ── commands ────────────────────────────────────────────────────────────

async function list(json) {
  const r = spawnSync("hyprctl", ["-j", "monitors", "all"], { encoding: "utf8", timeout: 5000 })
  if (r.status !== 0) fail("hyprctl monitors failed: " + (r.stderr || r.stdout || r.error?.message || "").trim())
  let scales = {}
  try {
    const d = await connect()
    try {
      for (const x of (await state(d)).displays) scales[x.key] = x.scale_options || []
    } finally { d.close() }
  } catch (e) {
    if (!(e instanceof Failure)) throw e // no daemon: the list still works, without scales
  }
  const out = JSON.parse(r.stdout).filter(m => m.name !== "FALLBACK").map(m => {
    const key = M.identity(m)
    return {
      port: m.name, key, make: m.make, model: m.model, serial: m.serial, description: m.description,
      active: !m.disabled, focused: !!m.focused,
      mode: M.modeString({ width: m.width, height: m.height, refresh: m.refreshRate }),
      width: m.width, height: m.height, refresh: m.refreshRate,
      x: m.x, y: m.y, scale: m.scale, transform: m.transform,
      modes: m.availableModes || [], scales: scales[key] || []
    }
  })
  if (json) return console.log(JSON.stringify(out))
  for (const m of out)
    console.log(m.port.padEnd(12) + (m.active ? "" : "(off) ") + m.mode + "  at " + m.x + "x" + m.y + "  scale " + m.scale
      + (m.transform ? "  transform " + m.transform : "") + "  " + m.key)
}

async function showStatus(d, json) {
  const st = await status(d)
  const out = {
    active: st.active_profile?.name || "", recommended: st.recommended_profile?.name || "",
    override: st.daemon.profile_override || "", pending: pendingOf(st)
  }
  if (json) return console.log(JSON.stringify(out))
  console.log("profile: " + (out.active || "(none saved matches)"))
  if (out.pending) console.log("pending: reverts in " + out.pending.secondsLeft + " s (nagi monitor keep | revert)")
}

// preview `params`: the daemon applies it and puts the old layout back unless kept
async function preview(d, params, rescale) {
  const r = await d.call("preview", { ...params, timeout_seconds: M.PREVIEW_SECONDS })
  if (rescale) {
    scaleChanged()
    scaleChangedLater(Math.max(0, Date.parse(r.deadline) - Date.now()) + 1500)
  }
  console.log("nagi: applied; reverts in " + M.PREVIEW_SECONDS + " s unless `nagi monitor keep`" + (nested ? "" : " --real"))
}

function noPending(st) {
  if (pendingOf(st)) fail("a change is already waiting: `nagi monitor keep` or `nagi monitor revert` first")
}

async function apply(d, args) {
  const parsed = own(M.parseArgs(args))
  if (parsed.error) fail(parsed.error)
  const s = await state(d)
  noPending(s.st)
  const r = own(M.applyChanges(s.live, parsed.changes, s.modes))
  if (r.errors.length) fail(r.errors.join("; "))
  const name = M.targetProfile(s.profiles, s.st.monitors, s.st.active_profile?.name, s.st.recommended_profile?.name)
  const profile = M.namedProfile(name, r.profile, s.profiles.find(p => p.name === name))
  await preview(d, { profile: own(profile), save_on_commit: true }, r.scaleChanged)
}

// Before a keep writes into a profile: a copy of its file, one per profile and day, in
// <profiles>/../nagi-backup/<name>.<YYYY-MM-DD>.json (the first of the day is kept); then
// that folder's backups older than 14 days go, the newest of each profile always stays.
// NAGI_MONITOR_PROFILES: the daemon's profiles folder (nested: its own; tests).
function backupProfile(name) {
  const dir = process.env.NAGI_MONITOR_PROFILES
    || path.join(process.env.XDG_CONFIG_HOME || path.join(process.env.HOME, ".config"), "hyprmoncfg/profiles")
  const src = path.join(dir, name + ".json")
  if (!fs.existsSync(src)) return
  const out = path.join(dir, "..", "nagi-backup")
  const day = new Date().toISOString().slice(0, 10)
  const dst = path.join(out, name + "." + day + ".json")
  fs.mkdirSync(out, { recursive: true })
  if (!fs.existsSync(dst)) fs.copyFileSync(src, dst)
  console.log("nagi: backup " + dst)
  pruneBackups(out, day)
}

// only <name>.<YYYY-MM-DD>.json files, only in that folder (no subfolders, no links followed)
function pruneBackups(dir, today) {
  let names = []
  try {
    names = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name)
  } catch (e) {
    return
  }
  for (const f of own(M.staleBackups(names, today))) {
    try {
      fs.unlinkSync(path.join(dir, f))
      console.log("nagi: old backup removed " + f)
    } catch (e) {
      console.error("nagi: can't remove " + f + ": " + e.message)
    }
  }
}

async function keep(d) {
  const st = await status(d)
  const p = pendingOf(st) || fail("nothing to keep")
  if (p.saves) backupProfile(p.profile)
  await d.call("commit", { transaction_id: p.id, save: p.saves })
  console.log("nagi: kept" + (p.saves ? ", saved in profile \"" + p.profile + "\"" : ""))
}

async function revert(d) {
  const st = await status(d)
  const p = pendingOf(st) || fail("nothing to revert")
  await d.call("revert", { transaction_id: p.id })
  scaleChanged()
  console.log("nagi: reverted")
}

async function profile(d, action, name, json) {
  const s = await state(d)
  const saved = s.profiles.find(p => p.name === name)
  if (action === "list") {
    const out = s.profiles.map(p => {
      const fit = own(M.profileFit(p, s.st.monitors))
      return {
        name: p.name, active: s.st.active_profile?.name === p.name, recommended: s.st.recommended_profile?.name === p.name,
        usable: fit.on.length > 0, exact: fit.exact, missing: fit.missing, extra: fit.extra,
        outputs: p.outputs.map(o => ({ key: M.keyOf(o), port: o.name, enabled: o.enabled !== false, mode: o.mode, x: o.x, y: o.y, scale: o.scale, transform: o.transform || 0 }))
      }
    })
    if (json) return console.log(JSON.stringify(out))
    if (!out.length) return console.log("no saved profiles")
    for (const p of out)
      console.log((p.active ? "* " : "  ") + p.name + (p.exact ? "  (these monitors)" : p.usable ? "  (partly)" : "  (other monitors)"))
    return
  }
  if (action === "save") {
    const e = M.nameError(name)
    if (e) fail(e)
    noPending(s.st)
    await d.call("save", { profile: own(M.namedProfile(name, s.live, saved)) })
    return console.log("nagi: profile \"" + name + "\" saved")
  }
  if (!saved) fail("no profile \"" + name + "\"")
  if (action === "delete") {
    noPending(s.st)
    await d.call("delete", { name })
    return console.log("nagi: profile \"" + name + "\" deleted")
  }
  noPending(s.st)
  if (!M.profileFit(saved, s.st.monitors).on.length) fail("profile \"" + name + "\" turns on none of the connected monitors")
  const scale = saved.outputs.some(o => {
    const now = M.findOutput(s.live.outputs, M.keyOf(o))
    return now && now.scale !== o.scale
  })
  await preview(d, { profile_name: name }, scale)
}

const USAGE = "usage: nagi monitor list [--json] | status [--json] | apply <monitor> [--mode WxH[@R]] [--position XxY] "
  + "[--scale S] [--transform 0-7] [--on|--off] | apply '<json>' | keep | revert | profile list [--json] | "
  + "profile save|apply|delete <name>   (outside nested, changes need --real)"

async function main(argv) {
  const real = argv.includes("--real")
  const json = argv.includes("--json")
  const [verb, ...rest] = argv.filter(a => a !== "--real" && a !== "--json")
  if (verb === "_settle") {
    await new Promise(r => setTimeout(r, Number(rest[0]) || 0))
    return scaleChanged()
  }
  if (verb === "list" && !rest.length) return list(json)
  const command = verb === "profile" ? "profile " + rest[0] : verb
  const known = verb === "apply"
    || (["status", "keep", "revert"].includes(verb) && !rest.length)
    || (command === "profile list" && rest.length === 1)
    || (["profile save", "profile apply", "profile delete"].includes(command) && rest.length === 2)
  if (!known) fail(USAGE)
  const refused = M.realError(command, nested, real)
  if (refused) fail(refused)
  const d = await connect()
  try {
    if (verb === "status") await showStatus(d, json)
    else if (verb === "apply") await apply(d, rest)
    else if (verb === "keep") await keep(d)
    else if (verb === "revert") await revert(d)
    else await profile(d, rest[0], rest[1], json)
  } finally { d.close() }
}

main(process.argv.slice(2)).catch(e => {
  console.error("nagi: monitor: " + (e instanceof Failure ? e.message : e.stack))
  process.exitCode = 1
})
