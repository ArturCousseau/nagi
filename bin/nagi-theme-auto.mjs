// `nagi theme auto on|off|status|times|check`: the theme turns into its pair (theme.json `pair`) at
// two times of the day (63a, docs/agents/theme.md). When: shell/js/themeauto.js.
// The choice is appearance.auto of <config>/settings.json ({ on, light, dark }); the theme in use
// stays appearance.theme, written here as `nagi theme set` does. Kept apart from the settings (which
// may be in a dotfiles repo): <state>/theme-auto.json
//   mark  the last time handled (themeauto.js markOf)
//   back  { theme, to }: `theme` came from `to` by itself and goes back to it, whatever its own pair says.
//         It only counts while `theme` is the one in use. Gone once back in `to` (whose `pair`
//         counts again), or with another theme chosen by hand
// `check` is what the shell runs (services/ThemeAuto.qml, `nagi shell run`): it switches if a time
// has gone by, and says when to ask again.
// Env: NAGI_STATE_DIR. Tests and the nested session only: NAGI_THEME_CLOCK, a file with the epoch
// seconds to take for now.
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { root, home, fail, print, read, readJson, writeFile } from "./nagi-theme-lib.mjs"
import { activeTheme, glance, reloadHyprland, rules, saveAppearance, settingsFile } from "./nagi-theme-user.mjs"
import { refreshApps } from "./nagi-theme-apps.mjs"

const clock = vm.createContext({})
vm.runInContext(fs.readFileSync(path.join(root, "shell/js/themeauto.js"), "utf8"), clock, { filename: "themeauto.js" })

const stateDir = process.env.NAGI_STATE_DIR || path.join(process.env.XDG_STATE_HOME || path.join(home, ".local/state"), "nagi")
const file = path.join(stateDir, "theme-auto.json")
const USAGE = "usage: nagi theme auto on|off | times <light HH:MM> <dark HH:MM> | status [--json|--line] | check [--json]"

function now() {
  const fake = process.env.NAGI_NESTED === "1" || process.env.NAGI_TEST_GUARD === "1" ? process.env.NAGI_THEME_CLOCK : ""
  const at = fake ? Number(read(fake)) * 1000 : 0
  return at || Date.now()
}
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

// { on, light, dark, error }: the defaults, with what the user's file has; `error`: why the times can't be used
function config() {
  const of = f => {
    const a = readJson(f).appearance
    return rules.isObject(a?.auto) ? a.auto : {}
  }
  const { on, light, dark } = { ...of(path.join(root, "default/nagi/settings.json")), ...of(settingsFile) }
  return { on: on === true, light, dark, error: clock.timesError(light, dark) }
}

// the state, read again for each change, so two runs at once don't undo each other
function keep(change) {
  const was = readJson(file)
  const text = JSON.stringify(change({ ...was }), null, 2) + "\n"
  if (text !== read(file)) writeFile(file, text)
}
const without = (o, key) => { delete o[key]; return o }

// the theme that `t` (glance) turns into, or null: the one it came from, else its pair
function partner(t) {
  const back = readJson(file).back
  const from = rules.isObject(back) && back.theme === activeTheme() ? glance(back.to) : null
  if (from && (!t || from.scheme !== t.scheme)) return from
  return t && t.pair ? glance(t.pair) : null
}

// `nagi record` is recording: its record.json, and its recorder there still
function recording() {
  const r = readJson(path.join(stateDir, "record.json"))
  const stat = Number.isInteger(r.pid) ? read("/proc/" + r.pid + "/stat") : null
  const f = stat ? stat.slice(stat.lastIndexOf(")") + 2).split(" ") : ["Z"]
  return f[0] !== "Z" && f[19] === String(r.pidStart)
}

// A theme chosen by hand (`nagi theme set`): it stays until the next time, and if it is another one,
// where the last came from is forgotten
export function chosen(another) {
  const c = config()
  if (!c.on && !fs.existsSync(file)) return
  const at = now()
  keep(s => {
    if (another) delete s.back
    if (c.on && !c.error) s.mark = clock.markOf(c, clock.last(c, at), zone())
    return s
  })
}

