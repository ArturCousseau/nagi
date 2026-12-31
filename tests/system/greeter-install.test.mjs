// install/greeter.sh under a temporary NAGI_ROOT, the greeter-session wrapper with a
// pretend Hyprland and Quickshell, and the doctor's greeter checks. No root, no systemd,
// no real system path written; hyprctl and snapper are scripts of this file.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, statSync, chmodSync, symlinkSync } from "node:fs"
import { tmpdir, userInfo } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const script = join(repo, "install/greeter.sh")
const head = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()

const exe = (path, body) => { writeFileSync(path, "#!/usr/bin/env bash\n" + body + "\n"); chmodSync(path, 0o755) }

function tree(dir, base = "") {
  return readdirSync(join(dir, base)).sort().flatMap(name => {
    const rel = join(base, name), s = statSync(join(dir, rel))
    if (s.isDirectory()) return [rel + "/", ...tree(dir, rel)]
    return [rel + " " + (s.mode & 0o777).toString(8) + " = " + readFileSync(join(dir, rel), "utf8")]
  })
}

const ORIGINAL_CONFIG = "[terminal]\nvt = 1\n[default_session]\ncommand = \"agreety --cmd /bin/sh\"\nuser = \"greeter\"\n"
const ORIGINAL_PAM = "#%PAM-1.0\nauth       include      system-local-login\nsession    include      system-local-login\n"
const KEYRING = "auth       optional     pam_gnome_keyring.so\nsession    optional     pam_gnome_keyring.so auto_start\n"

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-greeter-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const root = join(dir, "root"), bin = join(dir, "bin"), fake = join(dir, "fake"), home = join(dir, "home")
  for (const d of [bin, fake, home, join(dir, "run"), join(root, "etc/greetd"), join(root, "etc/pam.d"),
    join(root, "etc/tmpfiles.d"), join(root, "usr/local/share"), join(root, "var/lib")]) mkdirSync(d, { recursive: true })
  writeFileSync(join(root, "etc/greetd/config.toml"), ORIGINAL_CONFIG, { mode: 0o644 })
  writeFileSync(join(root, "etc/pam.d/greetd"), ORIGINAL_PAM, { mode: 0o644 })
  exe(join(bin, "hyprctl"), `case "$*" in
  "instances -j") echo '[{"instance":"later","time":20},{"instance":"first","time":10}]' ;;
  "getoption input:kb_layout -j") echo "{\\"str\\":\\"br,us\\"}" ;;
  "getoption input:kb_variant -j") echo "{\\"str\\":\\"abnt2,intl\\"}" ;;
  "getoption input:kb_options -j") echo "{\\"str\\":\\"grp:alts_toggle\\"}" ;;
  "getoption input:kb_model -j") echo "{\\"str\\":\\"[[EMPTY]]\\"}" ;;
  "monitors -j") echo '[{"name":"eDP-1","description":"Panel \\"A\\"","scale":1.25,"transform":0},{"name":"HDMI-A-1","description":"","scale":1,"transform":1}]' ;;
  *) exit 1 ;;
esac`)
  exe(join(bin, "snapper"), `echo "$*" >>${fake}/snapper.log`)
  const env = { PATH: [bin, fakeBin, process.env.PATH].join(":"), HOME: home, XDG_RUNTIME_DIR: join(dir, "run"),
    NAGI_FAKE_SYSTEM: fake, NAGI_ROOT: root, NAGI_SNAPPER: join(bin, "snapper"), LANG: "C.UTF-8" }
  assertFakes({ ...env, PATH: [fakeBin, process.env.PATH].join(":") })
  const go = (args = [], extra) => spawnSync(script, args, { encoding: "utf8", env: { ...env, ...extra } })
  const read = p => readFileSync(join(root, p), "utf8")
  return { dir, root, bin, fake, home, env, go, read }
}

