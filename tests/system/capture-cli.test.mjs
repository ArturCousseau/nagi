// `nagi capture` and `nagi record` against shims for hyprctl, grim, wl-copy and notify-send,
// in temporary folders: nothing of the screen, the clipboard or the real folders is touched.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { inflateSync } from "node:zlib"

const root = fileURLToPath(new URL("../../", import.meta.url))
const MONITORS = JSON.stringify([
  { name: "A", x: 0, y: 0, width: 40, height: 20, scale: 1, focused: true, activeWorkspace: { id: 3 }, specialWorkspace: { id: 0 } },
  { name: "B", x: 40, y: 0, width: 50, height: 25, scale: 1.25, focused: false, activeWorkspace: { id: 2 }, specialWorkspace: { id: 0 } }])
const SHIMS = {
  hyprctl: `case "$*" in *monitors*) cat "$T/monitors.json" ;; *layers*) echo "{}" ;;
  *clients*) cat "$T/clients.json" 2>/dev/null || echo "[]" ;;
  *dispatch*) echo "$*" >>"$T/dispatch.log"; echo ok ;; *) echo "[]" ;; esac`,
  // a frame of one colour per monitor (A red, B blue), or a marker file for a PNG shot
  grim: `echo "$*" >>"$T/grim.log"
out=\${!#}
if [[ "$*" == *"-t ppm"* ]]; then
  case "$*" in *"-o A "*) w=40 h=20 c='\\xff\\x00\\x00' ;; *) w=50 h=25 c='\\x00\\x00\\xff' ;; esac
  { printf 'P6\\n%d %d\\n255\\n' $w $h; for ((i = 0; i < w * h; i++)); do printf "$c"; done; } >"$out"
else echo "fresh $(cat "$T/scene" 2>/dev/null)" >"$out"; fi`,
  "wl-copy": `echo "$*" >>"$T/wl.args"; cat >"$T/wl.data"`,
  "wl-paste": `cat "$T/wl.data" 2>/dev/null`,
  "notify-send": `echo "$*" >>"$T/notify.log"`,
  "xdg-user-dir": `echo "$HOME/Media-$1"`,
}

function setup() {
  const T = mkdtempSync(join(tmpdir(), "nagi-capture-"))
  const bin = join(T, "bin")
  for (const d of [bin, join(T, "run"), join(T, "config"), join(T, "state"), join(T, "home")]) mkdirSync(d, { mode: 0o700 })
  for (const [name, body] of Object.entries(SHIMS)) {
    writeFileSync(join(bin, name), "#!/usr/bin/env bash\n" + body + "\n")
    chmodSync(join(bin, name), 0o755)
  }
  // never the session's shell
  for (const name of ["qs", "quickshell", "pgrep"]) {
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 1\n")
    chmodSync(join(bin, name), 0o755)
  }
  writeFileSync(join(T, "monitors.json"), MONITORS)
  const env = { PATH: bin + ":" + process.env.PATH, T, HOME: join(T, "home"), NAGI_PATH: root.replace(/\/$/, ""),
    XDG_RUNTIME_DIR: join(T, "run"), NAGI_CONFIG_DIR: join(T, "config"), NAGI_STATE_DIR: join(T, "state"),
    XDG_CONFIG_HOME: join(T, "config"), NAGI_NESTED: "1", WAYLAND_DISPLAY: "nagi-test-none", LANG: "C.UTF-8" }
  for (const t of ["hyprctl", "grim", "wl-copy", "wl-paste", "notify-send"]) {
    const r = spawnSync("sh", ["-c", "command -v " + t], { env, encoding: "utf8" })
    assert.equal(r.stdout.trim(), join(bin, t), "the shim must be first in PATH")
  }
  const nagi = (...args) => spawnSync(join(root, "bin/nagi"), args, { env, encoding: "utf8", timeout: 30000 })
  return { T, env, nagi, read: f => readFileSync(join(T, f), "utf8") }
}

