// The settings pages: default/nagi/settings-pages/*.json with the user's
// <config>/settings-pages/*.json on top, merged by id (as menu.json), then checked.
// The contract is in docs/agents/settings.md. Plain JS, no Qt globals, no imports
// (tests/settings/pages.test.mjs).

var TYPES = ["toggle", "select", "slider", "text", "folder", "link", "button", "info", "keys"]
// row types that hold a value; the others only act or show
var VALUE_TYPES = ["toggle", "select", "slider", "text", "folder"]
// the config files a key may name: <config>/<name>.json
var FILES = ["settings", "dock", "hypr"]

// the sidebar's groups, in order ("": no label, a line above it). A page without one goes to the
// end of the first
var GROUPS = [{ id: "system", title: "System" }, { id: "shell", title: "Shell" }, { id: "nagi", title: "" }]
// the colors a page's icon can take (theme.json color.tint*)
var TINTS = ["neutral", "blue", "cyan", "purple", "green", "orange", "yellow"]
// Pages that were split (46a): the old id still names its rows, and a user page with it still
// changes them. `open`: the page it opens; rows and sections: where each one is now
var ALIASES = {
  language: {
    open: "general", title: "Language & region",
    sections: { language: ["general", "language"], region: ["datetime", "region"] },
    rows: { language: ["general", "language"], timezone: ["datetime", "region"], clock: ["datetime", "region"], weekStart: ["datetime", "region"] }
  }
}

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

function aliasOf(id) {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(ALIASES, id) ? ALIASES[id] : null
}

// the page an id opens: itself, or the page an old id became
function resolveId(id) {
  const a = aliasOf(id)
  return a ? a.open : id
}

// a user page with an old id → the same changes as pages with the new ones: each row goes where
// that row is now, a new row where its section is, a new section on the page the id opens.
// What named the old page as a whole (title, icon, order…) has no page to go to: a warning.
function splitAlias(u, say) {
  const alias = ALIASES[u.id]
  const out = []
  const sectionOf = (page, id) => {
    let p = out.find(x => x.id === page)
    if (!p) {
      p = { id: page, sections: [] }
      out.push(p)
    }
    let s = p.sections.find(x => x.id === id)
    if (!s) {
      s = { id: id }
      p.sections.push(s)
    }
    return s
  }
  if (u.hidden === true) {
    // the page made of it goes; on the page shared with others only its section does
    for (const id of Object.keys(alias.sections)) {
      const to = alias.sections[id]
      if (to[0] === alias.open) sectionOf(to[0], to[1]).hidden = true
      else out.push({ id: to[0], hidden: true })
    }
    return out
  }
  const lost = Object.keys(u).filter(k => k !== "id" && k !== "sections")
  if (lost.length) say("page '" + u.id + "' is now part of others: its " + lost.join(", ") + " (ignored)")
  if (u.sections === undefined) return out
  if (!Array.isArray(u.sections)) {
    say(u.id + ": sections is not a list (ignored)")
    return out
  }
  for (const us of u.sections) {
    if (!isObject(us) || !isText(us.id)) {
      say(u.id + ": an entry without an id (ignored)")
      continue
    }
    const home = alias.sections[us.id] || [alias.open, us.id]
    assign(sectionOf(home[0], home[1]), us, ["rows"])
    for (const k of ["after", "hidden"])
      if (us[k] !== undefined) sectionOf(home[0], home[1])[k] = us[k]
    if (us.rows === undefined) continue
    if (!Array.isArray(us.rows)) {
      say(u.id + "." + us.id + ": rows is not a list (ignored)")
      continue
    }
    for (const r of us.rows) {
      const to = isObject(r) && Object.prototype.hasOwnProperty.call(alias.rows, r.id) ? alias.rows[r.id] : home
      const s = sectionOf(to[0], to[1])
      if (!s.rows) s.rows = []
      s.rows.push(r)
    }
  }
  return out
}

