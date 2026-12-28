// shell/services/js/capture.js: arguments, names, geometry, recorder and state
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { load, plain } from "../dock/load.mjs"

const C = load("services/js/capture.js")

test("geometry: parse, format, gpu-screen-recorder's form", () => {
  assert.deepEqual(plain(C.parseGeometry("-100,20 300x200")), { x: -100, y: 20, w: 300, h: 200 })
  for (const bad of ["", "1,2", "1,2 0x5", "a,b 1x1", "1,2 3x4 x", "1.5,2 3x4"]) assert.equal(C.parseGeometry(bad), null, bad)
  assert.equal(C.formatGeometry({ x: 1, y: 2, w: 3, h: 4 }), "1,2 3x4")
  assert.equal(C.gsrRegion({ x: 1, y: 2, w: 3, h: 4 }), "3x4+1+2")
})

test("window: only one on screen", () => {
  const mons = [{ name: "A", focused: true, activeWorkspace: { id: 2 }, specialWorkspace: { id: 0 } }]
  const w = { address: "0x1", mapped: true, hidden: false, workspace: { id: 2 }, at: [10, 20], size: [30, 40] }
  assert.equal(C.windowTarget(w, mons).geometry, "10,20 30x40")
  assert.ok(C.windowTarget({}, mons).error)
  assert.ok(C.windowTarget({ ...w, workspace: { id: 3 } }, mons).error)
  assert.ok(C.windowTarget({ ...w, workspace: { id: -98 } }, mons).error)
  assert.ok(C.windowTarget({ ...w, hidden: true }, mons).error)
})

test("monitor: named, else focused", () => {
  const mons = [{ name: "A" }, { name: "B", focused: true }]
  assert.equal(C.monitorTarget(mons, "").output, "B")
  assert.equal(C.monitorTarget(mons, "A").output, "A")
  assert.match(C.monitorTarget(mons, "C").error, /A, B/)
})

test("capture arguments", () => {
  const o = C.parseCapture(["region", "--geometry", "0,0 10x10", "--delay", "1.5", "--no-save"])
  assert.equal(o.geometry, "0,0 10x10")
  assert.deepEqual([o.delay, o.copy, o.save, o.edit, o.frozen], ["1.5", null, false, false, ""])
  assert.equal(C.parseCapture(["screen", "--copy"]).copy, true)
  assert.equal(C.parseCapture(["screen", "--frozen", "/d"]).frozen, "/d")
  for (const bad of [["window", "--frozen", "/d"], ["region", "--frozen", "/d"], ["screen", "--frozen", "/d", "--delay", "3"]])
    assert.ok(C.parseCapture(bad).error, bad.join(" "))
  assert.equal(C.parseCapture(["folder"]).mode, "folder")
  for (const bad of [[], ["x"], ["screen", "--geometry", "0,0 1x1"], ["region", "--output", "A"], ["window", "--address", "12"],
    ["screen", "--delay", "-1"], ["screen", "--delay"], ["screen", "--no-save", "--no-copy"], ["screen", "--nope"], ["region", "--geometry", "big"]])
    assert.ok(C.parseCapture(bad).error, bad.join(" "))
  assert.equal(C.parseCapture(["screen", "--no-save", "--no-copy", "--edit"]).edit, true)
})

test("record arguments", () => {
  assert.equal(C.parseRecord(["stop"]).action, "stop")
  assert.equal(C.parseRecord(["status", "--json"]).json, true)
  const o = C.parseRecord(["screen", "--audio", "--mic", "--output", "A"])
  assert.deepEqual([o.mode, o.audio, o.mic, o.output], ["screen", true, true, "A"])
  for (const bad of [[], ["window"], ["--audio"], ["stop", "now"], ["status", "-x"], ["screen", "--geometry", "0,0 1x1"]])
    assert.ok(C.parseRecord(bad).error, bad.join(" "))
})

test("file names and folders", () => {
  assert.equal(C.fileName("capture", "2026-12-04_14-03-27", 1), "capture-2026-12-04_14-03-27.png")
  assert.equal(C.fileName("recording", "2026-12-04_14-03-27", 2), "recording-2026-12-04_14-03-27-2.mp4")
  assert.equal(C.editedName("/a.b/c.png"), "/a.b/c-edited.png")
  const d = (override, own, xdg) => C.mediaDir(override, own, xdg, "/h", "Pictures", "Screenshots")
  assert.equal(d("/t", "/mine", "/h/Pictures"), "/t")
  assert.equal(d("", "/mine/", "/h/Pictures"), "/mine")
  assert.equal(d("", "~/shots", "/h/Pictures"), "/h/shots")
  assert.equal(d("", "~", ""), "/h")
  assert.equal(d("", "", "/h/Imagens"), "/h/Imagens/Screenshots")
  assert.equal(d("", "", "/h/"), "/h/Pictures/Screenshots")
})

