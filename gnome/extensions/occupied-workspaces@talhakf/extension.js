import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const STYLE = 'background-color: #3ddc84;';

export default class OccupiedWorkspaces extends Extension {
    enable() {
        this._idle = 0;
        this._dots = Main.panel.statusArea.activities.get_first_child();
        this._workspaces = [];

        const manager = global.workspace_manager;
        manager.connectObject('notify::n-workspaces', () => this._watch(), this);
        global.display.connectObject('window-created', () => this._queue(), this);
        this._dots.connectObject('child-added', () => this._queue(), this);
        this._watch();
    }

    disable() {
        global.workspace_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        this._dots.disconnectObject(this);
        this._workspaces.forEach(w => w.disconnectObject(this));
        if (this._idle)
            GLib.source_remove(this._idle);
        this._idle = 0;
        this._dots.get_children().forEach(d => d.get_first_child()?.set_style(null));
        this._dots = null;
        this._workspaces = [];
    }

    _watch() {
        this._workspaces.forEach(w => w.disconnectObject(this));
        const manager = global.workspace_manager;
        this._workspaces = Array.from({length: manager.n_workspaces},
            (_, i) => manager.get_workspace_by_index(i));
        this._workspaces.forEach(w => w.connectObject(
            'window-added', () => this._queue(),
            'window-removed', () => this._queue(),
            this));
        this._queue();
    }

    _queue() {
        this._idle ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._update();
            return GLib.SOURCE_REMOVE;
        });
    }

    _update() {
        this._dots.get_children().forEach((dot, i) => {
            const occupied = this._workspaces[i]?.list_windows()
                .some(w => !w.skip_taskbar && !w.is_on_all_workspaces());
            dot.get_first_child()?.set_style(occupied ? STYLE : null);
        });
    }
}
