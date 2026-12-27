// nagi login-shell (bin/nagi-login-shell.mjs): the step, what it installs, ~/.zshrc, chsh. On the fake
// system, in a temporary home: never the real chsh, pacman, sudo, nor a real ~/.zshrc.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { userInfo } from "node:os"
import { join } from "node:path"
import { files, nagi, setup } from "./apps-world.mjs"
import { terminal } from "../terminal.mjs"

const NAGIS = ["zsh", "zsh-theme-powerlevel10k", "ttf-nerd-fonts-symbols-mono", "zsh-autosuggestions", "zsh-syntax-highlighting"]
const CACHYOS = "source /usr/share/cachyos-zsh-config/cachyos-config.zsh\n"
const MINE = "# mine\nalias ll='ls -l'\n"

// now: the login shell; have: packages installed; zshrc: its text
function world(t, { now = "bash", have = [], zshrc, edit = () => {} } = {}) {
  const s = setup(t, { edit: (st, db) => {
    for (const name of ["fish", ...NAGIS]) db.sync.push({ repo: "extra", name, version: "1-1", size: 500000, deps: [], ...(["fish", "zsh"].includes(name) ? { shell: "/usr/bin/" + name } : {}) })
    for (const name of ["bash", ...have]) db.installed[name] = { version: "1-1", size: 1000, deps: [], explicit: true }
    st.loginShell = "/usr/bin/" + now
    edit(st, db)
  } })
  const root = s.env.NAGI_SYSROOT, shells = ["bash", ...have.filter(p => ["zsh", "fish"].includes(p))]
  mkdirSync(join(root, "etc"), { recursive: true })
  mkdirSync(join(root, "usr/bin"), { recursive: true })
  writeFileSync(join(root, "etc/shells"), "# shells\n" + shells.map(x => `/bin/${x}\n/usr/bin/${x}\n`).join(""))
  for (const x of shells) writeFileSync(join(root, "usr/bin", x), "", { mode: 0o755 })
  const rc = join(s.home, ".zshrc")
  if (zshrc !== undefined) writeFileSync(rc, zshrc)
  return { ...s, rc, backups: () => readdirSync(s.home).filter(f => f.startsWith(".zshrc.")), shell: () => s.read().loginShell }
}

// what is chosen, by the name of its row; "yes" / "no": the summary's buttons
async function go(s, given, { rows = 24, columns = 110, extra } = {}) {
  const m = terminal(s.t, [nagi, "login-shell", "setup"], { env: { ...s.env, ...extra }, rows, columns }), { screen } = m, seen = []
  const at = name => screen.lines.findIndex(l => l.slice(4).replace(/^[› ] /, "").startsWith(name))
  await m.until(() => screen.frames > 0, "the first screen")
  for (const answer of given) {
    seen.push(screen.text)
    if (answer === "cancel") { m.send("\x03"); break }
    if (answer === "no") await m.step("right")
    else if (answer === "back") { await m.step("esc"); continue }
    else if (!["yes", "enter"].includes(answer)) {
      assert.ok(at(answer) >= 0, answer + " is not there:\n" + screen.text)
      while (screen.band !== at(answer)) await m.step(screen.band < at(answer) ? "down" : "up")
    }
    await m.step("enter")
  }
  if (screen.alternate && screen.text.includes("Nothing to change.")) { seen.push(screen.text); m.send("\r") }
  const end = await m.ended()
  assert.ok(end.restored && !screen.alternate, "the terminal is back")
  return { status: end.status, seen, out: m.raw.slice(m.raw.lastIndexOf("\x1b[?1049l") + 8).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replaceAll("\r\n", "\n") }
}
const changing = s => s.calls().filter(c => /^(sudo|chsh|yay)/.test(c))
const LINE = readFileSync(new URL("../../bin/nagi-login-shell.mjs", import.meta.url), "utf8").match(/^const LINE = "(.*)"$/m)[1]

