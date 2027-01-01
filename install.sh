#!/usr/bin/env bash
# Nagi's installer: from a new CachyOS with no desktop to Nagi's login screen. boot.sh downloads Nagi
# and runs this; from a clone, run it yourself (the clone stays where it is). Safe to run again: it
# goes on from where it stopped and does only what is missing.
#
#   ./install.sh                what it found and what it will do, one question, then everything
#   ./install.sh --dry-run      print every action, do nothing, ask nothing
#   ./install.sh --yes          without the question (a script; sudo must not need a password)
#   ./install.sh --no-snapshot  without the snapshot that is made first
#
# (`nagi update` runs it with --update=<the version before>: only what this version brings, nothing the person
# has or changed.)
#
# After "Install" it asks for your password once and nothing else. The whole output goes to
# ~/.local/state/nagi/install.log. Nothing is started, only enabled: it all begins with the restart.
#
# Tests only: NAGI_SYSROOT, put in front of the system paths it reads (/sys, /etc, /usr);
# NAGI_PAM_DIR, a stand-in for /etc/pam.d that is read and written without sudo.

set -euo pipefail

REPO=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)
SYSROOT=${NAGI_SYSROOT:-}
CONFIG_HOME=${XDG_CONFIG_HOME:-$HOME/.config}
DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}
STATE_DIR=${NAGI_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/nagi}
LOG=$STATE_DIR/install.log
SNAPSHOT_FILE=$STATE_DIR/install-snapshot
# there from the start of a first installation to its end
UNFINISHED=$STATE_DIR/install-unfinished
# the first login after a new installation opens `nagi welcome` while this is there
WELCOME=$STATE_DIR/first-login
BIN_LINK=$HOME/.local/bin/nagi
HYPR_MAIN=$CONFIG_HOME/hypr/hyprland.lua
USER_LUA=$CONFIG_HOME/hypr/user.lua
NAGI_CONFIG=$CONFIG_HOME/nagi
UNIT_DIR=$CONFIG_HOME/systemd/user
DESKTOP=$DATA_HOME/applications/nagi-settings.desktop
PORTAL_DIR=$CONFIG_HOME/xdg-desktop-portal
# CachyOS's own welcome, at every login: copied from /etc/skel when the user was created
HELLO=$CONFIG_HOME/autostart/cachyos-hello.desktop
GREETER_SHARE=/usr/local/share/nagi-greeter
LOOK_FILES=(gtk-3.0/settings.ini gtk-4.0/settings.ini qt6ct/qt6ct.conf)
# key and dark default of org.gnome.desktop.interface
LOOK_KEYS=(color-scheme=prefer-dark gtk-theme=adw-gtk3-dark icon-theme=Gruvbox-Plus-Dark)
SYSTEM_SERVICES=(NetworkManager.service bluetooth.service)
USER_SERVICES=(nagi-shell.service nagi-clipboard.service hyprmoncfgd.service hyprpolkitagent.service gnome-keyring-daemon.socket)
# the line of a main config that is Nagi's, wherever the clone is
STUB_RE='^[[:space:]]*dofile\(.*/default/hypr/hyprland\.lua'

DRY=0 YES=0 SNAPSHOT=1 UPDATE=0 PREVIOUS=""
for arg in "$@"; do
  case $arg in
    --dry-run) DRY=1 ;;
    --yes) YES=1 ;;
    --no-snapshot) SNAPSHOT=0 ;;
    --update=*) UPDATE=1 PREVIOUS=${arg#*=} ;;
    -h | --help) sed -n '2,/^$/p' "$0" | sed '/^$/d; s/^# \{0,1\}//'; exit 0 ;;
    *) echo "usage: ./install.sh [--dry-run | --yes] [--no-snapshot]" >&2; exit 2 ;;
  esac
done

# what programs say is read (pacman's errors) and counted in columns; your own locale is kept for
# the one that needs it (the names of your folders)
USER_LC_ALL=${LC_ALL:-}
export LC_ALL=C.UTF-8

# shellcheck source=install/screen.sh
. "$REPO/install/screen.sh"
# shellcheck source=install/hardware.sh
. "$REPO/install/hardware.sh"
# shellcheck source=install/pam.sh
. "$REPO/install/pam.sh"
# shellcheck source=install/greeter-files.sh
. "$REPO/install/greeter-files.sh"

die() { echo "install: $*" >&2; exit 1; }
say() { echo "$*"; }
step() { printf '\n== %s\n' "$*"; }
warn() { echo "warning: $*" >&2; }
# never a second password question: the one at the start holds to the end
sudo() { command sudo -n "$@"; }

# a change: printed; with --dry-run only printed
act() {
  if ((DRY)); then
    say "would run: ${*@Q}"
    return 0
  fi
  say "run: ${*@Q}"
  "$@"
}

RUN=$(mktemp -d "${TMPDIR:-/tmp}/nagi-install.XXXXXX")
# what a step (a process of its own) has to tell: its result in a few words, and what went wrong
# without stopping the installation, with what to do about it
note() { ((DRY)) || printf '%s\n' "$*" >"$RUN/note"; }
flag() { warn "$1${2:+ ($2)}"; ((DRY)) || printf '%s\t%s\n' "$1" "${2:-}" >>"$RUN/flags"; }

# doing <done> <of how many> <what>: how far a step is, for its line and the bar
doing() { ((DRY)) || printf '%s %s %s\n' "$1" "$2" "$3" >"$RUN/doing"; }

