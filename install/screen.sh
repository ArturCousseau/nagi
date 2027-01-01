# shellcheck shell=bash
# Nagi's screens in bash: the logo, a page with buttons, a text to scroll. Two places use them:
#   install.sh          on the Linux console, 80 x 25, on a new system (no node, fzf or gum yet)
#   bin/nagi-ui.sh      nagi update, install and remove, in the person's own terminal
# Node's are bin/nagi-look.mjs and bin/nagi-steps.mjs. docs/agents/branding.md, "In the terminal".
#
# A page, from the top: the logo, a short sentence (HEAD), what there is to know (BODY), the choice and its
# keys (FOOT), everything from the same column. The logo never takes the place of the rest: when it all
# doesn't fit, one short line stands for it, then the blank lines go, then the body scrolls.
#
# What install.sh draws has only characters the console's font has: ASCII, "·", and █ ▀ ▄ ■, for which
# screen_glyphs looks. Red is the i's dot, what is active, and what failed: nothing else. NO_COLOR: no
# styles, and ">" marks the active button.

SCREEN=0         # 1: a terminal to draw on
SCREEN_ROWS=25
SCREEN_COLUMNS=80
SCREEN_STTY=""
SCREEN_PALETTE=0 # 1: the console's 16 colors are Nagi's now
# the column everything starts at; "": the middle of the screen, for a page PAGE_WIDE columns wide
SCREEN_MARGIN=""
PAGE_WIDE=60
MARGIN=2

# of the font: the active one's mark, a block of the bar. HAS_LOGO: it has the logo's blocks
MARK="■" BLOCK="■" HAS_LOGO=1
# how the keys are called
KEY_SIDES="left/right" KEY_UPDOWN="up/down"
# what stands for the logo when there is no room for it
SHORT_TITLE="Nagi"

LOGO=()
mapfile -t LOGO 2>/dev/null <"${BASH_SOURCE[0]%/*}/../branding/logo.txt" || true
LOGO_WIDE=40
LOGO_DOT=2       # its first lines, all red: the dot of the i

screen_size() {
  local r c
  read -r r c < <(stty size 2>/dev/null) || true
  ((${r:-0} < 1)) || SCREEN_ROWS=$r
  ((${c:-0} < 1)) || SCREEN_COLUMNS=$c
  MARGIN=$SCREEN_MARGIN
  if [[ -z $MARGIN ]]; then
    MARGIN=$(((SCREEN_COLUMNS - PAGE_WIDE) / 2))
    ((MARGIN >= 2)) || MARGIN=2
  fi
  return 0
}

# the columns a line may take
screen_wide() { local w=$((SCREEN_COLUMNS - MARGIN - 2)); ((w <= 76)) || w=76; ((w >= 10)) || w=10; echo "$w"; }

screen_open() {
  [[ -t 0 && -t 1 ]] || return 1
  SCREEN=1 SCREEN_STTY=$(stty -g)
  screen_size
}

# the font of the Linux console, when somebody chose one without some of these (the kernel's own has them all).
# Only asked there; no answer: the kernel's own
screen_glyphs() {
  local map file=$1
  [[ ${TERM:-} == linux ]] && command -v setfont >/dev/null || return 0
  setfont -ou "$file" </dev/null >/dev/null 2>&1 || return 0
  map=$(tr 'A-F' 'a-f' <"$file" 2>/dev/null || true)
  rm -f "$file"
  [[ $map == *[Uu]+0041* ]] || return 0
  [[ $map == *[Uu]+2588* && $map == *[Uu]+2580* && $map == *[Uu]+2584* ]] || HAS_LOGO=0
  if [[ $map != *[Uu]+25a0* ]]; then
    MARK=">"
    if [[ $map == *[Uu]+2588* ]]; then BLOCK="█"; else BLOCK="#"; fi
  fi
}

# Nagi's 16 colors, only on the Linux console (a terminal emulator keeps the person's). 5, which nothing
# here uses, is the gray of the bar's empty blocks. What was there is the kernel's default, or what setvtrgb made it
CONSOLE_COLORS=(16161e db4b4b 9ece6a e0af68 7aa2f7 3b4261 7dcfff c0caf5 828bb5 db4b4b 9ece6a e0af68 7aa2f7 bb9af7 7dcfff e1e6fa)
palette_on() {
  local i text=""
  ((SCREEN && !SCREEN_PALETTE)) && [[ ${TERM:-} == linux && -z ${NO_COLOR:-} ]] || return 0
  SCREEN_PALETTE=1
  for i in "${!CONSOLE_COLORS[@]}"; do text+=$'\e]P'$(printf '%X' "$i")${CONSOLE_COLORS[i]}; done
  printf '%s' "$text"
}
palette_off() {
  ((SCREEN_PALETTE)) || return 0
  SCREEN_PALETTE=0
  # cleared with the colors that come back: what is there keeps the old ones on some screens
  printf '\e]R\e[0m\e[H\e[2J'
}

