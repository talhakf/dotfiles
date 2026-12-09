# Omarchy-style GNOME on Fedora

Dotfiles that turn a stock **Fedora Workstation with GNOME** into a keyboard-first desktop. The workflow and keybindings are inspired by [Omarchy](https://github.com/basecamp/omarchy), the look by [Raycast](https://www.raycast.com): calm dark surfaces, soft corners, one green accent. It all stays GNOME, so touch, tablet mode, Settings and updates keep working.

<p align="center">
  <img src="docs/screenshots/launcher-dark.png" alt="App launcher with favorites, categories and an action bar in dark mode" width="49%">
  <img src="docs/screenshots/launcher-light.png" alt="The same launcher in light mode" width="49%">
</p>

## What you get

- **Launcher** on `Super+Space`: favorites, apps grouped by category, commands, power actions and an action bar with keycaps. Starting an app that is already open gives you a new window.
- **Clipboard history** on `Super+Shift+V` with pinning and deleting; it survives restarts but stays small.
- **Emoji picker** on `Super+.` and a searchable **keybinding help** on `Super+K`.
- **Automatic tiling** with the Mosaic extension, plus a **scratchpad**: a hidden workspace that `Super+S` lays over the current one, its windows side by side above a dimmed desktop. Apps you open while it is shown go straight into it.
- **Omarchy keybindings**: `Super+1…5` for workspaces, `Super+W` to close, `Super+C`/`Super+X`/`Super+V` for copy, cut and paste in every app, terminals included.
- **Light and dark** styles for everything, switching on its own at sunrise and sunset.
- **Matching boot experience**: login screen, boot splash and boot menu in the same style.
- **Indicators left of the clock** for screen recording, stay awake, night light and do not disturb: active ones light up, the rest appear when you hover the clock, with a tooltip for each. The clock itself never moves.
- **Passwordless sudo on a timer** (15 min, 1 h or 8 h from the launcher) with a red indicator showing the time left; sudo itself ends it.
- **Agent workflow**: shortcuts for [Herdr](https://github.com/herdrdev/herdr) and Claude Code.

<p align="center">
  <img src="docs/screenshots/clipboard-dark.png" alt="Clipboard history with a pinned entry and recent entries" width="49%">
  <img src="docs/screenshots/keys-dark.png" alt="Searchable keybinding help with keycaps" width="49%">
</p>

## Keybindings

| Keys | Action |
|---|---|
| `Super+Space` | Launcher |
| `Super+K` | Keybinding help |
| `Super+Return` | Terminal |
| `Super+Shift+B` | Browser |
| `Super+Shift+F` | Files |
| `Super+W` | Close window |
| `Super+F` | Fullscreen |
| `Super+1…5` / `Super+Shift+1…5` | Switch workspace / move window there |
| `Super+Arrows` / `Super+Shift+Arrows` | Focus / move tiled windows |
| `Super+Alt+Arrows` | Resize tiled window |
| `Super+J` / `Super+G` / `Super+Y` | Split direction / float / tiling on or off |
| `Super+T` | Tile mode: place a window with the arrows, `Enter` confirms |
| `Super+H` | Minimize window |
| `Super+Tab` | Switch apps |
| `Super+S` / `Super+Alt+S` | Show scratchpad / move window into it (`Super+Shift+1…5` moves it out) |
| `Super+C` / `Super+X` / `Super+V` | Copy / cut / paste, in every app |
| `Super+Shift+V` | Clipboard history |
| `Super+.` | Emoji picker |
| `Super+Ctrl+Return` / `Super+Ctrl+K` | Herdr / Herdr keybindings |
| `Super+Alt+Return` | Claude Code |
| `Super+Alt+Space` | Install packages (Flathub and Fedora in one search; remove via the launcher) |
| `Super+M` | Notifications |
| `Super+L` | Lock screen |
| `Print` | Screenshot or screen recording |
| `Super+Ctrl+Space` | Switch keyboard layout |

`Super` alone does nothing. The GNOME overview, including the app grid, is still there for touch and tablet mode: click the workspace dots in the top bar or swipe up with three fingers.

## Install

Tested on Fedora 45 with GNOME 51.

```bash
git clone https://github.com/talhakf/dotfiles.git ~/dotfiles
sudo dnf install rsms-inter-fonts
~/dotfiles/gnome/apply.sh                   # user settings, extensions, shortcuts, wallpaper
pkexec ~/dotfiles/system/apply-system.sh    # optional: login screen, boot splash, boot menu
```

Then log out and back in so GNOME loads the extensions. Installed separately:

- [Mosaic](https://extensions.gnome.org/extension/8502/mosaic/) for tiling; `apply.sh` configures it once it is there.
- `fzf` (`sudo dnf install fzf`) for the package installer.
- [Herdr](https://github.com/herdrdev/herdr/releases) in `~/.local/bin` if you want the agent shortcuts.
- [Visual Studio Code](https://code.visualstudio.com/docs/setup/linux) as RPM if you want the editor settings in `vscode/` (the Flatpak sandbox hides host development tools).
- A browser of your choice; the browser shortcut and dock entry are set in `gnome/apply.sh`.

`apply.sh` is safe to run again after changes. The system script keeps backups (`*.before-dotfiles`) of the files it replaces and checks the new boot menu config before using it.

## Light and dark

Every part ships both styles and follows the system setting. `gnome/auto-theme.py` switches to light at sunrise and to dark at sunset for the rough location in `gnome/auto-theme.conf`, without location services. A manual switch stays until the next sunrise or sunset; `gnome/auto-theme.py --status` shows today's times. Login screen, boot splash and boot menu always stay dark.

## Layout

| Path | Contents |
|---|---|
| `gnome/apply.sh` | Applies all user-level settings |
| `gnome/extensions/` | Own GNOME Shell extensions: look, launcher, clipboard, scratchpad, indicators, workspace dots |
| `gnome/gtk/gtk.css` | Colors for GTK and libadwaita apps |
| `gnome/bin/` | `omarchy-install`: fzf search over Flathub and Fedora to install or remove packages |
| `gnome/ptyxis/` | Terminal palette |
| `herdr/` | Herdr config |
| `vscode/` | VS Code settings (follows the system light/dark setting) |
| `system/` | Login screen, boot splash (Plymouth), boot menu (GRUB) and timed passwordless sudo |
| `systemd/user/` | Timer for the automatic light and dark switch |
| `claude/` | Optional Claude Code skill and settings for maintaining this setup |

## Undo

- An extension: `gnome-extensions disable <name>`.
- Boot splash: `sudo plymouth-set-default-theme -R bgrt` (or your previous theme).
- Boot menu: copy `/etc/default/grub.before-dotfiles` and `/boot/grub2/grub.cfg.before-dotfiles` back.
- Login screen: delete `/etc/dconf/db/gdm.d/90-dotfiles` and run `sudo dconf update`.
- Sudo: delete `/etc/sudoers.d/50-omarchy-defaults`, the helpers `/usr/local/libexec/omarchy-sudo-*` and `/usr/share/polkit-1/actions/org.omarchy.sudo.policy`.

## Credits and license

My own files are MIT licensed. Wallpaper, fonts, tools and the few borrowed files are credited in [CREDITS.md](CREDITS.md). The wallpaper is not part of this repository; `apply.sh` downloads and tints it locally.
