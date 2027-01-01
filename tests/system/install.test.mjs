// install.sh on a pretend new CachyOS (tests/install-world.mjs): what it does and writes. Nothing is installed or enabled, no
// system file is read or written: NAGI_SYSROOT stands in for /.
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { cpSync, lstatSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, readlinkSync, symlinkSync } from "node:fs"
import { dirname, join } from "node:path"
import { changing, repo, setup, tree } from "../install-world.mjs"

const nagi = join(repo, "bin/nagi")

// at the same time: each one waits for whole installations
suite("install.sh", { concurrency: 4 }, () => {
test("a first installation: the order, nothing started, one snapshot; a second one changes nothing", async t => {
  const s = setup(t, { yay: false, keyboard: "KEYMAP=br-abnt2\nXKBLAYOUT=br\n" })
  const r = await s.install()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const c = s.calls(), at = re => { const i = c.findIndex(x => re.test(x)); assert.ok(i >= 0, String(re)); return i }
  const order = [/^sudo -n snapper .*create/, /^sudo -n pacman -Syu --needed --noconfirm -- hyprland /, /^sudo -n pacman -S --needed --noconfirm -- yay base-devel$/,
    /^yay .*aur\/hyprmoncfg-bin$/, /^gsettings set/, /^sudo -n .*greeter\.sh --from-install$/, /^sudo -n systemctl enable greetd\.service$/, /^systemctl --user enable nagi-shell/].map(at)
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
  assert.equal(c.filter(x => /^snapper .*create/.test(x)).length, 1)
  // never -Sy alone, nothing started, no question
  assert.ok(!c.some(x => /pacman -Sy /.test(x) || /--now|systemctl (start|restart)/.test(x)), c.join("\n"))
  assert.deepEqual(s.state().systemd.system.enabled.sort(), ["NetworkManager.service", "bluetooth.service", "greetd.service", "limine-snapper-sync.service"])
  assert.deepEqual(s.state().systemd.system.active, [])
  assert.match(c.at(-1), /^sudo -k$/)
  const pac = c.find(x => x.startsWith("pacman -Syu")).split(" ")
  for (const p of ["nodejs", "ghostty", "hyprpolkitagent", "xdg-desktop-portal-hyprland", "gnome-keyring", "wl-clip-persist", "qt6ct", "adw-gtk-theme", "inotify-tools"])
    assert.ok(pac.includes(p), p)
  for (const p of ["chromium", "nautilus", "papirus-icon-theme", "librsvg", "zsh"]) assert.ok(!pac.includes(p), p)

  assert.equal(readlinkSync(join(s.home, ".local/bin/nagi")), nagi)
  const stub = readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8")
  assert.ok(stub.includes(`dofile("${repo}/default/hypr/hyprland.lua")`), stub)
  assert.equal(readFileSync(join(s.config, "hypr/user.lua"), "utf8"), readFileSync(join(repo, "default/hypr/user-template.lua"), "utf8"))
  assert.match(readFileSync(join(s.config, "systemd/user/nagi-shell.service"), "utf8"), /^Environment=NAGI_MONITOR_REAL=1$/m)
  assert.ok(existsSync(join(s.home, ".local/share/applications/nagi-settings.desktop")))
  assert.equal(readFileSync(join(s.config, "xdg-desktop-portal/hyprland-portals.conf"), "utf8"),
    readFileSync(join(repo, "default/xdg-desktop-portal/hyprland-portals.conf"), "utf8"))
  for (const f of ["gtk-3.0/settings.ini", "gtk-4.0/settings.ini", "qt6ct/qt6ct.conf"])
    assert.equal(readFileSync(join(s.config, f), "utf8"), readFileSync(join(repo, "default", f), "utf8"))
  // root's files, and the login screen
  assert.equal(s.read("etc/pam.d/nagi-lock"), readFileSync(join(repo, "default/pam/nagi-lock"), "utf8"))
  assert.match(s.read("etc/systemd/logind.conf.d/50-nagi.conf"), /^HandlePowerKey=ignore$/m)
  assert.match(s.read("etc/pam.d/greetd"), /pam_gnome_keyring\.so auto_start/)
  assert.match(s.read("etc/greetd/config.toml"), /greeter-session/)
  assert.match(r.stdout, /After you log in[\s\S]*nagi welcome/)
  // the doctor has only what waits for the restart and for nagi apps setup
  assert.deepEqual((await s.doctor()).bad, ["browser warn", "default-apps warn", "clipboard warn", "service:NetworkManager fail", "snapshots warn", "greeter-state warn"])

  // hyprmoncfgd adds a line to the main config: it stays
  writeFileSync(join(s.config, "hypr/hyprland.lua"), stub + "-- added by hyprmoncfgd\n")
  const quiet = l => !l.includes("install.log = ")
  const before = tree(s.home).filter(quiet), system = tree(s.sys)
  s.forget()
  const second = await s.install()
  assert.equal(second.status, 0, second.stdout + second.stderr)
  assert.match(second.stdout, /Everything is in place/)
  assert.deepEqual(tree(s.home).filter(quiet), before)
  assert.deepEqual(tree(s.sys), system)
  assert.deepEqual(s.calls().filter(changing), [])
})

test("a main config of someone else is moved aside; user.lua is never touched", async t => {
  const s = setup(t)
  mkdirSync(join(s.config, "hypr"), { recursive: true })
  writeFileSync(join(s.config, "hypr/hyprland.lua"), "-- mine\n")
  writeFileSync(join(s.dir, "dotfiles-user.lua"), "-- from dotfiles\n")
  symlinkSync(join(s.dir, "dotfiles-user.lua"), join(s.config, "hypr/user.lua"))
  mkdirSync(join(s.config, "nagi/hypr"), { recursive: true })
  writeFileSync(join(s.config, "nagi/launcher.json"), JSON.stringify({ shortcutsOff: { "apps/apps": true } }))
  writeFileSync(join(s.config, "nagi/hypr/launcher.lua"), "-- until 49b\n")
  const r = await s.install()
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/keys.json"), "utf8")), { "apps/apps": { on: false } })
  assert.ok(!existsSync(join(s.config, "nagi/hypr/launcher.lua")))
  const baks = readdirSync(join(s.config, "hypr")).filter(n => /^hyprland\.lua\.bak-\d{8}$/.test(n))
  assert.equal(baks.length, 1)
  assert.equal(readFileSync(join(s.config, "hypr", baks[0]), "utf8"), "-- mine\n")
  assert.equal(readlinkSync(join(s.config, "hypr/user.lua")), join(s.dir, "dotfiles-user.lua"))
  assert.equal(readFileSync(join(s.dir, "dotfiles-user.lua"), "utf8"), "-- from dotfiles\n")
})

test("a stub of a clone that moved gets only its dofile line updated", async t => {
  const s = setup(t)
  mkdirSync(join(s.config, "hypr"), { recursive: true })
  writeFileSync(join(s.config, "hypr/hyprland.lua"), 'dofile("/old/nagi/default/hypr/hyprland.lua")\n-- kept\n')
  const r = await s.install()
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8"), `dofile("${repo}/default/hypr/hyprland.lua")\n-- kept\n`)
})

test("the keyring lines: added once, with a copy; written some other way they are yours", async t => {
  const s = setup(t)
  const pam = join(s.sys, "etc/pam.d"), lines = "auth       optional     pam_gnome_keyring.so\nsession    optional     pam_gnome_keyring.so auto_start\n"
  // no final newline: the first new line must not glue to the last one
  const before = "auth include system-local-login"
  writeFileSync(join(pam, "greetd"), before)
  assert.equal((await s.install()).status, 0)
  assert.equal(readFileSync(join(pam, "greetd"), "utf8"), before + "\n" + lines)
  const backups = readdirSync(pam).filter(f => /^greetd\.nagi-bak-\d{8}-\d{6}$/.test(f))
  assert.equal(backups.length, 1)
  assert.equal(readFileSync(join(pam, backups[0]), "utf8"), before)
  const own = "auth optional pam_gnome_keyring.so\nsession optional pam_gnome_keyring.so auto_start\n"
  writeFileSync(join(pam, "greetd"), own)
  assert.equal((await s.install()).status, 0)
  assert.equal(readFileSync(join(pam, "greetd"), "utf8"), own)
})

test("--dry-run prints and does nothing, on Omarchy too", async t => {
  const s = setup(t)
  mkdirSync(join(s.home, ".local/share/omarchy"), { recursive: true })
  const before = tree(s.home)
  const r = await s.install(["--dry-run"])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /would stop: This is an Omarchy/)
  assert.match(r.stdout, /would run: 'sudo' 'pacman' '-Syu' '--needed'/)
  assert.match(r.stdout, /would run: 'sudo' 'systemctl' 'enable' 'greetd\.service'/)
  assert.doesNotMatch(r.stdout, /default apps|apps setup/)
  assert.match(r.stdout, /would write: .*hyprland\.lua/)
  assert.match(r.stdout, /would run: 'systemctl' '--user' 'enable' 'nagi-shell\.service'/)
  assert.deepEqual(tree(s.home), before)
  assert.deepEqual(s.calls().filter(changing), [])
})

test("a portals choice of yours is never written over or hidden", async t => {
  for (const name of ["hyprland-portals.conf", "portals.conf"]) {
    const s = setup(t)
    const dir = join(s.config, "xdg-desktop-portal")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), "[preferred]\ndefault=kde\n")
    for (let i = 0; i < 2; i++) assert.equal((await s.install()).status, 0)
    assert.deepEqual(readdirSync(dir), [name])
    assert.equal(readFileSync(join(dir, name), "utf8"), "[preferred]\ndefault=kde\n")
    const j = JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout)
    assert.equal(j.checks.find(c => c.id === "portals").status, "ok")
  }
})