test("install, again without doubling anything, and undo back to the original", t => {
  const s = setup(t)
  const original = tree(s.root)
  const first = s.go()
  assert.equal(first.status, 0, first.stderr)
  assert.equal(readFileSync(join(s.fake, "snapper.log"), "utf8"), "-c root create -d nagi greeter install\n")

  const share = "usr/local/share/nagi-greeter/"
  assert.match(s.read(share + "VERSION"), new RegExp("^" + head + "(-dirty)?\nfiles [0-9a-f]{64}\n$"))
  for (const f of ["shell/greeter.qml", "shell/greeter/Greeter.qml", "shell/Theme.qml", "shell/components/Label.qml",
    "themes/nagi-shizuka/theme.json", "themes/_fallback/theme.json", "branding/emblem.svg", "branding/emblem-light.svg", "bin/nagi", "hyprland.lua", "machine.lua"])
    assert.ok(existsSync(join(s.root, share + f)), f)
  assert.ok(readdirSync(join(s.root, share + "shell/fonts")).length >= 4)
  assert.ok(!existsSync(join(s.root, share + "shell/Settings.qml")), "nothing that reads ~/.config")
  for (const f of ["bin/greeter-session", "bin/greeter-run", "bin/nagi-session", "bin/nagi", "shell/greeter/sessions.sh"])
    assert.equal(statSync(join(s.root, share + f)).mode & 0o777, 0o755, f)

  const machine = s.read(share + "machine.lua")
  assert.match(machine, /kb_layout = "br,us", kb_variant = "abnt2,intl", kb_options = "grp:alts_toggle", kb_model = ""/)
  assert.ok(machine.includes('hl.monitor({ output = "desc:Panel \\"A\\"", mode = "preferred", position = "auto", scale = 1.25, transform = 0 })'), machine)
  assert.match(machine, /output = "HDMI-A-1".*scale = 1, transform = 1/)
  assert.match(machine, /background_color = "rgb\([0-9a-f]{6}\)"/)
  const luac = spawnSync("sh", ["-c", "command -v luac"]).status === 0
  if (luac) for (const f of ["hyprland.lua", "machine.lua"])
    assert.equal(spawnSync("luac", ["-p", join(s.root, share + f)]).status, 0, f)

  assert.match(s.read("etc/greetd/config.toml"), /command = "\/usr\/local\/share\/nagi-greeter\/bin\/greeter-session"\nuser = "greeter"/)
  assert.equal(s.read("etc/greetd/config.toml.nagi-bak"), ORIGINAL_CONFIG)
  assert.equal(s.read("etc/pam.d/greetd"), ORIGINAL_PAM + KEYRING)
  assert.match(s.read("etc/tmpfiles.d/nagi-greeter.conf"), /^d \/var\/lib\/nagi-greeter 0711 greeter greeter -$/m)
  assert.equal(statSync(join(s.root, "var/lib/nagi-greeter")).mode & 0o777, 0o711)
  assert.match(first.stdout, /sudo systemctl enable greetd\.service/)
  assert.match(first.stdout, /--uninstall/)
  // nothing of systemd: not even the fake was asked
  assert.ok(!existsSync(join(s.fake, "calls.log")))

  const installed = tree(s.root)
  const second = s.go()
  assert.equal(second.status, 0, second.stderr)
  assert.deepEqual(tree(s.root), installed)

  // from a TTY: the keyboard and monitors of the last installation stay
  exe(join(s.bin, "hyprctl"), "exit 1")
  const tty = s.go()
  assert.equal(tty.status, 0, tty.stderr)
  assert.match(tty.stderr, /last installation/)
  const body = text => text.split("\n").filter(l => !l.startsWith("--"))
  assert.deepEqual(body(s.read(share + "machine.lua")), body(machine))

  const undo = s.go(["--uninstall"])
  assert.equal(undo.status, 0, undo.stderr)
  // said before the restore, naming the backup used
  assert.match(undo.stderr, /goes back to \S+\/etc\/pam\.d\/greetd\.nagi-bak-[\d-]+: any change made to it after that backup is lost/)
  assert.deepEqual(tree(s.root), original)
})

test("no session and nothing installed: the console's keyboard", t => {
  const s = setup(t)
  exe(join(s.bin, "hyprctl"), "exit 1")
  writeFileSync(join(s.root, "etc/vconsole.conf"), "KEYMAP=br-abnt2\nXKBLAYOUT=br\nXKBVARIANT=\"abnt2\"\n")
  const r = s.go()
  assert.equal(r.status, 0, r.stderr)
  assert.match(s.read("usr/local/share/nagi-greeter/machine.lua"), /kb_layout = "br", kb_variant = "abnt2"/)
})

