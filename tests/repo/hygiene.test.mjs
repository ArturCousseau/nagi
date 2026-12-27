import "../env-guard.mjs"
// What the public repo must not carry: a real home path, a MAC address, an e-mail, a monitor
// serial. Reads every versioned text file (git ls-files; without .git, a walk of the folder);
// anything that looks real and is not in the lists below fails. docs/reports/ is out of scope
// (it is not in the public repo).
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))

function listFiles() {
  try {
    return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .split("\0").filter(Boolean)
  } catch {
    const walk = d => readdirSync(d).flatMap(n => n === ".git" || n === "node_modules" ? []
      : statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [relative(root, join(d, n))])
    return walk(root)
  }
}

const TEXT = /\.(md|txt|json|qml|js|mjs|lua|sh|py|toml|conf|ini|desktop|service|svg|csv|xml|html)$|^(bin|dev\/bin|install)\/[^.]+$/
const files = listFiles().filter(f => !f.startsWith("docs/reports/") && TEXT.test(f) && existsSync(join(root, f)))

// ---- the exceptions: each one is made-up data used by the tests and the demos
// home paths: the user name after /home/ (or /Users/) must be one of these
const HOME_USERS = new Set(["a", "ab", "x", "u", "user", "user2", "test", "vids", "nagi", "guest", "nagifail",
  "nagilocked", "Media-PICTURES", "Media-VIDEOS", "ana", "bia", "off", "odd", "big", "me", "you", "name", "user-name", "USER", "username"])
// MAC addresses: the prefix of the fake ones
const MAC_FAKE = [/^AA:BB:CC:/i, /^00:11:22:33:44:55$/, /^4C:7A:00:00:/i, /^00:00:00:00:00:00$/]
// e-mails: these domains only
const MAIL_OK = /@(example\.(com|org|net)|test|localhost|users\.noreply\.github\.com)$|^noreply@/i
// serials: values that are plainly made up
const SERIAL_OK = /^(|X0000|0000|000000|test|fake)$/i

function scan(re, ok) {
  const bad = []
  for (const f of files) {
    const lines = readFileSync(join(root, f), "utf8").split("\n")
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) if (!ok(m)) bad.push(`${f}:${i + 1} (${m[0].length} chars)`)
    })
  }
  return bad
}

test("no real home path in a versioned file", () => {
  const bad = scan(/(?:\/home|\/Users)\/([A-Za-z0-9._-]+)/g, m => HOME_USERS.has(m[1]) || /^[<$]/.test(m[1]))
  assert.deepEqual(bad, [])
})

test("no real MAC address in a versioned file", () => {
  const bad = scan(/\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b/g, m => MAC_FAKE.some(r => r.test(m[0])))
  assert.deepEqual(bad, [])
})

// in Powerlevel10k's copyright notice, which its license wants whole (default/zsh/prompt.zsh, THIRD_PARTY.md)
const LICENSE_MAIL = new Set(["bhilburn@gmail.com", "roman.perepelitsa@gmail.com"])

test("no e-mail address in a versioned file", () => {
  const bad = scan(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, m => MAIL_OK.test(m[0]) || LICENSE_MAIL.has(m[0]))
  assert.deepEqual(bad, [])
})

test("no real monitor serial in a versioned file", () => {
  const bad = scan(/\bserial["']?\s*[:=]\s*["']([A-Za-z0-9]+)["']/gi, m => SERIAL_OK.test(m[1]))
  assert.deepEqual(bad, [])
})
