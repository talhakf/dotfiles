#!/usr/bin/env bash
# System-wide parts of the setup. Run as root: pkexec ~/dotfiles/system/apply-system.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with pkexec or sudo."; exit 1; }
DIR=$(cd "$(dirname "$0")" && pwd)

# Login screen: extension for wallpaper and styling, plus settings
LOGIN_EXT=/usr/share/gnome-shell/extensions/omarchy-login@talhakf
mkdir -p "$LOGIN_EXT"
install -m 644 "$DIR/gdm/omarchy-login@talhakf/"* "$LOGIN_EXT/"
USER_HOME=$(getent passwd "${PKEXEC_UID:-${SUDO_UID:-}}" | cut -d: -f6)
WALL="$USER_HOME/Pictures/Wallpapers/wallhaven-vpo7gm-green.png"
if [[ -f $WALL ]]; then
  python3 -I "$DIR/gdm/make-login-background.py" "$WALL" "$LOGIN_EXT/login.png"
  chmod 644 "$LOGIN_EXT/login.png"
else
  echo "Wallpaper not found, the login screen keeps its plain background."
fi
install -m 644 "$DIR/gdm/90-dotfiles" /etc/dconf/db/gdm.d/90-dotfiles
dconf update

# Boot splash (Plymouth); the initramfs is only rebuilt when something changed
THEME=/usr/share/plymouth/themes/omarchy
CHANGED=0
if ! diff -rq "$DIR/plymouth/omarchy" "$THEME" >/dev/null 2>&1; then
  rm -rf -- /usr/share/plymouth/themes/omarchy
  cp -r "$DIR/plymouth/omarchy" "$THEME"
  chmod -R u+rwX,go+rX,go-w "$THEME"
  CHANGED=1
fi
if [[ $(plymouth-set-default-theme) != omarchy || $CHANGED == 1 ]]; then
  echo "Rebuilding the initramfs, this takes about a minute…"
  plymouth-set-default-theme -R omarchy
fi

# Bootloader theme (GRUB). The first run keeps *.before-dotfiles backups;
# the new config is checked before it replaces the old one.
GRUBTHEME=/boot/grub2/themes/omarchy
mkdir -p "$GRUBTHEME"
cp "$DIR/grub/omarchy/"* "$GRUBTHEME/"
for size in 14 16 18; do
  grub2-mkfont -s $size -o "$GRUBTHEME/inter-$size.pf2" \
    /usr/share/fonts/rsms-inter-fonts/Inter-Regular.ttf 2>/dev/null
done
DEFAULTS=/etc/default/grub
cp -n "$DEFAULTS" "$DEFAULTS.before-dotfiles"
cp -n /boot/grub2/grub.cfg /boot/grub2/grub.cfg.before-dotfiles
set_default() {
  if grep -q "^$1=" "$DEFAULTS"; then
    sed -i "s|^$1=.*|$1=\"$2\"|" "$DEFAULTS"
  else
    echo "$1=\"$2\"" >> "$DEFAULTS"
  fi
}
set_default GRUB_TERMINAL_OUTPUT gfxterm
set_default GRUB_GFXMODE auto
set_default GRUB_THEME "$GRUBTHEME/theme.txt"
NEW=$(mktemp)
grub2-mkconfig -o "$NEW"
grub2-script-check "$NEW"
grep -q "set theme=" "$NEW"
if ! cmp -s "$NEW" /boot/grub2/grub.cfg; then
  install -m 600 "$NEW" /boot/grub2/grub.cfg
  echo "Bootloader config updated."
fi
rm -f "$NEW"

# Timed passwordless sudo: helpers, polkit actions, boot cleanup, sudo defaults
install -m 755 -o root -g root "$DIR/sudo/omarchy-sudo-grant" "$DIR/sudo/omarchy-sudo-revoke" /usr/local/libexec/
install -m 644 "$DIR/sudo/org.omarchy.sudo.policy" /usr/share/polkit-1/actions/org.omarchy.sudo.policy
install -m 644 "$DIR/sudo/omarchy-sudo.tmpfiles" /etc/tmpfiles.d/omarchy-sudo.conf
visudo -cqf "$DIR/sudo/omarchy-defaults"
install -m 440 "$DIR/sudo/omarchy-defaults" /etc/sudoers.d/50-omarchy-defaults
visudo -cq

echo "Done."
