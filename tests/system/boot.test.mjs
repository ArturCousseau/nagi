// boot.sh from a server of this machine, with the package `nagi-dev release build` makes: `curl | bash`
// in a terminal, broken downloads, what is in ~/.local/share/nagi already, a clone in use. The system
// is the fake one (tests/install-world.mjs); nothing comes from the network.
import "../env-guard.mjs"
import { after, before, suite, test } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { buildPackage } from "../release/build.mjs"
import { changing, exe, repo, setup, tree } from "../install-world.mjs"

// what GitHub answers to <repository>/releases/latest, by the repository's name: a redirect (to a path of the
// same repository, or a whole address), a status, or nothing at all. As seen on github.com (58a): no release, or only
// drafts and pre-releases, leads to /releases
const LATEST = { none: "/releases", r100: "/releases/tag/v1.0.0", r101: "/releases/tag/v1.0.1", s403: 403, s404: 404, s429: 429, s500: 500, s200: 200,
  login: "http://10.0.0.1/login", moved: "/releases/tag/", other: "http://127.0.0.1:1/x/releases/tag/v1.0.0", elsewhere: "/tags",
  evil1: "/releases/tag/../../../../evil/repo/archive/v1", evil2: "/releases/tag/v1;touch%20x", evil3: "/releases/tag/-rf", evil4: "/releases/tag/$(id)", evil5: "/releases/tag/v1?x=1",
  gone: "/releases/tag/v7.7.7", busy: "/releases/tag/v1.0.0" }
// the package's own number, older than those releases whatever this checkout's VERSION says
const FIRST = "0.9.0"
const script = readFileSync(join(repo, "boot.sh"), "utf8")
const asked = []
let top, server, at, commit, busy = 0
before(async () => {
  top = mkdtempSync(join(tmpdir(), "nagi-boot-"))
  const p = buildPackage(top, FIRST)
  commit = p.commit
  const pkg = readFileSync(p.file)
  // the same with another commit: the next version
  const next = join(top, "next")
  mkdirSync(next)
  spawnSync("tar", ["-xzf", p.file, "-C", next, "--strip-components=1"])
  writeFileSync(join(next, "COMMIT"), "f".repeat(40) + "\n")
  assert.equal(spawnSync("tar", ["-czf", join(top, "next.tar.gz"), "-C", top, "next"]).status, 0)
  // the releases, and main after one of them (the same VERSION, another commit)
  const versions = {}
  for (const [ref, number, sha] of [["v1.0.0", "1.0.0", "a"], ["v1.0.1", "1.0.1", "b"], ["ahead", "1.0.0", "c"]]) {
    writeFileSync(join(next, "VERSION"), number + "\n")
    writeFileSync(join(next, "COMMIT"), sha.repeat(40) + "\n")
    assert.equal(spawnSync("tar", ["-czf", join(top, ref + ".tar.gz"), "-C", top, "next"]).status, 0)
    versions[ref] = readFileSync(join(top, ref + ".tar.gz"))
  }
  const archives = { main: pkg, [commit]: pkg, "v1.0.0": versions["v1.0.0"], "refs/tags/v1.0.0": versions["v1.0.0"], "refs/tags/v1.0.1": versions["v1.0.1"], ahead: versions.ahead }
  // a real archive that isn't Nagi
  assert.equal(spawnSync("tar", ["-czf", join(top, "other.tar.gz"), "-C", top, "out"]).status, 0)
  const files = { "/boot.sh": script, "/nagi.tar.gz": pkg, "/next.tar.gz": readFileSync(join(top, "next.tar.gz")), "/other.tar.gz": readFileSync(join(top, "other.tar.gz")),
    "/half.tar.gz": pkg.subarray(0, pkg.length >> 1), "/login.tar.gz": "<html>Sign in</html>" }
  server = createServer((q, r) => {
    if (q.url === "/cut.tar.gz") { r.writeHead(200, { "content-length": pkg.length }); r.write(pkg.subarray(0, 100000)); return setTimeout(() => r.destroy(), 50) }
    const [, gh, name, rest] = q.url.match(/^\/(gh)\/(\w+)\/(.*)$/) || []
    if (gh) {
      asked.push(name + " " + rest)
      if (rest === "releases/latest") {
        const a = LATEST[name]
        if (typeof a === "number") { r.writeHead(a); return r.end("") }
        r.writeHead(302, { location: a.startsWith("/") ? `${at}/gh/${name}${a}` : a })
        return r.end()
      }
      const body = archives[rest.replace(/^archive\/|\.tar\.gz$/g, "")]
      r.writeHead(name === "busy" ? busy : body ? 200 : 404)
      return r.end(body && name !== "busy" ? body : "")
    }
    if (!files[q.url]) { r.writeHead(404); return r.end("Not Found") }
    r.writeHead(200, { "content-length": Buffer.byteLength(files[q.url]) })
    r.end(files[q.url])
  })
  await new Promise(done => server.listen(0, "127.0.0.1", done))
  at = "http://127.0.0.1:" + server.address().port
})
after(() => { server.closeAllConnections(); server.close(); rmSync(top, { recursive: true, force: true }) })

