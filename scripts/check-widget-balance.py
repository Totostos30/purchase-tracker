"""Проверяет композицию виджета: чек крупнее, отступы слева и сверху равны."""
import glob
import sys

from PIL import Image

ACCENT = (99, 214, 203)
BASE = (17, 23, 18)


def accent_points(path):
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    points = []
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if a < 20:
                continue
            if abs(r - ACCENT[0]) < 60 and abs(g - ACCENT[1]) < 60 and abs(b - ACCENT[2]) < 60:
                points.append((x, y))
    return image.size, points


failed = 0
for path in sorted(glob.glob("android/app/src/main/res/drawable-*/ic_widget_logo.png")):
    size, points = accent_points(path)
    w, h = size

    # Только чек: левая верхняя половина, без плюса
    mark = [p for p in points if p[0] < w * 0.72 and p[1] < h * 0.72]
    if not mark:
        print(f"✗ {path}: чек не найден")
        failed += 1
        continue

    left = min(p[0] for p in mark)
    top = min(p[1] for p in mark)
    right = max(p[0] for p in mark)
    bottom = max(p[1] for p in mark)

    equal_margins = abs(left - top) <= 2
    big_enough = 0.55 <= (right - left) / w <= 0.63
    ok = equal_margins and big_enough
    if not ok:
        failed += 1

    print(
        f"{'✓' if ok else '✗'} {path} {size}: слева={left} сверху={top} "
        f"(разница {abs(left - top)}), чек {(right - left) / w:.0%} ширины"
    )

print("\n" + ("Виджет сбалансирован" if failed == 0 else f"Проблемных файлов: {failed}"))
sys.exit(0 if failed == 0 else 1)
