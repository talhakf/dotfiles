import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {EmojiPicker} from './emoji.js';
import {ClipboardHistory} from './clipboard.js';
import {loadHerdrKeys} from './herdr.js';

// Filled from Herdr's own config each time the list opens
const HERDR_KEYS = [];

// First match wins; apps without any of these end up in "Other"
const CATEGORIES = [
    {name: 'Development', icon: 'applications-engineering-symbolic', keys: ['Development']},
    {name: 'Internet', icon: 'web-browser-symbolic', keys: ['Network']},
    {name: 'Office', icon: 'x-office-document-symbolic', keys: ['Office']},
    {name: 'Graphics', icon: 'applications-graphics-symbolic', keys: ['Graphics']},
    {name: 'Media', icon: 'applications-multimedia-symbolic', keys: ['AudioVideo', 'Audio', 'Video']},
    {name: 'Games', icon: 'applications-games-symbolic', keys: ['Game']},
    {name: 'Education', icon: 'accessories-dictionary-symbolic', keys: ['Education', 'Science']},
    {name: 'System', icon: 'applications-system-symbolic', keys: ['System', 'Settings']},
    {name: 'Utilities', icon: 'applications-utilities-symbolic', keys: ['Utility']},
    {name: 'Other', icon: 'view-more-symbolic', keys: []},
];

// Log out, restart and shut down ask for confirmation through GNOME
const POWER = [
    {name: 'Lock', icon: 'system-lock-screen-symbolic', method: 'activateLockScreen',
        keywords: ['screen', 'sperren']},
    {name: 'Suspend', icon: 'media-playback-pause-symbolic', method: 'activateSuspend',
        keywords: ['sleep', 'standby', 'ruhezustand']},
    {name: 'Log Out', icon: 'system-log-out-symbolic', method: 'activateLogout',
        keywords: ['logout', 'sign out', 'abmelden']},
    {name: 'Restart', icon: 'system-reboot-symbolic', method: 'activateRestart',
        keywords: ['reboot', 'neustart']},
    {name: 'Shut Down', icon: 'system-shutdown-symbolic', method: 'activatePowerOff',
        keywords: ['shutdown', 'power off', 'poweroff', 'herunterfahren', 'ausschalten']},
];

// Search from the start of a word only, so power actions do not clutter results
function powerScore(item, query) {
    const name = item.name.toLowerCase();
    if (name.startsWith(query))
        return 0;
    return item.keywords.some(word => word.startsWith(query)) ? 1 : null;
}

// Keep in sync with gnome/apply.sh and README.md
const KEYBINDINGS = [
    ['Super+Space', 'Launcher'],
    ['Super+K', 'Keybinding help'],
    ['Super+Return', 'Terminal'],
    ['Super+Shift+B', 'Browser'],
    ['Super+Shift+F', 'Files'],
    ['Super+Ctrl+Return', 'Agents (Herdr)'],
    ['Super+Alt+Return', 'Claude Code'],
    ['Super+Ctrl+K', 'Herdr keybindings'],
    ['Super+W', 'Close window'],
    ['Super+F', 'Fullscreen'],
    ['Super+Arrows', 'Focus window'],
    ['Super+Shift+Arrows', 'Move window'],
    ['Super+Alt+Arrows', 'Resize window'],
    ['Super+J', 'Toggle split direction'],
    ['Super+G', 'Toggle floating'],
    ['Super+Y', 'Toggle tiling'],
    ['Super+T', 'Tile mode'],
    ['Super+H', 'Minimize window'],
    ['Super+1…5', 'Switch workspace'],
    ['Super+Shift+1…5', 'Move window to workspace (also out of the scratchpad)'],
    ['Super+Tab', 'Switch apps'],
    ['Super+C / X', 'Copy / cut'],
    ['Super+V', 'Paste'],
    ['Super+Shift+V', 'Clipboard history'],
    ['Super+.', 'Emoji picker'],
    ['Super+M', 'Notifications'],
    ['Super+S', 'Show or hide scratchpad'],
    ['Super+Alt+S', 'Move window to scratchpad'],
    ['Super+Alt+Space', 'Install packages (Flathub and Fedora)'],
    ['Super+L', 'Lock screen'],
    ['Super+Ctrl+Space', 'Switch keyboard layout'],
    ['Print', 'Screenshot or screen recording'],
];