# a page is about to be drawn: nothing of what was there stays
screen_clear() { palette_on; printf '\e[0m\e[H\e[2J'; }

# keys one at a time and not echoed. Ctrl+C is a key too, so no program under this is cut in half: no
# character raises a signal (-isig wouldn't do: each `read` of bash turns isig on again).
# ?7l: a line too long is cut, it never goes on in the next one
screen_keys() { ((!SCREEN)) || { stty -icanon -echo intr undef quit undef susp undef min 1 time 0; printf '\e[?25l\e[?7l'; }; }
# as the terminal was (a password, the end). Through /dev/tty: a signal can come while the input is another one's
screen_plain() { ((!SCREEN)) || { stty "$SCREEN_STTY" 2>/dev/null </dev/tty || stty "$SCREEN_STTY" 2>/dev/null || true; printf '\e[?7h\e[?25h'; }; }
# the same for good, its colors too. Safe to call again
screen_close() { screen_plain; palette_off; SCREEN=0; }

screen_color() { ((SCREEN)) && [[ -z ${NO_COLOR:-} ]]; }

# style <bold|dim|active|dot|button|plain-button|empty> <text>
style() {
  local code
  case $1 in
    bold) code=1 ;; dim) code=2 ;; active) code='1;31' ;; dot) code=31 ;;
    button) code='30;41' ;; plain-button) code=7 ;;
    empty) if ((SCREEN_PALETTE)); then code=35; else code=90; fi ;;
  esac
  if screen_color; then printf '\e[%sm%s\e[0m' "$code" "$2"; else printf '%s' "$2"; fi
}
# the same of a line of a body, whose text may have a mark in front: "\x01" dim, "\x02" bold, "\x03" red
styled() {
  case $1 in
    $'\x01'*) style dim "${1:1}" ;; $'\x02'*) style bold "${1:1}" ;; $'\x03'*) style active "${1:1}" ;;
    *) printf '%s' "$1" ;;
  esac
}

