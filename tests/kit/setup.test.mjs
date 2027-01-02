// `nagi kit setup` on a folder that has an AGENTS.md (task 66a): one as Nagi wrote it, whatever
// folder Nagi was in, is offered today's text; one with any edit stays. Temporary folders only;
// `gum` is the fake one.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { fakeBin, assertFakes } from "../fake-guard.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
// what 1.0.0 and 1.0.1 wrote
const old = (nagi, config) => `# Nagi: instructions for agents

This folder is the user's Nagi configuration. To change how Nagi looks, read
${nagi}/kit/AGENTS.md first and follow it.
If that path is gone, Nagi has moved: \`nagi kit\` prints the current one.

## Never

- Never edit Nagi's own files (${nagi}): a theme goes in ${config}/themes/.
- Never run sudo or a package manager: give the user the command.
- Never lock the screen, log out, restart, shut down or change monitors, Wi-Fi,
  Bluetooth or audio.
- Never ask for, type or store a password.
- Never delete the user's files. Back up a file before you change it.
`

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-kit-setup-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, "config"), file = join(config, "AGENTS.md")
  mkdirSync(config)
  writeFileSync(join(config, "CLAUDE.md"), "@AGENTS.md\n")
  const env = { PATH: fakeBin + ":" + process.env.PATH, HOME: dir, NAGI_PATH: repo, NAGI_CONFIG_DIR: config, NAGI_HYPR: "", NAGI_NESTED: "", XDG_RUNTIME_DIR: dir, NAGI_FAKE_SYSTEM: dir }
  assertFakes(env)
  const kit = (answers, ...more) => {
    writeFileSync(join(dir, "answers.json"), JSON.stringify(answers))
    return spawnSync(join(repo, "bin/nagi"), ["kit", "setup", ...more], { encoding: "utf8", env: { ...env, NAGI_FAKE_ANSWERS: join(dir, "answers.json") } })
  }
  return { dir, config, file, kit, today: kit([], "--show").stdout, now: () => readFileSync(file, "utf8") }
}

test("the text of 1.0.x, for any folder of Nagi's: the new one is shown, asked about and written", t => {
  const s = setup(t)
  assert.match(s.today, /^# Nagi: instructions for agents\n[\s\S]*an applet in .*\/applets\//)
  for (const nagi of ["/usr/share/nagi", "/home/some one/Developer/nagi+x", repo]) {
    writeFileSync(s.file, old(nagi, s.config), { mode: 0o600 })
    const no = s.kit(["no"])
    assert.equal(no.status, 130, no.stderr)
    assert.ok(no.stdout.includes(s.today) && no.stdout.includes("To replace"), no.stdout)
    assert.equal(s.now(), old(nagi, s.config))
    const yes = s.kit(["yes"])
    assert.equal(yes.status, 0, yes.stderr)
    assert.match(yes.stdout, /Replaced /)
    assert.equal(s.now(), s.today)
  }
  assert.equal(statSync(s.file).mode & 0o777, 0o600)
  assert.deepEqual(readdirSync(s.config).sort(), ["AGENTS.md", "CLAUDE.md"])
})

test("today's text: nothing to ask; for another folder of Nagi's, it is replaced", t => {
  const s = setup(t)
  writeFileSync(s.file, s.today)
  const same = s.kit([])
  assert.equal(same.status, 0, same.stderr)
  assert.match(same.stdout, /^Kept as it is: .*AGENTS\.md$/m)
  assert.ok(!same.stdout.includes("To replace"))
  writeFileSync(s.file, s.today.replaceAll(repo, "/opt/nagi"))
  assert.equal(s.kit(["yes"]).status, 0)
  assert.equal(s.now(), s.today)
})

test("any edit: it stays, and where today's text is gets said", t => {
  const s = setup(t)
  const text = old("/usr/share/nagi", s.config)
  for (const edited of [text.replace("Never ask", "never ask"), text + "\n", text.trimEnd(), text + "- Mine.\n", text.replace("(/usr/share/nagi)", "(/usr/share/other)"), text.replace(s.config, "/elsewhere"), "", "mine\n"]) {
    writeFileSync(s.file, edited)
    const r = s.kit([])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /Kept as it is: .*AGENTS\.md \(.*nagi kit setup --show\)/)
    assert.equal(s.now(), edited)
  }
})

test("a link (a dotfiles repo) stays a link; CLAUDE.md is still offered when it isn't there", t => {
  const s = setup(t)
  const real = join(s.dir, "dotfiles.md")
  writeFileSync(real, old("/usr/share/nagi", s.config))
  symlinkSync(real, s.file)
  rmSync(join(s.config, "CLAUDE.md"))
  const r = s.kit(["yes", "yes"])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(lstatSync(s.file).isSymbolicLink())
  assert.equal(readFileSync(real, "utf8"), s.today)
  assert.equal(readFileSync(join(s.config, "CLAUDE.md"), "utf8"), "@AGENTS.md\n")
})
