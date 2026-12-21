#!/usr/bin/env node
// `nagi keys [--json|--markdown|--caps <description>]`: the described binds of the running Hyprland
// (`hyprctl binds -j`, a read), through shell/services/js/keys.js.
import { readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import vm from "node:vm"

function fail(text) {
  console.error("nagi: keys: " + text)
  process.exit(1)
}

const args = process.argv.slice(2)
const one = args[0] === "--caps"
if (one ? args.length !== 2 : args.length > 1 || (args.length === 1 && args[0] !== "--json" && args[0] !== "--markdown"))
  fail("usage: nagi keys [--json|--markdown|--caps <description>]")

const ctx = vm.createContext({})
vm.runInContext(readFileSync(new URL("../shell/services/js/keys.js", import.meta.url), "utf8"), ctx)

const out = spawnSync("hyprctl", ["binds", "-j"], { encoding: "utf8" })
if (out.error) fail("needs 'hyprctl' (not in PATH)")
let binds
try {
  binds = JSON.parse(out.stdout)
} catch (e) {
  fail("no Hyprland answers (" + (out.stdout || out.stderr || "").trim() + ")")
}

const list = ctx.list(binds)
if (one) console.log(JSON.stringify(ctx.capsOf(list, args[1])))
else if (args[0] === "--json") console.log(JSON.stringify(list))
else if (args[0] === "--markdown") console.log(ctx.markdown(list))
else console.log(list.length ? ctx.table(list) : "no described binds")
