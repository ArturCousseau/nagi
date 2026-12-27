// nagi apps setup | list (bin/nagi-apps.mjs): the screens, what they lead to, the dock.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { ALL, G, KEEP, SUGGESTED, apps, changing, files, go, id, setup, types } from "./apps-world.mjs"

test("the list: each type has one suggested app, each name, id and role is good", () => {
  assert.deepEqual(types.map(t => t.id), ["terminal", "browser", "files", "editor", "image", "pdf", "video", "audio"])
  for (const t of types) assert.equal(apps.filter(a => a.type === t.id && a.suggested).length, 1, t.id)
  assert.deepEqual(apps.filter(a => a.required).map(a => a.name), ["Ghostty"])
  for (const a of apps) {
    assert.ok(a.desktop.endsWith(".desktop") && a.package && ["repos", "aur"].includes(a.source) && a.about.length <= 44, a.name)
    assert.deepEqual(a.roles, [a.type])
  }
  assert.equal(new Set(apps.map(a => a.desktop)).size, apps.length)
})

test("nothing installed: the suggested ones, one question, one transaction, the defaults and the dock", t => {
  const s = setup(t)
  const r = go(s, [...SUGGESTED, "yes"])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(s.calls().filter(c => /^sudo/.test(c)), ["sudo -v",
    "sudo pacman -S --needed --noconfirm -- ghostty chromium nautilus gnome-text-editor loupe papers showtime decibels"])
  assert.equal(s.calls().filter(c => c.startsWith("gum")).length, 1)
  const m = s.read().mime
  assert.equal(m.browser, "chromium.desktop")
  for (const [mime, name] of [["inode/directory", "Nautilus"], ["text/plain", "GNOME Text Editor"], ["application/json", "GNOME Text Editor"], ["image/svg+xml", "Loupe"],
    ["application/pdf", "Papers"], ["video/x-matroska", "Showtime"], ["audio/flac", "Decibels"]]) assert.equal(m.defaults[mime], id(name), mime)
  assert.equal(JSON.parse(readFileSync(join(s.config, "nagi/settings.json"), "utf8")).apps.terminal, G)
  assert.match(r.stdout, /凪 {2}Setup › Summary\n\n {2}Installs\n {4}Ghostty +repositories/)
  assert.match(r.stdout, /download [\d.]+ MiB · on disk/)
  assert.match(r.stdout, /Installed \(8\)[\s\S]*Default apps\n[\s\S]*Video +Showtime/)
  // the shipped dock has these three already: nothing written
  assert.ok(!existsSync(join(s.config, "nagi/dock.json")))
  // the position, no "None" for a browser when there is none, "None" for the others
  const titles = s.log().filter(c => c.tool === "fzf" && c.args).map(c => c.args.find(a => a.startsWith("--bind=start")).replaceAll("\\", ""))
  assert.match(titles[1], /凪 {2}Setup › Browser {3}2 of 8/)
  const ids = s.offered().map(o => o.map(l => l[0]))
  assert.deepEqual(ids[1], ["chromium.desktop", "firefox.desktop", "zen.desktop", "brave-browser.desktop"])
  assert.equal(ids[2].at(-1), "none")
  assert.match(s.offered()[2].find(l => l[1] === "Strata")[2], /^Strata +AUR +Keyboard/)
  assert.deepEqual(readdirSync(s.data + "/applications").length, 8)
})

test("everything kept: no question at the end, no file changes", t => {
  const s = setup(t, { installed: ["Ghostty", "Zen", "Chromium", "Nautilus", "Zed", "Loupe", "Papers", "Showtime", "Decibels"], browser: "Zen", defaults: ALL })
  const before = files(s.home)
  const r = go(s, [[G], ...KEEP])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /Nothing to change\./)
  assert.deepEqual(files(s.home), before)
  assert.deepEqual(s.calls().filter(changing), [])
  const [, browser] = s.offered()
  assert.deepEqual(browser.map(l => l[1]), ["Keep current (Zen)", "Chromium", "Firefox", "Brave", "None"])
  assert.match(browser[1][2], /installed/)
  // it starts at the app in use
  assert.ok(s.log().filter(c => c.tool === "fzf" && c.args)[1].args.includes("--bind=load:pos(1)"))
})

test("None everywhere changes nothing", t => {
  const s = setup(t, { installed: ["Ghostty", "Firefox"], browser: "Firefox" })
  const r = go(s, [[G], "none", "none", "none", "none", "none", "none", "none"])
  assert.match(r.stdout, /Nothing to change/)
  assert.deepEqual(s.calls().filter(changing), [])
})

test("back: the choices are still there, and can change; Back at the summary too", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const none = ["none", "none", "none"]
  const r = go(s, [[G], "keep", id("Thunar"), "back", "back", id("Brave"), id("Thunar"), "none", "none", ...none, "no", id("Decibels"), "yes"])
  assert.equal(r.status, 0, r.all)
  const starts = s.log().filter(c => c.tool === "fzf" && c.args).map(c => c.args.find(a => a.startsWith("--bind=load:")))
  // files again: at Thunar; browser again: at "keep"
  assert.deepEqual([starts[4], starts[5]], ["--bind=load:pos(2)", "--bind=load:pos(1)"])
  assert.equal(s.read().mime.browser, "brave-browser.desktop")
  assert.ok(s.calls().includes("sudo pacman -S --needed --noconfirm -- brave-bin thunar decibels gvfs"))
  assert.match(r.stdout, /gvfs +repositories +needed by it/)
  assert.deepEqual(s.dock(), ["com.mitchellh.ghostty", "brave-browser", "thunar"])
})

