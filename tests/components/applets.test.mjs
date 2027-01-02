// the applets' contract (applets/README.md): manifests, roots, footer links
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync, existsSync } from "node:fs"

const repo = new URL("../../", import.meta.url)
const read = rel => readFileSync(new URL(rel, repo), "utf8")
const ids = readdirSync(new URL("applets/", repo), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
const icons = JSON.parse(read("shell/icons/icons.json"))
const pages = readdirSync(new URL("default/nagi/settings-pages/", repo)).map(n => n.replace(/\.json$/, ""))
const props = /^\s*property \w+ (backendData|settings|theme|screen|panelOpen)\b/m

test("every manifest has the same fields", () => {
  for (const id of ids) {
    const m = JSON.parse(read(`applets/${id}/manifest.json`))
    const keys = Object.keys(m).filter(k => k !== "fixed" && k !== "interval" && k !== "status").sort()
    assert.deepEqual(keys, ["collapsible", "description", "icon", "id", "mode", "name", "requires", "section", "settings", "tint", "version"], id)
    assert.ok(icons[m.icon], id + ": " + m.icon)
    assert.equal(m.id, id)
    assert.equal("interval" in m, m.mode === "poll", id)
  }
})

test("widgets and panels take the contract from AppletWidget / AppletPanel", () => {
  for (const id of ids) {
    const widget = read(`applets/${id}/Widget.qml`)
    assert.match(widget, /^AppletWidget \{/m, id)
    assert.doesNotMatch(widget, props, id)
    if (!existsSync(new URL(`applets/${id}/Panel.qml`, repo))) continue
    const panel = read(`applets/${id}/Panel.qml`)
    assert.match(panel, /^AppletPanel \{/m, id)
    assert.doesNotMatch(panel, props, id)
  }
})

test("the extra applets: collapsible, off by default, loaded only with their tool; GitHub is done, the others work in progress", () => {
  const tools = { docker: "docker", tailscale: "tailscale", github: "gh", localsend: "localsend", agents: "claude", media: "udisksctl" }
  const bar = JSON.parse(read("default/nagi/bar.json"))
  for (const [id, tool] of Object.entries(tools)) {
    const m = JSON.parse(read(`applets/${id}/manifest.json`))
    assert.ok(m.requires.includes(tool), id)
    assert.equal(m.collapsible, true, id)
    assert.equal(m.status, id === "github" ? undefined : "wip", id)
    assert.ok(!bar.right.includes(id), id)
  }
})

test("a footer link names a Settings page that exists", () => {
  const links = {}
  for (const id of ids) {
    if (!existsSync(new URL(`applets/${id}/Panel.qml`, repo))) continue
    const m = read(`applets/${id}/Panel.qml`).match(/^\s*settingsPage: "([^"]+)"/m)
    if (!m) continue
    assert.ok(pages.includes(m[1]), `${id}: ${m[1]}`)
    links[id] = m[1]
  }
  assert.deepEqual(links, { audio: "sound", battery: "power", bluetooth: "bluetooth", clock: "datetime",
    network: "network", notifications: "notifications", workspaces: "workspaces" })
})

test("nagi applet list says work in progress; enable warns, and a default bar runs no extra", async () => {
  const { execFileSync, spawnSync } = await import("node:child_process")
  const { mkdtempSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const cfg = mkdtempSync(`${tmpdir()}/nagi-wip-`)
  const root = new URL("../../", import.meta.url).pathname
  const env = { ...process.env, NAGI_CONFIG_DIR: cfg, NAGI_PATH: root, PATH: `${root}tests/fake-bin:${process.env.PATH}` }
  const list = JSON.parse(execFileSync(`${root}bin/nagi`, ["applet", "list", "--json"], { env }).toString())
  const github = list.find(x => x.id === "github")
  assert.deepEqual([github.wip, github.section, github.defaultSection], [false, null, "right"])
  assert.doesNotMatch(github.detail, /work in progress/)
  for (const id of ["docker", "tailscale", "localsend", "agents", "media"]) {
    const a = list.find(x => x.id === id)
    assert.equal(a.wip, true, id)
    assert.equal(a.section, null, id)
    assert.match(a.detail, /work in progress/, id)
  }
  const r = spawnSync(`${root}bin/nagi`, ["applet", "enable", "docker", "right"], { env })
  assert.match(r.stderr.toString(), /work in progress/)
  assert.equal(r.status, 0)
})
