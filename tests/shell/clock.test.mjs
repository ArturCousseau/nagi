// shell/js/clock.js: the clock's format and the week's first day, chosen or the locale's ("auto").
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, writeFileSync, rmSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "../dock/load.mjs"

const C = load("js/clock.js")
const repo = fileURLToPath(new URL("../../", import.meta.url))
const auto = (lcTime, lang) => {
  const l = C.localeName(lcTime, lang)
  return [C.hour12("auto", l), C.firstDay("auto", l)]
}

test("auto follows LC_TIME, else LANG", () => {
  assert.deepEqual(auto(undefined, "en_US.UTF-8"), [true, 0])
  assert.deepEqual(auto(null, "pt_BR.UTF-8"), [false, 0])
  assert.deepEqual(auto("", "de_DE.UTF-8"), [false, 1])
  assert.deepEqual(auto("de_DE.UTF-8", "en_US.UTF-8"), [false, 1])
  assert.deepEqual(auto("en_US.UTF-8", "pt_BR.UTF-8"), [true, 0])
  assert.deepEqual(auto(undefined, "ca_ES.UTF-8@valencia"), [false, 1])
  assert.deepEqual(auto(undefined, "ar_EG.UTF-8"), [true, 6])
  assert.deepEqual([auto(undefined, "en_CA"), auto(undefined, "fr_CA")], [[true, 0], [false, 0]])
})

test("auto without a locale, or one that names no country: 24-hour, Monday", () => {
  for (const [t, l] of [[undefined, undefined], [null, null], ["", ""], ["C", "en_US.UTF-8"], [undefined, "C"], [undefined, "C.UTF-8"], [undefined, "POSIX"], [undefined, "eo"]])
    assert.deepEqual(auto(t, l), [false, 1], t + " " + l)
})

test("a choice wins over the locale; anything else is auto", () => {
  assert.deepEqual([C.hour12("24h", "en_US"), C.hour12("12h", "de_DE"), C.firstDay("monday", "en_US"), C.firstDay("sunday", "de_DE")], [false, true, 1, 0])
  for (const bad of [undefined, null, "", "25h", 12]) assert.deepEqual([C.hour12(bad, "en_US"), C.firstDay(bad, "en_US")], [true, 0])
})

test("the table agrees with CLDR (Node's Intl) for common locales", () => {
  for (const l of ["en_US", "en_GB", "en_AU", "en_IN", "pt_BR", "pt_PT", "es_ES", "es_MX", "es_AR", "fr_FR", "fr_CA", "de_DE", "it_IT", "nl_NL", "sv_SE", "pl_PL",
    "ru_RU", "tr_TR", "he_IL", "ar_EG", "ar_SA", "fa_IR", "hi_IN", "ja_JP", "ko_KR", "zh_CN", "zh_TW", "id_ID", "vi_VN", "th_TH"]) {
    const tag = l.replace("_", "-")
    const cycle = new Intl.DateTimeFormat(tag, { hour: "numeric" }).resolvedOptions().hourCycle
    assert.deepEqual(auto(undefined, l), [cycle === "h12" || cycle === "h11", new Intl.Locale(tag).getWeekInfo().firstDay % 7], l)
  }
})

test("Settings: Automatic by default, a choice, and back; the detail says what Automatic is", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-clock-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = (locale, ...args) => {
    const env = { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: join(dir, "xdg"), XDG_RUNTIME_DIR: dir, NAGI_CONFIG_DIR: join(dir, "config"), ...locale }
    const r = spawnSync(join(repo, "bin/nagi"), args, { env, encoding: "utf8" })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }
  const us = { LANG: "en_US.UTF-8" }
  const saved = () => JSON.parse(readFileSync(join(dir, "config/settings.json"), "utf8"))
  const row = id => { const v = JSON.parse(run(us, "settings", "values", "datetime"))[id]; return [v.value, v.detail] }
  assert.deepEqual(row("clock"), ["auto", "Automatic is 12-hour (en_US)"])
  assert.deepEqual(row("weekStart"), ["auto", "Automatic is Sunday (en_US)"])
  run(us, "settings", "set", "settings.clock.format", "24h")
  run(us, "settings", "set", "settings.clock.weekStart", "monday")
  assert.deepEqual(saved(), { clock: { format: "24h", weekStart: "monday" } })
  assert.deepEqual(row("clock"), ["24h", "Automatic is 12-hour (en_US)"])
  run(us, "settings", "set", "settings.clock.format", "auto")
  assert.equal(saved().clock.format, "auto")
  assert.equal(row("clock")[0], "auto")
  assert.equal(run({ LANG: "en_US.UTF-8", LC_TIME: "pt_BR.UTF-8" }, "locale", "clock"), "Automatic is 24-hour (pt_BR)")
  assert.equal(run({ LANG: "C.UTF-8" }, "locale", "week-start"), "Automatic is Monday (no system locale)")
  assert.deepEqual(JSON.parse(run({}, "locale", "clock", "--json")), { locale: null, value: "24h" })
  assert.deepEqual(JSON.parse(run(us, "locale", "week-start", "--json")), { locale: "en_US", value: "sunday" })
})

test("every clock of Nagi writes the time through clock.format", () => {
  assert.deepEqual([C.timeFormat(true), C.timeFormat(false)], ["h:mm ap", "HH:mm"])
  const at = (h, m) => new Date(2026, 0, 5, h, m)
  assert.deepEqual([[0, 5], [9, 0], [12, 0], [16, 45]].map(([h, m]) => [C.timeText(at(h, m), true), C.timeText(at(h, m), false)]),
    [["12:05 am", "00:05"], ["9:00 am", "09:00"], ["12:00 pm", "12:00"], ["4:45 pm", "16:45"]])
  // no format of its own in the QML: bar, lock, toasts, notifications panel, greeter
  const qml = d => readdirSync(join(repo, d), { recursive: true }).filter(f => f.endsWith(".qml")).map(f => join(repo, d, f))
  const own = [...qml("shell"), ...qml("applets")].filter(f => /["\s](HH|h):mm( ap)?"/.test(readFileSync(f, "utf8")))
  assert.deepEqual(own, [])
})

test("the launcher's dates follow it too", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-clock-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const label = (settings, locale) => {
    writeFileSync(join(dir, "settings.json"), JSON.stringify(settings))
    return spawnSync(process.execPath, ["--input-type=module", "-e",
      `import { dayLabel } from ${JSON.stringify(join(repo, "shell/launcher/lib/files.mjs"))}; const d = +new Date(2026, 0, 5, 16, 45); console.log(dayLabel(d, d))`],
    { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: dir, LANG: locale } }).stdout.trim()
  }
  assert.equal(label({ clock: { format: "12h" } }, "pt_BR.UTF-8"), "Today 4:45 pm")
  assert.equal(label({ clock: { format: "24h" } }, "en_US.UTF-8"), "Today 16:45")
  assert.equal(label({}, "en_US.UTF-8"), "Today 4:45 pm")
})
