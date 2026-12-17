// The extra applets' commands (36a: `nagi docker|tailscale|github|localsend|agents|media`)
// against tests/fake-bin and the made-up files of tests/fake-home.mjs. No container,
// tailnet, GitHub account, drive or real ~/.claude is touched.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { makeHome } from "../fake-home.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-extra-applets-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const d of ["config", "run", "bin"]) mkdirSync(join(dir, d))
  // no running shell to tell about a change
  for (const q of ["qs", "quickshell"]) writeFileSync(join(dir, "bin", q), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
  const env = { PATH: join(dir, "bin") + ":" + fakeBin + ":" + process.env.PATH, HOME: dir,
    NAGI_CONFIG_DIR: join(dir, "config"), XDG_RUNTIME_DIR: join(dir, "run"), NAGI_FAKE_SYSTEM: join(dir, "fake"),
    NAGI_DRY_RUN: "1", ...makeHome(join(dir, "home")) }
  assertFakes(env)
  const run = (...args) => spawnSync(nagi, args, { encoding: "utf8", env })
  const json = (...args) => JSON.parse(run(...args, "--json").stdout)
  const calls = tool => readFileSync(join(dir, "fake/calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l))
    .filter(c => c.tool === tool && c.args).map(c => c.args.join(" "))
  // change the fake system's state (written from the seed by any first call)
  const state = change => {
    const file = join(dir, "fake/state.json")
    run("docker", "start", "mailpit")
    run("docker", "stop", "mailpit")
    const st = JSON.parse(readFileSync(file, "utf8"))
    change(st)
    writeFileSync(file, JSON.stringify(st))
  }
  return { dir, env, run, json, calls, state }
}

test("tailscale: connections over the tailnet (what switching off would cut)", t => {
  const { run, json, state } = setup(t)
  assert.deepEqual(json("tailscale", "connections"), { active: [], text: "" })
  state(st => st.tailscale.connections = [
    ["192.168.0.10:50000", "93.184.216.34:443"],
    ["100.64.0.1:40000", "100.100.100.100:53"],
    // through an exit node: the far end is no machine of the tailnet
    ["100.64.0.1:40002", "93.184.216.34:443"],
    ["100.64.0.1:41000", "100.64.0.2:22"],
    ["[::ffff:100.64.0.1]:22", "[::ffff:100.64.0.3]:52000"],
  ])
  const d = json("tailscale", "connections")
  assert.deepEqual(d.active, [{ name: "test-mini", port: 22, incoming: false }, { name: "test-box", port: 22, incoming: true }])
  assert.equal(d.text, "SSH to test-mini · SSH from test-box")
  state(st => st.tailscale.ssFail = "Cannot open netlink socket")
  const r = run("tailscale", "connections", "--json")
  assert.equal(r.status, 1)
  assert.match(JSON.parse(r.stdout).error, /netlink/)
})

test("docker: list, stop and start; names are checked", t => {
  const { run, json, calls } = setup(t)
  let d = json("docker", "list")
  assert.equal(d.daemon, true)
  assert.equal(d.running, 3)
  const pg = d.containers.find(c => c.name === "postgres")
  assert.deepEqual([pg.status, pg.ports], ["up 2 h", ["5432"]])
  assert.equal(d.containers.find(c => c.name === "mailpit").status, "exited 2 d ago")
  assert.deepEqual(json("docker", "stop", "redis"), { ok: true })
  assert.equal(json("docker", "list").running, 2)
  assert.equal(run("docker", "start", "redis").stdout.trim(), "nagi: started redis")
  assert.equal(run("docker", "stop", "--all").status, 1)
  assert.ok(!calls("docker").includes("stop --all"))
  assert.match(run("docker", "logs", "redis").stdout, /would run: .*docker logs -f/)
})

test("docker: daemon stopped, socket waiting, empty list, a failing command", t => {
  const { run, json, calls, state } = setup(t)
  state(st => st.docker.daemon = false)
  assert.deepEqual(json("docker", "list"), { daemon: false, containers: [], running: 0 })
  // a listening docker.socket: not asked at all, or it would start the daemon
  state(st => { st.docker.daemon = true; st.systemd = { system: { enabled: [], active: ["docker.socket"] }, user: { enabled: [], active: [] } } })
  const before = calls("docker").length
  assert.equal(json("docker", "list").daemon, false)
  assert.equal(calls("docker").length, before)
  state(st => { delete st.systemd; st.docker.containers = [] })
  assert.deepEqual(json("docker", "list"), { daemon: true, containers: [], running: 0 })
  state(st => { st.docker.containers = [{ name: "a", image: "a", running: true, status: "Up 1 hour", ports: "" }]; st.docker.fail = "cannot stop: boom" })
  const r = run("docker", "stop", "a")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /boom/)
})

test("docker watch: a line now and one per change; ends on TERM", async t => {
  const { run, env } = setup(t)
  run("docker", "list")
  const child = spawn(nagi, ["docker", "watch"], { env })
  const lines = []
  let buffer = ""
  child.stdout.on("data", d => {
    buffer += d
    const parts = buffer.split("\n")
    buffer = parts.pop()
    lines.push(...parts.map(JSON.parse))
  })
  const until = async n => { for (let i = 0; i < 100 && lines.length < n; i++) await new Promise(r => setTimeout(r, 100)) }
  await until(1)
  await new Promise(r => setTimeout(r, 400))
  run("docker", "stop", "redis")
  await until(2)
  child.kill("SIGTERM")
  await new Promise(r => child.on("close", r))
  assert.deepEqual(lines.map(l => l.running), [3, 2])
})

test("tailscale: status, up / down, exit node; access denied says what to run", t => {
  const { run, json, calls, state } = setup(t)
  const s = json("tailscale", "status")
  assert.deepEqual([s.up, s.self, s.exitNode], [true, { name: "nagi-test", ip: "100.64.0.1" }, ""])
  assert.deepEqual(s.machines.map(m => [m.name, m.online]), [["test-mini", true], ["test-box", false]])
  assert.match(s.machines[1].meta, /^offline \d+ d$/)
  assert.deepEqual(json("tailscale", "exit-node", "test-mini"), { ok: true })
  assert.equal(json("tailscale", "status").exitNode, "test-mini")
  json("tailscale", "exit-node", "none")
  assert.ok(calls("tailscale").includes("set --exit-node="))
  assert.equal(run("tailscale", "exit-node", "test-box").status, 1)
  json("tailscale", "down")
  assert.equal(json("tailscale", "status").up, false)
  state(st => st.denied = ["tailscale"])
  assert.match(run("tailscale", "up").stderr, /sudo tailscale set --operator=\$USER/)
  assert.match(run("tailscale", "ssh", "test-mini").stdout, /would run: .*ssh -- .* sh test-mini/)
  assert.equal(run("tailscale", "ssh", "-oProxyCommand=x").status, 1)
  state(st => st.tailscale.fail = "failed to connect to local tailscaled")
  const r = run("tailscale", "status", "--json")
  assert.equal(r.status, 1)
  assert.match(JSON.parse(r.stdout).error, /tailscaled/)
})

test("github: status, read all; signed out and offline", t => {
  const { run, json, calls, state } = setup(t)
  const s = json("github", "status")
  assert.equal(s.unread, 1)
  assert.equal(s.review[0].url, "https://github.com/test/nagi/pull/41")
  assert.deepEqual(s.mine.map(p => [p.draft, p.checks]), [[false, "pass"], [true, ""]])
  assert.deepEqual(s.notifications.map(n => n.url), ["https://github.com/test/nagi/actions", "https://github.com/test/nagi/pull/38"])
  assert.deepEqual(json("github", "read-all"), { ok: true })
  assert.equal(json("github", "status").unread, 0)
  assert.ok(!calls("gh").some(c => /auth token/.test(c)))
  state(st => st.gh.signedIn = false)
  const r = run("github", "status", "--json")
  assert.equal(r.status, 1)
  assert.match(JSON.parse(r.stdout).error, /gh auth login/)
  state(st => { st.gh.signedIn = true; st.gh.fail = "no network" })
  assert.equal(run("github", "read-all").status, 1)
})

test("localsend: the app's alias, folder and history; nothing received yet", t => {
  const { dir, run, json } = setup(t)
  const s = json("localsend", "status")
  assert.deepEqual([s.alias, s.running, s.folder], ["Test Alias", true, join(dir, "home/received")])
  assert.deepEqual(s.received.map(f => f.name), ["capture-1645.png", "slides.pdf"])
  assert.equal(s.received[1].path, join(dir, "home/received/slides.pdf"))
  assert.match(run("localsend", "open").stdout, /would run: .*localsend/)
  writeFileSync(join(dir, "home/localsend/shared_preferences.json"), "{}")
  assert.deepEqual(json("localsend", "status").received, [])
  writeFileSync(join(dir, "home/localsend/shared_preferences.json"), "{ broken")
  assert.match(JSON.parse(run("localsend", "status", "--json").stdout).error, /preferences/)
})

test("agents: open sessions and today's tokens, each message once", t => {
  const { dir, json } = setup(t)
  const s = json("agents", "status")
  assert.equal(s.active, 2)
  assert.deepEqual(s.sessions.map(x => [x.project, x.model, x.busy]), [["nagi", "Opus 5.5", true], ["dotfiles", "Sonnet 5.5", false]].sort((a, b) => a[0] === "nagi" ? -1 : 1))
  // two messages per session: input n + output n/2 + cache write n
  assert.deepEqual(s.today, [{ agent: "Claude Code", sessions: 2, tokens: (240000 + 30000) * 2.5 * 2, cacheRead: (240000 + 30000) * 20 * 2 }])
  rmSync(join(dir, "home/proc/101"), { recursive: true })
  assert.equal(json("agents", "status").active, 1)
})

test("media: list, mount, unmount, eject; only removable drives are touched", t => {
  const { run, json, calls, state } = setup(t)
  let v = json("media", "list").volumes
  assert.deepEqual(v.map(x => [x.dev, x.name, x.size, x.mounted, x.free]),
    [["/dev/sdy1", "Backup HD", "1 TB", false, ""], ["/dev/sdz1", "TESTSTICK", "32 GB", true, "12 GB"]])
  assert.deepEqual(json("media", "mount", "/dev/sdy1"), { ok: true })
  json("media", "unmount", "/dev/sdy1")
  assert.equal(run("media", "unmount", "/dev/nvme9n1p1").status, 1)
  assert.equal(run("media", "eject", "/dev/nvme9n1").status, 1)
  assert.ok(!calls("udisksctl").some(c => c.includes("nvme")))
  state(st => st.udisksFail = "target is busy")
  assert.match(run("media", "eject", "--all").stderr, /busy/)
  state(st => delete st.udisksFail)
  assert.deepEqual(json("media", "eject", "--all"), { ok: true })
  assert.deepEqual(json("media", "list").volumes, [])
  assert.match(run("media", "eject", "--all").stderr, /no removable media/)
})
