// The keyboard layouts (docs/agents/settings.md, "Keyboard layouts"): XKB's rules file
// (evdev.lst) read for names, layouts and variants kept as pairs, and the `grp:` part of the
// options. Plain JS, no Qt globals, no imports (tests/settings/xkb.test.mjs).
// bin/nagi-settings.mjs does the files and Hyprland.

// XKB holds four groups
var MAX = 4

// "Switch layout": the words of `nagi keyboard switch-key` and their XKB option
var SWITCH = [
  { value: "none", label: "None", option: "" },
  { value: "alt+alt", label: "Alt + Alt", option: "grp:alts_toggle" },
  { value: "super+space", label: "Super + Space", option: "grp:win_space_toggle" }
]

function _has(o, k) {
  return Object.prototype.hasOwnProperty.call(o, k)
}

// evdev.lst → { models, layouts, options: { code: name }, variants: { layout: { code: name } } };
// "" (no file): all empty
function parseRules(text) {
  const out = { models: {}, layouts: {}, variants: {}, options: {} }
  let part = ""
  for (const line of String(text || "").split("\n")) {
    const head = /^!\s*(\w+)/.exec(line)
    if (head) {
      part = head[1]
      continue
    }
    const m = /^\s+(\S+)\s+(.*\S)\s*$/.exec(line)
    if (!m) continue
    if (part === "model") out.models[m[1]] = m[2]
    else if (part === "layout") out.layouts[m[1]] = m[2]
    else if (part === "option") out.options[m[1]] = m[2]
    else if (part === "variant") {
      const v = /^([^:\s]+):\s*(.*)$/.exec(m[2])
      if (!v) continue
      if (!_has(out.variants, v[1])) out.variants[v[1]] = {}
      out.variants[v[1]][m[1]] = v[2]
    }
  }
  return out
}

// a pair's name: the rules' own, "Portuguese (Brazil), ABNT2" for a variant they don't list
// (spelled as a keyboard model has it, if one does), the codes for an unknown layout
function nameOf(rules, layout, variant) {
  if (!_has(rules.layouts, layout)) return variant ? layout + " (" + variant + ")" : layout
  if (!variant) return rules.layouts[layout]
  if (_has(rules.variants, layout) && _has(rules.variants[layout], variant)) return rules.variants[layout][variant]
  const spelled = _has(rules.models, variant)
    ? rules.models[variant].split(/\s+/).find(w => w.toLowerCase() === variant.toLowerCase()) : ""
  return rules.layouts[layout] + ", " + (spelled || variant)
}

// "br,us" and "abnt2,intl" → [{ layout, variant }]; a missing variant is "", one too many is
// dropped, an empty layout goes with its variant
function pairsOf(layouts, variants) {
  const v = String(variants || "").split(",").map(s => s.trim())
  return String(layouts || "").split(",").map((l, i) => ({ layout: l.trim(), variant: v[i] || "" }))
    .filter(p => p.layout !== "")
}

// pairs → what Hyprland takes, always as many variants as layouts ("us,br" and "intl,")
function written(pairs) {
  return { layout: pairs.map(p => p.layout).join(","), variant: pairs.map(p => p.variant).join(",") }
}

// where a pair is; no variant given (undefined): the plain layout, else the only one of it.
// → an index, -1 (not there) or -2 (more than one fits)
function indexOf(pairs, layout, variant) {
  const at = pairs.findIndex(p => p.layout === layout && p.variant === (variant || ""))
  if (at >= 0 || variant !== undefined) return at
  const of = pairs.filter(p => p.layout === layout)
  return of.length === 0 ? -1 : of.length > 1 ? -2 : pairs.indexOf(of[0])
}

function _spoken(layout, variant) {
  return layout + (variant ? " " + variant : "")
}

function _at(pairs, layout, variant) {
  const i = indexOf(pairs, layout, variant)
  if (i >= 0) return { i: i }
  return { error: i === -2 ? "more than one " + layout + ": say its variant" : _spoken(layout, variant) + " is not one of the layouts" }
}

// each change → { pairs } (a new list) or { error }
function added(pairs, layout, variant) {
  if (indexOf(pairs, layout, variant || "") >= 0) return { error: _spoken(layout, variant) + " is already there" }
  if (pairs.length >= MAX) return { error: "at most " + MAX + " layouts" }
  return { pairs: pairs.concat([{ layout: layout, variant: variant || "" }]) }
}

function removed(pairs, layout, variant) {
  const at = _at(pairs, layout, variant)
  if (at.error) return at
  if (pairs.length === 1) return { error: "the last layout can't be removed" }
  return { pairs: pairs.filter((p, i) => i !== at.i) }
}

