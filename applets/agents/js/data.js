// Agents applet: Claude Code's and Codex's local files → sessions and today's tokens.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

// "claude-sonnet-5-5" → "Sonnet 5.5"; anything else as it is
function modelName(id) {
  const s = String(id || "")
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(s)
  if (!m) return s
  return m[1].charAt(0).toUpperCase() + m[1].slice(1) + " " + m[2] + (m[3] ? "." + m[3] : "")
}

function baseName(path) {
  const parts = String(path || "").split("/").filter(Boolean)
  return parts.length ? parts[parts.length - 1] : "/"
}

// one transcript: { title, model, usage: [{ key, session, input, output, cacheWrite,
// cacheRead }] } from the assistant lines since `since` (ms). A message is written once per
// content block with the same usage: one entry per message id + request id
function transcript(text, since) {
  let title = "", custom = "", model = ""
  const seen = {}
  String(text || "").split("\n").forEach(line => {
    if (line === "" || (line.indexOf("\"assistant\"") < 0 && line.indexOf("-title\"") < 0)) return
    let e
    try { e = JSON.parse(line) } catch (err) { return }
    if (e.type === "ai-title") title = e.aiTitle || title
    if (e.type === "custom-title") custom = e.customTitle || custom
    if (e.type !== "assistant" || !e.message || !e.message.usage) return
    if (e.message.model && e.message.model !== "<synthetic>" && !e.isSidechain) model = e.message.model
    if (!(Date.parse(e.timestamp) >= since)) return
    const u = e.message.usage
    const key = (e.message.id || "") + " " + (e.requestId || e.uuid || "")
    seen[key] = { key: key, session: String(e.sessionId || ""), input: u.input_tokens || 0, output: u.output_tokens || 0,
      cacheWrite: u.cache_creation_input_tokens || 0, cacheRead: u.cache_read_input_tokens || 0 }
  })
  return { title: custom || title, model: model, usage: Object.keys(seen).map(k => seen[k]) }
}

// usage entries of every transcript → { sessions, tokens (input + output + cache writes),
// cacheRead }; a message copied into a resumed session counts once
function totals(entries) {
  const seen = {}, sessions = {}
  let tokens = 0, cacheRead = 0
  entries.forEach(u => {
    if (seen[u.key]) return
    seen[u.key] = true
    sessions[u.session] = true
    tokens += u.input + u.output + u.cacheWrite
    cacheRead += u.cacheRead
  })
  return { sessions: Object.keys(sessions).length, tokens: tokens, cacheRead: cacheRead }
}

// a Codex rollout: the last token_count's running total since `since`
function codexRollout(text, since) {
  let tokens = 0, cached = 0, today = false, cwd = ""
  String(text || "").split("\n").forEach(line => {
    if (line === "") return
    let e
    try { e = JSON.parse(line) } catch (err) { return }
    const p = e.payload || {}
    if (e.type === "session_meta") cwd = p.cwd || cwd
    if (Date.parse(e.timestamp) >= since) today = true
    const total = p.type === "token_count" && p.info && p.info.total_token_usage
    if (total) {
      cached = total.cached_input_tokens || 0
      tokens = Math.max(0, (total.input_tokens || 0) - cached) + (total.output_tokens || 0)
    }
  })
  return { today: today, tokens: tokens, cacheRead: cached, cwd: cwd }
}

function count(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + " M"
  if (n >= 1000) return Math.round(n / 1000) + " k"
  return String(n || 0)
}

function duration(from, now) {
  const min = Math.max(0, Math.floor((now - from) / 60000))
  if (min < 60) return Math.max(1, min) + " min"
  if (min < 1440) return Math.floor(min / 60) + " h"
  return Math.floor(min / 1440) + " d"
}
