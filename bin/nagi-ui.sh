#!/usr/bin/env bash
# The terminal look of Nagi's installers (nagi-packages, nagi-shortcuts.mjs, nagi-update):
# the logo or the one-line header, the page that asks (install/screen.sh draws it), the search (fzf)
# and the small questions (gum). Sourced by the bash ones; the Node one runs it: nagi-ui.sh <function>
# <args…>. docs/agents/system.md, "Installers" and "The look of the terminal screens".
#
# Only the terminal's own ANSI colors. Red is the logo's dot, the current item, field (■) or button, the
# question that removes, a failure and what an AUR package warns of: nothing else.
# (gum's own help line has a fixed gray: off)
#
# A question that is cancelled (Esc, Ctrl+C, a "No") ends with 130: `nagi _hold` closes the
# window at once on it.

UI_CANCELLED=130
UI_SELF=$(readlink -f "${BASH_SOURCE[0]}")

# shellcheck source=install/screen.sh
. "${UI_SELF%/*}/../install/screen.sh"
# in the person's own terminal: everything from column 2, the arrows drawn, and the colors are theirs
# (a Linux console's too)
SCREEN_MARGIN=2 KEY_SIDES="←→" KEY_UPDOWN="↑↓"
palette_on() { :; }
# SCREEN: what is printed goes to a terminal. Without one the text is the plain one, for a pipe or a script
[[ ! -t 1 ]] || SCREEN=1

# UI_OPENED: the logo, or the line in its place, is there already. NAGI_LOGO, for the commands this one runs: the
# action has it, they don't repeat it. UI_PAGE: a page is open, on a screen of its own. UI_HIDDEN: what is
# printed is being kept for later (ui_watch)
UI_OPENED=0 UI_PAGE=0 UI_HIDDEN=0 UI_FILE="" UI_PHRASE=""
UI_FRESH=0    # 1: a blank line is the last thing printed

