// nagi apps setup | list (bin/nagi-apps.mjs): the screens, what they lead to, the dock.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { ALL, G, KEEP, SUGGESTED, apps, changing, files, go, id, nagi, setup, types } from "./apps-world.mjs"
import { terminal } from "../terminal.mjs"

// the options a screen shows
const rows = text => text.split("\n").map(l => /^ {4}[› ] (?:\[.\] )?(\S.*?)(?: {2}|$)/.exec(l)?.[1]).filter(Boolean)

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

test("nothing installed: the suggested ones, one question, one transaction, the defaults and the dock", async t => {
  const s = setup(t)
  const r = await go(s, [...SUGGESTED, "yes"])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(s.calls().filter(c => /^sudo/.test(c)), ["sudo -v",
    "sudo pacman -S --needed --noconfirm -- ghostty chromium nautilus gnome-text-editor loupe papers showtime decibels"])
  assert.deepEqual(s.calls().filter(c => /^(fzf|gum)/.test(c)), [])
  const m = s.read().mime
  assert.equal(m.browser, "chromium.desktop")
  for (const [mime, name] of [["inode/directory", "Nautilus"], ["text/plain", "GNOME Text Editor"], ["application/json", "GNOME Text Editor"], ["image/svg+xml", "Loupe"],
    ["application/pdf", "Papers"], ["video/x-matroska", "Showtime"], ["audio/flac", "Decibels"]]) assert.equal(m.defaults[mime], id(name), mime)
  assert.equal(JSON.parse(readFileSync(join(s.config, "nagi/settings.json"), "utf8")).apps.terminal, G)
  assert.match(r.seen.at(-1), /\n {2}✓ Terminal {6}Ghostty {13}\+ install · new default\n {2}✓ Browser {7}Chromium {12}\+ install · new default\n/)
  assert.match(r.seen.at(-1), /\n {2}8 packages(, [\d.]+ MiB)? · 8 new defaults\n/)
  // the same lines at the end, under the title
  assert.match(r.stdout, /^\n {2}凪 {2}Setup › Default apps\n\n[\s\S]*\n {2}─+\n\n[\s\S]*▀████████▀\n\n {2}✓ Done\.\n\n {2}✓ Terminal {6}Ghostty {13}installed · new default\n[\s\S]*\n {2}✓ Video {9}Showtime {12}installed · new default\n/)
  // the shipped dock has these three already: nothing written
  assert.ok(!existsSync(join(s.config, "nagi/dock.json")))
  // the position; no "None" for a browser when there is none, "None" for the others
  assert.match(r.seen[1], /▀████████▀\n\n {2}Setup › Default apps +2 of 8\n/)
  assert.deepEqual(rows(r.seen[1]), ["Chromium", "Firefox", "Zen", "Brave"])
  assert.deepEqual(rows(r.seen[2]), ["Nautilus", "Thunar", "Dolphin", "Strata", "None"])
  assert.match(r.seen[2], / Strata +Keyboard first, with columns +AUR\n/)
  assert.match(r.seen[2], /› Nautilus .* suggested\n/)
  assert.deepEqual(readdirSync(s.data + "/applications").length, 8)
})

test("everything kept: no question at the end, no file changes", async t => {
  const s = setup(t, { installed: ["Ghostty", "Zen", "Chromium", "Nautilus", "Zed", "Loupe", "Papers", "Showtime", "Decibels"], browser: "Zen", defaults: ALL })
  const before = files(s.home)
  const r = await go(s, [[G], ...KEEP])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /Nothing to change\./)
  assert.deepEqual(files(s.home), before)
  assert.deepEqual(s.calls().filter(changing), [])
  // the app in use is in the list, with the cursor; no "None", which would change nothing either
  assert.deepEqual(rows(r.seen[1]), ["Chromium", "Firefox", "Zen", "Brave"])
  assert.match(r.seen[1], / {4}› Zen .* in use\n/)
  assert.match(r.seen[1], / Chromium .* installed\n/)
  assert.ok(!r.seen.join("").includes("suggested"))
  // a key closed it: its window doesn't ask for another
  assert.equal((await go(s, [[G], ...KEEP], { extra: { NAGI_HELD: "1" } })).status, 130)
})