test("a failed snapshot changes nothing; NAGI_ROOT=/ and a bare run without root refuse", t => {
  const s = setup(t)
  exe(join(s.bin, "snapper"), "exit 1")
  const before = tree(s.root)
  assert.equal(s.go().status, 1)
  assert.deepEqual(tree(s.root), before)
  assert.match(s.go([], { NAGI_ROOT: "/" }).stderr, /NAGI_ROOT/)
  if (userInfo().uid !== 0) assert.match(s.go([], { NAGI_ROOT: "" }).stderr, /sudo/)
})

test("nagi greeter install only prints the sudo command", () => {
  const r = spawnSync(join(repo, "bin/nagi"), ["greeter", "install"], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.includes("sudo '" + script + "'"), r.stdout)
})

// ------------------------------------------------------------------ greeter-session

// the installed wrapper with a pretend Hyprland (it runs greeter-run, as hyprland.lua
// does, unless HYPR_MODE=hang), quickshell, tuigreet and agreety
function session(t) {
  const s = setup(t)
  assert.equal(s.go().status, 0)
  const state = join(s.dir, "state"), log = join(s.dir, "tools.log")
  mkdirSync(state)
  const dir = join(s.root, "usr/local/share/nagi-greeter")
  exe(join(s.bin, "Hyprland"), `echo "Hyprland $*" >>${log}
if [[ \${HYPR_MODE:-} == hang ]]; then exec sleep 30; fi
"${dir}/bin/greeter-run"`)
  exe(join(s.bin, "quickshell"), `echo "quickshell $* crash=$QS_DISABLE_CRASH_HANDLER" >>${log}
n=$(grep -c '^quickshell' ${log}); read -r -a codes <<<"$QS_CODES"
exit "\${codes[n-1]:-0}"`)
  exe(join(s.bin, "hyprctl"), "exit 0")
  for (const name of ["tuigreet", "agreety"]) exe(join(s.bin, name), `echo "${name} $*" >>${log}`)
  const go = extra => spawnSync(join(dir, "bin/greeter-session"), [], { encoding: "utf8", timeout: 20000,
    env: { ...s.env, NAGI_GREETER_STATE_DIR: state, NAGI_GREETER_START_WAIT: "1", ...extra } })
  const tools = () => readFileSync(log, "utf8").trim().split("\n")
  const count = name => tools().filter(l => l.startsWith(name + " ")).length
  return { ...s, state, go, tools, count, dir, log }
}

test("a Quickshell that fails three times: tuigreet, with the same default session", t => {
  const s = session(t)
  const r = s.go({ QS_CODES: "1 139 255" })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(s.count("quickshell"), 3)
  assert.ok(s.tools().filter(l => l.startsWith("quickshell")).every(l => l.endsWith("shell/greeter.qml crash=1")))
  assert.equal(s.count("tuigreet"), 1)
  assert.match(s.tools().at(-1), /^tuigreet .*--cmd uwsm start -e -D Hyprland hyprland\.desktop$/)
  assert.match(readFileSync(join(s.state, "greeter.log"), "utf8"), /attempt 3 failed \(greeter exit: 255\)/)
  // what nagi doctor reads: for anyone; the log is the greeter's only
  const boot = join(s.state, "last-boot.json")
  assert.equal(statSync(boot).mode & 0o777, 0o644)
  assert.equal(statSync(join(s.state, "greeter.log")).mode & 0o777, 0o600)
  const last = JSON.parse(readFileSync(boot, "utf8"))
  assert.deepEqual([last.result, last.attempt], ["fallback", 3])
  assert.ok(!Number.isNaN(Date.parse(last.date)), last.date)
})

test("a greeter that ends well: no fallback, even after two failures", t => {
  const s = session(t)
  assert.equal(s.go({ QS_CODES: "1 1 0" }).status, 0)
  assert.equal(s.count("quickshell"), 3)
  assert.equal(s.count("tuigreet"), 0)
  const last = JSON.parse(readFileSync(join(s.state, "last-boot.json"), "utf8"))
  assert.deepEqual([last.result, last.attempt], ["ok", 3])
})

