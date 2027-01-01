#!/usr/bin/env bash
# Nagi, from a new CachyOS with no desktop, in one command:
#
#   curl -fsSL https://raw.githubusercontent.com/ArturCousseau/nagi/main/boot.sh | bash
#
# It downloads Nagi's newest release (main while there is none) to ~/.local/share/nagi/app and runs its
# install.sh, which shows what it found and what it will do, and asks before it changes anything. Run it
# again to get the newest release and go on. The version before stays in app.previous. Nothing else in ~/.local/share/nagi is touched.
#
# NAGI_REF=<branch, tag or commit>: that one instead, e.g. main: … | NAGI_REF=main bash
# Arguments go to install.sh: … | bash -s -- --dry-run
# Tests only: NAGI_BOOT_URL (the package's address), NAGI_GITHUB (the repository's), NAGI_SYSROOT.
#
# Everything is in functions, and the last line calls them: a download cut in the middle runs nothing.
# bin/nagi-update sources this file (NAGI_BOOT_LIB=1) to download, check and swap a new version the same way.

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

# a branch, a tag or a commit, and nothing that means something else in an address
boot_ref_ok() { [[ $1 =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ && $1 != *..* ]]; }

# boot_latest: the newest release's tag in BOOT_TAG, "" when there is none (drafts and pre-releases don't count).
# It is where GitHub's page <repository>/releases/latest leads: no API, no limit of its requests. Exit 1 when it
# can't be known, with why in BOOT_WHY: that is never "there is none"
BOOT_TAG=""
boot_latest() {
  local site=${NAGI_GITHUB:-https://github.com/ArturCousseau/nagi} answer to
  BOOT_TAG=""
  answer=$(curl -sS -o /dev/null --retry 2 --retry-max-time 20 --connect-timeout 15 --max-time 30 \
    -w '%{http_code} %{redirect_url}' "$site/releases/latest" 2>/dev/null) || answer="000 "
  to=${answer#* }
  case ${answer%% *} in
    301 | 302 | 303 | 307 | 308)
      [[ $to != "$site/releases" ]] || return 0
      if [[ $to == "$site/releases/tag/"* ]] && boot_ref_ok "${to#"$site/releases/tag/"}"; then
        BOOT_TAG=${to#"$site/releases/tag/"}
        return 0
      fi
      BOOT_WHY=("The answer about Nagi's newest release makes no sense (a Wi-Fi sign-in page?).") ;;
    000) BOOT_WHY=("No connection to ask GitHub for Nagi's newest release. Nothing was changed." "For Wi-Fi: nmtui. Then run the same command again."); return 1 ;;
    403 | 429) BOOT_WHY=("GitHub takes no more requests from here for now, so Nagi's newest release is unknown.") ;;
    404) BOOT_WHY=("There is no Nagi at $site") ;;
    5??) BOOT_WHY=("GitHub has a problem (${answer%% *}), so Nagi's newest release is unknown.") ;;
    *) BOOT_WHY=("The answer about Nagi's newest release makes no sense (a Wi-Fi sign-in page?).") ;;
  esac
  BOOT_WHY+=("Nothing was changed: run the same command again later."
    "Or choose a version yourself, main for example. The command then ends with: | NAGI_REF=main bash")
  return 1
}

# boot_version <folder>: "1.0.0 (1a2b3c4)"
boot_version() {
  local version="" sha=""
  read -r version 2>/dev/null <"$1/VERSION" || true
  read -r sha 2>/dev/null <"$1/COMMIT" || true
  [[ $sha =~ ^[0-9a-f]{40}$ ]] && sha=${sha:0:7} || sha="commit unknown"
  printf '%s' "${version:-unknown} ($sha)"
}

# boot_not_released <app> <new>: the one there comes from after that release (main, usually). VERSION goes up in the
# very commit a release is made of, so the same number in another commit, or a higher one, is not a release
boot_not_released() {
  local old new
  read -r old 2>/dev/null <"$1/VERSION" && read -r new 2>/dev/null <"$2/VERSION" || return 1
  [[ $old != "$new" ]] || return 0
  [[ $(printf '%s\n' "$old" "$new" | sort -V | tail -n1) == "$old" ]]
}

boot_clean() { [[ -z $NAGI_NEW ]] || rm -rf "$NAGI_NEW"; }

# boot_download <ref> <folder>: that version, whole and checked, in $NAGI_NEW/app (a new folder in that one).
# It touches nothing else. Fails with why in BOOT_WHY
BOOT_WHY=()
boot_download() {
  local ref=$1 url code=0 status
  url=${NAGI_BOOT_URL:-${NAGI_GITHUB:-https://github.com/ArturCousseau/nagi}/archive/$ref.tar.gz}
  mkdir -p "$2"
  NAGI_NEW=$(mktemp -d "$2/app.new.XXXXXX")
  status=$(curl -fsSL --retry 2 --retry-max-time 20 --connect-timeout 15 -o "$NAGI_NEW/nagi.tar.gz" -w '%{http_code}' "$url") || code=$?
  case $code in
    0) ;;
    22)
      if [[ $status == 404 ]]; then
        BOOT_WHY=("There is no Nagi at $url")
        [[ -z ${NAGI_REF:-} ]] || BOOT_WHY+=("Is NAGI_REF right?")
      else
        BOOT_WHY=("GitHub answered $status instead of Nagi. Nothing was changed: run the same command again later.")
      fi
      return 1 ;;
    18 | 28 | 55 | 56 | 92) BOOT_WHY=("The download stopped in the middle. Nothing was changed: run the same command again."); return 1 ;;
    *) BOOT_WHY=("No connection to download Nagi from. Nothing was changed." "For Wi-Fi: nmtui. Then run the same command again."); return 1 ;;
  esac
  mkdir "$NAGI_NEW/app"
  # whole, or not at all: the archive's own sums, then the files that everything starts from
  if ! gzip -t "$NAGI_NEW/nagi.tar.gz" 2>/dev/null \
    || ! tar -xzf "$NAGI_NEW/nagi.tar.gz" -C "$NAGI_NEW/app" --strip-components=1 --no-same-owner 2>/dev/null \
    || [[ ! -x $NAGI_NEW/app/install.sh || ! -x $NAGI_NEW/app/bin/nagi || ! -s $NAGI_NEW/app/VERSION ]]; then
    BOOT_WHY=("What was downloaded is not whole. Nothing was changed: run the same command again.")
    return 1
  fi
}

