"""Печатает карту яркости фото полем символов — понять, где бумага, без просмотра."""
import sys

from PIL import Image, ImageOps

path = sys.argv[1]
cols = 46

image = Image.open(path).convert("L")
image = ImageOps.exif_transpose(image)
w, h = image.size
ratio = h / w
rows = max(8, int(cols * ratio * 0.5))

small = image.resize((cols, rows))
pixels = small.load()

chars = " .:-=+*#%@"
values = [pixels[x, y] for y in range(rows) for x in range(cols)]
lo, hi = min(values), max(values)
span = max(1, hi - lo)

print(f"{path}  {w}×{h}  яркость {lo}…{hi}")
for y in range(rows):
    line = ""
    for x in range(cols):
        value = (pixels[x, y] - lo) / span
        line += chars[min(len(chars) - 1, int(value * len(chars)))]
    print(line)