function moved(pairs, layout, variant, dir) {
  const at = _at(pairs, layout, variant)
  if (at.error) return at
  const to = at.i + (dir === "up" ? -1 : 1)
  if (to < 0 || to >= pairs.length) return { error: _spoken(layout, variant) + " is already " + (dir === "up" ? "first" : "last") }
  const out = pairs.slice()
  out.splice(to, 0, out.splice(at.i, 1)[0])
  return { pairs: out }
}

// `nagi settings set hypr.input.kb_layout`: the new layouts, each with the variant it had
function withLayouts(pairs, layouts) {
  const left = pairs.slice()
  const out = pairsOf(layouts, "").map(p => {
    const i = left.findIndex(q => q.layout === p.layout)
    return i < 0 ? p : left.splice(i, 1)[0]
  })
  if (out.length === 0) return { error: "no layout" }
  return out.length > MAX ? { error: "at most " + MAX + " layouts" } : { pairs: out }
}

// `nagi settings set hypr.input.kb_variant`: the layouts stay, the variants in their order
function withVariants(pairs, variants) {
  const v = String(variants).split(",")
  if (v.length > pairs.length) return { error: v.length + " variants for " + pairs.length + (pairs.length === 1 ? " layout" : " layouts") }
  return { pairs: pairs.map((p, i) => ({ layout: p.layout, variant: (v[i] || "").trim() })) }
}

// the layout in use (index in `before`) → where it is in `after`; gone: the first
function follow(before, index, after) {
  const p = before[index]
  return p ? Math.max(0, indexOf(after, p.layout, p.variant)) : 0
}

// the layouts to choose from, by name: each layout, then its variants. `more`: { layout:
// word } the search also finds the plain layout by (abnt2 is what `br` alone is)
function available(rules, more) {
  const out = []
  for (const l of Object.keys(rules.layouts)) {
    if (l === "custom") continue
    out.push({ layout: l, variant: "", name: rules.layouts[l], more: (more && more[l]) || "" })
    for (const v of Object.keys(rules.variants[l] || {}))
      out.push({ layout: l, variant: v, name: rules.variants[l][v], more: "" })
  }
  const key = o => o.name.toLowerCase()
  return out.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
}

function knows(rules, layout, variant) {
  return _has(rules.layouts, layout) && (!variant || (_has(rules.variants, layout) && _has(rules.variants[layout], variant)))
}

// every word in the name, the codes or `more`; the pairs already in use left out (the plain
// layout too when its own section, `more`, is in use by name: br is br abnt2). What starts
// with the query comes first
function search(list, query, pairs) {
  const q = String(query || "").toLowerCase().split(/\s+/).filter(w => w !== "")
  const used = pairs || []
  const all = list.filter(o => indexOf(used, o.layout, o.variant) < 0 && !(o.more && indexOf(used, o.layout, o.more) >= 0))
  if (q.length === 0) return all
  const hits = all.filter(o => {
    const t = [o.name, o.layout, o.variant, o.more].join(" ").toLowerCase()
    return q.every(w => t.indexOf(w) >= 0)
  })
  const whole = q.join(" ")
  const first = o => o.name.toLowerCase().indexOf(whole) === 0 || (o.variant || o.layout) === whole || o.more === whole
  return hits.filter(first).concat(hits.filter(o => !first(o)))
}

// ── the switch key ──────────────────────────────────────────────────────

function _options(text) {
  return String(text || "").split(",").map(s => s.trim()).filter(s => s !== "")
}

// kb_options → the switch key's word: one of SWITCH, or the `grp:` options themselves
function switchKey(options) {
  const grp = _options(options).filter(o => o.indexOf("grp:") === 0).join(",")
  const known = SWITCH.find(s => s.option === grp)
  return known ? known.value : grp
}

// kb_options with its `grp:` part replaced (where it was; else at the end), the rest as it is
function withSwitchKey(options, word) {
  const known = SWITCH.find(s => s.value === word)
  const option = known ? known.option : word
  const out = []
  let put = option === ""
  for (const o of _options(options)) {
    if (o.indexOf("grp:") !== 0) out.push(o)
    else if (!put) {
      out.push(option)
      put = true
    }
  }
  if (!put) out.push(option)
  return out.join(",")
}

// what the select offers: [{ value, label }]. `spaceTaken`: a shortcut uses Super + Space (it
// stays when it is the one in use); another `grp:` in use shows by its name
function switchChoices(rules, options, spaceTaken) {
  const now = switchKey(options)
  const out = SWITCH.filter(s => s.value !== "super+space" || !spaceTaken || now === s.value)
    .map(s => ({ value: s.value, label: s.label }))
  if (!SWITCH.some(s => s.value === now))
    out.push({ value: now, label: now.split(",").map(o => _has(rules.options, o) ? rules.options[o] : o).join(" / ") })
  return out
}
