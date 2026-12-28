# shellcheck shell=bash
# What this machine has, read from /sys (no lspci: it wakes a card that sleeps, and may not be
# installed). Sourced by install.sh and bin/nagi-doctor, which give SYSROOT (tests only: a folder in
# front of /sys, /usr and /etc). Reads, never writes.

# free space under these is not enough to install or update (nagi doctor, nagi-update). /boot holds
# the kernels, and limine-snapper-sync keeps older ones there for the snapshots
MIN_BOOT_MIB=500
MIN_ROOT_MIB=10240

hw_read() { local text=""; { read -r text <"$1"; } 2>/dev/null || [[ -n $text ]] || return 1; printf '%s' "$text"; }

# THE NETWORK AND SNAPSHOTS
# ─────────────────────────
# is the internet there? NetworkManager's answer when it has one ("unknown": its check is off, a download will
# tell); no answer, or a connection it doesn't manage: a look at the address Nagi itself comes from
online() {
  local net
  net=$(LC_ALL=C nmcli networking connectivity check 2>/dev/null || true)
  [[ $net == full || $net == unknown ]] || curl -fsSI --max-time 10 -o /dev/null https://github.com 2>/dev/null
}

root_fs() { awk '$2 == "/" { fs = $3 } END { print fs }' "$SYSROOT/proc/self/mounts" 2>/dev/null || true; }
# a system that can go back to a snapshot from its boot menu: Btrfs and Limine. Whether that works is the doctor's
snapshots_possible() {
  [[ $(root_fs) == btrfs && ( -f $SYSROOT/usr/lib/systemd/system/limine-snapper-sync.service || -f $SYSROOT/etc/default/limine ) ]]
}

# THE GRAPHICS CARDS
# ──────────────────
# gpu_scan fills these, one place per card:
GPU_VENDOR=()  # amd | intel | nvidia | vm | other
GPU_NAME=()    # "NVIDIA RTX 3060 Ti"
GPU_ID=()      # the PCI device, "2489"
GPU_DRIVER=()  # the kernel driver in use, "" for none
GPU_SCREEN=()  # 1: a screen is connected to it

gpu_scan() {
  local slot vendor id driver kind status screen
  GPU_VENDOR=() GPU_NAME=() GPU_ID=() GPU_DRIVER=() GPU_SCREEN=()
  for slot in "$SYSROOT"/sys/bus/pci/devices/*; do
    # display controllers: VGA (0300), 3D (0302), other (0380)
    [[ $(hw_read "$slot/class") == 0x03* ]] || continue
    vendor=$(hw_read "$slot/vendor" || true) id=$(hw_read "$slot/device" || true) driver=""
    [[ ! -e $slot/driver ]] || driver=$(basename "$(readlink -f "$slot/driver")")
    case $vendor in
      0x1002) kind=amd ;;
      0x8086) kind=intel ;;
      0x10de) kind=nvidia ;;
      # virtio, QEMU, Cirrus, Bochs, VirtualBox, VMware, Hyper-V
      0x1af4 | 0x1b36 | 0x1013 | 0x1234 | 0x80ee | 0x15ad | 0x1414) kind=vm ;;
      *) kind=other ;;
    esac
    screen=0
    for status in "$slot"/drm/card*/card*-*/status; do
      [[ $(hw_read "$status") == connected ]] && screen=1
    done
    GPU_VENDOR+=("$kind") GPU_ID+=("${id#0x}") GPU_DRIVER+=("$driver") GPU_SCREEN+=("$screen")
    GPU_NAME+=("$(gpu_name "$kind" "${vendor#0x}" "${id#0x}")")
  done
}

# gpu_name <kind> <vendor> <device>: a short name out of pci.ids ("GA104 [GeForce RTX 3060 Ti Lite
# Hash Rate]"), else the brand alone
gpu_name() {
  local brand name=""
  case $1 in
    amd) brand=AMD ;;
    intel) brand=Intel ;;
    nvidia) brand=NVIDIA ;;
    vm) echo "Virtual machine"; return ;;
    *) brand="Unknown card" ;;
  esac
  if [[ -r $SYSROOT/usr/share/hwdata/pci.ids ]]; then
    name=$(awk -v v="$2" -v d="$3" '
      /^[0-9a-f]/ { if (on) exit; on = ($1 == v); next }
      on && $1 == d && /^\t[0-9a-f]/ { sub(/^\t[0-9a-f]+ +/, ""); print; exit }' "$SYSROOT/usr/share/hwdata/pci.ids")
    # the name it is sold by is in the last brackets
    [[ ! $name =~ \[([^][]+)\][^][]*$ ]] || name=${BASH_REMATCH[1]}
    name=$(sed -E 's/GeForce |Radeon | Lite Hash Rate| Graphics$|^Intel(\(R\))? //g; s/^ +| +$//g' <<<"$name")
  fi
  echo "$brand${name:+ $name}"
}

