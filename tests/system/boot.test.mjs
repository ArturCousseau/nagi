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

const script = readFileSync(join(repo, "boot.sh"), "utf8")
let top, server, at, commit
before(async () => {
  top = mkdtempSync(join(tmpdir(), "nagi-boot-"))
  const p = buildPackage(top)
  commit = p.commit
  const pkg = readFileSync(p.file)
  // the same with another commit: the next version
  const next = join(top, "next")
  mkdirSync(next)
  spawnSync("tar", ["-xzf", p.file, "-C", next, "--strip-components=1"])
  writeFileSync(join(next, "COMMIT"), "f".repeat(40) + "\n")
  assert.equal(spawnSync("tar", ["-czf", join(top, "next.tar.gz"), "-C", top, "next"]).status, 0)
  // a real archive that isn't Nagi
  assert.equal(spawnSync("tar", ["-czf", join(top, "other.tar.gz"), "-C", top, "out"]).status, 0)
  const files = { "/boot.sh": script, "/nagi.tar.gz": pkg, "/next.tar.gz": readFileSync(join(top, "next.tar.gz")), "/other.tar.gz": readFileSync(join(top, "other.tar.gz")),
    "/half.tar.gz": pkg.subarray(0, pkg.length >> 1), "/login.tar.gz": "<html>Sign in</html>" }
  server = createServer((q, r) => {
    if (q.url === "/cut.tar.gz") { r.writeHead(200, { "content-length": pkg.length }); r.write(pkg.subarray(0, 100000)); return setTimeout(() => r.destroy(), 50) }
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
  const env = { PATH: join(s.dir, "curl") + ":" + s.env.PATH, NAGI_BOOT_URL: at + "/nagi.tar.gz" }
  const base = join(s.home, ".local/share/nagi")
  return { ...s, base, env, app: join(base, "app"),
    boot: (args = ["--dry-run"], extra) => s.start("bash", ["-c", `curl -fsSL ${at}/boot.sh | setsid bash -s -- "$@"`, "-", ...args], { ...env, ...extra }) }
}
const text = r => r.stdout + r.stderr

suite("boot.sh", { concurrency: 4 }, () => {
test("curl | bash in a terminal: the installer has the keyboard", async t => {
  const s = machine(t)
  const x = s.screen(["bash", "-c", `curl -fsSL ${at}/boot.sh | bash`], { extra: s.env })
  await x.until(() => /> Install +Details +Cancel/.test(x.screen.text), "the first page", 60000)
  await x.press("right", "enter")
  await x.until(() => /Details\n[\s\S]*Packages[\s\S]*scroll/.test(x.screen.text), "Details")
  await x.press("esc", "right", "enter")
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

test("NAGI_REF chooses the branch or the tag; another system stops", async t => {
  const s = machine(t)
  exe(join(s.dir, "curl/curl"), 'printf "%s\\n" "${@: -1}" >>"$HOME/urls"; exit 6')
  const direct = extra => s.start("bash", [join(repo, "boot.sh")], { ...s.env, NAGI_BOOT_URL: "", ...extra })
  assert.match(text(await direct()), /No connection/)
  await direct({ NAGI_REF: "task/51a" })
  await direct({ NAGI_REF: "v0.9.0" })
  assert.deepEqual(readFileSync(join(s.home, "urls"), "utf8").trim().split("\n"), ["main", "task/51a", "v0.9.0"].map(r => `https://github.com/ArturCousseau/nagi/archive/${r}.tar.gz`))
  for (const bad of ["../../x", "-x", "a b", "a;b"]) assert.match(text(await direct({ NAGI_REF: bad })), /not a branch/)
  writeFileSync(join(s.sys, "etc/os-release"), "ID=arch\n")
  assert.match(text(await direct()), /only on CachyOS/)
})
})
