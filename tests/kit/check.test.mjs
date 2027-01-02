// `nagi applet check` (task 66a): what is right passes, what is wrong is said with its file and line,
// nothing of the user's is written, no process and no folder stays. Each test has folders of its own
// and runs several checks at once; the network is a fake curl. The Quickshell is the real one, with no
// screen, in a runtime folder of the command's own: the session's shell doesn't see it.
import "../env-guard.mjs"
import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { readLog } from "../../bin/nagi-applet-check.mjs"
import { recipes, quick } from "./recipes.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const quickshell = spawnSync("sh", ["-c", "command -v quickshell"]).status === 0
const options = { skip: quickshell ? false : "needs quickshell", concurrency: 2 }
const FIRST = { amount: 1, base: "EUR", rates: { "2026-12-30": { USD: 1.05, GBP: 0.83, JPY: 172, BRL: 6 }, "2026-12-31": { USD: 1.0585, GBP: 0.83, JPY: 172.1, BRL: 6.06 } } }

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-check-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, "config"), bin = join(dir, "bin"), tmp = join(dir, "tmp"), at = join(dir, "applets with space")
  for (const d of [join(config, "applets"), bin, tmp, at]) mkdirSync(d, { recursive: true })
  writeFileSync(join(bin, "curl"), `#!/bin/sh\ncat <<'X'\n${JSON.stringify(FIRST)}\nX\n`)
  chmodSync(join(bin, "curl"), 0o755)
  writeFileSync(join(config, "settings.json"), JSON.stringify({ appearance: { theme: "nagi-akane" } }))
  const env = { PATH: bin + ":" + process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: config, TMPDIR: tmp, LANG: "C.UTF-8" }
  // → { status, out }: the report without the folder's line and the picture's
  const check = (args, more = {}) => new Promise(done => {
    const p = spawn(join(repo, "bin/nagi"), ["applet", "check", ...args], { cwd: dir, env: { ...env, ...more } })
    let out = "", err = ""
    p.stdout.on("data", d => out += d); p.stderr.on("data", d => err += d)
    p.on("close", status => done({ status, out, err }))
  })
  const applet = (id, files, base = at) => {
    mkdirSync(join(base, id), { recursive: true })
    for (const [name, text] of Object.entries(files)) writeFileSync(join(base, id, name), text)
    return join(base, id)
  }
  return { dir, config, tmp, at, check, applet }
}
const manifest = (id, more = {}) => JSON.stringify({ id, name: id, description: "d", icon: "bell", tint: "blue", version: "0.1.0", requires: [], mode: "none", section: "right", collapsible: true, settings: {}, ...more }, null, 2)
const widget = (body = "", text = '"x"') => `import QtQuick
import qs.components
AppletWidget {
  id: root
  implicitWidth: face.implicitWidth; implicitHeight: face.implicitHeight
  Label { id: face; text: ${text} }
  ${body}
}
`
const panel = body => `import QtQuick
import qs.components
AppletPanel {
  id: root
  title: "T"
  ${body}
}
`
// the processes a mark in the environment tells
const withEnv = mark => readdirSync("/proc").filter(p => /^\d+$/.test(p)).filter(p => { try { return readFileSync(`/proc/${p}/environ`, "latin1").includes(mark) } catch (e) { return false } })
const png = file => { const b = readFileSync(file); assert.equal(b.toString("latin1", 1, 4), "PNG"); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } }
const tree = dir => readdirSync(dir, { recursive: true }).sort().map(f => { try { return f + "\0" + readFileSync(join(dir, f), "latin1") } catch (e) { return f } })

