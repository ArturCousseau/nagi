# The prompt of Nagi's zsh, for Powerlevel10k: two lines with a frame, the folder in red on the left; git,
# an error, how long it took on the right. A ~/.p10k.zsh of yours is used in its place (nagi.zsh), and
# `p10k configure` writes that one, never this file.
#
# From config/p10k-lean.zsh of https://github.com/romkatv/powerlevel10k, as its wizard writes it, cut
# down to what this prompt uses. Its license:
#
# Copyright (c) 2009-2014 Robby Russell and contributors (see https://github.com/robbyrussell/oh-my-zsh/contributors)
# Copyright (c) 2014-2017 Ben Hilburn <bhilburn@gmail.com>
# Copyright (c) 2019 Roman Perepelitsa <roman.perepelitsa@gmail.com> and contributors (see https://github.com/romkatv/powerlevel10k/contributors)
#
# MIT LICENSE
#
# Permission is hereby granted, free of charge, to any person obtaining a copy of
# this software and associated documentation files (the "Software"), to deal in
# the Software without restriction, including without limitation the rights to
# use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
# the Software, and to permit persons to whom the Software is furnished to do so,
# subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
# FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
# COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
# IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
# CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

'builtin' 'local' '-a' 'nagi_prompt_opts'
[[ ! -o 'aliases'         ]] || nagi_prompt_opts+=('aliases')
[[ ! -o 'sh_glob'         ]] || nagi_prompt_opts+=('sh_glob')
[[ ! -o 'no_brace_expand' ]] || nagi_prompt_opts+=('no_brace_expand')
'builtin' 'setopt' 'no_aliases' 'no_sh_glob' 'brace_expand'