test("greeter-session: HOME and the XDG folders in the state folder, for the greeter and for D-Bus", t => {
  const s = session(t)
  // the greeter sees them (greeter-run's quickshell is a script here)
  exe(join(s.bin, "quickshell"), `echo "env HOME=$HOME CONFIG=$XDG_CONFIG_HOME CACHE=$XDG_CACHE_HOME STATE=$XDG_STATE_HOME" >>${s.log}`)
  exe(join(s.bin, "dbus-update-activation-environment"), `echo "dbus $*" >>${s.log}`)
  // a state.json of an older greeter-session, before the umask
  writeFileSync(join(s.state, "state.json"), "{}\n", { mode: 0o644 })
  // no bus: D-Bus is left alone
  assert.equal(s.go().status, 0)
  assert.equal(s.count("dbus"), 0)
  assert.ok(s.tools().includes(`env HOME=${s.state}/home CONFIG=${s.state}/config CACHE=${s.state}/cache STATE=${s.state}/state`), s.tools().join("\n"))
  for (const d of ["home", "config", "cache", "state"]) assert.ok(statSync(join(s.state, d)).isDirectory(), d)
  assert.equal(statSync(join(s.state, "state.json")).mode & 0o777, 0o600)
  // a bus: what it starts (dconf-service) gets the same folders
  assert.equal(s.go({ DBUS_SESSION_BUS_ADDRESS: "unix:path=" + join(s.dir, "no-bus") }).status, 0)
  assert.deepEqual(s.tools().filter(l => l.startsWith("dbus ")),
    ["dbus --systemd HOME XDG_CACHE_HOME XDG_STATE_HOME XDG_CONFIG_HOME XDG_DATA_HOME"])
})

test("a Hyprland that never starts the greeter is ended and counted", t => {
  const s = session(t)
  const r = s.go({ HYPR_MODE: "hang" })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(s.count("Hyprland"), 3)
  assert.equal(s.count("tuigreet"), 1)
})

test("nagi-session: the VT blanked, output to the journal, the exit code passed on", t => {
  const s = session(t)
  const tty = join(s.dir, "tty"), journal = join(s.dir, "journal")
  // like systemd-cat: -t <id> [--] <command>, which it execs with its output elsewhere
  exe(join(s.bin, "systemd-cat"), `shift 2; [[ $1 != -- ]] || shift; exec "$@" >>${journal} 2>&1`)
  exe(join(s.bin, "uwsm"), `echo "uwsm $*"; echo oops >&2; exit 7`)
  const go = () => spawnSync(join(s.dir, "bin/nagi-session"), ["uwsm", "start", "a b"],
    { encoding: "utf8", env: { ...s.env, NAGI_TTY: tty } })
  const r = go()
  assert.deepEqual([r.status, r.stdout, r.stderr], [7, "", ""])
  assert.equal(readFileSync(tty, "utf8"), "\x1b[?25l\x1b[H\x1b[2J\x1b[3J")
  assert.equal(readFileSync(journal, "utf8"), "uwsm start a b\noops\n")

  // no journal: the session still starts
  exe(join(s.bin, "systemd-cat"), "exit 1")
  const bare = go()
  assert.deepEqual([bare.status, bare.stdout], [7, "uwsm start a b\n"])
})

test("greeter-session: blank while Hyprland runs, the cursor back for the text login", t => {
  const s = session(t)
  const tty = join(s.dir, "tty")
  assert.equal(s.go({ QS_CODES: "0", NAGI_TTY: tty }).status, 0)
  assert.equal(readFileSync(tty, "utf8"), "\x1b[?25l\x1b[H\x1b[2J\x1b[3J")
  rmSync(tty)
  rmSync(s.log)
  const r = s.go({ QS_CODES: "1 1 1", NAGI_TTY: tty })
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""])
  assert.ok(readFileSync(tty, "utf8").endsWith("\x1b[?25h"))
})

// ------------------------------------------------------------------ doctor

