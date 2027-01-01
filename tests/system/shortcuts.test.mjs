// nagi install | remove tui|webapp and nagi launch webapp|tui (bin/nagi-shortcuts.mjs), on the
// fake system: made-up sites (the fake curl never uses the network), a temporary XDG_DATA_HOME,
// and nothing opened (NAGI_DRY_RUN).
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { slug, webUrl, entryValue, execArg, execWords, entryKeys, pageTitle, touchIcon, pictureType, webappClass, program, iconUrl } from "../../bin/nagi-shortcuts.mjs"
import { left, logoAt, logos, terminal } from "../terminal.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="

function setup(t, { browser = "chromium", web = {}, pkg = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-short-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), fake = join(dir, "fake"), data = join(dir, "data"), sys = join(dir, "system"), bin = join(dir, "bin")
  for (const d of [home, fake, bin, join(dir, "run"), join(sys, "applications")]) mkdirSync(d, { recursive: true })
  for (const [id, exec] of [["chromium", "/usr/bin/chromium %U"], ["brave-browser", "brave %U"], ["firefox", "/usr/lib/firefox/firefox %u"]])
    if (browser !== "none" || id === "firefox")
      writeFileSync(join(sys, "applications", id + ".desktop"), `[Desktop Entry]\nType=Application\nName=${id}\nExec=${exec}\nMimeType=x-scheme-handler/http;x-scheme-handler/https;\n`)
  writeFileSync(join(bin, "btop"), "#!/bin/sh\n", { mode: 0o755 })
  const answers = join(dir, "answers.json")
  const env = { PATH: [fakeBin, bin, process.env.PATH].join(":"), HOME: home, XDG_CONFIG_HOME: join(home, ".config"), XDG_DATA_HOME: data,
    NAGI_APP_DIRS: sys, XDG_RUNTIME_DIR: join(dir, "run"), NAGI_CONFIG_DIR: join(home, ".config/nagi"), NAGI_STATE_DIR: join(dir, "state"),
    NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: join(dir, "root"), NAGI_FAKE_ANSWERS: answers, LANG: "C.UTF-8" }
  assertFakes(env)
  spawnSync("sudo", ["pacman", "-S", "--noconfirm", "--", "yazi"], { env })
  const file = join(fake, "state.json")
  const read = () => JSON.parse(readFileSync(file, "utf8"))
  const change = f => { const s = read(); f(s); writeFileSync(file, JSON.stringify(s)) }
  change(s => { s.web = web; pkg(s.pkgdb); s.defaults = { ...(s.defaults || {}) } })
  rmSync(join(fake, "calls.log"))
  const run = (args, given = [], extra) => {
    writeFileSync(answers, JSON.stringify(given))
    const r = spawnSync(join(repo, "bin/nagi"), args, { env: { ...env, ...extra }, encoding: "utf8", input: "", timeout: 30000 })
    return { ...r, all: r.stdout + r.stderr, left: JSON.parse(readFileSync(answers, "utf8")) }
  }
  if (browser !== "none") spawnSync("xdg-settings", ["set", "default-web-browser", browser + ".desktop"], { env })
  const apps = join(data, "applications")
  const list = () => existsSync(apps) ? readdirSync(apps).sort() : []
  const entry = id => entryKeys(readFileSync(join(apps, id + ".desktop"), "utf8"))
  const calls = () => readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l))
  const screen = (args, { picks = [], rows = 24, columns = 80, extra } = {}) => {
    writeFileSync(answers, JSON.stringify(picks))
    return terminal(t, [join(repo, "bin/nagi"), ...args], { env: { ...env, ...extra }, rows, columns })
  }
  return { dir, home, data, apps, env, run, screen, read, change, list, entry, calls }
}

