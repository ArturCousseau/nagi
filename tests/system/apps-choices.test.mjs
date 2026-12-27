// nagi apps setup, choice by choice: web apps, the AUR, the editors; what may be removed; the Open and
// Save dialogs (nagi default-app set files).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { G, apps, files, go, id, setup } from "./apps-world.mjs"

test("Firefox: Chromium only for web apps, or not; not asked when there is one", t => {
  const rest = ["none", "none", "none", "none", "none", "none", "yes"]
  const both = setup(t, { installed: ["Ghostty"] })
  const r = go(both, [[G], id("Firefox"), "yes", ...rest])
  assert.match(r.stdout, /Chromium +repositories +only for web apps/)
  assert.ok(both.calls().includes("sudo pacman -S --needed --noconfirm -- firefox chromium"))
  assert.equal(both.read().mime.browser, "firefox.desktop")
  assert.match(both.log().filter(c => c.tool === "fzf" && c.args)[2].args.find(a => a.startsWith("--header=")), /Web apps need .*Firefox isn't one/)

  const alone = setup(t, { installed: ["Ghostty"] })
  go(alone, [[G], id("Firefox"), "no", ...rest])
  assert.ok(alone.calls().includes("sudo pacman -S --needed --noconfirm -- firefox"))

  const has = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  assert.equal(go(has, [[G], id("Firefox"), ...rest]).status, 0)
  // changed to a Chromium after going back: it is not installed for nothing
  const back = setup(t, { installed: ["Ghostty"] })
  go(back, [[G], id("Firefox"), "yes", "back", "back", id("Brave"), ...rest])
  assert.ok(back.calls().includes("sudo pacman -S --needed --noconfirm -- brave-bin"))
})

test("the AUR: Strata is built; with no helper it is there, with the reason, and can't be chosen", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const rest = ["none", "none", "none", "none", "none"]
  assert.equal(go(s, [[G], "keep", id("Strata"), ...rest, "yes"]).status, 0)
  assert.ok(s.calls().some(c => /^yay -S --noconfirm .*aur\/strata-bin$/.test(c)))

  const no = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium", helper: false })
  assert.match(no.json().files.apps.find(a => a.name === "Strata").unavailable, /needs yay or paru/)
  const r = go(no, [[G], "keep", id("Strata"), "none", ...rest])
  assert.match(r.stdout, /Nothing to change/, r.all)
  assert.match(no.offered()[2].find(l => l[1] === "Strata")[2], /AUR +unavailable +Can't be installed here/)
  assert.match(no.log().filter(c => c.tool === "fzf" && c.args)[3].args.find(a => a.startsWith("--header=")), /Strata: from the AUR, which needs yay or paru: nagi install package yay/)
  // a package the repositories don't have, with an AUR one: taken from there
  const arch = setup(t, { edit: (st, db) => { db.aur.push(db.sync.find(p => p.name === "zen-browser-bin")); db.sync = db.sync.filter(p => p.name !== "zen-browser-bin") } })
  assert.equal(arch.json().browser.apps.find(a => a.name === "Zen").source, "aur")
})

test("the editors: every text type, also the ones the app doesn't list; Neovim brings its terminal helper", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const pick = name => go(s, [[G], "keep", "none", id(name), "none", "none", "none", "none", "yes"])
  assert.equal(pick("VS Code").status, 0)
  for (const m of ["text/plain", "application/json", "text/x-python"]) assert.equal(s.read().mime.defaults[m], id("VS Code"))
  pick("Neovim")
  assert.ok(s.calls().includes("sudo pacman -S --needed --noconfirm -- neovim xdg-terminal-exec"))
})

