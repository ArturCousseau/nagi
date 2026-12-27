// install.sh on a pretend new CachyOS (tests/install-world.mjs): the keyboard chosen in the system's
// installer reaches the session, the lock and the login screen. Nothing real is read or written.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { repo, setup } from "../install-world.mjs"

const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text) }
const X11 = 'Section "InputClass"\n  Option "XkbLayout" "de"\n  Option "XkbVariant" "nodeadkeys"\nEndSection\n'

// vconsole.conf, 00-keyboard.conf → layout, variant
test("what the system says: vconsole.conf, X11's file, the console's keymap", t => {
  const s = setup(t)
  for (const [vconsole, x11, want] of [
    ["KEYMAP=br-abnt2\nXKBLAYOUT=br\nXKBMODEL=pc105\nXKBOPTIONS=terminate:ctrl_alt_bksp\n", "", "br|"], ["KEYMAP=br-abnt2\n", "", "br|"],
    ["XKBLAYOUT=br\nXKBVARIANT=abnt2\n", "", "br|abnt2"], ["KEYMAP=us\n", "", "us|"], ["KEYMAP=us-acentos\n", "", "us|intl"],
    ["XKBLAYOUT=us\nXKBVARIANT=intl\n", "", "us|intl"], ["", X11, "de|nodeadkeys"], ["", "", "us|"]]) {
    put(join(s.sys, "etc/vconsole.conf"), vconsole)
    put(join(s.sys, "etc/X11/xorg.conf.d/00-keyboard.conf"), x11)
    const r = s.run("bash", ["-c", `SYSROOT=$NAGI_SYSROOT; source ${repo}/install/hardware.sh; system_keyboard; echo "$KB_LAYOUT|$KB_VARIANT"`])
    assert.equal(r.stdout.trim(), want, vconsole + x11 + r.stderr)
  }
})

// each case is a whole installation; at the same time, or it takes a minute
const cases = [
  ["br abnt2", "KEYMAP=br-abnt2\nXKBLAYOUT=br\nXKBMODEL=pc105\n", null, { kb_layout: "br" }, "br", ""],
  ["us", "KEYMAP=us\n", null, null, "us", ""],
  ["us intl", "XKBLAYOUT=us\nXKBVARIANT=intl\n", null, { kb_layout: "us", kb_variant: "intl" }, "us", "intl"],
  ["one chosen in the settings stays", "KEYMAP=br-abnt2\n", ["nagi/hypr.json", '{"input":{"kb_layout":"fr"}}'], { kb_layout: "fr" }, "fr", ""],
  ["one set in user.lua stays", "KEYMAP=br-abnt2\n", ["hypr/user.lua", 'hl.config({ input = { kb_layout = "es" } })\n'], null, null, null],
]
test("in the session and the login screen", { concurrency: true }, async t => {
  await Promise.all(cases.map(([name, keyboard, file, chosen, layout, variant]) => t.test(name, async t => {
    const s = setup(t, { keyboard })
    if (file) put(join(s.config, file[0]), file[1])
    const r = await s.start(join(repo, "install.sh"), ["--yes"])
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const hypr = join(s.config, "nagi/hypr.json")
    const input = existsSync(hypr) ? JSON.parse(readFileSync(hypr, "utf8")).input : null
    if (input && !input.kb_variant) delete input.kb_variant
    assert.deepEqual(input, chosen)
    if (layout) assert.ok(s.read("usr/local/share/nagi-greeter/machine.lua").includes(`kb_layout = "${layout}", kb_variant = "${variant}", kb_options = ""`))
  })))
})
