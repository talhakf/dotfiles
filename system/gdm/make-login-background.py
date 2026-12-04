#!/usr/bin/env -S python3 -I
"""Write a darkened, 1920px wide copy of the wallpaper for the login screen.

  make-login-background.py <wallpaper> <output.png>
"""
import sys
import cairo

source = cairo.ImageSurface.create_from_png(sys.argv[1])
scale = 1920 / source.get_width()
width, height = 1920, round(source.get_height() * scale)
out = cairo.ImageSurface(cairo.FORMAT_RGB24, width, height)
ctx = cairo.Context(out)
ctx.scale(scale, scale)
ctx.set_source_surface(source, 0, 0)
ctx.get_source().set_filter(cairo.FILTER_GOOD)
ctx.paint()
ctx.identity_matrix()
ctx.set_source_rgba(0, 0, 0, 0.45)
ctx.paint()
out.write_to_png(sys.argv[2])
