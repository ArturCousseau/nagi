# shellcheck shell=bash
# WHERE THIS NAGI COMES FROM
# ──────────────────────────
# A clone (git knows the commit) or a release package (no .git: the COMMIT file, which git archive
# fills in; in a clone it holds only the placeholder). Sourced by bin/nagi, bin/nagi-update and
# install/greeter.sh; every function takes Nagi's folder.

# only a .git of the folder itself (a file in a worktree): git alone would also take a repo
# somewhere above it, which isn't Nagi's
nagi_is_clone() { [[ -e $1/.git ]] && command -v git >/dev/null; }

nagi_git() { # nagi_git <folder> <git arguments…>
  local dir=$1
  shift
  env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE git -C "$dir" --no-optional-locks "$@"
}

# nagi_commit <folder> [--short]: the commit; nothing and exit 1 when unknown
nagi_commit() {
  local sha=""
  if nagi_is_clone "$1"; then
    nagi_git "$1" rev-parse ${2:+--short} --verify --quiet HEAD 2>/dev/null
    return
  fi
  read -r sha 2>/dev/null <"$1/COMMIT" || true
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || return 1
  if [[ -n ${2:-} ]]; then echo "${sha:0:7}"; else echo "$sha"; fi
}

# nagi_dirty <folder> [<path>…]: a clone with uncommitted changes (in those paths)
nagi_dirty() {
  local dir=$1
  shift
  nagi_is_clone "$dir" && [[ -n $(nagi_git "$dir" status --porcelain -- "$@" 2>/dev/null) ]]
}

# nagi_full_clone <folder>: a clone with the development files, not a package
nagi_full_clone() { [[ -e $1/.git && -d $1/dev && -d $1/tests ]]; }
