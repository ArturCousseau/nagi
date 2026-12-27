# Nagi's zsh: history, completion, the keys, the prompt, suggestions as you type, colored commands. Nothing
# else: no aliases, no framework. ~/.zshrc loads it (`nagi login-shell setup`), and what you write there
# below that line is yours and comes after this. docs/agents/system.md, "nagi login-shell".
#
# Everything that comes from a package is loaded only when it is there: without it the shell still opens,
# plainer, and says nothing.

[[ -o interactive ]] || return 0

# `nagi` itself, in a text login and over SSH too
typeset -U path
[[ -d $HOME/.local/bin ]] && path=($HOME/.local/bin $path)

# ── history: shared by every open terminal ──
HISTFILE=${ZDOTDIR:-$HOME}/.zsh_history
HISTSIZE=50000
SAVEHIST=50000
setopt share_history hist_ignore_all_dups hist_ignore_space hist_reduce_blanks

# a comment in a pasted command is a comment
setopt interactive_comments

# ── completion: Tab, then the arrows; small letters find capitals ──
() {
  local cache=${XDG_CACHE_HOME:-$HOME/.cache}/zsh
  [[ -d $cache ]] || mkdir -p -- $cache 2>/dev/null
  autoload -Uz compinit
  # -i: a folder others can write to is left out, without a question
  compinit -i -d $cache/zcompdump-$ZSH_VERSION
  zstyle ':completion:*' menu select
  zstyle ':completion:*' matcher-list '' 'm:{a-z}={A-Z}'
  zstyle ':completion:*' list-colors ''
}

# ── the keys: Home, End, Delete, Ctrl+arrows, in every terminal and in a text login ──
bindkey -e
() {
  local key
  zmodload zsh/terminfo 2>/dev/null
  for key in "$terminfo[khome]" '^[[H' '^[OH' '^[[1~'; do [[ -z $key ]] || bindkey -- "$key" beginning-of-line; done
  for key in "$terminfo[kend]" '^[[F' '^[OF' '^[[4~'; do [[ -z $key ]] || bindkey -- "$key" end-of-line; done
  for key in "$terminfo[kdch1]" '^[[3~'; do [[ -z $key ]] || bindkey -- "$key" delete-char; done
  bindkey '^[[1;5D' backward-word '^[[1;5C' forward-word
}
# Ctrl+arrows stop at each folder of a path
WORDCHARS=${WORDCHARS//\/}

# ── the prompt: Powerlevel10k with your ~/.p10k.zsh, else with Nagi's (prompt.zsh) ──
if [[ $TERM != dumb && -r /usr/share/zsh-theme-powerlevel10k/powerlevel10k.zsh-theme ]]; then
  # its questions never open by themselves: `p10k configure` does it
  typeset -g POWERLEVEL9K_DISABLE_CONFIGURATION_WIZARD=true
  source /usr/share/zsh-theme-powerlevel10k/powerlevel10k.zsh-theme
  if [[ -r ${ZDOTDIR:-$HOME}/.p10k.zsh ]]; then
    source ${ZDOTDIR:-$HOME}/.p10k.zsh
  else
    source ${${(%):-%x}:A:h}/prompt.zsh
  fi
else
  PROMPT='%F{red}%1~%f %# '
fi

# ── suggestions, from the history: → or End takes one ──
[[ -r /usr/share/zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh ]] &&
  source /usr/share/zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh

# ── the colors: the last one, it looks at every widget before it ──
[[ -r /usr/share/zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh ]] &&
  source /usr/share/zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh

# the last test failing is no error of the first prompt
true
