#!/usr/bin/env -S python3 -I
"""Tint a black-and-white wallpaper with the accent green.

  tint-wallpaper.py <input> <output.png> [width] [dark|light]

dark:  black stays black, white becomes green
light: black becomes light gray, white becomes a deeper green
"""
import sys
import gi
gi.require_version('GdkPixbuf', '2.0')
from gi.repository import GdkPixbuf
import cairo


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))


width = int(sys.argv[3]) if len(sys.argv) > 3 else 2880
variant = sys.argv[4] if len(sys.argv) > 4 else 'dark'

pixbuf = GdkPixbuf.Pixbuf.new_from_file(sys.argv[1])
height = round(pixbuf.get_height() * width / pixbuf.get_width())
pixbuf.scale_simple(width, height, GdkPixbuf.InterpType.HYPER).savev(sys.argv[2], 'png', [], [])
image = cairo.ImageSurface.create_from_png(sys.argv[2])

out = cairo.ImageSurface(cairo.FORMAT_RGB24, width, height)
ctx = cairo.Context(out)
if variant == 'light':
    # result = background * (1 - L) + green * L, built from multiply and add
    inverted = cairo.ImageSurface(cairo.FORMAT_RGB24, width, height)
    ictx = cairo.Context(inverted)
    ictx.set_source_rgb(1, 1, 1)
    ictx.paint()
    ictx.set_operator(cairo.OPERATOR_DIFFERENCE)
    ictx.set_source_surface(image, 0, 0)
    ictx.paint()
    ictx.set_operator(cairo.OPERATOR_MULTIPLY)
    ictx.set_source_rgb(*rgb('#f4f5f4'))
    ictx.paint()

    ctx.set_source_surface(image, 0, 0)
    ctx.paint()
    ctx.set_operator(cairo.OPERATOR_MULTIPLY)
    ctx.set_source_rgb(*rgb('#5fd896'))
    ctx.paint()
    ctx.set_operator(cairo.OPERATOR_ADD)
    ctx.set_source_surface(inverted, 0, 0)
    ctx.paint()
else:
    ctx.set_source_surface(image, 0, 0)
    ctx.paint()
    ctx.set_operator(cairo.OPERATOR_MULTIPLY)
    ctx.set_source_rgb(*rgb('#3ddc84'))
    ctx.paint()
out.write_to_png(sys.argv[2])
