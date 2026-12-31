#!/bin/sh
set -eu

say() {
  printf '%s\n' "$*"
}
fail() {
  printf '\n%s\n' "$*" >&2
  exit 1
}
fetch() {
  say "Downloading $1"
  curl -fL --progress-bar --retry 3 --connect-timeout 20 -o "$work/$1" "$from/$1" ||
    fail "The download did not finish. Check your connection, then run this again."
  curl -fsSL --retry 3 --connect-timeout 20 -o "$work/sums" "$from/SHA256SUMS.txt" ||
    fail "The checksums could not be downloaded. Run this again in a minute."
  wanted=$(awk -v name="$1" '$2 == name { print $1 }' "$work/sums")
  if command -v sha256sum >/dev/null 2>&1; then
    found=$(sha256sum "$work/$1" | cut -d ' ' -f 1)
  else
    found=$(shasum -a 256 "$work/$1" | cut -d ' ' -f 1)
  fi
  [ -n "$wanted" ] && [ "$wanted" = "$found" ] ||
    fail "The download arrived damaged, so nothing was installed. Run this again."
}
on_mac() {
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] ||
    fail "Ultra needs a Mac with Apple silicon, such as an M1 or later."
  [ "$(sw_vers -productVersion | cut -d . -f 1)" -ge 14 ] ||
    fail "Ultra needs macOS 14 or later. Update in System Settings, then run this again."
  apps=/Applications
  if [ ! -w "$apps" ]; then
    apps=$HOME/Applications
    mkdir -p "$apps"
  fi
  app=$apps/Ultra.app
  if [ -e "$app" ]; then
    [ "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist" 2>/dev/null)" = local.ultra.studio ] ||
      fail "Another app called Ultra is already in $apps. Move it, then run this again."
    if pgrep -f "$app/Contents/MacOS/Ultra" >/dev/null; then
      fail "Quit Ultra first, then run this again."
    fi
  fi
  fetch Ultra-mac.dmg
  say "Installing"
  mkdir "$work/disk"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/disk" "$work/Ultra-mac.dmg"
  mounted=$work/disk
  ditto "$work/disk/Ultra.app" "$work/Ultra.app"
  codesign --verify --deep --strict "$work/Ultra.app" || fail "The app did not pass its check, so nothing was installed."
  if [ -e "$app" ]; then
    mv "$app" "$work/previous.app" ||
      fail "macOS did not let Terminal replace the old copy. Move Ultra from $apps to the Bin, then run this again."
  fi
  if ! mv "$work/Ultra.app" "$app"; then
    if [ -e "$work/previous.app" ]; then
      mv "$work/previous.app" "$app"
    fi
    fail "Ultra could not be copied to $apps."
  fi
  open "$app"
  say ""
  say "Ultra is ready in $apps, and opening now."
}
on_linux() {
  [ "$(uname -m)" = x86_64 ] || fail "Ultra needs a 64-bit Intel or AMD computer."
  if [ -z "${ULTRA_PORTABLE:-}" ] && command -v apt-get >/dev/null 2>&1; then
    root=
    if [ "$(id -u)" != 0 ]; then
      command -v sudo >/dev/null 2>&1 || fail "Installing needs sudo."
      root=sudo
    fi
    fetch Ultra-linux.deb
    chmod 755 "$work"
    chmod 644 "$work/Ultra-linux.deb"
    say "Installing. Your computer may ask for your password."
    $root apt-get install -yq "$work/Ultra-linux.deb" >"$work/log" 2>&1 || {
      $root apt-get update -q >>"$work/log" 2>&1 || true
      $root apt-get install -yq "$work/Ultra-linux.deb" >>"$work/log" 2>&1 || {
        tail -n 12 "$work/log" >&2
        fail "Ultra could not be installed."
      }
    }
    start=ultra
  else
    fetch Ultra-linux.AppImage
    say "Installing"
    place=${XDG_DATA_HOME:-$HOME/.local/share}
    chmod 755 "$work/Ultra-linux.AppImage"
    (cd "$work" && ./Ultra-linux.AppImage --appimage-extract >/dev/null)
    mkdir -p "$place/applications" "$HOME/.local/bin"
    if [ -e "$place/ultra-studio" ]; then
      [ -x "$place/ultra-studio/ultra" ] || fail "$place/ultra-studio is not a copy of Ultra. Move it, then run this again."
      rm -rf "$place/ultra-studio"
    fi
    mv "$work/squashfs-root" "$place/ultra-studio"
    chmod 755 "$place/ultra-studio"
    ln -sf "$place/ultra-studio/ultra" "$HOME/.local/bin/ultra"
    printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Ultra' "Exec=\"$place/ultra-studio/ultra\" %U" \
      "Icon=$place/ultra-studio/ultra.png" 'Categories=AudioVideo;' 'StartupWMClass=Ultra' >"$place/applications/ultra.desktop"
    start=$place/ultra-studio/ultra
  fi
  say ""
  if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    nohup "$start" >/dev/null 2>&1 &
    say "Ultra is ready in your apps, and opening now."
  else
    say "Ultra is ready in your apps."
  fi
}
finish() {
  if [ -n "$mounted" ]; then
    hdiutil detach -quiet "$mounted" || hdiutil detach -quiet -force "$mounted" || return 0
  fi
  rm -rf "$work"
}
main() {
  command -v curl >/dev/null 2>&1 || fail "Install curl first, then run this again."
  from=${ULTRA_FROM:-https://github.com/devartin/ultra/releases/latest/download}
  mounted=
  work=$(mktemp -d)
  trap finish EXIT
  trap 'exit 1' INT TERM
  case $(uname -s) in
    Darwin) on_mac ;;
    Linux) on_linux ;;
    *) fail "On Windows, use the PowerShell command from https://github.com/devartin/ultra" ;;
  esac
  say "Type a question to begin. Ultra gets everything else it needs."
}
main
