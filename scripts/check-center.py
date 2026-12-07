"""Проверяет, что марка на иконке центрирована: меряет отступы от краёв плитки."""
import sys
from collections import Counter

from PIL import Image

path = sys.argv[1]
image = Image.open(path).convert("RGBA")
width, height = image.size

# Ищем пиксели марки: акцентный цвет (или тёмный для инверсии) внутри плитки
pixels = image.load()
bbox = None
for y in range(height):
    for x in range(width):
        r, g, b, a = pixels[x, y]
        if a < 10:
            continue
        # марка — не фон плитки: заметно светлее фона
        if g > 120 and b > 120:
            if bbox is None:
                bbox = [x, y, x, y]
            else:
                bbox[0] = min(bbox[0], x)
                bbox[1] = min(bbox[1], y)
                bbox[2] = max(bbox[2], x)
                bbox[3] = max(bbox[3], y)

if bbox is None:
    print("марка не найдена")
    sys.exit(2)

left = bbox[0]
right = width - 1 - bbox[2]
top = bbox[1]
bottom = height - 1 - bbox[3]

print(f"размер: {width}x{height}")
print(f"отступы: слева {left}, справа {right}, сверху {top}, снизу {bottom}")
print(f"разница по X: {abs(left - right)} px, по Y: {abs(top - bottom)} px")

ok = abs(left - right) <= 3 and abs(top - bottom) <= 3
print("ВЕРДИКТ:", "марка по центру" if ok else "марка смещена")
sys.exit(0 if ok else 1)
