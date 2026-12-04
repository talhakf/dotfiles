import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const BINARY = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'herdr']);
const CONFIG = GLib.build_filenamev([GLib.get_user_config_dir(), 'herdr', 'config.toml']);
const NAMES = {ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', tab: 'Tab', minus: '-', enter: 'Enter',
    up: '↑', down: '↓', left: '←', right: '→', '1..9': '1…9'};

// Reads `action = "binding"` lines of the [keys] table; the default config
// lists every action as a commented line, the user config overrides them.
function readKeys(text, commented) {
    const keys = new Map();
    let inKeys = false;
    for (const raw of text.split('\n')) {
        let line = raw.trim();
        if (commented)
            line = line.replace(/^#\s?/, '');
        else if (line.startsWith('#'))
            continue;
        if (line.startsWith('[')) {
            inKeys = line === '[keys]';
            continue;
        }
        const match = inKeys && line.match(/^([a-z_]+)\s*=\s*["']([^"']*)["']/);
        // `type = ...` lines only describe custom commands
        if (match && match[1] !== 'type')
            keys.set(match[1], match[2]);
    }
    return keys;
}

const capsOf = (binding, prefix) => binding.split('+').flatMap(part =>
    part === 'prefix' ? [prefix] : [NAMES[part] ?? (part.length === 1 ? part.toUpperCase() : part)]);

function run(argv) {
    const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    return new Promise((resolve, reject) => proc.communicate_utf8_async(null, null, (p, res) => {
        try {
            resolve(p.communicate_utf8_finish(res)[1]);
        } catch (e) {
            reject(e);
        }
    }));
}

// Returns [[searchText, title, keycaps], ...] in Herdr's own order
export async function loadHerdrKeys() {
    const keys = readKeys(await run([BINARY, '--default-config']), true);
    try {
        const [, bytes] = Gio.File.new_for_path(CONFIG).load_contents(null);
        for (const [action, binding] of readKeys(new TextDecoder().decode(bytes), false))
            keys.set(action, binding);
    } catch {}
    const prefix = capsOf(keys.get('prefix') ?? 'ctrl+b', '').join('+');
    keys.delete('prefix');
    const items = [[`prefix ${prefix}`, 'Prefix (press first)', [prefix]]];
    for (const [action, binding] of keys) {
        if (!binding)
            continue;
        const name = action.replace(/^navigate_/, '').replace(/_/g, ' ');
        const title = (action.startsWith('navigate_') ? `Navigate mode: ${name}` : name)
            .replace(/^./, c => c.toUpperCase());
        const caps = capsOf(binding, prefix);
        items.push([caps.join(' '), title, caps]);
    }
    return items;
}
