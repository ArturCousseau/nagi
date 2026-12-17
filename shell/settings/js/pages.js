// The settings pages: default/nagi/settings-pages/*.json with the user's
// <config>/settings-pages/*.json on top, merged by id (as menu.json), then checked.
// The contract is in docs/agents/settings.md. Plain JS, no Qt globals, no imports
// (tests/settings/pages.test.mjs).

var TYPES = ["toggle", "select", "slider", "text", "folder", "link", "button", "info"]
// row types that hold a value; the others only act or show
var VALUE_TYPES = ["toggle", "select", "slider", "text", "folder"]
// the config files a key may name: <config>/<name>.json
var FILES = ["settings", "dock", "hypr"]

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function isText(v) {
  return typeof v === "string" && v !== ""
}

function copy(v) {
  return JSON.parse(JSON.stringify(v))
}

function indexOfId(list, id) {
  for (let i = 0; i < list.length; i++)
    if (list[i].id === id) return i
  return -1
}

// "dock.autohide" → { file: "dock", path: ["autohide"] }, or null
function parseKey(key) {
  if (typeof key !== "string") return null
  const parts = key.split(".")
  if (parts.length < 2 || FILES.indexOf(parts[0]) < 0) return null
  for (const p of parts)
    if (!/^([A-Za-z][A-Za-z0-9_-]*|[0-9]+)$/.test(p) || p === "constructor" || p === "prototype") return null
  return { file: parts[0], path: parts.slice(1) }
}

// ── merge ───────────────────────────────────────────────────────────────

// the item `id` (moved after `after`: "" = first); unknown `after`: left where it is
function move(list, id, after, say) {
  if (after !== "" && (after === id || indexOfId(list, after) < 0)) {
    say("'" + id + "': can't go after '" + after + "' (left where it is)")
    return
  }
  const node = list.splice(indexOfId(list, id), 1)[0]
  list.splice(after === "" ? 0 : indexOfId(list, after) + 1, 0, node)
}

// a user list (sections of a page, or rows of a section) over the base one, by id.
// `merge(node, u)` puts one user entry's fields on the node.
function mergeList(list, user, where, say, find, merge) {
  const moves = []
  for (const u of user) {
    if (!isObject(u) || !isText(u.id)) {
      say(where + ": an entry without an id (ignored)")
      continue
    }
    let at = find(u.id)
    if (!at) {
      list.push({ id: u.id })
      at = { list: list, i: list.length - 1 }
    }
    if (u.hidden === true) {
      at.list.splice(at.i, 1)
      continue
    }
    merge(at.list[at.i], u)
    if (typeof u.after === "string") moves.push({ list: at.list, id: u.id, after: u.after })
  }
  for (const m of moves) move(m.list, m.id, m.after, say)
}

function assign(node, u, skip) {
  for (const k of Object.keys(u))
    if (k !== "id" && k !== "after" && k !== "hidden" && skip.indexOf(k) < 0) node[k] = u[k]
}

function mergePage(page, u, say) {
  assign(page, u, ["sections"])
  if (u.sections === undefined) return
  if (!Array.isArray(u.sections)) {
    say(page.id + ": sections is not a list (ignored)")
    return
  }
  if (!Array.isArray(page.sections)) page.sections = []
  const sections = page.sections
  const findSection = id => {
    const i = indexOfId(sections, id)
    return i < 0 ? null : { list: sections, i: i }
  }
  // a row id is unique in its page: a user row finds it in any section
  const findRow = id => {
    for (const s of sections) {
      const i = indexOfId(Array.isArray(s.rows) ? s.rows : [], id)
      if (i >= 0) return { list: s.rows, i: i }
    }
    return null
  }
  mergeList(sections, u.sections, page.id, say, findSection, (section, us) => {
    assign(section, us, ["rows"])
    if (us.rows === undefined) return
    if (!Array.isArray(us.rows)) {
      say(page.id + "." + section.id + ": rows is not a list (ignored)")
      return
    }
    if (!Array.isArray(section.rows)) section.rows = []
    mergeList(section.rows, us.rows, page.id, say, findRow, (row, ur) => {
      // where a row's value comes from is one thing: the user's replaces the default's
      if (ur.key !== undefined) { delete row.get; delete row.set }
      if (ur.get !== undefined || ur.set !== undefined) delete row.key
      assign(row, ur, [])
    })
  })
}

