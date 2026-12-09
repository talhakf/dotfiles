#!/usr/bin/env bash
# GNOME im Omarchy-Stil. Kann beliebig oft ausgeführt werden.
set -euo pipefail
W=org.gnome.desktop.wm.keybindings
S=org.gnome.shell.keybindings
M=org.gnome.settings-daemon.plugins.media-keys

# 5 feste Workspaces, keine Animationen
gsettings set org.gnome.mutter dynamic-workspaces false
gsettings set org.gnome.desktop.wm.preferences num-workspaces 5
gsettings set org.gnome.desktop.interface enable-animations true

# Super+1..9 vom Dash lösen
for i in $(seq 1 9); do gsettings set $S switch-to-application-$i "[]"; done

# Super+(Shift+)1..5 für Workspaces, 6..10 unbelegt
for i in 1 2 3 4 5; do
  gsettings set $W switch-to-workspace-$i "['<Super>$i']"
  gsettings set $W move-to-workspace-$i "['<Super><Shift>$i']"
done
for i in 6 7 8 9 10; do
  gsettings set $W switch-to-workspace-$i "[]"
  gsettings set $W move-to-workspace-$i "[]"
done

# Fenster, App-Übersicht, Tastaturlayout
gsettings set $W close "['<Super>w', '<Alt>F4']"
gsettings set $W toggle-fullscreen "['<Super>f']"
gsettings set $W switch-input-source "['<Super><Control>space', 'XF86Keyboard']"
gsettings set $W switch-input-source-backward "['<Super><Control><Shift>space', '<Shift>XF86Keyboard']"
gsettings set $S toggle-application-view "[]"

# Programmstarter (ersetzt die Liste eigener Tastenkürzel)
BASE=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings
add() {
  local s=$M.custom-keybinding:$BASE/$1/
  gsettings set $s name "$2"
  gsettings set $s command "$3"
  gsettings set $s binding "$4"
}
add omarchy-terminal Terminal "ptyxis --new-window" "<Super>Return"
add omarchy-files Files "nautilus --new-window" "<Super><Shift>f"
add omarchy-browser Browser "gtk-launch brave-browser.desktop" "<Super><Shift>b"
add omarchy-agents Agents "ptyxis -x $HOME/.local/bin/herdr" "<Super><Control>Return"
add omarchy-claude Claude "ptyxis -d $HOME -x claude" "<Super><Alt>Return"
add omarchy-install Install "ptyxis -x $HOME/.local/bin/omarchy-install" "<Super><Alt>space"
gsettings set $M custom-keybindings "['$BASE/omarchy-terminal/', '$BASE/omarchy-files/', '$BASE/omarchy-browser/', '$BASE/omarchy-agents/', '$BASE/omarchy-claude/', '$BASE/omarchy-install/']"
echo "Fertig."

# Erweiterung: belegte Workspaces oben farbig markieren
U=occupied-workspaces@talhakf
DIR=$(cd "$(dirname "$0")" && pwd)
mkdir -p ~/.local/share/gnome-shell/extensions
ln -sfn "$DIR/extensions/$U" ~/.local/share/gnome-shell/extensions/$U
CUR=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $CUR != *"$U"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$U']"; else NEW="${CUR%]}, '$U']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
echo "Erweiterung wird nach dem nächsten Anmelden geladen."

# Faster key repeat: starts after 250 ms, then 40 characters per second
gsettings set org.gnome.desktop.peripherals.keyboard repeat true
gsettings set org.gnome.desktop.peripherals.keyboard delay 250
gsettings set org.gnome.desktop.peripherals.keyboard repeat-interval 25

