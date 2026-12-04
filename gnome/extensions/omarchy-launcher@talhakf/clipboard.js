import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

// Limits keep the history file small (well under 1 MB)
const MAX_ITEMS = 30;
const MAX_PINNED = 20;
const MAX_LENGTH = 20000;
// Password managers mark secrets with this type; never keep them
const SECRET_HINT = 'x-kde-passwordManagerHint';
// History survives restarts; the file is readable by the user only
const HISTORY_FILE = GLib.build_filenamev([GLib.get_user_data_dir(), 'omarchy', 'clipboard-history.json']);

function ago(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1)
        return 'just now';
    if (minutes < 60)
        return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

// Text clipboard history with pinned entries, saved across restarts
export class ClipboardHistory {
    constructor() {
        this._items = this._load();
        this._dialog = null;
        this._timeout = 0;
        this._selection = global.display.get_selection();
        this._selection.connectObject('owner-changed',
            (_selection, type, source) => this._onChange(type, source), this);
    }

    destroy() {
        this._selection.disconnectObject(this);
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        this._dialog?.destroy();
        this._dialog = null;
        this._items = [];
    }

    _load() {
        try {
            const [, bytes] = Gio.File.new_for_path(HISTORY_FILE).load_contents(null);
            const items = JSON.parse(new TextDecoder().decode(bytes))
                .filter(item => typeof item.text === 'string' && item.text.length <= MAX_LENGTH)
                .map(item => ({text: item.text, time: item.time ?? Date.now(), pinned: !!item.pinned}));
            this._items = items;
            this._trim();
            return this._items;
        } catch {
            return [];
        }
    }

    _save() {
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(HISTORY_FILE), 0o700);
            Gio.File.new_for_path(HISTORY_FILE).replace_contents(
                new TextEncoder().encode(JSON.stringify(this._items)), null, false,
                Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (e) {
            console.error(`Clipboard history not saved: ${e}`);
        }
    }

    // Pinned entries first (in pin order), then the most recent ones
    _sorted() {
        return [...this._items.filter(item => item.pinned), ...this._items.filter(item => !item.pinned)];
    }

    _togglePin(item) {
        item.pinned = !item.pinned;
        if (item.pinned) {
            this._items = [...this._items.filter(other => other !== item && other.pinned), item,
                ...this._items.filter(other => other !== item && !other.pinned)];
        }
        this._trim();
        this._save();
    }

    _delete(item) {
        this._items = this._items.filter(other => other !== item);
        this._save();
    }

    // Over the pin limit, the oldest pins become normal entries again
    _trim() {
        const pins = this._items.filter(item => item.pinned);
        pins.slice(0, Math.max(0, pins.length - MAX_PINNED)).forEach(item => (item.pinned = false));
        let recent = 0;
        this._items = this._items.filter(item => item.pinned || recent++ < MAX_ITEMS);
    }