function categoryOf(app) {
    const keys = (app.get_categories?.() ?? '').split(';');
    return CATEGORIES.find(c => c.keys.some(key => keys.includes(key))) ?? CATEGORIES.at(-1);
}

// Lower score is better, null means no match
function score(app, query) {
    const name = app.get_display_name().toLowerCase();
    if (name.startsWith(query))
        return 0;
    if (name.split(/[\s-]+/).some(word => word.startsWith(query)))
        return 1;
    if (name.includes(query))
        return 2;
    const extra = [app.get_id(), app.get_description(), ...(app.get_keywords?.() ?? [])];
    return extra.some(text => text?.toLowerCase().includes(query)) ? 3 : null;
}

export default class OmarchyLauncher extends Extension {
    enable() {
        this._dialog = null;
        this._emoji = new EmojiPicker();
        Main.wm.addKeybinding('toggle-emoji', this.getSettings(),
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._emoji.open());
        this._clipboard = new ClipboardHistory();
        Main.wm.addKeybinding('toggle-clipboard', this.getSettings(),
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._clipboard.open());

        Main.wm.addKeybinding('toggle-launcher', this.getSettings(),
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._open());
        Main.wm.addKeybinding('show-keybindings', this.getSettings(),
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._open(KEYBINDINGS));
        Main.wm.addKeybinding('show-herdr-keybindings', this.getSettings(),
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._showHerdr());
    }

    disable() {
        Main.wm.removeKeybinding('toggle-launcher');
        Main.wm.removeKeybinding('show-keybindings');
        Main.wm.removeKeybinding('show-herdr-keybindings');
        Main.wm.removeKeybinding('toggle-emoji');
        Main.wm.removeKeybinding('toggle-clipboard');
        this._clipboard.destroy();
        this._clipboard = null;
        this._emoji.destroy();
        this._emoji = null;
        this._dialog?.destroy();
        this._dialog = null;
    }

    // Always a new window when the app supports it (like Omarchy); apps that
    // only allow one window, such as music players, are brought to the front
    _launch(appInfo) {
        const app = Shell.AppSystem.get_default().lookup_app(appInfo.get_id());
        if (!app)
            return;
        // Nautilus 51.1 crashes when started without arguments while it is
        // showing a file chooser for another app (the chooser disappears), so
        // ask it for a new window explicitly
        if (appInfo.get_id() === 'org.gnome.Nautilus.desktop') {
            try {
                Gio.Subprocess.new(['nautilus', '--new-window'], Gio.SubprocessFlags.NONE);
                return;
            } catch (e) {
                console.error(`omarchy-launcher: nautilus --new-window failed: ${e.message}`);
            }
        }
        if (app.get_n_windows() > 0 && app.can_open_new_window())
            app.open_new_window(-1);
        else
            app.activate();
    }

    async _showHerdr() {
        try {
            HERDR_KEYS.splice(0, HERDR_KEYS.length, ...await loadHerdrKeys());
        } catch (e) {
            console.error(`Herdr keybindings unavailable: ${e}`);
            HERDR_KEYS.length = 0;
        }
        this._open(HERDR_KEYS);
    }