test("recorder: choice, and never gpu-screen-recorder in nested", () => {
  const both = { "gpu-screen-recorder": true, "wf-recorder": true }
  assert.equal(C.pickRecorder("", false, both).name, "gpu-screen-recorder")
  assert.equal(C.pickRecorder("", false, { "wf-recorder": true }).name, "wf-recorder")
  assert.match(C.pickRecorder("", true, both).error, /nested: recording is refused/)
  assert.match(C.pickRecorder("wf-recorder", true, both, false).error, /refused/)
  assert.equal(C.pickRecorder("", true, both, true).name, "wf-recorder")
  assert.match(C.pickRecorder("gpu-screen-recorder", true, both).error, /always refused/)
  assert.match(C.pickRecorder("gpu-screen-recorder", true, both, true).error, /always refused/)
  assert.match(C.pickRecorder("", true, { "gpu-screen-recorder": true }, true).error, /package: wf-recorder/)
  assert.match(C.pickRecorder("", false, {}).error, /gpu-screen-recorder.*wf-recorder/)
  assert.ok(C.pickRecorder("obs", false, both).error)
})

test("recorder command lines", () => {
  const base = { mode: "region", geometry: "1,2 30x40", output: "", audio: false, mic: false, file: "/f.mp4", sink: "s", source: "m" }
  assert.deepEqual(plain(C.recorderArgv("gpu-screen-recorder", { ...base, audio: true, mic: true }).argv),
    ["gpu-screen-recorder", "-w", "region", "-region", "30x40+1+2", "-f", "60", "-a", "default_output|default_input", "-o", "/f.mp4"])
  assert.deepEqual(plain(C.recorderArgv("wf-recorder", { ...base, mode: "screen", output: "A", audio: true }).argv),
    ["wf-recorder", "-x", "yuv420p", "-o", "A", "-F", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "--audio=s.monitor", "-f", "/f.mp4"])
  assert.ok(C.recorderArgv("wf-recorder", { ...base, audio: true, mic: true }).error)
  assert.ok(C.recorderArgv("wf-recorder", { ...base, mic: true, source: "" }).error)
  assert.ok(C.recorderArgv("wf-recorder", { ...base, geometry: "" }).error)
})

test("state: written, read back, status", () => {
  const s = C.makeState(123, "999", 1000, "/f.mp4", "screen", "wf-recorder", false, false)
  assert.deepEqual(plain(C.parseState(JSON.stringify(s))), plain(s))
  for (const bad of ["", "{", "null", "{\"pid\":1}", "{\"pid\":5,\"file\":\"\",\"started\":1}"]) assert.equal(C.parseState(bad), null, bad)
  assert.equal(C.status(s, true, 1065).elapsed, 65)
  assert.deepEqual(plain(C.status(s, false, 1065)), { recording: false })
  assert.deepEqual(plain(C.status(null, true, 1)), { recording: false })
  assert.equal(C.elapsedText(65), "01:05")
  assert.equal(C.elapsedText(3725), "1:02:05")
})

test("the menu's capture commands are ones the CLI accepts", () => {
  const menu = JSON.parse(readFileSync(new URL("../../default/nagi/menu.json", import.meta.url), "utf8"))
  const items = menu.items.find(i => i.id === "capture").children
  assert.equal(items.length, 5)
  for (const item of items) {
    const [nagi, cmd, ...rest] = item.command.split(" ")
    assert.equal(nagi, "nagi")
    if (cmd !== "capture" && cmd !== "record") continue  // launcher / settings: other tests
    const parsed = cmd === "capture" ? C.parseCapture(rest) : C.parseRecord(rest)
    assert.equal(parsed.error, undefined, item.command)
  }
})

test("ui arguments", () => {
  assert.deepEqual(plain(C.parseCapture(["ui"])), { mode: "ui", target: "", record: null, audio: false, mic: false, camera: false, delay: "", freeze: null, extra: [] })
  const o = C.parseCapture(["ui", "window"])
  assert.deepEqual([o.target, o.record], ["window", false])
  const r = C.parseCapture(["ui", "screen", "--record", "--audio"])
  assert.deepEqual([r.record, r.audio], [true, true])
  assert.deepEqual(plain(C.parseCapture(["ui", "--no-save", "--edit", "--delay", "2"]).extra), ["--no-save", "--edit"])
  for (const bad of [["ui", "x"], ["ui", "--delay", "a"], ["ui", "region", "window"]]) assert.ok(C.parseCapture(bad).error, bad.join(" "))
  assert.equal(C.parseRecord(["screen", "--delay", "3"]).delay, "3")
  assert.ok(C.parseRecord(["screen", "--delay", "x"]).error)
  assert.equal(C.parseRecord(["folder"]).action, "folder")
})

