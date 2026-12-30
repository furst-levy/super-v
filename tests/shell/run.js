// Runs inside a headless GNOME Shell. See tests/shell.sh.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {sleep} from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = GLib.getenv('SUPER_V_UUID');
const OUT = GLib.getenv('SUPER_V_OUT');
const TESTS = GLib.path_get_dirname(import.meta.url.replace('file://', ''));

export const METRICS = {};

const lines = [];
function report(line) {
    lines.push(line);
    GLib.file_set_contents(`${OUT}/report.txt`, `${lines.join('\n')}\n`);
}

let failures = 0;
async function test(name, run) {
    try {
        await run();
        report(`ok    ${name}`);
    } catch (e) {
        failures++;
        report(`FAIL  ${name}\n      ${e.message}\n${e.stack}`);
        await screenshot(`fail-${failures}`);
        extension()?._popup?.close();
        await sleep(200);
    }
}
function equal(actual, expected) {
    const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
    if (a !== b)
        throw new Error(`expected ${b}\n      got      ${a}`);
}
async function waitFor(what, check, timeout = 4000) {
    for (let waited = 0; waited < timeout; waited += 25) {
        if (check())
            return;
        await sleep(25);
    }
    throw new Error(`timed out waiting for ${what}`);
}

const seat = global.stage.context.get_backend().get_default_seat();
const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
const mouse = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);

const now = () => GLib.get_monotonic_time();
const press = key => keyboard.notify_keyval(now(), key, Clutter.KeyState.PRESSED);
const release = key => keyboard.notify_keyval(now(), key, Clutter.KeyState.RELEASED);
async function keys(...combo) {
    combo.forEach(press);
    await sleep(20);
    combo.toReversed().forEach(release);
    await sleep(60);
}
async function click(x, y) {
    mouse.notify_absolute_motion(now(), x, y);
    await sleep(60);
    mouse.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await sleep(30);
    mouse.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await sleep(80);
}
async function clickActor(actor) {
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    await click(x + width / 2, y + height / 2);
}
async function type(text) {
    for (const char of text)
        await keys(Clutter.unicode_to_keysym(char.codePointAt(0)));
}

const {KEY_Super_L: SUPER, KEY_Control_L: CTRL, KEY_Return: ENTER, KEY_Down: DOWN} = Clutter;
const extension = () => Main.extensionManager.lookup(UUID)?.stateObj;
const popup = () => extension()._popup;
const history = () => extension()._history.items;
const rows = () => popup()._list.get_children();
const texts = () => history().map(item => item.text ?? item.kind);

async function openPopup() {
    await keys(SUPER, Clutter.KEY_v);
    await waitFor('the panel', () => popup());
    await sleep(250);
}
async function closed() {
    await waitFor('the panel to close', () => !popup());
    await sleep(250);
}

class Client {
    constructor(appId, ...flags) {
        this.appId = appId;
        this.path = `${OUT}/${appId}-${now()}.json`;
        this.process = Gio.Subprocess.new(
            ['python3', `${TESTS}/client.py`, appId, this.path, ...flags],
            Gio.SubprocessFlags.NONE);
    }

    get state() {
        try {
            return JSON.parse(new TextDecoder().decode(GLib.file_get_contents(this.path)[1]));
        } catch {
            return {};
        }
    }

    async ready() {
        await waitFor(`${this.appId} to get the focus`, () => this.state.active, 15000);
        await sleep(300);
        return this;
    }

    async setText(text) {
        await this.selectAll();
        await keys(Clutter.KEY_BackSpace);
        await type(text);
        await waitFor(`the text ${text}`, () => this.state.text === text);
    }

    async selectAll() {
        await keys(CTRL, Clutter.KEY_a);
    }

    async copy(text) {
        await this.setText(text);
        await this.selectAll();
        await keys(CTRL, Clutter.KEY_c);
        await waitFor(`${text} in the history`, () => history()[0]?.text === text);
    }

    async quit() {
        this.process.force_exit();
        await sleep(400);
    }
}

async function screenshot(name) {
    const file = Gio.File.new_for_path(`${OUT}/${name}.png`);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shot = new Shell.Screenshot();
    await new Promise((resolve, reject) => {
        shot.screenshot(false, stream, (_source, result) => {
            try {
                shot.screenshot_finish(result);
                resolve();
            } catch (e) {
                reject(e);
            }
        });
    });
    stream.close(null);
}