test("config: defaults, set, default again, refused values", () => {
  const { T, nagi } = setup()
  const all = JSON.parse(nagi("capture", "config", "get", "--json").stdout)
  assert.deepEqual(all, { folder: T + "/home/Media-PICTURES/Screenshots", "recordings-folder": T + "/home/Media-VIDEOS/Recordings",
    copy: "on", "copy-recordings": "off", freeze: "off", camera: "off", "camera-device": "",
    "camera-corner": "bottom-right", "camera-size": "small", "camera-mirror": "off" })
  assert.equal(nagi("capture", "config", "set", "folder", T + "/shots").status, 0)
  assert.equal(nagi("capture", "config", "get", "folder").stdout.trim(), T + "/shots")
  assert.equal(nagi("capture", "config", "set", "recordings-folder", "~/vids").status, 0)
  assert.equal(nagi("capture", "config", "get", "recordings-folder").stdout.trim(), T + "/home/vids")
  assert.equal(nagi("capture", "config", "set", "folder", "default").status, 0)
  assert.match(nagi("capture", "config", "get", "folder").stdout, /Media-PICTURES\/Screenshots/)
  assert.notEqual(nagi("capture", "config", "set", "folder", "relative/path").status, 0)
  assert.notEqual(nagi("capture", "config", "set", "copy", "maybe").status, 0)
  rmSync(T, { recursive: true })
})

test("a screenshot goes to the configured folder, copied unless configured off", () => {
  const { T, nagi, read } = setup()
  nagi("capture", "config", "set", "folder", T + "/shots")
  let r = nagi("capture", "region", "--geometry", "1,1 5x5")
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.trim().startsWith(T + "/shots/capture-"), r.stdout)
  assert.match(read("wl.args"), /--type image\/png/)
  assert.match(read("state/capture.log"), /shot \| region \| region 1,1 5x5 \| on A ws 3 scale 1 \| focused A \| source fresh/)
  rmSync(join(T, "wl.args"))
  nagi("capture", "config", "set", "copy", "off")
  r = nagi("capture", "screen", "--output", "B")
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!existsSync(join(T, "wl.args")))
  // asked for: copied whatever the setting says
  nagi("capture", "screen", "--output", "B", "--copy")
  assert.ok(existsSync(join(T, "wl.args")))
  rmSync(T, { recursive: true })
})

// the PNG's size and first pixel
function png(file) {
  const b = readFileSync(file)
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20)
  const idat = b.subarray(41, 41 + b.readUInt32BE(33))
  return { w, h, first: [...inflateSync(idat).subarray(1, 4)] }
}

