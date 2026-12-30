# Security

Super V handles everything you copy, so security reports are very welcome.

## Reporting a problem

Please **do not open a public issue**. Use the [private report form](https://github.com/furst-levy/super-v/security/advisories/new), which only the maintainer can read. You can write in English or Portuguese.

Tell what happens, how to reproduce it, and your GNOME version. Do not include real passwords or other private content.

This is a volunteer project, so there is no guaranteed response time. Once a fix is out, the report is published, with credit to you if you want it.

## Supported versions

Only the [latest release](https://github.com/furst-levy/super-v/releases/latest) gets fixes.

## Examples of what matters

- Content marked as secret by a password manager ending up in the history.
- History files that other users of the computer can read.
- Items that stay on disk after being removed, or after logging out with the default settings.
- Anything that sends clipboard content somewhere else.

A program that already runs as your user can read the clipboard history, as it can read your other files. That is not something an extension can prevent.
