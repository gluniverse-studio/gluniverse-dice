"""Make module/fonts/glu-barlow.woff2 from Barlow SemiBold (needs fonttools and brotli).

    python3 tools/dice-font.py barlow-latin-600-normal.woff2 module/fonts/glu-barlow.woff2

Dice So Nice marks a 6 or a 9 with a dot: it draws two spaces and a dot over the number, both centred. So the dot sits one space to the
right of the middle, and the narrow space of Barlow puts it on the number itself. Only the width of the space and the name change.
"""
import sys
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

source, target = sys.argv[1:]
font = TTFont(source)
glyphs, names, widths = font.getGlyphSet(), font.getBestCmap(), font["hmtx"].metrics

def ink(character):
    pen = BoundsPen(glyphs)
    glyphs[names[ord(character)]].draw(pen)
    return pen.bounds[0], pen.bounds[2]

half = max((ink(c)[1] - ink(c)[0]) / 2 for c in "69")
dot = (ink(".")[1] - ink(".")[0]) / 2
gap = 0.07 * font["head"].unitsPerEm
for code in (0x20, 0xA0):
    if code in names:
        widths[names[code]] = (round(half + dot + gap), 0)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6, 16):
        record.string = "GLUBarlow-SemiBold" if record.nameID == 6 else "GLU Barlow SemiBold"
font.flavor = "woff2"
font.save(target)