test("frozen: cut from the frames of the start, nothing shot at the end, the frames removed", () => {
  const { T, nagi, read } = setup()
  nagi("capture", "config", "set", "folder", T + "/shots")
  const f = nagi("capture", "_freeze")
  assert.equal(f.status, 0, f.stderr)
  const meta = JSON.parse(f.stdout)
  assert.deepEqual(meta.frames.map(x => [x.name, x.w, x.h]), [["A", 40, 20], ["B", 40, 20]])
  // the screen moves on
  writeFileSync(join(T, "monitors.json"), MONITORS.replace('"id":3', '"id":9'))
  rmSync(join(T, "grim.log"))
  const r = nagi("capture", "region", "--geometry", "44,4 8x4", "--frozen", meta.dir)
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(png(r.stdout.trim()), { w: 10, h: 5, first: [0, 0, 255] })
  assert.ok(!existsSync(join(T, "grim.log")), "grim ran again")
  assert.ok(!existsSync(meta.dir), "frames left behind")
  assert.match(read("state/capture.log"), /on B ws 2 scale 1\.25 \| focused A \| source frozen \(frame of /)
  // only a frames folder of ours is ever taken (and removed)
  const bad = nagi("capture", "screen", "--output", "A", "--frozen", T + "/config")
  assert.notEqual(bad.status, 0)
  assert.ok(existsSync(join(T, "config")))
  rmSync(T, { recursive: true })
})

test("a finished recording: copied as a file only when configured", () => {
  for (const copy of [false, true]) {
    const { T, nagi, env } = setup()
    nagi("capture", "config", "set", "copy-recordings", copy ? "on" : "off")
    const file = join(T, "my video.mp4")
    const r = spawnSync(join(root, "bin/nagi"), ["record", "_run", file, "screen", "false", "false", "", "A", "sh", "-c", `echo x >"${file}"`],
      { env, encoding: "utf8", timeout: 30000 })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(existsSync(join(T, "wl.args")), copy)
    if (copy) {
      assert.match(readFileSync(join(T, "wl.args"), "utf8"), /--type text\/uri-list/)
      assert.equal(readFileSync(join(T, "wl.data"), "utf8"), "file://" + T + "/my%20video.mp4\r\n")
    }
    spawnSync("sleep", ["0.5"])
    rmSync(T, { recursive: true, force: true })
  }
})

// 52d: as pickRecorder. `--version`: nothing would be recorded even if it ran
test("nested: record _run runs an installed wf-recorder only when allowed, gpu-screen-recorder never", () => {
  const { T, env } = setup()
  const run = (bin, allow) => spawnSync(join(root, "bin/nagi"), ["record", "_run", join(T, "a.mp4"), "screen", "false", "false", "", "A", bin, "--version"],
    { env: { ...env, NAGI_NESTED: "1", NAGI_ALLOW_NESTED_RECORD: allow }, encoding: "utf8", timeout: 30000 }).stderr
  for (const [bin, allow, refused] of [["wf-recorder", "", true], ["wf-recorder", "1", false], ["gpu-screen-recorder", "", true], ["gpu-screen-recorder", "1", true]]) {
    if (!existsSync("/usr/bin/" + bin)) continue
    assert.equal(/record _run refuses/.test(run("/usr/bin/" + bin, allow)), refused, bin + " " + allow)
  }
  spawnSync("sleep", ["0.5"])
  rmSync(T, { recursive: true, force: true })
})

// ── 38b ─────────────────────────────────────────────────────────────────

const sleep = ms => spawnSync("sleep", [String(ms / 1000)])
function noticed(T) {
  for (let i = 0; i < 200 && !existsSync(join(T, "notify.log")); i++) sleep(50)
  assert.ok(existsSync(join(T, "notify.log")), "the capture's notice never went out")
}
const sha = file => spawnSync("sha256sum", [file], { encoding: "utf8" }).stdout.slice(0, 12)

test("following captures, with and without a workspace switch, are different files and say so in the log", () => {
  const { T, nagi, read } = setup()
  nagi("capture", "config", "set", "folder", T + "/shots")
  const taken = []
  const shot = (scene, ...args) => {
    writeFileSync(join(T, "scene"), scene)
    const r = nagi("capture", ...args)
    assert.equal(r.status, 0, r.stderr)
    taken.push(r.stdout.trim())
  }
  shot("ws3", "screen", "--output", "A")
  // the same screen again, nothing changed: same content, but a file of its own
  shot("ws3", "screen", "--output", "A")
  // a switch of workspace in between
  shot("ws4", "screen", "--output", "A")
  writeFileSync(join(T, "monitors.json"), MONITORS.replace('"id":3', '"id":4'))
  shot("ws5", "region", "--geometry", "1,1 5x5")
  assert.equal(new Set(taken).size, 4, "four files")
  const hashes = taken.map(sha)
  assert.equal(hashes[0], hashes[1], "identical screen, identical bytes")
  assert.notEqual(hashes[1], hashes[2], "after the switch")
  assert.notEqual(hashes[2], hashes[3])
  sleep(1200)
  const log = read("state/capture.log").trim().split("\n")
  const shots = log.filter(l => l.includes(" | shot | "))
  assert.equal(shots.length, 4)
  shots.forEach((l, i) => assert.ok(l.includes("file " + taken[i] + " sha " + hashes[i]), l))
  assert.ok(shots[2].includes("preview " + hashes[2]))
  // the clipboard read back after each copy: what was copied
  const clips = log.filter(l => l.includes(" | clipboard | "))
  assert.equal(clips.length, 4)
  assert.ok(clips.every(l => l.endsWith("| match")), clips.join("\n"))
  rmSync(T, { recursive: true, force: true })
})

test("a clipboard that holds something else is logged as DIFFERENT", () => {
  const { T, nagi, read, env } = setup()
  nagi("capture", "config", "set", "folder", T + "/shots")
  // a manager that puts the old selection back
  writeFileSync(join(T, "bin/wl-paste"), "#!/usr/bin/env bash\necho an old picture\n")
  const r = nagi("capture", "screen", "--output", "A")
  assert.equal(r.status, 0, r.stderr)
  sleep(1200)
  assert.match(read("state/capture.log"), /\| clipboard \| file .* \| DIFFERENT/)
  rmSync(T, { recursive: true, force: true })
})

test("a frozen capture logs the hash of the frames it was cut from", () => {
  const { T, nagi, read } = setup()
  nagi("capture", "config", "set", "folder", T + "/shots")
  const meta = JSON.parse(nagi("capture", "_freeze").stdout)
  const r = nagi("capture", "region", "--geometry", "44,4 8x4", "--frozen", meta.dir, "--no-copy")
  assert.equal(r.status, 0, r.stderr)
  assert.match(read("state/capture.log"), /source frozen \(frame of [^)]*\) \| file \S+ sha [0-9a-f]{12} \| frame [0-9a-f]{12} freeze-/)
  // the notice goes out from a detached `capture _notify`: it must be done before T goes
  noticed(T)
  rmSync(T, { recursive: true, force: true })
})