test("doctor: the greeter absent, ok, after a commit of other things, changed", t => {
  const s = setup(t)
  const doctor = () => {
    const r = spawnSync(join(repo, "bin/nagi"), ["doctor", "--json"], { encoding: "utf8",
      env: { ...s.env, PATH: [fakeBin, process.env.PATH].join(":"), XDG_CONFIG_HOME: join(s.home, ".config"),
        NAGI_SYSROOT: s.root, NAGI_GREETER_USER: userInfo().username } })
    const checks = JSON.parse(r.stdout).checks
    return id => checks.find(c => c.id === id)
  }
  let of = doctor()
  assert.equal(of("greeter-copy").status, "warn")
  assert.match(of("greeter-copy").fix, /nagi greeter install/)
  assert.equal(of("greeter-state").status, "warn")
  assert.equal(of("tuigreet").status, "warn")
  assert.deepEqual([of("greetd").status, of("greetd").text.includes("not installed")], ["ok", true])

  assert.equal(s.go().status, 0)
  mkdirSync(join(s.root, "usr/bin"), { recursive: true })
  for (const b of ["greetd", "tuigreet"]) exe(join(s.root, "usr/bin", b), "")
  of = doctor()
  for (const id of ["greeter-copy", "greeter-state", "greeter-boot", "tuigreet", "greetd"]) assert.equal(of(id).status, "ok", of(id).text)
  assert.match(of("greetd").text, /not enabled/)
  assert.match(of("greeter-boot").text, /no boot of the greeter recorded yet/)

  // the last boot, as greeter-session writes it
  const boot = join(s.root, "var/lib/nagi-greeter/last-boot.json")
  writeFileSync(boot, '{"result":"ok","date":"2026-12-07T08:00:00-03:00","attempt":1}\n')
  assert.match(doctor()("greeter-boot").text, /started at the last boot \(2026-12-07T08:00:00-03:00, attempt 1\)/)
  writeFileSync(boot, '{"result":"fallback","date":"2026-12-07T08:00:00-03:00","attempt":3}\n')
  of = doctor()
  assert.equal(of("greeter-boot").status, "warn")
  assert.match(of("greeter-boot").text, /failed 3 times: the text login took over/)
  assert.match(of("greeter-boot").fix, /greeter\.log/)
  rmSync(boot)

  // does it start: the sysroot's quickshell only (here: the real one, offscreen, env -i)
  const qs = spawnSync("sh", ["-c", "command -v quickshell"], { encoding: "utf8" }).stdout.trim()
  const sysQs = join(s.root, "usr/bin/quickshell")
  if (qs) {
    symlinkSync(qs, sysQs)
    of = doctor()
    assert.deepEqual([of("greeter-copy").status, /and starts$/.test(of("greeter-copy").text)], ["ok", true], of("greeter-copy").text)
    // the copy of 19df4cf: components/ importing what the copy lacks
    const body = join(s.root, "usr/local/share/nagi-greeter/shell/components/PanelBody.qml")
    writeFileSync(body, readFileSync(body, "utf8").replace("import qs\n", "import qs\nimport qs.applets\n"))
    of = doctor()
    assert.equal(of("greeter-copy").status, "fail")
    assert.match(of("greeter-copy").text, /has the repo's files but doesn't start: .*module "qs\.applets" is not installed/)
    rmSync(sysQs)
  }
  // one that leaves at once, the copy no longer the repo's
  exe(sysQs, "echo 'ERROR: Failed to load configuration'; exit 255")
  writeFileSync(join(s.root, "usr/local/share/nagi-greeter/VERSION"), "0123456789abcdef\nfiles " + "1".repeat(64) + "\n")
  of = doctor()
  assert.equal(of("greeter-copy").status, "fail")
  assert.match(of("greeter-copy").text, /\(0123456\) doesn't start, and differs from the repo: the greeter left by itself \(exit 255\) … ERROR: Failed to load configuration/)
  assert.match(of("greeter-copy").fix, /nagi greeter install/)
  rmSync(sysQs)
  assert.equal(s.go().status, 0)

  const version = join(s.root, "usr/local/share/nagi-greeter/VERSION")
  const hash = readFileSync(version, "utf8").split("\n")[1]
  // installed at another commit, same files (a commit of docs or of other parts)
  writeFileSync(version, "0123456789abcdef\n" + hash + "\n")
  assert.equal(doctor()("greeter-copy").status, "ok")

  // a copied file that is no longer the one installed
  writeFileSync(version, head + "\nfiles " + "0".repeat(64) + "\n")
  chmodSync(join(s.root, "var/lib/nagi-greeter"), 0o700)
  of = doctor()
  assert.equal(of("greeter-copy").status, "warn")
  assert.match(of("greeter-copy").text, /differs from the repo/)
  assert.equal(of("greeter-state").status, "warn")

  writeFileSync(version, head + "\n")
  assert.match(doctor()("greeter-copy").text, /older install/)
})

test("the hash: a copied file counts, anything else doesn't", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-hash-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (p, text) => { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), text) }
  const hash = () => execFileSync("bash", ["-c", '. "$1/install/greeter-files.sh"; greeter_hash "$2"', "-", repo, dir], { encoding: "utf8" })
  for (const p of ["shell/greeter.qml", "shell/greeter/a", "shell/Theme.qml", "shell/components/a", "shell/icons/a", "shell/fonts/a",
    "shell/js/a", "themes/a", "branding/a", "bin/nagi", "default/greeter/system/greeter-session", "default/greeter/system/greeter-run",
    "default/greeter/system/nagi-session", "default/greeter/system/hyprland.lua", "default/hypr/gpu.lua",
    "shell/wallpaper/js/a", "default/wallpapers/greeter/a", "default/wallpapers/LICENSE"]) put(p, p)
  const first = hash()
  put("docs/x.md", "x")
  put("shell/bar/Bar.qml", "x")
  put("shell/wallpaper/Wallpaper.qml", "x")
  put("default/wallpapers/lock/a", "x")
  assert.equal(hash(), first)
  put("shell/greeter/a", "changed")
  assert.notEqual(hash(), first)
  const second = hash()
  put("default/wallpapers/greeter/a", "changed")
  assert.notEqual(hash(), second)
})

