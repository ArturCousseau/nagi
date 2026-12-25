// bin/nagi-settings.mjs on a temporary config folder (file keys only: no shell, no commands)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, lstatSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const runner = fileURLToPath(new URL("../../bin/nagi-settings.mjs", import.meta.url))

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-settings-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = (...args) => spawnSync(process.execPath, [runner, ...args],
    { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: dir } })
  const read = name => JSON.parse(readFileSync(join(dir, name), "utf8"))
  return { dir, run, read }
}

test("set keeps the rest of the file; reset goes back to the default", t => {
  const { dir, run, read } = setup(t)
  writeFileSync(join(dir, "dock.json"), JSON.stringify({ pinned: ["foot"], mine: { a: 1 } }))
  assert.equal(run("get", "dock.autohide").stdout, "smart\n")
  assert.equal(run("set", "dock.autohide", "off").status, 0)
  assert.equal(run("set", "dock.magnify", "on").status, 0)
  assert.deepEqual(read("dock.json"), { pinned: ["foot"], mine: { a: 1 }, autohide: "off", magnify: true })
  assert.equal(run("get", "dock.magnify").stdout, "on\n")
  assert.equal(run("reset", "dock.autohide").status, 0)
  assert.equal(run("reset", "dock").status, 0)
  assert.deepEqual(read("dock.json"), { pinned: ["foot"], mine: { a: 1 } })
})

test("refused: a bad value, an unknown key, an invalid user file", t => {
  const { dir, run } = setup(t)
  const bad = run("set", "dock.autohide", "never")
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /dock\.autohide: 'never' is not one of off, smart, always/)
  assert.ok(!existsSync(join(dir, "dock.json")))
  assert.match(run("set", "dock.pinned", "x").stderr, /no settings row/)
  assert.match(run("set", "about.version", "x").stderr, /holds no value/)
  writeFileSync(join(dir, "dock.json"), "{ nope")
  assert.match(run("set", "dock.autohide", "off").stderr, /not valid JSON: fix it first/)
  assert.equal(readFileSync(join(dir, "dock.json"), "utf8"), "{ nope")
})

test("a linked config stays a link", t => {
  const { dir, run, read } = setup(t)
  mkdirSync(join(dir, "dotfiles"))
  symlinkSync("dotfiles/dock.json", join(dir, "dock.json"))
  assert.equal(run("set", "dock.autohide", "off").status, 0)
  assert.ok(lstatSync(join(dir, "dock.json")).isSymbolicLink())
  assert.deepEqual(read("dotfiles/dock.json"), { autohide: "off" })
})

test("user pages, a nested settings key, and Hyprland's file", t => {
  const { dir, run, read } = setup(t)
  mkdirSync(join(dir, "settings-pages"))
  writeFileSync(join(dir, "settings-pages", "mine.json"), JSON.stringify({ title: "Mine", sections: [{ id: "s", rows: [
    { id: "caps", type: "toggle", label: "Caps", key: "settings.osd.capsLock" },
    { id: "rate", type: "slider", label: "Rate", key: "hypr.input.repeat_rate", min: 10, max: 60, step: 5 }
  ] }] }))
  const pages = JSON.parse(run("pages", "--json").stdout)
  assert.ok(pages.some(p => p.id === "mine"))
  assert.equal(run("set", "settings.osd.capsLock", "on").status, 0)
  assert.deepEqual(read("settings.json"), { osd: { capsLock: true } })
  assert.equal(run("set", "hypr.input.repeat_rate", "40").status, 0)
  assert.match(readFileSync(join(dir, "hypr", "settings.lua"), "utf8"), /\["repeat_rate"\] = 40/)
  assert.equal(run("reset", "mine").status, 0)
  assert.deepEqual(read("settings.json"), {})
  assert.match(readFileSync(join(dir, "hypr", "settings.lua"), "utf8"), /No overrides/)
})

test("values: a page's rows at once (key rows only, no commands)", t => {
  const { dir, run } = setup(t)
  writeFileSync(join(dir, "dock.json"), JSON.stringify({ magnify: true, monitor: "" }))
  const r = run("values", "dock")
  assert.equal(r.status, 0)
  const v = JSON.parse(r.stdout)
  assert.deepEqual(v.magnify, { value: "on" })
  assert.deepEqual(v.autohide, { value: "smart" })
  assert.deepEqual(v["magnify-scale"], { value: null })
  assert.equal(v.monitor.value, "")
  assert.deepEqual(v.monitor.options[0], { value: "", label: "Main display" })   // the others: the connected ones
  assert.equal(run("values", "nope").status, 1)
  assert.deepEqual(JSON.parse(run("values", "displays").stdout), {})
})

test("values: a folder's path as its detail, absent when it isn't there", t => {
  const { dir, run } = setup(t)
  mkdirSync(join(dir, "shots"))
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ capture: { folder: "~/shots" } }))
  const rows = () => JSON.parse(run("values", "capture").stdout)
  const folder = Object.values(rows()).find(r => r.detail === "~/shots")
  assert.ok(folder && !folder.absent)
  rmSync(join(dir, "shots"), { recursive: true })
  assert.equal(Object.values(rows()).find(r => r.detail === "~/shots").absent, true)
})

test("pages: an optional row is left out while its tool is missing", t => {
  const { dir, run } = setup(t)
  mkdirSync(join(dir, "settings-pages"))
  const row = (id, tool, extra) => ({ id, type: "button", label: id, command: "nagi about", requires: [tool], ...extra })
  writeFileSync(join(dir, "settings-pages", "mine.json"), JSON.stringify({ title: "Mine", sections: [{ id: "s", rows: [
    row("gone", "nagi-no-such-tool", { optional: true }), row("kept", "nagi-no-such-tool"), row("there", "sh", { optional: true })] }] }))
  const page = JSON.parse(run("pages", "--json").stdout).find(p => p.id === "mine")
  assert.deepEqual(page.sections[0].rows.map(r => r.id), ["kept", "there"])
})