test("camera list reads /sys, never a device; on and off are the default for recordings", () => {
  const { T, nagi, env } = setup()
  const v4l = join(T, "v4l")
  const dev = (n, name, index) => {
    mkdirSync(join(v4l, n), { recursive: true })
    writeFileSync(join(v4l, n, "name"), name + "\n")
    writeFileSync(join(v4l, n, "index"), index + "\n")
  }
  dev("video0", "Integrated Camera", 0)
  dev("video1", "Integrated Camera", 1)
  dev("video2", "USB Cam", 0)
  env.NAGI_V4L_DIR = v4l
  const nagiV = (...a) => spawnSync(join(root, "bin/nagi"), a, { env, encoding: "utf8", timeout: 30000 })
  assert.deepEqual(JSON.parse(nagiV("capture", "camera", "list", "--json").stdout),
    [{ value: "/dev/video0", label: "Integrated Camera (video0)" }, { value: "/dev/video2", label: "USB Cam (video2)" }])
  assert.equal(nagiV("capture", "camera", "list").stdout, "/dev/video0\tIntegrated Camera (video0)\n/dev/video2\tUSB Cam (video2)\n")
  assert.equal(JSON.parse(nagiV("capture", "camera", "options").stdout)[0].value, "")
  assert.equal(nagiV("capture", "camera", "on").status, 0)
  assert.equal(nagiV("capture", "config", "get", "camera").stdout.trim(), "on")
  nagiV("capture", "camera", "off")
  assert.equal(nagiV("capture", "config", "get", "camera").stdout.trim(), "off")
  assert.notEqual(nagiV("capture", "camera", "sideways").status, 0)
  // none: an empty list, no options for Settings
  env.NAGI_V4L_DIR = join(T, "nothing")
  assert.deepEqual(JSON.parse(nagiV("capture", "camera", "options").stdout), [])
  rmSync(T, { recursive: true, force: true })
})

test("a recording with the camera: its window opens before it, closes with it; the recorder gets no camera", () => {
  const { T, env } = setup()
  const v4l = join(T, "v4l")
  mkdirSync(join(v4l, "video0"), { recursive: true })
  writeFileSync(join(v4l, "video0/name"), "Fake\n")
  writeFileSync(join(v4l, "video0/index"), "0\n")
  // a fake recorder: writes its arguments, makes the file, ends on INT
  writeFileSync(join(T, "bin/gpu-screen-recorder"), `#!/usr/bin/env bash
echo "$@" >"$T/gsr.args"
out=\${!#}
echo video >"$out"
trap 'exit 0' INT
while :; do sleep 0.2; done
`)
  // a fake mpv: notes its arguments and stays until TERM
  writeFileSync(join(T, "bin/mpv"), `#!/usr/bin/env bash
echo "$@" >"$T/mpv.args"
trap 'exit 0' TERM
while :; do sleep 0.1; done
`)
  chmodSync(join(T, "bin/gpu-screen-recorder"), 0o755)
  chmodSync(join(T, "bin/mpv"), 0o755)
  // the window Hyprland reports once mpv is up (the shim answers the same from the start)
  writeFileSync(join(T, "clients.json"), JSON.stringify([{ address: "0xabc", class: "nagi-camera", mapped: true, at: [10, 10], size: [40, 30], pid: 1 }]))
  const e = Object.assign({}, env, { NAGI_V4L_DIR: v4l, NAGI_RECORDINGS_DIR: join(T, "videos") })
  delete e.NAGI_NESTED
  const run = (...a) => spawnSync(join(root, "bin/nagi"), a, { env: e, encoding: "utf8", timeout: 30000 })
  assert.equal(run("capture", "config", "set", "camera-corner", "top-left").status, 0)
  assert.equal(run("capture", "config", "set", "camera-mirror", "on").status, 0)
  let r = run("record", "screen", "--output", "A", "--camera")
  assert.equal(r.status, 0, r.stderr + r.stdout)
  // the recorder has no camera in its line any more
  const args = readFileSync(join(T, "gsr.args"), "utf8").trim()
  assert.match(args, /^-w A -f 60 -o /, args)
  assert.ok(!args.includes("v4l2"))
  // mpv: the right device, mirrored, app id, no border
  const mpv = readFileSync(join(T, "mpv.args"), "utf8")
  assert.match(mpv, /--wayland-app-id=nagi-camera/)
  assert.match(mpv, /--vf=hflip/)
  assert.match(mpv, /--no-border/)
  assert.match(mpv, /av:\/\/v4l2:\/dev\/video0$/m)
  // placed (top-left of monitor A, a 40×20 one: the 40×30 window is clamped into it) and brought to the top
  const dispatch = readFileSync(join(T, "dispatch.log"), "utf8")
  assert.match(dispatch, /hl\.dsp\.window\.move\(\{ x = 0, y = 0, window = "address:0xabc" \}\)/, dispatch)
  assert.match(dispatch, /alter_zorder/)
  const st = JSON.parse(run("record", "status", "--json").stdout)
  assert.equal(st.camera, true)
  assert.match(readFileSync(join(T, "state/capture.log"), "utf8"), /\| record \| screen .*camera top-left small/)
  assert.ok(existsSync(join(T, "state/camera.run")), "the window is open while recording")
  r = run("record", "stop")
  assert.equal(r.status, 0, r.stderr)
  sleep(1500)
  assert.ok(!existsSync(join(T, "state/camera.run")), "the window is closed with the recording")
  // no camera at all: refused before anything starts
  rmSync(join(T, "mpv.args"))
  e.NAGI_V4L_DIR = join(T, "nothing")
  r = run("record", "screen", "--output", "A", "--camera")
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /no camera found/)
  assert.ok(!existsSync(join(T, "mpv.args")), "mpv never started")
  sleep(500)
  rmSync(T, { recursive: true, force: true })
})