# gpu_state <n>: how that card's driver stands. Prints one of
#   ok        in use
#   off       NVIDIA's, in use without modeset: no Wayland on it
#   restart   installed, not in use yet
#   missing   not installed, or another one is in use
gpu_state() {
  local driver=${GPU_DRIVER[$1]} id=${GPU_ID[$1]}
  case ${GPU_VENDOR[$1]} in
    nvidia)
      if [[ $driver == nvidia ]]; then
        if [[ $(nvidia_modeset) == off ]]; then echo off; else echo ok; fi
      # the oldest cards: nouveau is the driver CachyOS gives them
      elif grep -qsw -- "$id" "$SYSROOT/var/lib/chwd/ids/nouveau.ids"; then
        if [[ $driver == nouveau ]]; then echo ok; else echo missing; fi
      elif nvidia_installed; then echo restart
      else echo missing
      fi ;;
    # Mesa comes with Hyprland: what can be missing is the kernel's part
    *) if [[ -n $driver ]]; then echo ok; else echo missing; fi ;;
  esac
}

# NVIDIA's own driver, whatever its branch (nvidia-utils, nvidia-580xx-utils…)
# (no grep -q: it would leave pacman with a closed pipe, and pipefail calls that a failure)
nvidia_installed() { pacman -Qq 2>/dev/null | grep -E '^nvidia-([0-9]+xx-)?utils$' >/dev/null; }

# nvidia_modeset: on | off | unknown. The parameter is root's to read on most drivers; without it, a
# card with modeset has its connectors in /sys (one with no output at all, in a laptop, never has)
nvidia_modeset() {
  local value
  value=$(hw_read "$SYSROOT/sys/module/nvidia_drm/parameters/modeset" || true)
  case $value in
    Y | 1) echo on ;;
    N | 0) echo off ;;
    *) if compgen -G "$SYSROOT/sys/bus/pci/drivers/nvidia/*/drm/card*/card*-*" >/dev/null; then echo on; else echo unknown; fi ;;
  esac
}

# THE REST
# ────────
bluetooth_there() { compgen -G "$SYSROOT/sys/class/bluetooth/hci*" >/dev/null; }

# free_mib <path>: MiB free there, "" when it can't be read
free_mib() {
  local free
  free=$(df -B1 --output=avail "$SYSROOT$1" 2>/dev/null | awk 'NR == 2 { print $1 }' || true)
  [[ ! $free =~ ^[0-9]+$ ]] || echo $((free / 1048576))
}

# THE KEYBOARD
# ────────────
# system_keyboard: the layout chosen in the system's installer (localectl's files), into KB_LAYOUT,
# KB_VARIANT, KB_OPTIONS, KB_MODEL. In the order localectl reads them: the XKB* lines of vconsole.conf,
# X11's file, then the console's own keymap through systemd's table (br-abnt2 is "br", us-acentos "us intl").
KB_LAYOUT="" KB_VARIANT="" KB_OPTIONS="" KB_MODEL=""
system_keyboard() {
  local console=$SYSROOT/etc/vconsole.conf x11=$SYSROOT/etc/X11/xorg.conf.d/00-keyboard.conf keymap line
  vconsole() { sed -n "s/^$1=//p" "$console" 2>/dev/null | tail -n1 | tr -d "\"'" || true; }
  xkb() { sed -nE "s/^[[:space:]]*Option[[:space:]]+\"$1\"[[:space:]]+\"([^\"]*)\".*/\\1/Ip" "$x11" 2>/dev/null | tail -n1 || true; }
  KB_LAYOUT=$(vconsole XKBLAYOUT) KB_VARIANT=$(vconsole XKBVARIANT) KB_OPTIONS=$(vconsole XKBOPTIONS) KB_MODEL=$(vconsole XKBMODEL)
  if [[ -z $KB_LAYOUT ]]; then
    KB_LAYOUT=$(xkb XkbLayout) KB_VARIANT=$(xkb XkbVariant) KB_OPTIONS=$(xkb XkbOptions) KB_MODEL=$(xkb XkbModel)
  fi
  keymap=$(vconsole KEYMAP)
  if [[ -z $KB_LAYOUT && -n $keymap ]]; then
    line=$(awk -v k="$keymap" '$1 == k { print $2, $3, $4, $5; exit }' "$SYSROOT/usr/share/systemd/kbd-model-map" 2>/dev/null || true)
    read -r KB_LAYOUT KB_MODEL KB_VARIANT KB_OPTIONS <<<"$line"
  fi
  unset -f vconsole xkb
  local name
  for name in KB_VARIANT KB_OPTIONS KB_MODEL; do [[ ${!name} != - ]] || printf -v "$name" ''; done
  # X11's "kill the server" key: nothing here has one
  KB_OPTIONS=$(sed -E 's/(^|,)terminate:[^,]*//g; s/^,//' <<<"$KB_OPTIONS")
  KB_LAYOUT=${KB_LAYOUT:-us}
}
