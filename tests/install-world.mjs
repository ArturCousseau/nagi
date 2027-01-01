// A new CachyOS in a temporary folder, for install.sh and boot.sh: HOME, a stand-in for / (its /sys,
// /etc, /usr) and the fake system's programs. The PATH holds the fakes and /usr/bin without anything
// that could change this machine, so a program nobody faked is "not found", never the real one.
import { assertFakes, assertSessionFakes, fakeBin, fakeSession, SESSION_TOOLS, TOOLS } from "./fake-guard.mjs"
import assert from "node:assert/strict"
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { execFile, spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { terminal } from "./terminal.mjs"
import { fileURLToPath } from "node:url"

export const repo = fileURLToPath(new URL("../", import.meta.url)).replace(/\/$/, "")
const REAL = new Set([...TOOLS, ...SESSION_TOOLS, "su", "reboot", "poweroff", "shutdown", "halt", "localectl", "hostnamectl", "loginctl", "mkinitcpio",
  "limine", "limine-install", "setfont", "Hyprland", "hyprland", "start-hyprland", "makepkg", "busctl", "gdbus", "dbus-send", "systemd-run", "mount", "umount"])

const put = (file, text = "") => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text) }
export const exe = (file, body) => { rmSync(file, { force: true }); put(file, "#!/usr/bin/env bash\n" + body + "\n"); chmodSync(file, 0o755) }

// the cards of a fake /sys: { vendor, device, driver, boot, connectors: { "eDP-1": "connected" } }
export const CARD = {
  amd: { vendor: "1002", device: "73bf", driver: "amdgpu", boot: 1, connectors: { "DP-1": "connected", "HDMI-A-1": "disconnected" } },
  intel: { vendor: "8086", device: "46a6", driver: "i915", boot: 1, connectors: { "eDP-1": "connected" } },
  nvidia: { vendor: "10de", device: "2489", driver: "nvidia", boot: 1, connectors: { "DP-1": "connected", "HDMI-A-1": "disconnected" } },
  vm: { vendor: "1af4", device: "1050", driver: "virtio-pci", boot: 1, connectors: { "Virtual-1": "connected" } },
}
const PCI = `1002  Advanced Micro Devices, Inc. [AMD/ATI]
	164c  Lucienne
	73bf  Navi 21 [Radeon RX 6800/6800 XT / 6900 XT]
		1002 0e3a  a subsystem
10de  NVIDIA Corporation
	1c03  GP106 [GeForce GTX 1060 6GB]
	2489  GA104 [GeForce RTX 3060 Ti Lite Hash Rate]
8086  Intel Corporation
	46a6  Alder Lake-P GT2 [Iris Xe Graphics]
`
export function setCards(sys, cards) {
  rmSync(join(sys, "sys/bus/pci"), { recursive: true, force: true })
  rmSync(join(sys, "sys/class/drm"), { recursive: true, force: true })
  mkdirSync(join(sys, "sys/class/drm"), { recursive: true })
  // a bridge: not a card
  put(join(sys, "sys/bus/pci/devices/0000:00:00.0/class"), "0x060000\n")
  cards.forEach((c, n) => {
    const slot = `0000:0${n + 1}:00.0`, dev = join(sys, "sys/bus/pci/devices", slot)
    put(join(dev, "class"), "0x030000\n")
    put(join(dev, "vendor"), "0x" + c.vendor + "\n")
    put(join(dev, "device"), "0x" + c.device + "\n")
    put(join(dev, "boot_vga"), (c.boot || 0) + "\n")
    put(join(dev, "uevent"), (c.driver ? "DRIVER=" + c.driver + "\n" : "") + "PCI_CLASS=30000\n")
    if (!c.driver) return
    const driver = join(sys, "sys/bus/pci/drivers", c.driver)
    mkdirSync(driver, { recursive: true })
    symlinkSync(driver, join(dev, "driver"))
    symlinkSync(dev, join(driver, slot))
    const card = "card" + (n + 1)
    put(join(dev, "drm", card, "dev"), "")
    symlinkSync(dev, join(dev, "drm", card, "device"))
    symlinkSync(join(dev, "drm", card), join(sys, "sys/class/drm", card))
    for (const [name, status] of Object.entries(c.connectors || {})) {
      put(join(dev, "drm", card, card + "-" + name, "status"), status + "\n")
      symlinkSync(join(dev, "drm", card, card + "-" + name), join(sys, "sys/class/drm", card + "-" + name))
    }
  })
}

