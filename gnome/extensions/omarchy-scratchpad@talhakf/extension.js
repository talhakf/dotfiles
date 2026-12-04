import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

// Share of the work area a shown scratchpad window takes
const SIZE = 0.7;
const MOSAIC = 'gnome-mosaic@jardon.github.com';
const ICON = 'view-dual-symbolic';

export default class OmarchyScratchpad extends Extension {
    enable() {
        this._windows = new Set();
        this._timeout = 0;
        this._keyboard = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const settings = this.getSettings();
        Main.wm.addKeybinding('toggle-scratchpad', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL, () => this._toggle());
        Main.wm.addKeybinding('move-to-scratchpad', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL, () => this._move());

        // Top bar indicator: icon and count, green while the scratchpad is shown
        this._button = new PanelMenu.Button(0.0, 'Scratchpad', true);
        const box = new St.BoxLayout({style_class: 'omarchy-scratchpad-indicator'});
        box.add_child(new St.Icon({icon_name: ICON, style_class: 'system-status-icon'}));
        this._count = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        box.add_child(this._count);
        this._button.add_child(box);
        this._button.connect('button-press-event', () => {
            this._toggle();
            return Clutter.EVENT_STOP;
        });
        Main.panel.addToStatusArea('omarchy-scratchpad', this._button, 1, 'left');
        global.workspace_manager.connectObject('active-workspace-changed', () => this._update(), this);
        this._update();
    }

    _update() {
        if (!this._button)
            return;
        const workspace = global.workspace_manager.get_active_workspace();
        const windows = [...this._windows];
        this._button.visible = windows.length > 0;
        this._count.text = `${windows.length}`;
        const shown = windows.some(window => !window.minimized && window.get_workspace() === workspace);
        if (shown)
            this._button.add_style_pseudo_class('checked');
        else
            this._button.remove_style_pseudo_class('checked');
    }

    _notify(label) {
        Main.osdWindowManager.showOne(global.display.get_current_monitor(),
            new Gio.ThemedIcon({name: ICON}), label, null);
    }

    disable() {
        Main.wm.removeKeybinding('toggle-scratchpad');
        Main.wm.removeKeybinding('move-to-scratchpad');
        global.workspace_manager.disconnectObject(this);
        this._button.destroy();
        this._button = null;
        this._count = null;
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        for (const window of this._windows) {
            window.disconnectObject(this);
            window.unmake_above();
        }
        this._windows = null;
        this._keyboard = null;
    }

    _move() {
        const window = global.display.focus_window;
        if (!window || window.get_window_type() !== Meta.WindowType.NORMAL)
            return;
        if (this._windows.has(window)) {
            // Back to normal: tile it again on the current workspace
            this._windows.delete(window);
            window.disconnectObject(this);
            window.unmake_above();
            this._toggleMosaicFloating(window);
            this._update();
            this._notify('Back from scratchpad');
            return;
        }
        this._windows.add(window);
        window.connectObject(
            'unmanaged', () => {
                this._windows.delete(window);
                this._update();
            },
            'notify::minimized', () => this._update(),
            this);
        this._toggleMosaicFloating(window, () => window.minimize());
        this._update();
        this._notify('Moved to scratchpad');
    }

    _toggle() {
        const workspace = global.workspace_manager.get_active_workspace();
        const windows = [...this._windows];
        if (!windows.length)
            return;
        const visible = windows.some(window =>
            !window.minimized && window.get_workspace() === workspace);
        if (visible) {
            windows.forEach(window => window.minimize());
            return;
        }
        const area = workspace.get_work_area_for_monitor(global.display.get_current_monitor());
        const width = Math.round(area.width * SIZE);
        const height = Math.round(area.height * SIZE);
        const time = global.get_current_time();
        for (const window of windows) {
            window.change_workspace(workspace);
            window.unminimize();
            window.make_above();
            if (window.is_maximized())
                window.unmaximize();
            window.move_resize_frame(false, area.x + Math.round((area.width - width) / 2),
                area.y + Math.round((area.height - height) / 2), width, height);
        }
        windows.at(-1).activate(time);
        this._update();
    }

    // Mosaic tiles every normal window; its own float toggle (Super+G by
    // default) acts on the focused window, so focus it and send that key
    // once Super and Alt are released.
    _toggleMosaicFloating(window, then = null) {
        if (Main.extensionManager.lookup(MOSAIC)?.state !== 1) {
            then?.();
            return;
        }
        window.activate(global.get_current_time());
        if (this._timeout)
            GLib.source_remove(this._timeout);
        let tries = 0;
        this._timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            const [, , mods] = global.get_pointer();
            const held = mods & (Clutter.ModifierType.MOD4_MASK | Clutter.ModifierType.SUPER_MASK |
                Clutter.ModifierType.MOD1_MASK);
            if (held && ++tries < 100)
                return GLib.SOURCE_CONTINUE;
            this._timeout = 0;
            const time = GLib.get_monotonic_time();
            const press = (key, state) => this._keyboard.notify_keyval(time, key, state);
            press(Clutter.KEY_Super_L, Clutter.KeyState.PRESSED);
            press(Clutter.KEY_g, Clutter.KeyState.PRESSED);
            press(Clutter.KEY_g, Clutter.KeyState.RELEASED);
            press(Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
            if (then) {
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
                    then();
                    return GLib.SOURCE_REMOVE;
                });
            }
            return GLib.SOURCE_REMOVE;
        });
    }
}
