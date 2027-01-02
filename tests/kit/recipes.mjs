// What kit/applets.md holds, taken out of its text: the drafts, the recipes' files by applet
// ("`my-x/File`" above a block) and the ones "In 5 minutes" pastes. For tests/kit and tests/nested.
import { readFileSync } from "node:fs"

export const guide = readFileSync(new URL("../../kit/applets.md", import.meta.url), "utf8")

export const drafts = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1]).filter(text => "bar" in JSON.parse(text))

const collect = matches => {
  const out = {}
  for (const [, id, file, text] of matches) (out[id] ??= {})[file] = text
  return out
}
export const recipes = collect(guide.matchAll(/^`(my-[a-z]+)\/([\w.]+)`\n\n```\w+\n([\s\S]*?)```/gm))
export const quick = collect(guide.matchAll(/cat > ~\/\.config\/nagi\/applets\/(my-[a-z]+)\/([\w.]+) <<'EOF'\n([\s\S]*?)EOF\n/g))