test("no ~/.zshrc: Nagi's zsh, whole; twice changes nothing", async t => {
  const s = world(t)
  const r = await go(s, ["Zsh", "yes"])
  assert.equal(r.status, 0, r.out)
  assert.match(r.seen[0], /■ Shell +Runs what you type in a terminal\n\n {6}Zsh +Nagi's: red prompt, suggestions, colored commands +suggested\n {6}Fish +As it comes\n {4}› Bash +As it comes +in use\n/)
  assert.match(r.seen[1], /✓ Shell +Zsh, Nagi's +\+ install zsh, [\s\S]*writes ~\/\.zshrc( · |\n +)new login shell\n/)
  assert.match(r.seen[1], /5 packages(, [\d.]+ MiB)? · login shell: Bash → Zsh\n/)
  assert.deepEqual(changing(s), ["sudo -v", "sudo pacman -S --needed --noconfirm -- " + NAGIS.join(" "), "chsh -s /usr/bin/zsh"])
  assert.equal(readFileSync(s.rc, "utf8").split("\n").length, 3)
  assert.equal(readFileSync(s.rc, "utf8").split("\n")[1], LINE)
  assert.deepEqual([s.backups(), s.shell()], [[], "/usr/bin/zsh"])
  assert.match(r.out, /✓ Shell +Zsh, Nagi's +installed zsh/)
  assert.match(r.out, /from your next login; to try it now: zsh\n/)
  assert.equal(s.run(["login-shell"]).stdout, "Zsh, with Nagi's config\n")
  assert.equal(s.run(["login-shell"], [], { SHELL: "/bin/bash" }).stdout, "Zsh, with Nagi's config (from the next login)\n")

  // what the person adds is theirs
  writeFileSync(s.rc, readFileSync(s.rc, "utf8") + MINE)
  const before = files(s.home), calls = changing(s)
  const again = await go(s, ["Zsh"])
  assert.match(again.out, /Nothing to change/)
  assert.deepEqual([files(s.home), changing(s)], [before, calls])
})

test("a ~/.zshrc of the person's or CachyOS's: Keep mine is the default and only changes the shell", async t => {
  await Promise.all([["own", MINE, "Yours", "your own ~/.zshrc"], ["cachyos", CACHYOS, "CachyOS's", "CachyOS's config"]].map(async ([, text, whose, says]) => {
    const s = world(t, { zshrc: text })
    const r = await go(s, ["Zsh", "enter", "yes"])
    assert.equal(r.status, 0, r.out)
    assert.match(r.seen[1], new RegExp("There is a ~/\\.zshrc already\\.\\n\\n {4}› Keep mine +" + whose + " stays as it is\\n {6}Use Nagi's +Yours is saved beside it\\n"))
    assert.deepEqual(changing(s), ["sudo -v", "sudo pacman -S --needed --noconfirm -- zsh", "chsh -s /usr/bin/zsh"])
    assert.deepEqual([readFileSync(s.rc, "utf8"), s.backups()], [text, []])
    assert.equal(s.run(["login-shell"]).stdout, "Zsh, with " + says + "\n")
    // now that Zsh is the shell, keeping it is nothing at all
    const n = changing(s).length
    assert.match((await go(s, ["Zsh", "enter"])).out, /Nothing to change/)
    assert.equal(changing(s).length, n)
  }))
})

test("Use Nagi's: the old one is beside it, with its date; Back changes the answer", async t => {
  const s = world(t, { now: "zsh", have: NAGIS, zshrc: MINE })
  chmodSync(s.rc, 0o600)
  const r = await go(s, ["Zsh", "back", "Zsh", "Use Nagi's", "no", "Use Nagi's", "yes"])
  assert.equal(r.status, 0, r.out)
  assert.deepEqual(changing(s), [])
  const [copy] = s.backups()
  assert.match(copy, /^\.zshrc\.backup-\d{4}-\d\d-\d\d-\d{4}$/)
  assert.equal(readFileSync(join(s.home, copy), "utf8"), MINE)
  assert.equal(statSync(s.rc).mode & 0o777, 0o600)
  assert.ok(readFileSync(s.rc, "utf8").endsWith(LINE + "\n"))
  assert.ok(r.out.includes("Your ~/.zshrc is now ~/" + copy))
  // again in the same minute: a second copy, not over the first
  writeFileSync(s.rc, CACHYOS)
  await go(s, ["Zsh", "Use Nagi's", "yes"])
  assert.equal(s.backups().length, 2)
  assert.equal(readFileSync(join(s.home, copy), "utf8"), MINE)
})

test("an empty one is written with no question", async t => {
  const s = world(t, { now: "zsh", have: NAGIS, zshrc: "" })
  const r = await go(s, ["Zsh", "yes"])
  assert.equal(r.status, 0, r.out)
  assert.ok(readFileSync(s.rc, "utf8").includes(LINE))
  assert.deepEqual(s.backups(), [])
})

test("a link is not written: the line is shown, whole; one that loads Nagi's already is done", async t => {
  const s = world(t, { now: "zsh", have: NAGIS })
  const repo = join(s.dir, "dotfiles-zshrc")
  writeFileSync(repo, MINE)
  symlinkSync(repo, s.rc)
  const r = await go(s, ["Zsh", "Use Nagi's", "yes"], { columns: 60 })
  assert.equal(r.status, 0, r.out)
  assert.ok(r.out.includes("\n" + LINE + "\n") && r.out.includes("it is a link"), r.out)
  assert.deepEqual([lstatSync(s.rc).isSymbolicLink(), readFileSync(repo, "utf8"), s.backups()], [true, MINE, []])
  writeFileSync(repo, LINE + "\n" + MINE)
  assert.match((await go(s, ["Zsh"])).out, /Nothing to change/)
  // commented out, it isn't loaded
  writeFileSync(repo, "# " + LINE + "\n" + MINE)
  assert.equal(s.run(["login-shell"]).stdout, "Zsh, with your own ~/.zshrc\n")
})

test("a dangling link, and a folder: neither is written", async t => {
  const s = world(t, { now: "zsh", have: NAGIS })
  symlinkSync(join(s.dir, "gone"), s.rc)
  const r = await go(s, ["Zsh", "Use Nagi's", "yes"])
  assert.ok(r.out.includes(LINE), r.out)
  assert.ok(!existsSync(join(s.dir, "gone")))
  const d = world(t, { now: "zsh", have: NAGIS })
  mkdirSync(d.rc)
  assert.ok((await go(d, ["Zsh", "Use Nagi's", "yes"])).out.includes("it is not a file"))
})

test("each shell in use: kept, it is nothing; Fish and Bash leave the ~/.zshrc and the packages", async t => {
  await Promise.all(["zsh", "fish", "bash"].map(async now => {
    const s = world(t, { now, have: [...NAGIS, "fish"], zshrc: LINE + "\n" })
    const r = await go(s, ["enter"])
    assert.match(r.seen[0], new RegExp("› " + now[0].toUpperCase() + now.slice(1) + " .* in use\\n"))
    assert.match(r.out, /Nothing to change/)
    assert.deepEqual(changing(s), [])
    if (now !== "zsh") return assert.equal(s.run(["login-shell"]).stdout, { fish: "Fish\n", bash: "Bash\n" }[now])
    const f = await go(s, ["Fish", "yes"])
    assert.equal(f.status, 0, f.out)
    assert.deepEqual([changing(s), readFileSync(s.rc, "utf8")], [["chsh -s /usr/bin/fish"], LINE + "\n"])
  }))
})

test("a shell that is none of the three is there, in use", async t => {
  const s = world(t, { now: "nu" })
  const r = await go(s, ["enter"])
  assert.match(r.seen[0], /› Nu +The one you have, as it is +in use\n/)
  assert.match(r.out, /Nothing to change/)
})

test("chsh fails or is cancelled: the old shell stays and it says so", async t => {
  await Promise.all([["chshDenied", /chsh said no/], ["chshDies", /cancelled/]].map(async ([k, why]) => {
    const s = world(t, { have: NAGIS, edit: st => { st[k] = true } })
    const r = await go(s, ["Zsh", "yes"])
    assert.equal(r.status, 1, r.out)
    assert.match(r.out, why)
    assert.match(r.out, /✗ Shell[\s\S]*Bash stays your login shell\n[\s\S]*Try again: nagi login-shell setup\n/)
    assert.equal(s.shell(), "/usr/bin/bash")
  }))
})

test("the wrong sudo password: nothing at all; one package that fails: the rest, and why", async t => {
  const s = world(t, { edit: st => { st.sudoDenied = true } })
  const r = await go(s, ["Zsh", "yes"])
  assert.equal(r.status, 1)
  assert.match(r.out, /nothing was changed/)
  assert.deepEqual([existsSync(s.rc), s.shell()], [false, "/usr/bin/bash"])

  const p = world(t, { edit: (st, db) => { db.sync.find(x => x.name === "zsh-autosuggestions").fails = "error: failed to commit transaction (conflicting files)" } })
  const q = await go(p, ["Zsh", "yes"])
  assert.equal(q.status, 1)
  assert.match(q.out, /✗ Shell[\s\S]*zsh-autosuggestions: conflict/)
  assert.deepEqual([existsSync(p.rc), p.shell()], [true, "/usr/bin/zsh"])

  const z = world(t, { edit: (st, db) => { db.sync.find(x => x.name === "zsh").fails = "error: failed to commit transaction (conflicting files)" } })
  await go(z, ["Zsh", "yes"])
  assert.deepEqual([existsSync(z.rc), z.shell()], [false, "/usr/bin/bash"])
})

test("a shell that is not in /etc/shells is never set", async t => {
  const s = world(t, { have: ["fish"] })
  writeFileSync(join(s.env.NAGI_SYSROOT, "etc/shells"), "/bin/bash\n#/usr/bin/fish\n/usr/local/bin/fish\n")
  const r = await go(s, ["Fish", "yes"])
  assert.equal(r.status, 1)
  assert.match(r.out, /Fish is not in \/etc\/shells/)
  assert.deepEqual(changing(s), [])
})

test("cancelled anywhere: 130, nothing done; a narrow window says it all", async t => {
  const s = world(t, { zshrc: MINE }), before = files(s.home)
  for (const given of [["cancel"], ["Zsh", "cancel"], ["Zsh", "enter", "cancel"], ["back"]]) {
    const r = await go(s, given, { columns: 40, rows: 16 })
    assert.deepEqual([r.status, r.out], [130, "Cancelled.\n"])
    for (const text of r.seen) for (const l of text.split("\n")) assert.ok(l.length <= 40, l)
  }
  assert.deepEqual([changing(s), files(s.home)], [[], before])
  assert.match(s.run(["login-shell", "setup"]).stderr, /asks in a terminal/)
  assert.match(s.run(["login-shell", "x"]).stderr, /usage/)
})

test("a nested session with the real home is refused", async t => {
  const s = world(t), m = terminal(t, [nagi, "login-shell", "setup"], { env: { ...s.env, NAGI_NESTED: "1", HOME: userInfo().homedir } })
  assert.equal((await m.ended()).status, 1)
  assert.match(m.raw, /nested: refused, HOME is the real one/)
})

test("the login shell's package is not removed", async t => {
  const s = world(t, { now: "zsh", have: ["zsh"], edit: (st, db) => { (db.owners ||= {})["/usr/bin/zsh"] = "zsh" } })
  const r = s.run(["remove", "package", "zsh"], [])
  assert.match(r.all, /login shell/)
  assert.ok(s.read().pkgdb.installed.zsh)
})