# boot_swap <folder of a version> <app>: that one becomes app, the one there app.previous (the one before that
# goes). At once where the kernel can: no moment without an app
boot_swap() {
  local new=$1 app=$2
  if [[ -d $app && ! -L $app && $new != "$app.previous" ]]; then
    rm -rf "$app.previous"
    if mv --exchange -T "$new" "$app" 2>/dev/null; then mv -T "$new" "$app.previous"; return; fi
  elif [[ $new == "$app.previous" ]]; then
    ! mv --exchange -T "$new" "$app" 2>/dev/null || return 0
    mv -T "$new" "$app.swap" || return 1
    new=$app.swap
  fi
  if [[ -e $app || -L $app ]]; then
    rm -rf "$app.previous"
    mv -T "$app" "$app.previous" || return 1
  fi
  if ! mv -T "$new" "$app"; then
    [[ ! -e $app.previous ]] || mv -T "$app.previous" "$app"
    return 1
  fi
}

boot_nagi() {
  local sys=${NAGI_SYSROOT:-} ref=${NAGI_REF:-} what="" line base=${XDG_DATA_HOME:-$HOME/.local/share}/nagi app current id t

  ((EUID != 0)) || boot_die "Run this as your user, not as root: it asks for your password when it needs it."
  id=$(sed -n 's/^ID=//p' "$sys/etc/os-release" 2>/dev/null | tr -d '"' | head -n1 || true)
  [[ $id == cachyos && $(uname -m) == x86_64 ]] || boot_die "Nagi installs only on CachyOS (x86_64) for now."
  for t in curl tar gzip; do
    command -v "$t" >/dev/null || boot_die "$t is missing: sudo pacman -S --needed $t"
  done
  [[ -z $ref ]] || boot_ref_ok "$ref" || boot_die "NAGI_REF is not a branch, a tag or a commit: $ref"

  app=$base/app
  current=${NAGI_PATH:-$(boot_current)}
  for t in "$current" "$app"; do
    [[ -n $t && -e $t/.git ]] || continue
    boot_die "Nagi runs here from a clone, $t, and that stays as it is." "To update it: git pull there, then $t/install.sh"
  done

  trap boot_clean EXIT
  trap 'exit 130' INT TERM HUP
  echo
  if [[ -n $ref ]]; then
    what="($ref)"
  else
    boot_latest || boot_die "${BOOT_WHY[@]}"
    if [[ -n $BOOT_TAG ]]; then ref=refs/tags/$BOOT_TAG what=${BOOT_TAG#v}; else ref=main what="(main: there is no release yet)"; fi
  fi
  echo "  Downloading Nagi $what..."
  boot_download "$ref" "$base" || boot_die "${BOOT_WHY[@]}"

  # the installer's first page clears the screen: it shows NAGI_BOOT_NOTE again
  export NAGI_BOOT_NOTE=""
  if [[ -d $app ]] && cmp -s "$app/COMMIT" "$NAGI_NEW/app/COMMIT" && diff -rq "$app" "$NAGI_NEW/app" >/dev/null 2>&1; then
    echo "  It is the version already here."
  else
    if [[ -f $app/VERSION ]]; then
      if cmp -s "$app/COMMIT" "$NAGI_NEW/app/COMMIT"; then
        line="Nagi $(boot_version "$app"): files in it were changed, a new copy takes its place."
      else
        line="Nagi $(boot_version "$app") → $(boot_version "$NAGI_NEW/app")"
        if [[ $ref == refs/tags/* ]] && boot_not_released "$app" "$NAGI_NEW/app"; then
          line+=$'\n'"The one here is ahead of the newest release: this goes back to it."
          line+=$'\n'"To stay on main, end the command with: | NAGI_REF=main bash"
          line+=$'\n'"To undo it afterwards: nagi update nagi --undo"
        fi
      fi
      NAGI_BOOT_NOTE=$line
      printf '  %s\n' "${line//$'\n'/$'\n'  }"
    fi
    boot_swap "$NAGI_NEW/app" "$app" || boot_die "Could not write to $base. Nothing was changed."
  fi
  boot_clean
  NAGI_NEW=""

  # the input is the pipe this script came through: the keyboard is the terminal's
  if { : </dev/tty; } 2>/dev/null; then exec bash "$app/install.sh" "$@" </dev/tty; fi
  exec bash "$app/install.sh" "$@" </dev/null
}

[[ -n ${NAGI_BOOT_LIB:-} ]] || boot_nagi "$@"
