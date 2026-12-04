import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

// The scratchpad works like a hidden workspace laid over the current one:
// Super+S shows its windows large and side by side above a dimmed desktop,
// Super+Alt+S sends the focused window there, Super+Shift+1…5 moves it out to
// a workspace. Windows opened while it is shown go into it. It hides again on
// a workspace switch, on Super+S, or by clicking the dimmed area.
const GAP = 10;
const MOSAIC = 'gnome-mosaic@jardon.github.com';
const ICON = 'view-dual-symbolic';
const WORKSPACE_KEYS = 10;

export default class OmarchyScratchpad extends Extension {
    enable() {
        this._windows = [];
        this._shown = false;
        this._dim = null;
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

        // Moving a scratchpad window to a workspace takes it out first
        for (let n = 1; n <= WORKSPACE_KEYS; n++) {
            Main.wm.setCustomKeybindingHandler(`move-to-workspace-${n}`, Shell.ActionMode.NORMAL,
                (display, window, event, binding) => {
                    if (window && this._windows.includes(window))
                        this._release(window);
                    Main.wm._showWorkspaceSwitcher(display, window, event, binding);
                });
        }

        global.workspace_manager.connectObject('active-workspace-changed', () => this._hide(), this);
        global.display.connectObject(
            'restacked', () => this._placeDim(),
            'window-created', (_display, window) => this._onWindowCreated(window),
            this);
        this._update();
    }

    disable() {
        Main.wm.removeKeybinding('toggle-scratchpad');
        Main.wm.removeKeybinding('move-to-scratchpad');
        const original = Main.wm._showWorkspaceSwitcher.bind(Main.wm);
        for (let n = 1; n <= WORKSPACE_KEYS; n++)
            Meta.keybindings_set_custom_handler(`move-to-workspace-${n}`, original);
        global.workspace_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        this._removeDim();
        for (const window of this._windows) {
            window.disconnectObject(this);
            window.unmake_above();
        }
        this._windows = null;
        this._button.destroy();
        this._button = null;
        this._count = null;
        this._keyboard = null;
    }

    _toggle() {
        if (this._shown)
            this._hide();
        else
            this._show();
    }

    _show() {
        if (!this._windows.length)
            return;
        this._shown = true;
        this._layout();
        this._addDim();
        this._windows.at(-1).activate(global.get_current_time());
        this._update();
    }

    _hide() {
        if (!this._shown)
            return;
        this._shown = false;
        this._removeDim();
        this._windows.forEach(window => window.minimize());
        this._update();
    }

    // Side by side over the whole work area, with gaps like the tiled desktop
    _layout() {
        const workspace = global.workspace_manager.get_active_workspace();
        const area = workspace.get_work_area_for_monitor(global.display.get_current_monitor());
        const count = this._windows.length;
        const width = Math.floor((area.width - GAP * (count + 1)) / count);
        this._windows.forEach((window, i) => {
            window.change_workspace(workspace);
            window.unminimize();
            window.make_above();
            if (window.is_maximized())
                window.unmaximize();
            window.move_resize_frame(false, area.x + GAP + i * (width + GAP), area.y + GAP,
                width, area.height - 2 * GAP);
        });
    }

    _addDim() {
        if (this._dim)
            return;
        const monitor = Main.layoutManager.currentMonitor;
        this._dim = new St.Widget({
            style_class: 'omarchy-scratchpad-dim',
            reactive: true,
            x: monitor.x,
            y: monitor.y,
            width: monitor.width,
            height: monitor.height,
        });
        this._dim.connect('button-press-event', () => {
            this._hide();
            return Clutter.EVENT_STOP;
        });
        this._dim.connect('touch-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.TOUCH_BEGIN)
                this._hide();
            return Clutter.EVENT_STOP;
        });
        global.window_group.add_child(this._dim);
        this._placeDim();
    }

    _removeDim() {
        this._dim?.destroy();
        this._dim = null;
    }

    // Keep the dim layer directly below the lowest scratchpad window
    _placeDim() {
        if (!this._dim)
            return;
        const actors = this._windows.map(window => window.get_compositor_private()).filter(Boolean);
        const children = global.window_group.get_children();
        const lowest = actors.sort((a, b) => children.indexOf(a) - children.indexOf(b))[0];
        if (lowest && lowest.get_parent() === global.window_group)
            global.window_group.set_child_below_sibling(this._dim, lowest);
    }

    _move() {
        const window = global.display.focus_window;
        if (!window || window.get_window_type() !== Meta.WindowType.NORMAL)
            return;
        if (this._windows.includes(window)) {
            this._notify('Super+Shift+1…5 moves it to a workspace');
            return;
        }
        this._adopt(window);
        this._notify('Moved to scratchpad');
    }

    // New windows join the scratchpad while it is shown (dialogs stay normal)
    _onWindowCreated(window) {
        if (!this._shown || window.get_window_type() !== Meta.WindowType.NORMAL ||
            window.get_transient_for() !== null)
            return;
        const actor = window.get_compositor_private();
        if (!actor)
            return;
        const id = actor.connect('first-frame', () => {
            actor.disconnect(id);
            if (this._shown && !this._windows.includes(window))
                this._adopt(window);
        });
    }

    _adopt(window) {
        this._windows.push(window);
        window.connectObject('unmanaged', () => {
            this._forget(window);
            if (this._shown)
                this._windows.length ? this._layout() : this._hide();
            this._update();
        }, this);
        this._toggleMosaicFloating(window, () => {
            if (this._shown) {
                this._layout();
                this._placeDim();
            } else {
                window.minimize();
            }
        });
        this._update();
    }

    // Out of the scratchpad: normal window again, tiled by Mosaic
    _release(window) {
        this._forget(window);
        window.unmake_above();
        this._toggleMosaicFloating(window);
        if (this._shown)
            this._windows.length ? this._layout() : this._hide();
        this._update();
    }

    _forget(window) {
        window.disconnectObject(this);
        this._windows = this._windows.filter(other => other !== window);
    }

    _update() {
        if (!this._button)
            return;
        this._button.visible = this._windows.length > 0;
        this._count.text = `${this._windows.length}`;
        if (this._shown)
            this._button.add_style_pseudo_class('checked');
        else
            this._button.remove_style_pseudo_class('checked');
    }

    _notify(label) {
        Main.osdWindowManager.showOne(global.display.get_current_monitor(),
            new Gio.ThemedIcon({name: ICON}), label, null);
    }

    // Mosaic tiles every normal window; its own float toggle (Super+G by
    // default) acts on the focused window, so focus it and send that key
    // once Super, Alt and Shift are released.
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
                Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SHIFT_MASK);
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
