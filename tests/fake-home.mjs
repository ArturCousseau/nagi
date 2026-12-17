#!/usr/bin/env node
// Made-up local files for the Agents and LocalSend applets (tests, `nagi-dev nested start
// --fake-system`): nothing of the real ~/.claude or LocalSend is read.
//   node fake-home.mjs <dir>  → <dir>/claude, <dir>/codex (absent), <dir>/localsend, <dir>/proc
import fs from "node:fs"
import path from "node:path"

export function makeHome(dir, now = Date.now()) {
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  const lines = list => list.map(o => JSON.stringify(o)).join("\n") + "\n"
  const usage = (id, session, model, n) => ({ type: "assistant", timestamp: new Date(now).toISOString(), sessionId: session, requestId: "req-" + id,
    message: { id: "msg-" + id, model, usage: { input_tokens: n, output_tokens: n / 2, cache_creation_input_tokens: n, cache_read_input_tokens: n * 20 } } })
  const session = (pid, id, project, title, model, status, minutes, n) => {
    write(`claude/sessions/${pid}.json`, JSON.stringify({ pid, procStart: "4242", sessionId: id, cwd: "/home/test/" + project, status, startedAt: now - minutes * 60000 }))
    // the same message twice, as Claude Code writes one line per content block
    write(`claude/projects/-home-test-${project}/${id}.jsonl`, lines([{ type: "ai-title", aiTitle: title, sessionId: id },
      usage(id + "a", id, model, n), usage(id + "a", id, model, n), usage(id + "b", id, model, n)]))
    write(`proc/${pid}/comm`, "claude\n")
    write(`proc/${pid}/stat`, `${pid} (claude) S ${Array(18).fill(0).join(" ")} 4242 0\n`)
  }
  session(101, "aaaa", "nagi", "Extra applets", "claude-opus-5-5", "busy", 32, 240000)
  session(102, "bbbb", "dotfiles", "Stow packages", "claude-sonnet-5-5", "idle", 4, 30000)
  write("proc/201/comm", "localsend\n")
  const at = hours => new Date(now - hours * 3600000).toISOString()
  write("localsend/shared_preferences.json", JSON.stringify({ "flutter.ls_alias": "Test Alias", "flutter.ls_destination": path.join(dir, "received"),
    "flutter.ls_receive_history": [
      JSON.stringify({ fileName: "slides.pdf", timestamp: at(26), isMessage: false }),
      JSON.stringify({ fileName: "capture-1645.png", timestamp: at(0), isMessage: false })] }))
  write("received/capture-1645.png", "")
  return { NAGI_CLAUDE_DIR: path.join(dir, "claude"), NAGI_CODEX_DIR: path.join(dir, "codex"),
    NAGI_LOCALSEND_DIR: path.join(dir, "localsend"), NAGI_PROC_DIR: path.join(dir, "proc") }
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) makeHome(path.resolve(process.argv[2]))
