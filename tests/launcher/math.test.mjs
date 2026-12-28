// Math (47b) over the real qalc with fixed exchange rates: a table of what people type and what
// is shown at the left and at the right, what is not a calculation, the rates' refresh (a fake
// qalc: no network) and copying. Nothing outside the temporary folder is read or written.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { number, read, lookalike, short } from "../../shell/launcher/extensions/math/parse.mjs"

const backend = fileURLToPath(new URL("../../shell/launcher/extensions/math/backend.mjs", import.meta.url))
const temp = mkdtempSync(join(tmpdir(), "nagi-math-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const NOW = Date.parse("2026-12-19T12:00:00Z") / 1000
const bin = join(temp, "bin")
mkdirSync(bin)
writeFileSync(join(bin, "wl-copy"), `#!/bin/sh\ncat > "${temp}/copy.data"\n`, { mode: 0o755 })

let n = 0
// 1 EUR = 1.20 USD = 6.48 BRL (1 USD = 5.40 BRL)
function world(at = NOW) {
  const w = join(temp, "w" + n++)
  const rates = join(w, "data/qalculate")
  mkdirSync(rates, { recursive: true })
  writeFileSync(join(rates, "eurofxref-daily.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube><Cube time='2026-12-19'><Cube currency='USD' rate='1.2'/><Cube currency='BRL' rate='6.48'/><Cube currency='GBP' rate='0.8'/><Cube currency='JPY' rate='180'/></Cube></Cube>
</gesmes:Envelope>\n`)
  writeFileSync(join(rates, "rates.json"), JSON.stringify({ date: "2026-12-19", eur: { usd: 1.2, brl: 6.48, gbp: 0.8, jpy: 180, ars: 1800 } }, null, "\t"))
  writeFileSync(join(rates, "btc.json"), '{"data":{"base":"BTC","currency":"EUR","amount":"80000"}}')
  for (const f of ["eurofxref-daily.xml", "rates.json", "btc.json"]) utimesSync(join(rates, f), at, at)
  return w
}
const env = (w, more = {}) => ({ ...process.env, PATH: bin + ":" + process.env.PATH, HOME: join(w, "home"), NAGI_STATE_DIR: join(w, "state"),
  NAGI_MATH_DIR: "", XDG_DATA_HOME: join(w, "data"), XDG_CONFIG_HOME: join(w, "config"), XDG_CACHE_HOME: join(w, "cache"), NAGI_QALC_DATA: join(w, "data/qalculate"),
  NAGI_NOW: String(NOW), TZ: "UTC", ...more })
function math(w, req, more) {
  const r = spawnSync(backend, [JSON.stringify({ command: "math", context: "command", query: "", preferences: {}, ...req })], { env: env(w, more), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const later = (w, query, context) => new Promise((resolve, reject) => {
  const p = spawn(backend, [JSON.stringify({ command: "math", context, query, preferences: {} })], { env: env(w), stdio: ["ignore", "pipe", "inherit"] })
  let out = ""
  p.stdout.on("data", d => { out += d })
  p.on("close", () => { try { resolve(JSON.parse(out)) } catch (e) { reject(e) } })
})
const skip = spawnSync("qalc", ["--version"]).status === 0 ? false : "qalc is not installed"

// typed → left, right
const TABLE = [
  // what Artur saw
  ["10cm in m", "10 cm", "0.1 m"], ["50usd in brl", "$50", "R$ 270,00"],
  // every way of asking, with and without spaces
  ["50 usd brl", "$50", "R$ 270,00"], ["10 cm em m", "10 cm", "0.1 m"], ["10 cm to m", "10 cm", "0.1 m"], ["10 cm as m", "10 cm", "0.1 m"],
  ["10 cm into m", "10 cm", "0.1 m"], ["10 cm para m", "10 cm", "0.1 m"], ["10cm=m", "10 cm", "0.1 m"], ["10 cm = ? m", "10 cm", "0.1 m"],
  ["10cm->m", "10 cm", "0.1 m"], ["10 CM TO M", "10 cm", "0.1 m"], ["1,5 km em m", "1.5 km", "1500 m"],
  // "in" the inch
  ["10 in to cm", "10 in", "25.4 cm"], ["5in em cm", "5 in", "12.7 cm"], ["10 in in cm", "10 in", "25.4 cm"], ["10cm in in", "10 cm", "3.93701 in"],
  ["10 in cm", "10 in", "25.4 cm"], ["5 ft 3 in to cm", "5 ft 3 in", "160.02 cm"], ["2 polegadas em cm", "2 in", "5.08 cm"],
  // units
  ["5 km to miles", "5 km", "3.10686 mi"], ["100 km/h to m/s", "100 km/h", "27.7778 m/s"], ["60 mph in km/h", "60 mph", "96.5606 km/h"],
  ["2 m2 to ft2", "2 m²", "21.5278 ft²"], ["3 kg em libras", "3 kg", "6.61387 lb"], ["50 pounds to kg", "50 lb", "22.6796 kg"], ["8 fl oz to ml", "8 fl oz", "236.588 ml"], ["1 gal to l", "1 gal", "3.78541 l"],
  ["2 horas em minutos", "2 h", "120 min"], ["1 GiB to MB", "1 GiB", "1073.74 MB"], ["10 Mbps to MB/s", "10 Mbit/s", "1.25 MB/s"], ["1 kwh to kj", "1 kWh", "3600 kJ"],
  ["10 km / 2 h to km/h", "10 km / 2 h", "5 km/h"], ["2,54 centímetros para polegadas", "2.54 cm", "1 in"],
  // temperatures
  ["72f to c", "72 °F", "22.2222 °C"], ["72 °F in °C", "72 °F", "22.2222 °C"], ["-5 c to f", "-5 °C", "23 °F"], ["0 celsius to kelvin", "0 °C", "273.15 K"], ["100 c em f", "100 °C", "212 °F"],
  // money
  ["$50 to brl", "$50", "R$ 270,00"], ["R$ 270 em dólares", "R$ 270", "$50.00"], ["1.500 reais to usd", "R$ 1.500", "$277.78"], ["1.234,56 brl to usd", "R$ 1.234,56", "$228.62"],
  ["1000 eur to brl", "€1,000", "R$ 6.480,00"], ["usd to brl", "$1", "R$ 5,40"], ["50 pounds to usd", "£50", "$75.00"], ["1 usd to btc", "$1", "BTC 0.00001042"], ["10 usd to ars", "$10", "ARS 15,000.00"],
  // sums
  ["2+2", "2 + 2", "4"], ["1,5 + 2", "1.5 + 2", "3.5"], ["1.5+2", "1.5 + 2", "3.5"], ["1.234,56 + 1", "1234.56 + 1", "1235.56"], ["1,234,567 * 2", "1234567 × 2", "2469134"],
  ["2+2=", "2 + 2", "4"], ["(2+3)*4", "(2 + 3) × 4", "20"], ["3x4", "3 × 4", "12"], ["10/3", "10 / 3", "3.33333"], ["2^10", "2^10", "1024"], ["2**3", "2^3", "8"], ["-3+5", "-3 + 5", "2"],
  // 52a: taken for a date, a phone number or a screen size before
  ["30-10-10", "30 - 10 - 10", "10"], ["5-3-1", "5 - 3 - 1", "1"], ["100-20-30", "100 - 20 - 30", "50"], ["30-10-10-5", "30 - 10 - 10 - 5", "5"], ["30/10/10", "30 / 10 / 10", "0.3"],
  ["2000-500-300", "2000 - 500 - 300", "1200"], ["2026 - 10 - 10", "2026 - 10 - 10", "2006"], ["2026-10-10+1", "2026 - 10 - 10 + 1", "2007"],
  ["24 / 12 / 2026", "24 / 12 / 2026", "0.000987167"], ["200 x 300", "200 × 300", "60000"], ["2026-13-32", "2026 - 13 - 32", "1981"], ["40/12/2026", "40 / 12 / 2026", "0.00164528"], ["20x300", "20 × 300", "6000"], ["24/12/26", "24 / 12 / 26", "0.0769231"],
  ["sqrt(16)", "sqrt(16)", "4"], ["max(1,5)", "max(1, 5)", "5"], ["5!", "5!", "120"], ["2 pi", "2π", "6.28319"], ["1e3*2", "1e3 × 2", "2000"], ["2^100", "2^100", "1.26765e30"], ["sin(30 deg)", "sin(30°)", "0.5"],
  ["5 km + 300 m", "5 km + 300 m", "5.3 km"], ["5 ft + 3 in", "5 ft + 3 in", "5.25 ft"], ["2 * $5,50", "2 × $5.50", "$11.00"], ["10 km / 2 h", "10 km / 2 h", "5 km/h"],
  // percentages
  ["20% of 350", "20% of 350", "70"], ["20% de 350", "20% of 350", "70"], ["350 + 10%", "350 + 10%", "385"], ["350 - 10%", "350 - 10%", "315"], ["15% off 80 usd", "15% off $80", "$68.00"], ["7,5% of 200", "7.5% of 200", "15"]
]
// nothing at the root; in the command, no answer either
const NOT = ["hello world", "nagi workspace label 6 Q", "foo bar 3", "42", "firefox", "2+", "1/0", "5 apples + 2", "10 cm", "1080p",
  "192.168.0.1", "v1.2.3", "1.2.3", "10 cm to kg", "5 m + 3 kg", "10 cm in", "to do in may", "windows 11", "report 2 in progress", "50 usd to foo", "day to day", "3 in 1", "sqrt(-1)"]
// a date, a phone number, a screen size: sums in the command only (52a)
const LOOKALIKE = [["24/12/2026", "24 / 12 / 2026", "0.000987167"], ["2026-10-10", "2026 - 10 - 10", "2006"], ["2026-12-24", "2026 - 12 - 24", "1990"], ["1920x1080", "1920 × 1080", "2073600"],
  ["200x300", "200 × 300", "60000"], ["555-123-4567", "555 - 123 - 4567", "-4135"], ["500-200-1000", "500 - 200 - 1000", "-700"]]

test("the table: what was typed at the left, the answer in the unit asked for at the right", { skip }, async () => {
  assert.ok(TABLE.length + NOT.length >= 60)
  const w = world()
  const todo = TABLE.concat(LOOKALIKE).map(row => ["command", ...row]).concat(TABLE.map(row => ["root", ...row]), LOOKALIKE.map(([q]) => ["root", q]), NOT.map(q => ["root", q]), NOT.map(q => ["command", q]))
  const wrong = []
  const worker = async () => {
    while (todo.length > 0) {
      const [context, q, left, right] = todo.shift()
      const v = await later(w, q, context)
      const i = (v.items || [])[0]
      const got = i ? [i.hero.from.value, i.title] : []
      const want = left ? [left, right] : []
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${q}: ${got.join(" → ")} (wanted ${want.join(" → ") || "nothing"})`)
      if (!left && context === "command" && !v.error) wrong.push(q + ": the command doesn't say why")
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  assert.deepEqual(wrong, [])
})

test("numbers: a separator is thousands only where it can't be decimal", () => {
  for (const [a, b] of [["1,5", "1.5"], ["1.5", "1.5"], ["1.234,56", "1234.56"], ["1,234.56", "1234.56"], ["1.234.567", "1234567"], ["1,234", "1.234"], [".5", "0.5"], ["1.2.3", null], ["1,23,4", null], ["12,34.5", null]])
    assert.equal(number(a), b, a)
  assert.deepEqual(["1048576", "142857.142857", "0.000123456789", "1000000.4"].map(short), ["1048576", "142857", "0.000123457", "1000000"])
})

test("a date, a phone number and a screen size, only whole and with no spaces, are not for the root", () => {
  for (const q of LOOKALIKE.map(r => r[0]).concat("1/1/2000", "12-31-2026", "2026/1/5", "640X480", "1920×1080")) assert.ok(lookalike(q), q)
  for (const q of ["30/10/10", "24/12/26", "2026 - 10 - 10", "2026-10-10+1", "2026-13-32", "0/12/2026", "24/12-2026", "2000-500-300", "555 123-4567", "1555-123-4567", "20x300", "12345x300", "200 x 300", "1080p"])
    assert.ok(!lookalike(q), q)
  for (const q of ["192.168.0.1", "10.0.0.1/24", "1.2.3", "v1.2.3", "firefox"]) assert.equal(read(q).kind, "no", q)
})

test("the expression is data: nothing but what was understood reaches qalc", () => {
  for (const q of ["1; quit", "1 + $(id)", "set exp 1", "1+1 --help", "`id`+1", "x" + "1+".repeat(200)]) assert.equal(read(q).kind, "no", q)
})

test("copying gives what is shown, the full value on request, and remembers ten", { skip }, () => {
  const w = world()
  const copied = () => readFileSync(join(temp, "copy.data"), "utf8")
  const third = math(w, { query: "10/3" }).items[0]
  const act = (action, item) => math(w, { context: "action", action, item }).notice
  assert.deepEqual(third.actions.slice(0, 3).map(a => a.id), ["copy", "copy-full", "copy-both"])
  assert.equal(act("copy", third.id), "Copied")
  assert.equal(copied(), "3.33333")
  act("copy-full", third.id)
  assert.equal(copied(), "3.333333333333333")
  act("copy-both", third.id)
  assert.equal(copied(), "10 / 3 = 3.33333")
  const cash = math(w, { query: "50 usd in brl" }).items[0]
  assert.deepEqual(cash.hero.to, { value: "270,00", unit: "R$", unitFirst: true })
  assert.ok(cash.actions.some(a => a.id === "update-rates"))
  act("copy", cash.id)
  assert.equal(copied(), "R$ 270,00")
  act("copy-full", cash.id)
  assert.equal(copied(), "270 BRL")
  assert.deepEqual(math(w, {}).items.map(i => [i.title, i.subtitle]), [["R$ 270,00", "$50"], ["3.33333", "10 / 3"]])
  for (let i = 1; i <= 12; i++) act("copy", "calc:" + JSON.stringify([i + " + 1", String(i + 1), String(i + 1)]))
  assert.equal(math(w, {}).items.length, 10)
  assert.equal(act("clear", cash.id), "History cleared")
  assert.deepEqual(math(w, {}).items, [])
})

test("rates older than a day are refreshed in the background, at most every 6 hours; the old ones answer meanwhile", { skip }, async () => {
  const w = world(NOW - 3 * 86400)
  const log = join(w, "updates")
  // -e is logged and does nothing (as offline); anything else is the real qalc
  const real = spawnSync("sh", ["-c", "command -v qalc"], { encoding: "utf8" }).stdout.trim()
  const fake = join(w, "bin")
  mkdirSync(fake)
  writeFileSync(join(fake, "qalc"), `#!/bin/sh\ncase " $* " in *" -e "*) echo x >> "${log}"; sleep 2; exit 0;; esac\nexec "${real}" "$@"\n`, { mode: 0o755 })
  const more = { PATH: fake + ":" + bin + ":" + process.env.PATH }
  const updates = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0
  const wait = async () => { for (let t = 0; t < 40 && updates() === 0; t++) await new Promise(r => setTimeout(r, 50)) }
  assert.equal(math(w, { query: "2+2" }, more).items[0].hero.note, "")
  assert.equal(updates(), 0)
  const start = Date.now()
  const first = math(w, { query: "50 usd in brl" }, more).items[0]
  assert.ok(Date.now() - start < 1900, "the answer doesn't wait for the update")
  assert.equal(first.title, "R$ 270,00")
  assert.equal(first.hero.note, "Exchange rates from 16 Dec 2026 (3 days old) · updating…")
  await wait()
  assert.equal(updates(), 1)
  assert.equal(math(w, { query: "51 usd in brl" }, more).items[0].hero.note, "Exchange rates from 16 Dec 2026 (3 days old)")
  math(w, { query: "50 usd in brl" }, { ...more, NAGI_NOW: String(NOW + 5 * 3600) })
  assert.equal(updates(), 1)
  rmSync(log)
  math(w, { query: "50 usd in brl" }, { ...more, NAGI_NOW: String(NOW + 7 * 3600) })
  await wait()
  assert.equal(updates(), 1)
  // fresh ones are left alone, and by hand it says when nothing came
  const fresh = world()
  assert.equal(math(fresh, { query: "1 eur to usd" }, more).items[0].hero.note, "Exchange rates from 19 Dec 2026")
  assert.match(math(w, { context: "action", action: "update-rates", item: "" }, more).notice, /Could not update/)
})

test("without downloaded rates the note has the package's date", { skip }, () => {
  const w = world()
  const sys = join(w, "sys")
  mkdirSync(sys)
  writeFileSync(join(sys, "eurofxref-daily.xml"), "<Cube time='2026-12-18'>")
  const v = math(w, { query: "10 eur to usd" }, { NAGI_QALC_SYSTEM: sys, NAGI_QALC_DATA: join(w, "none/qalculate") })
  assert.match(v.items[0].hero.note, /^Exchange rates from 18 Dec 2026 \(yesterday\)/)
})