test("ui choices: remembered, then asked for", () => {
  const prefs = C.parsePrefs('{"mode":"screen","record":true,"audio":true,"delay":5}')
  assert.deepEqual(plain(C.parsePrefs("nope")), { mode: "region", record: false, audio: false, mic: false, delay: 0, region: null })
  assert.equal(C.parsePrefs('{"delay":4}').delay, 0)
  const same = C.uiChoices(prefs, C.parseUi([]))
  assert.deepEqual([same.mode, same.record, same.audio, same.delay], ["screen", true, true, 5])
  const asked = C.uiChoices(prefs, C.parseUi(["region", "--delay", "0"]))
  assert.deepEqual([asked.mode, asked.record, asked.delay], ["region", false, 0])
  assert.deepEqual([C.nextDelay(0), C.nextDelay(10), C.nextDelay(2), C.nextMode("screen")], [3, 0, 3, "region"])
})

test("ui command line", () => {
  const c = { mode: "region", record: false, audio: true, mic: false, delay: 0, extra: ["--no-save"] }
  const argv = (o, t) => plain(C.uiArgv({ ...c, ...o }, t))
  assert.deepEqual(argv({}, { geometry: "1,2 3x4" }), ["capture", "region", "--geometry", "1,2 3x4", "--no-save"])
  assert.deepEqual(argv({ mode: "window", delay: 3, extra: [] }, { address: "0x1", geometry: "0,0 2x2" }), ["capture", "window", "--address", "0x1", "--delay", "3"])
  // now: the rectangle that was highlighted, whatever the window does next
  assert.deepEqual(argv({ mode: "window", extra: [], confirmed: "A:2@1798480000000" }, { address: "0x1", geometry: "0,0 2x2" }),
    ["capture", "window", "--address", "0x1", "--geometry", "0,0 2x2", "--confirmed", "A:2@1798480000000"])
  assert.deepEqual(argv({ mode: "window", record: true }, { address: "0x1", geometry: "0,0 2x2" }), ["record", "region", "--geometry", "0,0 2x2", "--audio"])
  assert.deepEqual(argv({ mode: "screen", record: true, audio: false, delay: 10 }, { output: "A" }), ["record", "screen", "--output", "A", "--delay", "10"])
  assert.equal(argv({}, null), null)
  assert.equal(argv({ mode: "screen" }, {}), null)
})

test("freeze: the setting, the request, and what it cuts", () => {
  const prefs = C.parsePrefs("")
  assert.equal(C.uiChoices(prefs, C.parseUi([]), true).freeze, true)
  assert.equal(C.uiChoices(prefs, C.parseUi(["--no-freeze"]), true).freeze, false)
  assert.equal(C.uiChoices(prefs, C.parseUi(["--freeze"]), false).freeze, true)
  const c = { mode: "window", record: false, delay: 0, freeze: true, frozen: "/f", extra: ["--no-save"] }
  const argv = (o, t) => plain(C.uiArgv({ ...c, ...o }, t))
  const win = { address: "0x1", geometry: "0,0 2x2" }
  assert.deepEqual(argv({}, win), ["capture", "region", "--geometry", "0,0 2x2", "--no-save", "--frozen", "/f"])
  assert.deepEqual(argv({ mode: "screen" }, { output: "A" }), ["capture", "screen", "--output", "A", "--no-save", "--frozen", "/f"])
  // a delay and a recording are of the live screen
  assert.ok(!argv({ delay: 3 }, win).includes("--frozen"))
  assert.ok(!argv({ record: true }, win).includes("--frozen"))
  assert.equal(C.freezes({ freeze: true, record: false, delay: 0 }), true)
  assert.equal(C.freezes({ freeze: true, record: true, delay: 0 }), false)
})

test("a remembered region comes back only on the monitor the bar is on (38a)", () => {
  const home = { x: 1280, y: 0, w: 1536, h: 864 }
  assert.equal(C.rememberedRegion({ x: 100, y: 100, w: 300, h: 200 }, home), null)
  assert.equal(C.rememberedRegion({ x: 1200, y: 100, w: 300, h: 200 }, home), null)
  assert.ok(C.rememberedRegion({ x: 1300, y: 100, w: 300, h: 200 }, home))
})

test("cutting a frozen frame: scale, offsets, two monitors", () => {
  const a = { name: "A", x: 0, y: 0, w: 1280, h: 720, pw: 1280, ph: 720 }
  const b = { name: "B", x: 1280, y: 0, w: 1536, h: 864, pw: 1920, ph: 1080 }
  const one = C.cropPlan([a, b], "1380,100 200x80")
  assert.deepEqual([one.w, one.h, one.pieces.length], [250, 100, 1])
  assert.deepEqual(plain(one.pieces[0]), { name: "B", dx: 0, dy: 0, dw: 250, dh: 100, sx: 125, sy: 125, step: 1 })
  const two = C.cropPlan([a, b], "1180,0 200x100")
  assert.deepEqual([two.w, two.h], [250, 125])
  assert.deepEqual(plain(two.pieces.map(p => [p.name, p.dx, p.dw, p.step])), [["A", 0, 125, 0.8], ["B", 125, 125, 1]])
  assert.ok(C.cropPlan([a], "5000,0 10x10").error)
})

