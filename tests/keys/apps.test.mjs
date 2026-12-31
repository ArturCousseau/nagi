// The keys of the user's apps, `app/<desktop id>` (56b), and on / off of several at once
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync, rmSync, existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { repo, world, live, bound, on, install } from "./world.mjs"
import { load, plain } from "../dock/load.mjs"

const EVIL = `it's "odd" ]] $(touch pwned) \`id\``
function apps() {
  const w = world()
  mkdirSync(join(w.h, "data/applications"), { recursive: true })
  const file = id => join(w.h, "data/applications", id + ".desktop")
  w.app = (id, name = id, more = "") => writeFileSync(file(id), `[Desktop Entry]\nType=Application\nName=${name}\nExec=true\n${more}`)
  w.gone = id => rmSync(file(id))
  w.app("t-vault", "Vault")
  w.app("org.test.Notes", "Notes")
  return w
}

test("set, off, on, reset; .desktop at the end; the row, the bind and the caps", () => {
  const w = apps()
  assert.equal(w.nagi("set", "app/t-vault", "HYPR + O").status, 0)
  assert.equal(w.nagi("set", "app/org.test.Notes.desktop", "SUPER + ALT + N").status, 0)
  assert.deepEqual(Object.keys(w.json()).sort(), ["app/org.test.Notes", "app/t-vault"])
  const r = w.rows()["app/t-vault"]
  assert.deepEqual([r.name, r.origin, r.app, r.enabled, r.missing, r.category], ["Vault", "app", "t-vault", true, false, "Your apps"])
  assert.deepEqual(on(w, "CTRL + ALT + SUPER + O").length, 1)
  assert.match(w.nagi("caps").stdout, /app\/t-vault/)
  w.nagi("off", "app/t-vault")
  assert.deepEqual(on(w, "CTRL + ALT + SUPER + O"), [])
  assert.equal(w.rows()["app/t-vault"].keys, "CTRL + ALT + SUPER + O")
  w.nagi("on", "app/t-vault")
  assert.equal(on(w, "CTRL + ALT + SUPER + O").length, 1)
  w.nagi("reset", "app/t-vault")
  assert.equal(w.rows()["app/t-vault"], undefined)
  w.nagi("set", "app/org.test.Notes", "none")
  assert.equal(w.rows()["app/org.test.Notes"], undefined)
  w.done()
})

test("no such app, a key in use, a path: refused, nothing written", () => {
  const w = apps()
  assert.match(w.nagi("set", "app/nope", "HYPR + O").stderr, /no app 'nope' is installed/)
  assert.match(w.nagi("set", "app/t-vault", "SUPER + W").stderr, /SUPER \+ W is used by Close window/)
  for (const id of ["app/", "app/../x", "app/-x", "app/a\nb"]) assert.notEqual(w.nagi("set", id, "HYPR + O").status, 0, id)
  assert.equal(existsSync(w.file("keys.json")), false)
  w.done()
})

test("an odd id and name are never code: Lua, shell, Hyprland's config", () => {
  const w = apps()
  w.app(EVIL, `Odd "]] = os.exit() ' \\\\ $(id)`)
  assert.equal(w.nagi("set", "app/" + EVIL, "HYPR + O").status, 0)
  assert.equal(on(w, "CTRL + ALT + SUPER + O").length, 1)
  assert.equal(on(w, "SUPER + W").length, 1, "the rest of the file still runs")
  const conf = join(w.h, "main.lua")
  writeFileSync(conf, `dofile(${JSON.stringify(join(repo, "default/hypr/hyprland.lua"))})\n`)
  const v = spawnSync("Hyprland", ["--verify-config", "-c", conf], { encoding: "utf8", cwd: w.h,
    env: { ...process.env, NAGI_CONFIG_DIR: w.file(""), NAGI_HYPR_USER_DIR: w.h, XDG_CONFIG_HOME: join(w.h, "xdg") } })
  if (!v.error) assert.match(v.stdout, /config ok/)
  // the event Hyprland sends and the command it runs with the shell stopped, from the file itself
  const lua = `
    local nothing = setmetatable({}, { __index = function(t) return t end, __call = function(t) return t end })
    hl = setmetatable({ bind = function() return nothing end, define_submap = function() end }, { __index = function() return nothing end })
    nagi_path = ${JSON.stringify(repo)}
    dofile(nagi_path .. "/default/hypr/bindings.lua")
    nagi_tell = function(event, command) print(event) print(command) end
    nagi_app(${JSON.stringify(EVIL)})()`
  const [event, command] = spawnSync("lua", ["-e", lua], { env: { ...process.env, NAGI_CONFIG_DIR: w.file("") }, encoding: "utf8" }).stdout.split("\n")
  const A = load("services/js/appmodes.js")
  assert.equal(A.keyEvent(event), EVIL)
  assert.equal(spawnSync("sh", ["-c", command.replace(/^app launch /, "printf %s ")], { cwd: w.h, encoding: "utf8" }).stdout, EVIL)
  assert.equal(existsSync(join(w.h, "pwned")), false)
  w.done()
})