// base, user: lists of page objects → a new list (not yet checked)
function mergePages(base, user, warn) {
  const say = warn || (() => {})
  const out = []
  const mine = (user || []).reduce((all, u) => all.concat(isObject(u) && aliasOf(u.id) ? splitAlias(u, say) : [u]), [])
  for (const list of [base || [], mine]) {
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

// `hardware` of a page, a section or a row: it is there only on a machine that has it
// (bin/nagi-settings.mjs looks)
const HARDWARE = ["battery", "bluetooth", "wifi", "camera"]
function hardwareError(h) {
  return HARDWARE.indexOf(h) >= 0 ? "" : "hardware is one of " + HARDWARE.join(", ")
}

// `when` of a row or a section: { row: <id of another row of the page>, is: [values] }
function whenError(w) {
  return isObject(w) && isText(w.row) && Array.isArray(w.is) && w.is.length > 0
    && w.is.every(v => ["string", "number", "boolean"].indexOf(typeof v) >= 0) ? "" : "when is { row, is: [values] }"
}

// why a row can't be used, or ""
function rowError(r) {
  if (TYPES.indexOf(r.type) < 0) return "type is not one of " + TYPES.join(", ")
  if (!isText(r.label)) return "no label"
  for (const k of ["command", "get", "set", "detailCommand", "automaticCommand"])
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
  if (r.style !== undefined && !((r.style === "themes" || r.style === "menu") && r.type === "select")) return "style is \"themes\" or \"menu\", on a select"
  if (r.search !== undefined && typeof r.search !== "boolean") return "search is not true or false"
  if (r.inView !== undefined && typeof r.inView !== "boolean") return "inView is not true or false"
  if (r.emptyLabel !== undefined && !isText(r.emptyLabel)) return "emptyLabel must be text"
  if (r.hideEmpty !== undefined && !(typeof r.hideEmpty === "boolean" && r.optionsCommand !== undefined)) return "hideEmpty is true or false, on a select with optionsCommand"
  if (r.requires !== undefined && requiresError(r.requires)) return requiresError(r.requires)
  if (r.hardware !== undefined && hardwareError(r.hardware)) return hardwareError(r.hardware)
  if (r.when !== undefined && whenError(r.when)) return whenError(r.when)
  if (r.enabledWhen !== undefined && whenError(r.enabledWhen)) return "enabledWhen: " + whenError(r.enabledWhen)
  if (r.optional !== undefined && !(typeof r.optional === "boolean" && r.requires !== undefined)) return "optional is true or false, on a row with requires"
  if (r.themeValue !== undefined && !(r.type === "slider" && /^[A-Za-z]+\.[A-Za-z]+$/.test(r.themeValue))) return "themeValue is a slider's <group>.<token>"
  if (r.type === "slider") {
    if (![r.min, r.max, r.step].every(v => typeof v === "number" && isFinite(v))) return "needs min, max and step"
    if (!(r.min < r.max) || !(r.step > 0)) return "needs min < max and step > 0"
    if (r.fine !== undefined && !(typeof r.fine === "number" && r.fine > 0)) return "fine is a number above 0"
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
    if (isObject(r.confirm) && r.confirm.destructive !== undefined && typeof r.confirm.destructive !== "boolean") return "confirm.destructive is not true or false"
    if (r.detached !== undefined && typeof r.detached !== "boolean") return "detached is not true or false"
    if (r.prompt !== undefined && !(isObject(r.prompt) && isText(r.prompt.placeholder) && /(^|\s)\{value\}(\s|$)/.test(r.command)))
      return "prompt needs a placeholder, and command a {value} word"
  }
  if (r.count !== undefined && !(r.type === "button" && isObject(r.count) && isNagi(r.count.command) && isText(r.count.none) && isText(r.count.one) && isText(r.count.many)))
    return "count is a button's { command, none, one, many }"
  if (r.type === "keys" && r.command === undefined) return "no command"
  if (r.bind !== undefined && !(r.type === "keys" && isText(r.bind))) return "bind is a keys row's shortcut id"
  if (r.type === "info" && (r.command !== undefined) === (r.key !== undefined)) return "needs either command or key"
  return ""
}

// merged pages → the usable ones, in order (group, then order, then title); bad rows and pages
// dropped with a warning
function checkPages(pages, warn) {
  const say = warn || (() => {})
  const out = []
  for (const p of pages) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id)) { say("page '" + p.id + "': id is lowercase letters, digits and - (ignored)"); continue }
    if (!isText(p.title)) { say("page '" + p.id + "': no title (ignored)"); continue }
    const page = copy(p)
    if (typeof page.order !== "number") page.order = 1000
    for (const k of ["view", "kanji", "icon"])
      if (page[k] !== undefined && !isText(page[k])) { say("page '" + p.id + "': " + k + " is not text (ignored)"); delete page[k] }
    if (page.group !== undefined && !GROUPS.some(g => g.id === page.group)) { say("page '" + p.id + "': group is one of " + GROUPS.map(g => g.id).join(", ") + " (ignored)"); delete page.group }
    if (page.tint !== undefined && TINTS.indexOf(page.tint) < 0) { say("page '" + p.id + "': tint is one of " + TINTS.join(", ") + " (ignored)"); delete page.tint }
    if (page.keywords !== undefined && !(Array.isArray(page.keywords) && page.keywords.every(isText))) { say("page '" + p.id + "': keywords is not a list of words (ignored)"); delete page.keywords }
    if (page.hardware !== undefined && hardwareError(page.hardware)) { say("page '" + p.id + "': " + hardwareError(page.hardware) + " (ignored)"); delete page.hardware }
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
      if (section.hardware !== undefined && hardwareError(section.hardware)) {
        say("section '" + page.id + "." + section.id + "': " + hardwareError(section.hardware) + " (ignored)")
        delete section.hardware
      }
      if (section.when !== undefined && whenError(section.when)) {
        say("section '" + page.id + "." + section.id + "': " + whenError(section.when) + " (ignored)")
        delete section.when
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
    }).filter(s => s.rows.length > 0 || isText(s.view))
    out.push(page)
  }
  const ids = out.map(p => p.id)
  for (const p of out) {
    if (p.parent === undefined) continue
    p.parent = resolveId(p.parent)
    if (p.parent === p.id || ids.indexOf(p.parent) < 0) {
      say("page '" + p.id + "': no parent page '" + p.parent + "' (shown at the top level)")
      delete p.parent
    }
  }
  // a sub-page is listed with the group of the page it sits under; no group: the end of System
  const rank = {}
  for (const p of out) {
    let top = p
    for (let n = 0; top.parent && n < out.length; n++) top = out.find(q => q.id === top.parent)
    const g = GROUPS.findIndex(x => x.id === top.group)
    rank[p.id] = g < 0 ? 0.5 : g
  }
  out.sort((a, b) => rank[a.id] - rank[b.id] || a.order - b.order || a.title.localeCompare(b.title))
  for (const p of out) p.group = GROUPS[Math.floor(rank[p.id])].id
  return out
}

function build(base, user, warn) {
  return checkPages(mergePages(base, user, warn), warn)
}

// ── looking up ──────────────────────────────────────────────────────────

function rowsOf(page) {
  return page.sections.reduce((all, s) => all.concat(s.rows), [])
}

// the page an id names; an old id (ALIASES): a page made of the rows it had, where they are now
function findPage(pages, id) {
  const page = pages.find(p => p.id === id)
  const a = aliasOf(id)
  if (page || !a) return page || null
  const rows = []
  for (const name of Object.keys(a.rows)) {
    const r = findRow(pages, a.rows[name][0] + "." + name)
    if (r) rows.push(r.row)
  }
  return { id: id, title: a.title, sections: [{ id: id, rows: rows }] }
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
  // <old page>.<row>
  const dot = String(name).indexOf(".")
  const a = aliasOf(String(name).slice(0, dot))
  const id = String(name).slice(dot + 1)
  return a && Object.prototype.hasOwnProperty.call(a.rows, id) ? findRow(pages, a.rows[id][0] + "." + id) : null
}
