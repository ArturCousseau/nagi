// install.sh, nagi doctor and nagi shell in a temporary HOME with fake pacman, paru, sudo
// and systemctl (tests/fake-bin). Nothing is installed or enabled, no system file read:
// NAGI_SYSROOT stands in for / where the real one would matter.
import "../env-guard.mjs"
import { assertFakes, assertSessionFakes, fakeBin, fakeSession } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, lstatSync, readlinkSync, symlinkSync, copyFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

// the doctor also checks the clipboard service when cliphist is installed on the machine that runs the suite
const CLIP = spawnSync("sh", ["-c", "command -v cliphist"]).status === 0

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const install = join(repo, "install.sh")
const nagi = join(repo, "bin/nagi")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-install-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), sys = join(dir, "sysroot"), fake = join(dir, "fake")
  for (const d of [home, sys, join(dir, "run"), join(dir, "proc"), fake]) mkdirSync(d, { recursive: true })
  const config = join(home, ".config")
  // a clean environment: nothing of the real session
  const env = { PATH: [fakeSession, fakeBin, join(home, ".local/bin"), process.env.PATH].join(":"),
    HOME: home, XDG_CONFIG_HOME: config, XDG_STATE_HOME: join(home, ".local/state"), XDG_DATA_HOME: join(home, ".local/share"),
    XDG_RUNTIME_DIR: join(dir, "run"), NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: sys, NAGI_PROC_DIR: join(dir, "proc"), NAGI_APP_DIRS: join(dir, "data"), LANG: "C.UTF-8" }
  assertFakes(env)
  assertSessionFakes(env)
  const run = (cmd, args, extra) => spawnSync(cmd, args, { encoding: "utf8", env: { ...env, ...extra } })
  const calls = () => existsSync(join(fake, "calls.log"))
    ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)).map(c => [c.tool, ...c.args].join(" ")) : []
  const forget = () => rmSync(join(fake, "calls.log"), { force: true })
  return { dir, home, sys, config, env, run, calls, forget }
}

// every file under a folder: path, link target or content
function tree(dir, base = "") {
  return readdirSync(join(dir, base)).sort().flatMap(name => {
    const rel = join(base, name), s = lstatSync(join(dir, rel))
    if (s.isSymbolicLink()) return [rel + " -> " + readlinkSync(join(dir, rel))]
    if (s.isDirectory()) return [rel + "/", ...tree(dir, rel)]
    return [rel + " = " + readFileSync(join(dir, rel), "utf8")]
  })
}

const changing = c => /^(sudo|paru -S|yay -S|gsettings set)|^systemctl .*\b(enable|start|restart|stop|daemon-reload)\b|^pacman -S/.test(c)

