// Loads one of the shell's plain JS files (no Qt globals, no imports) into a fresh vm
// context, the way QML's `import "x.js" as X` sees it, and returns that context.
import { readFileSync } from "node:fs"
import vm from "node:vm"

export function load(rel, before = []) {
  const ctx = vm.createContext({ console })
  for (const b of before) vm.runInContext(readFileSync(new URL("../../shell/" + b, import.meta.url), "utf8"), ctx, { filename: b })
  vm.runInContext(readFileSync(new URL("../../shell/" + rel, import.meta.url), "utf8"), ctx, { filename: rel })
  return ctx
}

// values from the vm context compared with deepEqual need to be plain objects of this realm
export const plain = v => JSON.parse(JSON.stringify(v))
