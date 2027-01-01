#!/usr/bin/env bash
# The installer's screens (install.sh, install/screen.sh) with a pretend system: the real code draws them, and
# nothing else of it runs. No sudo, no pacman, nothing written but a temporary folder that goes away at the end.
# For a look in a real console, where its font and its 16 colors are: nagi-dev install-screens
#
#   install-screens.sh [all]          the whole way: the first page, the steps, the end, then a failure
#   install-screens.sh check|progress|end|fail|stop|flags      one of them (flags: an end with things left)
#   --fast                            the steps in about 4 seconds, not 40

set -euo pipefail

WHAT=all STEP_TIME=1
for arg in "$@"; do
  case $arg in
    all | check | progress | end | fail | stop | flags) WHAT=$arg ;;
    --fast) STEP_TIME=0.1 ;;
    *) echo "usage: nagi-dev install-screens [all|check|progress|end|fail|stop|flags] [--fast]" >&2; exit 2 ;;
  esac
done

# everything install.sh could write goes into a folder of its own, and nothing it could call is the real one
SHOW=$(mktemp -d "${TMPDIR:-/tmp}/nagi-install-screens.XXXXXX")
export NAGI_STATE_DIR=$SHOW/state XDG_CONFIG_HOME=$SHOW/config XDG_DATA_HOME=$SHOW/data
mkdir -p "$NAGI_STATE_DIR"
set --
# shellcheck source=install.sh
NAGI_INSTALL_LIB=1 . "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../install.sh"
trap 'rm -rf "$SHOW"; clean_up' EXIT

sudo() { echo "pretend: sudo $*"; }
command() { if [[ ${1:-} == sudo ]]; then return 0; else builtin command "$@"; fi; }
home_path() { echo "${1/#"$NAGI_STATE_DIR"/\~/.local/state/nagi}"; }
hypr_running() { return 1; }
welcomes() { return 0; }
restart() { printf '%*s(a pretend one: here the computer would restart)\n' "$MARGIN" ''; }

FIRST=1 FRESH=1 ROOT_TODO=1 CAN_SNAPSHOT=1 DRIVER=0
mapfile -t MISSING < <(packages packages.txt)
mapfile -t AUR_MISSING < <(packages packages-aur.txt)
PLAN=("install $((${#MISSING[@]} + ${#AUR_MISSING[@]})) packages" "set up the login screen, the lock, the keyring and the power button")
fact System "CachyOS, Btrfs + Limine" ok
fact Graphics "NVIDIA RTX 3060 Ti, driver in use" ok
fact Network connected ok
fact Space "412 GB free" ok

nap() { sleep "$(awk -v a="$1" -v b="$STEP_TIME" 'BEGIN { print a * b }')"; }
s_snapshot() { nap 2; note "number 4"; }
s_packages() {
  local p n=0 all=$((${#MISSING[@]} * 2))
  echo ":: Synchronizing package databases..."
  nap 1
  echo "Packages ($all) ${MISSING[*]}"
  for p in "${MISSING[@]}" "${MISSING[@]/%/-libs}"; do echo " $p-1.0-1-x86_64 downloading..."; nap 0.05; done
  for p in "${MISSING[@]}" "${MISSING[@]/%/-libs}"; do
    n=$((n + 1))
    if [[ $WHAT == fail* ]] && ((n == 32)); then
      echo "error: failed to commit transaction (not enough free disk space)"
      echo "Errors occurred, no packages were upgraded."
      return 1
    fi
    echo "installing $p..."
    nap 0.15
  done
  echo ":: Running post-transaction hooks..."
  nap 2
  note "$all packages"
}
s_driver() { note "in use"; }
s_aur() {
  local p n=0
  for p in "${AUR_MISSING[@]}"; do doing "$n" "${#AUR_MISSING[@]}" "$p"; n=$((n + 1)); echo "==> Making package: $p"; nap 3; done
  note "${#AUR_MISSING[@]} packages"
}
s_files() { nap 1; note "in ~/.config"; }
s_root() { nap 1; note "the lock, the keyring, the power button"; }
s_greeter() { nap 3; note "it starts"; }
s_services() { nap 1; note "enabled, they start with the restart"; }
s_check() {
  nap 1
  [[ $WHAT != flags ]] || flag "Not installed from the AUR: hyprmoncfg-bin. Nagi works without." "yay -S hyprmoncfg-bin"
  note "nothing wrong"
}

screen_open || { echo "install-screens: it draws in a terminal" >&2; exit 1; }
screen_glyphs "$RUN/glyphs"
: >"$LOG"

the_end() {
  leave_with draw_broken
  exit 0
}
steps() {
  run_steps
  TOOK=$((SECONDS - STARTED))
  if [[ -n $FAILED ]]; then reasons >"$RUN/reasons" || true; fi
  if [[ -n $FAILED ]] || ((STOPPED)); then the_end; fi
}

case $WHAT in
  all | check)
    ask_start
    if [[ $WHAT == check || $CHOICE != Install ]]; then page_new; exit 0; fi ;;
esac
case $WHAT in
  all) steps; TOOK=702; ask_restart ;;
  progress | fail) steps ;;
  flags) steps; TOOK=702; ask_restart ;;
  stop) STEP_IDS=(snapshot packages); steps ;;
  end) : >"$RUN/flags"; TOOK=702; ask_restart ;;
esac
[[ $WHAT == all ]] || exit 0
printf '\n%*sAny key: what a failure looks like (%s).' "$MARGIN" '' "Ctrl+C: no"
screen_keys
read_key
[[ $KEY != ctrl+c ]] || exit 0
WHAT=failing STEP_TIME=0.1
steps
