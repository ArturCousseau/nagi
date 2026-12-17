// The mark under a dock icon, pure (tests/dock/marks.test.mjs). One mark per tile:
//   "focus"  the app has the focused window: the red line (color.active), whatever
//            its window count. A minimized window never counts as focused
//   "two"    2 or more windows: two dashes (minimized windows count: the app is open)
//   "one"    one window: one dash
//   "none"   not running (a pinned app with no window)
// Plain JS, no Qt globals.

function markFor(entry) {
  const ws = entry && entry.windows ? entry.windows : []
  const n = typeof ws.length === "number" ? ws.length : 0
  for (let i = 0; i < n; i++) if (ws[i] && ws[i].focused && !ws[i].minimized) return "focus"
  if (n >= 2) return "two"
  if (n === 1) return "one"
  return "none"
}

// dashes drawn for a mark (0 for "focus" and "none")
function dashCount(mark) {
  return mark === "two" ? 2 : mark === "one" ? 1 : 0
}
