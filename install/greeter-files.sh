# shellcheck shell=bash
# What the greeter's copy is made of, how it is laid out, and whether it starts. Sourced by
# install/greeter.sh (it copies, records the hash), bin/nagi-doctor (compares, checks the
# installed copy), dev/bin/nagi-dev check and tests/greeter/start.test.mjs (check a copy
# made here exactly as the installer makes it).

# a part may be a folder inside another (wallpaper/js: the size of a wallpaper for a screen)
GREETER_SHELL_PARTS=(greeter.qml greeter Theme.qml components icons fonts js wallpaper/js)
# the pictures a theme's greeter shows (greeter.wallpaper, 44f) and their license
GREETER_WALLPAPERS=(default/wallpapers/greeter default/wallpapers/LICENSE)
GREETER_BIN=(bin/nagi default/greeter/system/greeter-session default/greeter/system/greeter-run
  default/greeter/system/nagi-session)
GREETER_HYPR=(default/greeter/system/hyprland.lua default/hypr/gpu.lua)

# greeter_primary <settings.json>: the main display it names (displays.primary, a
# "desc:<make model serial>" or a port; task 41b), "" for none or no readable file. The
# greeter can't read ~/.config: install/greeter.sh writes it to the copy's display.json,
# nagi doctor compares the two
greeter_primary() {
  [[ -r $1 ]] || { echo ""; return 0; }
  jq -r 'if (.displays.primary | type) == "string" then .displays.primary else "" end' "$1" 2>/dev/null || echo ""
}

# greeter_theme <settings.json>: the theme it names (appearance.theme, as written: the old id
# nagi-dark too), "" for none or no readable file. Copied to the copy's appearance.json (44f),
# like the main display; nagi doctor compares the two
greeter_theme() {
  [[ -r $1 ]] || { echo ""; return 0; }
  jq -r 'if (.appearance.theme | type) == "string" then .appearance.theme else "" end' "$1" 2>/dev/null || echo ""
}

# greeter_clock <settings.json>: the clock's format it names (clock.format: 12h or 24h), "" for
# Automatic, which the greeter takes from the system's locale. Copied beside the theme
greeter_clock() {
  [[ -r $1 ]] || { echo ""; return 0; }
  jq -r '.clock.format? | if . == "12h" or . == "24h" then . else "" end' "$1" 2>/dev/null || echo ""
}

# greeter_theme_id <id> [<config dir> <repo>]: the theme the greeter shows for it (Theme.qml's
# renames and default). It never reads the home folder, so for a theme of the user's (47c,
# <config dir>/themes) it is that one's base (shell/js/themes.js's rule: a theme of Nagi's,
# else nagi-shizuka)
greeter_theme_id() {
  local id=$1 config=${2:-} repo=${3:-} base
  case $id in
    "" | nagi-dark) echo nagi-shizuka ;;
    *)
      if [[ -n $config && $id =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && ! -r $repo/themes/$id/theme.json ]]; then
        base=""
        [[ ! -r $config/themes/$id/theme.json ]] ||
          base=$(sed -n 's/.*"base"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$config/themes/$id/theme.json" | head -n1)
        [[ $base =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && -r $repo/themes/$base/theme.json ]] || base=nagi-shizuka
        echo "$base"
      else
        echo "$id"
      fi ;;
  esac
}

# the copied files, as paths of the repo
greeter_sources() { printf '%s\n' "${GREETER_SHELL_PARTS[@]/#/shell/}" themes branding "${GREETER_BIN[@]}" "${GREETER_HYPR[@]}" "${GREETER_WALLPAPERS[@]}"; }

# greeter_hash <repo>: one hash of their names and contents
greeter_hash() (
  cd "$1" || exit 1
  set -o pipefail
  mapfile -t sources < <(greeter_sources)
  find "${sources[@]}" -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1
)

# greeter_copy <repo> <dir>: the copy's files, laid out as the greeter runs them (the
# installation adds machine.lua and VERSION, then greeter_modes)
greeter_copy() {
  local repo=$1 dir=$2 p
  mkdir -p "$dir/shell" "$dir/bin" || return 1
  for p in "${GREETER_SHELL_PARTS[@]}"; do
    mkdir -p "$dir/shell/$(dirname "$p")" && cp -r "$repo/shell/$p" "$dir/shell/$(dirname "$p")/" || return 1
  done
  cp -r "$repo/themes" "$repo/branding" "$dir/" || return 1
  for p in "${GREETER_WALLPAPERS[@]}"; do
    mkdir -p "$dir/$(dirname "$p")" && cp -r "$repo/$p" "$dir/$(dirname "$p")/" || return 1
  done
  for p in "${GREETER_BIN[@]}"; do cp "$repo/$p" "$dir/bin/" || return 1; done
  for p in "${GREETER_HYPR[@]}"; do cp "$repo/$p" "$dir/" || return 1; done
}

