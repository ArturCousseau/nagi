#!/usr/bin/env bash
# The terminal look of Nagi's installers (nagi-packages, nagi-shortcuts.mjs, nagi-update):
# the one-line header, the search (fzf) and the questions (gum). Sourced by the bash ones; the
# Node one runs it: nagi-ui.sh <function> <args…>. docs/agents/system.md, "Installers".
#
# Only the terminal's own ANSI colors. Red is the current item, the confirmation that removes
# and a failure: nothing else.
# (gum's own help line has a fixed gray: off)
#
# A question that is cancelled (Esc, Ctrl+C, a "No") ends with 130: `nagi _hold` closes the
# window at once on it.

UI_CANCELLED=130

ui_style() { # ui_style <SGR> <text>: styled when stdout is a terminal
  if [[ -t 1 && -z ${NO_COLOR:-} ]]; then printf '\e[%sm%s\e[0m' "$1" "$2"; else printf '%s' "$2"; fi
}
ui_bold() { ui_style 1 "$*"; }
ui_dim() { ui_style 2 "$*"; }
ui_red() { ui_style '1;31' "$*"; }

ui_title() { # Install Package → "凪  Install › Package"
  local out="凪  $1" w
  shift
  for w in "$@"; do out+=" › $w"; done
  printf '%s' "$out"
}

ui_header() { printf '%s\n\n' "$(ui_bold "$(ui_title "$@")")"; }

ui_need() {
  local t
  local -a missing=()
  for t in "$@"; do command -v "$t" >/dev/null || missing+=("$t"); done
  ((${#missing[@]})) || return 0
  echo "nagi: needs ${missing[*]}: sudo pacman -S --needed ${missing[*]}" >&2
  return 1
}

# in the nested session (tests by hand) only the fake pacman and sudo: never the machine's
ui_nested_guard() {
  local t
  [[ ${NAGI_NESTED:-} == 1 ]] || return 0
  for t in pacman sudo; do
    [[ $(command -v "$t") == */tests/fake-bin/$t ]] && continue
    echo "nested: refused, $t is the real one (nagi-dev nested start --fake-system)" >&2
    return 1
  done
}

# ui_pick <title> <what Enter does> [fzf options…]: the lines of stdin → the chosen ones
ui_pick() {
  local title=$1 verb=$2 status=0
  shift 2
  ui_need fzf || return 1
  # the user's own fzf look and keys stay out: the keys in the footer are the ones that work
  env -u FZF_DEFAULT_OPTS -u FZF_DEFAULT_OPTS_FILE -u FZF_DEFAULT_COMMAND fzf \
    --multi --reverse --no-separator --padding=0,1 --gutter=' ' --footer-border=none --info=inline-right --prompt='Search: ' \
    --header="$title" --header-first --pointer='■' --marker='● ' \
    --color='16,fg:-1,bg:-1,fg+:-1:bold,bg+:-1,gutter:-1,pointer:1,marker:-1,prompt:-1:dim,hl:-1:underline,hl+:-1:bold:underline,info:-1:dim,header:-1:bold,footer:-1:dim,spinner:-1:dim,border:-1:dim,preview-border:-1:dim,scrollbar:-1:dim' \
    --with-shell='bash -c' \
    --footer="tab select · enter $verb · esc cancel" "$@" || status=$?
  case $status in
    0) ;;
    1 | 130) return "$UI_CANCELLED" ;;
    *) return 1 ;;
  esac
}

# ui_confirm [--danger] <question> <yes> [no]: 0 on a yes. --danger: a red question, and "no" is
# chosen (the button stays neutral: gum has one color for both, and a red "Cancel" misleads)
ui_confirm() {
  local danger=0 status=0
  if [[ $1 == --danger ]]; then danger=1; shift; fi
  ui_need gum || return 1
  local -a look=(--prompt.foreground= --selected.foreground=0 --selected.background=7
    --unselected.foreground= --unselected.background= --default=true)
  ((!danger)) || look=(--prompt.foreground=1 --selected.foreground=0 --selected.background=7
    --unselected.foreground= --unselected.background= --default=false)
  gum confirm --no-show-help "${look[@]}" --affirmative="$2" --negative="${3:-Cancel}" -- "$1" || status=$?
  ((status == 0)) || return "$UI_CANCELLED"
}

# ui_input <label> [value] [placeholder]
ui_input() {
  ui_need gum || return 1
  gum input --no-show-help --prompt="$1  " --value="${2:-}" --placeholder="${3:-}" --width=0 --char-limit=0 \
    --prompt.foreground= --cursor.foreground= --placeholder.foreground=8 || return "$UI_CANCELLED"
}

# ui_choose <label> <option…>
ui_choose() {
  local label=$1
  shift
  ui_need gum || return 1
  gum choose --no-show-help --header="$label" --cursor='■ ' --cursor.foreground=1 --item.foreground= \
    --selected.foreground= --header.foreground= -- "$@" || return "$UI_CANCELLED"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  [[ ${1:-} =~ ^ui_[a-z]+$ ]] || { echo "usage: nagi-ui.sh ui_<function> [args…]" >&2; exit 1; }
  "$@"
fi
