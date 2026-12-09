#!/usr/bin/env python3
"""Builds Neo Arcade's RAGE pixel fonts from their drawings (fonts/src/*.txt) into WOFF files.

Each drawing is a character on its own line, then its rows ('#' a pixel, '.' none). Both fonts are
monospaced (8 px cells, as NeoRAGEx's), each glyph centred in its cell. A pixel is 100 font units and
the em is the cell's height, so at a font-size equal to that height (11 px, 19 px) every pixel lands
on a screen pixel: crisp at 1x, and sharp when scaled.
Needs fontTools (pip install fonttools).
Usage: fonts/build.py
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

HERE = Path(__file__).parent
PX = 100
CELL = 8

FONTS = [
    # source, family, rows in a cell, rows above the baseline
    ('rage.txt', 'RAGE', 11, 9),
    ('rage-tall.txt', 'RAGE Tall', 19, 18),
]


def read(path):
    """Blocks split by blank lines: the first (the file's comment) is skipped; then each block is a
    character and its rows."""
    blocks = path.read_text(encoding='utf-8').split('\n\n')[1:]
    glyphs = {}
    for block in blocks:
        lines = block.strip('\n').split('\n')
        if lines and lines[0]:
            glyphs[lines[0]] = lines[1:]
    return glyphs


def draw(rows, above):
    pen = TTGlyphPen(None)
    width = max(len(r) for r in rows)
    left = (CELL - width) // 2
    for r, row in enumerate(rows):
        top, bottom = (above - r) * PX, (above - r - 1) * PX
        x = 0
        while x < len(row):
            if row[x] != '#':
                x += 1
                continue
            start = x
            while x < len(row) and row[x] == '#':
                x += 1
            a, b = (left + start) * PX, (left + x) * PX
            pen.moveTo((a, bottom))
            pen.lineTo((a, top))
            pen.lineTo((b, top))
            pen.lineTo((b, bottom))
            pen.closePath()
    return pen.glyph()


def build(source, family, rows, above):
    glyphs = read(HERE / 'src' / source)
    names = {ch: f'uni{ord(ch):04X}' for ch in glyphs}
    order = ['.notdef', 'space'] + [names[ch] for ch in sorted(glyphs)]
    fb = FontBuilder(rows * PX, isTTF=True)
    fb.setupGlyphOrder(order)
    cmap = {ord(ch): names[ch] for ch in glyphs}
    cmap[32] = 'space'
    cmap[160] = 'space'
    fb.setupCharacterMap(cmap)
    empty = TTGlyphPen(None).glyph()
    outlines = {'.notdef': empty, 'space': empty}
    outlines.update({names[ch]: draw(glyphs[ch], above) for ch in glyphs})
    fb.setupGlyf(outlines)
    # The left side bearing must match each glyph's own left edge, or renderers shift it there.
    lsb = {}
    for name in order:
        glyph = outlines[name]
        glyph.recalcBounds(None) if hasattr(glyph, 'coordinates') and glyph.numberOfContours else None
        lsb[name] = getattr(glyph, 'xMin', 0) if glyph.numberOfContours else 0
    fb.setupHorizontalMetrics({name: (CELL * PX, lsb[name]) for name in order})
    ascent, descent = above * PX, (rows - above) * PX
    fb.setupHorizontalHeader(ascent=ascent, descent=-descent)
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=ascent, sTypoDescender=-descent, sTypoLineGap=0,
                usWinAscent=ascent, usWinDescent=descent)
    fb.setupPost(isFixedPitch=1)
    out = HERE / (Path(source).stem + '.woff')
    fb.font.flavor = 'woff'
    fb.save(out)
    print(out.name, len(glyphs), 'glyphs')


for spec in FONTS:
    build(*spec)