test("every known monitor: the last installation, hyprmoncfg's profiles, the session", t => {
  const s = setup(t)
  const share = "usr/local/share/nagi-greeter/machine.lua"
  const line = (output, scale, transform = 0) =>
    `hl.monitor({ output = "${output}", mode = "preferred", position = "auto", scale = ${scale}, transform = ${transform} })`
  mkdirSync(join(s.root, "usr/local/share/nagi-greeter"), { recursive: true })
  writeFileSync(join(s.root, share), line("desc:Old screen", 2, 3) + "\n" + line("desc:Panel \\\"A\\\"", 3) + "\n")
  const profiles = join(s.home, ".config/hyprmoncfg/profiles")
  mkdirSync(profiles, { recursive: true })
  const profile = (name, updated_at, outputs) => writeFileSync(join(profiles, name + ".json"), JSON.stringify({ name, updated_at, outputs }))
  profile("new", "2026-12-01T10:00:00Z", [{ name: "eDP-1", description: "Laptop", scale: 1.5, transform: 0, enabled: true }])
  profile("old", "2026-01-01T10:00:00Z", [{ name: "eDP-1", description: "Laptop", scale: 1.25, enabled: true },
    { name: "DP-1", description: "Panel \"A\"", scale: 2, enabled: true }])
  // newer, but there the laptop is off: its scale there doesn't count
  profile("lid", "2026-12-02T10:00:00Z", [{ name: "eDP-1", description: "Laptop", scale: 1, enabled: false },
    { name: "DP-2", description: "Only off", scale: 1.6, transform: 1, enabled: false }])
  writeFileSync(join(profiles, "broken.json"), "{")
  const r = s.go()
  assert.equal(r.status, 0, r.stderr)
  const machine = s.read(share)
  assert.deepEqual(machine.split("\n").filter(l => l.startsWith("hl.monitor")), [
    line("desc:Old screen", 2, 3), line("desc:Panel \\\"A\\\"", 1.25), line("desc:Laptop", 1.5),
    line("desc:Only off", 1.6, 1), line("HDMI-A-1", 1, 1)])
  // from a TTY: the same monitors, the keyboard of the last installation
  exe(join(s.bin, "hyprctl"), "exit 1")
  assert.equal(s.go().status, 0)
  assert.match(s.read(share), /kb_layout = "br,us"/)
  // no session to say otherwise: the profile's scale for the panel
  assert.deepEqual(s.read(share).split("\n").filter(l => l.startsWith("hl.monitor")).sort(),
    machine.split("\n").filter(l => l.startsWith("hl.monitor"))
      .map(l => l.includes("Panel") ? line("desc:Panel \\\"A\\\"", 2) : l).sort())
})

