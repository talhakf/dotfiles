import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BLUR_RADIUS = 40;
// Dim the blurred wallpaper in dark mode only
const BLUR_BRIGHTNESS = {dark: 0.7, light: 1.0};
const EFFECT = 'omarchy-blur';
// Shell animations run at twice the speed; apps and websites keep theirs
const ANIMATION_SPEED = 0.5;

// Styles come from stylesheet.css. The code blurs the desktop wallpaper
// while the active workspace shows at least one window.
export default class OmarchyLook extends Extension {
    enable() {
        this._blurred = false;
        this._idle = 0;
        this._group = Main.layoutManager._backgroundGroup;
        this._group.connectObject('child-added', (_group, actor) => this._addEffect(actor), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._updateBrightness(), this);

        // GNOME's own light switch writes 'default', which turns apps light but
        // leaves the shell dark; use 'prefer-light' so everything matches
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._interface.connectObject('changed::color-scheme', () => this._normalizeScheme(), this);
        this._normalizeScheme();
        St.Settings.get().slow_down_factor = ANIMATION_SPEED;
        for (const actor of this._group)
            this._addEffect(actor);

        global.workspace_manager.connectObject('active-workspace-changed', () => this._queue(), this);
        global.display.connectObject(
            'restacked', () => this._queue(),
            'window-created', (_display, window) => this._watch(window),
            this);
        for (const actor of global.get_window_actors())
            this._watch(actor.meta_window);
        this._queue();
    }

    disable() {
        this._group.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        this._interface.disconnectObject(this);
        this._interface = null;
        St.Settings.get().slow_down_factor = 1;
        global.workspace_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        for (const actor of global.get_window_actors())
            actor.meta_window.disconnectObject(this);
        if (this._idle)
            GLib.source_remove(this._idle);
        this._idle = 0;
        for (const actor of this._group)
            actor.remove_effect_by_name(EFFECT);
        this._group = null;
    }

    _watch(window) {
        window.connectObject('notify::minimized', () => this._queue(), this);
        this._queue();
    }

    _addEffect(actor) {
        if (actor.get_effect(EFFECT))
            return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        actor.add_effect_with_name(EFFECT, new Shell.BlurEffect({
            radius: BLUR_RADIUS * scale,
            brightness: BLUR_BRIGHTNESS[Main.getStyleVariant()] ?? 0.7,
            mode: Shell.BlurMode.ACTOR,
            enabled: this._blurred,
        }));
    }

    _normalizeScheme() {
        if (this._interface.get_string('color-scheme') === 'default')
            this._interface.set_string('color-scheme', 'prefer-light');
    }

    _updateBrightness() {
        const brightness = BLUR_BRIGHTNESS[Main.getStyleVariant()] ?? 0.7;
        for (const actor of this._group)
            actor.get_effect(EFFECT)?.set({brightness});
    }

    _queue() {
        this._idle ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._update();
            return GLib.SOURCE_REMOVE;
        });
    }

    _update() {
        const workspace = global.workspace_manager.get_active_workspace();
        const blurred = workspace.list_windows().some(window =>
            !window.minimized &&
            !window.skip_taskbar &&
            window.get_window_type() === Meta.WindowType.NORMAL);
        if (blurred === this._blurred)
            return;
        this._blurred = blurred;
        for (const actor of this._group) {
            const effect = actor.get_effect(EFFECT);
            if (effect)
                effect.enabled = blurred;
        }
    }
}
