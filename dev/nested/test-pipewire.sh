# shellcheck shell=bash
# TEST PIPEWIRE
# ─────────────
# A PipeWire of its own for the nested shell and the visual tests (44e, 44f). The shell's audio
# service (Quickshell Pipewire) would otherwise read and write the REAL one: scrolling the
# volume in nested changed the user's volume. This one has a single null sink, "Test Speakers",
# the default; a client reaches it by PIPEWIRE_REMOTE (the socket) or PIPEWIRE_RUNTIME_DIR.
# Sourced by dev/bin/nagi-dev (nested start --fake-system) and tests/visual/shots.sh.

# test_pipewire_start <dir>: starts it in <dir> (its own session: setsid), waits for the socket
# and the default sink; prints the pid. Fails when pipewire is missing or the socket never comes
test_pipewire_start() {
  local dir=$1 pid i
  command -v pipewire >/dev/null || { echo "test pipewire: pipewire not found" >&2; return 1; }
  mkdir -p "$dir"
  cat >"$dir/test.conf" <<'CONF'
context.properties = { core.daemon = true core.name = pipewire-0 support.dbus = false log.level = 1 }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [
  { name = libpipewire-module-protocol-native } { name = libpipewire-module-metadata }
  { name = libpipewire-module-adapter } { name = libpipewire-module-client-node } { name = libpipewire-module-access }
]
context.objects = [
  { factory = metadata args = { metadata.name = default } }
  { factory = adapter args = { factory.name = support.null-audio-sink node.name = nagi-test-sink
      node.description = "Test Speakers" media.class = Audio/Sink audio.position = [ FL FR ] } }
]
CONF
  PIPEWIRE_RUNTIME_DIR=$dir setsid pipewire -c "$dir/test.conf" >"$dir/pipewire.log" 2>&1 </dev/null &
  pid=$!
  echo "$pid" >"$dir/pid"
  for ((i = 0; i < 30; i++)); do [[ -S $dir/pipewire-0 ]] && break; sleep 0.1; done
  [[ -S $dir/pipewire-0 ]] || { kill "$pid" 2>/dev/null; echo "test pipewire: no socket in $dir" >&2; return 1; }
  PIPEWIRE_RUNTIME_DIR=$dir pw-metadata -n default 0 default.audio.sink '{"name":"nagi-test-sink"}' Spa:String:JSON >/dev/null 2>&1 || true
  echo "$pid"
}

# test_pipewire_env <dir>: the environment a client needs to see only this one, NUL-separated
test_pipewire_env() {
  printf '%s\0' PIPEWIRE_REMOTE="$1/pipewire-0" PIPEWIRE_RUNTIME_DIR="$1"
}

# test_pipewire_stop <dir>: only the pipewire started with this dir's config
test_pipewire_stop() {
  local pid
  pid=$(cat "$1/pid" 2>/dev/null) || return 0
  [[ $pid =~ ^[0-9]+$ && -r /proc/$pid/cmdline ]] || return 0
  [[ $(tr '\0' ' ' <"/proc/$pid/cmdline") == *"$1/test.conf"* ]] || return 0
  kill -TERM "$pid" 2>/dev/null || true
}

# test_pipewire_sinks <dir>: the sinks it has, one node.name a line (read only, pw-dump)
test_pipewire_sinks() {
  PIPEWIRE_REMOTE=$1/pipewire-0 pw-dump 2>/dev/null \
    | jq -r '.[] | select(.info.props."media.class"? == "Audio/Sink") | .info.props."node.name"'
}