const shellKeys = new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'});
const interfaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});

const groups = {};

groups.pasting = async () => {
    await test('the extension loads without errors', async () => {
        const {state, error} = Main.extensionManager.lookup(UUID);
        equal([state, error ?? ''], [1, '']);
        equal(shellKeys.get_strv('toggle-message-tray'), ['<Super>m']);
        await waitFor('the monitor', () => extension()._monitor);
    });

    await test('Super+V opens an empty panel and Escape closes it', async () => {
        await openPopup();
        equal(popup()._emptyLabel.visible, true);
        await screenshot('empty');
        await keys(Clutter.KEY_Escape);
        await closed();
    });

    const app = await new Client('test.editor').ready();

    await test('copied texts enter the history, newest first', async () => {
        await app.copy('first');
        await app.copy('second');
        await app.copy('third');
        equal(texts(), ['third', 'second', 'first']);
    });

    await test('an older text is pasted where the user was typing', async () => {
        await app.setText('start ');
        await openPopup();
        await keys(DOWN);
        await keys(DOWN);
        await keys(ENTER);
        await closed();
        await waitFor('the paste', () => app.state.text === 'start first');
        equal(texts(), ['first', 'third', 'second']);
    });

    await test('clicking an item pastes it', async () => {
        await app.setText('');
        await openPopup();
        await clickActor(rows()[2]);
        await closed();
        await waitFor('the paste', () => app.state.text === 'second');
    });

    await test('Ctrl+Super+V opens it too, and pressing again closes it', async () => {
        await keys(CTRL, SUPER, Clutter.KEY_v);
        await waitFor('the panel', () => popup());
        await sleep(200);
        await keys(CTRL, SUPER, Clutter.KEY_v);
        await closed();
    });

    await test('keeping Super down while choosing does not reopen the panel', async () => {
        await app.setText('');
        press(SUPER);
        await keys(Clutter.KEY_v);
        await waitFor('the panel', () => popup());
        await sleep(200);
        await clickActor(rows()[0]);
        await sleep(300);
        equal(app.state.text, '');
        release(SUPER);
        await waitFor('the paste', () => app.state.text === 'second');
        equal(popup(), null);
    });

    await test('clicking outside closes without pasting', async () => {
        await app.setText('x');
        await openPopup();
        await click(5, 790);
        await closed();
        equal(app.state.text, 'x');
    });

    await test('the panel opens next to the text cursor', async () => {
        const caret = extension()._caretRect();
        await openPopup();
        const [x, y] = popup()._panel.get_position();
        await screenshot('texts');
        await keys(Clutter.KEY_Escape);
        await closed();
        report(`      cursor ${caret?.x},${caret?.y} panel ${x},${y}`);
        if (!caret)
            throw new Error('the app did not tell where the cursor is');
        equal([x, y], [caret.x, caret.y + caret.height + 8]);
    });
};

groups.content = async () => {
    const app = await new Client('test.editor').ready();

    await test('an image is kept, shown and pasted', async () => {
        await keys(CTRL, Clutter.KEY_1);
        await waitFor('the image', () => history()[0]?.kind === 'image');
        await app.copy('after the image');
        await openPopup();
        await sleep(400);
        await screenshot('image');
        await keys(DOWN);
        await keys(ENTER);
        await closed();
        await waitFor('the image paste', () => app.state.images.length === 1);
        equal(app.state.images[0], [640, 360]);
    });

    await test('pasting the current item keeps its formatting', async () => {
        await keys(CTRL, Clutter.KEY_3);
        await waitFor('the text', () => history()[0]?.text === 'bold');
        await openPopup();
        await keys(ENTER);
        await closed();
        await waitFor('the paste', () => app.state.text.endsWith('bold'));
        equal(app.state.html, true);
    });

    await test('passwords and files stay out of the history', async () => {
        const before = texts();
        await keys(CTRL, Clutter.KEY_2);
        await sleep(300);
        await keys(CTRL, Clutter.KEY_4);
        await sleep(300);
        // Makes GNOME offer the path of the file again, as plain text.
        await keys(CTRL, Clutter.KEY_3);
        await sleep(300);
        equal(texts(), before);
    });

    await test('a password stays out after the password manager quits', async () => {
        const before = texts();
        const manager = await new Client('test.passwords').ready();
        await keys(CTRL, Clutter.KEY_5);
        await sleep(1500);
        const offered = global.display.get_selection()
            .get_mimetypes(Meta.SelectionType.SELECTION_CLIPBOARD);
        equal(texts(), before);
        // Proves that GNOME did offer it again, now without the secret mark.
        equal(offered, ['text/plain;charset=utf-8']);
        await manager.quit();
        await app.ready();
    });
};

