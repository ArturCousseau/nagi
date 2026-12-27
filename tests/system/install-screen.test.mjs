// install.sh's screens in a Linux console, 80x25 (a pty): the facts, Details, the steps, the end, the
// password, Ctrl+C. The system is the fake one (tests/install-world.mjs).
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { CARD, changing, repo, setup } from "../install-world.mjs"

const install = join(repo, "install.sh")
// what every console font has: ASCII and the dot of CP437 and Latin-1
const plain = x => assert.deepEqual([...x.raw.matchAll(/[^\x00-\x7e·]/g)].map(m => m[0]), [])
const fits = x => assert.ok(x.screen.lines.every(l => l.length <= 80), x.screen.text)
const open = async (s, o) => {
  const x = s.screen([install], o)
  await x.until(() => /Cancel/.test(x.screen.text), "the first page")
  return x
}
const at = (x, re, limit = 60000) => x.until(() => re.test(x.screen.text), String(re), limit)
// the terminal is given back as it was
const restored = end => assert.ok(end.restored)
// the process that keeps the password ends with the installer
const nothingLeft = s => {
  const left = spawnSync("sh", ["-c", `grep -lz "HOME=${s.home}" /proc/[0-9]*/environ 2>/dev/null`], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean)
    .map(f => { try { return readFileSync(f.replace("environ", "cmdline"), "utf8").replaceAll("\0", " ") } catch { return "" } }).filter(Boolean)
  assert.deepEqual(left, [])
}

suite("screens", { concurrency: 5 }, () => {
test("the whole way: facts, Details, the password once, the steps, Restart now", async t => {
  const s = setup(t, { yay: false, cards: [CARD.nvidia], keyboard: "KEYMAP=br-abnt2\n", state: { sudoAsks: true, slowMs: 20 } })
  const x = await open(s)
  assert.match(x.screen.text, /System +CachyOS · Btrfs \+ Limine +ok\n +Graphics +NVIDIA RTX 3060 Ti · driver +ok\n +Network +connected +ok\n +Space +\d+ GB free +ok/)
  assert.match(x.screen.text, /> Install +Details +Cancel/)
  fits(x)
  // Details: every package, file and service, a page at a time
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
  for (const re of [/hyprland +/, /hyprmoncfg-bin/, /\/etc\/pam\.d\/nagi-lock/, /\/etc\/greetd\/config\.toml/, /greetd\.service/, /nagi-shell\.service/]) assert.match(seen, re)
  await x.press("esc")
  await at(x, /Install +> Details +Cancel/)
  assert.deepEqual(s.calls().filter(changing), [])
  await x.press("left")
  await at(x, /> Install +Details/)
  await x.press("enter")
  await at(x, /> +(Packages|AUR) .*\d:\d\d/)
  assert.match(x.screen.text, /Installing +\d of 9/)
  assert.match(x.screen.text, /install\.log[\s\S]*ctrl\+c stops/)
  fits(x)
  await at(x, /Restart now/)
  assert.match(x.screen.text, /Nagi +Installed[\s\S]*ok +Login screen[\s\S]*nagi apps setup[\s\S]*nagi login-shell setup/)
  fits(x); plain(x)
  assert.equal(s.calls().filter(c => /^sudo -v/.test(c)).length, 1)
  assert.ok(!s.state().rebooted)
  // "Later" is the choice when there is something to read
  await x.press("left", "left", "enter")
  const end = await x.ended()
  assert.equal(end.status, 0, JSON.stringify(end))
  restored(end)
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
    restored(end)
  }
  assert.deepEqual(s.calls().filter(changing), [])
  assert.ok(!existsSync(s.config))
  const x = await open(s)
  await x.press("enter")
  await at(x, /Restart now/)
  await x.press("right", "enter")
  assert.equal((await x.ended()).status, 0)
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
  restored(end); nothingLeft(s)
})

test("Ctrl+C in the middle of pacman: it ends by itself, and the same command goes on from there", async t => {
  const s = setup(t, { state: { slowMs: 150 } })
  let x = await open(s)
  await x.press("enter")
  await at(x, /> +Packages .*instal/)
  await x.press("cancel")
  let end = await x.ended()
  assert.equal(end.status, 130, x.screen.text)
  assert.match(x.screen.text, /Nagi +Stopped[\s\S]*! +Packages +stopped[\s\S]*Run the same command again/)
  restored(end); nothingLeft(s)
  assert.ok(!existsSync(join(s.config, "hypr")))
  s.set({ slowMs: 0 })
  s.forget()
  x = await open(s)
  await x.press("enter")
  await at(x, /Restart now/)
  assert.match(x.screen.text, /Snapshot +number 2, from the last try/)
  assert.equal(s.calls().filter(c => /^snapper .*create/.test(c)).length, 0)
  await x.press("right", "enter")
  assert.equal((await x.ended()).status, 0)
})

test("a failure stops with the reason; a graphics card with no driver is told, with chwd in the plan", async t => {
  const s = setup(t, { cards: [{ ...CARD.nvidia, driver: "nouveau" }], state: { repoFails: true } })
  const x = await open(s)
  assert.match(x.screen.text, /no driver +note[\s\S]*install the graphics driver/)
  await x.press("enter")
  const end = await x.ended()
  assert.equal(end.status, 1)
  assert.match(x.screen.text, /Not finished[\s\S]*x +Packages +failed[\s\S]*Run the same command again/)
  fits(x); plain(x); restored(end)
})
})