# Look: square, compact, black and green
EXT=omarchy-look@talhakf
ln -sfn "$DIR/extensions/$EXT" ~/.local/share/gnome-shell/extensions/$EXT
CUR=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $CUR != *"$EXT"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$EXT']"; else NEW="${CUR%]}, '$EXT']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
mkdir -p ~/.config/gtk-4.0
CSS=~/.config/gtk-4.0/gtk.css
if [[ -e $CSS && ! -L $CSS ]]; then mv "$CSS" "$CSS.bak.$(date +%F)"; fi
ln -sfn "$DIR/gtk/gtk.css" "$CSS"
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
# UI font Inter (package rsms-inter-fonts)
if fc-list : family | grep -qx Inter; then
  gsettings set org.gnome.desktop.interface font-name 'Inter 11'
  gsettings set org.gnome.desktop.interface document-font-name 'Inter 11'
else
  echo "Inter is missing: sudo dnf install rsms-inter-fonts"
fi
gsettings set org.gnome.desktop.background color-shading-type solid
gsettings set org.gnome.desktop.background primary-color '#000000'
P=$(gsettings get org.gnome.Ptyxis default-profile-uuid | tr -d "'")
if [[ -n $P ]]; then
  gsettings set org.gnome.Ptyxis.Profile:/org/gnome/Ptyxis/Profiles/$P/ palette black-green
fi

# Launcher: Super+Space opens a small search menu and replaces the app grid
EXT=omarchy-launcher@talhakf
glib-compile-schemas "$DIR/extensions/$EXT/schemas"
ln -sfn "$DIR/extensions/$EXT" ~/.local/share/gnome-shell/extensions/$EXT
CUR=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $CUR != *"$EXT"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$EXT']"; else NEW="${CUR%]}, '$EXT']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
gsettings set org.gnome.shell.keybindings toggle-application-view "[]"
gsettings set org.gnome.shell.keybindings shift-overview-up "[]"
gsettings set org.gnome.shell.keybindings shift-overview-down "[]"

# Emoji picker on Super+. comes from the launcher extension, not from IBus
gsettings set org.freedesktop.ibus.panel.emoji hotkey "['<Super>semicolon']"

# Universal clipboard: Super+C, Super+X and Super+V, also in terminals
EXT=omarchy-clipboard@talhakf
glib-compile-schemas "$DIR/extensions/$EXT/schemas"
ln -sfn "$DIR/extensions/$EXT" ~/.local/share/gnome-shell/extensions/$EXT
CUR=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $CUR != *"$EXT"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$EXT']"; else NEW="${CUR%]}, '$EXT']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
# Super+V is taken by the notification list; Super+M still opens it
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"

# Claude Code skill for this machine
mkdir -p ~/.claude/skills
LINK=~/.claude/skills/fedora-system
if [[ ! -e $LINK ]]; then ln -sfn "$(dirname "$DIR")/claude/skills/fedora-system" "$LINK"; fi
LINK=~/.claude/skills/neon
if [[ ! -e $LINK ]]; then ln -sfn "$(dirname "$DIR")/claude/skills/neon" "$LINK"; fi

# Brave is the only browser: default handler and dock
xdg-settings set default-web-browser brave-browser.desktop
FAV=$(gsettings get org.gnome.shell favorite-apps)
gsettings set org.gnome.shell favorite-apps "${FAV//org.mozilla.firefox.desktop/brave-browser.desktop}"

