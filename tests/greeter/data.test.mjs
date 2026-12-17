// The greeter's data (shell/greeter/js/data.js, sessions.sh) from fake passwd and sessions
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const d = new Function(readFileSync(join(repo, "shell/greeter/js/data.js"), "utf8")
  + "\nreturn {users, sessions, sessionEnv, execArgs, pick, parseMemory, remember, sessionWishes, capsOn, screenAt, launchCommand, lidState, isInternalPort, parseProbe, formScreens}")()

const SHELLS = "# comment\n/bin/sh\n/usr/bin/bash\n/usr/bin/zsh\n/usr/bin/git-shell\n/usr/bin/nologin\n"
const PASSWD = `root:x:0:0::/root:/usr/bin/bash
http:x:33:33::/srv:/usr/bin/nologin
bia:x:1001:1001::/home/bia:/usr/bin/zsh
ana:x:1000:1000:Ana Lima,Room 2,,:/home/ana:/usr/bin/bash
off:x:1002:1002:Off:/home/off:/usr/bin/nologin
git:x:1003:1003:Git:/srv/git:/usr/bin/git-shell
odd:x:1004:1004:Odd:/home/odd:/opt/not-listed
big:x:60000:60000:Big:/home/big:/usr/bin/bash
nobody:x:65534:65534:Nobody:/:/usr/bin/bash
broken line
`

test("users: uid 1000–59999 with a login shell, the GECOS name, by uid", () => {
  assert.deepEqual(d.users(PASSWD, SHELLS), [
    { login: "ana", name: "Ana Lima", uid: 1000 }, { login: "bia", name: "bia", uid: 1001 }])
  assert.deepEqual(d.users("", ""), [])
})

test("the demo's fixture: four people, one that always fails and one locked", () => {
  const read = f => readFileSync(join(repo, "default/greeter/demo", f), "utf8")
  assert.deepEqual(d.users(read("passwd"), read("shells")).map(u => u.login), ["nagi", "guest", "nagifail", "nagilocked"])
})

test("sessions: the files of a folder, hidden and missing ones out", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-sessions-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const entry = (file, lines) => writeFileSync(join(dir, file), "[Desktop Entry]\n" + lines.join("\n"))
  entry("hyprland.desktop", ["Name=Hyprland", "Exec=/usr/bin/start-hyprland", "DesktopNames=Hyprland"])
  entry("hyprland-uwsm.desktop", ["Name=Hyprland (uwsm-managed)", "Exec=uwsm start -e -D Hyprland hyprland.desktop",
    "TryExec=sh", "DesktopNames=Hyprland;", "", "[Desktop Action x]", "Exec=other"])
  entry("gone.desktop", ["Name=Gone", "Exec=gone", "TryExec=nagi-no-such-program"])
  entry("hidden.desktop", ["Name=Hidden", "Exec=x", "Hidden=true"])
  entry("empty.desktop", ["Name=No command"])
  writeFileSync(join(dir, "notes.txt"), "no")
  const list = d.sessions(execFileSync(join(repo, "shell/greeter/sessions.sh"), [dir, join(dir, "missing")], { encoding: "utf8" }))
  assert.deepEqual(list.map(s => s.id), ["hyprland", "hyprland-uwsm"])
  assert.deepEqual(list[1].command, ["uwsm", "start", "-e", "-D", "Hyprland", "hyprland.desktop"])
  assert.deepEqual(d.sessionEnv(list[1]), ["XDG_SESSION_TYPE=wayland", "XDG_SESSION_DESKTOP=Hyprland", "XDG_CURRENT_DESKTOP=Hyprland"])
  assert.equal(list[d.pick(list, "id", d.sessionWishes(d.parseMemory(""), "ana"))].id, "hyprland-uwsm")
})

test("the launch goes through the session wrapper", () => {
  assert.deepEqual(d.launchCommand("/x/bin/nagi-session", { command: ["uwsm", "start"] }), ["/x/bin/nagi-session", "uwsm", "start"])
})

test("Exec: quotes, escapes, field codes", () => {
  assert.deepEqual(d.execArgs('env "A=b c" run %U --x=100%% "q\\"d" %f'), ["env", "A=b c", "run", "--x=100%", 'q"d'])
  assert.deepEqual(d.execArgs(""), [])
})

test("memory: last user, each user's session, and anything broken is empty", () => {
  let m = d.parseMemory("not json")
  assert.deepEqual(m, { user: "", session: "", sessions: {} })
  m = d.remember(d.remember(m, "ana", "hyprland"), "bia", "other")
  m = d.parseMemory(JSON.stringify(m))
  assert.equal(m.user, "bia")
  assert.deepEqual(d.sessionWishes(m, "ana"), ["hyprland", "other", "hyprland-uwsm"])
  assert.equal(d.pick([{ id: "a" }, { id: "b" }], "id", ["gone", "b"]), 1)
  assert.equal(d.pick([{ id: "a" }], "id", [""]), 0)
})

test("Caps Lock: the LEDs, or NAGI_GREETER_CAPS=1 in the demo only", () => {
  assert.equal(d.capsOn(true, "1", false), true)
  assert.equal(d.capsOn(true, "", false), false)
  assert.equal(d.capsOn(false, "1", false), false)
  assert.equal(d.capsOn(false, "", true), true)
})