# greeter_modes <dir>: the `greeter` user reads everything, runs the scripts
greeter_modes() {
  chmod -R u=rwX,go=rX "$1" && chmod 755 "$1"/bin/* "$1/shell/greeter/sessions.sh"
}

# GREETER CHECK
# ─────────────
# greeter_check <copy> <repo>: what greetd would meet at boot, without greetd (40a2: a
# greeter that imported a folder the copy doesn't carry fell back to tuigreet).
#   - every file readable by another user, every folder open to one (it runs as `greeter`);
#     no link (it would point at a home the greeter can't read)
#   - the copy's greeter.qml started offscreen, as nobody's session (env -i: no Wayland, no
#     Hyprland, no D-Bus of the session), with the pretend greetd and the repo's demo users,
#     in its ordinary window (no layer shell offscreen: the layer window is only compiled)
#     and the Restart confirmation open, in the theme of the copy's appearance.json (44f).
#     It must say "Configuration Loaded", compile the layer window and reach the confirmation, with no type unavailable or not a type,
#     module not installed, unresolvable import, ReferenceError, TypeError or binding loop,
#     and not leave by itself
# Prints each problem; returns 1 when there is one. Reads the copy only.
# NAGI_QS: the quickshell to run (default: quickshell in PATH).
greeter_check() (
  copy=${1%/} repo=$2
  qs=${NAGI_QS:-$(command -v quickshell)}
  problems=0
  problem() { echo "$*"; problems=$((problems + 1)); }

  [[ -f $copy/shell/greeter.qml ]] || { echo "no $copy/shell/greeter.qml"; exit 1; }
  while IFS= read -r -d '' f; do
    problem "not readable by the greeter user: ${f#"$copy"/}"
  done < <(find "$copy" \( \( -type d ! -perm -o=rx \) -o \( -type f ! -perm -o=r \) \) -print0)
  while IFS= read -r -d '' f; do
    problem "a link in the copy: ${f#"$copy"/}"
  done < <(find "$copy" -type l -print0)

  [[ -n $qs && -x $qs ]] || { echo "no quickshell to start the greeter with"; exit 1; }
  tmp=$(mktemp -d) || exit 1
  trap 'kill -TERM "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; rm -rf "$tmp"' EXIT
  mkdir -m 700 "$tmp/run" "$tmp/home"
  log=$tmp/greeter.log
  env -i PATH="$PATH" HOME="$tmp/home" XDG_RUNTIME_DIR="$tmp/run" LANG=C.UTF-8 \
    QT_QPA_PLATFORM=offscreen QS_DISABLE_CRASH_HANDLER=1 QS_NO_RELOAD_POPUP=1 \
    NAGI_GREETER_DEMO=1 NAGI_GREETER_WINDOWED=1 NAGI_GREETER_CONFIRM=reboot NAGI_GREETER_STATE="$tmp/state.json" \
    NAGI_GREETER_PASSWD="$repo/default/greeter/demo/passwd" NAGI_GREETER_SHELLS="$repo/default/greeter/demo/shells" \
    NAGI_GREETER_APPEARANCE="$copy/appearance.json" \
    "$qs" -p "$copy/shell/greeter.qml" >"$log" 2>&1 </dev/null &
  pid=$!
  # the lines that say why, without the terminal's colours
  bad() {
    sed 's/\x1b\[[0-9;]*m//g' "$log" \
      | grep -E 'unavailable|is not a type|module .* is not installed|unresolvable import|Failed to load|doesn.t compile|ReferenceError|TypeError|[Bb]inding loop|Cannot assign|not loaded' \
      | sed 's/^ *//' | head -n 20
  }
  # up: loaded, the layer window compiled, the confirmation shown (the deepest part of the
  # screen); 60 s at most (a slow disk, a busy machine), less when it is up or says what is wrong.
  # What is wrong is only whole once the load has ended: Quickshell's scanner warns of an import first, and
  # the errors that say why may come seconds later (52a)
  up=0
  end=$((SECONDS + 60))
  while ((SECONDS < end)); do
    kill -0 "$pid" 2>/dev/null || break
    if grep -q 'Configuration Loaded' "$log" && grep -q 'greeter: asks before reboot' "$log" \
      && grep -q 'greeter: GreeterWindow compiles' "$log"; then up=1; break; fi
    if grep -qE 'Configuration Loaded|Failed to load' "$log" && [[ -n $(bad) ]]; then break; fi
    sleep 0.1
  done
  # late errors of what loads after it: until it has said nothing for half a second (5 s at most)
  size=-1
  for _ in {1..10}; do
    now=$(stat -c %s "$log")
    ((now != size)) || break
    size=$now
    sleep 0.5
  done
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid"
    problem "the greeter left by itself (exit $?)"
  elif ((!up)); then
    problem "the greeter didn't come up"
  fi
  kill -TERM "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
  bad >"$tmp/bad"
  # NAGI_GREETER_CHECK_LOG: a copy of the greeter's log there (tests: which theme it showed)
  [[ -z ${NAGI_GREETER_CHECK_LOG:-} ]] || cp "$log" "$NAGI_GREETER_CHECK_LOG"
  while IFS= read -r line; do problem "$line"; done <"$tmp/bad"
  ((problems == 0))
)
