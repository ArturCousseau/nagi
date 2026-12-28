// shell/windows/js/switcher.js: what default/hypr/switcher.lua tells the shell
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const S = load("windows/js/switcher.js")

test("parse: only the switcher's own events", () => {
  assert.deepEqual(plain(S.parse("nagi-switch,alttab,next")), { view: "alttab", action: "next", arg: "" })
  assert.deepEqual(plain(S.parse("nagi-switch,overview,resize,-100 0")), { view: "overview", action: "resize", arg: "-100 0" })
  for (const d of ["", null, "nagi-launcher", "nagi-switch", "nagi-switch,dock,next", "nagi-switch,alttab,"]) assert.equal(S.parse(d), null)
})

test("advance: the strip's real workspaces, wrapping, never the new one", () => {
  const strip = [{ target: "1" }, { target: "5" }, { target: "name:web" }, { target: "6", isNew: true }]
  assert.equal(S.advance(strip, "1", false), "5")
  assert.equal(S.advance(strip, "name:web", false), "1")
  assert.equal(S.advance(strip, "1", true), "name:web")
  assert.equal(S.advance(strip, "gone", false), "1")
  assert.equal(S.advance(strip, "gone", true), "name:web")
  assert.equal(S.advance([{ target: "1" }], "1", false), "1")
  assert.equal(S.advance([{ target: "2", isNew: true }], "1", false), "")
})
