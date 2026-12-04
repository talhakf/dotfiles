#!/usr/bin/env -S python3 -I
"""Print GNOME Shell's own sources or theme CSS.

  shell-source.py ui/panel.js [regex]
  shell-source.py theme [regex]      (dark theme CSS)
"""
import ctypes
import glob
import re
import sys

gio = ctypes.CDLL('libgio-2.0.so.0')
glib = ctypes.CDLL('libglib-2.0.so.0')
gio.g_resource_load.restype = ctypes.c_void_p
gio.g_resource_load.argtypes = [ctypes.c_char_p, ctypes.c_void_p]
gio.g_resource_lookup_data.restype = ctypes.c_void_p
gio.g_resource_lookup_data.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int, ctypes.c_void_p]
gio.g_resources_lookup_data.restype = ctypes.c_void_p
gio.g_resources_lookup_data.argtypes = [ctypes.c_char_p, ctypes.c_int, ctypes.c_void_p]
glib.g_bytes_get_data.restype = ctypes.c_void_p
glib.g_bytes_get_data.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_size_t)]

if len(sys.argv) < 2:
    sys.exit(__doc__)
name = sys.argv[1]
if name == 'theme':
    resource = gio.g_resource_load(b'/usr/share/gnome-shell/gnome-shell-theme.gresource', None)
    data = gio.g_resource_lookup_data(resource, b'/org/gnome/shell/theme/gnome-shell-dark.css', 0, None)
else:
    for library in glob.glob('/usr/lib64/gnome-shell/libshell-*.so'):
        ctypes.CDLL(library, mode=ctypes.RTLD_GLOBAL)
    data = gio.g_resources_lookup_data(f'/org/gnome/shell/{name}'.encode(), 0, None)
if not data:
    sys.exit(f'not found: {name}')

size = ctypes.c_size_t()
pointer = glib.g_bytes_get_data(data, ctypes.byref(size))
lines = ctypes.string_at(pointer, size.value).decode().splitlines()
pattern = sys.argv[2] if len(sys.argv) > 2 else ''
for number, line in enumerate(lines, 1):
    if re.search(pattern, line):
        print(f'{number}: {line}')