    _onChange(type, source) {
        if (type !== Meta.SelectionType.SELECTION_CLIPBOARD || !source)
            return;
        if (source.get_mimetypes().includes(SECRET_HINT))
            return;
        St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_clipboard, text) => {
            if (!text?.trim() || text.length > MAX_LENGTH)
                return;
            const pinned = this._items.find(item => item.pinned && item.text === text);
            if (pinned)
                return;
            this._items = [{text, time: Date.now(), pinned: false},
                ...this._items.filter(item => item.text !== text)];
            this._trim();
            this._save();
        });
    }

    // Put the entry on the clipboard and type it into the focused text field
    _paste(text) {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._timeout = 0;
            if (Main.inputMethod.currentFocus)
                Main.inputMethod.commit(text);
            return GLib.SOURCE_REMOVE;
        });
    }

    open() {
        if (this._dialog)
            return;

        const dialog = new ModalDialog.ModalDialog({styleClass: 'omarchy-launcher'});
        const entry = new St.Entry({
            style_class: 'omarchy-launcher-entry',
            hint_text: 'Search clipboard history…',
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

        const keycap = text => new St.Label({
            style_class: 'omarchy-keycap',
            text,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const footer = new St.BoxLayout({style_class: 'omarchy-launcher-footer', x_expand: true});
        footer.add_child(new St.Icon({
            style_class: 'omarchy-launcher-footer-icon',
            icon_name: 'edit-paste-symbolic',
            icon_size: 14,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        footer.add_child(new St.Label({
            style_class: 'omarchy-launcher-footer-title',
            text: 'Clipboard History',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        footer.add_child(new St.Label({
            style_class: 'omarchy-launcher-footer-action',
            text: 'Paste',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        footer.add_child(keycap('↵'));
        const divider = () => new St.Widget({
            style_class: 'omarchy-launcher-divider',
            y_align: Clutter.ActorAlign.CENTER,
        });
        const pinLabel = new St.Label({
            style_class: 'omarchy-launcher-footer-title',
            text: 'Pin',
            y_align: Clutter.ActorAlign.CENTER,
        });
        for (const [label, ...caps] of [[pinLabel, 'ctrl', 'P'],
            [new St.Label({style_class: 'omarchy-launcher-footer-title', text: 'Delete',
                y_align: Clutter.ActorAlign.CENTER}), 'ctrl', 'D']]) {
            footer.add_child(divider());
            footer.add_child(label);
            caps.forEach(text => footer.add_child(keycap(text)));
        }
        footer.add_child(divider());
        const closeBox = new St.BoxLayout({style_class: 'omarchy-launcher-back-box'});
        closeBox.add_child(new St.Label({text: 'Close', y_align: Clutter.ActorAlign.CENTER}));
        closeBox.add_child(keycap('esc'));
        const close = new St.Button({style_class: 'omarchy-launcher-back', child: closeBox});
        close.connect('clicked', () => dialog.close());
        footer.add_child(close);

        dialog.contentLayout.add_child(entry);
        dialog.contentLayout.add_child(new St.Widget({style_class: 'omarchy-launcher-separator'}));
        dialog.contentLayout.add_child(scroll);
        dialog.contentLayout.add_child(footer);

        let rows = [];
        let selected = 0;

        const select = index => {
            if (!rows.length)
                return;
            rows[selected]?.button.remove_style_pseudo_class('selected');
            selected = (index + rows.length) % rows.length;
            rows[selected].button.add_style_pseudo_class('selected');
            pinLabel.text = rows[selected].item.pinned ? 'Unpin' : 'Pin';
            ensureActorVisibleInScrollView(scroll, rows[selected].button);
        };

        const choose = text => {
            dialog.close();
            this._paste(text);
        };

        const iconButton = (icon, action) => {
            const button = new St.Button({
                style_class: 'omarchy-clip-action',
                child: new St.Icon({icon_name: icon, icon_size: 14}),
                y_align: Clutter.ActorAlign.CENTER,
            });
            button.connect('clicked', action);
            return button;
        };

        const render = (keep = 0) => {
            const query = entry.get_text().trim().toLowerCase();
            list.destroy_all_children();
            rows = [];
            selected = 0;
            const items = this._sorted().filter(item => item.text.toLowerCase().includes(query));
            let section = null;
            for (const item of items) {
                const title = item.pinned ? 'Pinned' : 'Recent';
                if (title !== section) {
                    list.add_child(new St.Label({style_class: 'omarchy-launcher-section', text: title}));
                    section = title;
                }
                const box = new St.BoxLayout({style_class: 'omarchy-launcher-box', x_expand: true});
                box.add_child(new St.Icon({
                    style_class: item.pinned ? 'omarchy-clip-pinned' : null,
                    icon_name: item.pinned ? 'view-pin-symbolic' : 'edit-paste-symbolic',
                    icon_size: 16,
                }));
                const label = new St.Label({
                    style_class: 'omarchy-launcher-title',
                    text: item.text.replace(/\s+/g, ' ').trim().slice(0, 300),
                    x_expand: true,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                box.add_child(label);
                box.add_child(new St.Label({
                    style_class: 'omarchy-launcher-subtitle',
                    text: item.pinned ? 'Pinned' : ago(item.time),
                    y_align: Clutter.ActorAlign.CENTER,
                }));
                const index = rows.length;
                box.add_child(iconButton('view-pin-symbolic', () => pin(index)));
                box.add_child(iconButton('user-trash-symbolic', () => remove(index)));
                const button = new St.Button({style_class: 'omarchy-launcher-row', child: box, x_expand: true});
                button.connect('clicked', () => choose(item.text));
                button.connect('notify::hover', () => button.hover && select(index));
                list.add_child(button);
                rows.push({button, item});
            }
            if (!rows.length) {
                list.add_child(new St.Label({
                    style_class: 'omarchy-launcher-empty',
                    text: this._items.length ? 'No results' : 'Nothing copied yet',
                    x_align: Clutter.ActorAlign.CENTER,
                }));
            }
            if (!keep)
                scroll.vadjustment.value = 0;
            select(Math.min(keep, Math.max(rows.length - 1, 0)));
        };

        const pin = index => {
            const row = rows[index];
            if (!row)
                return;
            this._togglePin(row.item);
            const item = row.item;
            render(0);
            select(Math.max(rows.findIndex(other => other.item === item), 0));
            entry.clutter_text.grab_key_focus();
        };

        const remove = index => {
            const row = rows[index];
            if (!row)
                return;
            this._delete(row.item);
            render(index);
            entry.clutter_text.grab_key_focus();
        };

        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            const [, symbol] = keys.get_key();
            const [, pressed, latched, locked] = keys.get_state();
            const ctrl = (pressed | latched | locked) & Clutter.ModifierType.CONTROL_MASK;
            if (ctrl && (symbol === Clutter.KEY_p || symbol === Clutter.KEY_P))
                pin(selected);
            else if (ctrl && (symbol === Clutter.KEY_d || symbol === Clutter.KEY_D))
                remove(selected);
            else if (symbol === Clutter.KEY_Escape)
                dialog.close();
            else if (symbol === Clutter.KEY_Down || symbol === Clutter.KEY_Tab)
                select(selected + 1);
            else if (symbol === Clutter.KEY_Up || symbol === Clutter.KEY_ISO_Left_Tab)
                select(selected - 1);
            else if ([Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(symbol) && rows[selected])
                choose(rows[selected].item.text);
            else
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        });
        entry.clutter_text.add_action_full('clipboard-keys', Clutter.EventPhase.CAPTURE, keys);
        entry.clutter_text.connect('text-changed', () => render());

        dialog.buttonLayout.hide();
        dialog.setInitialKeyFocus(entry.clutter_text);
        dialog.connect('destroy', () => (this._dialog = null));
        this._dialog = dialog;
        render();
        if (!dialog.open())
            dialog.destroy();
    }
}