test("remove: Chromium and Nautilus may go; Ghostty not, nor the last browser", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Firefox", "Nautilus"], browser: "Chromium" })
  s.change((st, db) => { db.installed.ghostty.explicit = true })
  const out = s.run(["remove", "package", "nautilus", "chromium", "ghostty"], ["yes"])
  assert.match(out.stdout, /ghostty: Nagi needs it/)
  assert.ok(s.calls().includes("sudo pacman -Rns --noconfirm -- nautilus chromium"), out.all)
  const last = s.run(["remove", "package", "firefox"])
  assert.equal(last.status, 1)
  assert.match(last.stdout, /firefox: it is the last web browser installed: choose another one first \(nagi apps setup\)/)
  const app = s.run(["remove", "app", "firefox"], [], { XDG_DATA_DIRS: s.data })
  assert.match(app.stdout, /last web browser/)

  // both at once: one stays
  const two = setup(t, { installed: ["Ghostty", "Chromium", "Firefox"], browser: "Chromium" })
  const r = two.run(["remove", "package", "chromium", "firefox"], ["yes"])
  assert.equal(r.status, 1)
  assert.ok(two.calls().includes("sudo pacman -Rns --noconfirm -- chromium"), r.all)
  assert.match(r.stdout, /firefox: it is the last web browser/)
  // one that is no package counts; its leftover file doesn't
  const hand = join(two.data, "applications/mine.desktop")
  writeFileSync(hand, "[Desktop Entry]\nType=Application\nName=Mine\nExec=/nowhere/browser\nMimeType=x-scheme-handler/http;\n")
  assert.equal(two.run(["remove", "package", "firefox"]).status, 1)
  writeFileSync(hand, readFileSync(hand, "utf8").replace("/nowhere/browser", "sh"))
  assert.equal(two.run(["remove", "package", "firefox"], ["yes"]).status, 0)
})

test("the Open and Save dialogs follow the file manager", t => {
  const s = setup(t, { installed: ["Strata", "Nautilus", "Dolphin"] })
  const conf = join(s.config, "xdg-desktop-portal/hyprland-portals.conf")
  const line = () => readFileSync(conf, "utf8").match(/^org\.freedesktop\.impl\.portal\.FileChooser=(.*)$/m)[1]
  const set = name => s.run(["default-app", "set", "files", id(name)])
  const restarts = () => s.calls().filter(c => c === "systemctl --user try-restart xdg-desktop-portal.service").length
  // GTK's is what there is: no file
  assert.equal(set("Nautilus").stdout, "nagi: files org.gnome.Nautilus.desktop\n")
  assert.ok(!existsSync(conf))
  // Strata's package registers no portal: done here, with its program
  assert.match(set("Strata").stdout, /Open and Save dialogs: Strata's/)
  assert.equal(line(), "strata;gtk")
  assert.match(readFileSync(conf, "utf8"), /^default=hyprland;gtk$/m)
  assert.match(readFileSync(join(s.home, ".local/share/dbus-1/services/org.freedesktop.impl.portal.desktop.strata.service"), "utf8"), /^Exec=\/.*\/sh --portal$/m)
  assert.match(readFileSync(join(s.home, ".local/share/xdg-desktop-portal/portals/strata.portal"), "utf8"), /^DBusName=org\.freedesktop\.impl\.portal\.desktop\.strata$/m)
  assert.equal(restarts(), 1)
  set("Strata")
  assert.equal(restarts(), 1, "nothing to change, nothing restarted")
  // KDE's portal isn't installed: GTK's. Once it is there, KDE's
  set("Dolphin")
  assert.equal(line(), "gtk")
  mkdirSync(join(s.dir, "share/xdg-desktop-portal/portals"), { recursive: true })
  writeFileSync(join(s.dir, "share/xdg-desktop-portal/portals/kde.portal"), "[portal]\n")
  set("Dolphin")
  assert.equal(line(), "kde;gtk")
  // nested never touches the real session's systemd
  const n = s.calls().filter(c => c.startsWith("systemctl")).length
  s.run(["default-app", "set", "files", id("Strata")], [], { NAGI_NESTED: "1" })
  assert.equal(line(), "strata;gtk")
  assert.equal(s.calls().filter(c => c.startsWith("systemctl")).length, n)
  // a choice of the user's own, or a link, is said and left alone
  const own = "[preferred]\ndefault=gtk\norg.freedesktop.impl.portal.FileChooser=termfilechooser\n"
  writeFileSync(conf, own)
  assert.match(set("Nautilus").stderr, /stay as they are: .* is yours. To change them: org\.freedesktop\.impl\.portal\.FileChooser=gtk/)
  assert.equal(readFileSync(conf, "utf8"), own)
  const target = join(s.dir, "linked.conf")
  writeFileSync(target, own.replace("termfilechooser", "gtk")); rmSync(conf); symlinkSync(target, conf)
  assert.match(set("Strata").stderr, /stay as they are/)
  assert.match(readFileSync(target, "utf8"), /=gtk$/m)
})
