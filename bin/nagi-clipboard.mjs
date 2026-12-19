#!/usr/bin/env node
// nagi clipboard: the history's side that isn't the launcher (docs/agents/clipboard.md).
//   store            what `wl-paste --watch` runs: the clipboard on stdin → cliphist, unless it
//                    is a password (CLIPBOARD_STATE=sensitive, x-kde-passwordManagerHint =
//                    secret, a password manager focused), an image with images off, empty
//   status [--json]  cliphist there, the service running, entries, the folder, Vicinae's history
//   wipe             clears the history (the launcher asks first; this does not)
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import * as clip from "../shell/launcher/lib/clipboard.mjs"

const [cmd, ...rest] = process.argv.slice(2)

function sh(bin, args) {
  const r = spawnSync(bin, args, { encoding: "utf8", timeout: 2000 })
  return r.status === 0 ? r.stdout : ""
}

function focusedClass() {
  try {
    return String(JSON.parse(sh("hyprctl", ["activewindow", "-j"]) || "{}").class || "")
  } catch {
    return ""
  }
}

function readStdin() {
  try {
    return readFileSync(0)
  } catch {
    return Buffer.alloc(0)
  }
}

function store() {
  const data = readStdin()
  const prefs = clip.preferences()
  // what the clipboard offers is asked only when the cheaper answers didn't settle it
  const env = { state: process.env.CLIPBOARD_STATE || "", types: [], hint: "", app: focusedClass() }
  if (env.state === "") {
    env.types = sh("wl-paste", ["--list-types"]).split("\n").filter(Boolean)
    if (env.types.includes("x-kde-passwordManagerHint")) env.hint = sh("wl-paste", ["--no-newline", "--type", "x-kde-passwordManagerHint"])
  }
  const why = clip.refusal(data, prefs, env)
  if (why !== "") {
    if (process.env.NAGI_CLIPBOARD_VERBOSE) console.error("clipboard: not stored (" + why + ")")
    return 0
  }
  if (!clip.available()) {
    console.error("clipboard: cliphist is not installed (sudo pacman -S cliphist)")
    return 1
  }
  const at = process.env.NAGI_NOW ? Number(process.env.NAGI_NOW) * 1000 : Date.now()
  const r = clip.store(data, prefs.keep)
  if (r.status !== 0) {
    console.error("clipboard: cliphist store failed: " + String(r.stderr || "").trim())
    return 1
  }
  const top = clip.list(10)[0]
  if (top) clip.remember(top.id, at, env.app)
  return 0
}

function status(json) {
  const have = clip.available()
  const unit = spawnSync("systemctl", ["--user", "is-active", "nagi-clipboard.service"], { encoding: "utf8" })
  const vicinae = spawnSync("pgrep", ["-x", "vicinae"], { stdio: "ignore" }).status === 0
  const out = { cliphist: have, service: String(unit.stdout || "").trim() || "unknown", dir: clip.dbDir(),
                entries: have ? clip.list(10).length : 0, vicinaeRunning: vicinae, preferences: clip.preferences() }
  if (json) console.log(JSON.stringify(out))
  else {
    console.log("cliphist:  " + (have ? "installed" : "missing (sudo pacman -S cliphist)"))
    console.log("service:   " + out.service + " (nagi-clipboard.service)")
    console.log("history:   " + out.entries + " entries in " + out.dir)
    console.log("vicinae:   " + (vicinae ? "running: it keeps a history of its own (see docs/agents/clipboard.md)" : "not running"))
  }
  return 0
}

let code = 0
if (cmd === "store") code = store()
else if (cmd === "status") code = status(rest[0] === "--json")
else if (cmd === "wipe") code = clip.wipe() ? 0 : 1
else {
  console.error("usage: nagi clipboard watch | store | status [--json] | wipe")
  code = 2
}
process.exit(code)
