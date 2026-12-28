// nagi welcome (bin/nagi-welcome.mjs): the apps and the shell in one screen, one password; when it opens by itself
// and when it doesn't; the network that isn't there. On the fake system, in a temporary home.
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { G, id, nagi, repo, setup } from "./apps-world.mjs"
import { assertSessionFakes, fakeSession } from "../fake-guard.mjs"
import { exe } from "../install-world.mjs"
import { terminal } from "../terminal.mjs"

const ZSH = ["zsh", "zsh-theme-powerlevel10k", "ttf-nerd-fonts-symbols-mono", "zsh-autosuggestions", "zsh-syntax-highlighting"]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, what) => { for (let i = 0; !f(); i++) { assert.ok(i < 400, "waited for " + what); await sleep(25) } }

// Nagi as boot.sh leaves it (no .git), its first login still to come; clone: this checkout itself
function world(t, { mark = true, clone = false, edit = () => {} } = {}) {
  const s = setup(t, { installed: ["Ghostty"], edit: (st, db) => {
    for (const name of ["fish", ...ZSH]) db.sync.push({ repo: "extra", name, version: "1-1", size: 500000, deps: [], ...(name === "zsh" ? { shell: "/usr/bin/zsh" } : {}) })
    db.installed.bash = { version: "1-1", size: 1000, deps: [], explicit: true }
    Object.assign(st, { loginShell: "/usr/bin/bash", layers: ["nagi-bar", "nagi-dock"], sudoAsks: true })
    edit(st, db)
  } })
  const root = s.env.NAGI_SYSROOT
  mkdirSync(join(root, "etc"), { recursive: true })
  mkdirSync(join(root, "usr/bin"), { recursive: true })
  writeFileSync(join(root, "etc/shells"), "/usr/bin/bash\n")
  writeFileSync(join(root, "usr/bin/bash"), "", { mode: 0o755 })
  Object.assign(s.env, { PATH: fakeSession + ":" + s.env.PATH, NAGI_WELCOME_SETTLE: "0.1", NAGI_WELCOME_WAIT: "1" })
  assertSessionFakes(s.env)
  const file = join(s.env.NAGI_STATE_DIR, "first-login")
  if (mark) { mkdirSync(s.env.NAGI_STATE_DIR, { recursive: true }); writeFileSync(file, "") }
  let app = repo
  if (!clone) {
    app = join(s.dir, "app")
    mkdirSync(app)
    for (const d of ["bin", "default", "install", "shell", "themes", "VERSION"]) spawnSync("cp", ["-r", join(repo, d), app])
  }
  const told = () => s.calls().filter(c => c.startsWith("notify-send"))
  const open = (o = {}) => terminal(t, [join(app, "bin/nagi"), "welcome"], { env: { ...s.env, ...o.extra }, rows: 30, columns: 110 })
  // what the autostart runs; the window: what xdg-terminal-exec was given
  const first = async extra => {
    exe(join(s.dir, "term/xdg-terminal-exec"), `[[ $1 == --print-id ]] && exit 1; echo "$@" >>"${s.dir}/windows"`)
    const env = { ...s.env, PATH: join(s.dir, "term") + ":" + s.env.PATH, ...extra }
    spawnSync(join(app, "bin/nagi"), ["welcome", "_first"], { env, encoding: "utf8" })
    await sleep(300)
    return existsSync(join(s.dir, "windows")) ? readFileSync(join(s.dir, "windows"), "utf8").trim().split("\n").length : 0
  }
  return { ...s, app, open, first, told, marked: () => existsSync(file) }
}
const enter = async (m, n = 1) => { for (let i = 0; i < n; i++) await m.step("enter") }
// down to the row that starts with this
const to = async (m, name) => {
  const at = m.screen.lines.findIndex(l => l.slice(6).startsWith(name))
  assert.ok(at > 0, name + " is not there\n" + m.screen.text)
  while (m.screen.band !== at) await m.step(m.screen.band < at ? "down" : "up")
}
// every suggestion, and Zsh: up to the summary
const answer = async m => {
  await m.sees("Start")
  await enter(m, 9)
  assert.match(m.screen.line(1), /9 of 9$/)
  await to(m, "Zsh")
  await m.step("enter")
  assert.match(m.screen.line(1), /Summary$/)
}
const plain = m => m.raw.slice(m.raw.lastIndexOf("\x1b[?1049l")).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replaceAll("\r\n", "\n")

