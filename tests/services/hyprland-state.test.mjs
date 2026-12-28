// Nothing in the shell or the applets binds to Hyprland's own lists of windows and workspaces: a binding
// evaluated while Quickshell reads `j/clients` can take it down (shell/services/HyprlandState.qml says how).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const qml = dir => readdirSync(join(root, dir), { recursive: true }).filter(f => f.endsWith(".qml")).map(f => join(dir, f))

test("Hyprland's windows and workspaces are read through HyprlandState only", () => {
  const found = []
  for (const f of [...qml("shell"), ...qml("applets"), ...qml("extras")]) {
    if (f === "shell/services/HyprlandState.qml") continue
    readFileSync(join(root, f), "utf8").split("\n").forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return
      if (/\bHyprland\.(toplevels|workspaces|focusedWorkspace)\b|\bHyprland(Workspace|Toplevel)\b/.test(line)) found.push(`${f}:${i + 1}: ${line.trim()}`)
    })
  }
  assert.deepEqual(found, [])
})