test("camera preview opens the window alone, again closes it; nested refuses a real camera", () => {
  const { T, env } = setup()
  writeFileSync(join(T, "bin/mpv"), `#!/usr/bin/env bash
echo "$@" >"$T/mpv.args"
trap 'exit 0' TERM
while :; do sleep 0.1; done
`)
  chmodSync(join(T, "bin/mpv"), 0o755)
  writeFileSync(join(T, "clients.json"), JSON.stringify([{ address: "0xabc", class: "nagi-camera", mapped: true, at: [10, 10], size: [40, 30], pid: 1 }]))
  const run = (...a) => spawnSync(join(root, "bin/nagi"), a, { env, encoding: "utf8", timeout: 30000 })
  // NAGI_NESTED=1 and no test source: it will not look for a camera
  let r = run("capture", "camera", "preview")
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /nested: no real camera/)
  env.NAGI_CAMERA_SOURCE = "av://lavfi:testsrc2"
  r = run("capture", "camera", "preview")
  assert.equal(r.status, 0, r.stderr)
  assert.match(readFileSync(join(T, "mpv.args"), "utf8"), /av:\/\/lavfi:testsrc2$/m)
  assert.ok(existsSync(join(T, "state/camera.run")))
  r = run("capture", "camera", "preview")
  assert.match(r.stdout, /closed/)
  assert.ok(!existsSync(join(T, "state/camera.run")))
  assert.equal(run("capture", "camera", "close").status, 0, "closing nothing is fine")
  rmSync(T, { recursive: true, force: true })
})

// ── 52b ─────────────────────────────────────────────────────────────────

const shim = (T, name, body) => { writeFileSync(join(T, "bin", name), "#!/usr/bin/env bash\n" + body + "\n"); chmodSync(join(T, "bin", name), 0o755) }
const start = (env, ...args) => {
  const p = spawn(join(root, "bin/nagi"), args, { env })
  const o = { out: "", err: "", pid: p.pid }
  p.stdout.on("data", d => o.out += d)
  p.stderr.on("data", d => o.err += d)
  o.done = new Promise(r => p.on("close", code => r(Object.assign(o, { code }))))
  return o
}
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(check, what) {
  for (let i = 0; i < 200; i++) { if (check()) return; await wait(25) }
  assert.fail(what)
}
// a fake recorder: a file, and INT ends it
const RECORDER = `echo "$@" >"$T/gsr.args"; echo video >"\${!#}"; trap 'exit 0' INT; while :; do sleep 0.1; done`
const outside = (T, env) => { const e = Object.assign({}, env, { NAGI_RECORDINGS_DIR: join(T, "videos") }); delete e.NAGI_NESTED; return e }

