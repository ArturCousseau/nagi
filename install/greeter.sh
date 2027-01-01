#!/usr/bin/env bash
# Nagi's login screen under greetd. As root:
#
#   sudo ./install/greeter.sh               install, or bring the copy up to date
#   sudo ./install/greeter.sh --uninstall   put everything back
#
# --from-update (nagi-update) and --from-install (install.sh): no snapshot of its own, theirs is there.
#
# It takes a snapshot, copies the greeter to /usr/local/share/nagi-greeter (the `greeter`
# user can't read your home), writes its Hyprland config with this session's keyboard
# layout and monitor scales, creates /var/lib/nagi-greeter (tmpfiles.d), points greetd's
# default session at it and adds the keyring lines to /etc/pam.d/greetd. It enables and
# starts nothing, and leaves the getty services alone.
#
# NAGI_ROOT=<dir> (tests): every system path under that folder, no root needed, nothing
# of systemd or snapper run (NAGI_SNAPPER=<cmd> stands in for snapper).

set -euo pipefail

REPO=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)
ROOT=${NAGI_ROOT:-}
ROOT=${ROOT%/}
SHARE=$ROOT/usr/local/share/nagi-greeter
STATE=$ROOT/var/lib/nagi-greeter
TMPFILES=$ROOT/etc/tmpfiles.d/nagi-greeter.conf
GREETD_CONFIG=$ROOT/etc/greetd/config.toml
# the paths as the running system sees them
SESSION=/usr/local/share/nagi-greeter/bin/greeter-session

SYSROOT=$ROOT
say() { echo "$*"; }
warn() { echo "warning: $*" >&2; }
die() { echo "greeter: $*" >&2; exit 1; }
step() { printf '\n== %s\n' "$*"; }
act() { say "run: ${*@Q}"; "$@"; }

PAM_DIR=$ROOT/etc/pam.d
PAM_READ_DIR=$ROOT/etc/pam.d
[[ -z $ROOT ]] || PAM_NO_SUDO=1
# shellcheck source=install/pam.sh
. "$REPO/install/pam.sh"
# shellcheck source=install/greeter-files.sh
. "$REPO/install/greeter-files.sh"
# shellcheck source=install/hardware.sh
. "$REPO/install/hardware.sh"
# shellcheck source=bin/nagi-source.sh
. "$REPO/bin/nagi-source.sh"

uninstall=0 snapshot=1
case "$#:${1:-}" in
  0:) ;;
  1:--from-update | 1:--from-install) snapshot=0 ;;
  1:--uninstall) uninstall=1 ;;
  1:-h | 1:--help) sed -n '2,/^$/p' "$0" | sed '/^$/d; s/^# \{0,1\}//'; exit 0 ;;
  *) echo "usage: sudo ./install/greeter.sh [--uninstall]" >&2; exit 2 ;;
esac

[[ -z ${NAGI_ROOT:-} || $NAGI_ROOT == /?* && -n $ROOT ]] || die "NAGI_ROOT must be a folder of its own (an absolute path, not /)"
[[ -n $ROOT ]] || ((EUID == 0)) || die "run it with sudo (nagi greeter install prints the command)"

# our config.toml for greetd
greetd_config() {
  cat <<TOML
# Nagi's greeter (install/greeter.sh). The file before it: config.toml.nagi-bak
[terminal]
vt = 1

[default_session]
command = "$SESSION"
user = "greeter"
TOML
}

how_to_undo() {
  local script=$REPO/install/greeter.sh
  cat <<UNDO

To undo everything:
  sudo ${script@Q} --uninstall
which does, by hand:
  sudo systemctl disable greetd.service
  sudo mv /etc/greetd/config.toml.nagi-bak /etc/greetd/config.toml
  sudo cp /etc/pam.d/greetd.nagi-bak-<oldest> /etc/pam.d/greetd
  sudo rm -rf /usr/local/share/nagi-greeter /var/lib/nagi-greeter /etc/tmpfiles.d/nagi-greeter.conf
UNDO
}

