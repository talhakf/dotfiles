import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

const COLUMNS = 12;
const MAX_RESULTS = 80;
const COMMON = [...'😀😂🤣😊😍😘😎🤔😅😉🙂😭😡🥳😴🤯👍👎👌🙏👏💪🤝👋🔥✨🎉💯✅❌⚠🚀💡📌📎📅🐛💻☕🍕❤💔⭐👀🙈🤷🤦😬'];

// Symbols without default emoji presentation need a variation selector
const present = char => /\p{Emoji_Presentation}/u.test(char) ? char : `${char}️`;

// Keywords in English and German from the system's CLDR data
function loadEmojis() {
    const emojis = new Map();
    for (const lang of ['en', 'de']) {
        const file = Gio.File.new_for_path(
            `/usr/share/unicode/cldr/common/annotations/${lang}.xml`);
        if (!file.query_exists(null))
            continue;
        const xml = new TextDecoder().decode(file.load_contents(null)[1]);
        for (const [, char, text] of xml.matchAll(/<annotation cp="([^"]+)"[^>]*>([^<]*)</g)) {
            if (/^[\x00-\xff]|\p{Emoji_Modifier}/u.test(char) ||
                !/\p{Extended_Pictographic}/u.test(char))
                continue;
            emojis.set(char, `${emojis.get(char) ?? ''} | ${text.toLowerCase()}`);
        }
    }
    return emojis;
}

export class EmojiPicker {
    constructor() {
        this._dialog = null;
        this._emojis = null;
        this._timeout = 0;
    }

    destroy() {
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        this._dialog?.destroy();
        this._dialog = null;
    }

    // Always copy; also type into the focused text field if there is one
    _insert(text) {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
        if (this._timeout)
            GLib.source_remove(this._timeout);
        // Wait until focus is back in the window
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
        this._emojis ??= loadEmojis();

        const dialog = new ModalDialog.ModalDialog({styleClass: 'omarchy-launcher'});
        const entry = new St.Entry({
            style_class: 'omarchy-launcher-entry',
            hint_text: 'Search emoji…',
            can_focus: true,
            x_expand: true,
        });
        const grid = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        const scroll = new St.ScrollView({
            style_class: 'omarchy-launcher-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            child: grid,
        });
        dialog.contentLayout.add_child(entry);
        dialog.contentLayout.add_child(new St.Widget({style_class: 'omarchy-launcher-separator'}));
        dialog.contentLayout.add_child(scroll);

        let cells = [];
        let selected = 0;

        const select = index => {
            if (index < 0 || index >= cells.length)
                return;
            cells[selected]?.button.remove_style_pseudo_class('selected');
            selected = index;
            cells[selected].button.add_style_pseudo_class('selected');
            const row = cells[selected].button.get_parent();
            const adjustment = scroll.vadjustment;
            const box = row.get_allocation_box();
            if (box.y1 < adjustment.value)
                adjustment.value = box.y1;
            else if (box.y2 > adjustment.value + adjustment.page_size)
                adjustment.value = box.y2 - adjustment.page_size;
        };

        const choose = char => {
            dialog.close();
            this._insert(char);
        };

        const render = () => {
            const query = entry.get_text().trim().toLowerCase();
            const chars = query
                ? [...this._emojis]
                    .filter(([, words]) => words.includes(query))
                    // Matches at the start of a keyword come first
                    .sort((a, b) => b[1].includes(`| ${query}`) - a[1].includes(`| ${query}`))
                    .slice(0, MAX_RESULTS)
                    .map(([char]) => char)
                : COMMON;

            grid.destroy_all_children();
            let row;
            cells = chars.map((char, i) => {
                if (i % COLUMNS === 0) {
                    row = new St.BoxLayout();
                    grid.add_child(row);
                }
                const text = present(char);
                const button = new St.Button({
                    style_class: 'omarchy-emoji',
                    label: text,
                });
                button.connect('clicked', () => choose(text));
                row.add_child(button);
                return {button, text};
            });
            scroll.vadjustment.value = 0;
            selected = 0;
            select(0);
        };

        const steps = new Map([
            [Clutter.KEY_Left, -1], [Clutter.KEY_Right, 1],
            [Clutter.KEY_Up, -COLUMNS], [Clutter.KEY_Down, COLUMNS],
            [Clutter.KEY_Tab, 1], [Clutter.KEY_ISO_Left_Tab, -1],
        ]);
        const keys = new Clutter.KeyController();
        keys.connect('key-press', () => {
            const [, symbol] = keys.get_key();
            if (symbol === Clutter.KEY_Escape)
                dialog.close();
            else if (steps.has(symbol))
                select(selected + steps.get(symbol));
            else if ([Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(symbol) && cells[selected])
                choose(cells[selected].text);
            else
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        });
        entry.clutter_text.add_action_full('emoji-keys', Clutter.EventPhase.CAPTURE, keys);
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