test("the image comes before the slow work, whatever the mode", () => {
  const { T, env, nagi, read } = setup()
  env.NAGI_CAPTURES_DIR = join(T, "shots")
  writeFileSync(join(T, "clients.json"), JSON.stringify([{ address: "0xabc", mapped: true, at: [2, 3], size: [10, 8], workspace: { id: 3 } }]))
  shim(T, "node", `echo node >>"$ORDER"; exec "${process.execPath}" "$@"`)
  shim(T, "grim", `echo grim >>"$ORDER"; echo "$*" >>"$T/grim.log"; echo pixels >"\${!#}"`)
  const rounds = [["region", "--geometry", "1,1 5x5"], ["screen"], ["screen", "--output", "B"], ["window", "--address", "0xabc"],
    ["window", "--address", "0xabc", "--geometry", "2,3 10x8", "--confirmed", "A:3@" + Date.now()]]
  for (const [i, args] of rounds.entries()) {
    // a file for each round: the thumbnail of the one before runs on its own, and ends when it ends
    env.ORDER = join(T, "order-" + i)
    const r = nagi("capture", ...args)
    assert.equal(r.status, 0, r.stderr)
    assert.equal(read("order-" + i).split("\n")[0], "grim", args.join(" "))
  }
  assert.deepEqual(read("grim.log").trim().split("\n").map(l => l.replace(/ \S+$/, "")), ["-g 1,1 5x5", "-o A", "-o B", "-g 2,3 10x8", "-g 2,3 10x8"])
  // the layer's rectangle is what is shot, even when the window is gone since
  writeFileSync(join(T, "clients.json"), "[]")
  assert.equal(nagi("capture", "window", "--address", "0xabc", "--geometry", "2,3 10x8").status, 0)
  assert.match(nagi("capture", "window", "--address", "0xabc").stderr, /no window to capture/)
  // refused arguments leave nothing: no file, no private folder
  const files = readdirSync(join(T, "shots")).length
  assert.notEqual(nagi("capture", "screen", "--output", "A", "--bogus").status, 0)
  assert.equal(readdirSync(join(T, "shots")).length, files)
  assert.deepEqual(readdirSync(join(T, "run/nagi/capture")).filter(f => f.startsWith("shot-")), [])
  rmSync(T, { recursive: true, force: true })
})

test("a switch that got into the image: taken again, and the log says so", () => {
  const { T, env, nagi, read } = setup()
  env.NAGI_CAPTURES_DIR = join(T, "shots")
  const at = Date.now()
  // confirmed on workspace 3, Hyprland already shows 9
  writeFileSync(join(T, "monitors.json"), MONITORS.replace('"id":3', '"id":9'))
  let r = nagi("capture", "screen", "--output", "A", "--opened", "A:3@12:00:00.000", "--confirmed", "A:3@" + at)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(read("grim.log").trim().split("\n").length, 2)
  assert.match(read("state/capture.log"), /on A ws 9 .*\| opened A ws 3 at 12:00:00\.000 \| confirmed A ws 3 at [\d:.]+ \(\d+ ms later\) \| image [^|]*taken again/)
  // where it was confirmed: once
  rmSync(join(T, "grim.log"))
  r = nagi("capture", "screen", "--output", "A", "--confirmed", "A:9@" + Date.now())
  assert.equal(read("grim.log").trim().split("\n").length, 1)
  assert.notEqual(nagi("capture", "screen", "--confirmed", "A:9").status, 0)
  rmSync(T, { recursive: true, force: true })
})

