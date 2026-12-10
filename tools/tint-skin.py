#!/usr/bin/env python3
"""Tints a picture as NeoRAGEx 5.2's own background was: the picture darkened, then a translucent
blue laid over it, its colors still showing under the blue (its reds come out violet, its greens
blue, as NeoRAGEx's, whose hues all fall between 220 and 280 degrees). The app draws its skin as
it is (a person's own picture untouched); its skin.jpg comes out of this.
Usage: tools/tint-skin.py <picture> <out.jpg>
"""
import sys

import numpy as np
from PIL import Image

DARKEN = 0.5  # the picture's light kept
BLUE = (20, 10, 230)  # the layer
ALPHA = 0.5  # the layer's opacity

src = np.array(Image.open(sys.argv[1]).convert('RGB')).astype(float)
out = ALPHA * np.array(BLUE, float) + (1 - ALPHA) * DARKEN * src
Image.fromarray(out.clip(0, 255).astype('uint8')).save(sys.argv[2], quality=90)
print(sys.argv[2])
