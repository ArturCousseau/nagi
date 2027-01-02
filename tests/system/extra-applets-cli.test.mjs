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

test("github: the four lists, whole, and how far the unread ones go", t => {
  const { json, calls, state, run } = setup(t)
  const s = json("github", "status")
  assert.deepEqual(Object.keys(s), ["review", "notifications", "mine", "issues", "unread", "until", "errors"])
  assert.equal(s.unread, 3)
  assert.deepEqual(s.notifications.map(n => [n.id, n.reason, n.url]), [
    ["1001", "mention", "https://github.com/test/signal-worker/pull/38"],
    ["1002", "ci_activity", "https://github.com/test/nagi/actions"],
    ["1003", "comment", "https://github.com/test/nebula-api/pull/7"]])
  assert.equal(Date.parse(s.until), Date.parse(s.notifications[0].updatedAt) + 1000)
  assert.equal(s.review[0].url, "https://github.com/test/nagi/pull/41")
  assert.deepEqual(s.mine.map(p => [p.draft, p.checks]), [[false, "fail"], [false, "pass"], [true, ""]])
  assert.deepEqual([s.issues[0].number, s.issues[0].url], [88, "https://github.com/test/signal-worker/issues/88"])
  assert.deepEqual(s.errors, {})
  assert.ok(calls("gh").includes("api notifications?per_page=50"))
  assert.ok(!calls("gh").some(c => /auth token|all=true/.test(c)))
  // more than a query brings: the 50 of it
  state(st => st.gh.notifications = Array.from({ length: 60 }, (_, i) => ({ id: String(i + 1), title: "n" + i, repo: "nagi", type: "Issue", number: i, reason: "assign", unread: true, hoursAgo: i })))
  const many = json("github", "status")
  assert.deepEqual([many.unread, many.notifications.length], [50, 50])
  assert.match(run("github", "status").stdout, /^50\+ unread\n/)
  // nothing at all
  state(st => Object.assign(st.gh, { review: [], notifications: [], mine: [], issues: [] }))
  const none = run("github", "status", "--json")
  assert.equal(none.status, 0)
  assert.deepEqual(JSON.parse(none.stdout), { review: [], notifications: [], mine: [], issues: [], unread: 0, until: "", errors: {} })
})

test("github: the questions go together", t => {
  const { env, run, state } = setup(t)
  state(() => {})
  // each waits for the four of them: one after the other, none would answer
  const dir = mkdtempSync(join(tmpdir(), "nagi-gh-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(env.HOME, "bin/gh"), `#!/usr/bin/env bash
touch "${dir}/$$"
for _ in {1..200}; do
  n=("${dir}"/*)
  ((\${#n[@]} == 4)) && exec "${fakeBin}/gh" "$@"
  sleep 0.05
done
echo "alone" >&2
exit 1
`, { mode: 0o755 })
  const r = run("github", "status", "--json")
  assert.deepEqual(JSON.parse(r.stdout).errors, {})
})

test("github: one query fails, all of them fail", t => {
  const { run, json, state } = setup(t)
  for (const name of ["review", "notifications", "mine", "issues"]) {
    state(st => st.gh.failOnly = { [name]: "HTTP 502: Bad Gateway" })
    const r = run("github", "status", "--json")
    const s = JSON.parse(r.stdout)
    assert.equal(r.status, 0, name)
    assert.deepEqual(s.errors, { [name]: "HTTP 502: Bad Gateway" })
    assert.equal(s.error, undefined)
    for (const other of ["review", "notifications", "mine", "issues"]) assert.equal(s[other].length > 0, other !== name, name + " " + other)
    if (name === "notifications") assert.deepEqual([s.unread, s.until], [0, ""])
  }
  const said = run("github", "status")
  assert.match(said.stderr, /issues: HTTP 502/)
  assert.match(said.stdout, /^3 unread/)
  for (const [change, why] of [[{ signedIn: false }, /gh auth login/], [{ signedIn: true, fail: "no network" }, /no network/]]) {
    state(st => Object.assign(st.gh, { failOnly: {} }, change))
    const r = run("github", "status", "--json")
    assert.equal(r.status, 1)
    assert.match(JSON.parse(r.stdout).error, why)
    assert.equal(Object.keys(JSON.parse(r.stdout).errors).length, 4)
    const all = run("github", "read-all", "--json")
    assert.equal(all.status, 1)
    assert.match(JSON.parse(all.stdout).error, why)
  }
  assert.equal(json("github", "read", "1001").ok, false)
})

test("github: one notification marked read; only an id is taken", t => {
  const { run, json, calls, state } = setup(t)
  assert.deepEqual(json("github", "read", "1002"), { ok: true })
  assert.deepEqual(json("github", "status").notifications.map(n => n.id), ["1001", "1003"])
  const before = calls("gh").length
  for (const bad of [["12a"], ["../1001"], [""], ["-1"], [], ["1001", "1003"]]) assert.equal(run("github", "read", ...bad).status, 1, bad.join(" "))
  assert.equal(calls("gh").length, before)
  assert.match(json("github", "read", "99").error, /404/)
  state(st => st.gh.failOnly = { mark: "HTTP 500" })
  assert.deepEqual(json("github", "read", "1001"), { ok: false, error: "HTTP 500" })
  assert.equal(json("github", "status").unread, 2)
})

test("github: read all, up to a reading; what came after it stays unread", t => {
  const { run, json, calls, state } = setup(t)
  const { until } = json("github", "status")
  state(st => st.gh.notifications.push({ id: "1005", title: "Just in", repo: "nagi", type: "Issue", number: 9, reason: "assign", unread: true,
    at: new Date(Date.parse(until) + 1000).toISOString() }))
  const before = calls("gh").length
  for (const bad of [["--before"], ["--before", ""], ["--before", "yesterday"], ["--before", "2026-02-30T00:00:00Z"], ["--before", "2026-12-05"],
    ["--before", "2026-12-05T25:00:00Z"], ["--before", "2026-12-05T10:00:00"], ["--befor", until], ["now"], ["--before", until, "x"]]) {
    assert.equal(run("github", "read-all", ...bad).status, 1, bad.join(" "))
  }
  assert.equal(calls("gh").length, before)
  assert.deepEqual(json("github", "read-all", "--before", until), { ok: true })
  assert.equal(calls("gh").at(-1), "api --method PUT notifications -f last_read_at=" + until)
  assert.deepEqual(json("github", "status").notifications.map(n => n.id), ["1005"])
  // without it: all of them
  assert.deepEqual(json("github", "read-all"), { ok: true })
  assert.equal(calls("gh").at(-1), "api --method PUT notifications")
  assert.equal(json("github", "status").unread, 0)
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