test("None everywhere changes nothing", async t => {
  const s = setup(t, { installed: ["Ghostty", "Firefox"] })
  const r = await go(s, [[G], "none", "none", "none", "none", "none", "none", "none"])
  assert.match(r.stdout, /Nothing to change/)
  assert.deepEqual(s.calls().filter(changing), [])
})

test("back: the choices are still there, and can change; Back at the summary too", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const none = ["none", "none", "none"]
  const r = await go(s, [[G], "keep", id("Thunar"), "back", "back", id("Brave"), id("Thunar"), "none", "none", ...none, "no", id("Decibels"), "yes"])
  assert.equal(r.status, 0, r.all)
  // files again: at Thunar; browser again: at the one in use
  assert.match(r.seen[3], /4 of 8/)
  assert.match(r.seen[4], /› Thunar/)
  assert.match(r.seen[5], /› Chromium .* in use/)
  assert.equal(s.read().mime.browser, "brave-browser.desktop")
  assert.ok(s.calls().includes("sudo pacman -S --needed --noconfirm -- brave-bin thunar decibels gvfs"))
  assert.match(r.seen.at(-1), /Thunar +\+ install · new default · with gvfs\n/)
  assert.deepEqual(s.dock(), ["com.mitchellh.ghostty", "brave-browser", "thunar"])
})

test("cancelled in every screen and at the summary: 130, nothing done", async t => {
  const s = setup(t)
  const before = files(s.home)
  for (let n = 0; n <= SUGGESTED.length; n++) {
    const r = await go(s, [...SUGGESTED.slice(0, n), "cancel"])
    assert.equal(r.status, 130, n + r.all)
    assert.equal(r.stdout, "Cancelled.\n")
  }
  // Esc on the first screen cancels as well, where the others go back
  assert.equal((await go(s, ["back"])).status, 130)
  assert.deepEqual(s.calls().filter(changing), [])
  assert.deepEqual(files(s.home), before)
})

test("one that fails stops nobody, and its type keeps the default it had", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Zed"], browser: "Chromium", defaults: { editor: "Zed" },
    edit: (st, db) => { db.sync.find(p => p.name === "gnome-text-editor").fails = "error: failed to commit transaction (conflicting files)" } })
  const r = await go(s, [[G], "keep", "none", id("GNOME Text Editor"), "none", "none", id("Showtime"), id("Decibels"), "yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /\n {2}✓ Video +Showtime +installed · new default\n/)
  assert.match(r.stdout, /\n {2}– Images +None\n/)
  assert.match(r.seen.at(-1), /\n {2}– Images +None\n/)
  assert.match(r.stdout, /\n {2}✗ Text Editor {3}GNOME Text Editor {3}conflict: .*(· |\n +)Zed stays the default\n/)
  assert.match(r.stdout, /\n {2}Try again: nagi apps setup\n {2}Log: .*install\.log\n$/)
  assert.equal(s.read().mime.defaults["text/plain"], id("Zed"))
  assert.equal(s.read().mime.defaults["video/mp4"], id("Showtime"))
  assert.equal(s.calls().filter(c => c === "sudo -v").length, 1)
})

test("the wrong password: nothing at all is changed", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Firefox"], browser: "Chromium", edit: st => { st.sudoDenied = true } })
  const r = await go(s, [[G], id("Firefox"), "none", "none", "none", "none", "none", id("Decibels"), "yes"])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /sudo said no: nothing was changed/)
  assert.equal(s.read().mime.browser, "chromium.desktop")
})