test("cancelled in every screen and at the summary: 130, nothing done", t => {
  const s = setup(t)
  const before = files(s.home)
  for (let n = 0; n <= SUGGESTED.length; n++) {
    const r = go(s, [...SUGGESTED.slice(0, n), "cancel"])
    assert.equal(r.status, 130, n + r.all)
    assert.match(r.stdout, /Cancelled\.\n$/)
  }
  // Esc on the first screen cancels as well, where the others go back
  assert.equal(go(s, ["back"]).status, 130)
  assert.deepEqual(s.calls().filter(changing), [])
  assert.deepEqual(files(s.home), before)
})

test("one that fails stops nobody, and its type keeps the default it had", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Zed"], browser: "Chromium", defaults: { editor: "Zed" },
    edit: (st, db) => { db.sync.find(p => p.name === "gnome-text-editor").fails = "error: failed to commit transaction (conflicting files)" } })
  const r = go(s, [[G], "keep", "none", id("GNOME Text Editor"), "none", "none", id("Showtime"), id("Decibels"), "yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /Installed \(2\)\n {4}showtime decibels/)
  assert.match(r.stdout, /Failed \(1\)\n {4}gnome-text-editor: conflict[\s\S]*Try again: nagi apps setup\n/)
  assert.match(r.stdout, /Not the default\n {4}Text Editor +GNOME Text Editor is not installed; Zed stays/)
  assert.equal(s.read().mime.defaults["text/plain"], id("Zed"))
  assert.equal(s.read().mime.defaults["video/mp4"], id("Showtime"))
  assert.equal(s.calls().filter(c => c === "sudo -v").length, 1)
})

test("the wrong password: nothing at all is changed", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Firefox"], browser: "Chromium", edit: st => { st.sudoDenied = true } })
  const r = go(s, [[G], id("Firefox"), "none", "none", "none", "none", "none", id("Decibels"), "yes"])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /sudo said no: nothing was changed/)
  assert.equal(s.read().mime.browser, "chromium.desktop")
})

test("another terminal as the default; one Nagi doesn't list stays when kept", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const none = ["none", "none", "none", "none", "none", "none"]
  const r = go(s, [[id("Foot"), id("Kitty")], id("Foot"), "keep", ...none, "yes"])
  assert.equal(r.status, 0, r.all)
  assert.ok(s.calls().includes("sudo pacman -S --needed --noconfirm -- foot kitty"))
  assert.equal(JSON.parse(readFileSync(join(s.config, "nagi/settings.json"), "utf8")).apps.terminal, "foot.desktop")
  assert.deepEqual(s.dock(), ["foot", "chromium"])

  writeFileSync(join(s.data, "applications/wez.desktop"), "[Desktop Entry]\nType=Application\nName=WezTerm\nExec=wez\nCategories=TerminalEmulator;\n")
  s.run(["default-app", "set", "terminal", "wez.desktop"])
  const again = go(s, [[G], "wez.desktop", "keep", ...none])
  assert.match(again.stdout, /Nothing to change/)
})

test("the dock: a changed one is left alone; the one setup made follows a later change", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const file = join(s.config, "nagi/dock.json")
  const rest = ["none", "none", "none", "none", "none", "yes"]
  mkdirSync(join(s.config, "nagi"), { recursive: true })
  writeFileSync(file, JSON.stringify({ autohide: "off", pinned: ["com.mitchellh.ghostty", "chromium", "org.gnome.Nautilus"] }))
  go(s, [[G], "keep", id("Thunar"), ...rest])
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { autohide: "off", pinned: ["com.mitchellh.ghostty", "chromium", "thunar"] })
  go(s, [[G], id("Brave"), "keep", ...rest])
  assert.deepEqual(s.dock(), ["com.mitchellh.ghostty", "brave-browser", "thunar"])
  writeFileSync(file, JSON.stringify({ pinned: ["thunar"] }))
  go(s, [[G], id("Chromium"), "keep", ...rest])
  assert.deepEqual(s.dock(), ["thunar"])
})

test("a default whose app is gone is none; the list says what is installed and the default", t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Papers"], browser: "Firefox", defaults: { pdf: "Papers", video: "Showtime" } })
  const l = s.json()
  assert.deepEqual([l.browser.default, l.video.default, l.pdf.default.name], [null, null, "Papers"])
  assert.equal(l.browser.apps.find(a => a.name === "Chromium").installed, true)
  assert.match(s.run(["apps", "list"]).stdout, /PDF {2}Papers\n {2}Papers +papers +repositories +default\n/)
  assert.deepEqual(s.calls().filter(changing), [])
  assert.equal(s.run(["apps", "x"]).status, 1)
  // it only asks in a terminal
  assert.match(s.run(["apps", "setup"], [], { NAGI_FAKE_ANSWERS: "" }).stderr, /asks in a terminal/)
})