test("first run, then a second one that changes nothing", t => {
  const s = setup(t)
  const first = s.run(install, [])
  assert.equal(first.status, 0, first.stderr)
  assert.equal(readlinkSync(join(s.home, ".local/bin/nagi")), nagi)
  const stub = readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8")
  assert.ok(stub.includes(`dofile("${repo}/default/hypr/hyprland.lua")`), stub)
  assert.equal(readFileSync(join(s.config, "hypr/user.lua"), "utf8"), readFileSync(join(repo, "default/hypr/user-template.lua"), "utf8"))
  assert.ok(existsSync(join(s.config, "nagi")))
  assert.ok(existsSync(join(s.config, "systemd/user/nagi-shell.service")))
  // Settings > Displays applies in the real session (docs/agents/monitors.md)
  assert.match(readFileSync(join(s.config, "systemd/user/nagi-shell.service"), "utf8"), /^Environment=NAGI_MONITOR_REAL=1$/m)
  assert.ok(existsSync(join(s.home, ".local/share/applications/nagi-settings.desktop")))
  const c = s.calls()
  assert.ok(c.some(x => x.startsWith("sudo pacman -S --needed ") && x.includes(" nodejs ")), "pacman")
  assert.ok(c.some(x => x.startsWith("yay -S --needed hyprmoncfg-bin")), "yay before paru")
  assert.ok(!c.some(x => x.startsWith("paru ")))
  assert.ok(c.includes("sudo systemctl enable --now NetworkManager.service bluetooth.service"))
  assert.ok(c.includes("systemctl --user enable nagi-shell.service"))
  assert.ok(c.includes("systemctl --user enable hyprmoncfgd.service"))
  // no input: no root step runs, so sudo is pacman and system services only
  assert.ok(c.filter(x => x.startsWith("sudo ")).every(x => /^sudo (pacman -S|systemctl enable --now) /.test(x)))
  assert.match(first.stdout, /HandlePowerKey=ignore/)
  assert.match(first.stdout, new RegExp("0 fail, " + (9 + (CLIP ? 1 : 0)) + " warn"))
  assert.ok(c.includes("systemctl --user enable hyprpolkitagent.service"))
  assert.ok(c.includes("systemctl --user enable gnome-keyring-daemon.socket"))
  const pac = c.find(x => x.startsWith("sudo pacman -S --needed "))
  for (const p of ["ghostty", "hyprpolkitagent", "xdg-desktop-portal-hyprland", "xdg-desktop-portal-gtk", "gnome-keyring", "wl-clip-persist"])
    assert.ok(pac.split(" ").includes(p), p)
  assert.equal(readFileSync(join(s.config, "xdg-desktop-portal/hyprland-portals.conf"), "utf8"),
    readFileSync(join(repo, "default/xdg-desktop-portal/hyprland-portals.conf"), "utf8"))
  // chosen in nagi apps setup: with no terminal to ask in, only said
  for (const p of ["chromium", "nautilus"]) assert.ok(!pac.split(" ").includes(p), p)
  assert.match(first.stdout, /== default apps\nto choose the browser, .*: nagi apps setup\n/)
  assert.match(first.stdout, /pam_gnome_keyring\.so auto_start/)

  // the dark look: files only where there were none, keys only while unset
  for (const f of ["gtk-3.0/settings.ini", "gtk-4.0/settings.ini", "qt6ct/qt6ct.conf"])
    assert.equal(readFileSync(join(s.config, f), "utf8"), readFileSync(join(repo, "default", f), "utf8"))
  assert.ok(c.includes("gsettings set org.gnome.desktop.interface color-scheme prefer-dark"))
  assert.ok(c.includes("gsettings set org.gnome.desktop.interface icon-theme Gruvbox-Plus-Dark"))
  for (const p of ["qt6ct", "noto-fonts-emoji", "adw-gtk-theme", "inotify-tools"])
    assert.ok(pac.split(" ").includes(p), p)
  // optional, or only for development
  for (const p of ["papirus-icon-theme", "librsvg"]) assert.ok(!pac.split(" ").includes(p), p)
  assert.match(first.stdout, /skipped: run it by hand/)
  assert.match(first.stdout, /sudo '.*\/install\/greeter\.sh'/)

  // hyprmoncfgd adds a line to the main config: it stays
  writeFileSync(join(s.config, "hypr/hyprland.lua"), stub + "-- added by hyprmoncfgd\n")
  const before = tree(s.home)
  s.forget()
  const second = s.run(install, [])
  assert.equal(second.status, 0, second.stderr)
  assert.deepEqual(tree(s.home), before)
  assert.deepEqual(s.calls().filter(changing), [])
})

test("a main config of someone else is moved aside; user.lua is never touched", t => {
  const s = setup(t)
  mkdirSync(join(s.config, "hypr"), { recursive: true })
  writeFileSync(join(s.config, "hypr/hyprland.lua"), "-- mine\n")
  writeFileSync(join(s.dir, "dotfiles-user.lua"), "-- from dotfiles\n")
  symlinkSync(join(s.dir, "dotfiles-user.lua"), join(s.config, "hypr/user.lua"))
  mkdirSync(join(s.config, "nagi/hypr"), { recursive: true })
  writeFileSync(join(s.config, "nagi/launcher.json"), JSON.stringify({ shortcutsOff: { "apps/apps": true } }))
  writeFileSync(join(s.config, "nagi/hypr/launcher.lua"), "-- until 49b\n")
  const r = s.run(install, [])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/keys.json"), "utf8")), { "apps/apps": { on: false } })
  assert.ok(!existsSync(join(s.config, "nagi/hypr/launcher.lua")))
  const baks = readdirSync(join(s.config, "hypr")).filter(n => /^hyprland\.lua\.bak-\d{8}$/.test(n))
  assert.equal(baks.length, 1)
  assert.equal(readFileSync(join(s.config, "hypr", baks[0]), "utf8"), "-- mine\n")
  assert.equal(readlinkSync(join(s.config, "hypr/user.lua")), join(s.dir, "dotfiles-user.lua"))
  assert.equal(readFileSync(join(s.dir, "dotfiles-user.lua"), "utf8"), "-- from dotfiles\n")
})

