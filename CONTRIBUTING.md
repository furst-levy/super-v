# Contributing to Super V

Thank you for helping. You can write in English or Portuguese.

## Reporting a bug

Look for it in the [open issues](https://github.com/furst-levy/super-v/issues) first. If it is not there, open a new one and fill in the form. The most useful details are your GNOME version, the app you were pasting into, and the steps that make it happen.

Check logs and screenshots before you attach them: they may show things you copied. Security problems go to a [private report](SECURITY.md) instead.

## Suggesting a feature

Open an issue and tell what you are trying to do. The goal of this project is to work like the clipboard history of Windows 11 and stay simple, so please talk about bigger changes before writing the code.

## Trying your changes

You need GNOME 50 and Python 3 with PyGObject (`python3-gi`), which Ubuntu 26.04 already has.

```bash
./install.sh
```

On Wayland, GNOME only loads new extension code at login, so log out and back in after each installation. The tests below do not need that.

## Tests

```bash
./tests/unit.sh
```

Tests the logic that does not need a desktop. It takes a second.

```bash
./tests/shell.sh
```

Opens real GNOME Shells without a screen, isolated from your session, and uses the extension with a virtual keyboard and mouse. It needs a working graphics driver and takes less than a minute. Reports and screenshots go to a temporary folder, whose path is printed at the end.

`SUPER_V_DEB=1 ./tests/shell.sh` does the same with the `.deb` package.

To run only some groups, name them: `./tests/shell.sh pasting looks`. The groups are at the end of [tests/shell/run.js](tests/shell/run.js). Those that start with `real-` paste into real apps, such as Chrome, Firefox and VS Code, and only run when named, because they need the app installed.

## Where things are

| File | Role |
| --- | --- |
| `src/extension.js` | Connects the parts |
| `src/clipboardMonitor.js` | Notices each copy and puts items back on the clipboard |
| `src/history.js` | The list, its limits and pinned items |
| `src/storage.js` | Session folder and disk |
| `src/popup.js` | The window |
| `src/placement.js` | Where the window opens |
| `src/paster.js` | Types the right paste shortcut for each app |
| `src/shortcuts.js` | Borrows Super+V from GNOME and gives it back |
| `src/prefs.js` | The settings window |

To support a terminal or editor that does not paste, add its name to `TERMINALS` or `EDITORS` in `src/paster.js`.

## Packages

`./build.sh` makes the `.zip` file and `./build-deb.sh` the `.deb` package, both in `dist/`. The version of the package comes from `version-name` in `src/metadata.json`.

## Translating

1. Copy `po/pt_BR.po` to `po/<your language>.po`, for example `po/es.po`.
2. Change the `Language:` line and translate each `msgstr`.
3. Run `./install.sh`, log out and back in, and look at the window and the settings.

## Sending code

1. Fork the repository and create a branch.
2. Keep each pull request about one thing, and follow the style of the code around it.
3. Add or change a test when the behaviour changes, and run both test scripts.
4. Add a line under *Unreleased* in [CHANGELOG.md](CHANGELOG.md) if users will notice the change.
5. Open the pull request and tell what changed and how you tested it.

There is no automated check on GitHub, so the test results you write there matter.

The extension should also keep to the [GNOME review guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html) where it can: undo in `disable()` everything done in `enable()`, no network access and no extra programs.

By contributing, you agree that your work is licensed under [GPL-3.0-or-later](LICENSE).