test("the debug log's line: where it fell and where the pixels came from", () => {
  const mons = [{ name: "A", x: 0, y: 0, width: 1280, height: 720, scale: 1, focused: true, activeWorkspace: { id: 3 }, specialWorkspace: { id: 0 } },
    { name: "B", x: 1280, y: 0, width: 1920, height: 1080, scale: 1.25, activeWorkspace: { id: 2 } }]
  const line = C.logLine({ time: "T", kind: "shot", mode: "region", geometry: "100,100 10x10", output: "", source: "frozen", frameAt: "F" }, mons)
  assert.equal(line, "T | shot | region | region 100,100 10x10 | on A ws 3 scale 1 | focused A | source frozen (frame of F)")
  const whole = C.logLine({ time: "T", kind: "shot", mode: "screen", geometry: "", output: "B", source: "fresh" }, mons)
  assert.match(whole, /region whole B \| on B ws 2 scale 1\.25 \| focused A \| source fresh$/)
})

test("config arguments and a recording's uri", () => {
  assert.equal(C.parseConfig(["get"]).key, "")
  assert.deepEqual([C.parseConfig(["get", "copy", "--json"]).json, C.parseConfig(["set", "folder", "~/x"]).value], [true, "~/x"])
  for (const bad of [[], ["get", "x"], ["set", "copy"], ["set", "nope", "1"], ["reset", "copy"]])
    assert.ok(C.parseConfig(bad).error, bad.join(" "))
  assert.equal(C.fileUri("/a b/c#1.mp4"), "file:///a%20b/c%231.mp4")
  assert.equal(C.doneNotice("video", true, "/f", "/h").title, "Recording copied")
})

test("selection rectangles", () => {
  const b = C.boundsOf([{ x: 0, y: 0, w: 100, h: 80 }, { x: 100, y: 0, w: 50, h: 80 }])
  assert.deepEqual(plain(b), { x: 0, y: 0, w: 150, h: 80 })
  assert.deepEqual(plain(C.dragRect(50.4, 60, 10, 200, b)), { x: 10, y: 60, w: 40, h: 20 })
  assert.equal(C.dragRect(5, 5, 5, 20, b), null)
  const r = { x: 10, y: 10, w: 20, h: 20 }
  assert.deepEqual(plain(C.moveRect(r, -50, 5, b)), { x: 0, y: 15, w: 20, h: 20 })
  assert.deepEqual(plain(C.nudgeRect(r, 1, 0, false, b)), { x: 11, y: 10, w: 20, h: 20 })
  assert.deepEqual(plain(C.nudgeRect(r, -100, 10, true, b)), { x: 10, y: 10, w: 1, h: 30 })
  assert.deepEqual(plain(C.anchorOf(r, "nw")), { x: 30, y: 30 })
  assert.deepEqual([C.grabAt(r, 31, 29, 18), C.grabAt(r, 9, 11, 18), C.grabAt(r, 20, 20, 18), C.grabAt(r, 60, 60, 18), C.grabAt(null, 1, 1, 18)],
    ["se", "nw", "inside", "", ""])
})

test("windows on screen, topmost first", () => {
  const mons = [{ x: 0, y: 0, width: 1920, height: 1080, scale: 1.5, activeWorkspace: { id: 1 }, specialWorkspace: { id: 0 } }]
  const w = (address, over) => ({ address, mapped: true, workspace: { id: 1 }, at: [0, 0], size: [100, 100], focusHistoryID: 5, ...over })
  const list = C.windowsOnScreen([w("0x1", { focusHistoryID: 0 }), w("0x2", { floating: true }), w("0x3", { workspace: { id: 2 } }),
    w("0x4", { at: [1200, 0], size: [200, 100] })], mons)
  assert.deepEqual(plain(list.map(x => x.address)), ["0x2", "0x1", "0x4"])
  assert.equal(list[2].geometry, "1200,0 80x100")
  assert.equal(C.windowAt(list, 5, 5).address, "0x2")
  assert.equal(C.windowAt(list, 600, 600), null)
})

test("remembered region: kept when valid and on the monitors", () => {
  const b = { x: 0, y: 0, w: 1280, h: 720 }
  assert.deepEqual(plain(C.parsePrefs('{"region":{"x":10,"y":20,"w":300,"h":200}}').region), { x: 10, y: 20, w: 300, h: 200 })
  for (const bad of ['{"region":{"x":1,"y":2,"w":0,"h":4}}', '{"region":{"x":1.5,"y":2,"w":3,"h":4}}', '{"region":"1,2 3x4"}'])
    assert.equal(C.parsePrefs(bad).region, null, bad)
  assert.deepEqual(plain(C.rememberedRegion({ x: 10, y: 20, w: 300, h: 200 }, b)), { x: 10, y: 20, w: 300, h: 200 })
  assert.equal(C.rememberedRegion({ x: 1000, y: 20, w: 300, h: 200 }, b), null)
  assert.equal(C.rememberedRegion(null, b), null)
})