test("a stub of a clone that moved gets only its dofile line updated", t => {
  const s = setup(t)
  mkdirSync(join(s.config, "hypr"), { recursive: true })
  writeFileSync(join(s.config, "hypr/hyprland.lua"), 'dofile("/old/nagi/default/hypr/hyprland.lua")\n-- kept\n')
  const r = s.run(install, [])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8"), `dofile("${repo}/default/hypr/hyprland.lua")\n-- kept\n`)
})

test("root steps: each is run only on a yes", t => {
  const s = setup(t)
  mkdirSync(join(s.env.NAGI_FAKE_SYSTEM), { recursive: true })
  mkdirSync(join(s.sys, "etc/pam.d"), { recursive: true })
  writeFileSync(join(s.sys, "etc/pam.d/login"), "auth include system-local-login\n")
  mkdirSync(join(s.sys, "usr/lib/systemd/system"), { recursive: true })
  writeFileSync(join(s.sys, "usr/lib/systemd/system/limine-snapper-sync.service"), "")
  // yes to the lock's PAM and the keyring, no to the power button
  const r = spawnSync(install, [], { env: s.env, encoding: "utf8", input: "y\nn\ny\ny\n" })
  assert.equal(r.status, 0, r.stderr)
  const sudo = s.calls().filter(c => c.startsWith("sudo ") && !/^sudo (pacman -S|systemctl enable --now Net)/.test(c))
    .map(c => c.replace(/nagi-bak-\d{8}-\d{6}/, "nagi-bak-STAMP"))
  assert.deepEqual(sudo, [`sudo install -Dm644 ${repo}/default/pam/nagi-lock /etc/pam.d/nagi-lock`,
    "sudo cp -n /etc/pam.d/login /etc/pam.d/login.nagi-bak-STAMP", "sudo tee -a /etc/pam.d/login",
    "sudo systemctl enable --now limine-snapper-sync.service"])
})

// NAGI_PAM_DIR stands in for /etc/pam.d: really written, without sudo
test("the keyring lines: added once, with a copy and the way back; never to the real PAM", t => {
  const s = setup(t)
  const pam = join(s.dir, "pam.d")
  mkdirSync(pam)
  // no final newline: the first new line must not glue to the last one
  const before = "auth include system-local-login"
  writeFileSync(join(pam, "login"), before)
  const go = () => spawnSync(install, [], { env: { ...s.env, NAGI_PAM_DIR: pam }, encoding: "utf8", input: "n\nn\ny\n" })
  const first = go()
  assert.equal(first.status, 0, first.stderr)
  const lines = "auth       optional     pam_gnome_keyring.so\nsession    optional     pam_gnome_keyring.so auto_start\n"
  assert.equal(readFileSync(join(pam, "login"), "utf8"), before + "\n" + lines)
  const backups = () => readdirSync(pam).filter(f => /^login\.nagi-bak-\d{8}-\d{6}$/.test(f))
  assert.equal(backups().length, 1)
  assert.equal(readFileSync(join(pam, backups()[0]), "utf8"), before)
  assert.ok(first.stdout.includes(`to undo: sudo cp ${pam}/${backups()[0]} ${pam}/login`), first.stdout)
  assert.ok(!s.calls().some(c => c.includes("/etc/pam.d/login") || c.includes(pam)), "no sudo for the stand-in")

  const after = tree(pam)
  const second = go()
  assert.equal(second.status, 0, second.stderr)
  assert.deepEqual(tree(pam), after)
  assert.ok(!second.stdout.includes("The keyring opens"), second.stdout)

  // greetd's file, once there is one: only the missing line
  writeFileSync(join(pam, "greetd"), "auth       optional     pam_gnome_keyring.so\n")
  assert.equal(go().status, 0)
  assert.equal(readFileSync(join(pam, "greetd"), "utf8"), lines)

  // written some other way: the user's own, left alone
  const own = "auth optional pam_gnome_keyring.so\nsession optional pam_gnome_keyring.so auto_start\n"
  writeFileSync(join(pam, "greetd"), own)
  const third = go()
  assert.match(third.stdout, /left alone/)
  assert.equal(readFileSync(join(pam, "greetd"), "utf8"), own)
})