groups.keeping = async () => {
    const app = await new Client('test.editor').ready();
    await app.copy('second');
    await app.copy('third');
    await app.copy('fourth');

    await test('pin, delete and clear all', async () => {
        const pinned = history().find(item => item.text === 'third');
        await openPopup();
        const row = () => rows().find(r => r.item === pinned);
        row().grab_key_focus();
        await sleep(250);
        await clickActor(row()._pinButton);
        equal(pinned.pinned, true);
        equal(popup() !== null, true);

        const count = history().length;
        rows()[0].grab_key_focus();
        await keys(Clutter.KEY_Delete);
        equal(history().length, count - 1);
        equal(rows().length, count - 1);
        equal(rows()[0].contains(global.stage.key_focus), true);
        await sleep(200);
        await screenshot('pinned');

        await clickActor(popup()._clearButton);
        equal(texts(), ['third']);
        equal(rows().length, 1);
        await keys(Clutter.KEY_Escape);
        await closed();
    });

    await test('a deleted item does not come back with the next copy', async () => {
        await app.copy('delete me');
        await openPopup();
        await keys(Clutter.KEY_Delete);
        await keys(Clutter.KEY_Escape);
        await closed();
        await app.copy('something else');
        await sleep(300);
        equal(texts(), ['something else', 'third']);
    });

    await test('the history survives the lock screen', async () => {
        await app.copy('before the lock');
        const before = texts();
        const ext = extension();
        ext.disable();
        equal(shellKeys.get_strv('toggle-message-tray'), ['<Super>v', '<Super>m']);
        ext.enable();
        await waitFor('the history', () => ext._monitor);
        equal(texts(), before);
        await openPopup();
        await keys(Clutter.KEY_Escape);
        await closed();
    });

    await test('only pinned items are written to the home folder', async () => {
        await sleep(500);
        const path = GLib.build_filenamev([GLib.get_user_data_dir(), 'super-v', 'history.json']);
        const saved = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(path)[1]));
        equal(saved.map(item => item.text), ['third']);
    });

    await test('with instant paste off, the item only goes to the clipboard', async () => {
        extension()._settings.set_boolean('paste-on-select', false);
        await app.setText('');
        const {text} = history()[1];
        await openPopup();
        await keys(DOWN);
        await keys(ENTER);
        await closed();
        await sleep(300);
        equal(app.state.text, '');
        await keys(CTRL, Clutter.KEY_v);
        await waitFor('the paste', () => app.state.text === text);
        extension()._settings.set_boolean('paste-on-select', true);
    });

    await test('it can open in the middle of the screen', async () => {
        extension()._settings.set_string('position', 'center');
        await openPopup();
        const area = Main.layoutManager.getWorkAreaForMonitor(0);
        equal(popup()._panel.get_position(), [
            Math.round(area.x + (area.width - 360) / 2),
            Math.round(area.y + (area.height - 420) / 2),
        ]);
        await keys(Clutter.KEY_Escape);
        await closed();
        extension()._settings.reset('position');
    });

};