test("--from-install: no snapshot of its own, the system's keyboard", t => {
  const s = setup(t)
  writeFileSync(join(s.root, "etc/vconsole.conf"), "KEYMAP=us-acentos\n")
  mkdirSync(join(s.root, "usr/share/systemd"), { recursive: true })
  writeFileSync(join(s.root, "usr/share/systemd/kbd-model-map"), "us-acentos us pc105 intl terminate:ctrl_alt_bksp\n")
  const r = s.go(["--from-install"], { PATH: [fakeBin, process.env.PATH].join(":"), HYPRLAND_INSTANCE_SIGNATURE: "", XDG_RUNTIME_DIR: join(s.dir, "none") })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.ok(!existsSync(join(s.fake, "snapper.log")))
  assert.match(s.read("usr/local/share/nagi-greeter/machine.lua"), /kb_layout = "us", kb_variant = "intl"/)
})

test("--from-update: no snapshot of its own; greetd enabled: only the next login", t => {
  const s = setup(t)
  mkdirSync(join(s.root, "etc/systemd/system"), { recursive: true })
  symlinkSync("/usr/lib/systemd/system/greetd.service", join(s.root, "etc/systemd/system/display-manager.service"))
  const r = s.go(["--from-update"])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!existsSync(join(s.fake, "snapper.log")))
  assert.match(r.stdout, /takes effect at the next login/)
  assert.doesNotMatch(r.stdout, /systemctl enable greetd/)
})

// task 41b: the main display reaches the greeter through the copy's display.json, from the
// settings of whoever ran the install (made-up names: no real serial in a test)
test("the main display: copied at install, the doctor says when yours changed since", t => {
  const s = setup(t)
  const settings = join(s.home, ".config/nagi/settings.json")
  const doctor = () => {
    const r = spawnSync(join(repo, "bin/nagi"), ["doctor", "--json"], { encoding: "utf8",
      env: { ...s.env, PATH: [fakeBin, process.env.PATH].join(":"), XDG_CONFIG_HOME: join(s.home, ".config"),
        NAGI_SYSROOT: s.root, NAGI_GREETER_USER: userInfo().username } })
    return JSON.parse(r.stdout).checks.find(c => c.id === "greeter-display")
  }
  const display = () => JSON.parse(s.read("usr/local/share/nagi-greeter/display.json"))

  // none chosen: none in the greeter
  assert.equal(s.go().status, 0)
  assert.deepEqual(display(), { primary: "" })
  assert.equal(doctor().status, "ok")

  mkdirSync(join(s.home, ".config/nagi"), { recursive: true })
  writeFileSync(settings, JSON.stringify({ displays: { primary: "desc:Made Up Panel X0000" } }))
  let check = doctor()
  assert.equal(check.status, "warn")
  assert.match(check.text, /differs from yours/)
  assert.ok(!check.text.includes("X0000"), "the line never names the display")
  assert.match(check.fix, /nagi greeter install/)

  const r = s.go()
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!r.stdout.includes("X0000"), "the install doesn't print it either")
  assert.deepEqual(display(), { primary: "desc:Made Up Panel X0000" })
  check = doctor()
  assert.deepEqual([check.status, check.text], ["ok", "the greeter has your main display"])

  // an older install: no display.json
  rmSync(join(s.root, "usr/local/share/nagi-greeter/display.json"))
  assert.match(doctor().text, /no main display \(an older install\)/)
})

