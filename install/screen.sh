# shellcheck shell=bash
# The installer's screens: a page of facts with buttons, the steps while they run, a text to scroll.
# Plain bash: on a new system there is no node, fzf or gum yet. Sourced by install.sh.
#
# It must read well on the Linux console, 80 x 25: only characters its font has (ASCII and "·": never
# 凪, ✓ or box drawing beyond that) and the terminal's own ANSI colors. Red is what is active, and what
# failed: nothing else. NO_COLOR: no styles, and ">" still marks the active one.

SCREEN=0         # 1: a terminal to draw on
SCREEN_ROWS=25
SCREEN_COLUMNS=80
SCREEN_STTY=""

screen_size() {
  local r c
  read -r r c < <(stty size 2>/dev/null) || return 0
  ((r >= 10)) && SCREEN_ROWS=$r
  # lines longer than this read badly, and one column stays free so the console never wraps
  ((c >= 40)) && SCREEN_COLUMNS=$c
  return 0
}

screen_open() {
  [[ -t 0 && -t 1 ]] || return 1
  SCREEN=1 SCREEN_STTY=$(stty -g)
  screen_size
  screen_keys
}

# keys one at a time and not echoed. Ctrl+C is a key too, so no program under this is cut in half: no
# character raises a signal (-isig wouldn't do: each `read` of bash turns isig on again)
screen_keys() { ((!SCREEN)) || { stty -icanon -echo intr undef quit undef susp undef min 1 time 0; printf '\e[?25l'; }; }
# as the terminal was (a password, the end)
screen_plain() { ((!SCREEN)) || { stty "$SCREEN_STTY"; printf '\e[?25h'; }; }
screen_close() { screen_plain; SCREEN=0; }

# style <bold|dim|active> <text>
style() {
  local code
  case $1 in bold) code=1 ;; dim) code=2 ;; active) code='1;31' ;; esac
  if ((SCREEN)) && [[ -z ${NO_COLOR:-} ]]; then printf '\e[%sm%s\e[0m' "$code" "$2"; else printf '%s' "$2"; fi
}

# only what every console font has
plain() { local t=${1//$'\t'/ }; t=${t//[^ -~·]/}; printf '%s' "$t"; }
# cut <text> <width>
cut_to() { if ((${#1} > $2)); then printf '%s..' "${1:0:$2-2}"; else printf '%s' "$1"; fi; }

# a frame is lines collected by `out`, then drawn at once over the last one (no blank in between)
FRAME=()
out() { FRAME+=("${1:-}"); }
frame_draw() {
  local l i text=$'\e[H'
  # too tall: without its empty lines
  for ((i = 2; ${#FRAME[@]} >= SCREEN_ROWS && i < ${#FRAME[@]}; i++)); do
    [[ -n ${FRAME[i]} ]] || { unset 'FRAME[i]'; FRAME=("${FRAME[@]}"); i=$((i - 1)); }
  done
  for l in "${FRAME[@]:0:SCREEN_ROWS-1}"; do text+="$l"$'\e[K\n'; done
  printf '%s\e[J' "$text"
}
# with no terminal: the same lines, once
frame_print() { printf '%s\n' "${FRAME[@]}"; }

title() { out; out "  $(style bold Nagi)  $1"; out; }

# wrapped <indent> <text>: words in lines
wrapped() {
  local indent=$1 line="" w width=$((SCREEN_COLUMNS - 3 - $1))
  local -a words
  read -ra words <<<"$2"
  ((width <= 76)) || width=76
  for w in "${words[@]}"; do
    if [[ -n $line ]] && ((${#line} + ${#w} + 1 > width)); then
      out "$(printf '%*s' "$indent" '')$line"
      line=$w
    else
      line+=${line:+ }$w
    fi
  done
  [[ -z $line ]] || out "$(printf '%*s' "$indent" '')$line"
}

# KEY: up down left right enter esc tab space page-up page-down home end ctrl+c, or the character;
# "" after <seconds> without one
KEY=""
read_key() {
  local c="" rest="" more
  KEY=""
  IFS= read -rsN1 ${1:+-t "$1"} c || return 0
  case $c in
    $'\e')
      # an arrow arrives whole; Esc alone has nothing after it
      while IFS= read -rsN1 -t 0.05 more; do rest+=$more; [[ $rest =~ ^[\[O][0-9\;]*$ ]] || break; done
      case $rest in
        '[A' | OA) KEY=up ;; '[B' | OB) KEY=down ;; '[C' | OC) KEY=right ;; '[D' | OD) KEY=left ;;
        '[5~') KEY=page-up ;; '[6~') KEY=page-down ;;
        '[H' | '[1~' | OH) KEY=home ;; '[F' | '[4~' | OF) KEY=end ;;
        '[Z') KEY=left ;; '') KEY=esc ;;
      esac ;;
    $'\n' | $'\r') KEY=enter ;;
    $'\t') KEY=tab ;;
    ' ') KEY=space ;;
    $'\x03') KEY=ctrl+c ;;
    *) KEY=$c ;;
  esac
}

# buttons_line <active> <name…>
buttons_line() {
  local at=$1 i=0 b line="  "
  shift
  for b in "$@"; do
    if ((i == at)); then line+=$(style active "> $b"); else line+="  $b"; fi
    line+="     "
    i=$((i + 1))
  done
  out "$line"
}

# page_ask <draw function> <first> <name…>: that page with buttons under it, sets CHOICE to the name.
# Esc and Ctrl+C: CHOICE is ""
CHOICE=""
page_ask() {
  local draw=$1 at=$2 n
  shift 2
  n=$#
  printf '\e[2J'
  while :; do
    screen_size
    FRAME=()
    "$draw"
    out
    buttons_line "$at" "$@"
    frame_draw
    read_key
    case $KEY in
      left | up | h) at=$(((at + n - 1) % n)) ;;
      right | down | tab | l) at=$(((at + 1) % n)) ;;
      enter) CHOICE=${*:at+1:1}; return 0 ;;
      esc | ctrl+c | q) CHOICE=""; return 0 ;;
    esac
  done
}

# page_read <title> <line…>: a text to scroll; Esc or Enter goes back
page_read() {
  local name=$1 top=0 room last i
  shift
  local -a lines=("$@")
  printf '\e[2J'
  while :; do
    screen_size
    room=$((SCREEN_ROWS - 7)) last=$((${#lines[@]} - SCREEN_ROWS + 7))
    ((last > 0)) || last=0
    ((top <= last)) || top=$last
    ((top >= 0)) || top=0
    FRAME=()
    title "$name"
    for ((i = top; i < top + room && i < ${#lines[@]}; i++)); do out "  $(cut_to "${lines[i]}" $((SCREEN_COLUMNS - 4)))"; done
    out
    if ((last)); then out "  $(style dim "up, down  scroll     esc  back     $((top + 1))-$((i)) of ${#lines[@]}")"
    else out "  $(style dim "esc  back")"; fi
    frame_draw
    read_key
    case $KEY in
      up | k) top=$((top - 1)) ;;
      down | j) top=$((top + 1)) ;;
      page-up) top=$((top - room)) ;;
      page-down | space) top=$((top + room)) ;;
      home) top=0 ;;
      end) top=$last ;;
      esc | enter | q | ctrl+c) return 0 ;;
    esac
  done
}
