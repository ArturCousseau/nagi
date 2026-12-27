// The launcher's speed (47b2): what must never wait again. The Screenshots backend answers without
// making a thumbnail, however slow that is; the thumbnails' own process (lib/thumbs.mjs): order, a
// broken picture, cleaning; what a changed file means (js/watch.js); the selection that follows its
// item; the key's event; the doctor's check of an old Hyprland config. The windows themselves:
// tests/nested/launcher-speed.test.mjs.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readdirSync, chmodSync, renameSync, utimesSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const Watch = load("launcher/js/watch.js")
const View = load("launcher/js/view.js")
const Place = load("launcher/js/place.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-speed-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const THUMBS = join(repo, "shell/launcher/lib/thumbs.mjs")

// a fake vipsthumbnail: `slow` seconds, fails on a name with "broken", notes the order
function world(slow = 0) {
  const w = mkdtempSync(join(temp, "w"))
  for (const d of ["bin", "caps", "cache", "config"]) mkdirSync(join(w, d))
  writeFileSync(join(w, "bin/vipsthumbnail"), `#!/bin/sh
echo "$1" >> "${w}/order"
sleep ${slow}
case "$1" in *broken*) exit 1 ;; esac
out=\${5%\\[strip\\]}; [ "$4" = -o ] && out=\${5%\\[strip\\]}
echo thumb > "$out"
`)
  chmodSync(join(w, "bin/vipsthumbnail"), 0o755)
  return { w, env: { ...process.env, PATH: join(w, "bin") + ":" + process.env.PATH, NAGI_CAPTURES_DIR: join(w, "caps"),
    NAGI_THUMBNAIL_DIR: join(w, "cache"), NAGI_CONFIG_DIR: join(w, "config"), NAGI_THUMBS_IDLE: "100" } }
}
function picture(w, name, age = 0) {
  const p = join(w, "caps", name)
  writeFileSync(p, "picture " + name)
  utimesSync(p, Date.now() / 1000 - age, Date.now() / 1000 - age)
  return p
}
// the shell's side: the lines written one by one, the answers until it ends by itself
const serve = (env, folder, lines) => new Promise(res => {
  const p = spawn(THUMBS, ["serve", "t-t", "340x210", folder], { env })
  let out = ""
  p.stdout.on("data", d => out += d)
  for (const l of lines) p.stdin.write(JSON.stringify(l) + "\n")
  p.on("close", () => res(out.trim().split("\n").filter(Boolean).map(l => JSON.parse(l))))
})
const store = w => join(w, "cache/thumbs/t-t")

test("Screenshots answers at once with 200 thumbnails missing and a maker that takes 3 s", () => {
  const { w, env } = world(3)
  for (let i = 0; i < 200; i++) picture(w, "p" + i + ".png", i)
  const t = Date.now()
  const r = spawnSync(join(repo, "shell/launcher/extensions/screenshots/backend.mjs"),
    [JSON.stringify({ command: "screenshots", context: "command", query: "", limit: 200, preferences: {}, tile: { width: 340, height: 210, store: "t-t" } })],
    { env, encoding: "utf8", maxBuffer: 1 << 26 })
  const took = Date.now() - t
  assert.equal(r.status, 0, r.stderr)
  assert.equal(JSON.parse(r.stdout).items.length, 200)
  assert.equal(existsSync(join(w, "order")), false, "the backend made a thumbnail")
  assert.ok(took < 2500, "it took " + took + " ms")
})

test("thumbnails: what is on screen first, a broken picture says so, made once, ends by itself", async () => {
  const { w, env } = world(0.1)
  const all = []
  for (let i = 0; i < 24; i++) all.push(picture(w, "p" + i + ".png"))
  const broken = picture(w, "broken.png")
  const answers = await serve(env, join(w, "caps"), [{ pictures: all.concat(broken) }, { first: [broken, all[20]] }])
  assert.equal(answers.length, 25)
  assert.equal(answers.find(a => a.p === broken).t, "")
  assert.ok(answers.filter(a => a.p !== broken).every(a => existsSync(a.t)))
  // the first few were running already; then the ones asked first, before the rest
  assert.ok(answers.findIndex(a => a.p === all[20]) < 14, "the picture on screen came late")
  const made = () => spawnSync("wc", ["-l", join(w, "order")], { encoding: "utf8" }).stdout
  const before = made()
  assert.equal((await serve(env, join(w, "caps"), [{ pictures: all }])).length, 24)
  assert.equal(made(), before)
})

test("thumbnails: gone, changed and pre-47b2 ones are deleted; a folder that is away keeps its own", async () => {
  const { w, env } = world()
  const caps = join(w, "caps")
  const [a, b, c] = ["a.png", "b.png", "c.png"].map(n => picture(w, n))
  mkdirSync(join(w, "cache/thumbs/ab"), { recursive: true })
  const first = await serve(env, caps, [{ pictures: [a, b, c] }])
  assert.equal(existsSync(join(w, "cache/thumbs/ab")), false)
  const pngs = () => readdirSync(store(w)).filter(n => n.endsWith(".png")).length
  assert.equal(pngs(), 3)
  rmSync(a)
  writeFileSync(b, "another picture, edited")
  // a new capture: its thumbnail is made with nobody asking, in the stores that list its folder
  const d = picture(w, "d.png")
  assert.equal(spawnSync(THUMBS, ["add", d], { env }).status, 0)
  assert.equal(pngs(), 2, "c's and d's")
  assert.ok(existsSync(first.find(x => x.p === c).t))
  renameSync(caps, caps + "-away")
  await serve(env, caps, [{ pictures: [c] }])
  assert.equal(pngs(), 2)
})

test("a changed file: what has to be read again, which answers it ends", () => {
  const f = { extensions: ["/r/ext", "/c/launcher/extensions"], apps: ["/d/applications"], tools: ["/usr/bin/cliphist"], state: "/s", config: "/c" }
  const kinds = p => plain(Watch.kinds(p, f))
  assert.deepEqual(kinds("/c/launcher/extensions/x/manifest.json"), ["extensions"])
  assert.deepEqual(kinds("/usr/bin/cliphist"), ["extensions"])
  assert.deepEqual(kinds("/usr/bin/other"), [])
  assert.deepEqual(kinds("/d/applications/a.desktop"), ["apps"])
  assert.deepEqual(kinds("/d/applications-old/a.desktop"), [])
  assert.deepEqual(kinds("/c/launcher.json"), ["recents"])
  assert.deepEqual(kinds("/c/keys.json"), ["shortcuts"])
  assert.deepEqual(kinds("/s/launcher.json"), ["favorites"])
  assert.equal(Watch.ends(["/c/menu.json"], "/c/menu.json"), true)
  assert.equal(Watch.ends(["/themes"], "/themes/new/theme.json"), true)
  assert.equal(Watch.ends(["/c/menu.json"], "/c/menu.json.tmp"), false)
})

test("a new answer: the selection follows its item, the first stays the first", () => {
  const items = keys => keys.map(k => ({ item: { key: k } }))
  assert.equal(View.follow(items(["new", "a", "b"]), "b", 1), 2)
  assert.equal(View.follow(items(["new", "a", "b"]), "a", 0), 0)
  assert.equal(View.follow(items(["a", "c"]), "b", 1), 1)
})

test("the key's event: only what the binds send", () => {
  assert.deepEqual(plain(Place.key("nagi-launcher,toggle,nagi/nagi")), { action: "toggle", key: "nagi/nagi" })
  assert.deepEqual(plain(Place.key("nagi-launcher,toggle,")), { action: "toggle", key: "" })
  for (const bad of ["nagi-launcher,run,x", "nagi-launcher,toggle,a b", "nagi-launcher-drag,start,1,2", ""]) assert.equal(Place.key(bad), null)
})

test("the doctor says when Hyprland still runs an older config (why 47b's drag did nothing)", () => {
  const { w, env } = world()
  const check = answer => {
    writeFileSync(join(w, "bin/hyprctl"), `#!/bin/sh\necho '${answer}'\n`)
    chmodSync(join(w, "bin/hyprctl"), 0o755)
    // the function alone: the whole doctor looks at the machine
    const r = spawnSync("bash", ["-c", `REPO="$1"; check() { echo "$1 $2 $4"; }; eval "$(sed -n '/^check_hypr_loaded()/,/^}/p' "$1/bin/nagi-doctor")"; check_hypr_loaded`, "x", repo],
      { env: { ...env, NAGI_HYPR: "1" }, encoding: "utf8" })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }
  assert.equal(check("error: nagi_loaded=nil"), "hypr-loaded warn hyprctl reload")
  assert.equal(check("error: nagi_loaded=1000"), "hypr-loaded warn hyprctl reload")
  assert.equal(check("error: nagi_loaded=" + (Math.floor(Date.now() / 1000) + 5)), "hypr-loaded ok")
  assert.equal(check("no answer"), "")
})