test("mode bar: near the bottom, over a selection that reaches it", () => {
  const screen = { w: 1280, h: 720 }, block = { w: 600, h: 80 }
  assert.deepEqual(plain(C.barPlacement(screen, block, null, 24, 0, 16, 60)), { x: 340, y: 616 })
  // an autohide dock that shows: higher by its height
  assert.equal(C.barPlacement(screen, block, null, 24, 50, 16, 60).y, 566)
  // a selection far from it: no change
  assert.equal(C.barPlacement(screen, block, { x: 0, y: 0, w: 300, h: 300 }, 24, 0, 16, 60).y, 616)
  // a selection beside it, not over: no change
  assert.equal(C.barPlacement(screen, block, { x: 1000, y: 500, w: 200, h: 200 }, 24, 0, 16, 60).y, 616)
  // reaching it: just over the selection
  assert.equal(C.barPlacement(screen, block, { x: 400, y: 300, w: 300, h: 400 }, 24, 0, 16, 60).y, 204)
  // within the gap counts
  assert.equal(C.barPlacement(screen, block, { x: 400, y: 300, w: 300, h: 305 }, 24, 0, 16, 60).y, 204)
  // too tall to go over: stays
  assert.equal(C.barPlacement(screen, block, { x: 400, y: 50, w: 300, h: 650 }, 24, 0, 16, 60).y, 616)
})

test("recording: pause, elapsed, status, summary", () => {
  const s = C.makeState(123, "999", 1000, "/f.mp4", "region", "gpu-screen-recorder", true, false, "10,20 812x466", "")
  assert.equal(C.recordElapsed(s, 1042), 42)
  const p = C.pauseState(s, true, 1042)
  assert.equal(C.recordElapsed(p, 1100), 42)
  assert.equal(C.pauseState(p, true, 1050), p)
  const r = C.pauseState(p, false, 1100)
  assert.equal(r.pausedTotal, 58)
  assert.equal(C.recordElapsed(r, 1110), 52)
  const st = C.status(p, true, 1100)
  assert.deepEqual([st.paused, st.canPause, st.elapsed, st.geometry], [true, true, 42, "10,20 812x466"])
  assert.equal(C.canPause("wf-recorder"), false)
  assert.equal(C.recordSummary(s), "region 812 × 466 · with system audio")
  assert.equal(C.recordSummary({ mode: "screen", output: "eDP-1", audio: false, mic: true }), "screen eDP-1 · with mic")
  assert.equal(C.recordSummary({ mode: "screen", audio: true, mic: true }), "screen · with system audio and mic")
  assert.equal(C.recordSummary({ mode: "region", geometry: "" }), "region · no audio")
  // an old state file (no pause fields) still counts
  assert.equal(C.recordElapsed({ started: 10 }, 15), 5)
})

test("recording: process start time, size", () => {
  const stat = "4242 (wf rec (x)) S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 777123 20 21"
  assert.equal(C.procStartTime(stat), "777123")
  assert.equal(C.procStartTime(stat.replace(") S ", ") Z ")), "")
  assert.equal(C.procStartTime(""), "")
  assert.equal(C.procStartTime("12 (x) S 1"), "")
  assert.equal(C.sizeText(0), "0 KB")
  assert.equal(C.sizeText(18e6 + 3e5), "18 MB")
  assert.equal(C.sizeText(2.25e9), "2.3 GB")
})

test("finished notice and paths", () => {
  assert.equal(C.homePath("/home/a/Pictures/x.png", "/home/a"), "~/Pictures/x.png")
  assert.equal(C.homePath("/home/ab/x.png", "/home/a"), "/home/ab/x.png")
  assert.deepEqual(plain(C.doneNotice("image", true, "/home/a/P/c.png", "/home/a")), { app: "Capture", title: "Screenshot copied", body: "~/P/c.png" })
  assert.equal(C.doneNotice("image", false, "/x.png", "/home/a").title, "Screenshot saved")
  assert.equal(C.doneNotice("video", false, "/x.mp4", "").title, "Recording saved")
  assert.equal(C.sizeOfGeometry("1,2 812x466"), "812 × 466")
  assert.equal(C.sizeOfGeometry(""), "")
})

test("record and capture: the new actions parse", () => {
  for (const a of ["pause", "resume", "discard", "confirm-discard"]) assert.deepEqual(plain(C.parseRecord([a])), { action: a })
  assert.ok(C.parseRecord(["pause", "x"]).error)
  assert.deepEqual(plain(C.parseCapture(["cancel"])), { mode: "cancel" })
})

// ── 38b: the camera, freeze and camera for one capture, the log ─────────