ui_style() { # ui_style <SGR> <text>: styled when stdout is a terminal
  if ((SCREEN && !UI_HIDDEN)) && [[ -z ${NO_COLOR:-} ]]; then printf '\e[%sm%s\e[0m' "$1" "$2"; else printf '%s' "$2"; fi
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

# can a page be drawn and answered?
ui_live() { [[ -t 0 && -t 1 && ${TERM:-dumb} != dumb ]]; }

# ui_header <word…>: what this action is. In a terminal the logo comes with the first thing said (ui_open): a
# search opens before it, with the title alone
ui_header() {
  SHORT_TITLE=$(ui_title "$@")
  ((SCREEN)) || printf '%s\n\n' "$SHORT_TITLE"
}

# the logo once for the whole action; the line with the title when the window has no room for it, or when the
# command that runs this one showed it. Nothing of what was in the terminal is cleared
ui_open() {
  ((SCREEN && !UI_OPENED && !UI_HIDDEN)) || return 0
  UI_OPENED=1
  screen_size
  page_new
  [[ -z ${1:-} ]] || head_line "$1"
  ui_print 6
}

# the page as it is now, once, where the cursor is. ui_print [lines that come after it]
ui_print() {
  local i HAS_LOGO=$HAS_LOGO
  [[ -z ${NAGI_LOGO:-} ]] || HAS_LOGO=0
  UI_OPENED=1
  for ((i = 0; i < ${1:-0}; i++)); do foot_line; done
  logo_fits $((${#HEAD[@]} + 1 + ${#BODY[@]} + 1 + ${#FOOT[@]})) || HAS_LOGO=0
  FOOT=()
  frame_print
  UI_FRESH=$((${#BODY[@]} == 0))
  export NAGI_LOGO=1
}

# ui_say <line>: with the margin of everything else. A line that has some of its own keeps what is over 2
ui_say() {
  if ((!SCREEN || UI_HIDDEN)); then printf '%s\n' "$*"; return 0; fi
  ui_open
  local l
  while IFS= read -r l; do
    l=${l#  }
    UI_FRESH=0
    printf '%s\n' "${l:+  $l}"
  done <<<"$*"
}
# the same for what comes on stdin
ui_lines() { local l; while IFS= read -r l; do ui_say "$l"; done; }

# ui_phase <sentence>: a part of the work begins, its tools print below
ui_phase() {
  if ((!SCREEN)); then printf '\n── %s\n' "$1"; return 0; fi
  if ((UI_HIDDEN)); then printf '\n── %s\n' "$1"; ui_watching "$1"; return 0; fi
  ui_open
  ((UI_FRESH)) || echo
  printf '  %s\n\n' "$(ui_bold "$1")"
  UI_FRESH=1
}

# ui_end <ok|failed> [what happened]: how every action ends, in a terminal; what was done goes below. --tools first:
# a line between it and what the tools printed
ui_end() {
  local tools=0 rule
  if [[ $1 == --tools ]]; then tools=1; shift; fi
  ((SCREEN)) || return 0
  ui_open
  ((UI_FRESH)) || echo
  UI_FRESH=0
  if ((tools)); then
    screen_size
    printf -v rule '%*s' $((SCREEN_COLUMNS > 5 ? SCREEN_COLUMNS - 4 : 1)) ''
    printf '  %s\n\n' "$(ui_dim "${rule// /─}")"
  fi
  if [[ $1 == ok ]]; then printf '  %s\n' "$(ui_bold "✓ ${2:-Done.}")"; else printf '  %s\n' "$(ui_red "✗ ${2:-It failed.}")"; fi
}

# ------------------------------------------------------------------ the page that asks

# a screen of its own, so that what was in the terminal is there afterwards
ui_page() {
  ((!UI_PAGE)) || return 0
  UI_PAGE=1 SCREEN_STTY=$(stty -g)
  printf '\e[?1049h\e[H\e[2J'
}
# the way back, from wherever it is left: for the EXIT trap too
ui_close() {
  ui_unhide
  ((UI_PAGE)) || return 0
  UI_PAGE=0
  screen_plain
  printf '\e[?1049l'
}

ui_draw_ask() {
  local l
  head_line "$UI_PHRASE"
  for l in "${UI_LINES[@]}"; do fitted "${l#  }"; done
  [[ -z $UI_QUESTION ]] || if ((BUTTONS_PLAIN)); then wrapped 0 $'\x03'"$UI_QUESTION" foot_line; else wrapped 0 $'\x02'"$UI_QUESTION" foot_line; fi
}

# ui_ask [--danger] <sentence> <function that prints what will happen> <question> <yes>: 0 on a yes. In a terminal
# a page, then the same text stays above what the tools print; else as it always was: the text and gum's question.
# --danger: a red question, "Cancel" is chosen and no button is red (a red "Cancel" misleads).
# NAGI_SAID: a line from the command that runs this one, which the page would cover
ui_ask() {
  local BUTTONS_PLAIN=0 PAGE_YES_NO=1 first=0 UI_PHRASE UI_QUESTION HAS_LOGO=$HAS_LOGO
  local -a UI_LINES flag=()
  if [[ $1 == --danger ]]; then BUTTONS_PLAIN=1 first=1 flag=(--danger); shift; fi
  UI_PHRASE=$1 UI_QUESTION=$3
  mapfile -t UI_LINES < <("$2")
  if ! ui_live; then
    printf '%s\n' "${UI_LINES[@]}" ""
    ui_confirm "${flag[@]}" "$3" "$4"
    return
  fi
  [[ -z ${NAGI_SAID:-} ]] || UI_LINES=("$NAGI_SAID" "" "${UI_LINES[@]}")
  [[ -z ${NAGI_LOGO:-} ]] || HAS_LOGO=0
  ui_page
  page_ask ui_draw_ask "$first" "$4" Cancel
  ui_close
  [[ $CHOICE == "$4" ]] || return "$UI_CANCELLED"
  screen_size
  page_new
  UI_QUESTION=""
  case $4 in Install) UI_PHRASE="Installing." ;; Remove) UI_PHRASE="Removing." ;; Update) UI_PHRASE="Updating." ;; esac
  ui_draw_ask
  ui_print
}

# the same from Node, with the lines: ui_ask_lines [--danger] <title> <sentence> <question> <yes> <line…>
ui_ask_lines() {
  local -a flag=() given
  if [[ $1 == --danger ]]; then flag=(--danger); shift; fi
  SHORT_TITLE=$1
  given=("${@:5}")
  given_lines() { printf '%s\n' "${given[@]}"; }
  trap ui_close EXIT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  ui_ask "${flag[@]}" "$2" given_lines "$3" "$4"
}

# ------------------------------------------------------------------ work before a page

# ui_watch <sentence>: from here what is printed goes to a file, and the page says what is being looked at, until
# ui_unhide. The file is UI_FILE: the caller shows it, and deletes it
ui_watch() {
  UI_PHRASE=$1 UI_FILE=$(mktemp)
  ui_page
  printf '\e[?25l'
  exec 5>&1 6>&2 >"$UI_FILE" 2>&1
  UI_HIDDEN=1
  ui_watching ""
}
ui_watching() {
  local HAS_LOGO=$HAS_LOGO
  [[ -z ${NAGI_LOGO:-} ]] || HAS_LOGO=0
  screen_size
  page_new
  head_line "$UI_PHRASE"
  out "$(style dim "$1")"
  frame_draw >&5
}
ui_unhide() {
  ((UI_HIDDEN)) || return 0
  exec >&5 2>&6 5>&- 6>&-
  UI_HIDDEN=0
  printf '\e[?25h'
}

ui_need() {
  local t
  local -a missing=()
  for t in "$@"; do command -v "$t" >/dev/null || missing+=("$t"); done
  ((${#missing[@]})) || return 0
  echo "nagi: needs ${missing[*]}: sudo pacman -S --needed ${missing[*]}" >&2
  return 1
}

# in the nested session (tests by hand) only the fake pacman, sudo and chsh: never the machine's
ui_nested_guard() {
  local t
  [[ ${NAGI_NESTED:-} == 1 ]] || return 0
  for t in pacman sudo chsh; do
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
# name, 1>] [fzf options…]: the lines of stdin → the chosen ones.
# The window, on a screen of its own: the title, fzf (search, list, preview), then at the bottom,
# always there, a line, the marked ones and the keys. The title and the bottom are drawn here
# (ui_frame): fzf would put them in the list, indented, and above the preview
ui_pick() {
  local title=$1 verb=$2 keys='' name=1 a draw rows=24 columns=80 bottom status=0 screen=0
  local -a options=()
  shift 2
  for a in "$@"; do
    case $a in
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
  done < <(printf '%s\n' "tab select" "enter $verb"; [[ -z $keys ]] || printf '%s\n' "${keys// · /$'\n'}"; echo "esc cancel")
  printf '\e[2m%s\e[0m\n' "$line"
}

# ui_confirm [--danger] <question> <yes> [no]: 0 on a yes. --danger: a red question, and "no" is
# chosen (the button stays neutral: gum has one color for both, and a red "Cancel" misleads)
ui_confirm() {
  local danger=0 status=0
  if [[ $1 == --danger ]]; then danger=1; shift; fi
  ui_need gum || return 1
  local -a look=(--prompt.foreground= --selected.foreground=0 --selected.background=1
    --unselected.foreground= --unselected.background= --default=true)
  ((!danger)) || look=(--prompt.foreground=1 --selected.foreground=0 --selected.background=7
    --unselected.foreground= --unselected.background= --default=false)
  ((!UI_OPENED)) || look+=(--padding="0 2")
  # typed before the question: no answer to it
  [[ ! -t 0 ]] || keys_drop
  gum confirm --no-show-help "${look[@]}" --affirmative="$2" --negative="${3:-Cancel}" -- "$1" || status=$?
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
  [[ ${1:-} =~ ^ui_[a-z_]+$ ]] || { echo "usage: nagi-ui.sh ui_<function> [args…]" >&2; exit 1; }
  "$@"
fi
