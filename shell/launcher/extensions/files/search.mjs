// What a Files search means (47b): the query's words and path pieces against a path's names,
// and the order of what matches. No file is read here.
//   nagi/docs      a folder "nagi" and, somewhere below it, "docs"
//   docs install   both words, in the name or in the folders above it (the name counts more)
//   docs/          folders only

// lower case without accents
export function fold(s) {
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

// "nagi/docs install" → { tokens: [["nagi", "docs"], ["install"]], folders }
export function parse(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean)
  const tokens = words.map(w => fold(w).split("/").filter(Boolean)).filter(t => t.length > 0)
  return { tokens, folders: words.some(w => w.endsWith("/")) }
}

// 0 the name (or its stem) itself, 1 its start, 2 a word's start, 3 anywhere, -1 not there
function grade(name, piece) {
  const at = name.indexOf(piece)
  if (at < 0) return -1
  if (name === piece || name.replace(/(.)\.[^.]+$/, "$1") === piece) return 0
  if (at === 0) return 1
  for (let i = at; i >= 0; i = name.indexOf(piece, i + 1)) if (!/[a-z0-9]/.test(name[i - 1])) return 2
  return 3
}

// names: the folded names from the searched folder down to the file itself. At least one piece
// has to be in the name itself (else a whole folder's contents would match with it).
// → null or the numbers `compare` sorts by
export function match(names, query, dir) {
  if (query.folders && !dir) return null
  const last = names.length - 1
  const own = []        // the pieces found in the name
  let above = 0         // words found only in the folders above
  let parents = 0       // how well the folders above match
  let gap = 0           // names between a path's pieces
  for (const pieces of query.tokens) {
    let end = last + 1
    for (let i = pieces.length - 1; i >= 0; i--) {
      let at = end - 1
      while (at >= 0 && !names[at].includes(pieces[i])) at--
      if (at < 0) return null
      if (at === last) own.push(pieces[i])
      else {
        parents += grade(names[at], pieces[i])
        if (i === pieces.length - 1) above++
        else gap += end - 1 - at
      }
      end = at
    }
  }
  if (own.length === 0) return null
  const name = names[last]
  const whole = grade(name, own.join(" "))
  const grades = own.map(p => grade(name, p))
  const best = whole === 0 ? 0 : grade(name, own[0]) <= 1 ? 1 : Math.max(...grades) <= 2 ? 2 : 3
  // a folder whose name has it at the start of a word stands with the names that start with it
  return { above, best: dir && best === 2 ? 1 : best, dir: dir ? 0 : 1, exact: best, parents, gap, depth: names.length, name }
}

const ORDER = ["first", "above", "best", "dir", "exact", "parents", "gap", "depth"]
export function compare(a, b) {
  for (const k of ORDER) if ((a[k] || 0) !== (b[k] || 0)) return (a[k] || 0) - (b[k] || 0)
  if (a.name !== b.name) return a.name < b.name ? -1 : 1
  const x = a.path.replaceAll("/", "\0")
  const y = b.path.replaceAll("/", "\0")
  return x < y ? -1 : x > y ? 1 : 0
}

// ------------------------------------------------------------ fd's patterns
const ACCENTS = { a: "aàáâãäå", c: "cç", e: "eèéêë", i: "iìíîï", n: "nñ", o: "oòóôõö", u: "uùúûü", y: "yýÿ" }

export function escape(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\&~#-]/g, "\\$&")
}

function loose(piece) {
  return [...piece].map(c => ACCENTS[c] ? "[" + ACCENTS[c] + "]" : escape(c)).join("")
}

// the regexes a whole path must all match: each piece below `parent`, one of them in the name
export function patterns(query, parent) {
  const under = "^" + escape(parent === "/" ? "" : parent) + "/"
  const pieces = [...new Set(query.tokens.flat())].map(loose)
  const name = under + ".*(?:" + pieces.join("|") + ")[^/]*$"
  return pieces.length === 1 ? [name] : [name].concat(pieces.map(p => under + ".*" + p))
}
