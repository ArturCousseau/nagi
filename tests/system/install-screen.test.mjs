// install.sh's screens in a Linux console, 80x25 (a pty): the facts, Details, the steps, the end, the
// password, Ctrl+C, the colors and the font. The system is the fake one (tests/install-world.mjs).
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { CARD, changing, exe, repo, setup } from "../install-world.mjs"

const install = join(repo, "install.sh")
const LOGO = readFileSync(join(repo, "branding/logo.txt"), "utf8").trimEnd().split("\n")
// what the console's font has (docs/agents/install.md): ASCII, the dot, the blocks
const plain = x => assert.deepEqual([...x.raw.matchAll(/[^\x00-\x7e·█▀▄■]/g)].map(m => m[0]), [])
const fits = x => assert.ok(x.screen.lines.every(l => l.length <= x.screen.columns), x.screen.text)
// the whole logo, from one column, its dot red and nothing else of it
const logo = screen => {
  const top = screen.lines.findIndex(l => l.trim() === "████"), at = top < 0 ? -1 : screen.line(top).length - 40
  if (top < 0 || !LOGO.every((l, i) => screen.line(top + i) === " ".repeat(at) + l)) return false
  assert.equal(screen.styleOf(top, "████"), screen.palette || !process.env.NO_COLOR ? "31" : "")
  assert.equal(screen.styleOf(top + 2, "████"), "")
  return { top, at }
}
const open = async (s, o) => {
  const x = s.screen([install], o)
  await x.until(() => /Cancel\n/.test(x.screen.text), "the first page")
  await x.still()
  return x
}
const at = (x, re, limit = 60000) => x.until(() => re.test(x.screen.text), String(re), limit)
const chosen = (x, name) => x.until(() => x.screen.button === name, name + " chosen")
// the terminal is given back as it was, its colors too
const restored = (x, end) => { assert.ok(end.restored); assert.equal(x.screen.palette ?? null, null, "the console's own colors"); assert.ok(x.screen.cursor && x.screen.wrap) }
// the process that keeps the password ends with the installer
const nothingLeft = s => {
  const left = spawnSync("sh", ["-c", `grep -lz "HOME=${s.home}" /proc/[0-9]*/environ 2>/dev/null`], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean)
    .map(f => { try { return readFileSync(f.replace("environ", "cmdline"), "utf8").replaceAll("\0", " ") } catch { return "" } }).filter(Boolean)
  assert.deepEqual(left, [])
}
// every percentage that was drawn, in order
const percents = x => [...x.raw.matchAll(/ (\d+)%/g)].map(m => Number(m[1]))
const honest = x => {
  const p = percents(x)
  assert.ok(p.length > 3, "a bar was drawn")
  assert.ok(p.every((n, i) => !i || n >= p[i - 1]), "never back: " + p)
  assert.ok(Math.max(...p) < 100, "100 is the end's: " + p)
  return p
}

