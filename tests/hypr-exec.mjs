// What Hyprland does with a command it is given (`hl.exec_cmd`, `hl.dsp.exec_cmd`) before `sh -c` sees it: a `[`
// at the start opens window rules (`[float] kitty`), and everything up to the first `]` is taken away
// (CExecutor::spawnWithRules, Hyprland 0.57). A test that runs such a command gets it from here.
import assert from "node:assert/strict"

// the text sh is given; null: nothing is run
export function cutRules(command) {
  const s = command.trim()
  if (!s.startsWith("[")) return s
  const end = s.indexOf("]")
  return end < 0 ? null : s.slice(end + 1)
}

// a command of Nagi's: it never begins with rules, so a `[` there is a shell test about to be cut
export function handed(command) {
  assert.ok(!command.trim().startsWith("["), "Hyprland takes the [ of this command for window rules and runs only \"" + cutRules(command) + "\": " + command)
  return cutRules(command)
}
