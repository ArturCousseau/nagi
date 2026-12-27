// Nagi's zsh (default/zsh): the system's zsh in a terminal, with a temporary HOME. What the machine lacks
// (zsh, Powerlevel10k, the two plugins) is skipped, never installed.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { terminal } from "../terminal.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const LINE = readFileSync(join(repo, "bin/nagi-login-shell.mjs"), "utf8").match(/^const LINE = "(.*)"$/m)[1]
const SHARE = "/usr/share/", P10K = SHARE + "zsh-theme-powerlevel10k/powerlevel10k.zsh-theme"
const need = [P10K, SHARE + "zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh", SHARE + "zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh", "/usr/bin/zsh"].filter(f => !existsSync(f))
const skip = need.length ? "not here: " + need.join(", ") : false

// a home with Nagi's line, and a Nagi folder of its own (what zsh reads of it)
function world(t, { below = "", edit = x => x } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-zsh-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), root = join(dir, "nagi here")
  for (const d of [join(home, ".local/bin"), join(home, "work/deep"), join(root, "bin")]) mkdirSync(d, { recursive: true })
  cpSync(join(repo, "default/zsh"), join(root, "default/zsh"), { recursive: true })
  const rc = join(root, "default/zsh/nagi.zsh")
  writeFileSync(rc, edit(readFileSync(rc, "utf8")))
  writeFileSync(join(root, "bin/nagi"), "")
  symlinkSync(join(root, "bin/nagi"), join(home, ".local/bin/nagi"))
  writeFileSync(join(home, ".zshrc"), "# Nagi's zsh\n" + LINE + "\n" + below)
  const env = { PATH: "/usr/bin", HOME: home, LANG: "C.UTF-8", USER: "tester", TERM: "xterm-256color" }
  return { t, dir, home, root, env }
}

async function open(s, { rows = 30, columns = 80, extra, prompt = "╰─" } = {}) {
  const m = terminal(s.t, ["zsh", "-l"], { cwd: s.home, env: { ...s.env, ...extra }, rows, columns })
  await m.until(() => m.screen.text.includes(prompt), "the prompt")
  await m.still(250)
  m.run = async line => { m.send(line + "\r"); await m.still(350) }
  // the lines of the last prompt
  m.last = () => m.screen.lines.filter(Boolean).slice(-2)
  return m
}
const git = (dir, ...args) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, env: { PATH: "/usr/bin", HOME: dir } }).status, 0, args.join(" "))

test("it opens with the prompt and nothing else; the folder, git, an error, the time", { skip }, async t => {
  const s = world(t), work = join(s.home, "work")
  git(work, "init", "-qb", "main")
  writeFileSync(join(work, "a"), "a\n")
  git(work, "add", "a")
  git(work, "commit", "-qm", "x")
  writeFileSync(join(work, "a"), "b\n")
  writeFileSync(join(work, "new"), "")
  const m = await open(s)
  assert.match(m.screen.text, /^╭─ \S ~ ·+\n╰─\n$/)
  await m.run("cd work")
  assert.match(m.last()[0], /^╭─ \S work ·+ \S \S main !1 \?1$/)
  await m.run("(exit 3)")
  assert.match(m.last()[0], / ✘ 3$/)
  await m.run("cd deep")
  assert.match(m.last()[0], /^╭─ \S deep ·+ \S \S main !1 \?1$/)
  // #B14242, or its nearest of the 256
  assert.match(m.screen.styleOf(m.screen.lines.findLastIndex(l => l.startsWith("╭─")), "deep"), /38;(2;177;66;66|5;131)/)
  m.send("sleep 3\r")
  await m.sees(/ 3s\n/)
  assert.ok(!/error|not found|insecure|wizard/i.test(m.raw), m.raw)
})