# only what every console font has
plain() { local t=${1//$'\t'/ }; t=${t//[^ -~·]/}; printf '%s' "$t"; }
# cut <text> <width>
cut_to() { if ((${#1} > $2)); then printf '%s..' "${1:0:$2-2}"; else printf '%s' "$1"; fi; }

# ------------------------------------------------------------------ a page

HEAD=() BODY=() FOOT=()
PAGE_CENTER=0    # 1: in the middle, both ways
PAGE_TOP=0       # the first line of the body, when it scrolls
PAGE_TEXT=0      # 1: a text to read, which scrolls with its blank lines
PAGE_FROM=0 PAGE_TO=0 PAGE_MAX=0
FRAME=()

page_new() { HEAD=() BODY=() FOOT=() PAGE_CENTER=0; }
head_line() { HEAD+=("${1:-}"); }
out() { BODY+=("${1:-}"); }
foot_line() { FOOT+=("${1:-}"); }

# wrapped <indent> <text> [head_line|foot_line]: words in lines; a mark in front (styled) counts for all of them.
# A word longer than a line is cut in pieces
wrapped() {
  local indent=$1 text=$2 to=${3:-out} mark="" line="" w width
  local -a words
  width=$(($(screen_wide) - indent))
  ((width >= 8)) || width=8
  case $text in $'\x01'* | $'\x02'* | $'\x03'*) mark=${text:0:1} text=${text:1} ;; esac
  printf -v indent '%*s' "$indent" ''
  read -ra words <<<"$text"
  for w in "${words[@]}"; do
    if [[ -n $line ]] && ((${#line} + ${#w} + 1 > width)); then
      "$to" "$indent$(styled "$mark$line")"
      line=""
    fi
    while ((${#w} > width)); do "$to" "$indent$(styled "$mark${w:0:width}")"; w=${w:width}; done
    line+=${line:+ }$w
  done
  [[ -z $line ]] || "$to" "$indent$(styled "$mark$line")"
}

# fitted <line>: as it is when there is room for it, else in lines under its own indent
fitted() {
  # (no subshell for a line that fits: a text has hundreds)
  local w=$((SCREEN_COLUMNS - MARGIN - 2)) spaces=${1%%[! ]*}
  ((w <= 76)) || w=76
  ((w >= 10)) || w=10
  if [[ $1 != *$'\e['* ]] && ((${#1} > w)); then wrapped ${#spaces} "$1"
  elif [[ $1 == [$'\x01\x02\x03']* ]]; then out "$(styled "$1")"
  else out "$1"
  fi
}

# row <label> <text> [columns of the label]: the label dimmed, the text beside it
row() {
  local at=${3:-12} first l
  local -a keep=("${BODY[@]}")
  BODY=()
  wrapped "$at" "$2"
  printf -v first "%-${at}s" "$1"
  [[ ${#BODY[@]} -gt 0 ]] || BODY=("")
  l=${BODY[0]:at}
  BODY[0]="$(style dim "$first")$l"
  BODY=("${keep[@]}" "${BODY[@]}")
}

logo_lines() {
  local i
  for i in "${!LOGO[@]}"; do
    if ((i < LOGO_DOT)); then printf '%*s%s\n' $((LOGO_WIDE - 4)) '' "$(style dot "${LOGO[i]:LOGO_WIDE-4}")"; else printf '%s\n' "${LOGO[i]}"; fi
  done
}
# logo_fits <lines of everything else>
logo_fits() { ((HAS_LOGO && ${#LOGO[@]} == 9 && SCREEN_COLUMNS >= MARGIN + LOGO_WIDE + 1 && $1 + ${#LOGO[@]} + 2 < SCREEN_ROWS)); }

# the array without its empty lines
no_blanks() {
  local -n list=$1
  local l
  local -a kept=()
  for l in "${list[@]}"; do [[ -z $l ]] || kept+=("$l"); done
  list=("${kept[@]}")
}

# HEAD, BODY and FOOT as one list of lines, FRAME, that this screen has room for
frame_make() {
  local room=$((SCREEN_ROWS - 1)) gap=1 shown l pad at len
  local -a top
  PAGE_MAX=0
  all_of() { echo $((${#top[@]} + ${#HEAD[@]} + (gap && ${#HEAD[@]}) + ${#BODY[@]} + (gap && ${#FOOT[@]}) + ${#FOOT[@]})); }
  if logo_fits $((${#HEAD[@]} + 1 + ${#BODY[@]} + 1 + ${#FOOT[@]})); then
    mapfile -t top < <(logo_lines)
    top=("" "${top[@]}" "")
  else
    top=("" "$(style bold "$SHORT_TITLE")" "")
    (($(all_of) <= room)) || top=("${top[@]:1}")
    (($(all_of) <= room)) || no_blanks FOOT
    (($(all_of) <= room)) || ((PAGE_TEXT)) || no_blanks BODY
    (($(all_of) <= room)) || { gap=0; no_blanks top; }
  fi
  at=$(all_of)
  PAGE_FROM=0 PAGE_TO=${#BODY[@]}
  if ((at > room)); then
    shown=$((${#BODY[@]} - at + room))
    # the buttons stay whatever happens, the keys' line doesn't
    while ((shown < 1 && ${#FOOT[@]} > 1)); do unset 'FOOT[-1]'; shown=$((shown + 1)); done
    while ((shown < 1 && ${#top[@]})); do unset 'top[-1]'; shown=$((shown + 1)); done
    ((shown >= 1)) || shown=1
    ((shown <= ${#BODY[@]})) || shown=${#BODY[@]}
    PAGE_MAX=$((${#BODY[@]} - shown))
    ((PAGE_TOP <= PAGE_MAX)) || PAGE_TOP=$PAGE_MAX
    ((PAGE_TOP >= 0)) || PAGE_TOP=0
    PAGE_FROM=$PAGE_TOP PAGE_TO=$((PAGE_TOP + shown))
  else PAGE_TOP=0
  fi
  FRAME=("${top[@]}" "${HEAD[@]}")
  ((!gap || !${#HEAD[@]})) || FRAME+=("")
  FRAME+=("${BODY[@]:PAGE_FROM:PAGE_TO-PAGE_FROM}")
  ((!gap || !${#FOOT[@]})) || FRAME+=("")
  FRAME+=("${FOOT[@]}")
  # the margin, and the middle of a screen that is larger than a page
  for at in "${!FRAME[@]}"; do
    l=${FRAME[at]}
    [[ -n $l ]] || continue
    pad=$MARGIN
    if ((PAGE_CENTER)); then
      len=$(visible "$l")
      # the logo's lines are of one width: together
      ((at == 0 || at >= ${#top[@]} || ${#top[@]} < 9)) || len=$LOGO_WIDE
      pad=$(((SCREEN_COLUMNS - len) / 2))
      ((pad >= 0)) || pad=0
    fi
    printf -v "FRAME[at]" '%*s%s' "$pad" '' "$l"
  done
  pad=0
  if ((PAGE_CENTER)); then pad=$(((room - ${#FRAME[@]}) / 2))
  elif [[ -z $SCREEN_MARGIN ]]; then pad=$(((SCREEN_ROWS - 25) / 2)); fi
  while ((pad-- > 0 && ${#FRAME[@]} < room)); do FRAME=("" "${FRAME[@]}"); done
}

# the length of a line without its styles
visible() {
  local t=$1 left=""
  while [[ $t == *$'\e['* ]]; do left+=${t%%$'\e['*}; t=${t#*$'\e['}; t=${t#*m}; done
  left+=$t
  echo ${#left}
}

# drawn at once over the last one (no blank in between). PAGE_FRESH=1: a question's first frame, so what was typed
# before it is dropped, right before it shows
PAGE_FRESH=0
frame_draw() {
  local l text=$'\e[H'
  frame_make
  for l in "${FRAME[@]:0:SCREEN_ROWS-1}"; do text+="$l"$'\e[K\n'; done
  if ((PAGE_FRESH)); then keys_drop; PAGE_FRESH=0; fi
  printf '%s\e[J' "$text"
}
# the same lines, once, where the cursor is: what stays in the terminal
frame_print() {
  local l
  # whole: here it can be scrolled
  local SCREEN_ROWS=$SCREEN_ROWS n=$((${#HEAD[@]} + ${#BODY[@]} + ${#FOOT[@]} + 2)) SCREEN_MARGIN=${SCREEN_MARGIN:-$MARGIN}
  if ! ((SCREEN)) || ! logo_fits "$n"; then
    local HAS_LOGO=0
    SCREEN_ROWS=$((n + 10))
    ((SCREEN)) || local PAGE_CENTER=0
  fi
  frame_make
  printf '%s\n' "${FRAME[@]}"
}

# ------------------------------------------------------------------ the keys

# KEY: up down left right enter esc tab space page-up page-down home end ctrl+c, or the character;
# "" after <seconds> without one. KEYS_GONE: 1 when there is nobody to type any more
KEY="" KEYS_GONE=0
# what was typed and not read yet: nobody had asked for it. Ctrl+C is the exception, it always cancels: KEYS_STOP
KEYS_STOP=0
keys_drop() {
  local c
  KEYS_STOP=0
  while IFS= read -rsN1 -t 0.01 c; do [[ $c != $'\x03' ]] || KEYS_STOP=1; done
}
read_key() {
  local c="" rest="" more status=0
  KEY=""
  IFS= read -rsN1 ${1:+-t "$1"} c || status=$?
  # the time can end with the key already read: it counts
  if ((status)) && [[ -z $c ]]; then ((status > 128)) || KEYS_GONE=1; return 0; fi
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

# wait_key: a key, or the terminal has another size (KEY is "")
wait_key() {
  local r=$SCREEN_ROWS c=$SCREEN_COLUMNS
  while :; do
    read_key 0.5
    screen_size
    [[ -z $KEY ]] && ((!KEYS_GONE && r == SCREEN_ROWS && c == SCREEN_COLUMNS)) || return 0
  done
}

# buttons_line <active> <name…>. BUTTONS_PLAIN=1: none of them red
BUTTONS_PLAIN=0
buttons_line() {
  local at=$1 i=0 b line=""
  shift
  for b in "$@"; do
    if ! screen_color; then if ((i == at)); then line+="> $b"; else line+="  $b"; fi
    elif ((i != at)); then line+="  $b  "
    elif ((BUTTONS_PLAIN)); then line+=$(style plain-button "  $b  ")
    else line+=$(style button "  $b  ")
    fi
    ((++i == $#)) || line+="  "
  done
  foot_line "$line"
}

# page_ask <draw function> <first> <name…>: that page with buttons under it, sets CHOICE to the name.
# Esc and Ctrl+C: CHOICE is "". The draw function fills HEAD and BODY, and FOOT with a question
CHOICE=""
PAGE_ESC=cancel  # what Esc does, as the keys' line says it
PAGE_YES_NO=0    # 1: y is the first button, n is Esc
page_ask() {
  local draw=$1 at=$2 n keys PAGE_FRESH=1
  shift 2
  n=$#
  PAGE_TOP=0 PAGE_MAX=0
  screen_keys
  screen_clear
  while :; do
    screen_size
    page_new
    "$draw"
    ((!${#FOOT[@]})) || foot_line
    buttons_line "$at" "$@"
    foot_line
    keys="$KEY_SIDES move · enter choose · esc $PAGE_ESC"
    foot_line "$(style dim "$keys")"
    frame_draw
    if ((PAGE_MAX)); then
      # a body that scrolls: the keys say so, with the place
      page_keys "$KEY_UPDOWN scroll ($((PAGE_FROM + 1))-$PAGE_TO of $((PAGE_MAX + PAGE_TO - PAGE_FROM))) · $keys"
    fi
    if ((KEYS_STOP)); then KEYS_STOP=0 CHOICE=""; return 0; fi
    wait_key
    case $KEY in
      up | k | down | j | page-up | page-down | home | end)
        if ((PAGE_MAX)); then page_scroll
        elif [[ $KEY == up || $KEY == k ]]; then at=$(((at + n - 1) % n))
        elif [[ $KEY == down || $KEY == j ]]; then at=$(((at + 1) % n))
        fi ;;
      left | h) at=$(((at + n - 1) % n)) ;;
      right | tab | l) at=$(((at + 1) % n)) ;;
      enter) CHOICE=${*:at+1:1}; return 0 ;;
      y | n) if ((PAGE_YES_NO)); then if [[ $KEY == y ]]; then CHOICE=$1; else CHOICE=""; fi; return 0; fi ;;
      esc | ctrl+c | q) CHOICE=""; return 0 ;;
    esac
    if ((KEYS_GONE)); then CHOICE=""; return 0; fi
  done
}
# another text in the last line of the page, where the keys are
page_keys() {
  local t
  t=$(cut_to "$1" $((SCREEN_COLUMNS - MARGIN - 1)))
  ((${#FRAME[@]} < SCREEN_ROWS)) && printf '\e[%d;1H%*s%s\e[K' "${#FRAME[@]}" "$MARGIN" '' "$(style dim "$t")" || true
}
page_scroll() {
  local shown=$((PAGE_TO - PAGE_FROM))
  case $KEY in
    up | k) PAGE_TOP=$((PAGE_TOP - 1)) ;;
    down | j) PAGE_TOP=$((PAGE_TOP + 1)) ;;
    page-up) PAGE_TOP=$((PAGE_TOP - shown)) ;;
    page-down | space) PAGE_TOP=$((PAGE_TOP + shown)) ;;
    home) PAGE_TOP=0 ;;
    end) PAGE_TOP=$PAGE_MAX ;;
  esac
}

# page_read <title> <line…>: a text to scroll, without the logo: it is all text. Esc or Enter goes back
page_read() {
  # the lines are worked out again only for another width
  local l at="" SCREEN_MARGIN=2 HAS_LOGO=0 PAGE_TEXT=1 SHORT_TITLE="$SHORT_TITLE  $1"
  shift
  local -a kept=()
  PAGE_TOP=0
  screen_keys
  screen_clear
  while :; do
    screen_size
    page_new
    if [[ $at != "$SCREEN_COLUMNS" ]]; then
      for l in "$@"; do fitted "$l"; done
      at=$SCREEN_COLUMNS kept=("${BODY[@]}")
    fi
    BODY=("${kept[@]}")
    foot_line "$(style dim "esc back")"
    frame_draw
    if ((PAGE_MAX)); then page_keys "$KEY_UPDOWN scroll · esc back     $((PAGE_FROM + 1))-$PAGE_TO of ${#BODY[@]}"; fi
    wait_key
    case $KEY in
      up | k | down | j | page-up | page-down | space | home | end) page_scroll ;;
      esc | enter | q | ctrl+c) break ;;
    esac
    ((!KEYS_GONE)) || break
  done
  PAGE_TOP=0
}