test("refuses on Omarchy and inside another Hyprland, writing nothing", t => {
  const s = setup(t)
  const refused = (extra, re) => {
    const r = s.run(install, [], extra)
    assert.equal(r.status, 1)
    assert.match(r.stderr, re)
    assert.deepEqual(s.calls(), [])
    assert.ok(!existsSync(s.config))
  }
  refused({ HYPRLAND_INSTANCE_SIGNATURE: "abc" }, /isn't Nagi's/)
  // a live instance seen from a TTY
  const inst = join(s.env.XDG_RUNTIME_DIR, "hypr/abc")
  mkdirSync(inst, { recursive: true })
  writeFileSync(join(inst, "hyprland.lock"), process.pid + "\nwayland-9\n")
  refused({}, /isn't Nagi's/)
  rmSync(inst, { recursive: true })
  mkdirSync(join(s.sys, "usr/share/omarchy"), { recursive: true })
  refused({}, /Omarchy/)
  rmSync(join(s.sys, "usr"), { recursive: true })
  mkdirSync(join(s.home, ".local/share/omarchy"), { recursive: true })
  refused({}, /Omarchy/)
})

test("--dry-run prints and does nothing, on Omarchy too", t => {
  const s = setup(t)
  mkdirSync(join(s.home, ".local/share/omarchy"), { recursive: true })
  const before = tree(s.home)
  const r = s.run(install, ["--dry-run"])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /would refuse/)
  assert.match(r.stdout, /would run: 'sudo' 'pacman' '-S' '--needed'/)
  assert.match(r.stdout, /would write: .*hyprland\.lua/)
  assert.match(r.stdout, /would run: 'systemctl' '--user' 'enable' 'nagi-shell\.service'/)
  assert.deepEqual(tree(s.home), before)
  assert.deepEqual(s.calls(), [])
})

test("doctor: fails on an empty HOME; after the install and root's steps, all ok", t => {
  const s = setup(t)
  const doctor = extra => {
    const r = s.run(nagi, ["doctor", "--json"], extra)
    const j = JSON.parse(r.stdout)
    assert.equal(r.status, j.fail ? 1 : 0)
    return { ...j, of: id => j.checks.find(c => c.id === id).status, bad: j.checks.filter(c => c.status !== "ok").map(c => c.id + " " + c.status) }
  }
  const empty = doctor()
  assert.equal(empty.of("package:nodejs"), "fail")
  assert.equal(empty.of("hypr-config"), "fail")
  assert.equal(empty.of("service:nagi-shell"), "fail")

  assert.equal(s.run(install, []).status, 0)
  assert.deepEqual(doctor().bad, ["browser warn", "default-apps warn", ...(CLIP ? ["clipboard warn"] : []), "pam warn", "keyring-pam warn", "power-key warn", "snapshots warn",
    "greeter-copy warn", "greeter-state warn", "tuigreet warn"])
  // inside the session, an enabled service that isn't running is worth a warning
  assert.equal(doctor({ NAGI_HYPR: "1" }).of("service:nagi-shell"), "warn")

  // the icon theme is one in GTK, qt6ct and the shell; one set apart is a warning
  assert.equal(doctor().of("icon-theme"), "ok")
  const qt = join(s.home, ".config/qt6ct/qt6ct.conf")
  writeFileSync(qt, readFileSync(qt, "utf8").replace(/icon_theme=.*/, "icon_theme=Papirus-Dark"))
  const differ = doctor().checks.find(c => c.id === "icon-theme")
  assert.equal(differ.status, "warn")
  assert.match(differ.text, /qt6ct 'Papirus-Dark'/)
  assert.match(differ.fix, /^nagi theme icons Gruvbox-Plus-Dark$/)
  writeFileSync(qt, readFileSync(qt, "utf8").replace(/icon_theme=.*/, "icon_theme=Gruvbox-Plus-Dark"))

  mkdirSync(join(s.sys, "etc/pam.d"), { recursive: true })
  copyFileSync(join(repo, "default/pam/nagi-lock"), join(s.sys, "etc/pam.d/nagi-lock"))
  mkdirSync(join(s.sys, "etc/systemd/logind.conf.d"), { recursive: true })
  writeFileSync(join(s.sys, "etc/systemd/logind.conf"), "[Login]\n#HandlePowerKey=poweroff\nHandlePowerKey=suspend\n")
  writeFileSync(join(s.sys, "etc/systemd/logind.conf.d/50-nagi.conf"), "[Login]\nHandlePowerKey=ignore")
  mkdirSync(join(s.sys, "etc/snapper/configs"), { recursive: true })
  writeFileSync(join(s.sys, "etc/snapper/configs/root"), "")
  // a commented line doesn't count
  writeFileSync(join(s.sys, "etc/pam.d/greetd"), "#auth optional pam_gnome_keyring.so\n")
  assert.equal(doctor().of("keyring-pam"), "warn")
  writeFileSync(join(s.sys, "etc/pam.d/greetd"), "auth       optional     pam_gnome_keyring.so\n")
  assert.equal(s.run("systemctl", ["enable", "--now", "limine-snapper-sync.service"]).status, 0)
  // the greeter's side (tests/system/greeter-install.test.mjs)
  assert.deepEqual(doctor().bad, ["browser warn", "default-apps warn", ...(CLIP ? ["clipboard warn"] : []), "greeter-copy warn", "greeter-state warn", "tuigreet warn"])

  writeFileSync(join(s.config, "hypr/user.lua"), "hl.config({\n")
  const luac = spawnSync("sh", ["-c", "command -v luac"]).status === 0
  if (luac) assert.equal(doctor().of("user-lua"), "fail")
})

