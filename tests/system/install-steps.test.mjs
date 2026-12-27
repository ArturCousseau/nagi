// install.sh on a pretend new CachyOS (tests/install-world.mjs): a step that fails, and the next try. Nothing is installed or enabled, no
// system file is read or written: NAGI_SYSROOT stands in for /.
import "../env-guard.mjs"
import { suite, test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { CARD, exe, setup } from "../install-world.mjs"

// at the same time: each one waits for whole installations
suite("steps", { concurrency: 4 }, () => {
test("a failure in each step: what stops, what goes on, and the next try finishes without doing it twice", async t => {
  // a long message goes on in the next line
  const text = r => (r.stdout + r.stderr).replace(/Could not\n {2}resolve/, "Could not resolve")
  const s = setup(t, { yay: false, cards: [{ ...CARD.nvidia, driver: "nouveau" }] })
  // the packages: stops there
  s.set({ repoFails: true })
  let r = await s.install()
  assert.equal(r.status, 1)
  assert.match(text(r), /x {3}Packages +failed[\s\S]*Could not resolve host[\s\S]*Run the same command again/)
  assert.ok(!existsSync(join(s.config, "hypr")) && !s.calls().some(c => /systemctl (--user )?enable|^yay|-- yay/.test(c)))
  // chwd, yay, a service and root's files: all go on
  s.set({ repoFails: false, noYay: true, chwd: "fails", enableFails: "bluetooth.service", rootFails: "install" })
  r = await s.install()
  assert.equal(r.status, 0, text(r))
  assert.match(text(r), /number 2, from the last try/)
  assert.match(text(r), /chwd could not install the graphics driver/)
  assert.match(text(r), /yay could not be installed[\s\S]*sudo pacman -S yay base-devel, then run this again/)
  assert.match(text(r), /lock screen's PAM file was not written/)
  assert.ok(s.state().systemd.system.enabled.includes("greetd.service"))
  assert.ok(!s.state().systemd.user.enabled.includes("hyprmoncfgd.service"))
  // then one AUR package alone; what was done isn't done again
  s.set({ noYay: false, chwd: "", enableFails: "", rootFails: "", aurFail: "gruvbox-plus-icon-theme" })
  s.forget()
  r = await s.install()
  assert.equal(r.status, 0, text(r))
  assert.match(text(r), /Not installed from the AUR: gruvbox-plus-icon-theme\. Nagi works without\.\n +yay -S gruvbox-plus-icon-theme/)
  assert.ok(!s.calls().some(c => /-Syu|greeter\.sh|enable greetd/.test(c)))
  assert.ok(s.calls().includes("sudo -n chwd -a"))
  s.set({ aurFail: "", aurOffline: true })
  assert.match(text((await s.install())), /Not installed from the AUR/)
  s.set({ aurOffline: false })
  r = await s.install()
  assert.equal(r.status, 0)
  assert.doesNotMatch(text(r), /AUR:/)
  assert.ok(s.state().systemd.user.enabled.includes("hyprmoncfgd.service"))
})

test("the snapshot fails: nothing is changed; without Btrfs + Limine, or --no-snapshot, there is none", async t => {
  let s = setup(t, { state: { denied: ["snapper"] } })
  let r = await s.install()
  assert.equal(r.status, 1)
  assert.match(r.stdout, /x {3}Snapshot +failed/)
  assert.ok(!existsSync(s.config))
  r = await s.install(["--yes", "--no-snapshot"])
  assert.equal(r.status, 0, r.stdout)
  for (const opt of [{ fs: "ext4", limine: false }, { fs: "btrfs", limine: false }]) {
    s = setup(t, opt)
    r = await s.install()
    assert.equal(r.status, 0, r.stdout)
    assert.match(r.stdout, /CachyOS · (ext4|Btrfs, no Limine) +note[\s\S]*no snapshots to go back to/)
    assert.ok(!s.calls().some(c => /^snapper|enable .*limine-snapper-sync/.test(c)))
  }
})

test("the login screen: fails to install: stops; doesn't pass its test: not enabled, and how to get in", async t => {
  const s = setup(t, { state: { rootFails: "greeter.sh" } })
  let r = await s.install()
  assert.equal(r.status, 1)
  assert.match(r.stdout, /x {3}Login screen +failed/)
  assert.ok(!s.state().systemd.system.enabled.includes("greetd.service"))
  s.set({ rootFails: "" })
  const good = readFileSync(s.quickshell, "utf8")
  exe(s.quickshell, "echo 'ReferenceError: x is not defined'; sleep 20")
  r = await s.install()
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /did not pass its test, so it is not turned on\.\n +log in here, then: uwsm start hyprland\.desktop/)
  assert.ok(!s.state().systemd.system.enabled.includes("greetd.service"))
  // the last try was before the first login still: the way on is told
  assert.match(r.stdout, /nagi apps setup/)
  writeFileSync(s.quickshell, good)
  s.set({ defaultTarget: "multi-user.target" })
  assert.equal((await s.install()).status, 0)
  assert.ok(s.state().systemd.system.enabled.includes("greetd.service"))
  assert.equal(s.state().defaultTarget, "graphical.target")
})
})