groups.apps = async () => {
    await test('terminals get Ctrl+Shift+V, and Ctrl+V for images', async () => {
        const terminal = await new Client('test.shell', 'terminal').ready();
        await terminal.copy('ls');
        await keys(CTRL, Clutter.KEY_1);
        await waitFor('the image', () => history()[0]?.kind === 'image');
        await openPopup();
        await keys(DOWN);
        await keys(ENTER);
        await closed();
        await sleep(300);
        equal(terminal.state.keys.at(-1), '<Shift><Control>v');
        await openPopup();
        await keys(DOWN);
        await keys(ENTER);
        await closed();
        await sleep(300);
        equal(terminal.state.keys.at(-1), '<Control>v');
        await terminal.quit();
    });

    await test('VS Code gets Shift+Insert', async () => {
        const code = await new Client('code').ready();
        await openPopup();
        const index = history().findIndex(item => item.kind === 'text');
        for (let i = 0; i < index; i++)
            await keys(DOWN);
        const {text} = history()[index];
        await keys(ENTER);
        await closed();
        await waitFor('the paste', () => code.state.text === text);
        equal(code.state.keys.at(-1), '<Shift>Insert');
        await code.quit();
    });

    await test('it works with no window open', async () => {
        await openPopup();
        await keys(ENTER);
        await closed();
    });

    await test('it pastes in the search of the activities overview', async () => {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'search me');
        await waitFor('the text', () => history()[0]?.text === 'search me');
        Main.overview.show();
        await sleep(800);
        await openPopup();
        await keys(ENTER);
        await closed();
        await sleep(300);
        equal(Main.overview.searchEntry.get_text(), 'search me');
        Main.overview.searchEntry.set_text('');
        Main.overview.hide();
        await sleep(600);
    });
};

// Only runs when asked for, because it needs these apps: tests/shell.sh real-...
const page = 'data:text/html,<title>t</title><textarea autofocus rows=20 cols=60></textarea>';
const chrome = [
    'google-chrome', '--no-first-run', '--no-default-browser-check', '--password-store=basic',
    `--user-data-dir=${OUT}/chrome`,
];
const code = [
    'code', '--wait', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes',
    '--password-store=basic', `--user-data-dir=${OUT}/code`,
    `--extensions-dir=${OUT}/code-extensions`, `${OUT}/note.txt`,
];
const realApps = {
    'real-editor': {command: ['gnome-text-editor', '--standalone']},
    'real-chrome': {command: [...chrome, '--ozone-platform=wayland', page]},
    'real-chrome-x11': {command: [...chrome, '--ozone-platform=x11', page]},
    // The snap does not start in this isolated session. The program inside it does,
    // but shows no pages, so the paste goes to the address bar.
    'real-firefox': {
        command: ['/snap/firefox/current/usr/lib/firefox/firefox', '--no-remote',
            '--profile', `${OUT}/firefox`, page],
        prepare: () => keys(CTRL, Clutter.KEY_l),
    },
    'real-code': {command: code},
    'real-code-terminal': {
        command: code,
        async prepare() {
            await keys(Clutter.KEY_F7);
            await sleep(5000);
        },
        runsCommands: true,
    },
    'real-terminal': {command: ['python3', `${TESTS}/terminal.py`], runsCommands: true},
};
for (const [name, app] of Object.entries(realApps)) {
    groups[name] = async () => {
        for (const dir of ['firefox', 'code', 'code-extensions'])
            GLib.mkdir_with_parents(`${OUT}/${dir}`, 0o700);
        GLib.file_set_contents(`${OUT}/note.txt`, '');
        GLib.mkdir_with_parents(`${OUT}/code/User`, 0o700);
        GLib.file_set_contents(`${OUT}/code/User/keybindings.json`,
            '[{"key": "f7", "command": "workbench.action.terminal.new"}]');
        const process = Gio.Subprocess.new(app.command, Gio.SubprocessFlags.NONE);
        await waitFor('the window', () => global.display.focus_window, 25000);
        await sleep(6000);
        const window = global.display.focus_window;
        report(`      ${window.get_wm_class()} ${window.get_client_type()
            ? 'on X11' : 'on Wayland'}`);

        await app.prepare?.();

        await test(`${name}: pastes an older text`, async () => {
            const proof = `${OUT}/proof`;
            const older = app.runsCommands ? `touch ${proof}` : 'older-text';
            const clipboard = St.Clipboard.get_default();
            for (const text of [older, 'newer-text']) {
                clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
                await waitFor(text, () => history()[0]?.text === text);
            }
            await openPopup();
            await screenshot('panel');
            await keys(DOWN);
            await keys(ENTER);
            await closed();
            await sleep(700);
            await screenshot('pasted');

            if (app.runsCommands) {
                await keys(ENTER);
                await waitFor('the pasted command to run', () =>
                    GLib.file_test(proof, GLib.FileTest.EXISTS));
                return;
            }
            const {time} = history()[0];
            await keys(CTRL, Clutter.KEY_a);
            await sleep(300);
            await keys(CTRL, Clutter.KEY_c);
            await waitFor('the copy of what was pasted', () => history()[0].time > time);
            equal(history()[0].text.trim(), older);
        });
        process.force_exit();
    };
}

