# Super V

[![License: GPL v3 or later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)
![GNOME Shell 50](https://img.shields.io/badge/GNOME%20Shell-50-4a86cf)

**English** · [Português](README.pt-BR.md)

Clipboard history for Ubuntu that works like the one in Windows 11. Press **Super+V** (the Windows key and V), pick something you copied earlier, and it is pasted where you were typing.

![The Super V window open under the text cursor of an editor, with two texts, an image and a pinned address](docs/history.en.png)

The interface is in English and Brazilian Portuguese, and follows the language of your system.

## Contents

- [What it does](#what-it-does)
- [Requirements](#requirements)
- [Install](#install)
- [How to use it](#how-to-use-it)
- [Settings](#settings)
- [Privacy](#privacy)
- [Limits](#limits)
- [If something does not work](#if-something-does-not-work)
- [How it works](#how-it-works)
- [Contributing](#contributing)

## What it does

- Remembers the last 25 texts and images you copied.
- Opens next to the text cursor. If the app does not tell where the cursor is, it opens at the mouse pointer.
- Pastes right away, also in terminals and in the terminal of VS Code.
- Pins what you use often. Pinned items survive a restart and are not removed by **Clear all**.
- Follows the light or dark theme and the accent colour of the system.

## Requirements

GNOME Shell 50, which is the version in Ubuntu 26.04. To see yours:

```bash
gnome-shell --version
```

It was made and tested on Ubuntu. Other systems with GNOME 50 should work, but nobody has tested them yet.

## Install

### With the .deb package

1. Download the file ending in `.deb` from the [latest release](https://github.com/furst-levy/super-v/releases/latest).

2. Open it with a double click, and App Center offers to install it. Or, in the folder where you saved it:

   ```bash
   sudo apt install ./gnome-shell-extension-super-v_*_all.deb
   ```

3. **Log out and back in.** GNOME only finds new extensions when you log in.

4. Open the **Extensions** app, which is installed along with the package, and turn on Super V. This command does the same:

   ```bash
   gnome-extensions enable super-v@furst-levy.github.io
   ```

If you installed Super V another way before, [remove it](#uninstall) first. GNOME uses the copy in your home folder when there are two.

### With the .zip file

This one does not need an administrator password, and installs it only for your user.

1. Download `super-v.zip` from the [latest release](https://github.com/furst-levy/super-v/releases/latest). Do not unzip it.

2. Install it from the folder where you saved it:

   ```bash
   gnome-extensions install --force super-v.zip
   ```

3. **Log out and back in.** GNOME only finds new extensions when you log in.

4. Turn it on:

   ```bash
   gnome-extensions enable super-v@furst-levy.github.io
   ```

### From the source code

```bash
git clone https://github.com/furst-levy/super-v.git
```

```bash
./super-v/install.sh
```

Then **log out and back in**. It turns on by itself.

### Update

Repeat the installation with the new version, then log out and back in. Your settings and pinned items stay.

### Uninstall

First turn it off in the Extensions app or with this command, so that GNOME gets its shortcut back:

```bash
gnome-extensions disable super-v@furst-levy.github.io
```

Then remove it. If you used the `.deb` package:

```bash
sudo apt remove gnome-shell-extension-super-v
```

If you installed it another way:

```bash
gnome-extensions uninstall super-v@furst-levy.github.io
```

In that case, the script `./uninstall.sh`, in the source code, does both steps. Pinned items stay in `~/.local/share/super-v` until you delete that folder.

## How to use it

Copy things as usual, with Ctrl+C or the menu of any app. Then:

| Key | Action |
| --- | --- |
| Super+V or Ctrl+Super+V | Open and close |
| ↑ ↓ Home End | Choose an item |
| Enter, or click | Paste it |
| Delete | Remove it from the history |
| Esc, or click outside | Close |

Each item also has a button to remove it and one to pin it.

> [!NOTE]
> GNOME normally uses Super+V to open the notification list. While Super V is on, that list opens with **Super+M** only. When you turn the extension off, it gets Super+V back.

## Settings

Open them with the gear in the window.

![The settings window of Super V](docs/settings.en.png)

| Setting | Default |
| --- | --- |
| Shortcut | Super+V and Ctrl+Super+V |
| Where the window opens: text cursor, mouse pointer or middle of the screen | Text cursor |
| Paste right away, or only put the item on the clipboard | Paste right away |
| Items to keep, from 5 to 100. Pinned items do not count | 25 |
| Keep images | On |
| Keep everything after logging out | Off |

## Privacy

A clipboard history sees everything you copy, so this is what happens to it:

- **Nothing leaves your computer.** The extension does not use the network.
- **The history stays in memory** and is gone when you log out. It is in a folder that only your user can open (`$XDG_RUNTIME_DIR/super-v`).
- **Only pinned items are written to disk**, in `~/.local/share/super-v`, which only your user can open. They are not encrypted. If you turn on *Keep everything after logging out*, everything you copy goes there too.
- **Passwords marked as secret are skipped.** Password managers such as KeePassXC add this mark. One that does not add it cannot be told apart from any other text, so remove those items by hand.

## Limits

- An older item is pasted as plain text. The last thing you copied keeps its formatting.
- Files copied in the file manager are not kept, as in Windows.
- Texts over 1 MB and images over 16 MB are not kept.

## If something does not work

**Super+V does nothing.** Did you log out and back in after installing? Then look at the state of the extension:

```bash
gnome-extensions info super-v@furst-levy.github.io
```

- `ACTIVE`: it is on. Another extension may be using the same shortcut, so try choosing a different one in the settings.
- `INACTIVE` or `INITIALIZED`: it is off. Turn it on with `gnome-extensions enable super-v@furst-levy.github.io`.
- `OUT OF DATE`: your GNOME Shell is not version 50.
- `ERROR`: please [open an issue](https://github.com/furst-levy/super-v/issues) with the messages of the command below.

**The item goes to the clipboard, but is not pasted.** The app probably pastes with a shortcut that Super V does not know. Paste by hand, and [open an issue](https://github.com/furst-levy/super-v/issues) with the name of the app so it can be added.

**To see error messages:**

```bash
journalctl --user -b -o cat /usr/bin/gnome-shell | grep -i 'super.v'
```

Read the output before you share it.

## How it works

On Wayland, GNOME does not let an ordinary app read the clipboard in the background. A GNOME Shell extension runs inside the desktop itself, so it can notice each copy, open a window above the others and type the paste shortcut for you.

That shortcut depends on the app: Ctrl+V in most of them, Ctrl+Shift+V in terminals and Shift+Insert in VS Code and similar editors, where it works in both the editor and the terminal.

The code is plain JavaScript, with no dependencies. [CONTRIBUTING.md](CONTRIBUTING.md) explains what each file does.

## Contributing

Bug reports, ideas, translations and code are welcome, in English or Portuguese. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

Found a security problem? Please report it privately, as described in [SECURITY.md](SECURITY.md).

What changed in each version is in the [changelog](CHANGELOG.md).

## License

[GPL-3.0-or-later](LICENSE). Super V is an independent project and is not affiliated with Microsoft, Canonical or the GNOME Foundation.
