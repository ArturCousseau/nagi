// `nagi greeter demo`: a window by default, --fullscreen for the layers. A fake qs: nothing opens.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const nagi = join(fileURLToPath(new URL("../../", import.meta.url)), "bin/nagi")

test("window by default (and --window); --fullscreen over everything", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-demo-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of ["qs", "quickshell"]) {
    writeFileSync(join(dir, name), "#!/bin/sh\necho \"windowed=$NAGI_GREETER_WINDOWED demo=$NAGI_GREETER_DEMO\"\n")
    chmodSync(join(dir, name), 0o755)
  }
  const run = (...a) => spawnSync(nagi, ["greeter", "demo", ...a], { encoding: "utf8",
    env: { PATH: dir + ":" + process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir } })
  for (const [args, windowed, words] of [[[], 1, /in a window \(--fullscreen/], [["--window"], 1, /in a window/], [["--fullscreen"], 0, /over the whole screen/]]) {
    const r = run(...args)
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, new RegExp("windowed=" + windowed + " demo=1"))
    assert.match(r.stdout, words)
    assert.match(r.stdout, /Esc, or 120 s/)
  }
  assert.match(run("--big").stderr, /usage: nagi greeter demo \[--fullscreen\]/)
})
