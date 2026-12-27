#!/usr/bin/env bash
# Nagi, from a new CachyOS with no desktop, in one command:
#
#   curl -fsSL https://raw.githubusercontent.com/ArturCousseau/nagi/main/boot.sh | bash
#
# It downloads Nagi to ~/.local/share/nagi/app and runs its install.sh, which shows what it found and
# what it will do, and asks before it changes anything. Run it again to get the current version and go
# on. The version before stays in app.previous. Nothing else in ~/.local/share/nagi is touched.
#
# NAGI_REF=<branch, tag or commit>: that one instead of main.
# Arguments go to install.sh: … | bash -s -- --dry-run
# Tests only: NAGI_BOOT_URL (the package's address), NAGI_SYSROOT.
#
# Everything is in functions, and the last line calls them: a download cut in the middle runs nothing.

set -euo pipefail

NAGI_NEW=""

boot_die() { printf '\n  %s\n' "$@" >&2; echo >&2; exit 1; }

# the Nagi this user's session runs from, "" for none
boot_current() {
  local link=$HOME/.local/bin/nagi main=${XDG_CONFIG_HOME:-$HOME/.config}/hypr/hyprland.lua file=""
  if [[ -f $main ]]; then
    file=$(sed -nE 's/^[[:space:]]*dofile\("(.*)\/default\/hypr\/hyprland\.lua"\).*/\1/p' "$main" | head -n1)
  fi
  if [[ -z $file && -L $link ]]; then
    file=$(readlink -f "$link" || true)
    file=${file%/bin/nagi}
  fi
  printf '%s' "$file"
}

boot_clean() { [[ -z $NAGI_NEW ]] || rm -rf "$NAGI_NEW"; }

boot_nagi() {
  local sys=${NAGI_SYSROOT:-} ref=${NAGI_REF:-main} base=${XDG_DATA_HOME:-$HOME/.local/share}/nagi app url current id t code=0

  ((EUID != 0)) || boot_die "Run this as your user, not as root: it asks for your password when it needs it."
  id=$(sed -n 's/^ID=//p' "$sys/etc/os-release" 2>/dev/null | tr -d '"' | head -n1 || true)
  [[ $id == cachyos && $(uname -m) == x86_64 ]] || boot_die "Nagi installs only on CachyOS (x86_64) for now."
  for t in curl tar gzip; do
    command -v "$t" >/dev/null || boot_die "$t is missing: sudo pacman -S --needed $t"
  done
  [[ $ref =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ && $ref != *..* ]] || boot_die "NAGI_REF is not a branch, a tag or a commit: $ref"

  app=$base/app
  current=${NAGI_PATH:-$(boot_current)}
  for t in "$current" "$app"; do
    [[ -n $t && -e $t/.git ]] || continue
    boot_die "Nagi runs here from a clone, $t, and that stays as it is." "To update it: git pull there, then ./install.sh"
  done

  url=${NAGI_BOOT_URL:-https://github.com/ArturCousseau/nagi/archive/$ref.tar.gz}
  mkdir -p "$base"
  trap boot_clean EXIT
  trap 'exit 130' INT TERM HUP
  NAGI_NEW=$(mktemp -d "$base/app.new.XXXXXX")
  echo
  echo "  Downloading Nagi ($ref)..."
  curl -fsSL --retry 2 --connect-timeout 15 -o "$NAGI_NEW/nagi.tar.gz" "$url" || code=$?
  case $code in
    0) ;;
    22) boot_die "There is no Nagi at $url" "Is NAGI_REF right?" ;;
    18 | 28 | 55 | 56 | 92) boot_die "The download stopped in the middle. Nothing was changed: run the same command again." ;;
    *) boot_die "No connection to download Nagi from. Nothing was changed." "For Wi-Fi: nmtui. Then run the same command again." ;;
  esac
  mkdir "$NAGI_NEW/app"
  # whole, or not at all: the archive's own sums, then the files that everything starts from
  if ! gzip -t "$NAGI_NEW/nagi.tar.gz" 2>/dev/null \
    || ! tar -xzf "$NAGI_NEW/nagi.tar.gz" -C "$NAGI_NEW/app" --strip-components=1 --no-same-owner 2>/dev/null \
    || [[ ! -x $NAGI_NEW/app/install.sh || ! -x $NAGI_NEW/app/bin/nagi || ! -s $NAGI_NEW/app/VERSION ]]; then
    boot_die "What was downloaded is not whole. Nothing was changed: run the same command again."
  fi

  if [[ -d $app ]] && cmp -s "$app/COMMIT" "$NAGI_NEW/app/COMMIT" && diff -rq "$app" "$NAGI_NEW/app" >/dev/null 2>&1; then
    echo "  It is the version already here."
  else
    if [[ -e $app || -L $app ]]; then
      rm -rf "$base/app.previous"
      mv -T "$app" "$base/app.previous"
    fi
    if ! mv -T "$NAGI_NEW/app" "$app"; then
      [[ ! -e $base/app.previous ]] || mv -T "$base/app.previous" "$app"
      boot_die "Could not write to $base. Nothing was changed."
    fi
  fi
  boot_clean
  NAGI_NEW=""

  # the input is the pipe this script came through: the keyboard is the terminal's
  if { : </dev/tty; } 2>/dev/null; then exec bash "$app/install.sh" "$@" </dev/tty; fi
  exec bash "$app/install.sh" "$@" </dev/null
}

boot_nagi "$@"
