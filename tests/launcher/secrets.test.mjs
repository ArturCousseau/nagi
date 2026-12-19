// Secrets reach a backend's environment only (bin/nagi-launcher-run), from a TEST Secret
// Service: a gnome-keyring-daemon on a bus of its own (dbus-run-session) with its own HOME,
// XDG_DATA_HOME and XDG_RUNTIME_DIR, so the user's keyring is never read, written or
// replaced. Without a Secret Service (a bus with no service files) the run says so.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, cpSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "../dock/load.mjs"

const M = load("launcher/js/manifest.js")
const repo = fileURLToPath(new URL("../../", import.meta.url))
const temp = mkdtempSync(join(tmpdir(), "nagi-launcher-secret-"))
after(() => rmSync(temp, { recursive: true, force: true }))

const have = t => spawnSync("sh", ["-c", "command -v " + t], { stdio: "ignore" }).status === 0
const tools = ["dbus-run-session", "gnome-keyring-daemon", "secret-tool", "jq"].every(have)

const home = join(temp, "home")
const run = join(temp, "run")
mkdirSync(join(home, ".local/share"), { recursive: true })
mkdirSync(join(home, ".config/nagi/launcher/extensions"), { recursive: true })
mkdirSync(run, { recursive: true })
chmodSync(run, 0o700)
cpSync(join(repo, "tests/launcher/extensions/t-secret"), join(home, ".config/nagi/launcher/extensions/t-secret"), { recursive: true })

const env = Object.assign({}, process.env, {
  HOME: home, XDG_DATA_HOME: join(home, ".local/share"), XDG_CONFIG_HOME: join(home, ".config"),
  XDG_RUNTIME_DIR: run, NAGI_CONFIG_DIR: join(home, ".config/nagi")
})
delete env.DBUS_SESSION_BUS_ADDRESS
delete env.GNOME_KEYRING_CONTROL
delete env.SSH_AUTH_SOCK

const ext = () => {
  const list = JSON.parse(spawnSync(join(repo, "bin/nagi"), ["launcher", "ext", "list", "--json"], { env, encoding: "utf8" }).stdout)
  return M.parse(list.find(e => e.id === "t-secret")).ext
}
const quote = a => "'" + String(a).replace(/'/g, "'\\''") + "'"

// one shell script on a private bus; KEYRING=1 starts the test keyring first
function onBus(script, { keyring = true, config = "" } = {}) {
  const start = keyring ? `
printf 'nagi-test' | gnome-keyring-daemon --foreground --unlock --components=secrets >/dev/null 2>&1 &
kpid=$!
for i in $(seq 50); do secret-tool search --all nagi-launcher none >/dev/null 2>&1 && break; sleep 0.1; done
trap 'kill $kpid 2>/dev/null' EXIT
` : ""
  const args = config ? ["--config-file=" + config, "--", "bash", "-c", start + script] : ["--", "bash", "-c", start + script]
  return spawnSync("dbus-run-session", args, { env, encoding: "utf8", timeout: 30000 })
}

test("a secret set in the Secret Service reaches the backend's environment only", { skip: !tools && "needs dbus-run-session, gnome-keyring, secret-tool" }, () => {
  const e = ext()
  const cmd = e.commands[0]
  const argv = M.argv(e, cmd, M.request(cmd, { context: "command" }), join(repo, "bin/nagi-launcher-run"))
  assert.ok(!argv.some(a => /s3cret/.test(a)))
  const r = onBus(`
${quote(argv[0])} ${argv.slice(1).map(quote).join(" ")}; echo "unset:$?"
printf 's3cret-value' | ${quote(join(repo, "bin/nagi"))} launcher ext secret set t-secret api-token >/dev/null
${quote(join(repo, "bin/nagi"))} launcher ext secret status t-secret api-token
${quote(argv[0])} ${argv.slice(1).map(quote).join(" ")}
`)
  assert.equal(r.status, 0, r.stderr)
  const lines = r.stdout.trim().split("\n")
  assert.equal(lines[0], "unset:3")
  assert.match(r.stderr, /nagi-launcher-run: secret 'api-token' is not set: nagi launcher ext secret set t-secret api-token/)
  assert.equal(lines[1], "t-secret/api-token: set")
  const v = M.interpret(cmd, 0, lines[2], "").value
  assert.equal(v.items[0].title, "length 12")
  assert.doesNotMatch(v.items[0].subtitle, /s3cret/)
  assert.doesNotMatch(r.stdout + r.stderr, /s3cret-value/)
})

test("no Secret Service: the run says so and the backend never starts", { skip: !tools && "needs dbus-run-session, secret-tool" }, () => {
  // a bus with no service files: nothing can be activated as org.freedesktop.secrets
  const conf = join(temp, "bare.conf")
  writeFileSync(conf, `<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>unix:dir=${run}</listen><auth>EXTERNAL</auth>
<policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>`)
  const e = ext()
  const cmd = e.commands[0]
  const argv = M.argv(e, cmd, M.request(cmd, { context: "command" }), join(repo, "bin/nagi-launcher-run"))
  const r = onBus(`${argv.map(quote).join(" ")}; echo "code:$?"`, { keyring: false, config: conf })
  assert.match(r.stdout, /code:4/)
  const result = M.interpret(cmd, 4, "", r.stderr)
  assert.equal(result.kind, "no-secret-service")
  assert.match(result.error, /^no Secret Service/)
})
