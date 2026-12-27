#!/usr/bin/env bash
# The terminal look of Nagi's installers (nagi-packages, nagi-shortcuts.mjs, nagi-update):
# the one-line header, the search (fzf) and the questions (gum). Sourced by the bash ones; the
# Node one runs it: nagi-ui.sh <function> <args…>. docs/agents/system.md, "Installers".
#
# Only the terminal's own ANSI colors. Red is the current item or field (■), the confirmation that
# removes, a failure and what an AUR package warns of: nothing else.
# (gum's own help line has a fixed gray: off)
#
# A question that is cancelled (Esc, Ctrl+C, a "No") ends with 130: `nagi _hold` closes the
# window at once on it.

UI_CANCELLED=130
UI_SELF=$(readlink -f "${BASH_SOURCE[0]}")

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
    [[ $(command -v "$t") == */fake-bin/$t ]] && continue
    echo "nested: refused, $t is the real one (this nested session has no fake system)" >&2
    return 1
  done
}

# ui_fzf <fzf options…>: fzf with Nagi's look; the exit of a question.
# The current item: a band to the end of the line, the terminal's text and background colors
# swapped, so it reads in any palette, dark or light (no pair of the 16 colors does); the red ■
# and the ✓ stay beside it, on the normal background. A marked one: ✓ and bold. What a list dims
# itself (already installed) is not dimmed on the band: "strip", which must come after "regular".
ui_fzf() {
  local status=0
  ui_need fzf || return 1
  # the user's own fzf look and keys stay out: the keys in the footer are the ones that work
  env -u FZF_DEFAULT_OPTS -u FZF_DEFAULT_OPTS_FILE -u FZF_DEFAULT_COMMAND fzf \
    --ansi --reverse --no-separator --padding=0,1 --gutter=' ' --info=inline-right --prompt='Search: ' \
    --highlight-line --pointer='■ ' --marker='✓ ' \
    --color='16,fg:-1,bg:-1,fg+:-1:regular:strip:reverse,bg+:-1,selected-fg:-1:bold,selected-bg:-1,gutter:-1,pointer:1,marker:-1:bold,prompt:-1:dim,hl:-1:underline,hl+:-1:regular:strip:underline:reverse,selected-hl:-1:bold:underline,info:-1:dim,spinner:-1:dim,border:-1:dim,preview-border:-1:dim,preview-label:-1:bold,scrollbar:-1:dim' \
    --with-shell='bash -c' "$@" || status=$?
  case $status in
    0) ;;
    1 | 130) return "$UI_CANCELLED" ;;
    *) return 1 ;;
  esac
}

# ui_pick <title> <what Enter does> [--keys=<more keys, "alt-p preview">] [--name=<field with the
# name, 1>] [--one] [--esc=<what Esc does, cancel>] [fzf options…]: the lines of stdin → the chosen ones.
# --one: only one. --few=<text>: a short list, the text where the search would be.
# The window, on a screen of its own: the title, fzf (search, list, preview), then at the bottom,
# always there, a line, the marked ones and the keys. The title and the bottom are drawn here
# (ui_frame): fzf would put them in the list, indented, and above the preview
ui_pick() {
  local title=$1 verb=$2 keys='' name=1 a draw rows=24 columns=80 bottom status=0 screen=0
  local -a options=()
  # ui_footer reads them, also from inside fzf
  local -x UI_ONE='' UI_ESC=cancel
  shift 2
  for a in "$@"; do
    case $a in
      --one) UI_ONE=1 options+=(--no-multi) ;;
      --few=*) options+=(--disabled --no-info --prompt="${a#*=}" --bind=j:down,k:up,change:clear-query) ;;
      --esc=*) UI_ESC=${a#*=} ;;
      --keys=*) keys=${a#*=} ;;
      --name=*) name=${a#*=} ;;
      *) options+=("$a") ;;
    esac
  done
  ui_need fzf || return 1
  if [[ -t 2 ]]; then
    screen=1
    read -r rows columns < <(stty size <&2)
  fi
  # the keys' lines at this width, one for the marked ones, and the line above unless the window is short
  bottom=$(($(FZF_SELECT_COUNT=0 FZF_COLUMNS=$((columns - 2)) ui_footer "$verb" "$keys" | wc -l) + 1 + (rows >= 16)))
  draw="execute-silent(bash $(printf '%q ' "$UI_SELF" ui_frame "$bottom" "$title" "$verb" "$keys"){q} {+$name})"
  # {q}: with no line to stand for {+…} (still loading, nothing found) fzf would not run it
  # the whole screen for fzf, with room left around it: with --height, 0.76 goes up a row each time the
  # terminal changes size (Ghostty does as it opens on a fractional scale) and the title hides the search
  ((!screen)) || printf '\e[?1049h\e[2J' >&2
  ui_fzf --multi --margin=1,0,$bottom,0 \
    --bind="start,resize,multi:$draw" "${options[@]}" || status=$?
  ((!screen)) || printf '\e[?1049l' >&2
  return "$status"
}

