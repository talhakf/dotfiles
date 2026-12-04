import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SUDO_STATE = '/run/omarchy-sudo-grant';
const SUDO_GRANT = '/usr/local/libexec/omarchy-sudo-grant';
const SUDO_REVOKE = '/usr/local/libexec/omarchy-sudo-revoke';
const SUDO_MINUTES = 60;
const HIDE_DELAY = 600;
const INHIBIT_IDLE_AND_SUSPEND = 4 | 8;
// In tablet mode, keep windows this far from the bottom edge so a swipe up
// from there opens the on-screen keyboard instead of resizing a window
const TABLET_BOTTOM_STRIP = 28;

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
                // On-screen keyboard: always visible because hovering is not
                // possible on a touchscreen. Tapping opens or closes it.
                name: 'keyboard', title: 'On-screen keyboard', icon: 'input-keyboard-symbolic',
                always: true,
                active: () => !!Main.keyboard.visible,
                toggle: () => this._toggleKeyboard(),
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
        Main.keyboard.connectObject('visibility-changed', () => this._sync(), this);
        this._monitor = Gio.File.new_for_path(SUDO_STATE).monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._monitor.connect('changed', () => this._sync());
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
            this._sync();
            return GLib.SOURCE_CONTINUE;
        });
        this._seat = global.stage.context.get_backend().get_default_seat();
        this._strip = null;
        this._enabledKeyboard = false;
        this._seat.connectObject('notify::touch-mode', () => {
            this._updateStrip();
            if (!this._seat.get_touch_mode())
                this._resetKeyboardSetting();
        }, this);
        Main.layoutManager.connectObject('monitors-changed', () => this._updateStrip(true), this);
        this._updateStrip();

        this._sync();
    }

    _updateStrip(rebuild = false) {
        const wanted = this._seat.get_touch_mode();
        if (this._strip && (!wanted || rebuild)) {
            Main.layoutManager.removeChrome(this._strip);
            this._strip.destroy();
            this._strip = null;
        }
        if (!wanted || this._strip)
            return;
        const monitor = Main.layoutManager.primaryMonitor;
        // Not reactive: touches fall through to the keyboard's edge gesture
        this._strip = new St.Widget({
            reactive: false,
            x: monitor.x,
            y: monitor.y + monitor.height - TABLET_BOTTOM_STRIP,
            width: monitor.width,
            height: TABLET_BOTTOM_STRIP,
        });
        Main.layoutManager.addChrome(this._strip, {affectsStruts: true, trackFullscreen: true});
    }

    disable() {
        GLib.source_remove(this._timer);
        this._seat.disconnectObject(this);
        this._resetKeyboardSetting();
        Main.layoutManager.disconnectObject(this);
        if (this._strip) {
            Main.layoutManager.removeChrome(this._strip);
            this._strip.destroy();
        }
        this._strip = null;
        this._seat = null;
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
        Main.keyboard.disconnectObject(this);
        if (this._inhibitCookie !== null)
            this._callSession('Uninhibit', new GLib.Variant('(u)', [this._inhibitCookie])).catch(() => {});
        this._inhibitCookie = null;
        this._box.destroy();
        this._box = null;
        this._items = null;
        this._notifications = null;
        this._color = null;
        this._a11y = null;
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

    _callSession(method, args) {
        return new Promise((resolve, reject) => Gio.DBus.session.call(
            'org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager',
            method, args, null, Gio.DBusCallFlags.NONE, -1, null, (bus, res) => {
                try {
                    resolve(bus.call_finish(res).deepUnpack());
                } catch (e) {
                    reject(e);
                }
            }));
    }

    // GNOME destroys and recreates its keyboard whenever the setting flips,
    // and a destroyed keyboard keeps receiving input events (it then misbehaves
    // while typing). So only enable the setting when no keyboard exists yet,
    // never on close, and turn it off once when leaving tablet mode.
    _toggleKeyboard() {
        if (Main.keyboard.visible) {
            Main.keyboard.close();
            return;
        }
        if (!Main.keyboard.keyboardActor) {
            this._enabledKeyboard = true;
            this._a11y.set_boolean('screen-keyboard-enabled', true);
        }
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            Main.keyboard.open(Main.layoutManager.bottomIndex);
            return GLib.SOURCE_REMOVE;
        });
    }

    _resetKeyboardSetting() {
        if (!this._enabledKeyboard)
            return;
        this._enabledKeyboard = false;
        this._a11y.set_boolean('screen-keyboard-enabled', false);
    }

    async _toggleAwake() {
        try {
            if (this._inhibitCookie !== null) {
                await this._callSession('Uninhibit', new GLib.Variant('(u)', [this._inhibitCookie]));
                this._inhibitCookie = null;
            } else {
                [this._inhibitCookie] = await this._callSession('Inhibit', new GLib.Variant('(susu)',
                    ['omarchy-indicators', 0, 'Stay awake', INHIBIT_IDLE_AND_SUSPEND]));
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
        this._tooltipItem = item;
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
        this._tooltipItem = null;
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
        // Keep an open tooltip in step with the state it describes
        if (this._tooltipItem && this._tooltip.visible)
            this._tooltip.text = this._describe(this._tooltipItem);
        for (const item of this._items) {
            const active = item.active();
            item.button.visible = active || this._revealed || !!item.always;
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