# Automatic tiling with Mosaic (install it from extensions.gnome.org first)
gnome-extensions disable tilingshell@ferrarodomenico.com 2>/dev/null || true
MO=gnome-mosaic@jardon.github.com
MODIR=~/.local/share/gnome-shell/extensions/$MO
if [[ -d $MODIR ]]; then
  mo() { gsettings --schemadir "$MODIR/schemas" set org.gnome.shell.extensions.gnome-mosaic "$@"; }
  mo tile-by-default true
  mo active-hint false
  # No title bars on X11 apps (Spotify, Steam, ...), like the rest of the desktop
  mo show-title false
  # Mosaic multiplies gaps by 4: 2 means 8 px
  mo gap-inner 2
  mo gap-outer 2
  # Arrow keys only, so Super+H/J/K/L stay free for other shortcuts
  for d in left right up down; do
    D=${d^}
    mo focus-$d "['<Super>$D']"
    mo mosaic-monitor-$d "['<Super><Shift>$D']"
    mo resize-grow-$d "['<Super><Alt>$D']"
  done
  mo resize-shrink-left "['<Super><Alt><Shift>Right']"
  mo resize-shrink-right "['<Super><Alt><Shift>Left']"
  mo resize-shrink-up "['<Super><Alt><Shift>Down']"
  mo resize-shrink-down "['<Super><Alt><Shift>Up']"
  mo mosaic-workspace-up "['<Super><Control>Up']"
  mo mosaic-workspace-down "['<Super><Control>Down']"
  mo tile-enter "['<Super>t']"
  mo tile-orientation "['<Super>j']"
  mo toggle-floating "['<Super>g']"
  mo toggle-tiling "['<Super>y']"
  mo resize-mode "['<Super>r']"
  # GNOME bindings that Mosaic needs
  W=org.gnome.desktop.wm.keybindings
  gsettings set $W maximize "[]"
  gsettings set $W unmaximize "['<Alt>F5']"
  gsettings set $W switch-to-workspace-left "['<Super>Page_Up', '<Control><Alt>Left']"
  gsettings set $W switch-to-workspace-right "['<Super>Page_Down', '<Control><Alt>Right']"
  gsettings set $W move-to-workspace-left "['<Super><Shift>Page_Up', '<Control><Shift><Alt>Left']"
  gsettings set $W move-to-workspace-right "['<Super><Shift>Page_Down', '<Control><Shift><Alt>Right']"
  for d in left right up down; do
    gsettings set $W move-to-monitor-$d "['<Super><Control><Shift>${d^}']"
  done
  gsettings set org.gnome.mutter.keybindings toggle-tiled-left "[]"
  gsettings set org.gnome.mutter.keybindings toggle-tiled-right "[]"
  gsettings set org.gnome.mutter auto-maximize false
else
  echo "Mosaic is not installed, skipping its settings."
fi

# Wallpaper, accent color and terminal palette: black with green accents
mkdir -p ~/.local/share/org.gnome.Ptyxis/palettes
ln -sfn "$DIR/ptyxis/black-green.palette" ~/.local/share/org.gnome.Ptyxis/palettes/black-green.palette
gsettings set org.gnome.desktop.interface accent-color green
# Wallpaper (credits in CREDITS.md): downloaded, not stored in git, and tinted
# by tint-wallpaper.py in a dark and a light variant; GNOME picks the one that
# matches the system style
SRC=~/Pictures/Wallpapers/wallhaven-vpo7gm.jpg
WALL=~/Pictures/Wallpapers/wallhaven-vpo7gm-green.png
WALL_LIGHT=~/Pictures/Wallpapers/wallhaven-vpo7gm-green-light.png
mkdir -p ~/Pictures/Wallpapers
if [[ ! -f $SRC ]]; then
  curl -sf -o "$SRC" https://w.wallhaven.cc/full/vp/wallhaven-vpo7gm.jpg || echo "Wallpaper download failed."
fi
for pair in "$WALL:dark" "$WALL_LIGHT:light"; do
  target=${pair%:*}
  if [[ -f $SRC && ( ! -f $target || "$DIR/tint-wallpaper.py" -nt $target ) ]]; then
    python3 -I "$DIR/tint-wallpaper.py" "$SRC" "$target" 3840 "${pair##*:}"
  fi
done
# The look extension blurs the wallpaper while windows are open
gsettings set org.gnome.desktop.background picture-uri "file://$WALL_LIGHT"
gsettings set org.gnome.desktop.background picture-uri-dark "file://$WALL"
gsettings set org.gnome.desktop.background picture-options zoom

# Claude Code: global instructions and settings live in dotfiles/claude
REPO=$(dirname "$DIR")
for f in CLAUDE.md settings.json; do
  if [[ -L ~/.claude/$f ]]; then
    continue
  elif [[ -e ~/.claude/$f ]]; then
    echo "~/.claude/$f is a regular file, not a link to dotfiles. Compare it with $REPO/claude/$f and move it back."
  else
    ln -s "$REPO/claude/$f" ~/.claude/$f
  fi