test("an older nagi-shell.service: the diff, replaced only on a yes; doctor warns until then", t => {
  const s = setup(t)
  assert.equal(s.run(install, []).status, 0)
  const unit = join(s.config, "systemd/user/nagi-shell.service")
  const repoUnit = readFileSync(join(repo, "default/systemd/nagi-shell.service"), "utf8")
  const old = repoUnit.split("\n").filter(l => !l.startsWith("ExecStopPost=")).join("\n")
  const doctor = () => JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === "unit:nagi-shell")

  writeFileSync(unit, old)
  let d = doctor()
  assert.equal(d.status, "warn")
  assert.match(d.fix, /cp .*default\/systemd\/nagi-shell\.service.*daemon-reload && nagi shell restart/)

  // no input: a no, nothing written or reloaded
  s.forget()
  const no = s.run(install, [])
  assert.equal(no.status, 0, no.stderr)
  assert.match(no.stdout, /differs from the repo's:[\s\S]*\+ExecStopPost=/)
  assert.match(no.stdout, /left as it is/)
  assert.equal(readFileSync(unit, "utf8"), old)
  assert.ok(!s.calls().includes("systemctl --user daemon-reload"))

  s.forget()
  const yes = spawnSync(install, [], { encoding: "utf8", env: s.env, input: "y\n" })
  assert.equal(yes.status, 0, yes.stderr)
  assert.equal(readFileSync(unit, "utf8"), repoUnit)
  assert.ok(s.calls().includes("systemctl --user daemon-reload"))
  assert.equal(doctor().status, "ok")
})

test("doctor: a unit changed on disk but not reloaded is a warn", t => {
  const s = setup(t)
  assert.equal(s.run(install, []).status, 0)
  const state = join(s.env.NAGI_FAKE_SYSTEM, "state.json")
  writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, "utf8")), needDaemonReload: true }))
  const d = JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === "unit:nagi-shell")
  assert.equal(d.status, "warn")
  assert.equal(d.fix, "systemctl --user daemon-reload && nagi shell restart")
})

