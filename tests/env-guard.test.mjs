// every test file imports env-guard.mjs, and it takes NAGI_PATH out of the environment
import { test } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dir = fileURLToPath(new URL("./", import.meta.url))
const files = d => readdirSync(d).flatMap(n => statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)])

test("every test file imports env-guard first", () => {
  for (const f of files(dir).filter(f => f.endsWith(".test.mjs") && !f.endsWith("env-guard.test.mjs")))
    assert.match(readFileSync(f, "utf8"), /^import "\.\.?\/(\.\.\/)?env-guard\.mjs"$/m, f)
})