test("removed: no bind, the row marked, `check` says it; installed again: back; apply --changed only then", () => {
  const w = apps()
  w.nagi("set", "app/t-vault", "HYPR + O")
  const at = () => statSync(w.file("hypr/keys.lua")).mtimeMs
  const t = at()
  w.nagi("apply", "--changed")
  assert.equal(at(), t, "nothing changed, nothing written")
  w.gone("t-vault")
  assert.deepEqual(on(w, "CTRL + ALT + SUPER + O"), [], "even before apply")
  assert.equal(w.rows()["app/t-vault"].missing, true)
  assert.match(w.nagi("check").stdout + w.nagi("check").stderr, /app\/t-vault/)
  w.nagi("apply", "--changed")
  assert.doesNotMatch(w.lua(), /t-vault/)
  // its key is free meanwhile
  w.app("t-vault", "Vault")
  w.nagi("apply", "--changed")
  assert.equal(on(w, "CTRL + ALT + SUPER + O").length, 1)
  w.gone("t-vault")
  assert.equal(w.nagi("reset", "app/t-vault").status, 0)
  assert.equal(w.rows()["app/t-vault"], undefined)
  w.done()
})

test("on and off of several: one write; what can't go on is left off and named", () => {
  const w = apps()
  let r = JSON.parse(w.nagi("off", "window.close", "window.float", "--json").stdout)
  assert.deepEqual(r.changed.sort(), ["window.close", "window.float"])
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([], ["window.close", "window.float"])))   // Hyprland's reload
  const set = w.nagi("set", "app/t-vault", "SUPER + W")
  assert.equal(set.status, 0, set.stderr)
  r = JSON.parse(w.nagi("on", "window.close", "window.float", "--json").stdout)
  assert.deepEqual(r.changed, ["window.float"])
  assert.equal(r.refused.length, 1)
  assert.match(r.refused[0].reason, /SUPER \+ W is used by Vault/)
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([], ["window.close"])))
  assert.equal(w.rows()["window.close"].enabled, false)
  assert.equal(w.rows()["window.float"].enabled, true)
  w.done()
})

test("an old keys.json is as it was; `app` is no extension's id", () => {
  const w = apps()
  install(w)
  writeFileSync(w.file("keys.json"), JSON.stringify({ lock: { keys: "SUPER + U" }, "t-list/items": { keys: "SUPER + ALT + I" } }))
  w.nagi("apply")
  assert.equal(on(w, "SUPER + U").length, 1)
  assert.equal(on(w, "ALT + SUPER + I").length + on(w, "SUPER + ALT + I").length, 1)
  assert.ok(!Object.keys(w.rows()).some(id => id.startsWith("app/")))
  const M = load("launcher/js/manifest.js")
  assert.ok(plain(M.RESERVED_IDS).includes("app"))
  w.done()
})

test("a user.lua bind on one of Nagi's keys: marked on both sides", () => {
  const w = world(live([[64, "W", "Mine"]]))
  const rows = Object.values(w.rows())
  assert.match(rows.find(r => r.id === "window.close").reason, /user\.lua/)
  assert.match(rows.find(r => r.origin === "user").reason, /Nagi|Replaces/)
  w.done()
})
