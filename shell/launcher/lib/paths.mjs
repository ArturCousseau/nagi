// Where the launcher and its extensions keep state and caches: one place, so a test can
// prove nothing lands in the real home. Order, state: NAGI_STATE_DIR, else
// $XDG_STATE_HOME/nagi, else ~/.local/state/nagi; cache: $XDG_CACHE_HOME/nagi, else ~/.cache/nagi.
// Under the test guard (NAGI_TEST_GUARD=1, set by tests/env-guard.mjs and inherited by every
// process a test spawns) a path that resolves inside the REAL home (the passwd entry, not
// $HOME) throws: a test that forgot to redirect a folder fails instead of writing there.
import { join, resolve, sep } from "node:path"
import { homedir, userInfo } from "node:os"

export const HOME = process.env.HOME || homedir()

function realHome() {
  try { return userInfo().homedir } catch { return homedir() }
}

// the path itself, or throws under the guard when it is inside the real home
export function safe(path) {
  if (process.env.NAGI_TEST_GUARD !== "1") return path
  const real = realHome()
  const p = resolve(path)
  if (p === real || p.startsWith(real + sep))
    throw new Error("test guard: " + p + " is inside the real home (" + real + "): point NAGI_STATE_DIR / XDG_* / the feature's own variable at a temporary folder")
  return path
}

export function stateRoot() {
  if (process.env.NAGI_STATE_DIR) return safe(process.env.NAGI_STATE_DIR)
  return safe(join(process.env.XDG_STATE_HOME || join(HOME, ".local/state"), "nagi"))
}

// a feature's own folder: its override variable, else <state>/<name>
export function stateDir(name, override) {
  if (override && process.env[override]) return safe(process.env[override])
  return join(stateRoot(), name)
}

export function cacheRoot() {
  if (process.env.NAGI_CACHE_DIR) return safe(process.env.NAGI_CACHE_DIR)
  return safe(join(process.env.XDG_CACHE_HOME || join(HOME, ".cache"), "nagi"))
}

export function cacheDir(name, override) {
  if (override && process.env[override]) return safe(process.env[override])
  return join(cacheRoot(), name)
}

export function dataRoot() {
  return safe(process.env.XDG_DATA_HOME || join(HOME, ".local/share"))
}
