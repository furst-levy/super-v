#!/usr/bin/env python3
"""Compiles a .po into a .mo, like msgfmt, which Ubuntu does not install by default."""
import ast
import struct
import sys
from pathlib import Path


def read_po(path):
    messages, field, entry = {}, None, {}
    for line in [*Path(path).read_text(encoding='utf-8').splitlines(), 'msgid ""']:
        line = line.strip()
        if line.startswith('msgid '):
            if entry.get('msgstr'):
                messages[entry['msgid']] = entry['msgstr']
            field, entry = 'msgid', {'msgid': '', 'msgstr': ''}
            line = line.removeprefix('msgid ')
        elif line.startswith('msgstr '):
            field = 'msgstr'
            line = line.removeprefix('msgstr ')
        if line.startswith('"') and field:
            entry[field] += ast.literal_eval(line)
    return messages


def write_mo(messages, path):
    pairs = [(key.encode(), value.encode()) for key, value in sorted(messages.items())]
    keys_at = 7 * 4
    values_at = keys_at + 8 * len(pairs)
    offset = values_at + 8 * len(pairs)

    tables, data = [], b''
    for column in (0, 1):
        for pair in pairs:
            tables += [len(pair[column]), offset + len(data)]
            data += pair[column] + b'\0'
    header = struct.pack('<7I', 0x950412de, 0, len(pairs), keys_at, values_at, 0, 0)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_bytes(header + struct.pack(f'<{len(tables)}I', *tables) + data)


if __name__ == '__main__':
    write_mo(read_po(sys.argv[1]), sys.argv[2])
