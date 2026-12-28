// The photo is of the moment it was confirmed (52b): the selection layer is confirmed, and N ms after
// that the workspace changes. Each workspace is one solid colour, so the image itself says which one it
// shows, and a border of the layer or half a slide would be a second colour.
// Opt-in, as launcher-drag.test.mjs: `dev/bin/nagi-dev nested start --base --fake-system`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/capture-switch.test.mjs`.
//   NAGI_TEST_ROUNDS  rounds of each (mode, freeze, delay): default 2
//   NAGI_TEST_KEEP    a folder for the wrong images (default: none kept)
//   NAGI_TEST_DELAYS  ms between confirming and the switch: default 0,50,100,300,500
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { closeSync, copyFileSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync } from "node:fs"
import { connect } from "node:net"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dev = process.env.NAGI_TEST_DEV || fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const dir = join(process.env.XDG_RUNTIME_DIR || "/nonexistent", "nagi-dev/nested")
const nested = args => spawnSync(dev, ["nested", ...args], { encoding: "utf8", env: process.env, timeout: 20000 })
const run = (...args) => nested(["run", ...args])
const up = process.env.NAGI_TEST_NESTED === "1" && run("nagi", "shell", "status").status !== 3
const skip = up ? false : "needs NAGI_TEST_NESTED=1 and a running nested session"
const sleep = ms => new Promise(r => setTimeout(r, ms))

const COLORS = { 6: "2040c0", 7: "20c040" }
const GEOMETRY = { x: 300, y: 200, w: 400, h: 240 }
const rounds = Number(process.env.NAGI_TEST_ROUNDS || 2)
const delays = (process.env.NAGI_TEST_DELAYS || "0,50,100,300,500").split(",").map(Number)

async function until(check, what, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
    const v = check()
    if (v) return v
  }
  assert.fail(what)
}