suite("screens", { concurrency: 6 }, () => {
test("the whole way: facts, Details, the password once, the steps, Restart now", async t => {
  const s = setup(t, { yay: false, cards: [CARD.nvidia], keyboard: "KEYMAP=br-abnt2\n", state: { sudoAsks: true, slowMs: 20, brings: ["one", "two"] } })
  const x = await open(s)
  assert.match(x.screen.text, /Let's turn this CachyOS into Nagi\.\n\n +System +CachyOS, Btrfs \+ Limine +ok\n +Graphics +NVIDIA RTX 3060 Ti, driver in use +ok\n +Network +connected +ok\n +Space +\d+ GB free +ok/)
  assert.match(x.screen.text, /\n +\d+ packages, a snapshot first, one password\.\n\n +Install +Details +Cancel\n\n +left\/right move · enter choose · esc cancel\n/)
  await chosen(x, "Install")
  assert.deepEqual(logo(x.screen), { top: 1, at: 10 })
  // everything from the logo's column
  for (const l of ["Let's", "System", "Space", "left/right"]) assert.match(x.screen.text, new RegExp("^ {10}" + l, "m"))
  assert.deepEqual([x.screen.palette[0], x.screen.palette[1], x.screen.palette[7]], ["16161e", "db4b4b", "c0caf5"])
  fits(x)
  // Details: the whole plan, every package, file and service, a page at a time
  await x.press("right", "enter")
  await at(x, /Details\n[\s\S]*scroll/)
  let seen = x.screen.text
  const place = () => /(\d+)-(\d+) of (\d+)/.exec(x.screen.text) || [0, 0, 0, 1]
  while (place()[2] !== place()[3]) {
    const was = place()[2]
    x.send(" ")
    await x.until(() => place()[2] !== was && place()[1], "the next page")
    seen += x.screen.text; fits(x)
  }
  for (const re of [/Will do\n +install \d+ packages, \d from the AUR\n +update the system/, /hyprland +/, /hyprmoncfg-bin/, /\/etc\/pam\.d\/nagi-lock/, /\/etc\/greetd\/config\.toml/, /greetd\.service/, /nagi-shell\.service/]) assert.match(seen, re)
  await x.press("esc")
  await chosen(x, "Details")
  assert.deepEqual(s.calls().filter(changing), [])
  await x.press("left")
  await chosen(x, "Install")
  await x.press("enter")
  await at(x, /■ +Packages +\S+, \d+ of \d+ .*\ds/)
  assert.match(x.screen.text, /Installing Nagi\.\.\.\n\n +■+ +\d+%\n\n +ok Snapshot .*\n +■ +Packages .*\n +Next +Graphics, AUR, 5 more\n\n +Tip: [A-Z+ ]+ .*\n\n +l show the log · ctrl\+c stop/)
  assert.deepEqual(logo(x.screen), { top: 1, at: 10 })
  fits(x)
  // the log as it grows, and back
  await x.press("l")
  await at(x, /Installing: [\w ]+, \d+%\n[\s\S]*installing [\s\S]*l back/)
  fits(x)
  await x.press("l")
  await at(x, /Installing Nagi/)
  await at(x, /Restart now/)
  await chosen(x, "Restart now")
  assert.match(x.screen.text, /\n +Nagi is installed\. It took \d+(m \d\d)?s\.\n[\s\S]*nagi welcome\n/)
  assert.equal(logo(x.screen).at, 20, "in the middle")
  const p = honest(x)
  assert.ok(new Set(p).size > 8, "it moves with the packages: " + p)
  fits(x); plain(x)
  assert.equal(s.calls().filter(c => /^sudo -v/.test(c)).length, 1)
  assert.ok(!s.state().rebooted)
  await x.press("left", "left", "enter")
  const end = await x.ended()
  assert.equal(end.status, 0, JSON.stringify(end))
  restored(x, end)
  assert.ok(s.state().rebooted)
  assert.ok(s.calls().includes("sudo -k"))
  nothingLeft(s)
})

test("Later, Cancel, Esc, Ctrl+C before it starts", async t => {
  const s = setup(t)
  for (const keys of [["right", "right", "enter"], ["esc"], ["cancel"]]) {
    const x = await open(s)
    x.send(keys.map(k => ({ right: "\x1b[C", enter: "\r", esc: "\x1b", cancel: "\x03" })[k]).join(""))
    const end = await x.ended()
    assert.equal(end.status, 130)
    assert.match(x.screen.text, /Nothing was changed/)
    restored(x, end)
  }
  // ended by somebody else
  const killed = await open(s)
  killed.signal(15)
  restored(killed, await killed.ended())
  assert.deepEqual(s.calls().filter(changing), [])
  assert.ok(!existsSync(s.config))
  const x = await open(s)
  await x.press("enter")
  await at(x, /Restart now/)
  await x.press("right", "enter")
  const end = await x.ended()
  assert.equal(end.status, 0)
  restored(x, end)
  assert.match(x.screen.text, /Nagi is installed/)
  assert.ok(!s.state().rebooted)
})

test("a wrong password changes nothing, and is never in the log", async t => {
  const s = setup(t, { state: { sudoAsks: true, sudoDenied: true } })
  const x = await open(s)
  await x.press("enter")
  const end = await x.ended()
  assert.equal(end.status, 1)
  assert.match(x.screen.text, /Without the password nothing was changed/)
  assert.deepEqual(s.calls().filter(changing), [])
  assert.ok(!existsSync(join(s.home, ".local/state/nagi/install.log")))
  restored(x, end); nothingLeft(s)
})

test("Ctrl+C in the middle of pacman: it ends by itself, and the same command goes on from there", async t => {
  const s = setup(t, { state: { slowMs: 150 } })
  let x = await open(s)
  await x.press("enter")
  await at(x, /■ +Packages +[\w-]+, \d+ of \d+/)
  // from the log's view too
  await x.press("l")
  await at(x, /l back/)
  await x.press("cancel")
  let end = await x.ended()
  assert.equal(end.status, 130, x.screen.text)
  assert.match(x.screen.text, /Stopped at "Packages"\. Nagi isn't installed yet\.[\s\S]*! +Packages +stopped[\s\S]*Run the same command again/)
  honest(x); restored(x, end); nothingLeft(s)
  assert.ok(!existsSync(join(s.config, "hypr")))
  s.set({ slowMs: 20 })
  s.forget()
  x = await open(s)
  await x.press("enter")
  await at(x, /ok Snapshot +number 2, from the last try/)
  await at(x, /Restart now/)
  assert.equal(s.calls().filter(c => /^snapper .*create/.test(c)).length, 0)
  await x.press("right", "enter")
  assert.equal((await x.ended()).status, 0)
})

test("a failure stops with the reason; a graphics card with no driver is told, with chwd in the plan", async t => {
  const s = setup(t, { cards: [{ ...CARD.nvidia, driver: "nouveau" }], state: { repoFails: true } })
  const x = await open(s)
  assert.match(x.screen.text, /no driver +note[\s\S]*packages, the graphics driver, a snapshot first/)
  await x.press("enter")
  const end = await x.ended()
  assert.equal(end.status, 1)
  assert.match(x.screen.text, /Nagi isn't installed yet: "Packages" failed\.[\s\S]*x +Packages +failed\n\n +error: failed retrieving[\s\S]*Run the same command again[\s\S]*install\.log/)
  assert.doesNotMatch(x.screen.text, /is installed/)
  fits(x); plain(x); restored(x, end)
})

test("what stops it and what it warns of are always there: the logo gives its place, and takes it back", async t => {
  const s = setup(t, { limine: false, cards: [CARD.vm] })
  const x = await open(s)
  const warned = () => assert.match(x.screen.text.replace(/\s+/g, " "), /Without Btrfs \+ Limine there are no snapshots to go back to\. In a virtual machine, turn on its 3D acceleration[\s\S]*no snapshot, one password\. Install Details Cancel/)
  warned(); fits(x)
  assert.ok(!logo(x.screen))
  assert.match(x.screen.text, /^\n {10}Nagi\n/)
  const resize = async (r, c) => { await x.resize(r, c); await x.until(() => x.screen.button === "Install", "the page again"); await x.still(60) }
  // a larger console: in its middle
  await resize(67, 240)
  await x.until(() => logo(x.screen), "the logo")
  warned()
  assert.equal(logo(x.screen).at, 90)
  await resize(25, 80)
  await x.until(() => !logo(x.screen) && x.screen.button === "Install", "the logo gone")
  warned()
  // no room at all: what there is to read scrolls, the buttons stay
  await resize(12, 46)
  await x.until(() => /scroll/.test(x.screen.text) && x.screen.button === "Install", "the small page")
  fits(x)
  assert.equal(x.screen.button, "Install")
  let seen = x.screen.text
  for (let i = 0; i < 20; i++) {
    // each key draws the page again: that one, however slow the machine
    const before = x.raw.length
    x.send("\x1b[B")
    await x.until(() => x.raw.length > before, "the page after the key")
    await x.still(60)
    seen += x.screen.text
  }
  for (const re of [/System/, /no snapshots/, /3D/, /one password/]) assert.match(seen.replace(/\s+/g, " "), re)
  await x.press("esc")
  restored(x, await x.ended())

  // another desktop: said, whole, and nothing asked
  exe(join(s.bin, "x"), "true")
  const stop = s.screen([install], { extra: { WAYLAND_DISPLAY: "wayland-9" } })
  const end = await stop.ended()
  assert.equal(end.status, 1)
  assert.match(stop.screen.text.replace(/\s+/g, " "), /Nagi can't be installed here yet\. .*Desktop this is a terminal of another desktop stop .*Close that session, or disable that login screen, and run this again\. Nothing was changed\./)
  restored(stop, end)
})

test("the colors are the person's in a terminal emulator; NO_COLOR; a console font without the blocks", async t => {
  const s = setup(t)
  const other = await open(s, { extra: { TERM: "xterm-256color" } })
  assert.doesNotMatch(other.raw, /\x1b\][PR]/)
  assert.ok(logo(other.screen))
  other.send("\x1b"); await other.ended()

  const none = await open(s, { extra: { NO_COLOR: "1" } })
  assert.doesNotMatch(none.raw, /\x1b\[[1-9][0-9;]*m|\x1b\]P/)
  assert.match(none.screen.text, /> Install +Details +Cancel/)
  await none.press("enter")
  await at(none, /Restart now/)
  assert.doesNotMatch(none.raw, /\x1b\[[1-9][0-9;]*m/)
  none.send("\x1b"); await none.ended()

  // what setfont says of the font in use
  const font = async codes => {
    exe(join(s.bin, "setfont"), `[[ $1 == -ou ]] || exit 9\nprintf '0x41 U+0041\\n${codes.map(c => "0x01 U+" + c + "\\n").join("")}' >"$2"`)
    const x = await open(s)
    const had = !!logo(x.screen)
    x.send("\x1b"); await x.ended()
    return had
  }
  assert.deepEqual([await font(["2588", "2580", "2584", "25a0"]), await font(["2588", "25a0"])], [true, false])
})

test("typed before a question, a key answers nothing; typed after it, it does", async t => {
  const s = setup(t)
  const file = (name, text) => { writeFileSync(join(s.home, name), text); return join(s.home, name) }
  const ask = file("ask.sh", `set -euo pipefail; . ${repo}/bin/nagi-ui.sh
draw() { head_line "Ready."; }
ui_watch "Looking."; sleep 1; ui_unhide
PAGE_YES_NO=1; page_ask draw 0 "$@"; ui_close; rm -f "$UI_FILE"; echo "CHOICE=[$CHOICE]"`)
  // the inline question of the firmware: gum's, whose keys are read by gum
  exe(join(s.home, "gum"), `IFS= read -rsn1 k; echo "GUM=[$k]"`)
  const gum = file("gum.sh", `. ${repo}/bin/nagi-ui.sh; ui_need() { :; }; PATH=${s.home}:$PATH; echo Looking.; sleep 1; ui_confirm "Update?" Update`)
  for (const names of [["Install", "Cancel"], ["Remove", "Cancel"], ["Restart now", "Later"]]) {
    const x = s.screen(["bash", ask, ...names])
    await x.sees("Looking.")
    for (const k of ["\r", "y", "\x1b[C", "\x1b", "\r"]) x.send(k)
    await x.until(() => x.screen.button, "the page")
    await x.still(300)
    assert.equal(x.screen.button, names[0])
    assert.doesNotMatch(x.raw, /CHOICE/)
    await x.press("right")
    await x.until(() => x.screen.button === names[1], "the arrow")
    await x.press("left")
    await x.until(() => x.screen.button === names[0], "and back")
    x.send("\r")
    await x.ended()
    assert.ok(x.raw.includes(`CHOICE=[${names[0]}]`), x.raw)
  }
  const y = s.screen(["bash", ask, "Install", "Cancel"])
  await y.until(() => y.screen.button === "Install", "the page")
  y.send("y")
  await y.ended()
  assert.match(y.raw, /CHOICE=\[Install\]/)
  // Ctrl+C while the keys are ours (one page after another): it cancels, it is not dropped
  const again = file("again.sh", `. ${repo}/install/screen.sh; draw() { head_line "Ready."; }
screen_open; page_ask draw 0 One Cancel; echo WAITING; sleep 1; page_ask draw 0 Two Cancel; screen_close; echo "CHOICE=[$CHOICE]"`)
  const c = s.screen(["bash", again])
  await c.until(() => c.screen.button === "One", "the first")
  c.send("\r")
  await c.sees("WAITING")
  c.send("\r\x03")
  await c.ended()
  assert.match(c.raw, /CHOICE=\[\]/)
  const g = s.screen(["bash", gum])
  await g.sees("Looking.")
  g.send("\r"); g.send("y")
  await g.still(1500)
  assert.doesNotMatch(g.raw, /GUM/)
  g.send("n")
  await g.ended()
  assert.match(g.raw, /GUM=\[n\]/)
})

test("nagi-dev install-screens: the same pages, with nothing behind them", async t => {
  const s = setup(t)
  const x = s.screen([join(repo, "dev/bin/nagi-dev"), "install-screens", "--fast"])
  await chosen(x, "Install")
  assert.ok(logo(x.screen))
  await x.press("enter")
  await at(x, /Installing Nagi\.\.\.[\s\S]*\d+%/)
  await at(x, /Restart now/)
  await chosen(x, "Restart now")
  await x.press("enter")
  await at(x, /a pretend one: here the computer would restart/)
  honest(x)
  await x.press("enter")
  const end = await x.ended()
  restored(x, end)
  assert.match(x.screen.text, /"Packages" failed/)
  assert.deepEqual(s.calls(), [])
  assert.ok(!existsSync(s.config) && !s.state().rebooted)
})
})