test("another terminal as the default; one Nagi doesn't list stays when kept", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const none = ["none", "none", "none", "none", "none", "none"]
  const r = await go(s, [[id("Foot"), id("Kitty")], id("Foot"), "keep", ...none, "yes"])
  assert.equal(r.status, 0, r.all)
  assert.ok(s.calls().includes("sudo pacman -S --needed --noconfirm -- foot kitty"))
  assert.equal(JSON.parse(readFileSync(join(s.config, "nagi/settings.json"), "utf8")).apps.terminal, "foot.desktop")
  assert.deepEqual(s.dock(), ["foot", "chromium"])

  writeFileSync(join(s.data, "applications/wez.desktop"), "[Desktop Entry]\nType=Application\nName=WezTerm\nExec=wez\nCategories=TerminalEmulator;\n")
  s.run(["default-app", "set", "terminal", "wez.desktop"])
  const again = await go(s, [[G], "WezTerm", "keep", ...none])
  assert.match(again.stdout, /Nothing to change/)
  // after Nagi's own
  assert.deepEqual(rows(again.seen[0]).slice(-1), ["WezTerm"])
  assert.match(again.seen[1], /■ Terminal +WezTerm, Ghostty, Foot, Kitty\n +Which one opens by default\?\n\n[\s\S]* {4}› WezTerm .* in use\n/)
})

test("the dock: a changed one is left alone; the one setup made follows a later change", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  const file = join(s.config, "nagi/dock.json")
  const rest = ["none", "none", "none", "none", "none", "yes"]
  mkdirSync(join(s.config, "nagi"), { recursive: true })
  writeFileSync(file, JSON.stringify({ autohide: "off", pinned: ["com.mitchellh.ghostty", "chromium", "org.gnome.Nautilus"] }))
  await go(s, [[G], "keep", id("Thunar"), ...rest])
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { autohide: "off", pinned: ["com.mitchellh.ghostty", "chromium", "thunar"] })
  await go(s, [[G], id("Brave"), "keep", ...rest])
  assert.deepEqual(s.dock(), ["com.mitchellh.ghostty", "brave-browser", "thunar"])
  writeFileSync(file, JSON.stringify({ pinned: ["thunar"] }))
  await go(s, [[G], id("Chromium"), "keep", ...rest])
  assert.deepEqual(s.dock(), ["thunar"])
})

test("a default whose app is gone is none; the list says what is installed and the default", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Papers"], browser: "Firefox", defaults: { pdf: "Papers", video: "Showtime" } })
  const l = s.json()
  assert.deepEqual([l.browser.default, l.video.default, l.pdf.default.name], [null, null, "Papers"])
  assert.equal(l.browser.apps.find(a => a.name === "Chromium").installed, true)
  // in a pipe: only letters
  const text = s.run(["apps", "list"]).stdout, all = s.run(["apps", "list", "--all"]).stdout
  assert.match(text, /^ {2}Default apps\n\n {16}In use {14}Also installed\n {2}Terminal {6}Ghostty\n {2}Browser {7}none {16}Chromium\n/)
  assert.match(all, /\n {2}PDF\n {4}Papers +papers +in use\n/)
  assert.match(all, /\n {4}Strata +strata-bin +AUR\n/)
  assert.match(all, /\n {4}Showtime +showtime +suggested\n/)
  assert.match(text + all, /^[\x20-\x7e\n]*$/)
  assert.deepEqual(s.calls().filter(changing), [])
  assert.equal(s.run(["apps", "x"]).status, 1)
  // it only asks in a terminal
  assert.match(s.run(["apps", "setup"]).stderr, /asks in a terminal/)
})

// apps that are not in apps.json: [id, name, what it opens, its Comment]
const others = (s, list) => { for (const [id, name, mime, comment] of list) writeFileSync(join(s.data, "applications", id + ".desktop"),
  "[Desktop Entry]\nType=Application\nName=" + name + "\nExec=sh\nMimeType=" + mime + ";\n" + (comment ? "Comment=" + comment + "\nComment[pt_BR]=outro\n" : "")) }
