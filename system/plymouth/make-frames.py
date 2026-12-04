#!/usr/bin/env -S python3 -I
"""Draw the spinner frames for the boot splash: a faint ring with a rotating green arc."""
import math
import pathlib
import cairo

OUT = pathlib.Path(__file__).parent / 'omarchy'
SIZE, WIDTH = 40, 3


def frame(path, angle):
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, SIZE, SIZE)
    ctx = cairo.Context(surface)
    ctx.set_line_width(WIDTH)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    center, radius = SIZE / 2, SIZE / 2 - WIDTH
    ctx.set_source_rgba(1, 1, 1, 0.10)
    ctx.arc(center, center, radius, 0, 2 * math.pi)
    ctx.stroke()
    ctx.set_source_rgb(0x3d / 255, 0xdc / 255, 0x84 / 255)
    ctx.arc(center, center, radius, angle, angle + math.pi / 2)
    ctx.stroke()
    surface.write_to_png(str(path))


for prefix, count in (('throbber', 30), ('animation', 36)):
    for i in range(count):
        frame(OUT / f'{prefix}-{i + 1:04d}.png', 2 * math.pi * i / count - math.pi / 2)

# Empty watermark: no logo on the splash
cairo.ImageSurface(cairo.FORMAT_ARGB32, 1, 1).write_to_png(str(OUT / 'watermark.png'))