function machine(t, opt) {
  const s = setup(t, opt)
  // curl: the real one for this test's server only
  exe(join(s.dir, "curl/curl"), `for a in "$@"; do [[ $a != http://127.0.0.1:* ]] || exec /usr/bin/curl --noproxy '*' "$@"; done; exec ${join(s.fakes, "curl")} "$@"`)
  const env = { PATH: join(s.dir, "curl") + ":" + s.env.PATH, NAGI_BOOT_URL: at + "/nagi.tar.gz", NAGI_GITHUB: at + "/gh/none" }
  const base = join(s.home, ".local/share/nagi")
  return { ...s, base, env, app: join(base, "app"),
    boot: (args = ["--dry-run"], extra) => s.start("bash", ["-c", `curl -fsSL ${at}/boot.sh | setsid bash -s -- "$@"`, "-", ...args], { ...env, ...extra }) }
}
const text = r => r.stdout + r.stderr

suite("boot.sh", { concurrency: 4 }, () => {
test("curl | bash in a terminal: the installer has the keyboard", async t => {
  const s = machine(t)
  const x = s.screen(["bash", "-c", `curl -fsSL ${at}/boot.sh | bash`], { extra: s.env })
  await x.until(() => x.screen.button === "Install" && /Details +Cancel/.test(x.screen.text), "the first page", 60000)
  await x.press("right", "enter")
  await x.until(() => /Details\n[\s\S]*Packages[\s\S]*scroll/.test(x.screen.text), "Details")
  await x.press("esc")
  await x.until(() => x.screen.button === "Details", "the first page again")
  await x.press("right")
  await x.until(() => x.screen.button === "Cancel", "Cancel")
  await x.press("enter")
  const end = await x.ended()
  assert.ok(end.restored)
  assert.match(x.screen.text, /Nothing was changed/)
  assert.deepEqual(readdirSync(s.base), ["app"])
  assert.deepEqual(s.calls().filter(changing), [])
})

test("a whole installation from it; again with the same version, and with the next one", async t => {
  const s = machine(t)
  // what a person has there already
  for (const [f, what] of [["wallpapers/mine.png", "png"], [join("extras", "mine", "state.json"), "{}"]]) {
    mkdirSync(join(s.base, f, ".."), { recursive: true })
    writeFileSync(join(s.base, f), what)
  }
  const mine = () => ["wallpapers", "extras"].map(d => tree(join(s.base, d)))
  const before = mine()
  let r = await s.boot(["--yes"])
  assert.equal(r.status, 0, text(r))
  assert.equal(readlinkSync(join(s.home, ".local/bin/nagi")), join(s.app, "bin/nagi"))
  assert.ok(readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8").includes(`dofile("${s.app}/default/hypr/hyprland.lua")`))
  assert.deepEqual([existsSync(join(s.app, "tests")), readFileSync(join(s.app, "COMMIT"), "utf8").trim()], [false, commit])
  const d = JSON.parse(s.run(join(s.app, "bin/nagi"), ["doctor", "--json"]).stdout).checks.find(c => c.id === "source")
  assert.equal(d.status, "ok")
  assert.match(d.text, /^Nagi is a release: .*\/app \(/)
  r = await s.boot(["--yes"])
  assert.equal(r.status, 0, text(r))
  assert.match(text(r), /It is the version already here[\s\S]*Everything is in place/)
  assert.deepEqual(readdirSync(s.base).sort(), ["app", "extras", "wallpapers"])
  for (let i = 0; i < 2; i++) {
    r = await s.boot(["--dry-run"], { NAGI_BOOT_URL: at + (i ? "/nagi.tar.gz" : "/next.tar.gz") })
    assert.equal(r.status, 0, text(r))
    assert.deepEqual(readdirSync(s.base).sort(), ["app", "app.previous", "extras", "wallpapers"])
    assert.deepEqual([s.app, s.app + ".previous"].map(f => readFileSync(join(f, "COMMIT"), "utf8")[0] === "f"), i ? [false, true] : [true, false])
  }
  assert.deepEqual(mine(), before)
})

test("a download that breaks leaves what was there", async t => {
  const s = machine(t)
  mkdirSync(s.app, { recursive: true })
  writeFileSync(join(s.app, "VERSION"), "old\n")
  for (const [url, says] of [["/cut.tar.gz", /stopped in the middle/], ["/half.tar.gz", /not whole/], ["/login.tar.gz", /not whole/], ["/other.tar.gz", /not whole/], ["/none.tar.gz", /There is no Nagi at/]]) {
    const r = await s.boot(["--yes"], { NAGI_BOOT_URL: at + url })
    assert.equal(r.status, 1, url)
    assert.match(text(r), says)
  }
  const r = await s.boot(["--yes"], { NAGI_BOOT_URL: "http://127.0.0.1:1/x.tar.gz" })
  assert.match(text(r), /No connection[\s\S]*nmtui/)
  assert.deepEqual(tree(s.base), ["app/", "app/VERSION = old\n"])
  assert.deepEqual(s.calls().filter(changing), [])
})

test("the script itself cut anywhere runs nothing", async t => {
  const s = machine(t)
  // every line's start, and every byte of the last line
  const cuts = [...script.matchAll(/\n/g)].map(m => m.index + 1).filter((n, i) => i % 6 === 0 && n <= script.lastIndexOf("\n[[ -n"))
  const last = script.lastIndexOf("\n[[ -n") + 1
  for (let n = last - 3; n < script.lastIndexOf("boot_nagi") + "boot_nagi".length; n++) cuts.push(n)
  const all = await Promise.all(cuts.map(n => {
    writeFileSync(join(s.dir, "cut-" + n), script.slice(0, n))
    return s.start("bash", ["-c", `bash <"${join(s.dir, "cut-" + n)}"`], s.env)
  }))
  assert.ok(all.length > 20)
  assert.deepEqual(readdirSync(s.home), [])
  assert.deepEqual(s.calls(), [])
})

test("a clone is never touched: in use by the session, by its config, or in app itself", async t => {
  const s = machine(t)
  const clone = join(s.home, "code/nagi")
  mkdirSync(join(clone, ".git"), { recursive: true })
  const says = async extra => {
    const r = await s.boot(["--yes"], extra)
    assert.equal(r.status, 1)
    assert.match(text(r), /runs here from a clone, .*and that stays as it is/)
    assert.ok(!readdirSync(join(s.home)).includes(".local") || !existsSync(s.base) || readdirSync(s.base).join() === "app")
  }
  await says({ NAGI_PATH: clone })
  mkdirSync(join(s.config, "hypr"), { recursive: true })
  writeFileSync(join(s.config, "hypr/hyprland.lua"), `dofile("${clone}/default/hypr/hyprland.lua")\n`)
  await says()
  rmSync(s.config, { recursive: true })
  mkdirSync(join(s.app, ".git"), { recursive: true })
  await says()
  assert.deepEqual(tree(s.app), [".git/"])
})

// a boot.sh that downloads from the pretend GitHub <name>
const from = (name, extra) => ({ NAGI_BOOT_URL: "", NAGI_GITHUB: `${at}/gh/${name}`, ...extra })
const version = s => readFileSync(join(s.app, "VERSION"), "utf8").trim()

test("the newest release; main while there is none; NAGI_REF over both", async t => {
  const s = machine(t)
  const says = async (name, ref, line, arrow, ahead) => {
    const r = await s.boot(["--dry-run"], from(name, ref ? { NAGI_REF: ref } : {})), out = text(r)
    assert.equal(r.status, 0, out)
    assert.ok(out.includes(`  Downloading Nagi ${line}...\n`), out)
    if (arrow) assert.ok(out.includes(`  Nagi ${arrow}\n`), out); else assert.doesNotMatch(out, / → \d/)
    assert.equal(/this goes back to it\.\n {2}To stay on main, end the command with: \| NAGI_REF=main bash\n {2}To undo it afterwards: nagi update nagi --undo\n/.test(out), !!ahead, out)
    return out
  }
  const old = `${FIRST} (${commit.slice(0, 7)})`
  // the first time, no release; the first release; the next one; the same again
  await says("none", "", "(main: there is no release yet)")
  await says("r100", "", "1.0.0", `${old} → 1.0.0 (aaaaaaa)`)
  await says("r101", "", "1.0.1", "1.0.0 (aaaaaaa) → 1.0.1 (bbbbbbb)")
  assert.match(await says("r101", "", "1.0.1"), /already here/)
  // a tag, a branch ahead of the release, and back from it; a commit; main
  await says("r101", "v1.0.0", "(v1.0.0)", "1.0.1 (bbbbbbb) → 1.0.0 (aaaaaaa)")
  await says("r100", "ahead", "(ahead)", "1.0.0 (aaaaaaa) → 1.0.0 (ccccccc)")
  await says("r100", "", "1.0.0", "1.0.0 (ccccccc) → 1.0.0 (aaaaaaa)", true)
  // main again, and the next release is newer than it: nothing goes back
  await says("r100", "ahead", "(ahead)", "1.0.0 (aaaaaaa) → 1.0.0 (ccccccc)")
  await says("r101", "", "1.0.1", "1.0.0 (ccccccc) → 1.0.1 (bbbbbbb)")
  await says("r101", commit, `(${commit})`, `1.0.1 (bbbbbbb) → ${old}`)
  await says("chosen", "main", "(main)")
  assert.ok(!asked.includes("chosen releases/latest"), "a chosen one asks nothing")
  // a file changed in it: a whole copy
  writeFileSync(join(s.app, "README.md"), "x")
  assert.match(await says("none", "", "(main: there is no release yet)"), /files in it were changed/)
  assert.deepEqual(readdirSync(s.base).sort(), ["app", "app.previous"])
})

test("the newest release can't be known, or can't be downloaded: it stops, never main", async t => {
  const s = machine(t)
  mkdirSync(s.app, { recursive: true })
  writeFileSync(join(s.app, "VERSION"), "old\n")
  const wrong = { s403: /no more requests/, s429: /no more requests/, s404: /There is no Nagi at/, s500: /GitHub has a problem \(500\)/ }
  for (const n of ["s200", "login", "moved", "other", "elsewhere", "evil1", "evil2", "evil3", "evil4", "evil5"]) wrong[n] = /makes no sense/
  await Promise.all(Object.entries(wrong).map(async ([name, why]) => {
    const r = await s.boot(["--yes"], from(name))
    assert.equal(r.status, 1, name + text(r))
    assert.match(text(r), why)
    assert.match(text(r), /Nothing was changed[\s\S]*ends with: \| NAGI_REF=main bash/)
  }))
  const off = await s.boot(["--yes"], from("none", { NAGI_GITHUB: "http://127.0.0.1:1/x" }))
  assert.equal(off.status, 1)
  assert.match(text(off), /No connection to ask GitHub[\s\S]*nmtui/)
  assert.ok(!asked.some(a => a.includes("archive") && a.split(" ")[0] in wrong), asked.join("\n"))
  const gone = await s.boot(["--yes"], from("gone"))
  assert.equal(gone.status, 1)
  assert.match(text(gone), /There is no Nagi at .*refs\/tags\/v7\.7\.7/)
  assert.doesNotMatch(text(gone), /NAGI_REF right/)
  for (busy of [403, 500]) assert.match(text(await s.boot(["--yes"], from("busy"))), new RegExp(`GitHub answered ${busy}`))
  assert.deepEqual(tree(s.base), ["app/", "app/VERSION = old\n"])
  assert.deepEqual(s.calls().filter(changing), [])
})

test("an installation that stops, and a new release before the next try: it goes on with that one", async t => {
  const s = machine(t)
  s.set({ syuFails: true })
  const r = await s.boot(["--yes"], from("r100"))
  assert.notEqual(r.status, 0, text(r))
  assert.equal(version(s), "1.0.0")
  s.set({ syuFails: false })
  const again = await s.boot(["--yes"], from("r101"))
  assert.equal(again.status, 0, text(again))
  assert.match(text(again), /Nagi 1\.0\.0 \(aaaaaaa\) → 1\.0\.1 \(bbbbbbb\)/)
  assert.equal(version(s), "1.0.1")
  assert.equal(readlinkSync(join(s.home, ".local/bin/nagi")), join(s.app, "bin/nagi"))
  // 1.0.1 is no reason for the doctor to say anything new
  const doctor = JSON.parse(s.run(join(s.app, "bin/nagi"), ["doctor", "--json"]).stdout).checks
  assert.deepEqual(["source", "greeter-copy"].map(id => doctor.find(c => c.id === id)?.status), ["ok", "ok"])
  assert.match(s.run(join(s.app, "bin/nagi"), ["--version"]).stdout, /^nagi 1\.0\.1$/m)
})

test("back from main to the release: the first page keeps what boot.sh said, and nagi update nagi --undo brings main back", async t => {
  const s = machine(t)
  const first = await s.boot(["--yes"], from("r100", { NAGI_REF: "ahead" }))
  assert.equal(first.status, 0, text(first))
  s.run("systemctl", ["--user", "start", "nagi-shell.service"])
  const main = tree(s.app), sha = d => readFileSync(join(d, "COMMIT"), "utf8")[0]
  const mine = () => tree(s.config)
  const config = mine()
  const x = s.screen(["bash", "-c", `curl -fsSL ${at}/boot.sh | bash`], { extra: { ...s.env, ...from("r100") } })
  await x.until(() => x.screen.button === "Check" && /Details +Cancel/.test(x.screen.text), "the first page", 60000)
  assert.match(x.screen.text, /Nagi 1\.0\.0 \(ccccccc\) → 1\.0\.0 \(aaaaaaa\)\n[\s\S]*this goes back to it\.[\s\S]*NAGI_REF=main bash[\s\S]*nagi update nagi --undo/)
  await x.press("right", "right", "enter")
  await x.ended()
  // the command it names, typed as a person would: after a Cancel, and after the whole installation
  const undo = async () => {
    assert.deepEqual([sha(s.app), sha(s.app + ".previous")], ["a", "c"])
    s.forget()
    const r = await s.start("bash", ["-c", "nagi update nagi --undo"], { ...s.env, ...from("r100"), PATH: join(s.home, ".local/bin") + ":" + s.env.PATH,
      WAYLAND_DISPLAY: "wayland-nagi-test", NAGI_UPDATE_SETTLE: "0", NAGI_SHELL_STOP_TIMEOUT: "1" }, "y\n")
    assert.equal(r.status, 0, text(r))
    assert.match(r.stdout, /Nagi is now 1\.0\.0 \(ccccccc\)/)
    assert.deepEqual([sha(s.app), sha(s.app + ".previous")], ["c", "a"])
    assert.deepEqual(tree(s.app), main, "the very main that was there")
    assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
    assert.deepEqual(mine(), config)
  }
  await undo()
  const whole = await s.boot(["--yes"], from("r100"))
  assert.equal(whole.status, 0, text(whole))
  await undo()
})

test("NAGI_REF chooses the branch or the tag; another system stops", async t => {
  const s = machine(t)
  exe(join(s.dir, "curl/curl"), 'printf "%s\\n" "${@: -1}" >>"$HOME/urls"; exit 6')
  const direct = extra => s.start("bash", [join(repo, "boot.sh")], { ...s.env, NAGI_BOOT_URL: "", NAGI_GITHUB: "", ...extra })
  assert.match(text(await direct()), /No connection/)
  await direct({ NAGI_REF: "main" })
  await direct({ NAGI_REF: "task/51a" })
  await direct({ NAGI_REF: "v0.9.0" })
  assert.deepEqual(readFileSync(join(s.home, "urls"), "utf8").trim().split("\n"),
    ["releases/latest", ...["main", "task/51a", "v0.9.0"].map(r => `archive/${r}.tar.gz`)].map(p => "https://github.com/ArturCousseau/nagi/" + p))
  for (const bad of ["../../x", "-x", "a b", "a;b"]) assert.match(text(await direct({ NAGI_REF: bad })), /not a branch/)
  writeFileSync(join(s.sys, "etc/os-release"), "ID=arch\n")
  assert.match(text(await direct()), /only on CachyOS/)
})
})