test("values: escapes, names, addresses", () => {
  assert.equal(entryValue("a\\b\nExec=x\t"), "a\\\\b\\nExec=x\\t")
  assert.equal(execArg("a \"b\" $HOME `x` \\ 100%"), "\"a \\\"b\\\" \\$HOME \\`x\\` \\\\ 100%%\"")
  assert.deepEqual(execWords("env A=1 /usr/bin/x \"a \\\"b\\\" 5%%\" %U"), ["env", "A=1", "/usr/bin/x", "a \"b\" 5%"])
  assert.equal(slug("Açaí & Cia. / 2"), "acai-cia-2")
  assert.equal(slug("../../etc/passwd"), "etc-passwd")
  assert.match(slug("微博"), /^app-[0-9a-f]{10}$/)
  assert.equal(webUrl("example.com"), "https://example.com/")
  assert.equal(webUrl("localhost:3000/x"), "https://localhost:3000/x")
  assert.equal(webUrl("HTTP://Example.com/a b\"c"), "http://example.com/a%20b%22c")
  for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "", "https://", "https://a\nExec=x", "https://me:pw@x.y", "ftp://x.y"])
    assert.throws(() => webUrl(bad), undefined, bad)
  assert.equal(webappClass("https://example.com/", "chromium"), "chrome-example.com__-Default")
  assert.equal(webappClass("https://web.example.com:8443/a/b?q=1#z", "brave-browser"), "brave-web.example.com__a_b-Default")
  assert.equal(program("LANG=C ~/bin/x --y"), join(process.env.HOME, "bin/x"))
  assert.equal(program("$(reboot)"), "")
})

test("a page's title and icon", () => {
  assert.equal(pageTitle("<TITLE lang=en>\n Mail &amp; Co\u202e &#8211; <!-- --> </TITLE>"), "Mail & Co – <!-- -->")
  const html = `<link rel="icon" href="/f.ico"><link rel='apple-touch-icon' sizes='60x60' href='/s.png'><link href=big.png sizes=180x180 rel="apple-touch-icon-precomposed">`
  assert.equal(touchIcon(html, "https://x.y/app/"), "https://x.y/app/big.png")
  assert.equal(touchIcon(`<link rel="apple-touch-icon" href="file:///etc/passwd">`, "https://x.y/"), "")
  assert.equal(pictureType(Buffer.from(PNG, "base64")), "png")
  assert.equal(pictureType(Buffer.from("<html>")), "")
  assert.equal(pictureType(Buffer.from("<?xml version='1.0'?>\n<svg xmlns=''/>")), "svg")
})

test("web app: the title as the name, the site's icon, the window's class", t => {
  const s = setup(t, { web: {
    "https://chat.example.com/": { body: "<title>Chat</title><link rel=apple-touch-icon href=/i.png>", to: "https://chat.example.com/login" },
    "https://chat.example.com/i.png": { base64: PNG } } })
  const r = s.run(["install", "webapp"], ["chat.example.com", null])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(r.left, [])
  assert.deepEqual(s.list(), ["nagi-webapp-chat.desktop"])
  const e = s.entry("nagi-webapp-chat")
  assert.equal(e.Name, "Chat")
  assert.equal(e.Exec, "nagi launch webapp \"https://chat.example.com/\"")
  assert.equal(e.StartupWMClass, "chrome-chat.example.com__-Default")
  assert.equal(e["X-Nagi-Shortcut"], "webapp")
  assert.equal(e.Icon, join(s.data, "nagi/icons/nagi-webapp-chat.png"))
  assert.ok(existsSync(e.Icon))
  // the same name again: asked, and only then replaced
  assert.equal(s.run(["install", "webapp", "https://chat.example.com/?b=2", "chat"], ["cancel"]).status, 130)
  assert.equal(s.entry("nagi-webapp-chat").Exec, "nagi launch webapp \"https://chat.example.com/\"")
  assert.equal(s.run(["install", "webapp", "https://chat.example.com", "chat"], ["yes"]).status, 0)
  // removed with its icon, and only that
  writeFileSync(join(s.apps, "other.desktop"), "[Desktop Entry]\nName=chat\nExec=x\n")
  const gone = s.run(["remove", "webapp"], [["chat"], "yes"])
  assert.equal(gone.status, 0, gone.all)
  assert.deepEqual(s.list(), ["other.desktop"])
  assert.deepEqual(readdirSync(join(s.data, "nagi/icons")), [])
  // no favicon service, nothing but the site itself
  for (const c of s.calls().filter(c => c.tool === "curl")) assert.match(c.args.at(-1), /^https:\/\/chat\.example\.com\//)
})

test("web app: no icon named: /apple-touch-icon.png, then a question", t => {
  const s = setup(t, { web: { "https://a.test/": { body: "x" }, "https://a.test/apple-touch-icon.png": { base64: PNG }, "https://b.test/": { body: "<title>B</title>" } } })
  assert.equal(s.run(["install", "webapp", "a.test", "A"]).status, 0)
  assert.match(s.entry("nagi-webapp-a").Icon, /nagi-webapp-a\.png$/)
  // a bad answer is asked again; empty takes the globe
  const r = s.run(["install", "webapp", "https://b.test", "B"], ["/nope.png", ""])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /Could not read \/nope\.png/)
  assert.equal(s.entry("nagi-webapp-b").Icon, "web-browser")
})