test("camera: set-up, mpv's line, list", () => {
  assert.deepEqual(plain(C.cameraSetup(null)), { device: "", corner: "bottom-right", size: "small", mirror: false })
  assert.equal(C.cameraSetup({ device: "/dev/video0; rm", corner: "middle", size: "huge" }).device, "")
  assert.equal(C.cameraSource("/dev/video2"), "av://v4l2:/dev/video2")
  assert.equal(C.cameraWidth("small", 1280), 192)
  assert.equal(C.cameraWidth("medium", 1280), 320)
  assert.equal(C.cameraWidth("huge", 1280), 192, "unknown size: small")
  const a = C.cameraMpvArgv({ source: "av://v4l2:/dev/video2", size: "medium", monitorWidth: 1280, mirror: true, inputConf: "/c" }).argv
  assert.equal(a[a.length - 1], "av://v4l2:/dev/video2")
  for (const f of ["--no-border", "--profile=low-latency", "--wayland-app-id=nagi-camera", "--autofit=320", "--vf=hflip", "--input-conf=/c", "--keepaspect-window"])
    assert.ok(a.includes(f), f)
  assert.ok(!C.cameraMpvArgv({ source: "x", size: "small", monitorWidth: 1000, mirror: false, inputConf: "/c" }).argv.includes("--vf=hflip"))
  assert.match(C.cameraInputConf(), /ESC quit/)
  const list = C.cameraList([{ node: "video1", name: "Cam\n", index: "1" }, { node: "video10", name: "B", index: "0" },
    { node: "video0", name: "Integrated", index: "0" }, { node: "v4l-subdev0", name: "x", index: "0" }])
  assert.deepEqual(plain(list), [{ value: "/dev/video0", label: "Integrated (video0)" }, { value: "/dev/video10", label: "B (video10)" }])
})

test("camera: where the window goes, and what is remembered", () => {
  const mons = [{ name: "A", x: 0, y: 0, width: 1920, height: 1080, scale: 1.5, transform: 0, focused: true },
    { name: "B", x: 1280, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, focused: false }]
  const win = { w: 192, h: 144 }
  const at = (saved, o) => plain(C.cameraPlace(mons, saved, Object.assign({ monitor: "A", corner: "bottom-right", win }, o)))
  // the first time: the corner, 24 px in (monitor A is 1280×720 logical)
  assert.deepEqual(at({}, {}), { x: 1064, y: 552, monitor: "A" })
  assert.deepEqual(at({}, { corner: "top-left" }), { x: 24, y: 24, monitor: "A" })
  // a region being recorded: its corner
  assert.deepEqual(at({}, { corner: "top-right", area: { x: 100, y: 200, w: 400, h: 300 } }), { x: 284, y: 224, monitor: "A" })
  // a remembered place outside the region being recorded: the region's corner this time
  assert.deepEqual(at({ A: { x: 100, y: 80 } }, { area: { x: 600, y: 300, w: 400, h: 300 } }), { x: 784, y: 432, monitor: "A" })
  assert.deepEqual(at({ A: { x: 650, y: 320 } }, { area: { x: 600, y: 300, w: 400, h: 300 } }), { x: 650, y: 320, monitor: "A" }, "inside: kept")
  // remembered, per monitor; clamped into the monitor
  assert.deepEqual(at({ A: { x: 100, y: 80 } }, {}), { x: 100, y: 80, monitor: "A" })
  assert.deepEqual(at({ A: { x: 5000, y: -9 } }, {}), { x: 1088, y: 0, monitor: "A" })
  assert.deepEqual(at({ A: { x: 100, y: 80 } }, { monitor: "B" }), { x: 2984, y: 912, monitor: "B" })
  assert.equal(C.cameraPlace([], {}, { monitor: "A", corner: "top-left", win }), null)
  // remembering: by the monitor holding the window's centre, offset from its corner
  assert.deepEqual(plain(C.cameraRemember(mons, {}, { at: [1400, 100], size: [192, 144] })), { B: { x: 120, y: 100 } })
  assert.deepEqual(plain(C.cameraRemember(mons, { A: { x: 1, y: 2 } }, { at: [10, 20], size: [192, 144] })), { A: { x: 10, y: 20 } })
  assert.deepEqual(plain(C.cameraRemember(mons, { A: { x: 1, y: 2 } }, null)), { A: { x: 1, y: 2 } })
})

test("recorderArgv: the camera is not the recorder's business", () => {
  assert.deepEqual(plain(C.recorderArgv("gpu-screen-recorder", { mode: "region", geometry: "10,20 1000x500", file: "/f.mp4", camera: { device: "/dev/video0" } }).argv),
    ["gpu-screen-recorder", "-w", "region", "-region", "1000x500+10+20", "-f", "60", "-o", "/f.mp4"])
  assert.deepEqual(plain(C.recorderArgv("gpu-screen-recorder", { mode: "screen", output: "DP-1", file: "/f.mp4", audio: true }).argv),
    ["gpu-screen-recorder", "-w", "DP-1", "-f", "60", "-a", "default_output", "-o", "/f.mp4"])
  assert.ok(!C.recorderArgv("wf-recorder", { mode: "screen", output: "A", file: "/f", camera: {} }).error, "wf-recorder takes a camera window too")
})

