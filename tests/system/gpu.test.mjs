// The graphics card, with a made-up /sys: what the installer and nagi doctor say about it, and the
// variables that the session and the login screen get (default/hypr/gpu.lua).
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { CARD, repo, setup } from "../install-world.mjs"

const { amd, intel, nvidia, vm } = CARD
const off = { "DP-1": "disconnected", "HDMI-A-1": "disconnected" }
const ALL = "GSK_RENDERER=gl LIBVA_DRIVER_NAME=nvidia __GLX_VENDOR_LIBRARY_NAME=nvidia", ONLY_GSK = "GSK_RENDERER=gl"
const UTILS = { pacman: ["nvidia-utils"] }

// cards, the installer's rows, the variables, the doctor's lines, does Install run chwd; what else is there
const cases = {
  "AMD": [[amd], [/^AMD RX 6800\S*.*, driver in use +ok$/], "", [/^ok .*driver amdgpu$/]],
  "Intel": [[intel], [/^Intel Iris Xe, driver in use +ok$/], "", [/^ok .*driver i915$/]],
  "a virtual machine": [[vm], [/^Virtual machine +note$/], "", [/^ok .*Virtual machine/]],
  "NVIDIA with its driver": [[nvidia], [/^NVIDIA RTX 3060 Ti, driver in use +ok$/], ALL, [/^ok .*driver nvidia, modeset on$/]],
  "NVIDIA with nouveau": [[{ ...nvidia, driver: "nouveau" }], [/no driver +note$/], "", [/^warn .*nouveau in use/], true],
  "NVIDIA with no driver": [[{ ...nvidia, driver: "" }], [/no driver +note$/], "", [/^warn .*no driver in use/], true],
  "NVIDIA, installed and not in use yet": [[{ ...nvidia, driver: "nouveau" }], [/driver after the restart +ok$/], "", [/^warn .*installed but not in use/], false, UTILS],
  "NVIDIA too old for its driver, on nouveau": [[{ ...nvidia, device: "0fc6", driver: "nouveau" }], [/driver in use +ok$/], "", [/^ok /]],
  "NVIDIA without modeset": [[{ ...nvidia, connectors: {} }], [/no modeset +note$/], ALL, [/^fail .*without modeset/], false, { modeset: "N" }],
  "hybrid, the screen on Intel": [[intel, { ...nvidia, boot: 0, connectors: off }], [/^Intel Iris Xe, screen, driver in use +ok$/, /^NVIDIA RTX 3060 Ti, driver in use +ok$/], ONLY_GSK, [/^ok /, /^ok /]],
  "hybrid, a monitor on the NVIDIA too": [[intel, { ...nvidia, boot: 0 }], [/screen/, /screen/], ONLY_GSK, [/^ok /, /^ok /]],
  "hybrid, the screen on the NVIDIA": [[{ ...intel, connectors: { "eDP-1": "disconnected" }, boot: 0 }, nvidia], [/^Intel Iris Xe, driver/, /^NVIDIA .*, screen, driver/], ALL, [/^ok /, /^ok /]],
  "hybrid, no screen on, started on Intel": [[{ ...intel, connectors: { "eDP-1": "disconnected" } }, { ...nvidia, boot: 0, connectors: off }], [/driver/, /driver/], ONLY_GSK, [/^ok /, /^ok /]],
  "AMD with an NVIDIA that has no driver": [[amd, { ...nvidia, boot: 0, driver: "nouveau", connectors: off }], [/ok$/, /no driver +note$/], "", [/^ok /, /^warn /], true],
  "two AMD": [[amd, { ...amd, boot: 0, device: "164c", connectors: off }], [/RX 6800.*, screen/, /AMD Lucienne, driver/], "", [/^ok /, /^ok /]],
  "none": [[], [/^no graphics card found +note$/], "", []],
}

suite("graphics cards", { concurrency: 6 }, () => {
  for (const [name, [cards, rows, vars, doctor, chwd = false, more = {}]] of Object.entries(cases)) test(name, async t => {
    const s = setup(t, { cards })
    if (more.pacman) { s.run("pacman", ["-S", ...more.pacman]) }
    if (more.modeset) {
      const f = join(s.sys, "sys/module/nvidia_drm/parameters/modeset")
      mkdirSync(dirname(f), { recursive: true })
      writeFileSync(f, more.modeset + "\n")
    }
    const dry = (await s.install(["--dry-run"])).stdout
    const facts = dry.split("\n").filter(l => /^ {2}Graphics {3}/.test(l)).map(l => l.slice(14))
    assert.equal(facts.length, rows.length, dry)
    rows.forEach((re, i) => assert.match(facts[i], re))
    assert.equal(/'sudo' 'chwd' '-a'/.test(dry), chwd)
    const lua = `for _, v in ipairs(dofile("${repo}/default/hypr/gpu.lua")) do io.write(v[1], "=", v[2], " ") end`
    assert.equal(s.run("lua", ["-e", lua]).stdout.trim(), vars)
    const said = (await s.doctor()).checks.filter(c => /^gpu/.test(c.id)).map(c => c.status + " " + c.text)
    assert.equal(said.length, doctor.length, said.join("\n"))
    doctor.forEach((re, i) => assert.match(said[i], re))
  })
})

test("the login screen's copy has the same file", () => {
  assert.match(readFileSync(join(repo, "default/greeter/system/hyprland.lua"), "utf8"), /gpu\.lua/)
  assert.match(readFileSync(join(repo, "install/greeter-files.sh"), "utf8"), /default\/hypr\/gpu\.lua/)
})