// opt: cards, keyboard (vconsole.conf), fs, limine, yay, bluetooth, state (of the fake system)
export function world(t, opt = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-install-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), sys = join(dir, "sysroot"), fake = join(dir, "fake"), bin = join(dir, "bin"), base = join(dir, "usr-bin")
  for (const d of [home, sys, fake, bin, base, join(dir, "run"), join(dir, "proc"), join(dir, "tmp")]) mkdirSync(d, { recursive: true })
  for (const n of readdirSync("/usr/bin")) if (!REAL.has(n)) symlinkSync(join("/usr/bin", n), join(base, n))
  const fakes = join(dir, "fakes")
  mkdirSync(fakes)
  for (const n of readdirSync(fakeBin)) if (opt.yay !== false || (n !== "yay" && n !== "paru")) symlinkSync(join(fakeBin, n), join(fakes, n))

  put(join(sys, "etc/os-release"), 'NAME="CachyOS Linux"\nID=cachyos\n')
  put(join(sys, "proc/self/mounts"), `/dev/x / ${opt.fs || "btrfs"} rw 0 0\n`)
  put(join(sys, "usr/share/hwdata/pci.ids"), PCI)
  put(join(sys, "var/lib/chwd/ids/nouveau.ids"), "0de0 0fc6\n")
  put(join(sys, "usr/share/systemd/kbd-model-map"), readFileSync("/usr/share/systemd/kbd-model-map", "utf8"))
  put(join(sys, "etc/vconsole.conf"), opt.keyboard ?? "KEYMAP=us\n")
  put(join(sys, "etc/pam.d/login"), "auth include system-local-login\n")
  put(join(sys, "etc/pam.d/greetd"), "auth include system-local-login\n")
  put(join(sys, "etc/greetd/config.toml"), "[terminal]\nvt = 1\n")
  mkdirSync(join(sys, "usr/local/share"), { recursive: true })
  mkdirSync(join(sys, "var/lib"), { recursive: true })
  if (opt.limine !== false) {
    put(join(sys, "usr/lib/systemd/system/limine-snapper-sync.service"))
    put(join(sys, "etc/snapper/configs/root"))
  }
  if (opt.bluetooth) mkdirSync(join(sys, "sys/class/bluetooth/hci0"), { recursive: true })
  setCards(sys, opt.cards || [CARD.amd])
  // the greeter's test: what a good quickshell says, or a bad one
  const quickshell = join(bin, "test-quickshell")
  exe(quickshell, "echo 'Configuration Loaded'; echo 'greeter: GreeterWindow compiles'; echo 'greeter: asks before reboot'; exec sleep 20")

  const config = join(home, ".config"), stateFile = join(fake, "state.json")
  const env = { PATH: [fakeSession, fakes, bin, base].join(":"), HOME: home, USER: "tester", XDG_CONFIG_HOME: config, XDG_STATE_HOME: join(home, ".local/state"),
    XDG_DATA_HOME: join(home, ".local/share"), XDG_CACHE_HOME: join(home, ".cache"), XDG_RUNTIME_DIR: join(dir, "run"), TMPDIR: join(dir, "tmp"),
    NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: sys, NAGI_PROC_DIR: join(dir, "proc"), NAGI_APP_DIRS: join(dir, "data"), NAGI_GREETER_SHARE: join(sys, "usr/local/share/nagi-greeter"),
    NAGI_PAM_DIR: join(sys, "etc/pam.d"), NAGI_QS: quickshell, NAGI_TEST_GUARD: "1", LANG: "C.UTF-8" }
  assertSessionFakes(env)
  const found = spawnSync("sh", ["-c", 'for t in "$@"; do command -v "$t"; done', "sh", ...REAL], { env, encoding: "utf8" }).stdout.trim().split("\n")
  for (const f of found) assert.ok(f.startsWith(fakes + "/") || f.startsWith(fakeSession + "/"), f + " is the real one")
  assertFakes({ ...env, PATH: [fakeBin, env.PATH].join(":") })

  const read = f => readFileSync(join(sys, f), "utf8")
  const state = () => JSON.parse(readFileSync(stateFile, "utf8"))
  const set = change => {
    if (!existsSync(stateFile)) spawnSync("systemctl", ["get-default"], { env })
    writeFileSync(stateFile, JSON.stringify({ ...state(), ...change }))
  }
  set({ root: true, binDir: bin, ...opt.state })
  const calls = () => !existsSync(join(fake, "calls.log")) ? []
    : readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)).map(c => [c.tool, ...(c.args || [])].join(" "))
  const forget = () => rmSync(join(fake, "calls.log"), { force: true })
  forget()
  const run = (cmd, args = [], extra = {}) => spawnSync(cmd, args, { encoding: "utf8", env: { ...env, ...extra }, input: "", timeout: 120000 })
  // the same without waiting: several installs at a time
  const start = (cmd, args = [], extra = {}, input = "") => new Promise(done => {
    const child = execFile(cmd, args, { encoding: "utf8", env: { ...env, ...extra }, timeout: 120000 },
      (error, stdout, stderr) => done({ status: error ? error.code : 0, stdout, stderr }))
    child.stdin.on("error", () => {})
    child.stdin.end(input)
  })
  const screen = (command, { extra = {}, ...o } = {}) => terminal(t, command, { env: { ...env, TERM: "linux", ...extra }, rows: 25, columns: 80, ...o })
  const log = () => readFileSync(join(home, ".local/state/nagi/install.log"), "utf8")
  return { dir, home, sys, config, env, bin, fakes, run, start, screen, calls, forget, state, set, read, log, quickshell }
}

