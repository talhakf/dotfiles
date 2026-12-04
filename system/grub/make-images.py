#!/usr/bin/env -S python3 -I
"""Draw the GRUB theme's nine-slice images: rounded selection and console box."""
import math
import pathlib
import cairo

OUT = pathlib.Path(__file__).parent / 'omarchy'
R = 8  # corner radius


def slices(prefix, rgb):
    full = cairo.ImageSurface(cairo.FORMAT_ARGB32, 2 * R + 1, 2 * R + 1)
    ctx = cairo.Context(full)
    ctx.set_source_rgb(*(c / 255 for c in rgb))
    size = 2 * R + 1
    ctx.new_sub_path()
    ctx.arc(size - R, R, R, -math.pi / 2, 0)
    ctx.arc(size - R, size - R, R, 0, math.pi / 2)
    ctx.arc(R, size - R, R, math.pi / 2, math.pi)
    ctx.arc(R, R, R, math.pi, 3 * math.pi / 2)
    ctx.close_path()
    ctx.fill()
    parts = {'nw': (0, 0, R, R), 'n': (R, 0, 1, R), 'ne': (R + 1, 0, R, R),
             'w': (0, R, R, 1), 'c': (R, R, 1, 1), 'e': (R + 1, R, R, 1),
             'sw': (0, R + 1, R, R), 's': (R, R + 1, 1, R), 'se': (R + 1, R + 1, R, R)}
    for name, (x, y, w, h) in parts.items():
        part = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
        pctx = cairo.Context(part)
        pctx.set_source_surface(full, -x, -y)
        pctx.paint()
        part.write_to_png(str(OUT / f'{prefix}_{name}.png'))


slices('select', (0x1c, 0x1c, 0x1c))
slices('terminal_box', (0x0f, 0x0f, 0x0f))
