#!/usr/bin/env bash
# Nagi's installer, for a freshly installed CachyOS. Run it from the clone: the repo stays
# where it is. Safe to run again.
#
#   ./install.sh              packages, user files, user services, the default apps (nagi apps
#                             setup, in a terminal), then `nagi doctor`
#   ./install.sh --dry-run    print every action, do nothing
#
# sudo for pacman / yay / paru, to enable system services and for the root steps: each of
# those is shown first and runs only when you answer y (no input: it is only printed).
#
# Tests only: NAGI_SYSROOT, put in front of the system
# paths it reads (/usr/share/omarchy, /etc); NAGI_PAM_DIR, a stand-in for /etc/pam.d that
# is read and written without sudo.

set -euo pipefail

REPO=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)
SYSROOT=${NAGI_SYSROOT:-}
CONFIG_HOME=${XDG_CONFIG_HOME:-$HOME/.config}
DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}
BIN_LINK=$HOME/.local/bin/nagi
HYPR_MAIN=$CONFIG_HOME/hypr/hyprland.lua
USER_LUA=$CONFIG_HOME/hypr/user.lua
NAGI_CONFIG=$CONFIG_HOME/nagi
UNIT_DIR=$CONFIG_HOME/systemd/user
DESKTOP=$DATA_HOME/applications/nagi-settings.desktop
PORTAL_DIR=$CONFIG_HOME/xdg-desktop-portal
LOOK_FILES=(gtk-3.0/settings.ini gtk-4.0/settings.ini qt6ct/qt6ct.conf)
# key and dark default of org.gnome.desktop.interface
LOOK_KEYS=(color-scheme=prefer-dark gtk-theme=adw-gtk3-dark icon-theme=Gruvbox-Plus-Dark)
SYSTEM_SERVICES=(NetworkManager.service bluetooth.service)
USER_SERVICES=(nagi-shell.service nagi-clipboard.service hyprmoncfgd.service hyprpolkitagent.service gnome-keyring-daemon.socket)
# the line of a main config that is Nagi's, wherever the clone is
STUB_RE='^[[:space:]]*dofile\(.*/default/hypr/hyprland\.lua'

DRY=0
case "$#:${1:-}" in
  0:) ;;
  1:--dry-run) DRY=1 ;;
  1:-h | 1:--help) sed -n '2,/^$/p' "$0" | sed '/^$/d; s/^# \{0,1\}//'; exit 0 ;;
  *) echo "usage: ./install.sh [--dry-run]" >&2; exit 2 ;;
esac

die() { echo "install: $*" >&2; exit 1; }
say() { echo "$*"; }
step() { printf '\n== %s\n' "$*"; }
warn() { echo "warning: $*" >&2; }

# a change: printed; with --dry-run only printed
act() {
  if ((DRY)); then
    say "would run: ${*@Q}"
    return 0
  fi
  say "run: ${*@Q}"
  "$@"
}

# ------------------------------------------------------------------ refusals

is_nagi_stub() { [[ -f $HYPR_MAIN ]] && grep -qE "$STUB_RE" "$HYPR_MAIN"; }