// the greeter's files and tuigreet, which this pretend system doesn't have by itself
export function setup(t, opt) {
  const s = world(t, opt)
  exe(join(s.sys, "usr/bin/tuigreet"), "exit 1")
  return { ...s, install: (args = ["--yes"], extra) => s.start(join(repo, "install.sh"), args, extra),
    nagi: (args, extra) => s.run(join(repo, "bin/nagi"), args, extra),
    doctor: async extra => {
      const j = JSON.parse((await s.start(join(repo, "bin/nagi"), ["doctor", "--json"], { PATH: join(s.home, ".local/bin") + ":" + s.env.PATH, ...extra })).stdout)
      return { ...j, get: id => j.checks.find(c => c.id === id), bad: j.checks.filter(c => c.status !== "ok").map(c => c.id + " " + c.status) }
    } }
}

// every file under a folder: path, link target or content
export function tree(dir, base = "") {
  return readdirSync(join(dir, base)).sort().flatMap(name => {
    const rel = join(base, name), s = lstatSync(join(dir, rel))
    if (s.isSymbolicLink()) return [rel + " -> " + readlinkSync(join(dir, rel))]
    if (s.isDirectory()) return [rel + "/", ...tree(dir, rel)]
    return [rel + " = " + readFileSync(join(dir, rel), "utf8")]
  })
}

export const changing = c => /^(sudo -n (?!true|-v)|yay -S|paru|gsettings set|chwd)|^systemctl .*\b(enable|start|restart|stop|daemon-reload|reboot)\b|^pacman -S|^snapper .*create/.test(c)
