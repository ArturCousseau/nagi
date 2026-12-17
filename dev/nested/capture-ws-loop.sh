#!/bin/bash
# 43a: "a capture shows another workspace". In the nested session only: one solid-colour foot per
# workspace 2..5, then <n> rounds of: switch to another of them, wait, capture, check the colour of
# the file and of the (nested) clipboard. Prints one line per round and "bad=<k> of <n>".
#   capture-ws-loop.sh setup [static|redraw]        the terminals (redraw: they keep drawing)
#   capture-ws-loop.sh run <n> [modes] [delays]     modes: region,screen,window,frozen
#                                                   delays: ms after the switch, e.g. 0,50,100,300
# RX: the region's x (a second output on the right: its x + 560). Wrong images are kept in
# $CAPTURE_LOOP_KEEP (default: none kept). Captures go to the nested captures folder.
set -u
here=$(cd "$(dirname "$0")/../.." && pwd)
D=$here/dev/bin/nagi-dev
R() { "$D" nested run "$@"; }
declare -A col=([2]=2040c0 [3]=20c040 [4]=c0a020 [5]=a020c0)
CAP=${XDG_RUNTIME_DIR:?}/nagi-dev/nested/captures

case ${1:-} in
setup)
  for ws in 2 3 4 5; do
    R hyprctl dispatch "hl.dsp.focus({ workspace = \"$ws\" })" >/dev/null; sleep 0.4
    c=${col[$ws]}
    if [[ ${2:-static} == redraw ]]; then cmd=(sh -c 'while :; do printf x; sleep 0.03; done'); else cmd=(sleep 1d); fi
    R setsid -f foot -T "solid-$ws" -o colors-dark.background=$c -o colors-dark.foreground=$c \
      -o "colors-dark.cursor=$c $c" "${cmd[@]}" >/dev/null 2>&1
    for _ in $(seq 40); do R hyprctl -j clients | jq -e --arg t "solid-$ws" 'any(.[]; .title == $t)' >/dev/null && break; sleep 0.1; done
  done ;;
run)
  n=${2:?rounds}; IFS=, read -ra modes <<<"${3:-region,screen,window,frozen}"; IFS=, read -ra delays <<<"${4:-0,50,100,200,300,500}"
  g="${RX:-560},330 160x100"
  mkdir -p "$CAP"; rm -f "$CAP"/*.png
  cur=$(R hyprctl -j activeworkspace | jq .id); bad=0
  for ((i = 1; i <= n; i++)); do
    ws=$cur; while [[ $ws == "$cur" ]]; do ws=$((2 + RANDOM % 4)); done
    m=${modes[RANDOM % ${#modes[@]}]}; d=${delays[RANDOM % ${#delays[@]}]}
    R hyprctl dispatch "hl.dsp.focus({ workspace = \"$ws\" })" >/dev/null
    sleep "$(printf '%d.%03d' $((d / 1000)) $((d % 1000)))"
    case $m in
      region) R nagi capture region --geometry "$g" >/dev/null 2>&1; px=80,50 ;;
      screen) R nagi capture screen >/dev/null 2>&1; px=640,380 ;;
      window) R nagi capture window >/dev/null 2>&1; px=600,300 ;;
      frozen)
        fd=$(R nagi capture _freeze 2>/dev/null | jq -r .dir 2>/dev/null)
        R nagi capture region --geometry "$g" --frozen "$fd" >/dev/null 2>&1; px=80,50 ;;
    esac
    for _ in $(seq 120); do compgen -G "$CAP/*.png" >/dev/null && break; sleep 0.05; done
    file=$(ls -t "$CAP"/*.png 2>/dev/null | head -1)
    got="" clip=""
    [[ -n $file ]] && got=$(magick "$file" -format "%[hex:p{$px}]" info: </dev/null 2>/dev/null | cut -c1-6 | tr A-F a-f)
    clip=$(R sh -c 'wl-paste -t image/png 2>/dev/null' | magick png:- -format "%[hex:p{$px}]" info: 2>/dev/null | cut -c1-6 | tr A-F a-f)
    want=${col[$ws]} ok=ok
    if [[ -z $got ]]; then ok=NOFILE
    elif [[ $got != "$want" || $clip != "$want" ]]; then
      ok=BAD; bad=$((bad + 1))
      [[ -n ${CAPTURE_LOOP_KEEP:-} ]] && cp -- "$file" "$CAPTURE_LOOP_KEEP/bad-$i-$m.png"
    fi
    echo "$i ws=$ws mode=$m delay=$d want=$want file=$got clip=$clip $ok"
    cur=$ws; sleep 0.5; rm -f "$CAP"/*.png
  done
  echo "bad=$bad of $n" ;;
*) sed -n 2,9p "$0"; exit 2 ;;
esac