# a Hyprland of this user that is running, seen from outside it (a TTY)
hypr_running() {
  local lock pid
  for lock in "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"/hypr/*/hyprland.lock; do
    [[ -r $lock ]] || continue
    pid=$(head -n1 "$lock")
    [[ $pid =~ ^[0-9]+$ && -d /proc/$pid ]] && return 0
  done
  return 1
}

refusal() {
  if [[ -d $DATA_HOME/omarchy || -d $HOME/.local/share/omarchy || -d $SYSROOT/usr/share/omarchy ]]; then
    echo "this is an Omarchy system; Nagi installs on a clean CachyOS"
  elif [[ -n ${HYPRLAND_INSTANCE_SIGNATURE:-} && ${NAGI_HYPR:-} != 1 ]]; then
    echo "a Hyprland session that isn't Nagi's is running here; run it from a TTY"
  elif [[ ${NAGI_HYPR:-} != 1 ]] && hypr_running && ! is_nagi_stub; then
    echo "a Hyprland session that isn't Nagi's is running; end it first"
  fi
}

((EUID != 0)) || die "run it as your user, not root (it asks for sudo where needed)"
why=$(refusal)
if [[ -n $why ]]; then
  ((DRY)) || die "refusing: $why (--dry-run shows what it would do)"
  warn "a real run would refuse: $why"
fi
((DRY)) || command -v pacman >/dev/null || die "needs pacman (CachyOS / Arch)"

# ------------------------------------------------------------------ packages

# the package names of a list: one per line, # comments
packages() { sed 's/#.*//' "$REPO/$1" | awk 'NF { print $1 }'; }

# install_list <file> <command…>: nothing to do (and no password) when all are there
install_list() {
  local file=$1
  shift
  local -a all
  mapfile -t all < <(packages "$file")
  ((${#all[@]})) || return 0
  if ((!DRY)) && pacman -T "${all[@]}" >/dev/null 2>&1; then
    say "$file: all ${#all[@]} installed"
    return 0
  fi
  act "$@" -S --needed "${all[@]}"
}

# the AUR helper: yay when both are there
aur_helper() {
  if command -v yay >/dev/null; then echo yay
  elif command -v paru >/dev/null; then echo paru
  else return 1
  fi
}

step "packages"
install_list packages.txt sudo pacman
if helper=$(aur_helper); then
  install_list packages-aur.txt "$helper"
elif ((DRY)); then
  install_list packages-aur.txt yay
else
  die "needs yay or paru for packages-aur.txt (CachyOS: sudo pacman -S yay, or paru)"
fi

step "system services"
enable_system() {
  local s
  local -a todo=()
  for s in "${SYSTEM_SERVICES[@]}"; do
    if ((!DRY)) && systemctl is-enabled --quiet "$s" 2>/dev/null && systemctl is-active --quiet "$s" 2>/dev/null; then
      say "$s: already enabled and running"
    else
      todo+=("$s")
    fi
  done
  ((${#todo[@]})) || return 0
  act sudo systemctl enable --now "${todo[@]}"
}
enable_system

# ------------------------------------------------------------------ user files

# a free name beside $1
backup_name() {
  local base n=1 name
  base=$1.bak-$(date +%Y%m%d)
  name=$base
  while [[ -e $name || -L $name ]]; do name=$base-$((++n)); done
  echo "$name"
}

# write_text <path> <text>: the whole file
write_text() {
  if ((DRY)); then
    say "would write: $1"
    return 0
  fi
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" >"$1"
  say "wrote: $1"
}

# ask [question]: y or yes on stdin; nothing to read is a no
ask() {
  local reply=""
  read -r -p "${1:-run it now? [y/N] }" reply || reply=""
  echo
  [[ $reply == [yY] || $reply == [yY][eE][sS] ]]
}

# copy_file <source> <target>: only when they differ. Sets COPIED.
copy_file() {
  COPIED=0
  if [[ -f $2 && ! -L $2 ]] && cmp -s "$1" "$2"; then
    say "$2: up to date"
    return 0
  fi
  COPIED=1
  act install -Dm644 "$1" "$2"
}

step "the nagi command"
if [[ -L $BIN_LINK && $(readlink "$BIN_LINK") == "$REPO/bin/nagi" ]]; then
  say "$BIN_LINK: up to date"
else
  if [[ -e $BIN_LINK && ! -L $BIN_LINK ]]; then act mv "$BIN_LINK" "$(backup_name "$BIN_LINK")"; fi
  act mkdir -p "$(dirname "$BIN_LINK")"
  act ln -sfn "$REPO/bin/nagi" "$BIN_LINK"
fi

step "Hyprland config"
lua_path=${REPO//\\/\\\\}
lua_path=${lua_path//\"/\\\"}
entry="dofile(\"$lua_path/default/hypr/hyprland.lua\")"
stub="-- Nagi's base config, from the clone (install.sh). Yours goes in user.lua, beside this.
$entry"
if is_nagi_stub; then
  if grep -qxF "$entry" "$HYPR_MAIN"; then
    say "$HYPR_MAIN: already Nagi's"
  elif [[ -L $HYPR_MAIN ]]; then
    warn "$HYPR_MAIN is a link and loads another clone: change its line to $entry"
  elif ((DRY)); then
    say "would update the dofile line of $HYPR_MAIN to $entry"
  else
    # only that line: hyprmoncfgd's include (and anything else) stays
    updated=$(ENTRY=$entry RE=$STUB_RE awk '$0 ~ ENVIRON["RE"] { print ENVIRON["ENTRY"]; next } { print }' "$HYPR_MAIN")
    write_text "$HYPR_MAIN" "$updated"
  fi
else
  if [[ -e $HYPR_MAIN || -L $HYPR_MAIN ]]; then act mv "$HYPR_MAIN" "$(backup_name "$HYPR_MAIN")"; fi
  write_text "$HYPR_MAIN" "$stub"
fi
# yours: copied only when there is nothing there, a link (even a broken one) included
if [[ -e $USER_LUA || -L $USER_LUA ]]; then
  say "$USER_LUA: yours, left alone"
else
  act install -Dm644 "$REPO/default/hypr/user-template.lua" "$USER_LUA"
fi
if [[ -d $NAGI_CONFIG ]]; then say "$NAGI_CONFIG: there"; else act mkdir -p "$NAGI_CONFIG"; fi
# an older Nagi kept the launcher's shortcuts in launcher.json: into keys.json, once
if ((DRY)); then
  say "would run: nagi keys migrate"
else
  env NAGI_CONFIG_DIR="$NAGI_CONFIG" "$REPO/bin/nagi" keys migrate || warn "the launcher's older shortcuts stay in launcher.json; fix that, then: nagi keys migrate"
fi

step "portals"
# only when you have no choice of your own: a portals.conf too, which this one would hide
if [[ -e $PORTAL_DIR/hyprland-portals.conf || -L $PORTAL_DIR/hyprland-portals.conf ]]; then
  say "$PORTAL_DIR/hyprland-portals.conf: there, left alone"
elif [[ -e $PORTAL_DIR/portals.conf || -L $PORTAL_DIR/portals.conf ]]; then
  say "$PORTAL_DIR/portals.conf: yours, left alone (Nagi's would hide it)"
else
  act install -Dm644 "$REPO/default/xdg-desktop-portal/hyprland-portals.conf" "$PORTAL_DIR/hyprland-portals.conf"
fi

step "dark look and icons"
# yours stay: a file only where there is none, a key only while it was never set
for f in "${LOOK_FILES[@]}"; do
  if [[ -e $CONFIG_HOME/$f || -L $CONFIG_HOME/$f ]]; then
    say "$CONFIG_HOME/$f: there, left alone"
  else
    act install -Dm644 "$REPO/default/$f" "$CONFIG_HOME/$f"
  fi
done
for pair in "${LOOK_KEYS[@]}"; do
  key=${pair%%=*}
  now=$( ((DRY)) || dconf read "/org/gnome/desktop/interface/$key" 2>/dev/null || true)
  if [[ -n $now ]]; then
    say "gsettings $key: $now, left alone"
  else
    act gsettings set org.gnome.desktop.interface "$key" "${pair#*=}" || warn "could not set $key"
  fi
done

step "user services and desktop entry"
# the shell's unit: a copy that differs (older, or yours) is replaced only on a yes
unit_src=$REPO/default/systemd/nagi-shell.service unit_dst=$UNIT_DIR/nagi-shell.service
if [[ -f $unit_dst && ! -L $unit_dst ]] && ! cmp -s "$unit_src" "$unit_dst"; then
  say "$unit_dst differs from the repo's:"
  diff -u "$unit_dst" "$unit_src" || true
  COPIED=0
  if ((DRY)); then
    say "would ask before replacing it"
  elif ask "replace it with the repo's (then systemctl --user daemon-reload)? [y/N] "; then
    COPIED=1
    act install -Dm644 "$unit_src" "$unit_dst"
  else
    say "left as it is: nagi doctor says how to change it later"
  fi
else
  copy_file "$unit_src" "$unit_dst"
fi
SHELL_UNIT_COPIED=$COPIED
# the clipboard history's unit (the launcher's Clipboard; cliphist in packages.txt)
copy_file "$REPO/default/systemd/nagi-clipboard.service" "$UNIT_DIR/nagi-clipboard.service"
if ((COPIED || SHELL_UNIT_COPIED)); then act systemctl --user daemon-reload || warn "systemctl --user daemon-reload failed"; fi
for s in "${USER_SERVICES[@]}"; do
  if ((!DRY)) && systemctl --user is-enabled --quiet "$s" 2>/dev/null; then
    say "$s: already enabled"
  else
    # not --now: they start with the graphical session
    act systemctl --user enable "$s" || warn "could not enable $s (systemctl --user enable $s)"
  fi
done
copy_file "$REPO/default/share/applications/nagi-settings.desktop" "$DESKTOP"

# ------------------------------------------------------------------ root, asked first


# root_step <title> <function>: the function prints its commands with `show`, then runs
# them when you say so
root_step() {
  printf '\n%s\n' "$1"
  "$2" show
  if ((DRY)); then
    say "would ask before running it"
  elif ask; then
    "$2" run || warn "that step failed; run its commands by hand"
  else
    say "skipped: run it by hand"
  fi
}

pam=$REPO/default/pam/nagi-lock
logind=$REPO/default/logind/50-nagi.conf

step_pam() {
  if [[ $1 == show ]]; then
    say "  sudo install -Dm644 ${pam@Q} /etc/pam.d/nagi-lock"
  else
    act sudo install -Dm644 "$pam" /etc/pam.d/nagi-lock
  fi
}

step_power_key() {
  if [[ $1 == show ]]; then
    say "  sudo install -Dm644 ${logind@Q} /etc/systemd/logind.conf.d/50-nagi.conf"
    say "  (sets HandlePowerKey=ignore; takes effect after a reboot)"
  else
    act sudo install -Dm644 "$logind" /etc/systemd/logind.conf.d/50-nagi.conf
  fi
}

# shellcheck source=install/pam.sh
. "$REPO/install/pam.sh"

step_greeter() {
  local script=$REPO/install/greeter.sh
  if [[ $1 == show ]]; then
    say "  sudo ${script@Q}"
    say "  (snapshot, a root copy in /usr/local/share/nagi-greeter, greetd's config and PAM)"
  else
    act sudo "$script"
  fi
}

step_snapshots() {
  if [[ $1 == show ]]; then
    say "  sudo systemctl enable --now limine-snapper-sync.service"
  else
    act sudo systemctl enable --now limine-snapper-sync.service
  fi
}

step "root steps"
pending=0
if ! cmp -s "$pam" "$SYSROOT/etc/pam.d/nagi-lock"; then
  pending=1
  root_step "The lock screen's PAM service:" step_pam
fi
if ! grep -qs '^[[:space:]]*HandlePowerKey[[:space:]]*=[[:space:]]*ignore' \
  "$SYSROOT/etc/systemd/logind.conf" "$SYSROOT"/etc/systemd/logind.conf.d/*.conf; then
  pending=1
  root_step "Let Hyprland have the power button (it opens the power menu):" step_power_key
fi
keyring_service=$(login_pam)
keyring_missing=$(pam_missing "$keyring_service" "$KEYRING_LINES")
if [[ -n $keyring_missing ]]; then
  # a keyring line written some other way is somebody's own setup: left alone
  if [[ $keyring_missing == "$KEYRING_LINES" ]] \
    && grep -qs '^[^#]*pam_gnome_keyring\.so' "$PAM_READ_DIR/$keyring_service"; then
    say "$PAM_DIR/$keyring_service has its own pam_gnome_keyring lines: left alone"
  else
    pending=1
    root_step "The keyring opens with your login password:" step_keyring
  fi
fi
# only where the system has it (CachyOS with Btrfs + Limine)
if [[ -f $SYSROOT/usr/lib/systemd/system/limine-snapper-sync.service ]] \
  && { ((DRY)) || ! systemctl is-active --quiet limine-snapper-sync.service 2>/dev/null; }; then
  pending=1
  root_step "Bootable snapshots (needs inotify-tools, from packages.txt):" step_snapshots
fi
# the root-owned copy the greeter runs from: missing, or not of the repo's files
# shellcheck source=install/greeter-files.sh
. "$REPO/install/greeter-files.sh"
greeter_installed=$(sed -n 's/^files //p' "$SYSROOT/usr/local/share/nagi-greeter/VERSION" 2>/dev/null || true)
if [[ $greeter_installed != "$(greeter_hash "$REPO")" ]]; then
  pending=1
  root_step "The login screen (greetd; it enables nothing):" step_greeter
fi
((pending)) || say "nothing pending"

cat <<'STEPS'

Logging in, one of:
  a) Nagi's greeter (greetd): the root step above (or `nagi greeter install`), then
       sudo systemctl enable greetd.service
     and reboot. tty2 to tty6 keep their text login (Ctrl+Alt+F3).
  b) the TTY: log in and run
       uwsm start hyprland.desktop
Snapshots come from the system: choose Btrfs + Limine in the CachyOS installer.
Then log out and in again (the dark Qt theme and icons are read at the session's start).
STEPS

# ------------------------------------------------------------------ default apps

# the browser, the file manager, the viewers: chosen, not in packages.txt
step "default apps"
if ((DRY)); then
  say "would run: nagi apps setup"
elif [[ -t 0 && -t 1 ]]; then
  "$REPO/bin/nagi" apps setup || say "to choose them later: nagi apps setup"
else
  say "to choose the browser, the file manager and the other apps: nagi apps setup"
fi

# ------------------------------------------------------------------ check

step "nagi doctor"
if ((DRY)); then
  say "would run: nagi doctor"
else
  PATH="$HOME/.local/bin:$PATH" "$REPO/bin/nagi" doctor \
    || warn "nagi doctor found failures (above)"
fi
