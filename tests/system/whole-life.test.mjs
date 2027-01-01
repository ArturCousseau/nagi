// Nagi's whole life on one pretend machine: boot.sh, install.sh, the first login (as the session starts it),
// an update to a new version and back. One HOME from the first to the last step; GitHub is a server of this
// machine, the system is the fake one.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { buildPackage } from "../release/build.mjs"
import { handed } from "../hypr-exec.mjs"
import { exe, repo, setup, tree } from "../install-world.mjs"

const NEW = "f".repeat(40)
const lua = ["lua", "lua5.4", "luajit"].find(l => spawnSync("sh", ["-c", "command -v " + l]).status === 0)
const { apps } = JSON.parse(readFileSync(join(repo, "default/nagi/apps.json"), "utf8"))

test("boot.sh, install.sh, the first login, a new version, and back", { skip: !lua }, async t => {
  // GitHub: this version, then a new one
  const top = mkdtempSync(join(tmpdir(), "nagi-life-"))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  const p = buildPackage(top), next = join(top, "next")
  mkdirSync(next)
  spawnSync("tar", ["-xzf", p.file, "-C", next, "--strip-components=1"])
  writeFileSync(join(next, "COMMIT"), NEW + "\n")
  writeFileSync(join(next, "packages.txt"), readFileSync(join(next, "packages.txt"), "utf8") + "nagi-new-tool   # a new thing\n")
  assert.equal(spawnSync("tar", ["-czf", next + ".tar.gz", "-C", top, "next"]).status, 0)
  let main = p.commit
  const server = createServer((q, r) => {
    const say = (status, body) => { r.writeHead(status, { "content-length": Buffer.byteLength(body) }); r.end(body) }
    if (q.url === "/boot.sh") return say(200, readFileSync(join(repo, "boot.sh")))
    if (q.url === "/api/commits/main") return say(200, main)
    if (q.url.startsWith("/api/compare/")) return say(200, JSON.stringify({ status: "ahead", ahead_by: 3 }))
    if (q.url === "/site/releases/latest") { r.writeHead(302, { location: at + "/site/releases" }); return r.end() }
    if (q.url.startsWith("/site/archive/")) return say(200, readFileSync(main === NEW ? next + ".tar.gz" : p.file))
    say(404, "{}")
  })
  await new Promise(done => server.listen(0, "127.0.0.1", done))
  t.after(() => { server.closeAllConnections(); server.close() })
  const at = "http://127.0.0.1:" + server.address().port

  const s = setup(t), app = join(s.home, ".local/share/nagi/app"), mark = join(s.home, ".local/state/nagi/first-login")
  exe(join(s.dir, "curl/curl"), `for a in "$@"; do [[ $a != http://127.0.0.1:* ]] || exec /usr/bin/curl --noproxy '*' "$@"; done; exec ${join(s.fakes, "curl")} "$@"`)
  exe(join(s.dir, "curl/xdg-terminal-exec"), `[[ $1 == --print-id ]] && exit 1; echo "$@" >>"${s.dir}/windows"`)
  // the terminal that the welcome sets as the default: the next windows are its
  exe(join(s.dir, "curl/test-terminal"), `echo "$@" >>"${s.dir}/windows"`)
  const env = { PATH: [join(s.dir, "curl"), join(s.home, ".local/bin"), s.env.PATH].join(":"), NAGI_GITHUB: at + "/site", NAGI_GITHUB_API: at + "/api",
    WAYLAND_DISPLAY: "wayland-nagi-test", NAGI_UPDATE_SETTLE: "0", NAGI_SHELL_STOP_TIMEOUT: "1", NAGI_WELCOME_SETTLE: "0.1", NAGI_WELCOME_WAIT: "1" }
  const sha = d => readFileSync(join(d, "COMMIT"), "utf8").trim()

  // 1. the one command
  const bootSh = () => s.start("bash", ["-c", `curl -fsSL ${at}/boot.sh | setsid bash -s -- --yes`], { ...env, WAYLAND_DISPLAY: "" })
  const boot = await bootSh()
  assert.equal(boot.status, 0, boot.stdout + boot.stderr)
  assert.equal(sha(app), p.commit)
  assert.ok(existsSync(mark), "the first login is marked")

  // 2. the restart; the session begins with the commands of the installed autostart.lua
  const st = { pkgdb: { sync: [], aur: [], installed: {} }, ...s.state() }
  for (const a of apps) {
    const entry = { id: a.desktop, name: a.name, mime: [], categories: a.type === "terminal" ? "System;TerminalEmulator;" : "", exec: a.type === "terminal" ? "test-terminal" : "sh" }
    if (a.source === "repos") st.pkgdb.sync.push({ repo: "extra", name: a.package, version: "1-1", size: 1000, deps: [], desktop: entry })
    else st.pkgdb.aur.push({ name: a.package, version: "1-1", votes: 8, deps: [], make: [], desktop: entry })
  }
  for (const name of ["nagi-new-tool", "xdg-terminal-exec", "gvfs"]) st.pkgdb.sync.push({ repo: "extra", name, version: "1-1", size: 1000, deps: [] })
  s.set({ pkgdb: st.pkgdb, layers: ["nagi-bar", "nagi-dock"] })
  for (const args of [["start", "NetworkManager.service"], ["enable", "--now", "limine-snapper-sync.service"], ["--user", "start", "nagi-shell.service"]]) s.run("systemctl", args)
  const login = async () => {
    const code = `local c = {}; hl = { on = function(_, f) start = f end, exec_cmd = function(x) c[#c + 1] = x end }
nagi_path = "${app}"; dofile(nagi_path .. "/default/hypr/autostart.lua"); start()
for _, x in ipairs(c) do if x:find("welcome", 1, true) then io.write(x) end end`
    const command = spawnSync(lua, ["-e", code], { env: { ...s.env, ...env }, encoding: "utf8" }).stdout
    assert.ok(command)
    s.run("sh", ["-c", handed(command)], env)
    await new Promise(done => setTimeout(done, 500))   // the window opens on its own
    return existsSync(join(s.dir, "windows")) ? readFileSync(join(s.dir, "windows"), "utf8").trim().split("\n").length : 0
  }
  assert.equal(await login(), 1)
  const m = s.screen([join(app, "bin/nagi"), "welcome"], { extra: env, rows: 30, columns: 110 })
  await m.sees("Start")
  for (let i = 0; i < 10; i++) await m.step("enter")
  assert.match(m.screen.text, /▀████████▀\n\n {2}Welcome to Nagi +Summary\n/)
  await m.step("enter")
  const end = await m.ended()
  assert.equal(end.status, 0, m.raw)
  assert.match(m.raw, /To start/)
  assert.ok(!existsSync(mark))
  assert.equal(await login(), 1, "never by itself again")
  const again = await bootSh()
  assert.equal(again.status, 0, again.stdout + again.stderr)
  assert.ok(!existsSync(mark), "installing again is not a first login")

  // 3. what the person has by now
  const base = join(s.home, ".local/share/nagi")
  mkdirSync(join(base, "wallpapers"), { recursive: true })
  writeFileSync(join(base, "wallpapers/mine.png"), "png")
  writeFileSync(join(s.config, "hypr/user.lua"), "-- mine\n")
  const mine = () => [tree(join(base, "wallpapers")), tree(join(s.config, "nagi")), readFileSync(join(s.config, "hypr/user.lua"), "utf8"), readFileSync(join(s.config, "hypr/hyprland.lua"), "utf8"), s.state().mime]
  const before = mine()
  const update = (args, input) => s.start(join(app, "bin/nagi"), ["update", ...args], env, input)

  // 4. nothing new; a new version; back; forward
  let r = await update(["nagi"], "")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /up to date/)
  main = NEW
  // 1.0.0 never opened the welcome: its mark is there still when the version that does comes
  writeFileSync(mark, "")
  r = await update([], "y\ny\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.deepEqual([sha(app), sha(app + ".previous")], [NEW, p.commit])
  assert.ok(s.state().packages.includes("nagi-new-tool"), "the package it needs")
  assert.equal(await login(), 2, "it opens at the next login")
  const late = s.screen([join(app, "bin/nagi"), "welcome"], { extra: env, rows: 30, columns: 110 })
  await late.sees("Later")
  await late.press("esc")
  await late.ended()
  assert.ok(!existsSync(mark))
  assert.equal(await login(), 2, "once")
  for (const [now, then] of [[p.commit, NEW], [NEW, p.commit]]) {
    r = await update(["nagi", "--undo"], "y\n")
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual([sha(app), sha(app + ".previous")], [now, then])
    assert.equal(await login(), 2, "an update is not a first login")
    assert.ok(!existsSync(mark))
  }
  assert.deepEqual(mine(), before)
  assert.deepEqual(readdirSync(base).filter(f => f.startsWith("app")).sort(), ["app", "app.previous"])
})
