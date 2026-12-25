// Where the launcher is: a stack of levels (the root, a command, a pushed list), each with
// its own search, filter and selection. Every function returns a new state. Plain JS, no Qt
// globals, no imports.

// kind: root | command (key "ext/cmd"; `place` { id, title }: a place inside it, null its start) | list ({ title, items }) | configure (key "ext/cmd")
function level(kind, key, list) {
  const l = { kind: kind, key: key || "", query: "", filter: "", selected: 0 }
  if (list) l.list = list
  return l
}

// open at the root, or right in a command (the root stays under it: Esc goes back there)
function start(commandKey) {
  const stack = [level("root")]
  if (commandKey) stack.push(level("command", commandKey))
  return { stack: stack }
}

function top(s) {
  return s.stack[s.stack.length - 1]
}

function depth(s) {
  return s.stack.length - 1
}

function replaceTop(s, change) {
  const stack = s.stack.slice()
  stack[stack.length - 1] = Object.assign({}, top(s), change)
  return { stack: stack }
}

function pushCommand(s, key) {
  return { stack: s.stack.concat([level("command", key)]) }
}

// a place inside a command (47b, an item's `enter`): the same command, listing that place
function pushPlace(s, key, place, title) {
  return { stack: s.stack.concat([Object.assign(level("command", key), { place: { id: place, title: title } })]) }
}

// a command's Configure page (45b): "ext/cmd"
function pushConfigure(s, key) {
  return { stack: s.stack.concat([level("configure", key)]) }
}

function pushList(s, title, items) {
  return { stack: s.stack.concat([level("list", "list:" + s.stack.length, { title: title, items: items })]) }
}

// one level up (the root stays)
function back(s) {
  return depth(s) === 0 ? s : { stack: s.stack.slice(0, -1) }
}

// a new search starts at its first result
function setQuery(s, query) {
  return top(s).query === query ? s : replaceTop(s, { query: query, selected: 0 })
}

function setFilter(s, filter) {
  return top(s).filter === filter ? s : replaceTop(s, { filter: filter, selected: 0 })
}

function select(s, index) {
  return top(s).selected === index ? s : replaceTop(s, { selected: index })
}

// ↑ ↓ over `count` items, round the ends
function step(index, delta, count) {
  if (count <= 0) return 0
  return ((index + delta) % count + count) % count
}

// a grid: ← → one tile, ↑ ↓ one row (no wrap past the ends)
function gridStep(index, delta, count) {
  if (count <= 0) return 0
  return Math.max(0, Math.min(count - 1, index + delta))
}

// Esc: back one level, at the root close
function escape(s) {
  if (depth(s) > 0) return { state: back(s), close: false }
  return { state: s, close: true }
}
