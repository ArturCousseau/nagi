// nagi doctor and nagi shell on a pretend new CachyOS (tests/install-world.mjs): nothing is started, no
// system file is read: NAGI_SYSROOT stands in for /.
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { repo, setup } from "../install-world.mjs"

const nagi = join(repo, "bin/nagi")

// at the same time: each one waits for whole installations
suite("doctor", { concurrency: 4 }, () => {
test("doctor: an empty HOME, the icon themes, the root steps, user.lua", async t => {
  const s = setup(t)
  const empty = await s.doctor()
  for (const id of ["package:nodejs", "hypr-config", "service:nagi-shell"]) assert.equal(empty.get(id).status, "fail", id)
  assert.equal((await s.install()).status, 0)
  // inside the session, an enabled service that isn't running is worth a warning
  assert.equal((await s.doctor({ NAGI_HYPR: "1" })).get("service:nagi-shell").status, "warn")

  // the icon theme is one in GTK, qt6ct and the shell; one set apart is a warning
  let d = await s.doctor()
  assert.equal(d.get("icon-theme").status, "ok")
  for (const id of ["pam", "keyring-pam", "power-key"]) assert.equal(d.get(id).status, "ok", id)
  const qt = join(s.home, ".config/qt6ct/qt6ct.conf")
  writeFileSync(qt, readFileSync(qt, "utf8").replace(/icon_theme=.*/, "icon_theme=Papirus-Dark"))
  // logind's own file first, the drop-in wins
  writeFileSync(join(s.sys, "etc/systemd/logind.conf"), "[Login]\n#HandlePowerKey=poweroff\nHandlePowerKey=suspend\n")
  d = await s.doctor()
  assert.equal(d.get("power-key").status, "ok")
  const differ = d.get("icon-theme")
  assert.equal(differ.status, "warn")
  assert.match(differ.text, /qt6ct 'Papirus-Dark'/)
  assert.match(differ.fix, /^nagi theme icons Gruvbox-Plus-Dark$/)

  // without the drop-in the button turns the computer off
  rmSync(join(s.sys, "etc/systemd/logind.conf.d"), { recursive: true })
  rmSync(join(s.sys, "etc/pam.d/nagi-lock"))
  // a commented line doesn't count
  writeFileSync(join(s.sys, "etc/pam.d/greetd"), "#auth optional pam_gnome_keyring.so\n")
  d = await s.doctor()
  for (const id of ["pam", "keyring-pam", "power-key", "snapshots"]) assert.equal(d.get(id).status, "warn", id)
  assert.equal(s.run("systemctl", ["enable", "--now", "limine-snapper-sync.service"]).status, 0)
  writeFileSync(join(s.config, "hypr/user.lua"), "hl.config({\n")
  d = await s.doctor()
  assert.equal(d.get("snapshots").status, "ok")
  if (spawnSync("sh", ["-c", "command -v luac"]).status === 0) assert.equal(d.get("user-lua").status, "fail")
})

test("doctor: Bluetooth only where there is an adapter; where Nagi comes from", async t => {
  let s = setup(t)
  let d = await s.doctor()
  assert.deepEqual([d.get("service:bluetooth").status, d.get("service:bluetooth").text], ["ok", "no Bluetooth adapter"])
  s = setup(t, { bluetooth: true })
  d = await s.doctor()
  assert.equal(d.get("service:bluetooth").status, "fail")
  assert.match(d.get("source").text, /^Nagi is a clone: /)
})

test("doctor: a unit changed on disk but not reloaded is a warn", async t => {
  const s = setup(t)
  assert.equal((await s.install()).status, 0)
  const state = join(s.env.NAGI_FAKE_SYSTEM, "state.json")
  writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, "utf8")), needDaemonReload: true }))
  const d = JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === "unit:nagi-shell")
  assert.equal(d.status, "warn")
  assert.equal(d.fix, "systemctl --user daemon-reload && nagi shell restart")
})

test("nagi shell: the service when there is one; outside systemd only status", async t => {
  const s = setup(t)
  const none = s.run(nagi, ["shell", "status"])
  assert.equal(none.status, 3)
  assert.match(none.stdout, /outside systemd/)
  assert.equal(s.run(nagi, ["shell", "restart"]).status, 1)

  assert.equal((await s.install()).status, 0)
  s.forget()
  assert.equal(s.run(nagi, ["shell", "restart"]).status, 0)
  assert.match(s.run(nagi, ["shell", "status"]).stdout, /nagi-shell\.service active/)
  assert.equal(s.run(nagi, ["shell", "stop"]).status, 0)
  assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
  assert.ok(s.calls().includes("systemctl --user stop nagi-shell.service"))
  // no shell is coming: Hyprland gives the bar's and dock's space to the windows (space.lua)
  assert.ok(s.calls().some(c => c.startsWith("hyprctl eval") && c.includes("nagi_space_release")))

  // nested: the user's systemd is the real one, so it is never asked
  s.forget()
  const nested = s.run(nagi, ["shell", "status"], { NAGI_NESTED: "1" })
  assert.match(nested.stdout, /outside systemd.*nested session/)
  assert.equal(s.run(nagi, ["shell", "stop"], { NAGI_NESTED: "1" }).status, 1)
  assert.deepEqual(s.calls().filter(c => !c.startsWith("qs ")), [])
})

test("nagi launch apps: the launcher's root, never Vicinae (45d)", async t => {
  const s = setup(t)
  const say = extra => s.run(nagi, ["launch", "apps"], { NAGI_DRY_RUN: "1", ...extra }).stdout.trim()
  // even with a Vicinae set and installed
  assert.equal(say({ NAGI_VICINAE: "true" }), "would run: nagi launcher toggle")
  assert.equal(say({}), "would run: nagi launcher toggle")
  assert.equal(say({ NAGI_NESTED: "1" }), "would run: nagi launcher toggle")
})

test("doctor: no Ghostty is a fail, no browser a warning, one warning for every type with no app or one that is gone", async t => {
  const s = setup(t)
  let d = await s.doctor()
  const of = id => d.get(id)
  assert.equal(of("package:ghostty").status, "fail")
  // the installer in use, from any folder
  assert.equal(of("hypr-config").fix, join(repo, "install.sh"))
  assert.deepEqual(d.checks.filter(c => (c.fix || "").includes("./install.sh")), [])
  assert.deepEqual([of("browser").status, of("browser").fix], ["warn", "nagi apps setup"])
  const apps = join(s.env.NAGI_APP_DIRS, "applications"), state = join(s.env.NAGI_FAKE_SYSTEM, "state.json")
  mkdirSync(apps, { recursive: true })
  const add = (id, mime) => writeFileSync(join(apps, id), `[Desktop Entry]\nType=Application\nName=x\nExec=x\nMimeType=${mime};\n`)
  add("test-browser.desktop", "x-scheme-handler/http"); add("test-editor.desktop", "text/plain"); add("all.desktop", "image/png")
  const st = JSON.parse(readFileSync(state, "utf8"))
  for (const m of ["image/png", "application/pdf", "audio/mpeg"]) st.mime.defaults[m] = "all.desktop"
  writeFileSync(state, JSON.stringify(st))
  d = await s.doctor()
  assert.equal(of("browser").status, "ok")
  assert.deepEqual([of("default-apps").text, of("default-apps").fix], ["no default app for: files (test-files.desktop is gone), video", "nagi apps setup"])
  st.mime.defaults["video/mp4"] = st.mime.defaults["inode/directory"] = "all.desktop"
  writeFileSync(state, JSON.stringify(st))
  d = await s.doctor()
  assert.equal(of("default-apps").status, "ok")
})
})