home_path() { if [[ $1 == "$HOME"/* ]]; then echo "~${1#"$HOME"}"; else echo "$1"; fi; }
count() { if (($1 == 1)); then echo "1 $2"; else echo "$1 $2s"; fi; }

# ------------------------------------------------------------------ what is there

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

# another desktop in use, "" for none: a login manager that isn't greetd, or a graphical session that
# isn't Nagi's. One that is only installed doesn't count, nor does greetd with somebody's config (kept)
other_desktop() {
  local link=$SYSROOT/etc/systemd/system/display-manager.service manager id info
  if [[ -L $link ]]; then
    manager=$(basename "$(readlink "$link")" .service)
    [[ $manager == greetd ]] || { echo "$manager is this system's login screen"; return 0; }
  fi
  if [[ ${NAGI_HYPR:-} != 1 ]]; then
    if [[ -n ${HYPRLAND_INSTANCE_SIGNATURE:-} ]]; then echo "this is a Hyprland session that isn't Nagi's"; return 0; fi
    if [[ -n ${WAYLAND_DISPLAY:-} || ${DISPLAY:-} == :* ]]; then echo "this is a terminal of another desktop"; return 0; fi
    if hypr_running && ! is_nagi_stub; then echo "a Hyprland session that isn't Nagi's is running"; return 0; fi
  fi
  command -v loginctl >/dev/null || return 0
  while read -r id _; do
    [[ -n $id ]] || continue
    info=$(loginctl show-session "$id" -p Type -p Class -p Desktop 2>/dev/null) || continue
    [[ $info == *Class=user* && $info =~ Type=(wayland|x11|mir) ]] || continue
    [[ $info =~ Desktop=[^$'\n']*[Hh]yprland ]] && is_nagi_stub && continue
    echo "a graphical session is open"
    return 0
  done < <(loginctl list-sessions --no-legend 2>/dev/null)
}

# facts: label, text, ok | note | stop, and for the last two what it means
FACT_LABEL=() FACT_TEXT=() FACT_STATE=()
STOPS=() NOTES=()
fact() {
  FACT_LABEL+=("$1") FACT_TEXT+=("$2") FACT_STATE+=("$3")
  case $3 in stop) STOPS+=("$4") ;; note) [[ -z ${4:-} ]] || NOTES+=("$4") ;; esac
}

os_release() { sed -n "s/^$1=//p" "$SYSROOT/etc/os-release" 2>/dev/null | tr -d '"' | head -n1; }

CAN_SNAPSHOT=0
look_system() {
  local id name fs text state=ok why="" other
  id=$(os_release ID) name=$(os_release NAME)
  name=${name% Linux}
  fs=$(root_fs)
  if [[ -d $DATA_HOME/omarchy || -d $HOME/.local/share/omarchy || -d $SYSROOT/usr/share/omarchy ]]; then
    fact System "Omarchy" stop "This is an Omarchy system. Nagi installs on a clean CachyOS."
    return
  elif [[ $id != cachyos ]]; then
    fact System "${name:-unknown}" stop "Nagi installs only on CachyOS for now."
    return
  elif [[ $(uname -m) != x86_64 ]]; then
    fact System "$name, $(uname -m)" stop "Nagi needs an x86_64 machine."
    return
  fi
  if snapshots_possible; then
    text="$name, Btrfs + Limine"
    if command -v snapper >/dev/null && [[ -f $SYSROOT/etc/snapper/configs/root ]]; then CAN_SNAPSHOT=1
    else state=note why="Snapper has no \"root\" config: no snapshot will be made."
    fi
  else
    case $fs in btrfs) text="$name, Btrfs without Limine" ;; *) text="$name, ${fs:-unknown disk}" ;; esac
    state=note why="Without Btrfs + Limine there are no snapshots to go back to."
  fi
  other=$(other_desktop)
  if [[ -n $other ]]; then
    fact System "$text" ok
    fact Desktop "$other" stop "Nagi installs where no other desktop is in use: CachyOS with \"No Desktop\". Close that session, or disable that login screen, and run this again."
  else
    fact System "$text" "$state" "$why"
  fi
}

# DRIVER: 1 when chwd is to install one
DRIVER=0
look_graphics() {
  local i screen many
  gpu_scan
  many=${#GPU_NAME[@]}
  if ((many == 0)); then
    fact Graphics "no graphics card found" note "Hyprland may not start here."
    return
  fi
  for ((i = 0; i < many; i++)); do
    screen=""
    ((many == 1 || !GPU_SCREEN[i])) || screen=", screen"
    case $(gpu_state "$i") in
      ok)
        if [[ ${GPU_VENDOR[i]} == vm ]]; then fact_card "$screen" note "In a virtual machine, turn on its 3D acceleration: Hyprland needs it."
        else fact_card "$screen, driver in use" ok
        fi ;;
      off) fact_card "$screen, no modeset" note "The NVIDIA driver runs without modeset: remove nvidia_drm.modeset=0 from the boot options." ;;
      restart) fact_card "$screen, driver after the restart" ok ;;
      missing) DRIVER=1; fact_card "$screen, no driver" note "" ;;
    esac
  done
}
# a card's line of at most 50 characters: its name gives way
fact_card() { fact Graphics "$(cut_to "${GPU_NAME[i]}" $((50 - ${#1})))$1" "$2" "${3:-}"; }

look_network() {
  if curl -fsSI --max-time 10 -o /dev/null https://github.com 2>/dev/null; then fact Network connected ok; return; fi
  if ((${#MISSING[@]} + ${#AUR_MISSING[@]} + DRIVER)); then
    fact Network "not connected" stop "The packages come from the internet. For Wi-Fi: nmtui. Then run this again."
  else
    fact Network "not connected" note ""
  fi
}

look_space() {
  local root boot
  root=$(free_mib /) boot=$(free_mib /boot)
  if [[ -n $root ]] && ((root < MIN_ROOT_MIB)); then
    fact Space "$((root / 1024)) GB free" stop "Nagi needs $((MIN_ROOT_MIB / 1024)) GB free."
  elif [[ -n $boot ]] && ((boot < MIN_BOOT_MIB)); then
    fact Space "$boot MB free in /boot" stop "The kernels need $MIN_BOOT_MIB MB free in /boot."
  elif [[ -z $root ]]; then
    fact Space "could not be read" note ""
  else
    fact Space "$((root / 1024)) GB free" ok
  fi
}

# ------------------------------------------------------------------ what to do

# with --update: what the version before had was put in place when it was installed. What is there now, or
# isn't, is the person's
had() { ((UPDATE)) && [[ -e $PREVIOUS/$1 ]]; }
knew() { ((UPDATE)) && grep -qF -- "$1" "$PREVIOUS/install.sh" 2>/dev/null; }
# due <file of Nagi's> <where it goes>: it is to be written. With --update: a new one, or one that changed and
# is still there (a link is somebody's)
due() {
  ((UPDATE)) || return 0
  had "$1" || return 0
  ! cmp -s "$PREVIOUS/$1" "$REPO/$1" && [[ -e $2 && ! -L $2 ]]
}

# the package names of a list: one per line, # comments
packages() { sed 's/#.*//' "$REPO/$1" | awk 'NF { print $1 }'; }

# missing <package…>: those that aren't installed (pacman -T knows providers too)
missing() { (($# == 0)) || pacman -T "$@" 2>/dev/null || true; }

# as CachyOS left it. A link is the app's own switch, turned on by the person
hello_untouched() { [[ -f $HELLO && ! -L $HELLO ]] && cmp -s "$HELLO" "$SYSROOT/etc/skel/.config/autostart/cachyos-hello.desktop"; }

pam=$REPO/default/pam/nagi-lock
logind=$REPO/default/logind/50-nagi.conf

power_key_set() {
  grep -qs '^[[:space:]]*HandlePowerKey[[:space:]]*=[[:space:]]*ignore' \
    "$SYSROOT/etc/systemd/logind.conf" "$SYSROOT"/etc/systemd/logind.conf.d/*.conf
}

# the keyring's lines are missing; written some other way, they are somebody's own setup
keyring_pending() {
  local service missing
  service=$(login_pam)
  missing=$(pam_missing "$service" "$KEYRING_LINES")
  [[ -n $missing ]] || return 1
  [[ $missing != "$KEYRING_LINES" ]] || ! grep -qs '^[^#]*pam_gnome_keyring\.so' "$PAM_READ_DIR/$service"
}

# --update: the same lines as the version before had
keyring_settled() {
  ((UPDATE)) && [[ $(. "$PREVIOUS/install/pam.sh" 2>/dev/null; printf '%s' "$KEYRING_LINES") == "$KEYRING_LINES" ]]
}

greeter_pending() {
  [[ $(sed -n 's/^files //p' "$SYSROOT$GREETER_SHARE/VERSION" 2>/dev/null) != "$(greeter_hash "$REPO")" ]]
}

greetd_enabled() { systemctl is-enabled --quiet greetd.service 2>/dev/null; }

has_snapper_sync() { [[ -f $SYSROOT/usr/lib/systemd/system/limine-snapper-sync.service ]]; }

system_services() {
  local s
  for s in "${SYSTEM_SERVICES[@]}"; do echo "$s"; done
  ! has_snapper_sync || echo limine-snapper-sync.service
}

SERVICES_TODO=()
# FIRST: the first installation, also when an earlier try got further than its config
FIRST=1
# ROOT_TODO: is there anything that needs the password? FRESH: Nagi isn't this user's config yet
MISSING=() AUR_MISSING=() ROOT_TODO=0 FRESH=1 HELLO_OFF=0 PLAN=()
make_plan() {
  local s total
  local -a login=()
  ! is_nagi_stub || FRESH=0
  ((FRESH)) || [[ -e $UNFINISHED ]] || FIRST=0
  # looked at now: updating the system may bring another file to /etc/skel
  if ((FIRST)) && hello_untouched; then HELLO_OFF=1; fi
  mapfile -t MISSING < <(mapfile -t p < <(packages packages.txt); missing "${p[@]}")
  mapfile -t AUR_MISSING < <(mapfile -t p < <(packages packages-aur.txt); missing "${p[@]}")
  while read -r s; do
    systemctl is-enabled --quiet "$s" 2>/dev/null || SERVICES_TODO+=("$s")
  done < <(system_services)
  if greeter_pending || ! greetd_enabled; then login+=("the login screen"); fi
  cmp -s "$pam" "$SYSROOT/etc/pam.d/nagi-lock" || login+=("the lock")
  ! keyring_pending || login+=("the keyring")
  power_key_set || login+=("the power button")
  total=$((${#MISSING[@]} + ${#AUR_MISSING[@]}))
  ((!total)) || PLAN+=("install $(count $total package)$( ((${#AUR_MISSING[@]})) && echo ", ${#AUR_MISSING[@]} from the AUR")")
  ((!${#MISSING[@]})) || PLAN+=("update the system with them")
  ((!DRIVER)) || PLAN+=("install the graphics driver CachyOS has for the card (chwd)")
  if ((${#login[@]})); then
    s=$(printf ', %s' "${login[@]}")
    s=${s:2}
    [[ $s != *,* ]] || s="${s%, *} and ${s##*, }"
    PLAN+=("set up $s")
  fi
  ((!${#SERVICES_TODO[@]})) || PLAN+=("enable $(count ${#SERVICES_TODO[@]} "system service")")
  if ((FRESH)); then PLAN+=("write Nagi's config (yours is saved beside it)")
  elif ! grep -qF "dofile(\"$REPO/default/hypr/hyprland.lua\")" "$HYPR_MAIN"; then PLAN+=("make your session use this copy of Nagi: $(home_path "$REPO")")
  fi
  if ((total + DRIVER + ${#login[@]} + ${#SERVICES_TODO[@]})); then ROOT_TODO=1; fi
}

# --update: the packages of the AUR that are new in the list, and whether anything needs the password
plan_update() {
  local p s
  local -a new=()
  [[ -f $PREVIOUS/install.sh && -f $PREVIOUS/VERSION ]] || die "--update: no version of Nagi in $PREVIOUS"
  FIRST=0 FRESH=0 SNAPSHOT=0
  for p in $(packages packages-aur.txt); do
    grep -qE "^$p([[:space:]#]|\$)" "$PREVIOUS/packages-aur.txt" 2>/dev/null || new+=("$p")
  done
  mapfile -t AUR_MISSING < <(missing "${new[@]}")
  ((!${#AUR_MISSING[@]})) || ROOT_TODO=1
  while read -r s; do knew "$s" || ROOT_TODO=1; done < <(system_services)
  if due default/pam/nagi-lock "$SYSROOT/etc/pam.d/nagi-lock" || due default/logind/50-nagi.conf "$SYSROOT/etc/systemd/logind.conf.d/50-nagi.conf"; then ROOT_TODO=1; fi
  if ! keyring_settled && keyring_pending; then ROOT_TODO=1; fi
}

# every package, system file and service, for "Details"
details() {
  local l name why
  local -a list=("${MISSING[@]}")
  package_lines() { # the reason is the list's own comment
    while IFS= read -r l; do
      name=${l%%[ #]*}
      [[ " ${list[*]} " == *" $name "* ]] || continue
      why=${l#*#}
      printf '  %-28s %s\n' "$name" "${why# }"
    done < <(grep -E '^[a-z0-9]' "$REPO/$1")
  }
  if ((${#PLAN[@]})); then echo "Will do"; printf '  %s\n' "${PLAN[@]}"; echo; fi
  if ((SNAPSHOT && CAN_SNAPSHOT && ROOT_TODO)); then echo "Snapshot"; echo "  \"before Nagi\", with snapper"; echo; fi
  if ((${#MISSING[@]})); then
    echo "Packages (pacman -Syu: it updates the system too)"
    package_lines packages.txt
    echo
  fi
  if ((${#AUR_MISSING[@]})); then
    list=("${AUR_MISSING[@]}")
    echo "Packages from the AUR, with $(aur_helper || echo "yay (installed first, with base-devel)")"
    package_lines packages-aur.txt
    echo
  fi
  if ((DRIVER)); then echo "Graphics driver"; echo "  sudo chwd -a"; echo; fi
  echo "System files"
  printf '  %-46s %s\n' /etc/pam.d/nagi-lock "the lock screen's password check" \
    "/etc/pam.d/$(login_pam)" "two lines added: the login opens the keyring" \
    /etc/systemd/logind.conf.d/50-nagi.conf "the power button opens Nagi's menu" \
    /etc/greetd/config.toml "the login screen (yours: config.toml.nagi-bak)" \
    /etc/tmpfiles.d/nagi-greeter.conf "its memory, /var/lib/nagi-greeter" \
    "$GREETER_SHARE/" "its files"
  echo
  echo "System services, enabled and not started"
  { system_services; echo greetd.service; } | sed 's/^/  /'
  echo
  echo "Your files"
  printf '  %s\n' "$(home_path "$BIN_LINK")" "$(home_path "$HYPR_MAIN")" "$(home_path "$USER_LUA")" "$(home_path "$NAGI_CONFIG")/" \
    "$(home_path "$UNIT_DIR")/nagi-shell.service, nagi-clipboard.service" "$(home_path "$PORTAL_DIR")/hyprland-portals.conf" \
    "$(home_path "$DESKTOP")"
  for l in "${LOOK_FILES[@]}"; do echo "  $(home_path "$CONFIG_HOME/$l")"; done
  ((!HELLO_OFF)) || echo "  $(home_path "$HELLO") (removed; the app stays)"
  echo
  echo "Your services"
  printf '  %s\n' "${USER_SERVICES[@]}"
}

draw_facts() {
  local i text state at=38 wide
  for text in "${FACT_TEXT[@]}"; do ((${#text} <= at)) || at=${#text}; done
  wide=$(($(screen_wide) - 18))
  ((at <= wide)) || at=$wide
  for i in "${!FACT_LABEL[@]}"; do
    case ${FACT_STATE[i]} in
      ok) state=$(style dim ok) ;;
      note) state=$(style bold note) ;;
      stop) state=$(style active stop) ;;
    esac
    text=$(cut_to "$(plain "${FACT_TEXT[i]}")" "$at")
    printf -v text "%-${at}s" "$text"
    out "$(style dim "$(printf '%-12s' "${FACT_LABEL[i]}")")$text  $state"
  done
}

# what comes, in one line; Details has it whole
plan_line() {
  local total=$((${#MISSING[@]} + ${#AUR_MISSING[@]})) text
  local -a parts=()
  ((!total)) || parts+=("$(count $total package)")
  ((!DRIVER)) || parts+=("the graphics driver")
  if ((!${#parts[@]})); then
    if ((ROOT_TODO)); then parts+=("The login screen and the services"); else parts+=("Nagi's config"); fi
  fi
  if ((ROOT_TODO)); then
    if ((SNAPSHOT && CAN_SNAPSHOT)); then parts+=("a snapshot first"); else parts+=("no snapshot"); fi
    parts+=("one password")
  fi
  printf -v text ', %s' "${parts[@]}"
  text=${text:2}
  echo "${text^}."
}

draw_check() {
  local l
  if ((${#STOPS[@]})); then head_line "Nagi can't be installed here yet."
  elif ((!${#PLAN[@]})); then head_line "Nagi is in place. Let's check it."
  elif ((FIRST)); then head_line "Let's turn this CachyOS into Nagi."
  else head_line "Nagi is here. Let's put in what is missing."
  fi
  draw_facts
  out
  if ((${#STOPS[@]})); then
    for l in "${STOPS[@]}"; do wrapped 0 "$l"; done
    return 0
  fi
  if ((${#NOTES[@]})); then
    for l in "${NOTES[@]}"; do wrapped 0 "$l"; done
    out
  fi
  if ((${#PLAN[@]})); then wrapped 0 "$(plan_line)"
  else out "Only the checks are left."
  fi
}

# ------------------------------------------------------------------ the steps
#
# Each one looks at what is there and does only what is missing, so all of them can run again.
# They run apart from this script (run_step), with their output in the log.

s_snapshot() {
  local n
  if ((!SNAPSHOT)); then note "none (--no-snapshot)"; return 0; fi
  if ((!CAN_SNAPSHOT)); then note "none here (needs Btrfs + Limine)"; return 0; fi
  if ((!ROOT_TODO)); then note "not needed"; return 0; fi
  if ((DRY)); then act sudo snapper -c root create --description "before Nagi"; return 0; fi
  # the one of an installation that didn't finish is still the state before Nagi
  n=$(cat "$SNAPSHOT_FILE" 2>/dev/null || true)
  if [[ $n =~ ^[0-9]+$ ]] && grep -qE "\"number\": *$n *,[^}]*\"before Nagi\"" \
    <<<"$(sudo snapper --jsonout -c root list --columns number,description | tr -d '\n')"; then
    note "number $n, from the last try"
    return 0
  fi
  n=$(sudo snapper -c root create --type single --print-number --description "before Nagi" --userdata nagi=1)
  [[ $n =~ ^[0-9]+$ ]] || { warn "snapper gave no number: $n"; return 1; }
  echo "$n" >"$SNAPSHOT_FILE"
  note "number $n, \"before Nagi\""
}

s_packages() {
  if ((!${#MISSING[@]})); then note "all installed"; return 0; fi
  # never -Sy alone: a part of the system newer than the rest
  act sudo pacman -Syu --needed --noconfirm -- "${MISSING[@]}"
  note "$(count ${#MISSING[@]} package)"
}

s_driver() {
  local i left=0 fix="sudo chwd -a (without it the desktop may not open)"
  if ((!DRIVER)); then note "in use"; return 0; fi
  if ((!DRY)) && ! command -v chwd >/dev/null; then sudo pacman -S --needed --noconfirm -- chwd || true; fi
  act sudo chwd -a || { flag "CachyOS's chwd could not install the graphics driver." "$fix"; note "not installed"; return 0; }
  ((!DRY)) || return 0
  gpu_scan
  for i in "${!GPU_VENDOR[@]}"; do [[ $(gpu_state "$i") != missing ]] || left=1; done
  if ((left)); then
    flag "chwd found no driver for the graphics card." "$fix"
    note "none found"
  else
    note "installed, in use after the restart"
  fi
}

# the AUR helper: yay when both are there
aur_helper() {
  if command -v yay >/dev/null; then echo yay
  elif command -v paru >/dev/null; then echo paru
  else return 1
  fi
}

s_aur() {
  local helper p n=0
  local -a quiet bad=()
  if ((!${#AUR_MISSING[@]})); then note "all installed"; return 0; fi
  if ! helper=$(aur_helper); then
    # from CachyOS's repositories; base-devel is what makepkg builds with
    act sudo pacman -S --needed --noconfirm -- yay base-devel \
      || { flag "yay could not be installed: nothing from the AUR." "sudo pacman -S yay base-devel, then run this again"; note "no yay"; return 0; }
    helper=yay
  fi
  if [[ $helper == yay ]]; then quiet=(--noconfirm --answerclean None --answerdiff None --answeredit None --sudoflags -n)
  else quiet=(--noconfirm --skipreview --sudoflags -n)
  fi
  # one at a time: one that fails doesn't take the others with it
  for p in "${AUR_MISSING[@]}"; do
    doing "$n" ${#AUR_MISSING[@]} "$p"
    n=$((n + 1))
    act "$helper" -S --needed "${quiet[@]}" "aur/$p" || bad+=("$p")
  done
  if ((${#bad[@]})); then
    flag "Not installed from the AUR: ${bad[*]}. Nagi works without." "$helper -S ${bad[*]}"
    note "$((${#AUR_MISSING[@]} - ${#bad[@]})) of ${#AUR_MISSING[@]}"
  else
    note "$(count ${#AUR_MISSING[@]} package)"
  fi
}

# a free name beside $1
backup_name() {
  local base n=1 name
  base=$1.bak-$(date +%Y%m%d)
  name=$base
  while [[ -e $name || -L $name ]]; do name=$base-$((++n)); done
  echo "$name"
}

# write_text <path> <text>: the whole file, at once
write_text() {
  if ((DRY)); then
    say "would write: $1"
    return 0
  fi
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" >"$1.new"
  mv -f "$1.new" "$1"
  say "wrote: $1"
}

# copy_file <source> <target>: only when they differ; what was there is saved beside it. Sets COPIED.
copy_file() {
  COPIED=0
  if [[ -f $2 && ! -L $2 ]] && cmp -s "$1" "$2"; then
    say "$2: up to date"
    return 0
  fi
  COPIED=1
  if [[ -e $2 || -L $2 ]]; then act mv "$2" "$(backup_name "$2")"; fi
  act install -Dm644 "$1" "$2"
}

s_files() {
  local lua_path entry stub updated f pair key now

  step "keyboard"
  # before the config below, which says that this was done: a new session starts with the layout of the
  # system's installer. A layout chosen in Nagi, or in user.lua, stays
  if ((FRESH)); then
    system_keyboard
    if ((DRY)); then say "would run: nagi keyboard init '$KB_LAYOUT' '$KB_VARIANT' '$KB_OPTIONS'"
    else
      act env NAGI_CONFIG_DIR="$NAGI_CONFIG" "$REPO/bin/nagi" keyboard init "$KB_LAYOUT" "$KB_VARIANT" "$KB_OPTIONS" \
        || flag "The keyboard layout \"$KB_LAYOUT${KB_VARIANT:+ $KB_VARIANT}\" is unknown: it starts as us." "Settings > Keyboard & input"
    fi
  else
    say "Nagi is this user's config already: the layout stays"
  fi

  step "the nagi command"
  if ((UPDATE)); then say "as it is"
  elif [[ -L $BIN_LINK && $(readlink "$BIN_LINK") == "$REPO/bin/nagi" ]]; then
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
  stub="-- Nagi's base config (install.sh). Yours goes in user.lua, beside this.
$entry"
  if ((UPDATE)); then say "$HYPR_MAIN: as it is"
  elif is_nagi_stub; then
    if grep -qxF "$entry" "$HYPR_MAIN"; then
      say "$HYPR_MAIN: already Nagi's"
    elif [[ -L $HYPR_MAIN ]]; then
      flag "$(home_path "$HYPR_MAIN") is a link and loads another copy of Nagi." "change its line to $entry"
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
  elif had default/hypr/user-template.lua; then
    say "$USER_LUA: not there, left so"
  else
    act install -Dm644 "$REPO/default/hypr/user-template.lua" "$USER_LUA"
  fi
  if [[ -d $NAGI_CONFIG ]]; then say "$NAGI_CONFIG: there"; else act mkdir -p "$NAGI_CONFIG"; fi
  # an older Nagi kept the launcher's shortcuts in launcher.json: into keys.json, once
  if ((DRY)); then
    say "would run: nagi keys migrate"
  else
    env NAGI_CONFIG_DIR="$NAGI_CONFIG" "$REPO/bin/nagi" keys migrate || flag "The launcher's older shortcuts stay in launcher.json." "fix that file, then: nagi keys migrate"
  fi

  step "portals"
  # only when you have no choice of your own: a portals.conf too, which this one would hide
  if [[ -e $PORTAL_DIR/hyprland-portals.conf || -L $PORTAL_DIR/hyprland-portals.conf ]]; then
    say "$PORTAL_DIR/hyprland-portals.conf: there, left alone"
  elif [[ -e $PORTAL_DIR/portals.conf || -L $PORTAL_DIR/portals.conf ]]; then
    say "$PORTAL_DIR/portals.conf: yours, left alone (Nagi's would hide it)"
  elif had default/xdg-desktop-portal/hyprland-portals.conf; then
    say "no portals file, left so"
  else
    act install -Dm644 "$REPO/default/xdg-desktop-portal/hyprland-portals.conf" "$PORTAL_DIR/hyprland-portals.conf"
  fi

  step "dark look and icons"
  # yours stay: a file only where there is none, a key only while it was never set
  for f in "${LOOK_FILES[@]}"; do
    if [[ -e $CONFIG_HOME/$f || -L $CONFIG_HOME/$f ]]; then
      say "$CONFIG_HOME/$f: there, left alone"
    elif had "default/$f"; then
      say "$CONFIG_HOME/$f: not there, left so"
    else
      act install -Dm644 "$REPO/default/$f" "$CONFIG_HOME/$f"
    fi
  done
  # dconf came a moment ago: the user's bus, up since the login, has to see its service
  ((DRY)) || systemctl --user reload dbus.service 2>/dev/null || true
  for pair in "${LOOK_KEYS[@]}"; do
    key=${pair%%=*}
    now=$( ((DRY)) || dconf read "/org/gnome/desktop/interface/$key" 2>/dev/null || true)
    if [[ -n $now ]]; then
      say "gsettings $key: $now, left alone"
    elif knew "$key="; then
      say "gsettings $key: not set, left so"
    else
      act gsettings set org.gnome.desktop.interface "$key" "${pair#*=}" || flag "Could not set $key." "gsettings set org.gnome.desktop.interface $key ${pair#*=}"
    fi
  done

  step "CachyOS's welcome"
  # two welcomes at the first login are one too many. What the app's own "Launch at start" does: the file goes,
  # and the app puts it back
  if ((HELLO_OFF)); then act rm -f -- "$HELLO"
  else say "$HELLO: as it is"
  fi

  step "your folders, units and desktop entry"
  # Pictures, Downloads…: named in your language
  if ((!UPDATE)) && { ((DRY)) || command -v xdg-user-dirs-update >/dev/null; }; then
    act env LC_ALL="$USER_LC_ALL" xdg-user-dirs-update || true
  fi
  COPIED=0
  # nagi update shows this one's changes and asks
  if ((UPDATE)); then say "nagi-shell.service: nagi update asks"
  else copy_file "$REPO/default/systemd/nagi-shell.service" "$UNIT_DIR/nagi-shell.service"
  fi
  f=$COPIED COPIED=0
  # the clipboard history's unit (the launcher's Clipboard; cliphist in packages.txt)
  if due default/systemd/nagi-clipboard.service "$UNIT_DIR/nagi-clipboard.service"; then
    copy_file "$REPO/default/systemd/nagi-clipboard.service" "$UNIT_DIR/nagi-clipboard.service"
  fi
  if ((COPIED || f)); then act systemctl --user daemon-reload || warn "systemctl --user daemon-reload failed"; fi
  if due default/share/applications/nagi-settings.desktop "$DESKTOP"; then
    copy_file "$REPO/default/share/applications/nagi-settings.desktop" "$DESKTOP"
  fi
  note "in $(home_path "$CONFIG_HOME")"
}

s_root() {
  local failed=0
  if ! due default/pam/nagi-lock "$SYSROOT/etc/pam.d/nagi-lock" || cmp -s "$pam" "$SYSROOT/etc/pam.d/nagi-lock"; then say "/etc/pam.d/nagi-lock: up to date"
  else act sudo install -Dm644 "$pam" /etc/pam.d/nagi-lock || { failed=1; flag "The lock screen's PAM file was not written." "nagi doctor"; }
  fi
  if ! due default/logind/50-nagi.conf "$SYSROOT/etc/systemd/logind.conf.d/50-nagi.conf" || power_key_set; then say "HandlePowerKey: ignore already"
  else act sudo install -Dm644 "$logind" /etc/systemd/logind.conf.d/50-nagi.conf || { failed=1; flag "The power button will turn the computer off." "nagi doctor"; }
  fi
  if keyring_settled || ! keyring_pending; then say "the keyring's PAM lines: there"
  elif ((DRY)); then step_keyring show
  else step_keyring run || { failed=1; flag "The keyring will ask for its password." "nagi doctor"; }
  fi
  if ((failed)); then note "some failed"; else note "the lock, the keyring, the power button"; fi
}

s_greeter() {
  local why
  if greeter_pending; then
    act sudo "$REPO/install/greeter.sh" --from-install
  else
    say "the login screen's copy: up to date"
  fi
  if ((DRY)); then say "would test the login screen, and only then enable greetd"; return 0; fi
  # as greetd would start it, but offscreen: one that doesn't start is never enabled
  if why=$(greeter_check "$SYSROOT$GREETER_SHARE" "$REPO" 2>&1); then
    : >"$RUN/greeter-ok"
    note "it starts"
  else
    say "$why"
    flag "The login screen did not pass its test, so it is not turned on." "log in here, then: uwsm start hyprland.desktop"
    note "did not start in the test"
  fi
}

s_services() {
  local s failed=0
  local -a todo=()
  while read -r s; do
    if knew "$s"; then say "$s: as it is"
    elif ((!DRY)) && systemctl is-enabled --quiet "$s" 2>/dev/null; then say "$s: already enabled"; else todo+=("$s"); fi
  done < <(system_services)
  # enabled, never --now: another network manager may be what holds the connection now
  for s in "${todo[@]}"; do
    act sudo systemctl enable "$s" || { failed=1; flag "Could not enable $s." "sudo systemctl enable $s"; }
  done
  if ((!UPDATE)) && { ((DRY)) || [[ -e $RUN/greeter-ok ]]; }; then
    if ((!DRY)) && greetd_enabled; then say "greetd.service: already enabled"
    else
      act sudo systemctl enable greetd.service || { failed=1; flag "Could not enable the login screen." "sudo systemctl enable greetd.service"; }
    fi
    # greetd belongs to the graphical target
    if ((DRY)) || [[ $(systemctl get-default 2>/dev/null) != graphical.target ]]; then act sudo systemctl set-default graphical.target || failed=1; fi
  fi
  for s in "${USER_SERVICES[@]}"; do
    if knew "$s"; then say "$s: as it is"
    elif ((!DRY)) && systemctl --user is-enabled --quiet "$s" 2>/dev/null; then
      say "$s: already enabled"
    elif [[ $s == hyprmoncfgd.service ]] && ((!DRY)) && ! systemctl --user cat "$s" >/dev/null 2>&1; then
      say "$s: its package (hyprmoncfg-bin, from the AUR) isn't there"
    else
      act systemctl --user enable "$s" || { failed=1; flag "Could not enable $s." "systemctl --user enable $s"; }
    fi
  done
  if ((failed)); then note "some failed"; else note "$(if ((UPDATE)); then echo "the new ones enabled"; else echo "enabled, they start with the restart"; fi)"; fi
}

# what the doctor says that matters now: not what waits for the restart, the first login or
# `nagi apps setup`, nor what a step above said already
s_check() {
  local text fix n=0
  if ((DRY)); then say "would run: nagi doctor"; return 0; fi
  PATH="$HOME/.local/bin:$PATH" "$REPO/bin/nagi" doctor --json >"$RUN/doctor.json" || true
  cat "$RUN/doctor.json"
  while IFS=$'\t' read -r text fix; do
    n=$((n + 1))
    flag "$text" "$fix"
  done < <(jq -r --arg aur " $(packages packages-aur.txt | tr '\n' ' ')" '.checks[] | select(.status != "ok")
    | select(.id | test("^(browser|default-apps|clipboard|greeter-|gpu|service:|snapshots|last-update|hypr-loaded|unit:|icon-theme|quickshell-qt)") | not)
    | select((.id | startswith("package:")) and (.id[8:] as $p | $aur | contains(" " + $p + " ")) | not)
    | [.text, .fix] | @tsv' "$RUN/doctor.json")
  if ((n)); then note "$(count $n warning)"; else note "nothing wrong"; fi
}

# ------------------------------------------------------------------ running them

STEP_IDS=(snapshot packages driver aur files root greeter services check)
STEP_LABELS=(Snapshot Packages Graphics AUR "Your files" "System files" "Login screen" Services Checks)
# without these there is no desktop: they stop the installation
STEP_STOPS=" snapshot packages files greeter "
STEP_STATE=() STEP_NOTE=()  # state: wait | run | ok | warn | fail | stopped
CHILD="" KEEPER="" FAILED="" STOPPED=0

clean_up() {
  local status=$?
  trap - EXIT INT TERM HUP
  [[ -z $CHILD ]] || interrupt
  if [[ -n $KEEPER ]]; then
    kill "$KEEPER" 2>/dev/null || true
    wait "$KEEPER" 2>/dev/null || true
    # nagi update goes on after this
    ((UPDATE)) || command sudo -k 2>/dev/null || true
  fi
  screen_close
  rm -rf "$RUN"
  exit "$status"
}
trap clean_up EXIT
trap 'STOPPED=1; exit 130' INT TERM HUP

# the password, once, kept until the end by a process that ends with this one
authenticate() {
  local at
  ((ROOT_TODO)) || return 0
  if ! command sudo -n true 2>/dev/null; then
    ((SCREEN || UPDATE)) || die "sudo needs your password: run this in a terminal"
    screen_plain
    printf -v at '%*s' "$MARGIN" ''
    if ((SCREEN)); then
      screen_clear
      page_new
      head_line "Your password, once. Nothing else is asked."
      frame_print
    fi
    if ! command sudo -v -p "${at}Password for %u: "; then
      # its message stays: the screen has its own colors first
      palette_off
      echo
      echo "${at}Without the password nothing was changed. Run the same command to try again."
      return 1
    fi
    command sudo -n true 2>/dev/null || { palette_off; echo "${at}sudo here asks for the password every time (timestamp_timeout=0): Nagi can't be installed like that."; return 1; }
    screen_keys
  fi
  (
    trap - EXIT INT TERM HUP
    n=0
    while kill -0 $$ 2>/dev/null; do
      ((n++ % 12)) || command sudo -n -v 2>/dev/null || true
      sleep 5
    done
  ) </dev/null >/dev/null 2>&1 &
  KEEPER=$!
}

# everything under a process, itself too
family() { ps -e -o pid=,ppid= | awk -v p="$1" '{ up[$1] = $2 } END { for (c in up) { x = c; while (x && x != p) x = up[x]; if (x == p) print c } }'; }

# stop the running step where it does no harm: pacman gets its own Ctrl+C and leaves its database
# whole, other root programs end what they are doing, builds just stop
interrupt() {
  local pid name n=0
  local -a all=()
  mapfile -t all < <(family "$CHILD")
  # the step first, so that it doesn't go on to its next command
  kill -TERM "$CHILD" 2>/dev/null || true
  for pid in "${all[@]}"; do
    [[ $pid != "$CHILD" ]] || continue
    name=$(cat "/proc/$pid/comm" 2>/dev/null) || continue
    if [[ $name == pacman ]]; then kill -INT "$pid" 2>/dev/null || sudo kill -INT "$pid" 2>/dev/null || true
    else kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  for pid in "${all[@]}"; do
    while [[ -d /proc/$pid && $(sed -n 's/^State:[[:space:]]*\(.\).*/\1/p' "/proc/$pid/status" 2>/dev/null) != Z ]] && ((n++ < 600)); do sleep 0.2; done
  done
  wait "$CHILD" 2>/dev/null || true
  CHILD=""
}

# the log of the step that runs, without colors, the lines a program draws over itself apart
step_log() { tail -c +"$(($(cat "$RUN/log-start") + 1))" "$LOG" 2>/dev/null | tr '\r' '\n' | sed 's/\x1b\[[0-9;?]*[A-Za-z]//g; s/^[[:space:]]*//' | grep -v '^$' || true; }

# activity <n>: what that step is doing, in a line, and how far it is: DOING, and PART of WHOLE (packages in
# place). It is read from what the step says; where it says nothing of the kind, PART is 0 until the step ends
DOING="" PART=0 WHOLE=1
activity() {
  local name
  DOING="" PART=0 WHOLE=1
  if [[ ${STEP_IDS[$1]} == packages ]]; then
    # pacman with no terminal: "Packages (74) ...", "name downloading...", "installing name..."
    IFS=$'\t' read -r PART WHOLE DOING < <(step_log | awk -v all="${#MISSING[@]}" '
      /^Packages? \([0-9]+\)/ { all = $2; gsub(/[()]/, "", all); all += 0 }
      / downloading\.\.\.$/ { down++; said = "downloading, " down " of " all }
      /^(installing|upgrading|reinstalling|downgrading) [^ ]+\.\.\.$/ { n++; name = $2; sub(/\.+$/, "", name); hooks = 0 }
      /^:: Running post-transaction hooks/ { hooks = 1 }
      { last = $0 }
      END {
        if (all < n) all = n
        if (hooks) printf "%d\t%d\tfinishing, %d of %d\n", n, all, n, all
        else if (n) printf "%d\t%d\t%s, %d of %d\n", n - 1, all, name, n, all
        else printf "0\t%d\t%s\n", all, (said != "" ? said : last)
      }') || true
    ((WHOLE > 0)) || WHOLE=1
  elif [[ -s $RUN/doing ]] && read -r PART WHOLE name <"$RUN/doing" && [[ $WHOLE =~ ^[1-9][0-9]*$ ]]; then
    DOING="$name, $((PART + 1)) of $WHOLE"
  else
    PART=0 WHOLE=1
    DOING=$(step_log | tail -n1)
    DOING=${DOING#run: }
    DOING=${DOING//\'/}
  fi
}

# 42s, 11m 42s, 1h 02m
lasted() {
  if (($1 < 60)); then echo "$1s"
  elif (($1 < 3600)); then echo "$(($1 / 60))m $(printf %02d $(($1 % 60)))s"
  else echo "$(($1 / 3600))h $(printf %02d $(($1 / 60 % 60)))m"
  fi
}

# how much work each step is, before it starts: a package counts 1, one built here 4, the others about what
# they take. Steps with nothing to do count almost nothing
STEP_WEIGHT=() PERCENT=0
weigh_steps() {
  local i
  PERCENT=0
  for i in "${!STEP_IDS[@]}"; do
    case ${STEP_IDS[i]} in
      snapshot) STEP_WEIGHT[i]=$((ROOT_TODO && SNAPSHOT && CAN_SNAPSHOT ? 2 : 0)) ;;
      packages) STEP_WEIGHT[i]=${#MISSING[@]} ;;
      driver) STEP_WEIGHT[i]=$((DRIVER * 5)) ;;
      aur) STEP_WEIGHT[i]=$((${#AUR_MISSING[@]} * 4)) ;;
      greeter) STEP_WEIGHT[i]=3 ;;
      *) STEP_WEIGHT[i]=1 ;;
    esac
  done
}

# measure <n>: PERCENT with the steps before n done and PART of WHOLE of n. It only goes up, and 100 is not
# its to say: that is the end's screen
measure() {
  local i all=0 whole=0 now
  for i in "${!STEP_IDS[@]}"; do
    all=$((all + STEP_WEIGHT[i]))
    ((i >= $1)) || whole=$((whole + STEP_WEIGHT[i]))
  done
  ((PART <= WHOLE)) || PART=$WHOLE
  now=$(((whole * 100 * WHOLE + STEP_WEIGHT[$1] * 100 * PART) / (WHOLE * (all ? all : 1))))
  ((now <= 99)) || now=99
  ((now <= PERCENT)) || PERCENT=$now
}

# shortcuts worth knowing, one at a time. Their keys are those of docs/keys.md, which Nagi's own binds make
TIPS=() TIP_SECONDS=20
read_tips() {
  local does says keys
  TIPS=()
  while IFS='|' read -r does says; do
    keys=$(awk -F ' *[|] *' -v does="$does" '$3 == does { gsub(/`/, "", $2); print $2; exit }' "$REPO/docs/keys.md" 2>/dev/null) || true
    [[ -z $keys ]] || TIPS+=("$keys $says")
  done <<'END'
Launcher|opens the launcher.
Nagi menu|opens the Nagi menu: install, update, settings.
Terminal|opens a terminal.
Close window|closes the window.
Clipboard History|shows what you copied.
Screenshot|takes a screenshot.
Settings|opens the settings.
Lock the screen|locks the screen.
END
}

# step_line <n>: a step that ran, in one line
step_line() {
  local i=$1 label text mark state=${STEP_STATE[$1]}
  printf -v label '%-14s' "${STEP_LABELS[i]}"
  text=$(cut_to "$(plain "${STEP_NOTE[i]}")" $(($(screen_wide) - 17)))
  case $state in
    ok) out "$(style dim "ok $label$text")" ;;
    warn) out "$(style bold "!")  $label$text" ;;
    fail) out "$(style active "x")  $label$(style active failed)" ;;
    stopped) out "$(style bold "!")  ${label}stopped" ;;
  esac
}

draw_bar() {
  local many=40 on a b
  on=$((PERCENT * many / 100))
  printf -v a '%*s' "$on" ''
  printf -v b '%*s' $((many - on)) ''
  if screen_color; then out "${a// /$BLOCK}$(style empty "${b// /$BLOCK}")  $PERCENT%"
  else out "${a// /$BLOCK}${b// /·}  $PERCENT%"
  fi
}

# draw_steps <n> <what it is doing> <for how long>
draw_steps() {
  local i=$1 label text room next=""
  local -a later=()
  page_new
  head_line "Installing Nagi..."
  draw_bar
  out
  ((i == 0)) || step_line $((i - 1))
  room=$(($(screen_wide) - 27))
  ((room <= 36)) || room=36
  ((room >= 10)) || room=10
  text=$(cut_to "$(plain "$2")" "$room")
  printf -v label '%-14s' "${STEP_LABELS[i]}"
  printf -v text "%-${room}s" "$text"
  out "$(style active "$MARK")  $(style bold "$label")$text  $3"
  later=("${STEP_LABELS[@]:i+1}")
  if ((${#later[@]})); then
    printf -v next ', %s' "${later[@]:0:2}"
    next=${next:2}
    ((${#later[@]} <= 2)) || next+=", $((${#later[@]} - 2)) more"
    out "$(style dim "   $(printf '%-14s' Next)$next")"
  fi
  if ((${#TIPS[@]})); then
    out
    out "Tip: ${TIPS[(SECONDS - STARTED) / TIP_SECONDS % ${#TIPS[@]}]}"
  fi
  foot_line "$(style dim "l show the log · ctrl+c stop, and go on later")"
  frame_draw
}

# draw_log <n>: the end of the log as it grows, over the whole screen
draw_log() {
  local l SCREEN_MARGIN=2 HAS_LOGO=0 SHORT_TITLE="Nagi  Installing: ${STEP_LABELS[$1]}, $PERCENT%"
  local -a last=()
  screen_size
  page_new
  mapfile -t last < <(tail -c 20000 "$LOG" | tr '\r' '\n' | sed 's/\x1b\[[0-9;?]*[A-Za-z]//g' | tail -n $((SCREEN_ROWS > 8 ? SCREEN_ROWS - 7 : 1)))
  for l in "${last[@]}"; do out "$(cut_to "$(plain "$l")" $((SCREEN_COLUMNS - 4)))"; done
  while ((${#BODY[@]} < SCREEN_ROWS - 7)); do out; done
  foot_line "$(style dim "l back · ctrl+c stop, and go on later")"
  frame_draw
}

# run_step <n>: in the background, its output in the log, the screen alive meanwhile
run_step() {
  local i=$1 id=${STEP_IDS[$1]} status=0 start=$SECONDS
  rm -f "$RUN/note" "$RUN/doing"
  printf '\n######## %s (%s)\n' "${STEP_LABELS[i]}" "$(date +%H:%M:%S)" >>"$LOG"
  wc -c <"$LOG" >"$RUN/log-start"
  STEP_STATE[i]=run
  touch "$RUN/flags"
  local flags
  flags=$(wc -l <"$RUN/flags")
  # -m: a process group of its own, so that a signal to this one's never cuts pacman in half
  set -m
  (
    trap - EXIT INT TERM HUP
    set +m
    # on here, off around it (run_steps): the first command that fails is the step's failure
    set -e
    "s_$id"
  ) </dev/null >>"$LOG" 2>&1 &
  CHILD=$!
  set +m
  if ((SCREEN)); then
    while kill -0 "$CHILD" 2>/dev/null; do
      screen_size
      activity "$i"
      measure "$i"
      if ((LOG_VIEW)); then draw_log "$i"; else draw_steps "$i" "$DOING" "$(lasted $((SECONDS - start)))"; fi
      read_key 0.3
      case $KEY in
        l) LOG_VIEW=$((1 - LOG_VIEW)) ;;
        esc) LOG_VIEW=0 ;;
      esac
      # nobody types any more: not a loop without a pause
      ((!KEYS_GONE)) || sleep 0.3
      if [[ $KEY == ctrl+c ]]; then
        LOG_VIEW=0
        draw_steps "$i" "stopping, once it is safe..." "$(lasted $((SECONDS - start)))"
        STOPPED=1
        interrupt
        STEP_STATE[i]=stopped
        echo "stopped with ctrl+c" >>"$LOG"
        return
      fi
    done
  fi
  wait "$CHILD" || status=$?
  CHILD=""
  STEP_NOTE[i]=$(cat "$RUN/note" 2>/dev/null || true)
  if ((status)); then
    STEP_STATE[i]=fail
    echo "failed: exit $status" >>"$LOG"
    [[ $STEP_STOPS != *" $id "* ]] || FAILED=$i
    [[ -n $FAILED ]] || printf '%s\t%s\n' "${STEP_LABELS[i]} failed." "$(home_path "$LOG")" >>"$RUN/flags"
  elif (($(wc -l <"$RUN/flags") > flags)); then
    STEP_STATE[i]=warn
  else
    STEP_STATE[i]=ok
  fi
  if ((!SCREEN)); then
    page_new
    step_line "$i"
    printf '  %s\n' "${BODY[@]}"
  fi
}

LOG_VIEW=0
# when the work began: for how long it took
STARTED=0
run_steps() {
  local i
  STARTED=$SECONDS LOG_VIEW=0
  weigh_steps
  for i in "${!STEP_IDS[@]}"; do STEP_STATE[i]=wait STEP_NOTE[i]=""; done
  if ((SCREEN)); then read_tips; screen_keys; screen_clear; fi
  # never `run_step ... ||` nor `if run_step`: bash would ignore a failing command inside the step too
  set +e
  for i in "${!STEP_IDS[@]}"; do
    run_step "$i"
    if [[ -n $FAILED ]] || ((STOPPED)); then break; fi
  done
  set -e
}

# what a failed step's output says about it: its errors, and its last lines
reasons() {
  # the command itself is long, and in the log
  step_log | grep -vE '^failed: exit [0-9]+$|^run: ' | awk '
    { line[NR] = $0 }
    tolower($0) ~ /^(error|warning|greeter|install|nagi|sudo):|==> error|no space|could not resolve/ { why[++n] = NR }
    END {
      for (i = (n > 3 ? n - 2 : 1); i <= n; i++) show[why[i]] = 1
      for (i = (NR > 3 ? NR - 2 : 1); i <= NR; i++) show[i] = 1
      for (i = 1; i <= NR; i++) if (show[i]) print line[i]
    }'
}

# whoever works on Nagi from a clone opens it by hand
welcomes() { [[ ! -e $REPO/.git ]]; }

draw_flags() {
  local text fix shown=0
  while IFS=$'\t' read -r text fix; do
    if ((++shown > 4)); then out "More of these: nagi doctor"; break; fi
    wrapped 0 "$(plain "$text")"
    [[ -z $fix ]] || wrapped 2 "$(plain "$fix")"  # never cut: somebody types it
  done <"$RUN/flags"
}

after_login() {
  if ((!FIRST)); then return 0
  elif welcomes; then out "$(style dim "After you log in, it asks for your apps and your shell.")"
  else
    out "$(style dim "After you log in, for your apps and your shell, in a terminal:")"
    out "nagi welcome"
  fi
}

# the end that is an end: in the middle, unless something was left undone
draw_done() {
  local took
  took=$(lasted "$TOOK")
  if [[ -s $RUN/flags ]]; then
    head_line "Nagi is installed, but not all of it. It took $took."
    draw_flags
    out
    after_login
    ((!FIRST)) || out
    out "$(style dim "The whole output: $(home_path "$LOG")")"
    return
  fi
  PAGE_CENTER=1
  if ((FIRST || ROOT_TODO)); then head_line "Nagi is installed. It took $took."
  else head_line "Everything is in place."
  fi
  after_login
  ((FIRST)) || out "$(style dim "The whole output: $(home_path "$LOG")")"
}

# the one that isn't: what happened, what the log says last, what to do
draw_broken() {
  local i l at=0
  for i in "${!STEP_IDS[@]}"; do [[ ${STEP_STATE[i]} == wait ]] || at=$i; done
  if ((STOPPED)); then head_line "Stopped at \"${STEP_LABELS[at]}\". Nagi isn't installed yet."
  else head_line "Nagi isn't installed yet: \"${STEP_LABELS[at]}\" failed."
  fi
  ((at == 0)) || step_line $((at - 1))
  step_line "$at"
  out
  if [[ -s $RUN/reasons ]]; then
    while IFS= read -r l; do wrapped 3 "$(plain "$l")"; done <"$RUN/reasons"
    out
  fi
  if [[ -s $RUN/flags ]]; then draw_flags; out; fi
  out "Run the same command again: it goes on from there."
  out "$(style dim "The whole output: $(home_path "$LOG")")"
}

# what stays in the terminal: the last page, without its buttons, on a screen with its own colors again
leave_with() {
  screen_plain
  if ((SCREEN)); then
    if ((SCREEN_PALETTE)); then palette_off; else printf '\e[H\e[2J'; fi
    screen_size
  fi
  page_new
  "$1"
  frame_print
}

# the first page, until the person starts it or gives up (CHOICE is then "" or Cancel)
ask_start() {
  local at=0
  local -a buttons=(Install Details Cancel) lines
  ((${#PLAN[@]})) || buttons[0]=Check
  while :; do
    page_ask draw_check "$at" "${buttons[@]}"
    [[ $CHOICE == Details ]] || return 0
    mapfile -t lines < <(details)
    page_read Details "${lines[@]}"
    at=1
  done
}

restart() { sudo systemctl reboot || systemctl reboot; }

# the last page, with the restart
ask_restart() {
  local at=0 pad
  # "Later" first when there is something to read, or a session to lose
  if [[ -s $RUN/flags || ${NAGI_HYPR:-} == 1 ]] || hypr_running; then at=1; fi
  PAGE_ESC=later
  page_ask draw_done "$at" "Restart now" Later
  leave_with draw_done
  if [[ $CHOICE == "Restart now" ]]; then
    pad=$MARGIN
    ((!PAGE_CENTER)) || pad=$(((SCREEN_COLUMNS - 13) / 2))
    printf '\n%*sRestarting...\n' "$pad" ''
    restart
  fi
}

# dev/install-screens.sh shows the pages above with a pretend system
[[ ${NAGI_INSTALL_LIB:-} != 1 ]] || return 0

# ------------------------------------------------------------------ main

((EUID != 0)) || die "run it as your user, not root (it asks for your password where needed)"

if ((UPDATE)); then
  plan_update
  STEP_IDS=(aur files root services)
  STEP_LABELS=(AUR "Your files" "System files" Services)
else
  look_system
fi
if ((!UPDATE && (!${#STOPS[@]} || DRY))); then
  if ! command -v pacman >/dev/null; then ((DRY)) || die "needs pacman (CachyOS)"; fi
  look_graphics
  make_plan
  ((DRY)) || look_network
  look_space
fi

if ((DRY)); then
  draw_check
  frame_print
  step "details"
  ((${#STOPS[@]})) || details
  ((!${#STOPS[@]})) || warn "a real run would stop: ${STOPS[*]}"
  for i in "${!STEP_IDS[@]}"; do
    step "${STEP_LABELS[i]}"
    "s_${STEP_IDS[i]}"
  done
  exit 0
fi

((UPDATE)) || screen_open || true
# what boot.sh said just before (the version here → the new one), which the first page covers
if ((SCREEN)) && [[ -n ${NAGI_BOOT_NOTE:-} ]]; then mapfile -t -O "${#NOTES[@]}" NOTES <<<"$NAGI_BOOT_NOTE"; fi
if ((${#STOPS[@]})); then
  draw_check
  out
  out "Nothing was changed."
  frame_print
  exit 1
fi

if ((UPDATE)); then :
elif ((!YES)); then
  ((SCREEN)) || die "it asks before it starts: run it in a terminal (or with --yes, or --dry-run)"
  screen_glyphs "$RUN/glyphs"
  ask_start
  if [[ -z $CHOICE || $CHOICE == Cancel ]]; then
    screen_plain
    if ((SCREEN_PALETTE)); then palette_off; else printf '\e[H\e[2J'; fi
    printf '\n%*sNothing was changed.\n' "$MARGIN" ''
    exit 130
  fi
else
  screen_glyphs "$RUN/glyphs"
  draw_check
  frame_print
  echo
fi

authenticate || exit 1

mkdir -p "$STATE_DIR"
[[ ! -f $LOG ]] || (($(wc -c <"$LOG") < 5000000)) || mv -f "$LOG" "$LOG.old"
touch "$LOG"
chmod 600 "$LOG"
((!FIRST)) || : >"$UNFINISHED"
# shellcheck source=bin/nagi-source.sh
. "$REPO/bin/nagi-source.sh"
{
  printf '\n################ Nagi %s (%s), %s\n' "$(cat "$REPO/VERSION")" "$(nagi_commit "$REPO" --short || echo unknown)" "$(date '+%F %T')"
  for i in "${!FACT_LABEL[@]}"; do printf '%s: %s (%s)\n' "${FACT_LABEL[i]}" "${FACT_TEXT[i]}" "${FACT_STATE[i]}"; done
} >>"$LOG"

run_steps
TOOK=$((SECONDS - STARTED))
[[ -z $FAILED ]] || reasons >"$RUN/reasons" || true

if ((UPDATE)); then
  # its steps are on the screen already
  while IFS=$'\t' read -r text fix; do echo "  ! $text${fix:+ ($fix)}"; done 2>/dev/null <"$RUN/flags" || true
  [[ -z $FAILED ]] || { sed 's/^/  /' "$RUN/reasons"; echo "  The whole output: $(home_path "$LOG")"; exit 1; }
  exit 0
fi

if ((STOPPED)) || [[ -n $FAILED ]]; then
  leave_with draw_broken
  if ((STOPPED)); then exit 130; else exit 1; fi
fi
# the first login opens `nagi welcome`, once
if ((FIRST)) && welcomes; then : >"$WELCOME"; fi
# whole: the next run makes a snapshot of its own
rm -f "$SNAPSHOT_FILE" "$UNFINISHED"

if ((!SCREEN || (!FIRST && !ROOT_TODO))); then
  leave_with draw_done
  exit 0
fi
ask_restart
