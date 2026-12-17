// Windows with the same title in a dock item's menu (task 37a). Plain JS, no Qt globals,
// no imports (tests/dock/titles.test.mjs).
//
// windows: [{ title, workspace (its label: the kanji or number of the workspaces style;
// "" unknown) }] in the menu's order → one suffix per window: "" for a title nobody else
// has; else " · <workspace>", and for those still alike an index from the second on:
// " · 二 · 2" (no workspace: " · 2").
function suffixes(windows) {
  const list = windows || []
  const count = {}
  for (const w of list) count[w.title] = (count[w.title] || 0) + 1
  const seen = {}
  return list.map(w => {
    if (count[w.title] < 2) return ""
    const ws = w.workspace || ""
    const key = w.title + "\u0000" + ws
    seen[key] = (seen[key] || 0) + 1
    return (ws ? " · " + ws : "") + (seen[key] > 1 ? " · " + seen[key] : "")
  })
}