test("the form's screen: the cursor's, else the first", () => {
  const screens = [{ name: "A", x: 0, y: 0, width: 1280, height: 720 }, { name: "B", x: 1280, y: 0, width: 1920, height: 1080 }]
  assert.equal(d.screenAt('{"x": 1280, "y": 10}', screens), "B")
  assert.equal(d.screenAt({ x: 5, y: 5 }, screens), "A")
  for (const bad of ["", "no", { x: -9, y: 0 }, null]) assert.equal(d.screenAt(bad, screens), "A")
  assert.equal(d.screenAt("", []), "")
})

// task 41b: where the form goes
const EDP = { name: "eDP-1", x: 0, y: 0, width: 1280, height: 720 }
const LG = { name: "DP-1", x: 1280, y: 0, width: 2560, height: 1080 }
const TV = { name: "HDMI-A-1", x: 3840, y: 0, width: 1920, height: 1080 }
const at = (x, y) => ({ x, y })

test("lid: /proc's line or a test file; anything else is unknown", () => {
  assert.equal(d.lidState("state:      closed\n"), "closed")
  assert.equal(d.lidState("lid: state:      open"), "open")
  assert.equal(d.lidState("closed"), "closed")
  assert.equal(d.lidState(""), "")
  assert.equal(d.lidState("lid: "), "")
  assert.equal(d.isInternalPort("eDP-1"), true)
  assert.equal(d.isInternalPort("DP-1"), false)
  assert.equal(d.isInternalPort("WAYLAND-1", ["WAYLAND-1"]), true)
})

test("screens.sh's answer is read part by part; a broken part is empty", () => {
  const p = d.parseProbe('lid: state:      closed\n---\n{"x": 1500, "y": 30}\n\n---\n[{"name": "DP-1"}]\n')
  assert.equal(p.lid, "closed")
  assert.deepEqual(p.cursor, { x: 1500, y: 30 })
  assert.deepEqual(p.monitors, [{ name: "DP-1" }])
  assert.deepEqual(d.parseProbe("lid: \n---\nnot json\n---\n"), { lid: "", cursor: null, monitors: [] })
  assert.deepEqual(d.parseProbe(""), { lid: "", cursor: null, monitors: [] })
})

test("form: lid closed with a monitor plugged in, on the monitor (the cursor is born on the panel)", () => {
  assert.deepEqual(d.formScreens([EDP, LG], at(640, 360), "closed", ""), { forms: ["DP-1"], key: "DP-1" })
  // the lid closed and only the panel: the panel (it may lie; nothing else to show it on)
  assert.deepEqual(d.formScreens([EDP], at(10, 10), "closed", ""), { forms: ["eDP-1"], key: "eDP-1" })
})

test("form: lid open, the main display when it is on, else the cursor's (the old rule)", () => {
  assert.deepEqual(d.formScreens([EDP, LG], at(640, 360), "open", "DP-1"), { forms: ["DP-1"], key: "DP-1" })
  assert.deepEqual(d.formScreens([EDP, LG], at(1500, 360), "open", "eDP-1"), { forms: ["eDP-1"], key: "eDP-1" })
  assert.deepEqual(d.formScreens([EDP, LG], at(1500, 360), "open", ""), { forms: ["DP-1"], key: "DP-1" })
  assert.deepEqual(d.formScreens([EDP, LG], at(640, 360), "open", ""), { forms: ["eDP-1"], key: "eDP-1" })
  // the main display not on: the old rule
  assert.deepEqual(d.formScreens([EDP], at(640, 360), "open", "DP-1"), { forms: ["eDP-1"], key: "eDP-1" })
  // the main display is the closed panel: not it
  assert.deepEqual(d.formScreens([EDP, LG], at(640, 360), "closed", "eDP-1"), { forms: ["DP-1"], key: "DP-1" })
})

test("form: no cursor (no Hyprland), the first screen left", () => {
  assert.deepEqual(d.formScreens([EDP, LG], null, "open", ""), { forms: ["eDP-1"], key: "eDP-1" })
  assert.deepEqual(d.formScreens([EDP, LG], null, "closed", ""), { forms: ["DP-1"], key: "DP-1" })
  assert.deepEqual(d.formScreens([], null, "", ""), { forms: [], key: "" })
})

test("form: in doubt, on every screen, the keyboard on the cursor's or the first", () => {
  // the lid can't be read, a panel beside a monitor
  assert.deepEqual(d.formScreens([EDP, LG], at(640, 360), "", ""), { forms: ["eDP-1", "DP-1"], key: "eDP-1" })
  // the cursor on the closed panel, two monitors left
  assert.deepEqual(d.formScreens([EDP, LG, TV], at(640, 360), "closed", ""), { forms: ["DP-1", "HDMI-A-1"], key: "DP-1" })
  // a desktop (no lid, no panel): the old rule, no doubt
  assert.deepEqual(d.formScreens([LG, TV], at(4000, 10), "", ""), { forms: ["HDMI-A-1"], key: "HDMI-A-1" })
  // the demo's stand-in panel
  assert.deepEqual(d.formScreens([LG, TV], at(2000, 10), "closed", "", ["DP-1"]), { forms: ["HDMI-A-1"], key: "HDMI-A-1" })
})