test("the keys, the history's suggestion, the colors, Tab", { skip }, async t => {
  const m = await open(world(t))
  const lines = () => m.last()[1]
  // Home, End, Delete and Ctrl+arrows, as terminals send them
  m.send("echo one/two\x1b[HX\x1b[FY\x1bOHZ\x1bOFW\x1b[1~A\x1b[4~B")
  await m.still(150)
  assert.equal(lines(), "╰─  AZXecho one/twoYWB")
  m.send("\x1b[H\x1b[3~\x1b[3~\x1b[3~\x1b[F\x1b[1;5D-\x1b[1;5D\x1b[1;5D\x1b[1;5C+")
  await m.still(150)
  assert.match(lines(), /^╰─ {2}echo .*\+.*-twoYWB$/)
  m.send("\x15")
  await m.run("echo a suggestion")
  m.send("echo a")
  await m.still(300)
  assert.equal(lines(), "╰─  echo a suggestion")
  const row = m.screen.lines.lastIndexOf(lines())
  assert.notEqual(m.screen.styleOf(row, " suggestion"), m.screen.styleOf(row, "a"))
  assert.match(m.screen.styleOf(row, "echo"), /32/)
  m.send("\x15nosuchcommand")
  await m.still(200)
  assert.match(m.screen.styleOf(m.screen.lines.lastIndexOf(lines()), "nosuch"), /31/)
  for (const typed of ["\x15", "cd wor", "\t"]) { m.send(typed); await m.still(250) }
  assert.equal(lines(), "╰─  cd work/")
})

test("a package that is not there: it opens all the same, and says nothing", { skip }, async t => {
  await Promise.all([["zsh-autosuggestions"], ["zsh-syntax-highlighting"], ["zsh-theme-powerlevel10k"], ["zsh-autosuggestions", "zsh-syntax-highlighting", "zsh-theme-powerlevel10k"]].map(async gone => {
    const s = world(t, { edit: x => gone.reduce((y, g) => y.replaceAll("/" + g + "/", "/" + g + "-gone/"), x) })
    const plain = gone.includes("zsh-theme-powerlevel10k"), m = await open(s, { prompt: plain ? "~ %" : "╰─" })
    assert.equal(m.screen.text.trim().split("\n").length, plain ? 1 : 2, m.screen.text)
    await m.run("print ok $?")
    assert.match(m.screen.text, /\nok 0\n/)
  }))
})

test("a ~/.p10k.zsh of the person's wins; what is below Nagi's line too", { skip }, async t => {
  const s = world(t, { below: "alias mine='print it is mine'\n" })
  writeFileSync(join(s.home, ".p10k.zsh"), "typeset -g POWERLEVEL9K_LEFT_PROMPT_ELEMENTS=(dir)\ntypeset -g POWERLEVEL9K_RIGHT_PROMPT_ELEMENTS=()\ntypeset -g POWERLEVEL9K_DIR_PREFIX='own:'\n")
  const m = await open(s, { prompt: "own:" })
  assert.ok(!m.screen.text.includes("╭─"))
  await m.run("mine")
  assert.match(m.screen.text, /\nit is mine\n/)
})

test("a text login and a locale without UTF-8: only ASCII", { skip }, async t => {
  await Promise.all([{ TERM: "linux" }, { LC_ALL: "C" }].map(async extra => {
    const s = world(t)
    git(join(s.home, "work"), "init", "-qb", "main")
    const m = await open(s, { extra, prompt: "'-" })
    await m.run("cd work; false")
    assert.match(m.last()[0], /^,- work \.+ main x 1$/)
    assert.match(m.screen.text, /^[\x20-\x7e\n]*$/)
  }))
})

test("Nagi's folder moves: the link is all it needs; no Nagi: a plain zsh, no error", { skip }, async t => {
  const s = world(t), to = join(s.dir, "moved")
  renameSync(s.root, to)
  const m = await open(s, { prompt: "%" })
  assert.ok(!/╭─|no such file/.test(m.raw))
  rmSync(join(s.home, ".local/bin/nagi"))
  symlinkSync(join(to, "bin/nagi"), join(s.home, ".local/bin/nagi"))
  assert.match((await open(s)).screen.text, /╭─ \S ~ /)
})

test("a narrow window keeps the folder and the frame", { skip }, async t => {
  const s = world(t)
  git(join(s.home, "work"), "init", "-qb", "main")
  const m = await open(s, { columns: 24 })
  await m.run("cd work")
  for (const l of m.screen.lines) assert.ok(l.length <= 24)
  assert.match(m.last()[0], /^╭─ \S work/)
  assert.equal(m.last()[1], "╰─")
})

test("a command by itself (zsh -c, a script) loads nothing", { skip }, t => {
  const s = world(t), r = spawnSync("zsh", ["-c", ". ~/.zshrc; print -- ${+POWERLEVEL9K_MODE} $?"], { env: s.env, encoding: "utf8" })
  assert.deepEqual([r.stdout, r.stderr], ["0 0\n", ""])
})