test("nested: a workspace switch right after confirming isn't in the photo", { skip, timeout: 900000 }, async t => {
  const socket = join(process.env.XDG_RUNTIME_DIR, "hypr", run("sh", "-c", "echo $HYPRLAND_INSTANCE_SIGNATURE").stdout.trim(), ".socket.sock")
  // straight to the nested Hyprland: a process would add 10 ms to each delay
  const dispatch = lua => new Promise((ok, no) => {
    const s = connect(socket, () => s.write("dispatch " + lua))
    s.on("data", () => {}).on("end", ok).on("error", no)
  })
  const go = ws => dispatch(`hl.dsp.focus({ workspace = "${ws}" })`)
  const shots = join(dir, "captures")
  const logFile = join(dir, "shell.log")
  const captureLog = () => { try { return readFileSync(join(dir, "state/capture.log"), "utf8").trim().split("\n") } catch { return [] } }
  const shotOf = file => captureLog().find(l => l.includes(" | shot | ") && l.includes("/" + file + " sha "))
  const files = () => { try { return readdirSync(shots).filter(f => f.endsWith(".png")) } catch { return [] } }

  for (const [ws, c] of Object.entries(COLORS)) {
    await go(ws)
    await sleep(500)
    run("sh", "-c", `setsid -f foot -T solid-${ws} -o colors-dark.background=${c} -o colors-dark.foreground=${c} \
      -o 'colors-dark.cursor=${c} ${c}' sleep 1d >/dev/null 2>&1 </dev/null`)
    await until(() => run("hyprctl", "-j", "clients").stdout.includes("solid-" + ws), "the window of " + ws)
  }
  // the notice of one capture would be in the next
  run("nagi", "notify", "dnd", "on")
  t.after(() => { run("nagi", "notify", "dnd", "off"); for (const ws of Object.keys(COLORS)) run("pkill", "-f", "^foot -T solid-" + ws) })

  // when the shell says it was confirmed (its log, read as it is written)
  const confirmed = async () => {
    const fd = openSync(logFile, "r"), from = statSync(logFile).size
    const wait = (async () => {
      const buf = Buffer.alloc(65536)
      let at = from, text = ""
      for (const end = Date.now() + 5000; Date.now() < end; await new Promise(r => setImmediate(r))) {
        const n = readSync(fd, buf, 0, buf.length, at)
        at += n
        text += buf.toString("utf8", 0, n)
        if (/capture: (confirmed|run:)/.test(text)) return
      }
      assert.fail("it was not confirmed: " + text)
    })()
    return { wait: wait.finally(() => closeSync(fd)) }
  }

  // it opens selected again once drawn (state/capture.json)
  let drawn = (() => { try { return JSON.stringify(JSON.parse(readFileSync(join(dir, "state/capture.json"), "utf8")).region) === JSON.stringify(GEOMETRY) } catch { return false } })()
  const bad = [], times = []
  for (let i = 0; i < rounds; i++) for (const mode of ["region", "window", "screen"]) for (const freeze of [false, true]) for (const ms of delays) {
    const [from, to] = (i + delays.indexOf(ms)) % 2 ? [6, 7] : [7, 6]
    const by = mode !== "region" && i % 2 ? "click" : "key"
    await go(from)
    await sleep(600)
    for (const f of files()) rmSync(join(shots, f))
    run("nagi", "capture", "ui", mode, freeze ? "--freeze" : "--no-freeze")
    await until(() => run("hyprctl", "-j", "layers").stdout.includes('"nagi-capture"'), "the layer")
    await sleep(300)
    if (mode === "region" && !drawn) {
      drawn = true
      const r = nested(["pointer", "drag", ...[GEOMETRY.x, GEOMETRY.y, GEOMETRY.x + GEOMETRY.w, GEOMETRY.y + GEOMETRY.h].map(String)])
      assert.equal(r.status, 0, r.stderr)
    }
    const { wait } = await confirmed()
    const pressed = by === "key" ? nestedAsync(["press", "--on", "layer:nagi-capture", "return"]) : nestedAsync(["pointer", "click", "640", "300"])
    await wait
    if (ms) await sleep(ms)
    await go(to)
    const r = await pressed
    assert.equal(r.status, 0, r.stderr)
    await until(() => files().length === 1 && shotOf(files()[0]), "the file of " + mode + ", switch after " + ms + " ms by " + by)
    const file = join(shots, files()[0])
    // the colours of it, but for the bar, the dock and the window's border
    const crop = mode === "region" ? [] : ["-crop", "1000x400+140+120", "+repage"]
    const hist = await until(() => {
      const h = spawnSync("magick", [file, ...crop, "-format", "%c", "histogram:info:"], { encoding: "utf8" })
      return h.status === 0 && h.stdout.trim().split("\n")
    }, "readable")
    const colors = hist.map(l => (/#([0-9A-F]{6})/.exec(l) || [])[1]?.toLowerCase())
    const log = shotOf(files()[0])
    const took = (/confirmed .*\((\d+) ms later\)/.exec(log) || [])[1]
    if (took) times.push({ freeze, mode, took: Number(took) })
    // the first ~50 ms: the layer is still leaving the screen and there is no image yet. A switch that
    // fast (no hand is) counts as one already running: the other workspace, but still
    const early = ms <= 50 && !freeze && colors[0] === COLORS[to]
    const ok = colors.length === 1 && (colors[0] === COLORS[from] || early)
    const what = `${mode}${freeze ? " frozen" : ""} by ${by}, switch after ${ms} ms`
    if (!ok && process.env.NAGI_TEST_KEEP) copyFileSync(file, join(process.env.NAGI_TEST_KEEP, `bad-${mode}-${ms}-${i}.png`))
    if (!ok) bad.push(what + ": " + (colors.length > 1 ? colors.length + " colours (" + hist.slice(0, 4).map(l => l.trim().split(" ")[0] + colors[hist.indexOf(l)]).join(" ") + ")" : colors[0] === COLORS[to] ? "the OTHER workspace" : colors[0]) + "\n    " + log)
    console.log(`${ok ? "ok " : "BAD"} ${what}${ok && early ? " (the other one, still)" : ""}${took ? ", image " + took + " ms after confirming" : ""}`)
  }
  const live = times.filter(x => !x.freeze).map(x => x.took).sort((a, b) => a - b)
  if (live.length) console.log(`confirm → image, live: median ${live[live.length >> 1]} ms, max ${live.at(-1)} ms (n=${live.length})`)
  assert.deepEqual(bad, [], bad.length + " wrong:\n" + bad.join("\n"))
})

function nestedAsync(args) {
  return new Promise(ok => {
    const p = spawn(dev, ["nested", ...args], { env: process.env })
    let stderr = ""
    p.stderr.on("data", d => stderr += d)
    p.on("close", status => ok({ status, stderr }))
  })
}
