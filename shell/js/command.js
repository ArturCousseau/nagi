// A menu node's command line ("nagi capture region") as the argv the shell runs: no shell,
// only words and quotes. Plain JS, no Qt globals, no imports.

// words, with '…', "…" and backslash as a shell reads them. null: a quote left open
function split(line) {
  const out = []
  let word = null
  let quote = ""
  const s = String(line || "")
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i)
    if (quote !== "") {
      if (c === quote) quote = ""
      else if (c === "\\" && quote === "\"" && i + 1 < s.length) word += s.charAt(++i)
      else word += c
    } else if (c === "'" || c === "\"") {
      quote = c
      word = word || ""
    } else if (c === "\\" && i + 1 < s.length) {
      word = (word || "") + s.charAt(++i)
    } else if (/\s/.test(c)) {
      if (word !== null) out.push(word)
      word = null
    } else {
      word = (word || "") + c
    }
  }
  if (quote !== "") return null
  if (word !== null) out.push(word)
  return out
}

// → { argv } (argv[0] = nagiPath, "~" expanded to home) or { error }
function resolve(line, nagiPath, home) {
  const w = split(line)
  if (w === null) return { error: "a quote is left open in: " + line }
  if (w.length === 0 || w[0] !== "nagi") return { error: "not a nagi command: " + line }
  const rest = w.slice(1).map(a => a === "~" ? home : a.indexOf("~/") === 0 ? home + a.slice(1) : a)
  return { argv: [nagiPath].concat(rest) }
}
