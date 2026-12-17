// Every source gives the same thing, an item with its actions:
//   { id, kind: category | command | app | file | item, title, subtitle, icon, appIcon,
//     right, rightMono, count (-1: none), section, keywords, actions: [actions.js] }
// The tree and the apps (fromNode) and the extensions' JSON (fromRaw). Plain JS, no Qt
// globals, no imports.

function str(v) {
  return typeof v === "string" ? v : ""
}

function favoriteAction(isFavorite) {
  return { id: "favorite", title: isFavorite ? "Remove from Favorites" : "Add to Favorites",
           type: "favorite", key: "ctrl d", confirm: null }
}

function action(id, title, type, extra) {
  return Object.assign({ id: id, title: title, type: type, key: "", confirm: null }, extra)
}

// a tree node (tree.js) → its item. ctx: { isFavorite(id), appPath(desktopId) ("" unknown),
// argv(command) → ["nagi", …] }
function fromNode(node, ctx) {
  const fav = favoriteAction(ctx.isFavorite(node.id))
  const item = {
    id: node.id, kind: node.kind === "action" ? "command" : node.kind, title: node.label,
    subtitle: "", icon: node.icon || "", appIcon: node.appIcon || "", right: "", rightMono: false,
    count: -1, section: node.section || "", keywords: node.keywords || [], actions: []
  }
  if (node.kind === "action") {
    item.right = node.detail || node.command
    item.rightMono = true
    item.actions = [
      action("run", "Run Command", "run", { argv: ctx.argv(node.command) }),
      action("copy", "Copy Command", "copy", { text: node.command, key: "ctrl c" }),
      fav
    ]
  } else if (node.kind === "app") {
    const id = node.id.slice(4)  // "app:"
    const path = ctx.appPath(id)
    item.right = "Application"
    item.actions = [
      action("open", "Open", "run", { argv: ["nagi", "app", "launch", id] }),
      action("pin", "Pin to Dock", "run", { argv: ["nagi", "dock", "pin", id], key: "ctrl shift p" })
    ]
    if (path !== "") item.actions.push(action("copy-path", "Copy Desktop File Path", "copy", { text: path, key: "ctrl c" }))
    item.actions.push(fav, action("uninstall", "Uninstall", "run", {
      argv: ["nagi", "pkg", "remove", id], key: "ctrl shift x",
      confirm: { title: "Uninstall this app?", detail: node.label, button: "Uninstall" }
    }))
  } else {
    // an extension's level: how many it holds isn't known until it runs
    item.count = node.source && node.source !== "apps" ? -1 : node.children.length
    item.actions = [
      action("open", "Open", "push", { level: node.id }),
      action("copy", "Copy Command", "copy", { text: "nagi menu open " + node.id, key: "ctrl c" }),
      fav
    ]
  }
  return item
}

// a file's own actions (an extension item of kind "file" that names none)
function fileActions(path, name) {
  return [
    action("open", "Open", "open", { target: path }),
    action("editor", "Open in Editor", "run", { argv: ["nagi", "open", "--editor", path], key: "ctrl e" }),
    action("folder", "Show in Folder", "run", { argv: ["nagi", "open", "--folder", path], key: "ctrl o" }),
    action("copy-path", "Copy Path", "copy", { text: path, key: "ctrl c" }),
    action("trash", "Move to Trash", "run", {
      argv: ["nagi", "trash", "put", path], key: "ctrl shift d",
      confirm: { title: "Move to Trash?", detail: name, button: "Move to Trash" }
    })
  ]
}

// one item of an extension's JSON → an item, or null. normalizeList: actions.js list()
function fromRaw(extId, raw, normalizeList, warn) {
  const say = warn || (() => {})
  if (raw === null || typeof raw !== "object" || str(raw.id) === "" || str(raw.title) === "") {
    say("an item without id and title (left out)")
    return null
  }
  const isFile = raw.kind === "file"
  const path = str(raw.path)
  if (isFile && path.charAt(0) !== "/") {
    say("'" + raw.id + "': a file needs an absolute path (left out)")
    return null
  }
  let actions = Array.isArray(raw.actions) ? normalizeList(raw.actions, say) : []
  // a favorite has to be found again without running the extension: not offered
  actions = actions.filter(a => a.type !== "favorite")
  if (actions.length === 0 && isFile) actions = fileActions(path, raw.title)
  if (actions.length === 0) {
    say("'" + raw.id + "' has no usable action (left out)")
    return null
  }
  return {
    id: "ext:" + extId + ":" + raw.id, kind: isFile ? "file" : "item", title: raw.title,
    subtitle: str(raw.subtitle), icon: str(raw.icon) || (isFile ? "file" : "apps"), appIcon: "",
    right: str(raw.detail) || str(raw.accessory), rightMono: str(raw.detail) !== "",
    count: -1, section: str(raw.section),
    keywords: Array.isArray(raw.keywords) ? raw.keywords.filter(k => typeof k === "string") : [],
    actions: actions
  }
}

// a list of them, ids unique
function fromRaws(extId, raws, normalizeList, warn) {
  const out = []
  const seen = {}
  for (const r of Array.isArray(raws) ? raws : []) {
    const it = fromRaw(extId, r, normalizeList, warn)
    if (!it || Object.prototype.hasOwnProperty.call(seen, it.id)) continue
    seen[it.id] = true
    out.push(it)
  }
  return out
}