suite("welcome", { concurrency: 5 }, () => {
test("a new installation: nine steps, one summary, one password, the keys in use", async t => {
  const s = world(t)
  mkdirSync(join(s.config, "nagi"), { recursive: true })
  writeFileSync(join(s.config, "nagi/keys.json"), JSON.stringify({ "nagi-menu": { keys: "SUPER + G" } }))
  assert.equal(await s.first(), 1, "it opens by itself")
  const m = s.open()
  await m.sees("Start")
  assert.match(m.screen.text, /凪 {2}Welcome to Nagi\n\n {2}Choose your apps and your terminal's shell: 9 short steps\.\n {2}Nothing is installed before[^\n]*\n\n {2}› Start {6}Later\n/)
  await m.step("enter")
  assert.match(m.screen.line(1), /Welcome to Nagi +1 of 9$/)
  // Esc in the first step is back at the first page, not the end
  await m.step("esc")
  assert.match(m.screen.text, /› Start/)
  await answer(m)
  await m.sees(/your password, once/)
  assert.match(m.screen.text, /Shell +Zsh, Nagi's +\+ install zsh/)
  assert.match(m.screen.text, /\d+ packages.* · \d new defaults · login shell: Bash → Zsh/)
  await m.step("enter")
  const end = await m.ended(), out = plain(m)
  assert.equal(end.status, 0, out)
  const root = s.calls().filter(c => /^(sudo|chsh)/.test(c))
  assert.equal(root.filter(c => c === "sudo -v").length, 1)
  assert.equal(root.filter(c => c.includes(" pacman -S ")).length, 1, "one install for everything")
  assert.match(root.find(c => c.includes(" pacman -S ")), / zsh /)
  assert.ok(root.some(c => /^sudo -n chsh -s \/usr\/bin\/zsh \w+$/.test(c)), root.join("\n"))
  assert.equal(s.read().loginShell, "/usr/bin/zsh")
  assert.ok(existsSync(join(s.home, ".zshrc")))
  assert.match(out, /✓ Browser +Chromium +installed · new default/)
  assert.match(out, /✓ Shell +Zsh, Nagi's +installed zsh/)
  assert.match(out, /To start\n {2}SUPER \+ Space +Find and open anything\n {2}SUPER \+ G +The 凪 menu[^\n]*\n {2}SUPER \+ Return +Terminal\n {2}SUPER \+ W +Close the window\n/i)
  assert.equal(s.marked(), false)
  assert.deepEqual(s.told(), [])
  // the next login: nothing. The command goes on working, and keeping everything changes nothing
  assert.equal(await s.first(), 1)
  const again = s.open()
  await again.sees("Start")
  await enter(again, 10)
  await again.sees("Nothing to change.")
  again.send("\r")
  assert.equal((await again.ended()).status, 0)
})

test("Later, Esc and Ctrl+C: decided, and it says how to open it", async t => {
  for (const keys of [["right", "enter"], ["esc"], ["enter", "enter", "cancel"]]) {
    const s = world(t), m = s.open()
    await m.sees("Start")
    for (const k of keys.slice(0, -1)) await m.step(k)
    await m.press(keys.at(-1))
    assert.equal((await m.ended()).status, 130)
    assert.match(plain(m), /Later: nagi welcome, or Settings › Default apps\./)
    assert.equal(s.marked(), false)
    assert.equal(s.told().length, 1)
    assert.match(s.told()[0], /nagi welcome, or Settings › Default apps/)
    assert.equal(await s.first(), 0)
  }
})

test("the window closed is Later; the session or the computer ending is not", async t => {
  const closed = async edit => {
    const s = world(t), m = s.open()
    await m.sees("Start")
    await enter(m, 4)
    s.change(edit)
    m.signal(1)
    assert.equal((await m.ended()).status, 129)
    return s
  }
  const s = await closed(() => {})
  await until(() => !s.marked() && s.told().length === 1, "the notification")
  assert.equal(await s.first(), 0)
  for (const ending of [x => { x.stopping = true }, x => { x.hyprDown = true }]) {
    const e = await closed(ending)
    await sleep(1200)
    assert.deepEqual([e.marked(), e.told()], [true, []])
    e.change(x => { delete x.stopping; delete x.hyprDown })
    assert.equal(await e.first(), 1, "again at the next login")
  }
})

test("no network: it says so, and goes on by itself with the same answers", async t => {
  const s = world(t, { edit: st => { st.connectivity = "none"; st.noNetwork = true } }), m = s.open()
  await answer(m)
  await m.step("enter")
  await m.sees(/There is no network[\s\S]*Click the network icon on the bar[\s\S]*SUPER \+ CTRL \+ N/i)
  assert.ok(!s.calls().some(c => c.startsWith("sudo")))
  // back at the summary, whole; and again
  await m.step("esc")
  assert.match(m.screen.text, /Summary\n[\s\S]*Zsh, Nagi's/)
  await m.step("enter")
  await m.sees("There is no network")
  s.change(x => { x.connectivity = "full" })
  assert.equal((await m.ended()).status, 0, plain(m))
  assert.equal(s.read().loginShell, "/usr/bin/zsh")
})

test("an app that fails; a wrong password; a chsh that says no", async t => {
  const bad = world(t, { edit: (st, db) => { db.sync.find(p => p.name === "loupe").fails = "error: failed to commit transaction" ; st.togetherFails = true } })
  let m = bad.open()
  await answer(m)
  await m.step("enter")
  assert.equal((await m.ended()).status, 1)
  assert.match(plain(m), /✗ Images? +Loupe[\s\S]*Try again: nagi welcome\n[\s\S]*To start/)
  assert.match(plain(m), /✓ Browser/)
  assert.equal(bad.marked(), false)

  const wrong = world(t, { edit: st => { st.sudoDenied = true } })
  m = wrong.open()
  await answer(m)
  await m.step("enter")
  assert.equal((await m.ended()).status, 1)
  assert.match(plain(m), /nothing was changed/)
  assert.deepEqual(wrong.calls().filter(c => /^sudo .*pacman|chsh|^xdg-mime default/.test(c)), [])
  assert.deepEqual([wrong.read().loginShell, existsSync(join(wrong.home, ".zshrc")), wrong.marked(), wrong.told().length], ["/usr/bin/bash", false, false, 1])
})

test("never by itself: Nagi in use before, a clone, the nested session, a bar that isn't there yet", async t => {
  assert.equal(await world(t, { mark: false }).first(), 0)
  assert.equal(await world(t, { clone: true }).first(), 0)
  assert.equal(await world(t).first({ NAGI_NESTED: "1" }), 0)
  const s = world(t, { edit: st => { st.layers = ["nagi-bar"] } })
  const p = spawn(join(s.app, "bin/nagi"), ["welcome", "_first"], { env: { ...s.env, NAGI_WELCOME_WAIT: "20", NAGI_DRY_RUN: "1" } })
  let said = ""
  p.stdout.on("data", d => { said += d })
  await sleep(1500)
  assert.equal(said, "")
  s.change(x => { x.layers.push("nagi-dock") })
  await until(() => said, "the window")
  assert.match(said, /would run: .*_hold .*nagi-welcome\.mjs/)
})
})