// base, user: lists of page objects → a new list (not yet checked)
function mergePages(base, user, warn) {
  const say = warn || (() => {})
  const out = []
  for (const list of [base || [], user || []]) {
    for (const u of list) {
      if (!isObject(u) || !isText(u.id)) {
        say("a page without an id (ignored)")
        continue
      }
      let i = indexOfId(out, u.id)
      if (u.hidden === true) {
        if (i >= 0) out.splice(i, 1)
        continue
      }
      if (i < 0) {
        out.push({ id: u.id })
        i = out.length - 1
      }
      mergePage(out[i], copy(u), say)
    }
  }
  return out
}

// ── checks ──────────────────────────────────────────────────────────────

function isNagi(command) {
  return typeof command === "string" && /^nagi(\s|$)/.test(command)
}

// a list of { value, label } (an optionsCommand's output too) → why it isn't one, or ""
function optionsError(options) {
  if (!Array.isArray(options)) return "options are not a list"
  for (const o of options)
    if (!isObject(o) || ["string", "number", "boolean"].indexOf(typeof o.value) < 0 || !isText(o.label))
      return "an option without value and label"
  return ""
}

// `requires`: the commands a row needs in PATH (plain names)
function requiresError(list) {
  if (!Array.isArray(list) || !list.every(c => typeof c === "string" && /^[A-Za-z0-9._+-]+$/.test(c)))
    return "requires is a list of command names"
  return ""
}

// why a row can't be used, or ""
function rowError(r) {
  if (TYPES.indexOf(r.type) < 0) return "type is not one of " + TYPES.join(", ")
  if (!isText(r.label)) return "no label"
  for (const k of ["command", "get", "set", "detailCommand"])
    if (r[k] !== undefined && !isNagi(r[k])) return k + " is not a `nagi …` command"
  if (r.key !== undefined && !parseKey(r.key)) return "key '" + r.key + "' (<" + FILES.join("|") + ">.<name>)"
  if (VALUE_TYPES.indexOf(r.type) >= 0) {
    const cmd = r.get !== undefined || r.set !== undefined
    if (r.key !== undefined ? cmd : !(r.get !== undefined && r.set !== undefined))
      return "needs either key, or get and set"
    if (r.set !== undefined && !/(^|\s)\{value\}(\s|$)/.test(r.set)) return "set has no {value} word"
  }
  if (r.type === "select") {
    if (r.optionsCommand !== undefined) {
      if (!isNagi(r.optionsCommand)) return "optionsCommand is not a `nagi …` command"
      if (r.options !== undefined) return "needs either options or optionsCommand"
    } else {
      if (!Array.isArray(r.options) || r.options.length === 0) return "no options"
      const why = optionsError(r.options)
      if (why) return why
    }
  }
  if (r.emptyLabel !== undefined && !isText(r.emptyLabel)) return "emptyLabel must be text"
  if (r.requires !== undefined && requiresError(r.requires)) return requiresError(r.requires)
  if (r.type === "slider") {
    if (![r.min, r.max, r.step].every(v => typeof v === "number" && isFinite(v))) return "needs min, max and step"
    if (!(r.min < r.max) || !(r.step > 0)) return "needs min < max and step > 0"
  }
  if ((r.type === "text" || r.type === "folder") && r.pattern !== undefined) {
    try { new RegExp(r.pattern) } catch (e) { return "pattern is not a regular expression" }
  }
  if (r.type === "link" && isText(r.page) === (r.command !== undefined)) return "needs either page or command"
  if (r.type === "button") {
    if (r.command === undefined) return "no command"
    if (r.buttonLabel !== undefined && !isText(r.buttonLabel)) return "buttonLabel must be text"
    if (r.confirm !== undefined && !(isObject(r.confirm) && isText(r.confirm.title) && isText(r.confirm.button)))
      return "confirm needs title and button"
  }
  if (r.type === "info" && (r.command !== undefined) === (r.key !== undefined)) return "needs either command or key"
  return ""
}

