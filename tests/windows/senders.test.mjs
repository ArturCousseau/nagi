// shell/services/js/senders.js: which app a notification is from and where a click on it goes
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const S = load("services/js/senders.js")
const app = (id, o) => Object.assign({ id, startupClass: "", name: id, exec: id, terminal: false, categories: [] }, o)
const apps = [
  app("org.telegram.desktop", { name: "Telegram", startupClass: "TelegramDesktop" }),
  app("slack", { name: "Slack" }),
  app("btop", { name: "btop++", terminal: true }),
  app("one", { name: "Files" }), app("two", { name: "Files" }),
  app("nagi-settings", { name: "Nagi Settings" }),
  app("chromium", { name: "Chromium", categories: ["Network", "WebBrowser"] }),
  app("wa", { name: "WhatsApp", exec: '/usr/bin/chromium --app="https://web.whatsapp.com/"' }),
  app("cal", { name: "Calendar", exec: 'nagi launch webapp "https://cal.example:8443/x"' })
]
const of = (desktop, name) => { const a = S.appOf(apps, desktop, name, ["nagi-settings"]); return a && a.id }

test("the desktop-entry hint decides, whole", () => {
  assert.equal(of("org.telegram.desktop", "x"), "org.telegram.desktop")
  assert.equal(of("Slack.desktop", "x"), "slack")
  assert.equal(of("/usr/share/applications/slack.desktop", ""), "slack")
  assert.equal(of("telegramdesktop", ""), "org.telegram.desktop")
  assert.equal(of("gone", "Slack"), null)      // the hint names something else
  assert.equal(of("telegram", ""), null)
})

test("no hint: the name sent, by id, StartupWMClass or Name, never a part", () => {
  assert.equal(of("", "slack"), "slack")
  assert.equal(of("", "Telegram"), "org.telegram.desktop")
  for (const n of ["", "Slac", "Slack Helper", "notify-send", "Nagi", "Capture", "my script"]) assert.equal(of("", n), null, n)
  assert.equal(of("", "Files"), null)          // two of them: no certainty
  assert.equal(of("", "btop"), null)           // a terminal program has no window of its own
  assert.equal(of("nagi-settings", ""), null)
})

test("a web app, by the site at the top of a browser's notification", () => {
  const webs = (id, body) => plain(S.webAppsOf(apps, apps.find(a => a.id === id), body)).map(a => a.id)
  assert.deepEqual(webs("chromium", "web.whatsapp.com\n\nHi"), ["wa"])
  assert.deepEqual(webs("chromium", '<a href="https://web.whatsapp.com/">web.whatsapp.com</a>\n\nHi'), ["wa"])
  assert.deepEqual(webs("chromium", "cal.example:8443\n\nMeeting"), ["cal"])
  assert.deepEqual(webs("chromium", "web.whatsapp.com"), ["wa"])
  for (const b of ["whatsapp.com\n\nHi", "Hi web.whatsapp.com\n\nx", "web.whatsapp.com is down", ""]) assert.deepEqual(webs("chromium", b), [], b)
  assert.deepEqual(webs("slack", "web.whatsapp.com\n\nHi"), [])
})

test("where it goes: in front it stays, else the one that asks, else the last used, none: open", () => {
  const w = [{ address: "a", focusedAt: 1 }, { address: "b", focusedAt: 9 }, { address: "c", focusedAt: 3 }]
  const t = (l, active) => plain(S.target(l, active))
  assert.deepEqual(t([], "x"), { action: "open", address: "" })
  assert.deepEqual(t(w, "x"), { action: "focus", address: "b" })
  assert.deepEqual(t(w, "c"), { action: "stay", address: "" })
  assert.equal(t([w[0], { address: "d", focusedAt: 2, asked: 1 }, w[1]], "x").address, "d")
})

test("Hyprland's openwindow event", () => {
  assert.deepEqual(plain(S.openedEvent("55b3,2,t.N,a, title")), { address: "55b3", cls: "t.N" })
  assert.equal(S.openedEvent("zz"), null)
})