test("camera in the arguments, the state and the summary", () => {
  assert.equal(C.parseRecord(["screen", "--camera"]).camera, true)
  assert.equal(C.parseRecord(["screen"]).camera, false)
  assert.equal(C.parseUi(["--record", "--camera"]).camera, true)
  // the setting is the start; asking for it in the request wins; never the remembered choices
  const prefs = C.parsePrefs("{}")
  assert.equal(C.uiChoices(prefs, C.parseUi([]), false, true).camera, true)
  assert.equal(C.uiChoices(prefs, C.parseUi([]), false, false).camera, false)
  assert.equal(C.uiChoices(prefs, C.parseUi(["--camera"]), false, false).camera, true)
  const c = { mode: "screen", record: true, audio: false, mic: false, camera: true, delay: 0 }
  assert.deepEqual(plain(C.uiArgv(c, { output: "A" })), ["record", "screen", "--output", "A", "--camera"])
  assert.ok(!C.uiArgv(Object.assign({}, c, { camera: false }), { output: "A" }).includes("--camera"))
  // a screenshot has no camera
  assert.ok(!C.uiArgv(Object.assign({}, c, { record: false }), { output: "A" }).includes("--camera"))
  const s = C.makeState(1, "2", 3, "/f", "screen", "gpu-screen-recorder", false, false, "", "A", true)
  assert.equal(s.camera, true)
  assert.equal(C.status(s, true, 10).camera, true)
  assert.match(C.recordSummary(s), /no audio · camera$/)
  assert.equal(C.makeState(1, "2", 3, "/f", "screen", "wf-recorder", false, false).camera, false)
})

test("log line: file, hashes, preview; the clipboard read back", () => {
  const mon = [{ name: "A", x: 0, y: 0, width: 40, height: 20, scale: 1, focused: true, activeWorkspace: { id: 3 } }]
  const e = { time: "T", kind: "shot", mode: "screen", geometry: "", output: "A", source: "frozen", frameAt: "10:00:00.000",
    file: "/s/capture.png", fileHash: "aaaaaaaaaaaa", frameHash: "bbbbbbbbbbbb", frameDir: "freeze-X1", previewHash: "aaaaaaaaaaaa" }
  assert.match(C.logLine(e, mon), /source frozen \(frame of 10:00:00\.000\) \| file \/s\/capture\.png sha aaaaaaaaaaaa \| frame bbbbbbbbbbbb freeze-X1 \| preview aaaaaaaaaaaa$/)
  assert.ok(!/ file /.test(C.logLine({ time: "T", kind: "shot", mode: "screen", output: "A", source: "fresh" }, mon)))
  assert.match(C.clipLine("T", "/f", "abc", "abc"), /copied abc \| read back abc \| match$/)
  assert.match(C.clipLine("T", "/f", "abc", "def"), /DIFFERENT$/)
  assert.match(C.clipLine("T", "/f", "abc", ""), /read back nothing \| DIFFERENT$/)
})

test("log line (43a): where the layer opened, when the image was taken, when the switch was over", () => {
  assert.equal(C.parseCapture(["region", "--geometry", "1,2 3x4", "--opened", "HDMI-A-1:2@19:00:50.123"]).opened, "HDMI-A-1:2@19:00:50.123")
  assert.match(C.parseCapture(["region", "--geometry", "1,2 3x4", "--opened", "A:2"]).error, /bad --opened/)
  assert.equal(C.formatOpened("A", -98, "01:02:03.004"), "A:-98@01:02:03.004")
  const c = { mode: "region", record: false, extra: [], delay: 0, opened: "A:2@01:02:03.004" }
  assert.deepEqual(plain(C.uiArgv(c, { geometry: "1,2 3x4" })).slice(-2), ["--opened", "A:2@01:02:03.004"])
  assert.ok(!C.uiArgv({ ...c, record: true }, { geometry: "1,2 3x4" }).includes("--opened"))
  const at = h => new Date(2026, 11, 17, 19, 0, 53, h).getTime()
  assert.equal(C.clockOf(at(7)), "19:00:53.007")
  const mon = [{ name: "A", x: 0, y: 0, width: 40, height: 20, scale: 1, focused: true, activeWorkspace: { id: 2 } }]
  const e = { time: "T", kind: "shot", mode: "region", geometry: "1,1 5x5", source: "fresh", opened: "A:1@19:00:50.000",
    imageStart: String(at(900)), imageEnd: String(at(950)), settled: String(at(500)), file: "/f", fileHash: "a" }
  assert.match(C.logLine(e, mon), /on A ws 2 scale 1 \| focused A \| source fresh \| opened A ws 1 at 19:00:50\.000 \| image 19:00:53\.900-19:00:53\.950 \| switch over 19:00:53\.500 \| file \/f/)
  assert.match(C.logLine({ ...e, settled: String(at(990)) }, mon), /switch over 19:00:53\.990 \(AFTER the image\)/)
  assert.ok(!/opened|image|switch/.test(C.logLine({ time: "T", kind: "shot", mode: "screen", output: "A", source: "fresh" }, mon)))
})

