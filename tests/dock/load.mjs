// Loads one of the shell's plain JS files (no Qt globals, no imports) into a fresh vm
// context, the way QML's `import "x.js" as X` sees it, and returns that context.
import { readFileSync } from "node:fs"
import vm from "node:vm"

export function load(rel) {
  const ctx = vm.createContext({ console })
  vm.runInContext(readFileSync(new URL("../../shell/" + rel, import.meta.url), "utf8"), ctx, { filename: rel })
  return ctx
}

// values from the vm context compared with deepEqual need to be plain objects of this realm
export const plain = v => JSON.parse(JSON.stringify(v))