# ------------------------------------------------------------------ uninstall

if ((uninstall)); then
  step "greetd"
  if [[ -z $ROOT ]]; then
    # not --now: stopping it from a session it started would end that session
    act systemctl disable greetd.service || warn "could not disable greetd"
  else
    say "NAGI_ROOT: greetd left alone"
  fi
  if [[ -f $GREETD_CONFIG.nagi-bak ]]; then
    act mv -f "$GREETD_CONFIG.nagi-bak" "$GREETD_CONFIG"
  elif [[ -f $GREETD_CONFIG ]] && cmp -s "$GREETD_CONFIG" <(greetd_config); then
    act rm -f "$GREETD_CONFIG"
  else
    say "$GREETD_CONFIG: not Nagi's, left alone"
  fi
  step "PAM"
  shopt -s nullglob
  baks=("$PAM_DIR"/greetd.nagi-bak-*)
  shopt -u nullglob
  if ((${#baks[@]})); then
    # the names sort by date: the first is the file as it was before Nagi
    warn "$PAM_DIR/greetd goes back to ${baks[0]}: any change made to it after that backup is lost"
    act cp --preserve=mode "${baks[0]}" "$PAM_DIR/greetd"
    act rm -f "${baks[@]}"
  else
    say "$PAM_DIR/greetd: no backup, left alone"
  fi
  step "files"
  act rm -rf "$SHARE" "$STATE" "$TMPFILES"
  say ""
  say "Done. greetd is disabled but still running if it was: reboot, then log in on the TTY"
  say "and run: uwsm start hyprland.desktop"
  exit 0
fi

# ------------------------------------------------------------------ checks

if [[ -z $ROOT ]]; then
  for c in greetd tuigreet Hyprland quickshell jq; do
    command -v "$c" >/dev/null || die "$c is missing: sudo pacman -S --needed greetd greetd-tuigreet (or $REPO/install.sh)"
  done
  getent passwd greeter >/dev/null || die "no \"greeter\" user (greetd's package creates it)"
fi
[[ -f $GREETD_CONFIG || -d $ROOT/etc ]] || die "no $ROOT/etc"

# ------------------------------------------------------------------ this machine

# the session of whoever ran sudo, for reading only
session_env() {
  local uid=${SUDO_UID:-$(id -u)} runtime sig
  runtime=${XDG_RUNTIME_DIR:-}
  [[ -z ${SUDO_UID:-} ]] || runtime=/run/user/$uid
  [[ -n $runtime ]] || runtime=/run/user/$uid
  sig=${HYPRLAND_INSTANCE_SIGNATURE:-}
  # the oldest instance: a nested one comes after the session. With none, hyprctl says only "]", which isn't JSON
  [[ -n $sig ]] || sig=$(XDG_RUNTIME_DIR=$runtime hyprctl instances -j 2>/dev/null | jq -r 'sort_by(.time) | first // empty | .instance' 2>/dev/null) || return 1
  [[ -n $sig ]] || return 1
  export XDG_RUNTIME_DIR=$runtime HYPRLAND_INSTANCE_SIGNATURE=$sig
}

# a string as Lua writes it
lua_string() {
  local s=${1//\\/\\\\}
  s=${s//\"/\\\"}
  printf '"%s"' "${s//[[:cntrl:]]/}"
}

# an input:<name> string option of the session; empty when unset
option() {
  local v
  v=$(hyprctl getoption "input:$1" -j 2>/dev/null | jq -r '.str // empty') || return 1
  [[ $v == "[[EMPTY]]" ]] || printf '%s' "$v"
}

# the greeter's Hyprland background: color.bg of the theme the greeter shows (44f), Shizuka's
# when that theme isn't in the repo
background() {
  local c id
  id=$(greeter_theme_id "$theme" "$(dirname "$(user_settings)")" "$REPO")
  [[ $id =~ ^[A-Za-z0-9._-]+$ && $id != _* && -r $REPO/themes/$id/theme.json ]] || id=nagi-shizuka
  c=$(jq -r '.color.bg // empty' "$REPO/themes/$id/theme.json")
  [[ $c =~ ^#[0-9a-fA-F]{6}$ ]] || return 1
  printf 'rgb(%s)' "${c#\#}"
}

keyboard_lua() {
  printf 'hl.config({ input = { kb_layout = %s, kb_variant = %s, kb_options = %s, kb_model = %s } })\n' \
    "$(lua_string "$1")" "$(lua_string "${2:-}")" "$(lua_string "${3:-}")" "$(lua_string "${4:-}")"
}

# MONITORS
# ────────
# Every monitor known, not only those connected now (a closed lid, a screen left at the
# office). By output ("desc:…", else the port), the later source wins: the last
# installation's machine.lua, hyprmoncfg's profiles (a disabled output first, then the
# enabled ones by the profile's date), the running session.
declare -A MON_VALUE=()
MON_KEYS=()

# add_monitor <output as a Lua string> <scale> <transform>
add_monitor() {
  [[ $2 =~ ^[0-9]+(\.[0-9]+)?$ && $3 =~ ^[0-7]$ ]] || return 0
  [[ -n ${MON_VALUE[$1]+x} ]] || MON_KEYS+=("$1")
  MON_VALUE[$1]="scale = $2, transform = $3"
}

# "output<TAB>scale<TAB>transform" lines
add_monitors() {
  local output scale transform
  while IFS=$'\t' read -r output scale transform; do
    [[ -z $output ]] || add_monitor "$(lua_string "$output")" "$scale" "$transform"
  done
}

previous_monitors() {
  [[ -f $SHARE/machine.lua ]] || return 0
  local line
  local re='^hl\.monitor\(\{ output = (".*"), mode = "preferred", position = "auto", scale = ([0-9.]+), transform = ([0-7]) \}\)$'
  while IFS= read -r line; do
    [[ ! $line =~ $re ]] || add_monitor "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
  done <"$SHARE/machine.lua"
}

# the Nagi settings of whoever ran sudo, read only
user_settings() {
  local home=$HOME config=${XDG_CONFIG_HOME:-}
  if [[ -n ${SUDO_UID:-} && -z $ROOT ]]; then
    home=$(getent passwd "$SUDO_UID" | cut -d: -f6)
    config=""
  fi
  echo "${NAGI_CONFIG_DIR:-${config:-$home/.config}/nagi}/settings.json"
}

# an input.<name> of the same person's settings (hypr.json, Settings > Input)
chosen_input() { jq -r --arg k "$1" '.input[$k]? | strings' "$(dirname "$(user_settings)")/hypr.json" 2>/dev/null || true; }

# the profiles of whoever ran sudo, read only
profiles_dir() {
  local home=$HOME config=${XDG_CONFIG_HOME:-}
  if [[ -n ${SUDO_UID:-} && -z $ROOT ]]; then
    home=$(getent passwd "$SUDO_UID" | cut -d: -f6)
    config=""
  fi
  echo "${config:-$home/.config}/hyprmoncfg/profiles"
}

profile_monitors() {
  local dir file
  local -a files=()
  dir=$(profiles_dir)
  for file in "$dir"/*.json; do
    [[ -f $file ]] && jq -e '.outputs | type == "array"' "$file" >/dev/null 2>&1 && files+=("$file")
  done
  ((${#files[@]})) || return 0
  add_monitors < <(jq -rs 'sort_by(.updated_at // "") | [.[] | .outputs[]] | sort_by(.enabled != false)
    | .[] | [(if (.description // "") != "" then "desc:" + .description else (.name // "") end),
             (.scale // ""), (.transform // 0)] | @tsv' "${files[@]}")
}

monitors_lua() {
  local key
  ((${#MON_KEYS[@]})) || return 0
  echo "-- each monitor known then, at its scale; any other: preferred, auto (hyprland.lua)"
  for key in "${MON_KEYS[@]}"; do
    printf 'hl.monitor({ output = %s, mode = "preferred", position = "auto", %s })\n' "$key" "${MON_VALUE[$key]}"
  done
}

# machine.lua: the keyboard of the running session; without one (a TTY) the one chosen in the
# settings, else the last installation's, else the system's (localectl). The monitors: all that are known (above)
machine_lua() {
  local bg layout monitors
  bg=$(background) || die "no color.bg in the theme"
  previous_monitors
  profile_monitors
  if session_env && layout=$(option kb_layout) && [[ -n $layout ]] \
    && monitors=$(hyprctl monitors -j 2>/dev/null) && jq -e 'length > 0' <<<"$monitors" >/dev/null; then
    add_monitors < <(jq -r '.[] | [(if (.description // "") != "" then "desc:" + .description else .name end), .scale, .transform] | @tsv' <<<"$monitors")
    echo "-- written by install/greeter.sh from the session that ran it"
    keyboard_lua "$layout" "$(option kb_variant)" "$(option kb_options)" "$(option kb_model)"
  elif layout=$(chosen_input kb_layout) && [[ -n $layout ]]; then
    echo "-- written by install/greeter.sh without a session: the keyboard of the settings"
    keyboard_lua "$layout" "$(chosen_input kb_variant)" "$(chosen_input kb_options)" "$(chosen_input kb_model)"
  elif [[ -f $SHARE/machine.lua ]] && grep -q 'kb_layout' "$SHARE/machine.lua"; then
    warn "no running Hyprland to read: the keyboard of the last installation stays"
    echo "-- written by install/greeter.sh without a session"
    grep 'kb_layout' "$SHARE/machine.lua"
  else
    system_keyboard
    say "keyboard: $KB_LAYOUT${KB_VARIANT:+ $KB_VARIANT}, the system's (localectl)" >&2
    echo "-- written by install/greeter.sh without a session: the system's keyboard"
    keyboard_lua "$KB_LAYOUT" "$KB_VARIANT" "$KB_OPTIONS" "$KB_MODEL"
  fi
  monitors_lua
  printf 'hl.config({ misc = { background_color = "%s" } })\n' "$bg"
}

# ------------------------------------------------------------------ install

step "snapshot"
if ((!snapshot)); then
  say "made by what called this (${1#--from-})"
elif [[ -z $ROOT || -n ${NAGI_SNAPPER:-} ]]; then
  act "${NAGI_SNAPPER:-snapper}" -c root create -d "nagi greeter install" \
    || die "no snapshot (snapper -c root): nothing was changed"
else
  say "NAGI_ROOT: no snapshot"
fi

step "the copy in $SHARE"
mkdir -p "$(dirname "$SHARE")"
new=$(mktemp -d "$SHARE.new.XXXXXX")
trap 'rm -rf "$new"' EXIT
greeter_copy "$REPO" "$new" || die "could not copy the greeter"
# the theme of whoever ran sudo (44f): appearance.theme, and only that, goes to the copy
theme=$(greeter_theme "$(user_settings)")
# a theme of your own lives in your home, which the greeter never reads: it takes its base
mine=$(dirname "$(user_settings)")
[[ ! $theme =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ || ! -e $mine/themes/$theme/theme.json || -e $REPO/themes/$theme/theme.json ]] \
  || theme=$(greeter_theme_id "$theme" "$mine" "$REPO")
clock=$(greeter_clock "$(user_settings)")
jq -n --arg t "$theme" --arg c "$clock" '(if $t == "" then {} else { appearance: { theme: $t } } end)
  + (if $c == "" then {} else { clock: { format: $c } } end)' >"$new/appearance.json"
machine=$(machine_lua)
printf '%s\n' "$machine" >"$new/machine.lua"
# the main display of whoever ran sudo (task 41b): the greeter shows its form there
primary=$(greeter_primary "$(user_settings)")
jq -n --arg p "$primary" '{ primary: $p }' >"$new/display.json"
# the commit, "-dirty" when what was copied isn't it (git as root writes nothing here)
version=$(nagi_commit "$REPO" || echo unknown)
mapfile -t sources < <(greeter_sources)
if nagi_dirty "$REPO" "${sources[@]}"; then
  version+=-dirty
  warn "the repo has uncommitted changes in what was copied"
fi
hash=$(greeter_hash "$REPO") || die "could not hash what was copied"
printf '%s\nfiles %s\n' "$version" "$hash" >"$new/VERSION"
greeter_modes "$new"
[[ -n $ROOT ]] || chown -R root:root "$new"
rm -rf "$SHARE"
mv "$new" "$SHARE"
trap - EXIT
say "$SHARE: version $version"
sed 's/^/  /' "$SHARE/machine.lua"
[[ -n $primary ]] && say "main display: the one in your settings (displays.primary)" || say "main display: none (the form on the cursor's screen)"
say "theme: $(greeter_theme_id "$theme") (appearance.theme of your settings; nagi theme set changes it here only on the next install)"
say "clock: ${clock:-automatic} (clock.format of your settings)"

# write_file <path> <text>: only when it differs
write_file() {
  if [[ -f $1 ]] && cmp -s "$1" <(printf '%s\n' "$2"); then
    say "$1: up to date"
    return 0
  fi
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" >"$1"
  chmod 644 "$1"
  say "wrote: $1"
}

step "the greeter's memory ($STATE)"
# 0711: others can't list it, but can read last-boot.json (nagi doctor); the rest is 0600
write_file "$TMPFILES" "# Nagi's greeter: the last user and session, the last boot (install/greeter.sh)
d /var/lib/nagi-greeter 0711 greeter greeter -"
if [[ -z $ROOT ]]; then
  act systemd-tmpfiles --create "$TMPFILES"
else
  mkdir -p "$STATE"
  chmod 711 "$STATE"
fi

step "greetd"
if [[ -f $GREETD_CONFIG ]] && cmp -s "$GREETD_CONFIG" <(greetd_config); then
  say "$GREETD_CONFIG: up to date"
else
  mkdir -p "$(dirname "$GREETD_CONFIG")"
  # only the first one: it is the file as it was before Nagi
  if [[ -f $GREETD_CONFIG && ! -e $GREETD_CONFIG.nagi-bak ]]; then
    act cp --preserve=mode "$GREETD_CONFIG" "$GREETD_CONFIG.nagi-bak"
  fi
  greetd_config >"$GREETD_CONFIG"
  chmod 644 "$GREETD_CONFIG"
  say "wrote: $GREETD_CONFIG"
fi

step "the keyring (PAM)"
keyring_missing=$(pam_missing greetd "$KEYRING_LINES")
if [[ ! -f $PAM_DIR/greetd ]]; then
  warn "no $PAM_DIR/greetd: the keyring will ask for its password"
elif [[ $keyring_missing == "$KEYRING_LINES" ]] && grep -qs '^[^#]*pam_gnome_keyring\.so' "$PAM_DIR/greetd"; then
  say "$PAM_DIR/greetd has its own pam_gnome_keyring lines: left alone"
else
  pam_append run greetd "$KEYRING_LINES"
fi

step "next"
# enabled = display-manager.service points at it (greetd's Alias=)
if [[ $(readlink "$ROOT/etc/systemd/system/display-manager.service" 2>/dev/null) == */greetd.service ]]; then
  echo "greetd is enabled: this takes effect at the next login."
else
  cat <<NEXT
Nothing was enabled or started; tty2 to tty6 keep their text login (Ctrl+Alt+F3).
When you are ready:
  sudo systemctl enable greetd.service
  reboot
NEXT
fi
how_to_undo
