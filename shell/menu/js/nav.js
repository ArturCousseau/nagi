// Where the menu is: a stack of levels, each with its own search and selection. Every
// function returns a new state. Plain JS, no Qt globals, no imports.

// list: a pushed list's { title, items } (its id names no category of the tree)
function level(id, list) {
  return list ? { id: id, query: "", selected: 0, list: list } : { id: id, query: "", selected: 0 }
}

// open at a category: ids from the root down to it (tree.js chain; [] = the root), so
// going back walks up the tree
function start(chain) {
  return { stack: [level("")].concat((chain || []).map(level)) }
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

// into a category or a list; the level behind keeps its search and selection
function push(s, id, list) {
  return { stack: s.stack.concat([level(id, list)]) }
}

// one level up (the root stays)
function back(s) {
  return depth(s) === 0 ? s : { stack: s.stack.slice(0, -1) }
}

// a new search starts at its first result
function setQuery(s, query) {
  return top(s).query === query ? s : replaceTop(s, { query: query, selected: 0 })
}

function select(s, index) {
  return top(s).selected === index ? s : replaceTop(s, { selected: index })
}

// ↑ ↓ over `count` items, round the ends
function step(index, delta, count) {
  if (count <= 0) return 0
  return ((index + delta) % count + count) % count
}

// Esc: clear the search, then up one level, at the root close
function escape(s) {
  if (top(s).query !== "") return { state: setQuery(s, ""), close: false }
  if (depth(s) > 0) return { state: back(s), close: false }
  return { state: s, close: true }
}

// levels whose category left the tree (a menu.json edit) are dropped, from there down
function prune(s, exists) {
  const i = s.stack.findIndex(l => !l.list && !exists(l.id))
  return i < 0 ? s : { stack: s.stack.slice(0, Math.max(1, i)) }
}
