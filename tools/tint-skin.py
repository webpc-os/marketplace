#!/usr/bin/env python3
"""Tints a picture as NeoRAGEx 5.2's own background: each pixel's light becomes the blue its frontend
shows for it (measured from it), darkened until the whole has the same mean light as NeoRAGEx's
(38.5). The app draws its skin as it is (a person's own picture untouched); its skin.jpg comes
out of this.
Usage: tools/tint-skin.py <picture> <out.jpg>
"""
import sys

import numpy as np
from PIL import Image

TABLE = [(0, (0, 0, 0)), (8, (5, 2, 26)), (24, (25, 14, 72)), (40, (42, 25, 108)), (56, (57, 38, 139)),
         (72, (72, 49, 180)), (88, (85, 64, 213)), (104, (98, 79, 238)), (120, (112, 97, 241)),
         (136, (128, 118, 235)), (152, (147, 137, 238))]
MEAN = 38.5

xs = np.array([t[0] for t in TABLE], float)
cs = np.array([t[1] for t in TABLE], float)
light = lambda a: 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
paint = lambda l: np.stack([np.interp(l, xs, cs[:, c]) for c in range(3)], -1)

src = np.array(Image.open(sys.argv[1]).convert('RGB')).astype(float)
ls = light(src) / 255
best = min(((abs(light(paint((ls ** g) * top)).mean() - MEAN), top, g)
            for top in range(60, 153, 4) for g in (1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.4)))
_, top, g = best
Image.fromarray(paint((ls ** g) * top).clip(0, 255).astype('uint8')).save(sys.argv[2], quality=90)
print(sys.argv[2], 'top', top, 'gamma', g)
