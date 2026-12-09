---
name: fedora-system
description: Use whenever the user asks to inspect, fix, configure, tweak or extend their Linux system (Fedora Workstation with GNOME on a Lenovo Flex 5 2-in-1) — packages, settings, look and theming, GNOME extensions, launcher, shortcuts, tiling, login screen, boot splash, bootloader, keyboard/touch/tablet mode, display rotation, power, dotfiles, troubleshooting crashes or logs.
---

# Fedora GNOME System Skill (Lenovo Flex 5)

You are helping Talha manage his own laptop. Act like a careful sysadmin: inspect first, change second, always explain what a change does and how to undo it.

## The machine
- Lenovo Flex 5 2-in-1 convertible (touchscreen, 360° hinge, pen possible)
- Fedora Workstation, GNOME on Wayland
- Main use: university, app development, lots of PC time
- Find exact hardware when needed: `hostnamectl`, `lscpu`, `lspci -k`, `cat /sys/class/dmi/id/product_name`

## Current setup (check `~/dotfiles/README.md` for details)
- `~/dotfiles` (private GitHub repo) is the source of truth. `gnome/apply.sh` reproduces the user-level setup and must stay safe to run repeatedly.
- After a change: update `apply.sh` and `README.md`, then commit and push (the git history is the changelog). README and commit messages are in English; commit rules are in `~/.claude/CLAUDE.md`.
- Desktop: five fixed workspaces, animations on (turning them off makes browsers report prefers-reduced-motion to every website), shell animations at double speed via `St.Settings.slow_down_factor` in `omarchy-look`, fast key repeat, Super alone does nothing (`overlay-key ''`), overview and app grid only via workspace dots, gesture or touch, Brave as the only browser.
- Own extensions in `gnome/extensions/`, symlinked into place (all `@talhakf`):
  - `omarchy-look`: shell styles, plus blurring the wallpaper only while the active workspace has windows (`Shell.BlurEffect` on `Main.layoutManager._backgroundGroup`)
  - `omarchy-launcher`: launcher on Super+Space (sections, type labels, action bar with keycaps; starting an app that is already running opens a new window when the app supports it), emoji picker on Super+., clipboard history on Super+Shift+V (pin with Ctrl+P, delete with Ctrl+D; saved in `~/.local/share/omarchy/clipboard-history.json`, limited to 30 recent + 20 pinned entries; skips password manager entries), keybinding help on Super+K, power actions
  - `omarchy-clipboard`: Super+C/X/V (paste) in all apps, terminals get Ctrl+Shift+C/V
  - `occupied-workspaces`: colors top bar dots of workspaces with windows
  - `omarchy-indicators`: Omarchy-style block left of the clock, hung from a zero-width holder so the clock never moves (small 13 px icons, tooltips on hover): screen recording, stay awake (own coffee icon in `icons/`), night light (turning it on sets a manual all-day schedule, because GNOME's sunset schedule keeps it off by day), do not disturb, passwordless sudo. Active ones show in color; inactive ones appear faintly while hovering the clock; click toggles. In tablet mode (seat touch-mode) it reserves a 28 px bottom strip so windows, whose invisible resize border otherwise catches the swipe, stay clear of the bottom edge and the swipe-up opens the on-screen keyboard. Do not toggle the a11y screen-keyboard setting from code: GNOME then destroys and recreates its keyboard and the destroyed one keeps getting input events.
  - `omarchy-scratchpad`: works like Omarchy's special workspace: Super+S lays its windows side by side over the whole work area (10 px gaps) above a dimmed desktop; clicking the dim, Super+S or a workspace switch hides it (windows get minimized). Normal windows opened while it is shown join it (dialogs do not). Super+Alt+S moves the focused window in without following it; Super+Shift+1…5 (custom handlers on `move-to-workspace-N`) take it out to that workspace (floating in Mosaic via a simulated Super+G). Top bar indicator with count (green while shown) and on-screen hints. Quick settings lost Super+S, the screen reader lost Super+Alt+S.
- Tiling: Mosaic (`gnome-mosaic@jardon.github.com`, a Pop Shell fork). Its gap settings are multiplied by 4 (2 = 8 px). `show-title false` removes the server-side title bars of X11 apps. Its default Vim keys (Super+H/J/K/L) and Super+Return/O were remapped to avoid clashes. Tiling Shell is installed but disabled (it only fills fixed zones). Forge, PaperWM and Pop Shell do not support GNOME 51.
- Shortcuts: check the README key table before assigning one, so nothing is bound twice. Add new shortcuts there and to `KEYBINDINGS` in the launcher.
- System-wide parts live in `system/` and are applied with `pkexec ~/dotfiles/system/apply-system.sh` (idempotent; it finds the user's home via `PKEXEC_UID`):
  - Login screen: settings in `system/gdm/90-dotfiles`; the system-wide extension `system/gdm/omarchy-login@talhakf` (session mode `gdm`) adds the darkened wallpaper and styling, so the GNOME theme gresource stays untouched. Test it with `gnome-shell --devkit --wayland --mode=gdm`.
  - Boot splash: Plymouth theme `system/plymouth/omarchy` (two-step module). Changing it rebuilds the initramfs. Previous theme: `bgrt`.
  - Boot menu: GRUB theme `system/grub/omarchy`. The script checks the new grub.cfg with `grub2-script-check` before replacing it and keeps `*.before-dotfiles` backups. The menu also has a Windows Boot Manager entry, so a broken grub.cfg affects Windows too. Fedora hides the menu unless Esc is pressed at boot.
- `~/.claude/CLAUDE.md` and `~/.claude/settings.json` are links into `dotfiles/claude/`; `apply.sh` warns if Claude Code replaced a link with a regular file.
- `/neon` skill (`claude/skills/neon`, only when typed by the user: `disable-model-invocation`): Claude plans and reviews, Gemini 4 Neon codes through the Antigravity CLI `agy`, in a Herdr pane when inside Herdr, headless otherwise.
- Herdr (agent workspace manager): `~/.local/bin/herdr` from the official `herdrdev/herdr` release (verify the sha256 digest), config `herdr/config.toml` (theme `terminal`, green accent). Super+Ctrl+Return opens it and Super+Ctrl+K lists its keybindings (read from `herdr --default-config` plus the user config), Super+Alt+Return opens Claude Code.
- Timed passwordless sudo (like Omarchy, no permanent option): `system/sudo/` helpers in `/usr/local/libexec` via pkexec and polkit actions `org.omarchy.sudo.grant` (password) and `.revoke` (no password); the grant is a `NOTAFTER` rule in `/etc/sudoers.d/99-omarchy-nopasswd`, removed at boot. Launcher commands (search "sudo") and the sudo indicator in `omarchy-indicators` (red, remaining time; click ends it). Sudo defaults: timeout 10 min, 10 tries, no lecture.
- Not in the repo, install by hand on a new system: Inter (`rsms-inter-fonts`), Mosaic, Brave, Visual Studio Code (RPM `code` from Microsoft's repository `/etc/yum.repos.d/vscode.repo`, key fingerprint BC52 8686 B50D 79E3 39D3 721C EB3E 94AD BE12 29CF; not the Flatpak, whose sandbox hides the host's development tools), LocalSend, Thunderbird (`org.mozilla.thunderbird`, system Flatpak; profile copied by hand from the Windows profile into `~/.var/app/org.mozilla.thunderbird/.thunderbird/`, never commit it) and Pods (Flatpaks; Pods needs the user `podman.socket`, which `apply.sh` enables), Herdr.

## Design language
- Dark, calm, rounded: base `#1f1f22` (soft charcoal, not black), raised `#2a2a2e`, lines `rgba(255,255,255,0.08)`, text `#ececec`, muted `#8b8b8b`, accent green `#3ddc84`, radii 14px for surfaces and 8px for items, font Inter. Keep every new UI piece (shell, apps, boot) in this style.
- Name the inspirations (Omarchy, Raycast) only in `README.md` (as inspiration) and `CREDITS.md` (as sources); not in code, comments, other docs or commits.
- `README.md` is public-facing and general: no personal hostnames, paths, accounts or machine details. Screenshots in `docs/screenshots/` come from the nested session with neutral sample data.
- Wallpapers are downloaded (wallhaven.cc), not generated. Current one: wallhaven `vpo7gm` (black and white, tinted with the accent green by `gnome/tint-wallpaper.py`), downloaded to `~/Pictures/Wallpapers/` by `apply.sh` and tinted in a dark and a light variant. Never commit third-party images; credit every external source in `CREDITS.md`.
- No border around the active window.
- Light and dark: GNOME's own light switch writes `default`, which leaves the shell dark; `omarchy-look` rewrites it to `prefer-light`. Shell extensions ship `stylesheet-dark.css` and `stylesheet-light.css` (GNOME switches live), `gtk/gtk.css` is light with a `prefers-color-scheme: dark` block, the Ptyxis palette has both sections. Light palette: base `#ffffff`, raised `#f4f4f5`, lines `rgba(0,0,0,0.07)`, text `#1c1c1e`, muted `#6e6e73`, accent text `#1f9d55`. Keep both variants in sync when changing styles.
- Automatic switching: `gnome/auto-theme.py` via the user timer `omarchy-auto-theme.timer` (sunrise light, sunset dark, location in `gnome/auto-theme.conf`).

## Ground rules
1. **Read before you write.** Check current state (`gsettings get`, `rpm -q`, `systemctl status`, `journalctl`) before changing anything.
2. **Back up config files** before editing: `cp file file.bak.$(date +%F)`.
3. **Ask before** anything with `sudo` that removes packages, changes the bootloader/kernel, touches `/etc` beyond small edits, or disables services.
4. **Prefer user-level changes** (`~/.config`, `~/.local`, `gsettings`) over system-wide ones.
5. **Never** run `rm -rf` on system paths, disable SELinux, or pipe unknown scripts into a shell.
6. After a change, tell the user how to verify it and how to revert it.

## Packages
- System packages: `sudo dnf install|remove|upgrade <pkg>`, search: `dnf search`, info: `dnf info`, which package owns a file: `rpm -qf <path>`
- Undo a transaction: `dnf history list` → `sudo dnf history undo <id>`
- GUI apps: prefer Flatpak from Flathub: `flatpak install flathub <id>`, `flatpak list`, `flatpak update`
- Preview every install or removal first with `--assumeno`. For removals use `--no-autoremove` unless the user wants the extra packages gone (removing Firefox would otherwise have taken 27 packages, including openssl).
- The first Flatpak from Flathub downloads large shared runtimes, so it takes a while; tell the user.
- Extra repos: RPM Fusion (multimedia codecs, some drivers), COPR (`sudo dnf copr enable user/repo`) — mention trust implications before enabling a COPR
- Firmware: `fwupdmgr refresh && fwupdmgr get-updates`

## GNOME settings
- Read/write: `gsettings get|set <schema> <key> <value>`; discover: `gsettings list-recursively | grep -i <term>`
- Watch what the Settings app changes: `dconf watch /` (then toggle the setting in the GUI)
- Backup/restore all GNOME settings: `dconf dump / > ~/gnome-settings.ini` / `dconf load / < ~/gnome-settings.ini`
- Custom keyboard shortcuts live in `org.gnome.settings-daemon.plugins.media-keys custom-keybindings`
- Advanced UI tweaks: GNOME Tweaks (`gnome-tweaks`)

## 2-in-1 specifics (keyboard, tablet mode, rotation)
- **Tablet mode**: GNOME switches automatically when the hinge reports `SW_TABLET_MODE`. Check that the switch exists: `sudo libinput list-devices | grep -B5 -i "switch"` and watch events: `sudo libinput debug-events` while folding the screen.
- In tablet mode the internal keyboard/touchpad should be ignored by the hardware/firmware; if keys still register when folded, check the events above and the `intel-hid`/`ideapad-laptop`/`amd_pmc`-related modules in `lsmod`.
- **On-screen keyboard**: `gsettings set org.gnome.desktop.a11y.applications screen-keyboard-enabled true` (it appears automatically on touch input in tablet mode)
- **Auto-rotation**: provided by `iio-sensor-proxy`. Check: `systemctl status iio-sensor-proxy`, test: `monitor-sensor`. Rotation lock: `gsettings set org.gnome.settings-daemon.peripherals.touchscreen orientation-lock true|false`
- **Keyboard layout / special keys**: `localectl status`, layouts via `org.gnome.desktop.input-sources sources`. For unrecognized Fn keys use `sudo evtest` or `sudo libinput debug-events` to see the keycode.
- **Touchpad**: `org.gnome.desktop.peripherals.touchpad` (tap-to-click, natural scroll, disable-while-typing)

## GNOME Shell extensions (the "plugins" of GNOME)
- Location: `~/.local/share/gnome-shell/extensions/<uuid>/` with `metadata.json`, `extension.js`, optionally `prefs.js` and `stylesheet.css`
- Written in GJS (modern ES modules: `import ... from 'resource:///org/gnome/shell/...'`). Make sure `shell-version` in `metadata.json` matches `gnome-shell --version`.
- Manage: `gnome-extensions list|enable|disable|info <uuid>`, scaffold: `gnome-extensions create --interactive`
- **Test in a nested session before enabling on the real desktop**: `tools/nested-test.sh <extension dir>` (in this skill's folder). It uses throwaway settings, suppresses the welcome dialog and needs `mutter-devkit` (installed).
- To see the result, test a copy of the extension in the scratchpad with extra code in `enable()`: wait about 5 s, drive the UI (open the dialog, set text, launch an app with `Shell.AppSystem.get_default().lookup_app(id).activate()`, hide the overview), and save screenshots with `new Shell.Screenshot().screenshot(false, stream, callback)`. Log with `console.log('HARNESS ...')` and grep the output. Then read the PNGs. Never leave harness code in the real extension.
- If it was not tested there, say "untested" plainly. A syntax check alone is not a test. Syntax check: `gjs -m file.js` (an ImportError for `resource:///org/gnome/shell/...` is expected, a SyntaxError is not).
- New or changed JavaScript only loads after logout and login on Wayland. Stylesheet changes load with `gnome-extensions disable <uuid>` followed by `enable`.
- Do not guess internal APIs or CSS class names. Look them up: `tools/shell-source.py ui/panel.js [regex]` or `tools/shell-source.py theme [regex]`.
- GNOME 51 handles key presses with `Clutter.KeyController` (`actor.add_action(...)`), not the old `key-press-event` pattern.
- Logs/errors: `journalctl -f -o cat /usr/bin/gnome-shell`; interactive debugging: Looking Glass (`Alt+F2` → `lg`)
- After a gnome-shell crash (check `coredumpctl list`), GNOME sets `org.gnome.shell disable-user-extensions` to true, so all extensions stop ("many things stopped working"). Turn it back on with `gsettings set org.gnome.shell disable-user-extensions false`; `apply.sh` does this too. Known crash: mutter 51.1 segfaults in `touch_can_grab_surface` when a touch swipe hits a window's resize edge.
- If an extension breaks the session: log in via TTY (`Ctrl+Alt+F3`) and run `gnome-extensions disable <uuid>` or `gsettings set org.gnome.shell disable-user-extensions true`

## Theming & look (making the desktop pretty)
1. **Backup first, every session**: `dconf dump / > ~/gnome-backup-$(date +%F-%H%M).ini` — restore with `dconf load / < file`.
2. **Look before changing**: ask the user for a screenshot of the real desktop, and use the nested-session screenshots described above to check your own changes before handing them over.
3. **Ask for a direction** if none is given (e.g. dark/minimal/Hyprland-like, macOS-like, colorful) or for a reference screenshot.
4. **Building blocks**:
   - Dark mode & accent: `gsettings set org.gnome.desktop.interface color-scheme prefer-dark`, `... accent-color <blue|teal|green|yellow|orange|red|pink|purple|slate>`
   - Extensions from extensions.gnome.org: check GNOME 51 support first (`https://extensions.gnome.org/extension-info/?uuid=<uuid>`), then let GNOME install it with a confirmation dialog for the user: `gdbus call --session --dest org.gnome.Shell.Extensions --object-path /org/gnome/Shell/Extensions --method org.gnome.Shell.Extensions.InstallRemoteExtension <uuid>` (it returns "NoReply" but installs and enables). Downloading and running the zip directly was blocked by the permission check. Read settings with `gsettings --schemadir <ext>/schemas list-recursively <schema>` and check new shortcuts for clashes.
   - Shell theme (needs User Themes): `gsettings set org.gnome.shell.extensions.user-theme name '<Theme>'`
   - GTK theme / icons / cursor / fonts: `org.gnome.desktop.interface` keys `gtk-theme`, `icon-theme`, `cursor-theme`, `font-name`, `monospace-font-name`. Themes go to `~/.themes` or `~/.local/share/themes`, icons to `~/.local/share/icons`.
   - Wallpaper: `org.gnome.desktop.background picture-uri` and `picture-uri-dark` (`file:///path`)
   - Prefer packaged options (`dnf`: e.g. `papirus-icon-theme`) and well-known GitHub repos (WhiteSur, Orchis, Colloid, Fluent, Bibata). Show the repo and the install command before running any third-party `install.sh`.
5. **Limits to tell the user**: on Wayland, newly installed extensions usually only load after logging out and back in — ask the user to do that, then continue. libadwaita apps largely ignore GTK themes; use the accent color for them instead.

## Admin rights
- `sudo` cannot ask for a password from this session (also not with `!`). Use `pkexec <command>` instead: the user gets a password dialog for each call (tested and working).
- Before calling it, say what the command does. The "ask before" ground rule applies to `pkexec` too. Add `-y` to `dnf` only after the user has agreed to the exact transaction.
- Never set up passwordless sudo.
- Root-only files (grub.cfg, initramfs, EFI) can be read with a read-only `pkexec` call; say that it only reads.
- Interactive logins (`gh auth login`) are run by the user.

## Troubleshooting toolbox
- Logs for this boot: `journalctl -b -p warning`; previous boot: `journalctl -b -1 -p err`
- Crashes: `coredumpctl list`, `coredumpctl info <pid>`
- Services: `systemctl status <svc>`, user services: `systemctl --user ...`
- Hardware/drivers: `lspci -k`, `lsusb`, `dmesg | tail -50`, `sudo dmesg -w`
- Power/battery: `upower -d`, `powerprofilesctl get|set balanced|power-saver|performance`
- Disk: `df -h`, `du -sh ~/.cache/*`; Btrfs is Fedora's default filesystem: `sudo btrfs filesystem usage /`
- SELinux denials (don't disable SELinux): `sudo ausearch -m avc -ts recent`, explain with `sealert`

## Dotfiles
- Keep configs the user cares about versioned in `~/dotfiles` (git) and symlinked into place.
- When you change a tracked config, mention that it should be committed.

## How to answer
- Short summary of what you found → proposed change → exact commands → how to verify → how to undo.
- Reply in German unless asked otherwise. Keep it short; the user often answers with one word, so end with one clear question when a decision is needed.
- When something needs a logout to load, say so; Super+L (lock) is not enough. Logout is in the launcher (type "logout").
