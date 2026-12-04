import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const TERMINALS = /ptyxis|terminal|console|kitty|alacritty|ghostty|foot|wezterm/i;
const ACTIONS = {copy: Clutter.KEY_c, paste: Clutter.KEY_v, cut: Clutter.KEY_x};

export default class OmarchyClipboard extends Extension {
    enable() {
        this._timeout = 0;
        this._keyboard = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);

        const settings = this.getSettings();
        for (const [action, key] of Object.entries(ACTIONS)) {
            Main.wm.addKeybinding(`universal-${action}`, settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL,
                () => this._queue(action, key));
        }
    }

    disable() {
        for (const action of Object.keys(ACTIONS))
            Main.wm.removeKeybinding(`universal-${action}`);
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        this._keyboard = null;
    }

    // Wait until Super is released, otherwise the app receives Super+Ctrl+key
    _queue(action, key) {
        if (this._timeout)
            return;

        let tries = 0;
        this._timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            const [, , modifiers] = global.get_pointer();
            const held = modifiers & (Clutter.ModifierType.MOD4_MASK |
                Clutter.ModifierType.SUPER_MASK);
            if (held && ++tries < 100)
                return GLib.SOURCE_CONTINUE;
            this._timeout = 0;
            if (!held)
                this._send(action, key);
            return GLib.SOURCE_REMOVE;
        });
    }

    _send(action, key) {
        const wmClass = global.display.focus_window?.get_wm_class() ?? '';
        const terminal = TERMINALS.test(wmClass);
        // There is nothing to cut in a terminal
        if (terminal && action === 'cut')
            return;

        // Terminals use Ctrl+Shift+C/V; plain Ctrl+C stays "interrupt"
        const keys = terminal
            ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, key]
            : [Clutter.KEY_Control_L, key];
        const press = (keyval, state) => this._keyboard.notify_keyval(
            GLib.get_monotonic_time(), keyval, state);

        keys.forEach(keyval => press(keyval, Clutter.KeyState.PRESSED));
        keys.reverse().forEach(keyval => press(keyval, Clutter.KeyState.RELEASED));
    }
}