// switches if a time has gone by since the last handled → { on, switched, waiting, next }
function check() {
  const c = config(), at = now()
  if (!c.on || c.error) {
    // turned off: turned on again, the theme of the hour comes at once. Not for a file that doesn't read
    if (!c.on && Object.keys(readJson(settingsFile)).length && readJson(file).mark) keep(s => without(s, "mark"))
    return { on: c.on, switched: "", waiting: "", next: null }
  }
  const next = clock.next(c, at).at
  const now_ = clock.decide(c, readJson(file).mark, at, zone())
  let switched = "", returned = false
  if (now_.due) {
    if (recording()) return { on: true, switched, waiting: "recording", next }
    const id = activeTheme(), t = glance(id), to = partner(t)
    if (to && to.scheme === now_.mode && (!t || t.scheme !== now_.mode)) {
      // The order is what makes a write that fails harmless. Going: `back` first, as without it the
      // origin would be lost; if the switch then fails, `back` names a theme that isn't in use.
      // Returning: nothing first; `back` goes at the end, with the mark
      const back = readJson(file).back
      returned = rules.isObject(back) && back.theme === id && back.to === to.id
      if (!returned) keep(s => ({ ...s, back: { theme: to.id, to: id } }))
      saveAppearance(a => {
        // chosen by hand in the meantime: that one stays
        if ((a.theme || rules.DEFAULT) !== id) return a
        switched = to.id
        return { ...a, theme: to.id }
      })
    }
  }
  // before the state: if that can't be written, Hyprland, GTK and Qt still follow the shell
  if (switched) {
    reloadHyprland()
    refreshApps()
  }
  keep(s => ({ ...(switched && returned ? without(s, "back") : s), mark: now_.mark }))
  return { on: true, switched, waiting: "", next }
}

// what it does and when, for a person, the settings page (`line`) and scripts
function status() {
  const c = config(), at = now()
  const id = activeTheme(), t = glance(id), to = partner(t)
  const both = t && to ? (t.scheme === "light" ? [t, to] : [to, t]) : null
  const out = {
    on: c.on, light: c.light, dark: c.dark, theme: id, label: t ? t.label : id,
    pair: to ? { value: to.id, label: to.label } : null, next: null,
    reason: c.error ? "the times can't be used: " + c.error : !t && !to ? id + " is not installed"
      : !to ? t.label + " has no pair" : !c.on ? "off" : ""
  }
  if (c.on && !c.error) {
    const e = clock.next(c, at)
    const stays = !to || to.scheme !== e.mode
    out.next = { mode: e.mode, at: new Date(e.at).toISOString(), theme: stays ? id : to.id, label: stays ? out.label : to.label, switches: !stays }
    if (!out.reason && recording() && clock.decide(c, readJson(file).mark, at, zone()).due) out.reason = "waiting for the recording to end"
  }
  const line = c.error ? out.reason : both ? both[0].label + " and " + both[1].label
    : t ? t.label + " has no pair: it stays" : id + " is not installed"
  return { out, line, both }
}

function say(json) {
  const { out, both } = status()
  if (json) return print(out)
  const n = out.next
  const when = n && new Date(n.at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
  print([
    (out.on ? "on" : "off") + ": light from " + out.light + ", dark from " + out.dark,
    both ? "pair: " + both[0].label + " and " + both[1].label : "",
    n ? "next: " + n.mode + ", " + when + ": " + (n.switches ? n.label : out.label + " stays") : "",
    out.reason && out.reason !== "off" ? (out.on ? "doesn't switch: " : "wouldn't switch: ") + out.reason : "",
    !out.pair && !out.reason.startsWith("the times") ? "Nothing switches until a theme with a pair is chosen (nagi theme list)." : ""
  ].filter(Boolean).join("\n"))
}

export function auto(args) {
  const json = args.includes("--json")
  const [verb, ...rest] = args.filter(a => a !== "--json")
  const save = change => saveAppearance(a => ({ ...a, auto: { ...(rules.isObject(a.auto) ? a.auto : {}), ...change } }))
  try {
    if (verb === "status" && !json && rest.length === 1 && rest[0] === "--line") return print(status().line)
    if (verb === "times" && rest.length === 2) {
      const why = clock.timesError(...rest)
      if (why) fail("auto times: " + why)
      save({ light: rest[0], dark: rest[1] })
      check()
      return say(json)
    }
    if (rest.length) fail(USAGE)
    if (verb === "status") return say(json)
    if (verb === "check") {
      const done = check()
      return json ? print(done) : done.switched ? print(done.switched) : undefined
    }
    if (verb !== "on" && verb !== "off") fail(USAGE)
    const c = config()
    if (verb === "on" && c.error) fail("auto: " + c.error + " (nagi theme auto times <light> <dark>)")
    save({ on: verb === "on" })
    if (verb === "on" && !c.on) keep(s => without(s, "mark"))
    check()
    say(json)
  } catch (e) { fail("auto: " + e.message) }
}