test("captures that follow each other with freeze: each cuts its own frames", async () => {
  const { T, env, nagi } = setup()
  env.NAGI_CAPTURES_DIR = join(T, "shots")
  const base = join(T, "run/nagi/capture")
  const frames = () => readdirSync(base).filter(f => f.startsWith("freeze-"))
  const first = JSON.parse(nagi("capture", "_freeze").stdout)
  // one left by a command that died, and a selection open somewhere: only the first goes
  mkdirSync(join(base, "freeze-dead00"))
  writeFileSync(join(base, "freeze-dead00/owner"), "999999 1\n")
  const runs = []
  let meta = first
  for (let i = 0; i < 3; i++) {
    runs.push(start(env, "capture", "region", "--geometry", "44,4 8x4", "--frozen", meta.dir, "--confirmed", "B:2@" + Date.now()))
    const next = JSON.parse(nagi("capture", "_freeze").stdout)
    assert.notEqual(next.dir, meta.dir)
    meta = next
  }
  const files = []
  for (const r of runs) {
    const o = await r.done
    assert.equal(o.code, 0, o.err)
    files.push(o.out.trim())
  }
  assert.equal(new Set(files).size, 3)
  for (const f of files) assert.deepEqual(png(f), { w: 10, h: 5, first: [0, 0, 255] })
  assert.deepEqual(frames(), [meta.dir.split("/").pop()], "only the one still open")
  await wait(700)
  rmSync(T, { recursive: true, force: true })
})

test("a cancelled countdown leaves nothing: the next recording starts at once", async () => {
  const { T, env } = setup()
  shim(T, "gpu-screen-recorder", RECORDER)
  const e = outside(T, env)
  const first = start(e, "record", "screen", "--output", "A", "--delay", "20")
  await until(() => spawnSync("pgrep", ["-P", String(first.pid), "-x", "sleep"]).status === 0, "it counts")
  process.kill(first.pid, "SIGTERM")
  const o = await first.done
  assert.match(o.out, /record cancelled/)
  assert.equal(spawnSync("flock", ["-n", join(T, "state/record.lock"), "true"]).status, 0, "the lock is free")
  const r = spawnSync(join(root, "bin/nagi"), ["record", "screen", "--output", "A"], { env: e, encoding: "utf8", timeout: 30000 })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(spawnSync(join(root, "bin/nagi"), ["record", "stop"], { env: e, encoding: "utf8", timeout: 30000 }).status, 0)
  await until(() => existsSync(join(T, "notify.log")), "its notice")
  rmSync(T, { recursive: true, force: true })
})

test("a recording says it was saved with no picture of it: ffmpeg fails, or isn't there", () => {
  const { T, env, read } = setup()
  shim(T, "ffmpeg", "exit 1")
  const notify = () => spawnSync(join(root, "bin/nagi"), ["capture", "_notify", "video", join(T, "v.mp4"), "false"], { env, encoding: "utf8", timeout: 30000 })
  let r = notify()
  assert.equal(r.status, 0, r.stderr)
  assert.match(read("notify.log"), /-i video-x-generic .*Recording saved/)
  // no ffmpeg in PATH at all: only what the command needs is there
  rmSync(join(T, "bin/ffmpeg"))
  rmSync(join(T, "notify.log"))
  const few = join(T, "few")
  mkdirSync(few)
  for (const c of ["bash", "env", "node", "jq", "cat", "sed", "awk", "readlink", "dirname", "date", "mkdir", "rm", "timeout", "grep", "realpath", "basename", "id"]) {
    const p = spawnSync("sh", ["-c", "command -v " + c], { encoding: "utf8" }).stdout.trim()
    if (p) symlinkSync(p, join(few, c))
  }
  env.PATH = join(T, "bin") + ":" + few
  assert.notEqual(spawnSync("/bin/sh", ["-c", "command -v ffmpeg"], { env }).status, 0)
  r = notify()
  assert.equal(r.status, 0, r.stderr)
  assert.match(read("notify.log"), /Recording saved/)
  rmSync(T, { recursive: true, force: true })
})

test("a clipboard that can't be written costs only the copy", async () => {
  const { T, env, nagi, read } = setup()
  env.NAGI_CAPTURES_DIR = join(T, "shots")
  shim(T, "wl-copy", "exit 1")
  const r = nagi("capture", "screen", "--output", "A")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /not copied to the clipboard/)
  await until(() => existsSync(join(T, "notify.log")), "its notice")
  assert.match(read("notify.log"), /Screenshot saved/)
  // nothing else would be left of it: then it is an error
  assert.notEqual(nagi("capture", "screen", "--output", "A", "--no-save").status, 0)
  rmSync(T, { recursive: true, force: true })
})