    _open(initial = null) {
        if (this._dialog)
            return;

        const dialog = new ModalDialog.ModalDialog({styleClass: 'omarchy-launcher'});
        const entry = new St.Entry({
            style_class: 'omarchy-launcher-entry',
            can_focus: true,
            x_expand: true,
        });
        const list = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'omarchy-launcher-list',
        });
        const scroll = new St.ScrollView({
            style_class: 'omarchy-launcher-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            child: list,
        });

        // Action bar: title on the left, primary action and back on the right
        const keycap = text => new St.Label({
            style_class: 'omarchy-keycap',
            text,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const footer = new St.BoxLayout({style_class: 'omarchy-launcher-footer', x_expand: true});
        footer.add_child(new St.Icon({
            style_class: 'omarchy-launcher-footer-icon',
            icon_name: 'system-search-symbolic',
            icon_size: 14,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const footerTitle = new St.Label({
            style_class: 'omarchy-launcher-footer-title',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        footer.add_child(footerTitle);
        const footerAction = new St.Label({
            style_class: 'omarchy-launcher-footer-action',
            y_align: Clutter.ActorAlign.CENTER,
        });
        footer.add_child(footerAction);
        footer.add_child(keycap('↵'));
        footer.add_child(new St.Widget({
            style_class: 'omarchy-launcher-divider',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const backBox = new St.BoxLayout({style_class: 'omarchy-launcher-back-box'});
        const backLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        backBox.add_child(backLabel);
        backBox.add_child(keycap('esc'));
        const back = new St.Button({style_class: 'omarchy-launcher-back', child: backBox});
        footer.add_child(back);

        dialog.contentLayout.add_child(entry);
        dialog.contentLayout.add_child(new St.Widget({style_class: 'omarchy-launcher-separator'}));
        dialog.contentLayout.add_child(scroll);
        dialog.contentLayout.add_child(footer);

        const apps = Gio.AppInfo.get_all()
            .filter(app => app.should_show())
            .sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
        let rows = [];
        let selected = 0;
        let category = initial;

        const select = index => {
            if (!rows.length) {
                footerAction.text = '';
                return;
            }
            rows[selected]?.button.remove_style_pseudo_class('selected');
            selected = (index + rows.length) % rows.length;
            const row = rows[selected];
            row.button.add_style_pseudo_class('selected');
            footerAction.text = row.verb;
            ensureActorVisibleInScrollView(scroll, row.button);
        };

        const addSection = title => list.add_child(new St.Label({
            style_class: 'omarchy-launcher-section',
            text: title,
        }));

        const addRow = ({icon, title, subtitle = null, keycaps = null, verb, action, submenu = false}) => {
            const box = new St.BoxLayout({style_class: 'omarchy-launcher-box', x_expand: true});
            box.add_child(new St.Icon({...icon, icon_size: 22}));
            box.add_child(new St.Label({
                style_class: 'omarchy-launcher-title',
                text: title,
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            if (subtitle) {
                box.add_child(new St.Label({
                    style_class: 'omarchy-launcher-subtitle',
                    text: subtitle,
                    y_align: Clutter.ActorAlign.CENTER,
                }));
            }
            if (keycaps) {
                const caps = new St.BoxLayout({style_class: 'omarchy-keycaps'});
                keycaps.forEach(text => caps.add_child(keycap(text)));
                box.add_child(caps);
            }
            if (submenu) {
                box.add_child(new St.Icon({
                    style_class: 'omarchy-launcher-chevron',
                    icon_name: 'go-next-symbolic',
                    icon_size: 12,
                    y_align: Clutter.ActorAlign.CENTER,
                }));
            }
            const button = new St.Button({
                style_class: 'omarchy-launcher-row',
                child: box,
                x_expand: true,
            });
            const index = rows.length;
            button.connect('clicked', action);
            button.connect('notify::hover', () => button.hover && select(index));
            list.add_child(button);
            rows.push({button, action, verb});
        };

        const run = fn => () => {
            dialog.close();
            Main.overview.hide();
            fn();
        };

        const powerCommands = POWER.map(item => ({
            ...item,
            run: run(() => SystemActions.getDefault()[item.method]()),
        }));
        const commands = [
            {name: 'Emoji Picker', icon: 'face-smile-symbolic',
                keywords: ['emoji', 'smiley', 'symbol'], run: run(() => this._emoji.open())},
            {name: 'Clipboard History', icon: 'edit-paste-symbolic',
                keywords: ['clipboard', 'paste', 'zwischenablage'], run: run(() => this._clipboard.open())},
            {name: 'Keybindings', icon: 'input-keyboard-symbolic', submenu: true,
                keywords: ['shortcuts', 'hotkeys', 'tastenkürzel'], run: () => open(KEYBINDINGS)},
            {name: 'Install Package', icon: 'system-software-install-symbolic',
                keywords: ['install', 'package', 'dnf', 'flatpak', 'app', 'software'],
                run: run(() => Gio.Subprocess.new(['ptyxis', '-x', GLib.get_home_dir() + '/.local/bin/omarchy-install'], Gio.SubprocessFlags.NONE))},
            {name: 'Remove Package', icon: 'user-trash-symbolic',
                keywords: ['remove', 'uninstall', 'package', 'dnf', 'flatpak', 'app', 'software'],
                run: run(() => Gio.Subprocess.new(['ptyxis', '-x', GLib.get_home_dir() + '/.local/bin/omarchy-install', '--remove'], Gio.SubprocessFlags.NONE))},
            {name: 'Herdr Keybindings', icon: 'input-keyboard-symbolic',
                keywords: ['herdr', 'agents'], run: run(() => this._showHerdr())},
            {name: 'Passwordless sudo: 15 minutes', icon: 'changes-allow-symbolic',
                keywords: ['sudo', 'root', 'admin', 'passwordless'], searchOnly: true,
                run: run(() => Gio.Subprocess.new(['pkexec', '/usr/local/libexec/omarchy-sudo-grant', '15'], Gio.SubprocessFlags.NONE))},
            {name: 'Passwordless sudo: 1 hour', icon: 'changes-allow-symbolic',
                keywords: ['sudo', 'root', 'admin', 'passwordless'], searchOnly: true,
                run: run(() => Gio.Subprocess.new(['pkexec', '/usr/local/libexec/omarchy-sudo-grant', '60'], Gio.SubprocessFlags.NONE))},
            {name: 'Passwordless sudo: 8 hours', icon: 'changes-allow-symbolic',
                keywords: ['sudo', 'root', 'admin', 'passwordless'], searchOnly: true,
                run: run(() => Gio.Subprocess.new(['pkexec', '/usr/local/libexec/omarchy-sudo-grant', '480'], Gio.SubprocessFlags.NONE))},
            {name: 'Passwordless sudo: off', icon: 'changes-prevent-symbolic',
                keywords: ['sudo', 'root', 'admin', 'passwordless'], searchOnly: true,
                run: run(() => Gio.Subprocess.new(['pkexec', '/usr/local/libexec/omarchy-sudo-revoke'], Gio.SubprocessFlags.NONE))},
            {name: 'Power', icon: 'system-shutdown-symbolic', submenu: true,
                keywords: ['power'], run: () => open(POWER)},
        ];

        const appRow = app => addRow({
            icon: {gicon: app.get_icon()},
            title: app.get_display_name(),
            subtitle: 'Application',
            verb: 'Open Application',
            action: run(() => this._launch(app)),
        });
        const commandRow = item => addRow({
            icon: {icon_name: item.icon},
            title: item.name,
            subtitle: 'Command',
            verb: item.submenu ? 'Open' : 'Run Command',
            action: item.run,
            submenu: item.submenu,
        });
        const ranked = (items, rank) => items
            .map(item => ({item, rank: rank(item)}))
            .filter(result => result.rank !== null)
            .sort((a, b) => a.rank - b.rank)
            .map(result => result.item);

        const titleOf = c => c === POWER ? 'Power' : c === KEYBINDINGS ? 'Keybindings'
            : c === HERDR_KEYS ? 'Herdr Keybindings' : c.name;

        const render = () => {
            const query = entry.get_text().trim().toLowerCase();
            list.destroy_all_children();
            rows = [];
            selected = 0;

            if (category === KEYBINDINGS || category === HERDR_KEYS) {
                addSection(titleOf(category));
                category.filter(([keys, text]) => `${keys} ${text}`.toLowerCase().includes(query))
                    .forEach(([keys, text, caps]) => addRow({
                        icon: {icon_name: 'input-keyboard-symbolic'},
                        title: text,
                        keycaps: caps ?? keys.split('+'),
                        verb: 'Close',
                        action: () => dialog.close(),
                    }));
            } else if (query) {
                const foundApps = ranked(apps, app => score(app, query));
                const foundCommands = ranked([...powerCommands, ...commands],
                    item => powerScore(item, query));
                // The section with the better match goes first, so a command
                // named like the query is not pushed down by weak app matches
                const appRank = foundApps.length ? score(foundApps[0], query) : Infinity;
                const commandRank = foundCommands.length ? powerScore(foundCommands[0], query) : Infinity;
                const sections = [
                    {title: 'Applications', rank: appRank, add: () => foundApps.forEach(appRow)},
                    {title: 'Commands', rank: commandRank, add: () => foundCommands.forEach(commandRow)},
                ].filter(section => section.rank !== Infinity).sort((x, y) => x.rank - y.rank);
                for (const section of sections) {
                    addSection(section.title);
                    section.add();
                }
            } else if (category === POWER) {
                addSection('Power');
                powerCommands.forEach(commandRow);
            } else if (category) {
                addSection(category.name);
                apps.filter(app => categoryOf(app) === category).forEach(appRow);
            } else {
                const favorites = global.settings.get_strv('favorite-apps')
                    .map(id => apps.find(app => app.get_id() === id))
                    .filter(Boolean);
                if (favorites.length) {
                    addSection('Favorites');
                    favorites.forEach(appRow);
                }
                addSection('Categories');
                CATEGORIES.forEach(c => {
                    const count = apps.filter(app => categoryOf(app) === c).length;
                    if (count) {
                        addRow({
                            icon: {icon_name: c.icon},
                            title: c.name,
                            subtitle: `${count} ${count === 1 ? 'app' : 'apps'}`,
                            verb: 'Open Category',
                            action: () => open(c),
                            submenu: true,
                        });
                    }
                });
                addSection('Commands');
                commands.filter(item => !item.searchOnly).forEach(commandRow);
            }

            if (!rows.length) {
                list.add_child(new St.Label({
                    style_class: 'omarchy-launcher-empty',
                    text: 'No results',
                    x_align: Clutter.ActorAlign.CENTER,
                }));
            }

            entry.hint_text = category ? `Search ${titleOf(category)}…` : 'Search for apps and commands…';
            footerTitle.text = category ? titleOf(category) : 'Launcher';
            backLabel.text = category ? 'Back' : 'Close';
            scroll.vadjustment.value = 0;
            select(0);
        };

        const open = next => {
            category = next;
            entry.set_text('');
            render();
            entry.clutter_text.grab_key_focus();
        };

        const goBack = () => (category ? open(null) : dialog.close());
        back.connect('clicked', goBack);

        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            const [, symbol] = keys.get_key();
            if (symbol === Clutter.KEY_Escape)
                goBack();
            else if (symbol === Clutter.KEY_BackSpace && category && !entry.get_text())
                open(null);
            else if (symbol === Clutter.KEY_Down || symbol === Clutter.KEY_Tab)
                select(selected + 1);
            else if (symbol === Clutter.KEY_Up || symbol === Clutter.KEY_ISO_Left_Tab)
                select(selected - 1);
            else if ([Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(symbol))
                rows[selected]?.action();
            else
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        });
        entry.clutter_text.add_action_full('launcher-keys', Clutter.EventPhase.CAPTURE, keys);
        entry.clutter_text.connect('text-changed', render);

        // No buttons; hide the empty button area below the content
        dialog.buttonLayout.hide();
        dialog.setInitialKeyFocus(entry.clutter_text);
        dialog.connect('destroy', () => (this._dialog = null));
        this._dialog = dialog;
        render();
        if (!dialog.open())
            dialog.destroy();
    }
}
