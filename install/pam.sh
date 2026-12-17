# shellcheck shell=bash
# PAM and the keyring lines, shared by install.sh and install/greeter.sh. Sourced: the
# caller gives say, warn, act and SYSROOT.

# where the PAM files are. NAGI_PAM_DIR (tests only): a stand-in folder, written without
# sudo. A caller may set PAM_DIR and PAM_READ_DIR itself (greeter.sh with NAGI_ROOT).
PAM_DIR=${PAM_DIR:-${NAGI_PAM_DIR:-/etc/pam.d}}
PAM_READ_DIR=${PAM_READ_DIR:-${NAGI_PAM_DIR:-$SYSROOT/etc/pam.d}}
PAM_STAMP=$(date +%Y%m%d-%H%M%S)

# already root, or a stand-in folder: no sudo
as_pam_root() { if [[ -n ${NAGI_PAM_DIR:-}${PAM_NO_SUDO:-} ]] || ((EUID == 0)); then act "$@"; else act sudo "$@"; fi; }

# pam_missing <service> <lines>: the lines that aren't in the service's file, matched whole
pam_missing() {
  local line
  while IFS= read -r line; do
    grep -qxF -- "$line" "$PAM_READ_DIR/$1" 2>/dev/null || printf '%s\n' "$line"
  done <<<"$2"
}

# pam_append show|run <service> <lines>: append to a PAM service the lines it doesn't have.
# Nothing to add: nothing is touched. Otherwise the file is copied to
# <file>.nagi-bak-<date> first, and the command that undoes it is printed.
pam_append() {
  local mode=$1 file=$PAM_DIR/$2 missing backup
  missing=$(pam_missing "$2" "$3")
  [[ -n $missing ]] || { say "  $file already has the lines: nothing to do"; return 0; }
  backup=$file.nagi-bak-$PAM_STAMP
  if [[ $mode == show ]]; then
    say "  sudo cp -n $file $backup"
    say "  append to $file:"
    local line
    while IFS= read -r line; do say "    $line"; done <<<"$missing"
    say "  to undo: sudo cp $backup $file"
    return 0
  fi
  [[ -f $file ]] || { warn "no $file"; return 1; }
  as_pam_root cp -n "$file" "$backup" || return 1
  # a file without a final newline would glue our first line to its last one
  [[ -z $(tail -c1 "$file") ]] || missing=$'\n'$missing
  printf '%s\n' "$missing" | as_pam_root tee -a "$file" || return 1
  say "to undo: sudo cp $backup $file"
}

# the PAM service of how you log in: greetd's when greetd is there, else the TTY's
login_pam() { [[ -f $PAM_READ_DIR/greetd ]] && echo greetd || echo login; }

KEYRING_LINES='auth       optional     pam_gnome_keyring.so
session    optional     pam_gnome_keyring.so auto_start'

# at the end of the file is right: PAM runs each type in its own order, and "optional"
# can't lock a login out
step_keyring() { pam_append "$1" "$(login_pam)" "$KEYRING_LINES"; }
