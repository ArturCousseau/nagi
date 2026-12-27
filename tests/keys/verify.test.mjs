// `Hyprland --verify-config` with every shape of the user's keys
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { repo, world, reloaded, install, OLD } from "./world.mjs"

test("Hyprland --verify-config: with the user's keys, and with a broken keys.lua", () => {
  const w = world()
  const conf = join(w.h, "main.lua")
  writeFileSync(conf, `dofile(${JSON.stringify(join(repo, "default/hypr/hyprland.lua"))})\n`)
  const env = Object.assign({}, process.env, { NAGI_CONFIG_DIR: w.file(""), NAGI_HYPR_USER_DIR: w.h, XDG_CONFIG_HOME: join(w.h, "xdg") })
  const verify = () => spawnSync("Hyprland", ["--verify-config", "-c", conf], { env, encoding: "utf8" })
  if (verify().error) return w.done()   // no Hyprland here
  for (const text of ["", 'return { ["lock"] = { keys = "SUPER + U" }, ["record"] = { off = true } }', "return {{{", 'return "x"', 'return { ["lock"] = { keys = "nonsense +" } }']) {
    writeFileSync(w.file("hypr/keys.lua"), text)
    const r = verify()
    assert.equal(r.status, 0, text + "\n" + r.stdout.slice(-600))
    assert.match(r.stdout, /config ok/, text)
  }
  // a moved launcher.json with an extension's own key; a key on a default's; the extension gone
  install(w)
  writeFileSync(w.file("hypr/keys.lua"), "return {}")
  writeFileSync(w.file("launcher.json"), JSON.stringify(OLD))
  for (const step of [() => w.nagi("migrate"), () => w.nagi("set", "t-list/items", "none"), () => {
    writeFileSync(w.file("keys.json"), JSON.stringify({ "t-list/items": { keys: "SUPER + V" } }))
    return w.nagi("apply")
  }, () => { rmSync(w.file("launcher/extensions/t-list"), { recursive: true }); return { status: 0 } }]) {
    const did = step()
    assert.equal(did.status, 0, did.stderr)
    const r = verify()
    assert.equal(r.status, 0, w.lua() + r.stdout.slice(-600))
    assert.match(r.stdout, /config ok/)
  }
  // both schemes, as `nagi keys scheme` writes them
  rmSync(w.file("hypr/keys.lua"))
  rmSync(w.file("keys.json"))
  for (const name of ["hyper", "super"]) {
    assert.equal(w.nagi("scheme", name).status, 0)
    reloaded(w)
    const r = verify()
    assert.equal(r.status, 0, name + "\n" + r.stdout.slice(-600))
    assert.match(r.stdout, /config ok/, name)
  }
  w.done()
})
