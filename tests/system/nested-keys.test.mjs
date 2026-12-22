// nagi-dev nested type | key (docs/agents/safety.md): when synthetic keys may go. No nested
// Hyprland is started and no key is sent: the verdict is pure, and the commands refuse with
// nothing running.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const run = (args, env) => spawnSync(dev, args, { encoding: "utf8", env: { ...process.env, ...env } })

const foot = { class: "foot", pid: 1 }
const layers = (...names) => ({ "WAYLAND-1": { levels: { 2: names.map(namespace => ({ namespace })) } } })
const lock = extra => ({ locked: false, demo: "", pamDir: "", service: "nagi-lock", ...extra })

function verdict({ target = "terminal", kind = "text", window = foot, on = layers("nagi-bar", "nagi-wallpaper"),
  state = lock(), shown = "wayland-9", nested = "wayland-9" } = {}) {
  const j = v => typeof v === "string" ? v : JSON.stringify(v)
  const r = run(["nested", "_keys-verdict", target, kind, j(window), j(on), j(state), shown, nested])
  return r.status === 0 ? "" : r.stdout.trim() || "refused: " + r.stderr
}

test("terminal: only a test terminal of the nested session with nothing over it", () => {
  assert.equal(verdict(), "")
  assert.equal(verdict({ window: { class: "com.mitchellh.ghostty", pid: 1 }, kind: "enter" }), "")
  assert.match(verdict({ window: { class: "chromium", pid: 1 } }), /not a test terminal/)
  assert.match(verdict({ window: {} }), /not a test terminal/)
  // a terminal that belongs to another display: not the nested session's
  assert.match(verdict({ shown: "wayland-1" }), /not a test terminal/)
  assert.match(verdict({ shown: "" }), /not a test terminal/)
  assert.match(verdict({ on: layers("nagi-bar", "nagi-greeter") }), /over it: nagi-greeter/)
  assert.match(verdict({ on: layers("something-new") }), /something-new/)
  assert.match(verdict({ state: lock({ locked: true }) }), /locked/)
  assert.match(verdict({ window: "" }), /cannot be read/)
  assert.match(verdict({ on: "Couldn't connect" }), /cannot be read/)
})

test("a layer: it must be mapped, with a test terminal or nothing under it", () => {
  const greeter = { target: "layer:nagi-greeter", on: layers("nagi-bar", "nagi-greeter") }
  assert.equal(verdict(greeter), "")
  assert.equal(verdict({ ...greeter, window: {} }), "")
  assert.match(verdict({ ...greeter, on: layers("nagi-bar") }), /no layer nagi-greeter/)
  assert.match(verdict({ ...greeter, window: { class: "chromium", pid: 1 } }), /under the layer/)
  assert.match(verdict({ ...greeter, state: lock({ locked: true }) }), /locked/)
})

test("the lock: text and Return only on a test PAM service or the demo", () => {
  const on = extra => ({ target: "lock", state: lock({ locked: true, ...extra }) })
  assert.match(verdict({ target: "lock" }), /not locked/)
  assert.equal(verdict({ ...on(), kind: "key" }), "")
  for (const kind of ["text", "enter"]) {
    assert.match(verdict({ ...on(), kind }), /real PAM/)
    assert.match(verdict({ ...on({ service: "nagi-test-ok" }), kind }), /real PAM/)
    assert.equal(verdict({ ...on({ service: "nagi-test-ok", pamDir: "/tmp/pam" }), kind }), "")
    assert.equal(verdict({ ...on({ demo: "typing" }), kind }), "")
  }
})

test("no nested Hyprland: type and key refuse; a bad combo or two lines too", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-keys-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { XDG_RUNTIME_DIR: dir }
  for (const args of [["nested", "type", "hello"], ["nested", "key", "Return"], ["nested", "key", "--on", "greeter", "Tab"]]) {
    const r = run(args, env)
    assert.notEqual(r.status, 0, args.join(" "))
    assert.match(r.stderr, /not running|needs wtype/)
  }
  assert.match(run(["nested", "type", "two\nlines"], env).stderr, /usage|needs wtype/)
  assert.match(run(["nested", "key", "-M"], env).stderr, /usage|needs wtype/)
})

test("greeter-window: only the demo's window, focused, on the nested display", () => {
  const demo = { class: "org.quickshell", title: "Nagi greeter (demo)", pid: 1 }
  assert.equal(verdict({ target: "greeter-window", window: demo, kind: "key" }), "")
  assert.match(verdict({ target: "greeter-window", window: foot }), /not the nested greeter demo/)
  assert.match(verdict({ target: "greeter-window", window: demo, shown: "wayland-1" }), /not the nested greeter demo/)
  assert.match(verdict({ target: "greeter-window", window: demo, on: layers("nagi-menu") }), /layer that can take the keyboard/)
})

test("settings: only the nested shell's settings window, focused, nothing over it", () => {
  const win = { class: "nagi-settings", title: "Settings", pid: 1 }
  assert.equal(verdict({ target: "settings", window: win, kind: "key" }), "")
  assert.match(verdict({ target: "settings", window: foot }), /not the nested settings window/)
  assert.match(verdict({ target: "settings", window: win, shown: "wayland-1" }), /not the nested settings window/)
  assert.match(verdict({ target: "settings", window: win, on: layers("nagi-launcher") }), /layer that can take the keyboard/)
})
