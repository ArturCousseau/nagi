// the shipped tree plus a few made-up apps
import { readFileSync } from "node:fs"
import { load, plain } from "../dock/load.mjs"

export { load, plain }

export const Tree = load("menu/js/tree.js")
export const Items = load("menu/js/items.js")
export const Command = load("menu/js/command.js")

// a tree node as an item, as Menu.qml builds it
export const maker = (favorites = [], paths = {}) => node => Items.fromNode(node, {
  isFavorite: id => favorites.includes(id),
  appPath: id => paths[id] || "",
  argv: line => Command.resolve(line, "nagi", "/h").argv || []
})
export const items = () => JSON.parse(readFileSync(new URL("../../default/nagi/menu.json", import.meta.url), "utf8")).items
export const apps = [
  { id: "foot", name: "Foot", genericName: "Terminal", keywords: ["shell", "prompt"], icon: "foot" },
  { id: "com.obsproject.Studio", name: "OBS Studio", genericName: "Streaming and screen recording", keywords: [], icon: "obs" },
  { id: "Google Maps", name: "Google Maps", genericName: "", keywords: [], icon: "" }
]
export function tree(list = apps, extra = items()) {
  const warnings = []
  const t = Tree.build(extra, list, m => warnings.push(m))
  return { t, byId: t.byId, warnings }
}
