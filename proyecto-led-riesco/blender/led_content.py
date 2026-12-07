"""Contenido provisorio para la pantalla LED (26 x 6 m).

Lienzo real P3.91: 52 x 12 gabinetes de 500 x 500 mm a 128 px = 6656 x 1536 px.
Aquí se genera a la mitad (3328 x 768) con las juntas de gabinete marcadas.
Se reemplaza por el logo del cliente cuando llegue.
"""
import math
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 3328, 768
COLS, ROWS = 52, 12
out = sys.argv[1] if len(sys.argv) > 1 else "led_placeholder.png"

img = Image.new("RGB", (W, H))
px = img.load()
for y in range(H):
    for x in range(W):
        u, v = x / W, y / H
        wave = 0.5 + 0.5 * math.sin(u * 9.0 + math.sin(v * 3.0) * 2.0)
        glow = math.exp(-(((u - 0.5) * 2.2) ** 2 + ((v - 0.5) * 2.4) ** 2))
        r = int(10 + 40 * wave * (1 - v) + 120 * glow)
        g = int(18 + 70 * wave * v + 90 * glow)
        b = int(60 + 120 * wave + 110 * glow)
        px[x, y] = (min(r, 255), min(g, 255), min(b, 255))

img = img.filter(ImageFilter.GaussianBlur(2))
d = ImageDraw.Draw(img)
font_big = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Bold.otf", 250)
font_small = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Medium.otf", 64)
txt = "TU LOGO"
tw = d.textlength(txt, font=font_big)
d.text(((W - tw) / 2, 190), txt, font=font_big, fill=(255, 255, 255))
sub = "Pantalla LED 26 x 6 m  ·  6656 x 1536 px"
sw = d.textlength(sub, font=font_small)
d.text(((W - sw) / 2, 500), sub, font=font_small, fill=(200, 220, 255))

# Juntas de gabinete (500 x 500 mm)
cw, ch = W / COLS, H / ROWS
for i in range(1, COLS):
    d.line([(i * cw, 0), (i * cw, H)], fill=(0, 0, 0), width=2)
for j in range(1, ROWS):
    d.line([(0, j * ch), (W, j * ch)], fill=(0, 0, 0), width=2)
img.save(out)
print("ok", out)
