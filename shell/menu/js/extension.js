// The contract of an external extension (docs/agents/menu.md): its manifest, how its
// backend is run and what its output means. Plain JS, no Qt globals, no imports.

var DEFAULT_TIMEOUT = 2000
var DEFAULT_MIN_QUERY = 2
var LIMIT = 50

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function int(v, fallback, min, max) {
  return typeof v === "number" && isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback
}

// one entry of `nagi menu extension list --json` { id, dir, manifest, missing, error }
// → { ext } or { error }
function parse(entry) {
  if (!isObject(entry) || typeof entry.id !== "string") return { error: "not an extension" }
  if (entry.error) return { error: entry.error }
  if (Array.isArray(entry.missing) && entry.missing.length > 0) return { error: "requires " + entry.missing.join(", ") }
  const m = entry.manifest
  if (!isObject(m)) return { error: "manifest.json is not an object" }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(entry.id) || (m.id !== undefined && m.id !== entry.id))
    return { error: "the id is the folder's name: lowercase letters, digits and -" }
  if (typeof m.title !== "string" || m.title === "") return { error: "the manifest has no title" }
  const backend = typeof m.backend === "string" && m.backend !== "" ? m.backend : "backend.sh"
  return {
    ext: {
      id: entry.id, title: m.title, icon: typeof m.icon === "string" ? m.icon : "apps",
      dir: entry.dir, backend: backend.charAt(0) === "/" ? backend : entry.dir + "/" + backend,
      rootSearch: m.rootSearch === true,
      minQuery: int(m.minQuery, DEFAULT_MIN_QUERY, 0, 100),
      timeoutMs: int(m.timeoutMs, DEFAULT_TIMEOUT, 100, 10000)
      // "view" is reserved for a screen of its own in QML: not read yet
    }
  }
}

// does the root's search run it?
function inRoot(ext, query) {
  return ext.rootSearch && query.trim().length >= Math.max(1, ext.minQuery)
}

// argv of one run: coreutils `timeout` holds the time limit and takes the backend's own
// children with it, on timeout and when the shell cancels it. context: "root" | "list"
function command(ext, query, context) {
  return ["timeout", "--kill-after=1", (ext.timeoutMs / 1000).toFixed(3), ext.backend,
          JSON.stringify({ query: query, context: context, limit: LIMIT })]
}

// a finished run → { items: [as written] } or { error }
function interpret(ext, code, stdout, stderr) {
  if (code === 124 || code === 137) return { error: "timed out after " + ext.timeoutMs + " ms" }
  if (code !== 0) {
    const first = String(stderr || "").trim().split("\n")[0]
    return { error: "exited with " + code + (first ? ": " + first : "") }
  }
  let v
  try {
    v = JSON.parse(stdout)
  } catch (e) {
    return { error: "invalid JSON (" + e.message + ")" }
  }
  if (!isObject(v) || !Array.isArray(v.items)) return { error: "the output is not { \"items\": [...] }" }
  return { items: v.items.slice(0, LIMIT) }
}