test("bad addresses and names never reach a file", t => {
  const s = setup(t)
  for (const [url, name] of [["javascript:alert(1)", "x"], ["file:///etc/passwd", "x"], ["https://a.test", "a\nExec=evil"], ["https://a.test/\nExec=evil", "x"], ["https://a.test", " "]])
    assert.equal(s.run(["install", "webapp", url, name]).status, 1, url + name)
  assert.deepEqual(s.list(), [])
  // odd but allowed: one line each, quoted
  const r = s.run(["install", "webapp", "https://a.test/$(x)`y`?q=\"%20;z", "../../A\\B %U; rm"], ["globe"])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(s.list(), ["nagi-webapp-a-b-u-rm.desktop"])
  const e = s.entry("nagi-webapp-a-b-u-rm")
  assert.equal(e.Name, "../../A\\B %U; rm")
  assert.deepEqual(execWords(e.Exec), ["nagi", "launch", "webapp", webUrl("https://a.test/$(x)`y`?q=\"%20;z")])
  const text = readFileSync(join(s.apps, "nagi-webapp-a-b-u-rm.desktop"), "utf8")
  assert.equal(text.match(/^Exec=/gm).length, 1)
})

test("a link or somebody else's file in the way is left alone", t => {
  const s = setup(t)
  mkdirSync(s.apps, { recursive: true })
  const target = join(s.dir, "target")
  writeFileSync(target, "[Desktop Entry]\nX-Nagi-Shortcut=webapp\n")
  symlinkSync(target, join(s.apps, "nagi-webapp-a.desktop"))
  writeFileSync(join(s.apps, "nagi-webapp-b.desktop"), "[Desktop Entry]\nName=b\n[Other]\nX-Nagi-Shortcut=webapp\n")
  assert.match(s.run(["install", "webapp", "https://a.test", "a"]).stderr, /is a link/)
  assert.match(s.run(["install", "webapp", "https://b.test", "b"]).stderr, /not Nagi's/)
  assert.match(s.run(["remove", "webapp"]).stdout, /No web app was added/)
  assert.equal(s.run(["remove", "webapp", "b"], ["yes"]).status, 1)
  assert.equal(readFileSync(target, "utf8"), "[Desktop Entry]\nX-Nagi-Shortcut=webapp\n")
  assert.equal(s.list().length, 2)
})

test("launch webapp: the default browser when it is a Chromium, else Chromium, else why not", t => {
  const dry = { NAGI_DRY_RUN: "1" }
  const url = "https://a.test/x?b=1&c=$d"
  const s = setup(t, { browser: "brave-browser" })
  assert.equal(s.run(["launch", "webapp", url], [], dry).stdout, `would run: brave --app=${url}\n`)
  // Quickshell leaves the %% of Exec
  assert.equal(s.run(["launch", "webapp", "https://a.test/x%%20y"], [], dry).stdout, "would run: brave --app=https://a.test/x%20y\n")
  assert.equal(setup(t, { browser: "firefox" }).run(["launch", "webapp", url], [], dry).stdout, `would run: /usr/bin/chromium --app=${url}\n`)
  assert.equal(s.run(["launch", "webapp", "file:///etc/passwd"], [], dry).status, 1)
  const none = setup(t, { browser: "none" })
  for (const args of [["launch", "webapp", url], ["install", "webapp", url]])
    assert.match(none.run(args, [], dry).stderr, /need Chromium or a browser based on it/)
})

test("TUI: a shortcut that floats, a command with quotes, and back", t => {
  const s = setup(t)
  const command = "btop --filter \"a b\" $HOME 50%"
  const r = s.run(["install", "tui"], [command, "2 Monitors", "Float", ""])
  assert.equal(r.status, 0, r.all)
  const e = s.entry("nagi-tui-2-monitors")
  assert.equal(e.StartupWMClass, "org.nagi.tui.float._2-monitors")
  assert.equal(e.Exec, "nagi launch tui nagi-tui-2-monitors")
  assert.equal(e["X-Nagi-Command"], command)
  assert.equal(e.Icon, "utilities-terminal")
  const opened = s.run(["launch", "tui", "nagi-tui-2-monitors"], [], { NAGI_DRY_RUN: "1" })
  assert.ok(opened.stdout.endsWith(" bash -c " + command + "\n"), opened.all)
  for (const bad of ["../x", "nagi-tui-nope", "nagi-webapp-x"]) assert.equal(s.run(["launch", "tui", bad]).status, 1)
  assert.equal(s.run(["install", "tui", "btop", "Tiled"], ["Tile", "btop"]).status, 0)
  assert.equal(s.entry("nagi-tui-tiled").StartupWMClass, "org.nagi.tui.tile.tiled")
  // both kinds have lists of their own
  assert.match(s.run(["remove", "webapp"]).stdout, /No web app/)
  assert.equal(s.run(["remove", "tui", "2 Monitors"], ["no"]).status, 130)
  assert.equal(s.run(["remove", "tui"], [["2 Monitors", "Tiled"], "yes"]).status, 0)
  assert.deepEqual(s.list(), [])
})

const ICONS = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/"
test("TUI: only the program's name is looked for, never a shell's", () => {
  assert.equal(iconUrl("btop"), ICONS + "btop.png")
  assert.equal(iconUrl("/home/me/secret place/bin/Docker_TUI"), ICONS + "docker-tui.png")
  assert.equal(iconUrl("../..%2f?x=1#y"), ICONS + "2f-x-1-y.png")
  for (const none of ["", "bash", "/usr/bin/zsh", "fish", "sh", "env", "sudo", "___"]) assert.equal(iconUrl(none), "", none)
})

test("TUI: its icon in Dashboard Icons: found, not found, no network", t => {
  const s = setup(t, { web: { [ICONS + "btop.png"]: { base64: PNG }, "https://x.test/page": { body: "<html>" }, "https://x.test/i.svg": { body: "<svg xmlns=''/>" } } })
  writeFileSync(join(s.dir, "bin/lazygit"), "#!/bin/sh\n"); chmodSync(join(s.dir, "bin/lazygit"), 0o755)
  const asked = () => s.calls().filter(c => c.tool === "curl").map(c => c.args)
  const one = s.run(["install", "tui", "btop --token secret", "One"], ["Float", ""])
  assert.equal(one.status, 0, one.all)
  assert.match(one.stdout, /Found “btop” in Dashboard Icons \(https:\/\/dashboardicons\.com\)\. Enter uses it/)
  assert.equal(s.entry("nagi-tui-one").Icon, join(s.data, "nagi/icons/nagi-tui-one.png"))
  assert.deepEqual(asked().map(a => a.at(-1)), [ICONS + "btop.png"])
  const args = asked()[0]
  assert.ok(!args.join(" ").includes("secret") && Number(args[args.indexOf("--max-time") + 1]) <= 5, "a few seconds at most")
  // found, but another one is wanted; a link that is no picture is asked again
  const two = s.run(["install", "tui", "btop", "Two"], ["Float", "https://x.test/page", "https://x.test/i.svg"])
  assert.equal(two.status, 0, two.all)
  assert.match(two.stdout, /That link is not a picture: https:\/\/x\.test\/page/)
  assert.match(s.entry("nagi-tui-two").Icon, /nagi-tui-two\.svg$/)
  assert.equal(s.run(["install", "tui", "btop", "Three"], ["Float", "utilities-terminal"]).status, 0)
  assert.equal(s.entry("nagi-tui-three").Icon, "utilities-terminal")
  // none there (or no network: the fake says the same): the steps, and empty is the terminal
  const four = s.run(["install", "tui", "lazygit", "Four"], ["Tile", ""])
  assert.equal(four.status, 0, four.all)
  assert.match(four.stdout, /Icon\n {2}1\. Open https:\/\/dashboardicons\.com and search for the app\n {2}2\. Copy the link of the PNG or SVG\n {2}3\. Paste it here\n\n.*\n {2}Empty: the terminal icon/)
  assert.doesNotMatch(four.all, /nagi:|rror/)
  assert.equal(s.entry("nagi-tui-four").Icon, "utilities-terminal")
  // a page instead of a picture is not an icon
  s.change(st => { st.web[ICONS + "lazygit.png"] = { body: "<html>" } })
  assert.match(s.run(["install", "tui", "lazygit", "Five"], ["Tile", ""]).stdout, /1\. Open/)
  const n = asked().length
  assert.equal(s.run(["install", "tui", "bash -c 'curl secret'", "Six"], ["Tile", ""]).status, 0)
  assert.equal(asked().length, n, "nothing for a shell")
})

test("web app without an icon: the same steps, and no search", t => {
  const s = setup(t, { web: { "https://b.test/": { body: "<title>B</title>" } } })
  const r = s.run(["install", "webapp", "https://b.test", "B"], [""])
  assert.match(r.stdout, /1\. Open https:\/\/dashboardicons\.com[\s\S]*Empty: a globe/)
  assert.ok(!s.calls().some(c => c.tool === "curl" && c.args.at(-1).includes("jsdelivr")))
})

test("remove app: a package, a refused one, a TUI, a web app, one made by hand, one that covers a package's", t => {
  const s = setup(t, { web: { "https://a.test/": { body: "x" } } })
  const sysApps = join(s.dir, "share/applications")
  mkdirSync(sysApps, { recursive: true }); mkdirSync(s.apps, { recursive: true })
  const extra = { XDG_DATA_DIRS: join(s.dir, "share") }
  const app = (dir, id, name) => { writeFileSync(join(dir, id + ".desktop"), `[Desktop Action x]\nName=no\n[Desktop Entry]\nType=Application\nName=${name}\nExec=x\n`); return join(dir, id + ".desktop") }
  const remove = (id, given) => s.run(["remove", "app", id], given, extra)
  const removed = () => s.calls().filter(c => c.tool === "sudo" && c.args.includes("-Rns")).map(c => c.args.at(-1))
  const owners = { [app(sysApps, "org.fast.Fetch", "Fast Fetch")]: "fastfetch", [app(sysApps, "Hypr Land", "Hyprland")]: "hyprland", [app(sysApps, "zen", "Zen")]: "zen-browser-bin" }
  app(s.apps, "zen", "My Zen"); app(s.apps, "yay", "Yay"); app(sysApps, "manual", "Manual")
  s.change(st => { st.pkgdb.owners = owners })

  const pkg = remove("org.fast.Fetch", ["yes"])
  assert.equal(pkg.status, 0, pkg.all)
  assert.match(pkg.stdout, /“Fast Fetch” is from the package fastfetch\n[\s\S]*1 package\n {4}fastfetch/)
  assert.deepEqual(removed(), ["fastfetch"])
  assert.equal(remove("zen.desktop", []).status, 1)
  const blocked = remove("Hypr Land", [])
  assert.equal(blocked.status, 1)
  assert.match(blocked.stdout, /hyprland: Nagi needs it/)
  // the user's own files: the package under one, or with its name, is never touched
  for (const [id, name, file] of [["zen", "My Zen", join(s.apps, "zen.desktop")], ["yay", "Yay", join(s.apps, "yay.desktop")], ["manual", "Manual", join(sysApps, "manual.desktop")]]) {
    const r = remove(id, [])
    assert.equal(r.status, 1, r.all)
    assert.ok(r.stdout.includes(`“${name}” was not removed`) && r.stdout.includes("Its file: " + file), r.all)
    assert.ok(existsSync(file))
  }
  assert.deepEqual(removed(), ["fastfetch"])

  assert.equal(s.run(["install", "tui", "btop", "Mon"], ["Tile", ""]).status, 0)
  assert.equal(s.run(["install", "webapp", "https://a.test", "A"], [""]).status, 0)
  assert.equal(remove("nagi-tui-mon", ["no"]).status, 130)
  assert.equal(remove("nagi-tui-mon", ["yes"]).status, 0)
  assert.equal(remove("nagi-webapp-a", ["yes"]).status, 0)
  assert.deepEqual(s.list(), ["yay.desktop", "zen.desktop"])
  // a link with Nagi's key in it is not Nagi's
  const target = join(s.dir, "target"); writeFileSync(target, "[Desktop Entry]\nName=L\nX-Nagi-Shortcut=tui\n")
  symlinkSync(target, join(s.apps, "linked.desktop"))
  assert.match(remove("linked", []).stdout, /“L” was not removed/)

  for (const bad of ["", "-Rns", "../../etc/passwd", "nope", "a;touch x", "a\u001b[31m\nb", "*", "zen\" or true"]) {
    const r = remove(bad, [])
    assert.equal(r.status, 1, bad)
    assert.ok(!r.all.includes("\u001b[31m"))
  }
  assert.equal(s.run(["remove", "app"], [], extra).status, 1)
  assert.equal(s.run(["remove", "app", "zen", "yay"], [], extra).status, 1)
  // an id that ends in .desktop is itself, not the one without it
  app(s.apps, "x", "Plain"); app(s.apps, "x.desktop", "Odd")
  assert.match(remove("x.desktop", []).stdout, /“Odd” was not removed/)
})

test("TUI: cancelled in each question writes nothing", t => {
  const s = setup(t)
  for (const given of [["cancel"], ["btop", "cancel"], ["btop", "B", "cancel"], ["btop", "B", "Tile", "cancel"]]) {
    const r = s.run(["install", "tui"], given)
    assert.equal(r.status, 130, r.all)
  }
  assert.deepEqual(s.list(), [])
})

test("TUI: a program that is not there is installed first, or refused; removing offers to remove it", t => {
  const s = setup(t, { pkg: db => { db.sync = db.sync.filter(p => p.name !== "btop" || p.repo === "extra"); db.sync.find(p => p.name === "btop").name = "nagi-fake-tui" } })
  assert.match(s.run(["install", "tui", "nagi-nowhere", "x"]).stderr, /not installed, and the repositories have no package/)
  assert.equal(s.run(["install", "tui", "nagi-fake-tui", "x"], ["no"]).status, 130)
  const r = s.run(["install", "tui", "nagi-fake-tui", "x"], ["yes"])
  assert.match(r.stdout, /1 package\n {4}nagi-fake-tui/)
  // the fake installs no file: said, and no shortcut to nothing
  assert.match(r.stderr, /has no program with that name/)
  assert.deepEqual(s.list(), [])
  // btop is a program of this test's PATH; the fake says which package owns it
  s.change(st => { st.pkgdb.owners = { [join(s.dir, "bin/btop")]: "fastfetch" } })
  for (const n of ["one", "two"]) assert.equal(s.run(["install", "tui", "btop", n], ["Tile", ""]).status, 0)
  assert.equal(s.run(["remove", "tui", "one"], ["yes"]).status, 0, "another shortcut still uses it: no second question")
  const last = s.run(["remove", "tui", "two"], ["yes", "yes"])
  assert.equal(last.status, 0, last.all)
  assert.deepEqual(last.left, [])
  assert.ok(!Object.hasOwn(s.read().pkgdb.installed, "fastfetch"))
})

// ── in a terminal (59a): the form ───────────────────────────────────────

const shows = (x, re) => x.until(() => re.test(x.screen.text), String(re))

test("the form of a web app: typed while it looks at the site, a key answers nothing", async t => {
  const s = setup(t, { web: { "https://a.test/": { body: "<title>Calendar</title>" } } })
  const slow = join(s.dir, "slow")
  mkdirSync(slow)
  writeFileSync(join(slow, "curl"), `#!/bin/sh\nsleep 1\nexec "${fakeBin}/curl" "$@"\n`, { mode: 0o755 })
  const x = s.screen(["install", "webapp"], { extra: { PATH: slow + ":" + s.env.PATH } })
  await shows(x, /■ Address/)
  x.send("a.test\r")
  await shows(x, /Looking at the site…/)
  for (const k of ["\r", "y", "\x1b[D", "\r"]) x.send(k)
  await shows(x, /■ Name/)
  await x.still(400)
  assert.match(x.screen.text, /■ Name {5}Calendar *\n/)
  assert.doesNotMatch(x.screen.text, /\^\[|^y/m)
  x.send("\r")
  await shows(x, /✓ Name {5}Calendar/)
  x.send("\x03")
  assert.equal((await x.ended()).status, 130)
  assert.deepEqual(s.list(), [])
})

test("the form of a web app: the answers stay, going back, a wrong one, then done", async t => {
  const s = setup(t, { web: { "https://a.test/": { body: "<title>Calendar</title><link rel=apple-touch-icon href=/i.png>" }, "https://a.test/i.png": { base64: PNG }, "https://b.test/": { body: "x" } } })
  const x = s.screen(["install", "webapp"])
  await shows(x, /\n\n {2}Let's make a site into an app\.\n\n {2}■ Address {2}https:\/\/example\.com\n {4}Name\n {4}Icon {5}the site's own, if it has one\n\n {2}enter next · esc cancel\n/)
  assert.equal(logoAt(x.screen), 1)
  const row = re => x.screen.lines.findIndex(l => re.test(l))
  assert.equal(x.screen.styleOf(row(/■/), "■"), "1;31")
  assert.equal(x.screen.styleOf(row(/the site's/), "the site's own, if it has one"), "2")
  x.send("ftp://a.test"); await x.press("enter")
  await shows(x, /Only http and https addresses: ftp:\/\/a\.test\n/)
  x.send("\x15b.tesx\x7ft"); await x.press("enter")
  await shows(x, /✓ Address {2}https:\/\/b\.test\/\n {2}■ Name {5}b\.test\n[\s\S]*enter next · esc back · ctrl\+c cancel/)
  await x.press("esc")
  await shows(x, /■ Address {2}https:\/\/b\.test\/ ?\n/)
  x.send("\x15a.test"); await x.press("enter")
  await shows(x, /■ Name {5}Calendar/)
  // in the middle of the text
  x.send("\x1b[HMy "); await x.press("enter")
  assert.deepEqual(await x.ended(), { status: 0, restored: true })
  assert.match(left(x), /Let's make a site into an app\.\n\n {2}✓ Address {2}https:\/\/a\.test\/\n {2}✓ Name {5}My Calendar\n {2}✓ Icon {5}the site's own\n\n {2}✓ Done\.\n\n {2}Added “My Calendar”/)
  assert.equal(logos(left(x)), 1)
  assert.equal(s.entry("nagi-webapp-my-calendar").Name, "My Calendar")
  // the same name again: asked in the form
  const again = s.screen(["install", "webapp", "a.test", "My Calendar"])
  await shows(again, /✓ Name {5}My Calendar[\s\S]*Replace the web app “My Calendar” there is\?/)
  again.send("n")
  assert.equal((await again.ended()).status, 130)
  // and removed
  const gone = s.screen(["remove", "webapp", "My Calendar"], { rows: 30 })
  await shows(gone, /凪|▀████████▀\n\n {2}Ready to remove\.\n\n {4}My Calendar\n\n {2}Remove this web app\?/)
  assert.equal(gone.screen.button, "Cancel")
  gone.send("y")
  assert.equal((await gone.ended()).status, 0)
  assert.match(left(gone), /✓ Done\.\n\n {2}Removed \(1\)\n {4}My Calendar\n/)
  assert.deepEqual(s.list(), [])
})

test("the form of a TUI: a program to install first, in its page; the window; cancelled anywhere", async t => {
  const s = setup(t, { pkg: db => { db.sync = db.sync.filter(p => p.name !== "btop" || p.repo === "extra"); db.sync.find(p => p.name === "btop").name = "nagi-fake-tui" } })
  for (const keys of [["\x1b"], ["\x03"], ["btop", "\r", "\x03"], ["btop", "\r", "\r", "\x03"]]) {
    const x = s.screen(["install", "tui"])
    await shows(x, /■ Command/)
    for (const k of keys) { x.send(k); await x.still(k === "\r" ? 300 : 30) }
    assert.deepEqual(await x.ended(), { status: 130, restored: true })
    assert.match(left(x), /^Cancelled\.\n$/)
  }
  assert.deepEqual(s.list(), [])
  let x = s.screen(["install", "tui"], { rows: 30 })
  await shows(x, /■ Command/)
  x.send("nagi-fake-tui"); await x.press("enter")
  await x.until(() => x.screen.button === "Install", "the package's page")
  assert.match(x.screen.text, /“nagi-fake-tui” is not installed, but the repositories have it\.\n[\s\S]*Install 1 package\?/)
  // the package has no such program: said, and no shortcut to nothing
  await x.press("enter")
  assert.equal((await x.ended()).status, 1)
  assert.match(left(x), /\n {2}✗ It failed\.\n\n {2}the package “nagi-fake-tui” has no program with that name: no shortcut was made\n$/)
  assert.equal(logos(left(x)), 1)
  assert.deepEqual(s.list(), [])
  // (the fake installs no file: this is the one it would bring)
  s.change(st => { delete st.pkgdb.installed["nagi-fake-tui"] })
  x = s.screen(["install", "tui"], { rows: 30 })
  await shows(x, /■ Command/)
  x.send("nagi-fake-tui"); await x.press("enter")
  await x.until(() => x.screen.button === "Install", "the package's page")
  writeFileSync(join(s.dir, "bin/nagi-fake-tui"), "#!/bin/sh\n", { mode: 0o755 })
  await x.press("enter")
  await shows(x, /✓ Command {2}nagi-fake-tui\n {2}■ Name {5}nagi-fake-tui/)
  await x.press("enter")
  await shows(x, /■ Window {5}Float {6}Tile/)
  await x.press("right"); await x.press("enter")
  await shows(x, /✓ Window {3}Tile\n {2}■ Icon/)
  await x.press("enter")
  await x.ended()
  assert.equal(s.entry("nagi-tui-nagi-fake-tui").StartupWMClass, "org.nagi.tui.tile.nagi-fake-tui")
})

test("the form in a low, narrow window and without colors", async t => {
  const s = setup(t, { web: { "https://a.test/": { body: "<title>Calendar</title>" } } })
  const x = s.screen(["install", "webapp", "a.test"], { rows: 10, columns: 44, extra: { NO_COLOR: "1" } })
  await shows(x, /✓ Address[\s\S]*■ Name/)
  await x.press("enter")
  await shows(x, /■ Icon/)
  for (const [r, c] of [[24, 80], [7, 30], [40, 120]]) {
    await x.resize(r, c)
    await shows(x, /■ Icon/)
    assert.ok(x.screen.lines.every(l => l.length <= c) && x.screen.lines.length <= r)
  }
  await x.until(() => logoAt(x.screen) >= 0, "the logo")
  assert.doesNotMatch(x.raw, /\x1b\[[1-9][0-9;]*m/)
  await x.press("enter")
  assert.equal((await x.ended()).status, 0)
})
