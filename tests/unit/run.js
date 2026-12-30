// Run with: gjs -m tests/unit/run.js
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {History, previewText} from '../../src/history.js';
import {placeCenter, placeNear} from '../../src/placement.js';
import {borrowShortcuts, giveBackShortcuts, normalize} from '../../src/shortcuts.js';
import {Storage} from '../../src/storage.js';

let failures = 0;
async function test(name, run) {
    try {
        await run();
        print(`ok    ${name}`);
    } catch (e) {
        failures++;
        print(`FAIL  ${name}\n      ${e.message}`);
    }
}
function equal(actual, expected) {
    const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
    if (a !== b)
        throw new Error(`expected ${b}\n      got      ${a}`);
}

const text = (id, time, extra = {}) => ({id, kind: 'text', text: id, time, pinned: false, ...extra});
const image = (id, time, size, extra = {}) =>
    ({id, kind: 'image', mime: 'image/png', size, time, pinned: false, persistent: false, ...extra});
const newHistory = (limits = {}) => new History({maxItems: 3, maxImageBytes: 100, ...limits});
const ids = history => history.items.map(item => item.id);

await test('newest copy comes first', () => {
    const history = newHistory();
    history.add(text('a', 1));
    history.add(text('b', 2));
    equal(ids(history), ['b', 'a']);
});
await test('copying the same thing again moves it up and keeps the pin', () => {
    const history = newHistory();
    history.add(text('a', 1));
    history.setPinned('a', true);
    history.add(text('b', 2));
    history.add(text('a', 3));
    equal(ids(history), ['a', 'b']);
    equal(history.find('a').pinned, true);
});
await test('a slow image lands below what was copied after it', () => {
    const history = newHistory();
    history.add(text('later', 20));
    history.add(image('slow', 10, 5));
    equal(ids(history), ['later', 'slow']);
});
await test('the oldest unpinned item leaves when the list is full', () => {
    const history = newHistory();
    history.add(text('a', 1));
    history.setPinned('a', true);
    for (const [i, id] of ['b', 'c', 'd'].entries())
        equal(history.add(text(id, i + 2)), []);
    equal(history.add(text('e', 9)).map(item => item.id), ['b']);
    equal(ids(history), ['e', 'd', 'c', 'a']);
});
await test('old images leave when they take too much memory', () => {
    const history = newHistory({maxItems: 10});
    history.add(image('a', 1, 60));
    history.add(text('t', 2));
    equal(history.add(image('b', 3, 60)).map(item => item.id), ['a']);
    equal(ids(history), ['b', 't']);
});
await test('clear keeps pinned items', () => {
    const history = newHistory();
    history.add(text('a', 1));
    history.add(text('b', 2));
    history.setPinned('a', true);
    equal(history.clear().map(item => item.id), ['b']);
    equal(ids(history), ['a']);
});
await test('unpinning applies the limit again', () => {
    const history = newHistory({maxItems: 1});
    history.add(text('a', 1));
    history.setPinned('a', true);
    history.add(text('b', 2));
    equal(history.setPinned('a', false).map(item => item.id), ['a']);
});

await test('preview drops blank edges and shared indentation', () => {
    equal(previewText('\n\n    if (x)\n\t    y();\n\n'), 'if (x)\n    y();');
});
await test('preview marks what was cut', () => {
    equal(previewText('1\n2\n3\n4\n5'), '1\n2\n3\n4…');
    equal(previewText('1\n2\n3\n4\n\n'), '1\n2\n3\n4');
    equal(previewText('abcdef', 4, 3), 'abc…');
});
await test('preview never splits an emoji', () => {
    equal(previewText('😀😀😀', 4, 2), '😀😀…');
});
await test('preview of a huge single line is quick', () => {
    const start = GLib.get_monotonic_time();
    equal([...previewText('x'.repeat(1024 * 1024))].length, 301);
    if (GLib.get_monotonic_time() - start > 50_000)
        throw new Error('took more than 50 ms');
});