// merged pages → the usable ones, in order (order, then title); bad rows and pages dropped
// with a warning
function checkPages(pages, warn) {
  const say = warn || (() => {})
  const out = []
  for (const p of pages) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id)) { say("page '" + p.id + "': id is lowercase letters, digits and - (ignored)"); continue }
    if (!isText(p.title)) { say("page '" + p.id + "': no title (ignored)"); continue }
    const page = copy(p)
    if (typeof page.order !== "number") page.order = 1000
    for (const k of ["placeholder", "view", "kanji", "icon"])
      if (page[k] !== undefined && !isText(page[k])) { say("page '" + p.id + "': " + k + " is not text (ignored)"); delete page[k] }
    if (page.symbol !== undefined && typeof page.symbol !== "boolean") { say("page '" + p.id + "': symbol is not true or false (ignored)"); delete page.symbol }
    if (page.command !== undefined && !isNagi(page.command)) {
      say("page '" + p.id + "': command is not a `nagi …` command (ignored)")
      delete page.command
    }
    if (page.refresh !== undefined && !(typeof page.refresh === "number" && page.refresh > 0)) {
      say("page '" + p.id + "': refresh is seconds > 0 (ignored)")
      delete page.refresh
    }
    page.sections = (Array.isArray(p.sections) ? p.sections : []).map(s => {
      const section = copy(s)
      let needs = []
      if (section.requires !== undefined) {
        if (requiresError(section.requires)) say("section '" + page.id + "." + section.id + "': requires is a list of command names (ignored)")
        else needs = section.requires
        delete section.requires
      }
      section.rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => {
        const at = "row '" + page.id + "." + (r && r.id) + "'"
        if (!isObject(r) || !isText(r.id)) { say(page.id + ": a row without an id (ignored)"); return false }
        const why = rowError(r)
        if (why) { say(at + ": " + why + " (ignored)"); return false }
        return true
      }).map(r => {
        // a section's `requires` goes onto each of its rows
        if (needs.length === 0) return r
        const row = copy(r)
        row.requires = needs.concat((row.requires || []).filter(c => needs.indexOf(c) < 0))
        return row
      })
      return section
    }).filter(s => s.rows.length > 0)
    out.push(page)
  }
  const ids = out.map(p => p.id)
  for (const p of out)
    if (p.parent !== undefined && (p.parent === p.id || ids.indexOf(p.parent) < 0)) {
      say("page '" + p.id + "': no parent page '" + p.parent + "' (shown at the top level)")
      delete p.parent
    }
  return out.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
}

function build(base, user, warn) {
  return checkPages(mergePages(base, user, warn), warn)
}

// ── looking up ──────────────────────────────────────────────────────────

function rowsOf(page) {
  return page.sections.reduce((all, s) => all.concat(s.rows), [])
}

// what `nagi settings get|set|reset <name>` names: a key a row declares, or "<page>.<row>"
// for a row that runs commands → { row, page } or null
function findRow(pages, name) {
  for (const page of pages)
    for (const row of rowsOf(page))
      if (row.key === name && VALUE_TYPES.indexOf(row.type) >= 0) return { page: page, row: row }
  for (const page of pages)
    for (const row of rowsOf(page))
      if (page.id + "." + row.id === name) return { page: page, row: row }
  return null
}