test("an older nagi-shell.service: replaced, with yours beside it; doctor warns until then", async t => {
  const s = setup(t)
  assert.equal((await s.install()).status, 0)
  const dir = join(s.config, "systemd/user"), unit = join(dir, "nagi-shell.service")
  const repoUnit = readFileSync(join(repo, "default/systemd/nagi-shell.service"), "utf8")
  const old = repoUnit.split("\n").filter(l => !l.startsWith("ExecStopPost=")).join("\n")
  writeFileSync(unit, old)
  const d = (await s.doctor()).get("unit:nagi-shell")
  assert.equal(d.status, "warn")
  assert.match(d.fix, /cp .*default\/systemd\/nagi-shell\.service.*daemon-reload && nagi shell restart/)
  s.forget()
  assert.equal((await s.install()).status, 0)
  assert.equal(readFileSync(unit, "utf8"), repoUnit)
  const bak = readdirSync(dir).find(f => /^nagi-shell\.service\.bak-\d{8}$/.test(f))
  assert.equal(readFileSync(join(dir, bak), "utf8"), old)
  assert.ok(s.calls().includes("systemctl --user daemon-reload"))
  assert.equal((await s.doctor()).get("unit:nagi-shell").status, "ok")
})

test("the default dock pins only what packages.txt installs or nagi apps setup suggests", () => {
  const packages = readFileSync(join(repo, "packages.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim()).filter(Boolean)
  const { apps } = JSON.parse(readFileSync(join(repo, "default/nagi/apps.json"), "utf8"))
  for (const id of JSON.parse(readFileSync(join(repo, "default/nagi/dock.json"), "utf8")).pinned)
    assert.ok(apps.some(a => a.desktop === id + ".desktop" && a.suggested && (!a.required || packages.includes(a.package))), id + " is pinned: it is a suggested app of apps.json")
})

test("CachyOS's welcome: off on the first installation only, and only while it is /etc/skel's", async t => {
  const SKEL = "[Desktop Entry]\nName=CachyOS Hello\nExec=/usr/bin/cachyos-hello\n", file = "autostart/cachyos-hello.desktop"
  const at = s => join(s.config, file)
  const there = s => { try { return lstatSync(at(s)) } catch { return null } }
  const make = own => {
    const s = setup(t), skel = join(s.sys, "etc/skel/.config", file)
    for (const f of [skel, at(s)]) mkdirSync(dirname(f), { recursive: true })
    writeFileSync(skel, SKEL)
    own?.(at(s), s)
    return s
  }
  const details = async s => (await s.install(["--dry-run"])).stdout
  const line = /~\/\.config\/autostart\/cachyos-hello\.desktop \(removed; the app stays\)/

  const s = make(f => writeFileSync(f, SKEL))
  assert.match(await details(s), line)
  assert.ok(there(s), "--dry-run")
  const r = await s.install()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(there(s), null)
  assert.match(s.log(), /run: 'rm' '-f' '--' '\S+\/autostart\/cachyos-hello\.desktop'/)
  assert.doesNotMatch(s.log(), /parse error/)
  assert.equal(s.read("etc/skel/.config/" + file), SKEL)
  // there again, the same file: a second installation and an update leave it
  writeFileSync(at(s), SKEL)
  assert.doesNotMatch(await details(s), line)
  assert.equal((await s.install()).status, 0)
  assert.ok(there(s), "a second installation")
  const before = join(s.dir, "before")
  mkdirSync(before)
  for (const f of ["install.sh", "VERSION", "packages.txt", "packages-aur.txt", "default"]) cpSync(join(repo, f), join(before, f), { recursive: true })
  const update = await s.install(["--update=" + before])
  assert.equal(update.status, 0, update.stdout + update.stderr)
  assert.ok(there(s), "an update")

  // changed, a link (the app's own switch), not there
  const changed = make(f => writeFileSync(f, SKEL + "Hidden=true\n"))
  const link = make((f, w) => symlinkSync(join(w.sys, "etc/skel/.config", file), f))
  const none = make()
  await Promise.all([changed, link, none].map(async w => {
    assert.doesNotMatch(await details(w), line)
    assert.equal((await w.install()).status, 0)
  }))
  assert.equal(readFileSync(at(changed), "utf8"), SKEL + "Hidden=true\n")
  assert.ok(there(link).isSymbolicLink())
  assert.equal(there(none), null)
})
})