test("sizeLabelPlace (44e, Akane): above the selection, else below, else inside; on the screen", () => {
  const scr = { w: 1280, h: 720 }, lab = { w: 160, h: 38 }
  assert.deepEqual(plain(C.sizeLabelPlace({ x: 210, y: 150, w: 520, h: 300 }, lab, scr, 12)), { x: 210, y: 100, where: "above" })
  // touching the top edge: under the bottom left corner
  assert.deepEqual(plain(C.sizeLabelPlace({ x: 210, y: 0, w: 520, h: 300 }, lab, scr, 12)), { x: 210, y: 312, where: "below" })
  // the whole height: inside
  assert.deepEqual(plain(C.sizeLabelPlace({ x: 0, y: 0, w: 1280, h: 720 }, lab, scr, 12)), { x: 12, y: 12, where: "inside" })
  // at the right edge: the label's right on the screen's
  assert.deepEqual(plain(C.sizeLabelPlace({ x: 1200, y: 300, w: 80, h: 100 }, lab, scr, 12)), { x: 1120, y: 250, where: "above" })
})

test("52b: the microphone, beside or without the system's sound, and remembered", () => {
  const prefs = C.parsePrefs('{"mic":true}')
  assert.equal(prefs.mic, true)
  assert.equal(C.uiChoices(C.parsePrefs(""), C.parseUi([])).mic, false)
  assert.equal(C.uiChoices(prefs, C.parseUi([])).mic, true)
  assert.equal(C.uiChoices(C.parsePrefs(""), C.parseUi(["--mic"])).mic, true)
  for (const [audio, mic] of [[false, false], [true, false], [false, true], [true, true]]) {
    const a = plain(C.uiArgv({ mode: "screen", record: true, audio, mic, camera: false, delay: 0 }, { output: "A" }))
    assert.deepEqual(a, ["record", "screen", "--output", "A"].concat(audio ? ["--audio"] : [], mic ? ["--mic"] : []))
    const o = C.parseRecord(a.slice(1))
    const rec = plain(C.recorderArgv("gpu-screen-recorder", { ...o, file: "/f.mp4" }).argv)
    const inputs = [audio && "default_output", mic && "default_input"].filter(Boolean).join("|")
    assert.equal(rec[rec.indexOf("-a") + 1] || "", inputs || rec[0], inputs)
  }
})

test("52b: what was confirmed and when; a window's own rectangle", () => {
  const o = C.parseCapture(["window", "--address", "0xa", "--geometry", "1,2 3x4", "--confirmed", "DP-1:-98@1798480000123"])
  assert.deepEqual([o.error, o.geometry, o.confirmed], [undefined, "1,2 3x4", "1798480000123"])
  assert.ok(C.parseCapture(["window", "--geometry", "1,2 3x4"]).error, "no window named")
  for (const bad of ["A:1", "A:1@12:00:00.000", "1798480000123"]) assert.ok(C.parseCapture(["screen", "--confirmed", bad]).error, bad)
  const t = plain(C.logTiming({ confirmed: "1798480000100", confirmedAt: "A:3@1798480000100", imageStart: "1798480000120", imageEnd: "1798480000140",
    settled: "1798480000600", switched: "1798480000200" }))
  assert.match(t[0], /^confirmed A ws 3 at .* \(40 ms later\)$/)
  assert.match(t[2], /it began after the image/)
  assert.match(C.logTiming({ confirmed: "1798480000100", imageStart: "1798480000120", imageEnd: "1798480000140" })[0], /^asked at/)
})

test("52b: names of edits, a newer capture on the clipboard, a turned monitor, regions to record", () => {
  assert.equal(C.editedName("/a.b/c.png", 1), "/a.b/c-edited.png")
  assert.equal(C.editedName("/a.b/c.png", 3), "/a.b/c-edited-3.png")
  assert.match(C.clipLine("T", "/f", "abc", "def", true), /\| newer capture$/)
  assert.match(C.clipLine("T", "/f", "abc", "abc", true), /\| match$/)
  const mons = [{ name: "A", x: 0, y: 0, width: 1920, height: 1080, scale: 1.5, transform: 0 }, { name: "B", x: 1280, y: 0, width: 1920, height: 1080, scale: 1, transform: 3 }]
  assert.equal(C.monitorSize(mons, "A"), "1280 × 720")
  assert.equal(C.monitorSize(mons, "B"), "1080 × 1920")
  assert.equal(C.recordRegionError("10,10 100x100", mons), "")
  assert.equal(C.recordRegionError("1280,800 101x77", mons), "")
  assert.match(C.recordRegionError("1200,10 200x100", mons), /two monitors \(A and B\)/)
  assert.match(C.recordRegionError("9000,10 200x100", mons), /no monitor/)
  assert.match(C.cameraInputConf("/x y/nagi"), /^ESC run "\/x y\/nagi" capture camera close$/m)
})
