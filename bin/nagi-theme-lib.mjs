// Shared by `nagi theme …` (bin/nagi-theme*.mjs): paths, the state file <config>/theme.json
// ({ iconTheme, iconBase, folderColor, wallpaper, apps }) and file writes.
// Env (tests): NAGI_PATH, NAGI_CONFIG_DIR, XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_CACHE_HOME.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

export const home = process.env.HOME || ""
export const root = process.env.NAGI_PATH || fileURLToPath(new URL("..", import.meta.url))
export const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, ".config")
export const xdgData = process.env.XDG_DATA_HOME || path.join(home, ".local/share")
export const xdgCache = process.env.XDG_CACHE_HOME || path.join(home, ".cache")
export const configDir = process.env.NAGI_CONFIG_DIR || path.join(xdgConfig, "nagi")
export const stateFile = path.join(configDir, "theme.json")

export function fail(m) {
  console.error("nagi: theme: " + m)
  process.exit(1)
}
export const print = v => console.log(typeof v === "string" ? v : JSON.stringify(v))

export function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 15000 })
  return { code: r.error ? 127 : r.status, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }
}

export function read(file) {
  try { return fs.readFileSync(file, "utf8") } catch (e) { return null }
}

// the file a path leads to: a link (a config kept in a dotfiles repo) stays a link
export function target(file) {
  try { return fs.realpathSync(file) } catch (e) { return file }
}

export function writeFile(file, text) {
  const to = target(file)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  let mode
  try { mode = fs.statSync(to).mode & 0o777 } catch (e) { /* new */ }
  const tmp = to + ".nagi-tmp" + process.pid
  fs.writeFileSync(tmp, text)
  if (mode !== undefined) fs.chmodSync(tmp, mode)
  fs.renameSync(tmp, to)
}

export function readJson(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8"))
    return v && typeof v === "object" && !Array.isArray(v) ? v : {}
  } catch (e) { return {} }
}

export const readState = () => readJson(stateFile)

export function writeState(state) {
  writeFile(stateFile, JSON.stringify(state, null, 2) + "\n")
}

// A net, as the trash's: a nested session's Settings page must not write the real apps'
// files (they are the user's, not the nested one's). Test them with XDG_* of their own.
export function realInNested() {
  const real = os.userInfo().homedir
  return process.env.NAGI_NESTED === "1" && [[xdgConfig, ".config"], [xdgData, ".local/share"]].some(([dir, sub]) => path.resolve(dir) === path.join(real, sub))
}

export function refuseRealInNested() {
  if (realInNested())
    fail("nested session: this would change the real " + xdgConfig + " (set XDG_CONFIG_HOME and XDG_DATA_HOME to test folders)")
}