const area = {x: 0, y: 30, width: 1280, height: 690};
const panel = {width: 360, height: 420};
await test('opens below the cursor', () => {
    equal(placeNear({x: 200, y: 100, width: 1, height: 20}, panel, area), {x: 200, y: 128});
});
await test('opens above the cursor near the bottom', () => {
    equal(placeNear({x: 200, y: 600, width: 1, height: 20}, panel, area), {x: 200, y: 172});
});
await test('never leaves the screen', () => {
    equal(placeNear({x: 1279, y: 400, width: 1, height: 20}, panel, area), {x: 912, y: 292});
    equal(placeNear({x: -50, y: 0, width: 1, height: 1}, panel, area), {x: 8, y: 38});
});
await test('respects the second monitor', () => {
    const second = {x: 1280, y: 0, width: 1920, height: 1080};
    equal(placeNear({x: 1290, y: 100, width: 1, height: 20}, panel, second), {x: 1290, y: 128});
    equal(placeCenter(panel, second), {x: 2060, y: 330});
});

await test('the same shortcut written differently is recognised', () => {
    equal(normalize('<Primary><Super>V'), normalize('<Super><Control>v'));
    equal(normalize('<Super>v') === normalize('<Control><Super>v'), false);
});

const source = Gio.SettingsSchemaSource.new_from_directory(
    ARGV[0], Gio.SettingsSchemaSource.get_default(), false);
const open = id => new Gio.Settings({settings_schema: source.lookup(id, true)});
await test('Super+V is borrowed from GNOME and given back', () => {
    const settings = open('org.gnome.shell.extensions.super-v');
    const shell = open('org.gnome.shell.keybindings');
    const before = shell.get_strv('toggle-message-tray');

    borrowShortcuts(settings, shell);
    equal(shell.get_strv('toggle-message-tray'), ['<Super>m']);
    // Logging out does not run disable(), so the next login borrows again.
    borrowShortcuts(settings, shell);
    equal(settings.get_strv('displaced-tray-shortcuts'), ['<Super>v']);

    giveBackShortcuts(settings, shell);
    equal(shell.get_strv('toggle-message-tray'), before);
    equal(shell.get_user_value('toggle-message-tray'), null);
    equal(settings.get_strv('displaced-tray-shortcuts'), []);
});

const root = GLib.dir_make_tmp('super-v-XXXXXX');
let items = [];
let keepAll = false;
const newStorage = session => new Storage({
    sessionPath: `${root}/${session}`,
    homePath: `${root}/home`,
    getItems: () => items,
    keepAll: () => keepAll,
});
const bytes = value => new GLib.Bytes(new TextEncoder().encode(value));

await test('lock screen keeps everything, a new login keeps only pinned items', async () => {
    const storage = newStorage('s1');
    equal(await storage.load(), []);
    items = [text('a', 3), text('b', 2, {pinned: true}), image('img1', 1, 3), image('img2', 0, 3)];
    await storage.writeImage(items[2], bytes('one'));
    await storage.writeImage(items[3], bytes('two'));
    items[3].pinned = true;
    storage.relocateImages();
    storage.queueSave();
    storage.destroy();

    equal((await newStorage('s1').load()).map(item => item.id), ['a', 'b', 'img1', 'img2']);

    const next = newStorage('s2');
    const loaded = await next.load();
    equal(loaded.map(item => item.id), ['b', 'img2']);
    equal(new TextDecoder().decode((await next.readImage(loaded[1])).toArray()), 'two');
});
await test('files are private', () => {
    for (const [path, mode] of [['s1', 0o700], ['home', 0o700], ['s1/history.json', 0o600],
        ['home/history.json', 0o600], ['s1/img1', 0o600]]) {
        const info = Gio.File.new_for_path(`${root}/${path}`)
            .query_info('unix::mode', Gio.FileQueryInfoFlags.NONE, null);
        equal([path, info.get_attribute_uint32('unix::mode') & 0o777], [path, mode]);
    }
});
await test('keep-after-logout sends everything home', async () => {
    keepAll = true;
    const storage = newStorage('s1');
    items = await storage.load();
    storage.relocateImages();
    storage.save();
    equal((await newStorage('s3').load()).map(item => item.id), ['a', 'b', 'img1', 'img2']);
    keepAll = false;
});
await test('a damaged file or a missing image does not break the start', async () => {
    GLib.file_set_contents(`${root}/home/history.json`, '{broken');
    equal(await newStorage('s4').load(), []);
    GLib.file_set_contents(`${root}/home/history.json`,
        JSON.stringify([image('gone', 1, 3, {pinned: true, persistent: true}), text('t', 0)]));
    equal((await newStorage('s5').load()).map(item => item.id), ['t']);
});
await test('images nobody uses are deleted', () => {
    equal(GLib.file_test(`${root}/home/img2`, GLib.FileTest.EXISTS), false);
});

print(failures ? `\n${failures} failed` : '\nall passed');
System.exit(failures ? 1 : 0);