describe("nagi applet check", options, () => {
  test("the guide's recipes and the example pass, in two themes; nothing is written but the picture", async t => {
    const s = setup(t)
    for (const [id, files] of Object.entries({ ...recipes, ...quick })) s.applet(id, files)
    s.applet("my-load", quick["my-load"], join(s.config, "applets"))
    const before = tree(s.config)
    for (const ids of [["my-rates", "my-system", "my-todo"], ["my-emoji", "my-load", "example"]])
      await Promise.all(ids.map(async id => {
        const out = join(s.dir, id + ".png")
        const r = await s.check([["example", "my-load"].includes(id) ? id : join(s.at, id), "--theme", "nagi-shizuka", "--theme", "nagi-akane-light", "--out", out])
        assert.equal(r.status, 0, id + r.out + r.err)
        assert.match(r.out, /\nNo problems found\nDrawn: .*\n$/, r.out)
        assert.equal(r.err, "")
        // both states side by side, but for the one that never has data
        const size = png(out)
        assert.ok(size.height > 250 && (id === "my-emoji" ? size.width < 800 : size.width > 1100), id + JSON.stringify(size))
      }))
    assert.deepEqual(tree(s.config), before)
    assert.deepEqual(readdirSync(s.tmp), [])
  })

  test("broken QML, and an error there is only without data: each with its file and line", async t => {
    const s = setup(t)
    const poll = { mode: "poll", interval: 5 }
    const all = {
      syntax: { "manifest.json": manifest("syntax"), "Widget.qml": widget("Label { text: }") },
      type: { "manifest.json": manifest("type"), "Widget.qml": widget(), "Panel.qml": panel("Nope {}") },
      nodata: { "manifest.json": manifest("nodata", poll), "backend.sh": "echo '{\"n\": 3}'", "Widget.qml": widget("", "root.backendData.n") },
      late: { "manifest.json": manifest("late", poll), "backend.sh": "echo '{\"n\": 3}'", "Widget.qml": widget(), "Panel.qml": panel("Label { text: root.backendData ? root.backendData.list.length : 0 }") },
      parts: { "manifest.json": manifest("parts"), "Widget.qml": widget(`Icon { name: "nope" }
  Icon { path: "M1 2 <b>" }
  Label { color: root.theme.color.nope }
  Component.onCompleted: console.warn("mine: " + 1)`) },
      bare: { "manifest.json": manifest("bare"), "Widget.qml": "import QtQuick\nItem {\n}\n" },
      flat: { "manifest.json": manifest("flat"), "Widget.qml": "import qs.components\nAppletWidget {\n}\n" },
      loop: { "manifest.json": manifest("loop"), "Widget.qml": widget("Component.onCompleted: { while (true) {} }") },
    }
    for (const [id, files] of Object.entries(all)) s.applet(id, files)
    const said = {}
    const ids = Object.keys(all)
    for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(async id => { said[id] = await s.check([join(s.at, id), "--theme", "nagi-shizuka"], id === "loop" ? { NAGI_CHECK_DRAW_MS: "5000" } : {}) }))
    const has = (id, status, ...lines) => { assert.equal(said[id].status, status, id + said[id].out + said[id].err); for (const l of lines) assert.match(said[id].out, l) }
    has("syntax", 1, /^syntax\/Widget\.qml:7: error: /m)
    has("type", 1, /^type\/Panel\.qml:6: error: Nope is not a type$/m, /^1 error, 0 warnings$/m, /^Drawn: /m)
    has("nodata", 1, /^nodata\/Widget\.qml:6: error: TypeError: .* of null \(without data\)$/m, /^1 error, 0 warnings$/m)
    has("late", 1, /^late\/Panel\.qml:6: error: TypeError: .*undefined \(with data\)$/m)
    has("parts", 1, /^parts\/Widget\.qml:7: error: Nagi has no icon "nope"/m, /^parts\/Widget\.qml:8: error: Icon's path: /m, /^parts\/Widget\.qml:9: error: Unable to assign/m, /^parts\/Widget\.qml:10: warning: console\.warn: mine: 1$/m)
    has("bare", 1, /^bare\/Widget\.qml:2: error: the root is not an AppletWidget/m)
    has("flat", 0, /^flat\/Widget\.qml:2: warning: takes no room/m)
    has("loop", 1, /^loop\/Widget\.qml: error: still busy after 5 s/m)
    assert.deepEqual(readdirSync(s.tmp).filter(f => !/^nagi-check-[a-z]+-[0-9a-f]{6}\.png$/.test(f)), [])
  })

  test("a manifest that isn't right", async t => {
    const s = setup(t)
    const Widget = { "Widget.qml": widget() }
    const all = {
      json: ['{\n  "id": "json",\n  "name" "x"\n}', /^json\/manifest\.json:3: error: not valid JSON/m],
      name: [manifest("other"), /^name\/manifest\.json:2: error: id: "other" is not the folder's name, "name"$/m],
      icon: [manifest("icon", { icon: "sun" }), /^icon\/manifest\.json:5: error: icon: Nagi has none called "sun"/m],
      mode: [manifest("mode", { mode: "often" }), /^mode\/manifest\.json:9: error: mode: "often" is not "none", "poll", "stream"$/m],
      tools: [manifest("tools", { requires: ["nagi-no-such-tool"] }), /^tools\/manifest\.json:8: error: requires: "nagi-no-such-tool" is not installed/m],
      nobackend: [manifest("nobackend", { mode: "poll", interval: "5" }), /:9: error: mode "poll" needs a backend\.sh$/m, /:13: error: interval: "5" is not a number/m],
      kinds: [manifest("kinds", { requires: "jq", settings: [], collapsible: 1, more: 1 }), /requires: "jq" is not a list/, /settings: \[\] is not an object/, /collapsible: 1 is not true or false/, /:13: warning: unknown field "more"/],
    }
    const entries = Object.entries(all)
    for (let i = 0; i < entries.length; i += 4) await Promise.all(entries.slice(i, i + 4).map(async ([id, [text, ...lines]]) => {
      const r = await s.check([s.applet(id, { ...Widget, "manifest.json": text })])
      assert.equal(r.status, 1, id + r.out)
      for (const l of lines) assert.match(r.out, l)
    }))
    const none = await s.check([s.applet("none", { "readme.md": "" })])
    assert.match(none.out, /none\/manifest\.json: error: there is none\nnone\/Widget\.qml: error: there is none\n2 errors/)
    assert.ok(!none.out.includes("Drawn"))
    for (const [why, ...args] of [[/usage: nagi applet check/], [/usage/, "a", "b"], [/no applet or folder "nope"/, "nope"], [/--settings is not valid JSON/, "example", "--settings", "{"], [/takes an object/, "example", "--settings", "[]"],
      [/takes a \.png/, "example", "--out", "x.html"], [/no theme "nope"/, "example", "--theme", "nope"], [/can't read/, "example", "--data", "nope.json"]]) {
      const r = await s.check(args)
      assert.equal(r.status, 1); assert.match(r.err, why); assert.equal(r.out, "")
    }
  })

  test("the backend: fails, is late, prints rubbish; a stream; its options; nothing stays running", async t => {
    const s = setup(t)
    const poll = { mode: "poll", interval: 5 }, stream = { mode: "stream" }
    const make = (id, more, backend) => s.applet(id, { "manifest.json": manifest(id, more), "backend.sh": backend, "Widget.qml": widget() })
    const fast = { NAGI_CHECK_BACKEND_MS: "3000" }
    const pids = join(s.dir, "pids")
    const cases = [
      [[make("fails", poll, "true\nnagi-no-such-command\nexit 3")], 1, /^fails\/backend\.sh:2: error: ended with 3: nagi-no-such-command: command not found$/m],
      [[make("late", poll, `echo $$ >>${pids}; sleep 300`)], 1, /^late\/backend\.sh: error: no answer after 3 s$/m],
      [[make("rubbish", poll, "echo hello")], 1, /^rubbish\/backend\.sh: error: not one JSON value: "hello"$/m],
      [[make("two", poll, "echo '{}'; echo '{}'")], 1, /^two\/backend\.sh: error: not one JSON value/m],
      [[make("empty", poll, "true")], 1, /^empty\/backend\.sh: error: printed nothing$/m],
      // children in another session too
      [[make("streams", stream, `setsid sleep 300 & sleep 300 & echo $! >>${pids}; echo; echo '{"n": 1}'; while :; do sleep 1; done`)], 0, /No problems found/],
      [[make("ends", stream, "echo '{}'")], 0, /^ends\/backend\.sh: warning: ended by itself \(0\)/m],
      [[make("silent", stream, "sleep 300")], 1, /^silent\/backend\.sh: error: no line after 3 s$/m],
      [[make("unused", poll, `touch ${join(s.dir, "ran")}`), "--data", "data.json"], 0, /No problems found/],
    ]
    writeFileSync(join(s.dir, "data.json"), '{"n": 1}')
    for (let i = 0; i < cases.length; i += 4) await Promise.all(cases.slice(i, i + 4).map(async ([args, status, line]) => {
      const r = await s.check(args, fast)
      assert.equal(r.status, status, r.out + r.err); assert.match(r.out, line)
    }))
    assert.ok(!existsSync(join(s.dir, "ran")), "--data: the backend doesn't run")
    for (const pid of readFileSync(pids, "utf8").trim().split("\n")) assert.ok(!existsSync("/proc/" + pid), pid)
    assert.deepEqual(withEnv("NAGI_CONFIG_DIR=" + s.config), [])

    // the merged settings, in the backend and in the QML: the manifest's, then --settings or the bar's entry
    const echo = { "manifest.json": manifest("my-echo", { ...poll, settings: { a: 1, b: 2 } }), "backend.sh": 'printf "%s" "$NAGI_APPLET_SETTINGS"', "Widget.qml": widget("onBackendDataChanged: console.warn(JSON.stringify([backendData, settings]))") }
    s.applet("my-echo", echo, join(s.config, "applets"))
    const odd = { b: 'a "quote" \\ and ção $HOME' }
    writeFileSync(join(s.config, "bar.json"), JSON.stringify({ right: ["clock", { id: "my-echo", ...odd }] }))
    const [bar, given] = await Promise.all([s.check(["my-echo"]), s.check(["my-echo", "--settings", '{"a": 5}'])])
    const both = v => JSON.stringify([v, v])
    assert.ok(bar.out.includes(both({ a: 1, ...odd })), bar.out)
    assert.ok(given.out.includes(both({ a: 5, b: 2 })), given.out)
  })

  test("stopped half way: nothing stays", async t => {
    const s = setup(t)
    const dir = s.applet("slow", { "manifest.json": manifest("slow", { mode: "poll", interval: 5 }), "backend.sh": "sleep 300", "Widget.qml": widget() })
    const p = spawn(join(repo, "bin/nagi"), ["applet", "check", dir], { env: { PATH: process.env.PATH, HOME: s.dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: s.config, TMPDIR: s.tmp }, stdio: "ignore" })
    for (let i = 0; i < 100 && withEnv("TMPDIR=" + s.tmp).length < 3; i++) await new Promise(r => setTimeout(r, 50))
    assert.ok(withEnv("TMPDIR=" + s.tmp).length >= 3)
    p.kill("SIGTERM")
    assert.equal(await new Promise(r => p.on("close", r)), 143)
    assert.deepEqual(withEnv("TMPDIR=" + s.tmp), [])
    assert.deepEqual(readdirSync(s.tmp), [])
  })
})

test("its entry imports the shell's modules, and the greeter's copy doesn't take it", () => {
  const modules = file => [...readFileSync(join(repo, "shell", file), "utf8").matchAll(/^import (qs[\w.]*)/gm)].map(m => m[1]).sort()
  assert.deepEqual(modules("applet-check.qml"), modules("shell.qml"))
  assert.doesNotMatch(readFileSync(join(repo, "install/greeter-files.sh"), "utf8"), /applet-check/)
})

test("the log: only what is the applet's counts", () => {
  const log = `  WARN: This plugin does not support setting window masks
  WARN quickshell.dbus: Could not connect: No such file
  WARN scene: file:///n/shell/services/Audio.qml[3:-1]: TypeError: x of null
  WARN qml: Theme: something
  WARN scene: file:///n/shell/components/VolumeRow.qml[9:-1]: Unable to assign [undefined] to double
  WARN scene: QML QQuickItem at file:///a%20b/Widget.qml[4:5]: Binding loop detected for property "width"`
  const { found } = readLog(log, "/a b", { "Widget.qml": "console.log(1)" })
  assert.deepEqual(found.map(f => [f.level, f.file, f.line]), [["warning", "", 0], ["error", "Widget.qml", 4]])
})