groups.prefs = async () => {
    await test('the settings window opens and changes the shortcut', async () => {
        await openPopup();
        await keys(Clutter.KEY_Tab);
        await clickActor(popup()._panel.get_first_child().get_last_child());
        await closed();
        await waitFor('the window', () => global.display.focus_window, 15000);
        await sleep(1500);
        await screenshot('prefs');

        const {x, y} = global.display.focus_window.get_frame_rect();
        await click(x + 487, y + 137);
        await sleep(1200);
        // The first time, GNOME asks whether to hand over its shortcuts.
        await keys(ENTER);
        await sleep(800);
        await screenshot('prefs-shortcut');
        await keys(SUPER, Clutter.KEY_b);
        await sleep(500);
        await screenshot('prefs-changed');
        equal(extension()._settings.get_strv('toggle-popup'), ['<Super>b']);
        equal(shellKeys.get_strv('toggle-message-tray'), ['<Super>v', '<Super>m']);
        await keys(SUPER, Clutter.KEY_b);
        await waitFor('the panel', () => popup());
        await keys(Clutter.KEY_Escape);
        await closed();
    });

    await test('the settings button brings back a window that is already open', async () => {
        const settings = global.display.focus_window;
        report(`      ${settings.get_wm_class()} "${settings.title}"`);
        const app = await new Client('test.editor').ready();
        equal(global.display.focus_window === settings, false);
        await keys(SUPER, Clutter.KEY_b);
        await waitFor('the panel', () => popup());
        await sleep(250);
        await clickActor(popup()._panel.get_first_child().get_last_child());
        await closed();
        await waitFor('the settings in front', () => global.display.focus_window === settings);
        await app.quit();
    });
};

groups.looks = async () => {
    await test('long and strange texts look right in light and dark', async () => {
        const clipboard = St.Clipboard.get_default();
        const samples = [
            'مرحبا بالعالم',
            'https://example.com/a/very/long/address/without/spaces/that/has/to/break/somewhere?with=parameters&and=more',
            'function hello() {\n    console.log("hi");\n    return 42;\n}\n\nhello();\nhello();',
            'Reunião às 14h 🎉 — levar o relatório de março',
        ];
        for (const sample of samples) {
            clipboard.set_text(St.ClipboardType.CLIPBOARD, sample);
            await waitFor('the text', () => history()[0]?.text === sample);
        }
        extension()._history.setPinned(history()[1].id, true);
        for (const scheme of ['prefer-dark', 'prefer-light']) {
            interfaceSettings.set_string('color-scheme', scheme);
            await sleep(700);
            equal(Main.extensionManager.lookup(UUID).stylesheet.get_basename(),
                `stylesheet-${scheme.replace('prefer-', '')}.css`);
            await openPopup();
            await sleep(300);
            await screenshot(scheme);
            await keys(Clutter.KEY_Escape);
            await closed();
        }
    });

    await test('100 quick copies respect the limit', async () => {
        const clipboard = St.Clipboard.get_default();
        for (let i = 0; i < 100; i++) {
            clipboard.set_text(St.ClipboardType.CLIPBOARD, `copy ${i}`);
            await sleep(5);
        }
        await waitFor('the last copy', () => history()[0]?.text === 'copy 99');
        equal(history().filter(item => !item.pinned).length, 25);
    });
};

export async function run() {
    await sleep(1500);
    Main.overview.hide();
    await sleep(800);
    try {
        await waitFor('the monitor', () => extension()?._monitor);
        await groups[GLib.getenv('SUPER_V_GROUP')]();
    } catch (e) {
        failures++;
        report(`FAIL  the test run stopped: ${e.message}\n${e.stack}`);
    }
    report(failures ? `\n${failures} failed` : '\nall passed');
}