const VLC = ["vlc", "VLC", "video/mp4;audio/mpeg", "Plays everything"]

test("an installed app that isn't in the list: after the list's, with its Comment, chosen like any other", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium", "Showtime"], browser: "Chromium", defaults: { video: "Showtime" } })
  others(s, [VLC, ["mpv", "mpv", "video/mp4"], ["notes", "Notes", "text/x-other"]])
  const before = s.json()
  assert.deepEqual(before.video.apps.filter(a => !a.listed).map(a => [a.name, a.package, a.source, a.installed, a.default]), [["mpv", null, null, true, false], ["VLC", null, null, true, false]])
  assert.ok(before.video.apps.find(a => a.name === "Showtime").listed)
  // the same apps as `nagi default-app list`
  const same = JSON.parse(s.run(["default-app", "list", "video", "--json"]).stdout).map(a => a.value).sort()
  assert.deepEqual(before.video.apps.filter(a => a.installed).map(a => a.desktop).sort(), same)
  assert.ok(!before.editor.apps.some(a => a.name === "Notes"))
  assert.match(s.run(["apps", "list"]).stdout, /\n {2}Video +Showtime +mpv, VLC\n/)
  assert.match(s.run(["apps", "list", "--all"]).stdout, /\n {4}VLC +installed, not in Nagi's list\n/)

  const r = await go(s, [[G], "keep", "none", "none", "none", "none", "VLC", "none", "yes"])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(rows(r.seen[6]).slice(-2), ["mpv", "VLC"])
  assert.match(r.seen[6], / VLC +Plays everything +installed\n/)
  assert.match(r.seen.at(-1), /Video +VLC +new default\n/)
  assert.deepEqual(s.calls().filter(c => /^(sudo|yay -S)/.test(c)), [])
  assert.equal(s.read().mime.defaults["video/mp4"], "vlc.desktop")
  // in use now: the cursor is there, and no "None"
  const again = await go(s, [[G], "keep", "none", "none", "none", "none", "keep", "none"])
  assert.match(again.seen[6], / {4}› VLC +Plays everything +in use\n/)
  assert.ok(!rows(again.seen[6]).includes("None"))
  assert.match(s.run(["apps", "list", "--all"]).stdout, /\n {4}VLC +in use, not in Nagi's list\n/)
})

test("a Chromium browser that isn't in the list runs web apps: Chromium is not offered with it", async t => {
  const s = setup(t, { installed: ["Ghostty", "Firefox"], browser: "Firefox" })
  others(s, [["vivaldi-stable", "Vivaldi", "x-scheme-handler/https"], ["plain", "Plain", "x-scheme-handler/https"]])
  const r = await go(s, [[G], "Vivaldi", "cancel"])
  assert.match(r.seen[2], /3 of 8/)
  assert.match((await go(s, [[G], "Plain", "cancel"])).seen[2], /Plain isn't one/)
})

test("many of them in a low window: they scroll; the list cuts with +N", async t => {
  const s = setup(t, { installed: ["Ghostty", "Chromium"], browser: "Chromium" })
  others(s, Array.from({ length: 30 }, (_, i) => ["player" + i, "Player number " + i, "video/mp4", "A long line of what it does that never fits in a window as narrow as this one is"]))
  const r = await go(s, [[G], "keep", "none", "none", "none", "none", "cancel"], { rows: 12, columns: 70 })
  assert.match(r.seen[6], /\d+-\d+ of \d+\n/)
  assert.ok(r.seen[6].split("\n").every(l => l.length <= 70))
  const m = terminal(t, [nagi, "apps", "list"], { env: s.env, rows: 40, columns: 90 })
  await m.ended()
  assert.match(m.screen.text, /Video +none +Player number 0, .*\n +Player.*, \+\d\d\n {2}Music/)
  // in a pipe, all of them
  assert.match(s.run(["apps", "list"]).stdout, /Player number 9\n/)
})