// 44f: the theme reaches the greeter the same way, through the copy's appearance.json
// (appearance.theme and only that); the greeter's Hyprland background follows it
test("the theme: copied at install, the doctor says when yours changed since", t => {
  const s = setup(t)
  const settings = join(s.home, ".config/nagi/settings.json")
  const doctor = () => {
    const r = spawnSync(join(repo, "bin/nagi"), ["doctor", "--json"], { encoding: "utf8",
      env: { ...s.env, PATH: [fakeBin, process.env.PATH].join(":"), XDG_CONFIG_HOME: join(s.home, ".config"),
        NAGI_SYSROOT: s.root, NAGI_GREETER_USER: userInfo().username } })
    return JSON.parse(r.stdout).checks.find(c => c.id === "greeter-theme")
  }
  const share = "usr/local/share/nagi-greeter/"
  const appearance = () => JSON.parse(s.read(share + "appearance.json"))
  const setTheme = (theme, extra = {}) => {
    mkdirSync(join(s.home, ".config/nagi"), { recursive: true })
    writeFileSync(settings, JSON.stringify({ ...extra, appearance: { theme, surfaceBorders: false } }))
  }
  const akaneBg = JSON.parse(readFileSync(join(repo, "themes/nagi-akane/theme.json"), "utf8")).color.bg.slice(1)
  const shizukaBg = JSON.parse(readFileSync(join(repo, "themes/nagi-shizuka/theme.json"), "utf8")).color.bg.slice(1)

  // none chosen: none in the copy (the greeter shows Shizuka), the same as yours
  let r = s.go()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /theme: nagi-shizuka/)
  assert.deepEqual(appearance(), {})
  assert.match(s.read(share + "machine.lua"), new RegExp("background_color = \"rgb\\(" + shizukaBg + "\\)\""))
  assert.deepEqual([doctor().status, doctor().text], ["ok", "the greeter has your theme (nagi-shizuka)"])

  // you switch to Akane: the doctor warns and gives the command
  setTheme("nagi-akane", { displays: { primary: "DP-9" } })
  let check = doctor()
  assert.equal(check.status, "warn")
  assert.equal(check.text, "the greeter's theme (nagi-shizuka) differs from yours (nagi-akane)")
  assert.match(check.fix, /nagi greeter install/)

  // installed again: only appearance.theme went to the copy
  r = s.go()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /theme: nagi-akane/)
  assert.deepEqual(appearance(), { appearance: { theme: "nagi-akane" } })
  assert.match(s.read(share + "machine.lua"), new RegExp("background_color = \"rgb\\(" + akaneBg + "\\)\""))
  assert.deepEqual([doctor().status, doctor().text], ["ok", "the greeter has your theme (nagi-akane)"])
  // the copy carries Akane's picture and its license
  for (const size of ["1920x1080", "2560x1440", "3440x1440"])
    assert.ok(existsSync(join(s.root, share, "default/wallpapers/greeter/nagi-sun-akane", size + ".png")), size)
  assert.ok(existsSync(join(s.root, share, "default/wallpapers/LICENSE")))
  assert.ok(existsSync(join(s.root, share, "shell/wallpaper/js/source.js")))

  // the old id: copied as written, the same theme as Shizuka for the doctor
  setTheme("nagi-dark")
  assert.deepEqual([doctor().status, doctor().text], ["warn", "the greeter's theme (nagi-akane) differs from yours (nagi-shizuka)"])
  assert.equal(s.go().status, 0)
  assert.deepEqual(appearance(), { appearance: { theme: "nagi-dark" } })
  assert.deepEqual([doctor().status, doctor().text], ["ok", "the greeter has your theme (nagi-shizuka)"])

  // an older install: no appearance.json
  rmSync(join(s.root, share, "appearance.json"))
  check = doctor()
  assert.equal(check.status, "warn")
  assert.match(check.text, /no theme \(an older install: it shows nagi-shizuka\)/)
})

// 49d: the clock's choice goes the same way; Automatic isn't written (the greeter reads the locale)
test("the clock: copied at install, the doctor says when yours changed since", t => {
  const s = setup(t)
  const settings = join(s.home, ".config/nagi/settings.json")
  mkdirSync(join(s.home, ".config/nagi"), { recursive: true })
  const set = clock => writeFileSync(settings, JSON.stringify({ clock, appearance: { theme: "nagi-akane" } }))
  const file = join(s.root, "usr/local/share/nagi-greeter/appearance.json")
  const appearance = () => JSON.parse(readFileSync(file, "utf8"))
  const doctor = () => JSON.parse(spawnSync(join(repo, "bin/nagi"), ["doctor", "--json"], { encoding: "utf8",
    env: { ...s.env, XDG_CONFIG_HOME: join(s.home, ".config"), NAGI_SYSROOT: s.root, NAGI_GREETER_USER: userInfo().username } })
    .stdout).checks.find(c => c.id === "greeter-clock")
  set({ format: "24h", weekStart: "monday" })
  const r = s.go()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^clock: 24h /m)
  assert.deepEqual(appearance(), { appearance: { theme: "nagi-akane" }, clock: { format: "24h" } })
  assert.equal(doctor(), undefined)
  set({ format: "12h" })
  assert.deepEqual([doctor().status, doctor().text], ["warn", "the greeter's clock (24h) differs from yours (12h)"])
  set({ format: "auto" })
  assert.equal(s.go().status, 0)
  assert.deepEqual(appearance(), { appearance: { theme: "nagi-akane" } })
  assert.equal(doctor(), undefined)
})
