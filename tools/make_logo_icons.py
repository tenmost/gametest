"""joyjoy.gg pixel logo -> favicons + app icons (v1.239.5, Dainis: "the favicon and other places still have the old logo").

The site header logo is pixel text (Press Start 2P): JOYJOY yellow with a red shadow, .gg cyan.
Here the same look is drawn from a tiny 7x7 pixel font (GLYPHS) so it needs no font file.
The SAME glyph table is in /share.js and tools/extraction-raid/src/ui/Achieve.ts (canvas share cards) —
keep the three in step.

  python3 tools/make_logo_icons.py        # writes favicon.svg/.ico, favicon-48, icon-192/512, apple-touch-icon
"""
import os, sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

GLYPHS = {
    'J': ["....XXX", ".....XX", ".....XX", ".....XX", "XX...XX", "XX...XX", ".XXXXX."],
    'O': ["..XXX..", ".XX.XX.", "XX...XX", "XX...XX", "XX...XX", ".XX.XX.", "..XXX.."],
    'Y': ["XX..XX.", "XX..XX.", "XX..XX.", ".XXXX..", "..XX...", "..XX...", "..XX..."],
    'g': [".......", ".XXXXXX", "XX...XX", "XX...XX", ".XXXXXX", ".....XX", ".XXXXX."],
}

BG = (20, 18, 43)          # #14122b — the dark plate behind the logo
YEL = (255, 210, 63)       # #ffd23f
RED = (232, 64, 95)        # #e8405f
CYAN = (63, 210, 255)      # #3fd2ff


def cells(ch):
    return [(x, y) for y, row in enumerate(GLYPHS[ch]) for x, c in enumerate(row) if c == 'X']


# icon = "JJ" + a cyan bar (the ".gg"), on a 20 x 20 grid of logo pixels
GRID = 20


def icon_pixels():
    """[(x, y, colour)] in grid units: shadow first, then letters."""
    out = []
    x0, y0 = 2, 4
    for i in range(2):
        for (x, y) in cells('J'):
            out.append((x0 + i * 8 + x + 1, y0 + y + 1, RED))
    for i in range(2):
        for (x, y) in cells('J'):
            out.append((x0 + i * 8 + x, y0 + y, YEL))
    for x in range(x0 + 5, x0 + 15):
        out.append((x, y0 + 9, CYAN))
        out.append((x, y0 + 10, CYAN))
    return out


def svg():
    s = 64 / GRID
    r = ["<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' shape-rendering='crispEdges'>",
         "<rect width='64' height='64' rx='13' fill='#14122b'/>"]
    for (x, y, c) in icon_pixels():
        r.append("<rect x='%g' y='%g' width='%g' height='%g' fill='#%02x%02x%02x'/>" % (x * s, y * s, s + .02, s + .02, *c))
    r.append('</svg>')
    return ''.join(r)


def png(size, round_=True, pad=0):
    big = size * 4
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if round_:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * .2), fill=BG + (255,))
    else:
        d.rectangle([0, 0, big, big], fill=BG + (255,))
    inner = big - 2 * pad * 4
    s = inner / GRID
    o = pad * 4
    for (x, y, c) in icon_pixels():
        d.rectangle([o + x * s, o + y * s, o + (x + 1) * s - 1, o + (y + 1) * s - 1], fill=c + (255,))
    return im.resize((size, size), Image.LANCZOS)


def main():
    open(os.path.join(ROOT, 'favicon.svg'), 'w').write(svg())
    png(48).save(os.path.join(ROOT, 'favicon-48.png'))
    png(192).save(os.path.join(ROOT, 'icon-192.png'))
    png(512).save(os.path.join(ROOT, 'icon-512.png'))
    png(180, round_=False).convert('RGB').save(os.path.join(ROOT, 'apple-touch-icon.png'))
    png(48).save(os.path.join(ROOT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    print('icons written')


if __name__ == '__main__':
    main()