done

# Super alone does nothing; the overview stays reachable by clicking the
# workspace dots, the touchpad gesture or touch. App grid only from there.
gsettings set org.gnome.mutter overlay-key ''
gsettings set org.gnome.shell.keybindings toggle-application-view "[]"
gsettings set org.gnome.shell.keybindings toggle-overview "[]"

# Herdr (agent workspace manager): binary in ~/.local/bin, config in dotfiles
mkdir -p ~/.config/herdr
ln -sfn "$(dirname "$DIR")/herdr/config.toml" ~/.config/herdr/config.toml
command -v herdr >/dev/null || [[ -x ~/.local/bin/herdr ]] || echo "Herdr is missing: download herdr-linux-x86_64 from github.com/herdrdev/herdr/releases to ~/.local/bin/herdr"
# Package installer (Flathub + Fedora in one fzf list), needs fzf
mkdir -p ~/.local/bin
ln -sfn "$DIR/bin/omarchy-install" ~/.local/bin/omarchy-install
command -v fzf >/dev/null || echo "fzf is missing: sudo dnf install fzf (needed by omarchy-install)"

# VS Code (RPM from Microsoft's repository) follows the system light/dark setting
VSC=~/.config/Code/User
mkdir -p "$VSC"
ln -sfn "$(dirname "$DIR")/vscode/settings.json" "$VSC/settings.json"

# Light and dark style follow sunrise and sunset (gnome/auto-theme.py, location in auto-theme.conf)
mkdir -p ~/.config/systemd/user
for unit in omarchy-auto-theme.service omarchy-auto-theme.timer; do
  ln -sfn "$(dirname "$DIR")/systemd/user/$unit" ~/.config/systemd/user/$unit
done
systemctl --user daemon-reload
systemctl --user enable --now omarchy-auto-theme.timer >/dev/null 2>&1
# Terminal follows the system style
gsettings set org.gnome.Ptyxis interface-style system

# Scratchpad: Super+Alt+S moves a window there, Super+S shows or hides it
EXT=omarchy-scratchpad@talhakf
glib-compile-schemas "$DIR/extensions/$EXT/schemas"
ln -sfn "$DIR/extensions/$EXT" ~/.local/share/gnome-shell/extensions/$EXT
CUR=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $CUR != *"$EXT"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$EXT']"; else NEW="${CUR%]}, '$EXT']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
gsettings set org.gnome.shell.keybindings toggle-quick-settings "[]"
gsettings set org.gnome.settings-daemon.plugins.media-keys screenreader "[]"

# Indicators next to the clock: recording, stay awake, night light, do not disturb, passwordless sudo
gnome-extensions disable omarchy-sudo@talhakf 2>/dev/null || true
rm -f ~/.local/share/gnome-shell/extensions/omarchy-sudo@talhakf
EXT=omarchy-indicators@talhakf
ln -sfn "$DIR/extensions/$EXT" ~/.local/share/gnome-shell/extensions/$EXT
CUR=$(gsettings get org.gnome.shell enabled-extensions)
CUR=${CUR//", 'omarchy-sudo@talhakf'"/}
gsettings set org.gnome.shell enabled-extensions "$CUR"
if [[ $CUR != *"$EXT"* ]]; then
  if [[ $CUR == "@as []" ]]; then NEW="['$EXT']"; else NEW="${CUR%]}, '$EXT']"; fi
  gsettings set org.gnome.shell enabled-extensions "$NEW"
fi

# GNOME turns all extensions off after a shell crash; turn them back on
gsettings set org.gnome.shell disable-user-extensions false

# Podman API socket for the Pods app (flatpak com.github.marhkb.Pods)
if command -v podman >/dev/null; then
  systemctl --user enable --now podman.socket >/dev/null 2>&1
fi
