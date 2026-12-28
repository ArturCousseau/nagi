// The system tools must resolve to tests/fake-bin before anything runs bin/nagi: a wrong
// path there silently leaves the real nmcli, rfkill, wpctl… of the machine.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

export const fakeBin = fileURLToPath(new URL("fake-bin", import.meta.url))
export const TOOLS = ["nmcli", "rfkill", "bluetoothctl", "gdbus", "wpctl", "pactl", "powerprofilesctl", "upower",
  "timedatectl", "xdg-mime", "xdg-settings", "pacman", "paru", "yay", "chwd", "sudo", "systemctl", "gsettings", "dconf",
  "snapper", "checkupdates", "df", "pkexec", "getent", "chsh",
  "fzf", "gum", "fwupdmgr", "curl",
  "docker", "tailscale", "ss", "gh", "lsblk", "udisksctl", "localsend", "claude", "ssh"]

export function assertFakes(env) {
  const r = spawnSync("sh", ["-c", "for t in \"$@\"; do command -v \"$t\"; done", "sh", ...TOOLS], { env, encoding: "utf8" })
  assert.deepEqual(r.stdout.trim().split("\n"), TOOLS.map(t => fakeBin + "/" + t), "the fakes must be first in PATH")
}

// The session's tools (nagi shell restart, nagi-update). A folder of their own: a nested
// session with --fake-system puts fake-bin first and needs the real ones.
export const fakeSession = fileURLToPath(new URL("fake-session", import.meta.url))
export const SESSION_TOOLS = ["qs", "quickshell", "hyprctl", "uwsm", "app2unit", "loginctl", "notify-send"]

export function assertSessionFakes(env) {
  const r = spawnSync("sh", ["-c", "for t in \"$@\"; do command -v \"$t\"; done", "sh", ...SESSION_TOOLS], { env, encoding: "utf8" })
  assert.deepEqual(r.stdout.trim().split("\n"), SESSION_TOOLS.map(t => fakeSession + "/" + t), "the session fakes must be first in PATH")
}