# ui_frame <rows at the bottom> <title> <what Enter does> <more keys> <the search> [marked name…]: what is around
# fzf, drawn at once. The cursor goes back to where fzf left it
ui_frame() {
  local bottom=$1 title=$2 rows columns out rule i at
  local -a lines
  shift 2
  read -r rows columns < <(stty size </dev/tty) || return 0
  mapfile -t lines < <(FZF_COLUMNS=$((columns - 2)) ui_footer "$1" "$2" "${@:4}")
  # made narrower since: what fits
  lines=("${lines[@]:0:bottom}")
  if ((${#lines[@]} < bottom && rows >= 16)); then
    printf -v rule '%*s' $((columns - 2)) ''
    lines=($'\e[2m'"${rule// /─}"$'\e[0m' "${lines[@]}")
  fi
  out=$'\e7\e[1;1H\e[2K \e[1m'"$title"$'\e[0m'
  for ((i = 0; i < bottom; i++)); do
    at=$((i - bottom + ${#lines[@]}))
    out+=$'\e['"$((rows - bottom + 1 + i));1H"$'\e[2K'
    ((at < 0)) || out+=" ${lines[at]}"
  done
  printf '%s\e8' "$out" >/dev/tty
}

# ui_footer <what Enter does> <more keys> [marked name…]: the marked ones (also those the search
# hides; what does not fit is "+N"), then the keys, on more lines when narrow
ui_footer() {
  local verb=$1 keys=$2 width=${FZF_COLUMNS:-0} n=${FZF_SELECT_COUNT:-0} line='' more='' name key
  shift 2
  ((width > 0)) || width=1000
  if ((n > 0)); then
    line="✓ $n selected: $1"
    shift
    n=$#
    for name in "$@"; do
      more=''
      ((n == 1)) || more=" +$((n - 1))"
      ((${#line} + 2 + ${#name} + ${#more} <= width)) || break
      line+=", $name"
      n=$((n - 1))
    done
    ((n == 0)) || line+=" +$n"
    printf '\e[1m%s\e[0m\n' "$line"
    verb+=" $FZF_SELECT_COUNT"
  fi
  line=''
  while IFS= read -r key; do
    if [[ -n $line ]] && ((${#line} + 3 + ${#key} > width)); then
      printf '\e[2m%s\e[0m\n' "$line"
      line=$key
    else
      line+="${line:+ · }$key"
    fi
  done < <([[ -n ${UI_ONE:-} ]] || echo "tab select"; echo "enter $verb"; [[ -z $keys ]] || printf '%s\n' "${keys// · /$'\n'}"; echo "esc ${UI_ESC:-cancel}")
  printf '\e[2m%s\e[0m\n' "$line"
}

# ui_confirm [--danger|--back] <question> <yes> [no]: 0 on a yes. --back: "no" is a step back (status
# 2), Esc still cancels. --danger: a red question, and "no" is chosen (the button stays neutral: gum has one color for both, and a red "Cancel" misleads)
ui_confirm() {
  local danger=0 back=0 status=0
  case $1 in
    --danger) danger=1; shift ;;
    --back) back=1; shift ;;
  esac
  ui_need gum || return 1
  local -a look=(--prompt.foreground= --selected.foreground=0 --selected.background=7
    --unselected.foreground= --unselected.background= --default=true)
  ((!danger)) || look=(--prompt.foreground=1 --selected.foreground=0 --selected.background=7
    --unselected.foreground= --unselected.background= --default=false)
  gum confirm --no-show-help "${look[@]}" --affirmative="$2" --negative="${3:-Cancel}" -- "$1" || status=$?
  ((!back || status != 1)) || return 2
  ((status == 0)) || return "$UI_CANCELLED"
}

# ui_input <label> [value] [placeholder]
ui_input() {
  ui_need gum || return 1
  gum input --no-show-help --prompt=$'\e[31m■\e[0m '"$1  " --value="${2:-}" --placeholder="${3:-}" --width=0 --char-limit=0 \
    --prompt.foreground= --cursor.foreground= --placeholder.foreground=8 || return "$UI_CANCELLED"
}

# ui_choose <label> <option…>: one of a few, as in the searches
ui_choose() {
  local label=$1 status=0
  shift
  # not fzf's header: it would be indented
  [[ ! -t 2 ]] || printf '\e[1m%s\e[0m\n' "$label" >&2
  printf '%s\n' "$@" | ui_fzf --no-multi --no-input --no-info --height='~100%' --padding=0 --bind='j:down,k:up' || status=$?
  [[ ! -t 2 ]] || printf '\e[1A\r\e[2K' >&2
  return "$status"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  [[ ${1:-} =~ ^ui_[a-z]+$ ]] || { echo "usage: nagi-ui.sh ui_<function> [args…]" >&2; exit 1; }
  "$@"
fi