() {
  emulate -L zsh -o extended_glob

  # The Linux console and a locale without UTF-8 have no icons, arrows or round corners
  zmodload zsh/langinfo 2>/dev/null
  local -i plain=0
  [[ $TERM == linux || ${(L)langinfo[CODESET]} != utf(-|)8 ]] && plain=1

  typeset -g POWERLEVEL9K_LEFT_PROMPT_ELEMENTS=(dir newline)
  typeset -g POWERLEVEL9K_RIGHT_PROMPT_ELEMENTS=(
    vcs                     # git
    status                  # what the last command failed with
    command_execution_time  # how long it took, from 3 s
    background_jobs         # a job in the background
    virtualenv              # the Python environment
    context                 # user@host: only over SSH and as root
    newline
  )

  # ── the frame ──
  local line=╭─ last=╰─ gap=· bad=✘
  (( plain )) && line=,- last="'-" gap=. bad=x
  typeset -g POWERLEVEL9K_MULTILINE_FIRST_PROMPT_PREFIX="%238F$line"
  typeset -g POWERLEVEL9K_MULTILINE_LAST_PROMPT_PREFIX="%238F$last"
  typeset -g POWERLEVEL9K_MULTILINE_{FIRST,NEWLINE,LAST}_PROMPT_SUFFIX=
  typeset -g POWERLEVEL9K_MULTILINE_FIRST_PROMPT_GAP_CHAR=$gap
  typeset -g POWERLEVEL9K_MULTILINE_FIRST_PROMPT_GAP_FOREGROUND=238
  typeset -g POWERLEVEL9K_LEFT_PROMPT_FIRST_SEGMENT_START_SYMBOL=' '
  typeset -g POWERLEVEL9K_LEFT_PROMPT_LAST_SEGMENT_END_SYMBOL=' '
  typeset -g POWERLEVEL9K_RIGHT_PROMPT_FIRST_SEGMENT_START_SYMBOL=' '
  typeset -g POWERLEVEL9K_RIGHT_PROMPT_LAST_SEGMENT_END_SYMBOL=
  typeset -g POWERLEVEL9K_EMPTY_LINE_LEFT_PROMPT_FIRST_SEGMENT_END_SYMBOL='%{%}'
  typeset -g POWERLEVEL9K_EMPTY_LINE_RIGHT_PROMPT_FIRST_SEGMENT_START_SYMBOL='%{%}'
  typeset -g POWERLEVEL9K_PROMPT_ADD_NEWLINE=true

  # ── no backgrounds, one space between two segments ──
  typeset -g POWERLEVEL9K_MODE=${${plain:#0}:+ascii}
  : ${POWERLEVEL9K_MODE:=nerdfont-v3}
  typeset -g POWERLEVEL9K_ICON_PADDING=none
  typeset -g POWERLEVEL9K_ICON_BEFORE_CONTENT=true
  typeset -g POWERLEVEL9K_BACKGROUND=
  typeset -g POWERLEVEL9K_{LEFT,RIGHT}_{LEFT,RIGHT}_WHITESPACE=
  typeset -g POWERLEVEL9K_{LEFT,RIGHT}_SUBSEGMENT_SEPARATOR=' '
  typeset -g POWERLEVEL9K_{LEFT,RIGHT}_SEGMENT_SEPARATOR=

  # ── the folder: only its name ──
  typeset -g POWERLEVEL9K_DIR_FOREGROUND='#B14242'
  typeset -g POWERLEVEL9K_SHORTEN_STRATEGY=truncate_to_last
  typeset -g POWERLEVEL9K_SHORTEN_DIR_LENGTH=1
  typeset -g POWERLEVEL9K_DIR_SHOW_WRITABLE=v3

  # ── git ──
  typeset -g POWERLEVEL9K_VCS_BRANCH_ICON=
  # (g::), when it runs: $'…' is an error in a locale that lacks the character
  (( plain )) || POWERLEVEL9K_VCS_BRANCH_ICON=${(g::):-'\uF126 '}
  typeset -g POWERLEVEL9K_VCS_BACKENDS=(git)
  typeset -g POWERLEVEL9K_VCS_DISABLED_WORKDIR_PATTERN='~'
  typeset -g POWERLEVEL9K_VCS_DISABLE_GITSTATUS_FORMATTING=true
  typeset -g POWERLEVEL9K_VCS_CONTENT_EXPANSION='${$((nagi_git_formatter(1)))+${nagi_git_format}}'
  typeset -g POWERLEVEL9K_VCS_LOADING_CONTENT_EXPANSION='${$((nagi_git_formatter(0)))+${nagi_git_format}}'
  typeset -g POWERLEVEL9K_VCS_{STAGED,UNSTAGED,UNTRACKED,CONFLICTED,COMMITS_AHEAD,COMMITS_BEHIND}_MAX_NUM=-1
  typeset -g POWERLEVEL9K_VCS_MAX_INDEX_SIZE_DIRTY=-1
  typeset -g POWERLEVEL9K_VCS_VISUAL_IDENTIFIER_COLOR=76
  typeset -g POWERLEVEL9K_VCS_LOADING_VISUAL_IDENTIFIER_COLOR=244
  typeset -g POWERLEVEL9K_VCS_{CLEAN,UNTRACKED}_FOREGROUND=76
  typeset -g POWERLEVEL9K_VCS_MODIFIED_FOREGROUND=178

  # main ⇣1⇡2 *3 merge ~4 +5 !6 ?7: behind and ahead, stashes, what is going on, conflicts, staged,
  # changed, untracked. In grey while git is being asked
  typeset -gi nagi_git_plain=plain
  function nagi_git_formatter() {
    emulate -L zsh
    if [[ -n $P9K_CONTENT ]]; then
      typeset -g nagi_git_format=$P9K_CONTENT
      return
    fi
    local meta=%f clean=%76F modified=%178F untracked=%39F conflicted=%196F
    (( $1 )) || { meta=%244F clean=%244F modified=%244F untracked=%244F conflicted=%244F }
    local behind=⇣ ahead=⇡ from=⇠ to=⇢ dots=… unknown=─
    (( nagi_git_plain )) && behind='<' ahead='>' from='<-' to='->' dots=.. unknown=-

    local res where
    if [[ -n $VCS_STATUS_LOCAL_BRANCH ]]; then
      where=${(V)VCS_STATUS_LOCAL_BRANCH}
      (( $#where > 32 )) && where[13,-13]=$dots
      res+="${clean}${POWERLEVEL9K_VCS_BRANCH_ICON}${where//\%/%%}"
    elif [[ -n $VCS_STATUS_TAG ]]; then
      where=${(V)VCS_STATUS_TAG}
      (( $#where > 32 )) && where[13,-13]=$dots
      res+="${meta}#${clean}${where//\%/%%}"
    else
      res+="${meta}@${clean}${VCS_STATUS_COMMIT[1,8]}"
    fi
    [[ -n ${VCS_STATUS_REMOTE_BRANCH:#$VCS_STATUS_LOCAL_BRANCH} ]] &&
      res+="${meta}:${clean}${${(V)VCS_STATUS_REMOTE_BRANCH}//\%/%%}"
    [[ $VCS_STATUS_COMMIT_SUMMARY == (|*[^[:alnum:]])(wip|WIP)(|[^[:alnum:]]*) ]] && res+=" ${modified}wip"

    local both
    (( VCS_STATUS_COMMITS_BEHIND )) && both+=$behind$VCS_STATUS_COMMITS_BEHIND
    (( VCS_STATUS_COMMITS_AHEAD )) && both+=$ahead$VCS_STATUS_COMMITS_AHEAD
    [[ -n $both ]] && res+=" ${clean}$both"
    both=
    (( VCS_STATUS_PUSH_COMMITS_BEHIND )) && both+=$from$VCS_STATUS_PUSH_COMMITS_BEHIND
    (( VCS_STATUS_PUSH_COMMITS_AHEAD )) && both+=$to$VCS_STATUS_PUSH_COMMITS_AHEAD
    [[ -n $both ]] && res+=" ${clean}$both"
    (( VCS_STATUS_STASHES )) && res+=" ${clean}*$VCS_STATUS_STASHES"
    [[ -n $VCS_STATUS_ACTION ]] && res+=" ${conflicted}${VCS_STATUS_ACTION//\%/%%}"
    (( VCS_STATUS_NUM_CONFLICTED )) && res+=" ${conflicted}~$VCS_STATUS_NUM_CONFLICTED"
    (( VCS_STATUS_NUM_STAGED )) && res+=" ${modified}+$VCS_STATUS_NUM_STAGED"
    (( VCS_STATUS_NUM_UNSTAGED )) && res+=" ${modified}!$VCS_STATUS_NUM_UNSTAGED"
    (( VCS_STATUS_NUM_UNTRACKED )) && res+=" ${untracked}?$VCS_STATUS_NUM_UNTRACKED"
    # too many files to look at them all
    (( VCS_STATUS_HAS_UNSTAGED == -1 )) && res+=" ${modified}$unknown"
    typeset -g nagi_git_format=$res
  }
  functions -M nagi_git_formatter 2>/dev/null

  # ── an error, by its number or its signal; nothing when all went well ──
  typeset -g POWERLEVEL9K_STATUS_EXTENDED_STATES=true
  typeset -g POWERLEVEL9K_STATUS_OK=false
  typeset -g POWERLEVEL9K_STATUS_OK_PIPE=false
  typeset -g POWERLEVEL9K_STATUS_ERROR{,_SIGNAL,_PIPE}=true
  typeset -g POWERLEVEL9K_STATUS_ERROR{,_SIGNAL,_PIPE}_FOREGROUND=160
  typeset -g POWERLEVEL9K_STATUS_ERROR{,_SIGNAL,_PIPE}_VISUAL_IDENTIFIER_EXPANSION=$bad
  typeset -g POWERLEVEL9K_STATUS_VERBOSE_SIGNAME=false

  # ── how long it took ──
  typeset -g POWERLEVEL9K_COMMAND_EXECUTION_TIME_THRESHOLD=3
  typeset -g POWERLEVEL9K_COMMAND_EXECUTION_TIME_PRECISION=0
  typeset -g POWERLEVEL9K_COMMAND_EXECUTION_TIME_FOREGROUND=101
  typeset -g POWERLEVEL9K_COMMAND_EXECUTION_TIME_FORMAT='d h m s'

  # ── the rest ──
  typeset -g POWERLEVEL9K_BACKGROUND_JOBS_VERBOSE=false
  typeset -g POWERLEVEL9K_BACKGROUND_JOBS_FOREGROUND=70
  typeset -g POWERLEVEL9K_VIRTUALENV_FOREGROUND=37
  typeset -g POWERLEVEL9K_VIRTUALENV_SHOW_PYTHON_VERSION=false
  typeset -g POWERLEVEL9K_VIRTUALENV_{LEFT,RIGHT}_DELIMITER=
  typeset -g POWERLEVEL9K_CONTEXT_FOREGROUND=180
  typeset -g POWERLEVEL9K_CONTEXT_ROOT_FOREGROUND=178
  typeset -g POWERLEVEL9K_CONTEXT_TEMPLATE='%n@%m'
  typeset -g POWERLEVEL9K_CONTEXT_ROOT_TEMPLATE='%B%n@%m'
  typeset -g POWERLEVEL9K_CONTEXT_{DEFAULT,SUDO}_{CONTENT,VISUAL_IDENTIFIER}_EXPANSION=

  typeset -g POWERLEVEL9K_TRANSIENT_PROMPT=off
  typeset -g POWERLEVEL9K_INSTANT_PROMPT=off
  typeset -g POWERLEVEL9K_DISABLE_HOT_RELOAD=true

  (( ! $+functions[p10k] )) || p10k reload
}

(( ${#nagi_prompt_opts} )) && setopt ${nagi_prompt_opts[@]}
'builtin' 'unset' 'nagi_prompt_opts'
