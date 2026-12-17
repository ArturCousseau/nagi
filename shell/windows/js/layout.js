// Overview layout, pure (no Qt globals, no imports; tests/windows/): N window thumbnails
// in an area, in rows, each keeping its window's proportion, never larger than the window.
//
// For every row count r from 1 to N:
//   1. the windows, ordered by their place on screen (x, then y; a tie: as given), are split, into r rows so that the widest row (sum
//      of width/height ratios) is as narrow as it can be;
//   2. each row gets the height (area height − gaps) / r, or less when its windows
//      wouldn't fit the width at that height (a very wide window shrinks only its row);
//   3. each window gets its row's height, or its own when that is smaller.
// The r with the largest total thumbnail area wins (a tie: fewer rows). The block of rows
// is centred in the area, each row centred horizontally, a lower window centred in its row.
// `extra`: height every row needs under its thumbnails (the labels), outside the rects.

function ratio(w) {
  return w && w.width > 0 && w.height > 0 ? w.width / w.height : 16 / 9
}

// ratios → r contiguous rows [[indices]] minimizing the largest row sum
function split(ratios, r) {
  const n = ratios.length
  const sum = [0]
  for (const a of ratios) sum.push(sum[sum.length - 1] + a)
  const best = [], cut = []
  for (let k = 0; k <= r; k++) {
    best.push(new Array(n + 1).fill(Infinity))
    cut.push(new Array(n + 1).fill(0))
  }
  best[0][0] = 0
  for (let k = 1; k <= r; k++) {
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        const v = Math.max(best[k - 1][j], sum[i] - sum[j])
        // <= : among equal splits, the later cut (upper rows take more)
        if (v <= best[k][i] + 1e-9) {
          best[k][i] = v
          cut[k][i] = j
        }
      }
    }
  }
  const rows = []
  for (let k = r, i = n; k > 0; k--) {
    const j = cut[k][i]
    const row = []
    for (let x = j; x < i; x++) row.push(x)
    rows.unshift(row)
    i = j
  }
  return rows
}

// indices of `windows` by their position on screen: x, then y, then the order given
function byPosition(windows) {
  const v = (w, k) => (w && Number(w[k])) || 0
  return windows.map((w, i) => i)
    .sort((a, b) => v(windows[a], "x") - v(windows[b], "x") || v(windows[a], "y") - v(windows[b], "y") || a - b)
}

// windows: [{ width, height, x, y }] (any other fields ignored); area: { width, height }; gap: px;
// extra: px under each row (default 0)
// → { rows, rects: [{ x, y, width, height, row }] in the windows' order, area coordinates }
function layout(windows, area, gap, extra) {
  const n = (windows || []).length
  if (n === 0 || !area || !(area.width > 0) || !(area.height > 0)) return { rows: 0, rects: [] }
  const g = Math.max(0, Number(gap) || 0)
  const e = Math.max(0, Number(extra) || 0)
  const order = byPosition(windows)
  const placed = order.map(i => windows[i])
  const ratios = placed.map(ratio)
  let best = null
  for (let r = 1; r <= n; r++) {
    const slot = (area.height - (r - 1) * g) / r - e
    if (!(slot > 0)) break
    const rows = split(ratios, r)
    const sizes = []
    const heights = []
    let total = 0, fits = true
    for (const row of rows) {
      const room = area.width - (row.length - 1) * g
      if (!(room > 0)) { fits = false; break }
      const h = Math.min(slot, room / row.reduce((s, i) => s + ratios[i], 0))
      let rowH = 0
      for (const i of row) {
        const own = placed[i] && placed[i].height > 0 && placed[i].width > 0 ? placed[i].height : h
        const th = Math.min(h, own)
        sizes[i] = { width: th * ratios[i], height: th }
        total += th * th * ratios[i]
        rowH = Math.max(rowH, th)
      }
      heights.push(rowH)
    }
    if (fits && (best === null || total > best.total + 1e-6)) best = { rows: rows, sizes: sizes, heights: heights, total: total }
  }
  // gaps alone larger than the area: nothing fits
  if (best === null) return { rows: 0, rects: [] }
  const block = best.heights.reduce((s, h) => s + h + e, 0) + (best.rows.length - 1) * g
  const rects = []
  let y = (area.height - block) / 2
  best.rows.forEach((row, k) => {
    const width = row.reduce((s, i) => s + best.sizes[i].width, 0) + (row.length - 1) * g
    let x = (area.width - width) / 2
    for (const i of row) {
      const s = best.sizes[i]
      rects[order[i]] = { x: x, y: y + (best.heights[k] - s.height) / 2, width: s.width, height: s.height, row: k }
      x += s.width + g
    }
    y += best.heights[k] + e + g
  })
  return { rows: best.rows.length, rects: rects }
}

// the rects in reading order: row by row, left to right → indices
function sequence(rects) {
  return (rects || []).map((r, i) => i).filter(i => rects[i])
    .sort((a, b) => rects[a].row - rects[b].row || rects[a].x - rects[b].x || a - b)
}

// The arrow keys over the layout: from rects[index], the nearest rect whose centre lies
// that way ("left" | "right" | "up" | "down"), a sideways offset counting double; "next" /
// "prev" step through sequence() and wrap. None that way: index. index out of range: the
// first in reading order (-1 when there are no rects).
function neighbour(rects, index, dir) {
  const list = rects || []
  const seq = sequence(list)
  if (seq.length === 0) return -1
  const from = list[index]
  if (!from) return seq[0]
  if (dir === "next" || dir === "prev") {
    const at = seq.indexOf(index)
    return seq[(at + (dir === "next" ? 1 : seq.length - 1)) % seq.length]
  }
  const cx = r => r.x + r.width / 2
  const cy = r => r.y + r.height / 2
  const across = dir === "left" || dir === "right"
  let best = index, score = Infinity
  list.forEach((r, i) => {
    if (i === index || !r) return
    const dx = cx(r) - cx(from), dy = cy(r) - cy(from)
    const ahead = dir === "left" ? -dx : dir === "right" ? dx : dir === "up" ? -dy : dir === "down" ? dy : 0
    if (!(ahead > 0.5)) return
    const s = ahead + 2 * Math.abs(across ? dy : dx)
    if (s < score) {
      score = s
      best = i
    }
  })
  return best
}

// Who takes the selection when the selected window is moved or closed: `order` is the
// reading order (ids) from before, `present` the ids still there. The next one in that
// order; none after it: the previous one. "" when `selected` wasn't in it or nothing is left.
function heir(order, selected, present) {
  const list = order || []
  const here = id => (present || []).indexOf(id) !== -1
  const at = list.indexOf(selected)
  if (at < 0) return ""
  for (let i = at + 1; i < list.length; i++) if (here(list[i])) return list[i]
  for (let i = at - 1; i >= 0; i--) if (here(list[i])) return list[i]
  return ""
}