test("nagi shell: the service when there is one; outside systemd only status", t => {
  const s = setup(t)
  const none = s.run(nagi, ["shell", "status"])
  assert.equal(none.status, 3)
  assert.match(none.stdout, /outside systemd/)
  assert.equal(s.run(nagi, ["shell", "restart"]).status, 1)

  assert.equal(s.run(install, []).status, 0)
  s.forget()
  assert.equal(s.run(nagi, ["shell", "restart"]).status, 0)
  assert.match(s.run(nagi, ["shell", "status"]).stdout, /nagi-shell\.service active/)
  assert.equal(s.run(nagi, ["shell", "stop"]).status, 0)
  assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
  assert.ok(s.calls().includes("systemctl --user stop nagi-shell.service"))

  // nested: the user's systemd is the real one, so it is never asked
  s.forget()
  const nested = s.run(nagi, ["shell", "status"], { NAGI_NESTED: "1" })
  assert.match(nested.stdout, /outside systemd.*nested session/)
  assert.equal(s.run(nagi, ["shell", "stop"], { NAGI_NESTED: "1" }).status, 1)
  assert.deepEqual(s.calls().filter(c => !c.startsWith("qs ")), [])
})

test("nagi launch apps: the launcher's root, never Vicinae (45d)", t => {
  const s = setup(t)
  const say = extra => s.run(nagi, ["launch", "apps"], { NAGI_DRY_RUN: "1", ...extra }).stdout.trim()
  // even with a Vicinae set and installed
  assert.equal(say({ NAGI_VICINAE: "true" }), "would run: nagi launcher toggle")
  assert.equal(say({}), "would run: nagi launcher toggle")
  assert.equal(say({ NAGI_NESTED: "1" }), "would run: nagi launcher toggle")
})

test("a portals choice of yours is never written over or hidden", t => {
  for (const name of ["hyprland-portals.conf", "portals.conf"]) {
    const s = setup(t)
    const dir = join(s.config, "xdg-desktop-portal")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), "[preferred]\ndefault=kde\n")
    for (let i = 0; i < 2; i++) assert.equal(s.run(install, []).status, 0)
    assert.deepEqual(readdirSync(dir), [name])
    assert.equal(readFileSync(join(dir, name), "utf8"), "[preferred]\ndefault=kde\n")
    const j = JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout)
    assert.equal(j.checks.find(c => c.id === "portals").status, "ok")
  }
})

test("doctor: no Ghostty is a fail, no browser a warning, one warning for every type with no app or one that is gone", t => {
  const s = setup(t)
  const of = id => JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === id)
  assert.equal(of("package:ghostty").status, "fail")
  assert.deepEqual([of("browser").status, of("browser").fix], ["warn", "nagi apps setup"])
  const apps = join(s.env.NAGI_APP_DIRS, "applications"), state = join(s.env.NAGI_FAKE_SYSTEM, "state.json")
  mkdirSync(apps, { recursive: true })
  const add = (id, mime) => writeFileSync(join(apps, id), `[Desktop Entry]\nType=Application\nName=x\nExec=x\nMimeType=${mime};\n`)
  add("test-browser.desktop", "x-scheme-handler/http"); add("test-editor.desktop", "text/plain"); add("all.desktop", "image/png")
  const st = JSON.parse(readFileSync(state, "utf8"))
  for (const m of ["image/png", "application/pdf", "audio/mpeg"]) st.mime.defaults[m] = "all.desktop"
  writeFileSync(state, JSON.stringify(st))
  assert.equal(of("browser").status, "ok")
  assert.deepEqual([of("default-apps").text, of("default-apps").fix], ["no default app for: files (test-files.desktop is gone), video", "nagi apps setup"])
  st.mime.defaults["video/mp4"] = st.mime.defaults["inode/directory"] = "all.desktop"
  writeFileSync(state, JSON.stringify(st))
  assert.equal(of("default-apps").status, "ok")
})

test("the default dock pins only what packages.txt installs or nagi apps setup suggests", () => {
  const packages = readFileSync(join(repo, "packages.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim()).filter(Boolean)
  const { apps } = JSON.parse(readFileSync(join(repo, "default/nagi/apps.json"), "utf8"))
  for (const id of JSON.parse(readFileSync(join(repo, "default/nagi/dock.json"), "utf8")).pinned)
    assert.ok(apps.some(a => a.desktop === id + ".desktop" && a.suggested && (!a.required || packages.includes(a.package))), id + " is pinned: it is a suggested app of apps.json")
})
