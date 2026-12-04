import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as GnomeSession from 'resource:///org/gnome/shell/misc/gnomeSession.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SUDO_STATE = '/run/omarchy-sudo-grant';
const SUDO_GRANT = '/usr/local/libexec/omarchy-sudo-grant';
const SUDO_REVOKE = '/usr/local/libexec/omarchy-sudo-revoke';
const SUDO_MINUTES = 60;
const HIDE_DELAY = 600;
const INHIBIT_IDLE_AND_SUSPEND = 4 | 8;

const run = argv => {
    try {
        return Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
    } catch (e) {
        console.error(`omarchy-indicators: ${e}`);
        return null;
    }
};

// Indicators next to the workspace dots. Active ones are shown; inactive ones
// appear faintly while the pointer is over the dots or the indicators. Click
// toggles; hovering shows a tooltip with name and state.
export default class OmarchyIndicators extends Extension {
    enable() {
        this._notifications = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        this._color = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'});
        this._a11y = new Gio.Settings({schema_id: 'org.gnome.desktop.a11y.applications'});
        this._session = new GnomeSession.SessionManager();
        this._inhibitCookie = null;
        this._revealed = false;
        this._hideTimeout = 0;

        this._items = [
            {
                name: 'recording', title: 'Screen recording', icon: 'media-record-symbolic',
                active: () => Main.screenshotUI.screencast_in_progress,
                toggle: () => (Main.screenshotUI.screencast_in_progress
                    ? Main.screenshotUI.stopScreencast() : Main.screenshotUI.open(1)),
            },
            {
                name: 'awake', title: 'Stay awake', icon: 'weather-clear-symbolic',
                active: () => this._inhibitCookie !== null,
                toggle: () => this._toggleAwake(),
            },
            {
                name: 'nightlight', title: 'Night light', icon: 'night-light-symbolic',
                active: () => this._color.get_boolean('night-light-enabled'),
                toggle: () => this._color.set_boolean('night-light-enabled',
                    !this._color.get_boolean('night-light-enabled')),
            },
            {
                name: 'dnd', title: 'Do not disturb', icon: 'notifications-disabled-symbolic',
                active: () => !this._notifications.get_boolean('show-banners'),
                toggle: () => this._notifications.set_boolean('show-banners',
                    !this._notifications.get_boolean('show-banners')),
            },
            {
                // On-screen keyboard for touch use; GNOME only enables it by
                // itself when it detects tablet mode
                name: 'keyboard', title: 'On-screen keyboard', icon: 'input-keyboard-symbolic',
                active: () => this._a11y.get_boolean('screen-keyboard-enabled'),
                toggle: () => this._a11y.set_boolean('screen-keyboard-enabled',
                    !this._a11y.get_boolean('screen-keyboard-enabled')),
            },
            {
                name: 'sudo', title: 'Passwordless sudo', icon: 'changes-allow-symbolic',
                active: () => this._sudoLeft() > 0,
                toggle: () => {
                    const proc = run(this._sudoLeft() > 0
                        ? ['pkexec', SUDO_REVOKE] : ['pkexec', SUDO_GRANT, `${SUDO_MINUTES}`]);
                    proc?.wait_async(null, () => this._sync());
                },
                label: () => {
                    const minutes = Math.ceil(this._sudoLeft() / 60);
                    return minutes >= 60
                        ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
                        : `${minutes}m`;
                },
            },
        ];

        this._box = new St.BoxLayout({style_class: 'omarchy-indicators', reactive: true, track_hover: true});
        for (const item of this._items) {
            const content = new St.BoxLayout({style_class: 'omarchy-indicator-content'});
            content.add_child(new St.Icon({icon_name: item.icon, style_class: 'system-status-icon'}));
            if (item.label) {
                item.text = new St.Label({y_align: Clutter.ActorAlign.CENTER});
                content.add_child(item.text);
            }
            item.button = new St.Button({
                style_class: `panel-button omarchy-indicator omarchy-indicator-${item.name}`,
                child: content,
                y_expand: true,
            });
            item.button.connect('clicked', () => {
                item.toggle();
                this._sync();
                this._showTooltip(item);
            });
            item.button.connect('notify::hover', () =>
                (item.button.hover ? this._showTooltip(item) : this._hideTooltip()));
            this._box.add_child(item.button);
        }

        this._tooltip = new St.Label({style_class: 'omarchy-tooltip', visible: false});
        Main.layoutManager.addTopChrome(this._tooltip);

        const dots = Main.panel.statusArea.activities;
        dots.container.get_parent().insert_child_above(this._box, dots.container);

        dots.connectObject('notify::hover', () => this._hover(), this);
        this._box.connectObject('notify::hover', () => this._hover(), this);
        Main.screenshotUI.connectObject('notify::screencast-in-progress', () => this._sync(), this);
        this._notifications.connectObject('changed::show-banners', () => this._sync(), this);
        this._color.connectObject('changed::night-light-enabled', () => this._sync(), this);
        this._a11y.connectObject('changed::screen-keyboard-enabled', () => this._sync(), this);
        this._monitor = Gio.File.new_for_path(SUDO_STATE).monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._monitor.connect('changed', () => this._sync());
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
            this._sync();
            return GLib.SOURCE_CONTINUE;
        });
        this._sync();
    }

    disable() {
        GLib.source_remove(this._timer);
        if (this._hideTimeout)
            GLib.source_remove(this._hideTimeout);
        this._hideTimeout = 0;
        this._monitor.cancel();
        this._monitor = null;
        Main.panel.statusArea.activities.disconnectObject(this);
        Main.layoutManager.removeChrome(this._tooltip);
        this._tooltip.destroy();
        this._tooltip = null;
        Main.screenshotUI.disconnectObject(this);
        this._notifications.disconnectObject(this);
        this._color.disconnectObject(this);
        this._a11y.disconnectObject(this);
        if (this._inhibitCookie !== null)
            this._session.UninhibitAsync(this._inhibitCookie).catch(() => {});
        this._inhibitCookie = null;
        this._box.destroy();
        this._box = null;
        this._items = null;
        this._notifications = null;
        this._color = null;
        this._a11y = null;
        this._session = null;
    }

    _sudoLeft() {
        try {
            const [, bytes] = Gio.File.new_for_path(SUDO_STATE).load_contents(null);
            const end = Number.parseInt(new TextDecoder().decode(bytes), 10) || 0;
            return end - Math.floor(Date.now() / 1000);
        } catch {
            return 0;
        }
    }

    async _toggleAwake() {
        try {
            if (this._inhibitCookie !== null) {
                await this._session.UninhibitAsync(this._inhibitCookie);
                this._inhibitCookie = null;
            } else {
                [this._inhibitCookie] = await this._session.InhibitAsync(
                    'omarchy-indicators', 0, 'Stay awake', INHIBIT_IDLE_AND_SUSPEND);
            }
        } catch (e) {
            console.error(`omarchy-indicators: ${e}`);
        }
        this._sync();
    }

    _describe(item) {
        if (!item.active())
            return `${item.title}: off`;
        return item.label ? `${item.title}: ${item.label()} left, click to end` : `${item.title}: on`;
    }

    _showTooltip(item) {
        this._tooltip.text = this._describe(item);
        this._tooltip.show();
        const [x, y] = item.button.get_transformed_position();
        const [width, height] = item.button.get_transformed_size();
        const [tipWidth] = this._tooltip.get_preferred_width(-1);
        const monitor = Main.layoutManager.primaryMonitor;
        this._tooltip.set_position(
            Math.max(monitor.x + 4, Math.min(Math.round(x + width / 2 - tipWidth / 2),
                monitor.x + monitor.width - tipWidth - 4)),
            Math.round(y + height + 6));
    }

    _hideTooltip() {
        this._tooltip.hide();
    }

    // Reveal inactive indicators while hovering; hide after a short delay so
    // the clock shifting a little does not make them flicker
    _hover() {
        const hovered = this._box.hover || Main.panel.statusArea.activities.hover;
        if (this._hideTimeout) {
            GLib.source_remove(this._hideTimeout);
            this._hideTimeout = 0;
        }
        if (hovered) {
            this._revealed = true;
            this._sync();
            return;
        }
        this._hideTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HIDE_DELAY, () => {
            this._hideTimeout = 0;
            this._revealed = false;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync() {
        if (!this._box)
            return;
        for (const item of this._items) {
            const active = item.active();
            item.button.visible = active || this._revealed;
            item.button.opacity = active ? 255 : 115;
            if (active)
                item.button.add_style_pseudo_class('on');
            else
                item.button.remove_style_pseudo_class('on');
            if (item.text) {
                item.text.visible = active;
                if (active)
                    item.text.text = item.label();
            }
        }
    }
}