test("the camera closed right after a drag: the places stay, and only its monitor's changes", async () => {
  const { T, env } = setup()
  shim(T, "mpv", `trap 'exit 0' TERM; while :; do sleep 0.05; done`)
  env.NAGI_CAMERA_SOURCE = "av://lavfi:testsrc2"
  const at = (x, y) => writeFileSync(join(T, "clients.json"), JSON.stringify([{ address: "0xabc", class: "nagi-camera", mapped: true, at: [x, y], size: [8, 6], pid: 1 }]))
  const json = join(T, "state/camera.json")
  const places = () => JSON.parse(readFileSync(json, "utf8"))
  const run = (...a) => spawnSync(join(root, "bin/nagi"), a, { env, encoding: "utf8", timeout: 30000 })
  const saved = { A: { x: 5, y: 5 }, B: { x: 7, y: 9 } }
  writeFileSync(json, JSON.stringify(saved))
  at(5, 5)
  assert.equal(run("capture", "camera", "preview").status, 0)
  await wait(700)
  // dragged on A and closed at once
  at(20, 11)
  assert.equal(run("capture", "camera", "close").status, 0)
  assert.deepEqual(places(), { A: { x: 20, y: 11 }, B: saved.B })
  // the window gone before anyone could look: nothing is lost
  at(20, 11)
  assert.equal(run("capture", "camera", "preview").status, 0)
  await wait(700)
  writeFileSync(join(T, "clients.json"), "[]")
  await wait(500)
  assert.equal(run("capture", "camera", "close").status, 0)
  assert.deepEqual(places(), { A: { x: 20, y: 11 }, B: saved.B })
  rmSync(T, { recursive: true, force: true })
})

test("a preview with no camera: one message, no window", () => {
  const { T, env, read } = setup()
  const e = outside(T, env)
  e.NAGI_V4L_DIR = join(T, "nothing")
  shim(T, "mpv", `echo "$@" >"$T/mpv.args"`)
  const r = spawnSync(join(root, "bin/nagi"), ["capture", "camera", "preview"], { env: e, encoding: "utf8", timeout: 30000 })
  assert.notEqual(r.status, 0)
  assert.equal(r.stderr.trim().split("\n").length, 1, r.stderr)
  assert.match(r.stderr, /no camera found/)
  assert.equal(read("notify.log").trim().split("\n").length, 1)
  assert.ok(!existsSync(join(T, "mpv.args")))
  rmSync(T, { recursive: true, force: true })
})

test("each edit of a picture is saved under a name of its own, saved yet or not", () => {
  const { T, env, nagi, read } = setup()
  shim(T, "satty", `echo "$*" >>"$T/satty.log"`)
  const pic = join(T, "my shot.png")
  writeFileSync(pic, "x")
  const names = []
  for (let i = 0; i < 3; i++) {
    assert.equal(nagi("capture", "edit", pic).status, 0)
    sleep(300)
    names.push(/--output-filename (.*)$/.exec(read("satty.log").trim().split("\n")[i])[1])
    // the second one is saved, the first never was
    if (i === 1) writeFileSync(names[1], "edited")
  }
  assert.deepEqual(names, ["-edited", "-edited-2", "-edited-3"].map(e => join(T, "my shot" + e + ".png")))
  // after a logout only the files count
  rmSync(join(T, "run/nagi"), { recursive: true })
  nagi("capture", "edit", pic)
  sleep(300)
  assert.ok(read("satty.log").trim().endsWith("my shot-edited.png"))
  rmSync(T, { recursive: true, force: true })
})

test("a turned monitor: its size as it stands", () => {
  const { T, nagi, read } = setup()
  writeFileSync(join(T, "monitors.json"), JSON.stringify([{ name: "A", x: 0, y: 0, width: 1920, height: 1080, scale: 1, transform: 1, focused: true, activeWorkspace: { id: 3 } }]))
  assert.equal(nagi("capture", "screen", "--no-save").status, 0)
  assert.match(read("notify.log"), /Screenshot copied 1080 × 1920/)
  rmSync(T, { recursive: true, force: true })
})

test("a region over two monitors isn't recorded, and says why", () => {
  const { T, env, read } = setup()
  shim(T, "gpu-screen-recorder", RECORDER)
  const r = spawnSync(join(root, "bin/nagi"), ["record", "region", "--geometry", "30,2 20x10", "--delay", "5"], { env: outside(T, env), encoding: "utf8", timeout: 4000 })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /two monitors \(A and B\)/)
  assert.match(read("notify.log"), /two monitors/)
  assert.ok(!existsSync(join(T, "gsr.args")))
  rmSync(T, { recursive: true, force: true })
})
