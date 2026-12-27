// install.sh on a pretend new CachyOS (tests/install-world.mjs): when it stops before any change. Nothing is installed or enabled, no
// system file is read or written: NAGI_SYSROOT stands in for /.
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, writeFileSync, rmSync, existsSync, symlinkSync } from "node:fs"
import { join } from "node:path"
import { changing, setup } from "../install-world.mjs"

// at the same time: each one waits for whole installations
suite("refusals", { concurrency: 4 }, () => {
test("stops, saying why and writing nothing: another system, another desktop, no space, no network", async t => {
  const s = setup(t)
  const refused = async (re, extra) => {
    s.forget()
    const r = await s.install(["--yes"], extra)
    assert.equal(r.status, 1, r.stdout)
    assert.match(r.stdout.replace(/\n {2}/g, " "), re)
    assert.match(r.stdout, /Nothing was changed/)
    assert.deepEqual(s.calls().filter(changing), [])
    assert.ok(!existsSync(s.config))
  }
  await refused(/isn't Nagi's[\s\S]*"No Desktop"/, { HYPRLAND_INSTANCE_SIGNATURE: "abc" })
  await refused(/another desktop/, { WAYLAND_DISPLAY: "wayland-1" })
  // a live instance seen from a TTY
  const inst = join(s.env.XDG_RUNTIME_DIR, "hypr/abc")
  mkdirSync(inst, { recursive: true })
  writeFileSync(join(inst, "hyprland.lock"), process.pid + "\nwayland-9\n")
  await refused(/a Hyprland session that isn't Nagi's/)
  rmSync(inst, { recursive: true })
  s.set({ sessions: [{ id: "c1", type: "wayland", class: "greeter", desktop: "" }, { id: "3", type: "wayland", class: "user", desktop: "KDE" }] })
  await refused(/a graphical session is open/)
  s.set({ sessions: [{ id: "c1", type: "wayland", class: "greeter", desktop: "" }, { id: "3", type: "tty", class: "user", desktop: "" }] })
  const manager = join(s.sys, "etc/systemd/system/display-manager.service")
  mkdirSync(join(s.sys, "etc/systemd/system"), { recursive: true })
  symlinkSync("/usr/lib/systemd/system/sddm.service", manager)
  await refused(/sddm is this system's login screen/)
  rmSync(manager)
  symlinkSync("/usr/lib/systemd/system/greetd.service", manager)
  s.set({ df: { root: 9e9 } })
  await refused(/Nagi needs 10 GB free/)
  s.set({ df: { boot: 1e8 } })
  await refused(/500 MB free in \/boot/)
  s.set({ df: {}, noNetwork: true })
  await refused(/nmtui/)
  s.set({ noNetwork: false })
  const os = s.read("etc/os-release")
  writeFileSync(join(s.sys, "etc/os-release"), 'NAME="Arch Linux"\nID=arch\n')
  await refused(/only on CachyOS/)
  writeFileSync(join(s.sys, "etc/os-release"), os)
  mkdirSync(join(s.sys, "usr/share/omarchy"), { recursive: true })
  await refused(/Omarchy/)
  rmSync(join(s.sys, "usr/share/omarchy"), { recursive: true })
  // greetd is fine, and so is Nagi's own session, once installed
  assert.equal((await s.install()).status, 0)
  s.set({ sessions: [{ id: "3", type: "wayland", class: "user", desktop: "Hyprland" }] })
  assert.equal((await s.install(["--yes"], { NAGI_HYPR: "1", HYPRLAND_INSTANCE_SIGNATURE: "abc", WAYLAND_DISPLAY: "wayland-1" })).status, 0)
  assert.equal((await s.install()).status, 0)
  // no terminal, no --yes; a password nobody can give
  assert.match((await s.install([])).stderr, /run it in a terminal/)
  const p = setup(t, { state: { sudoAsks: true } })
  assert.match((await p.install()).stderr, /sudo needs your password/)
})
})
