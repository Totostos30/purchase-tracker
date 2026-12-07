"""Проверяет виджет: марка и плюс в правом нижнем углу, иконку — размер марки."""
import glob
import sys

from PIL import Image

BASE = (17, 23, 18)
ACCENT = (99, 214, 203)


def accent_pixels(path):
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

# Виджет: акцент есть и в центре, и в правом нижнем углу
for path in sorted(glob.glob("android/app/src/main/res/drawable-*/ic_widget_logo.png")):
    size, points = accent_pixels(path)
    w, h = size
    corner = [p for p in points if p[0] > w * 0.6 and p[1] > h * 0.6]
    center = [p for p in points if w * 0.3 < p[0] < w * 0.7 and h * 0.3 < p[1] < h * 0.7]
    ok = len(points) > 50 and len(corner) > 20 and len(center) > 20
    if not ok:
        failed += 1
    print(f"{'✓' if ok else '✗'} {path} {size}: всего={len(points)}, угол={len(corner)}, центр={len(center)}")

# Иконка: марка занимает больше прежнего (было ~62% ширины, стало ~70%+)
for path in ["android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png"]:
    size, points = accent_pixels(path)
    w, h = size
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    width_share = (max(xs) - min(xs)) / w
    height_share = (max(ys) - min(ys)) / h
    centered = abs((min(xs) + max(xs)) / 2 - w / 2) < 3 and abs((min(ys) + max(ys)) / 2 - h / 2) < 3
    ok = width_share > 0.63 and height_share > 0.63 and centered
    if not ok:
        failed += 1
    print(
        f"{'✓' if ok else '✗'} {path} {size}: марка {width_share:.0%}×{height_share:.0%}, "
        f"по центру: {centered}"
    )

print("\n" + ("Виджет с плюсом, марка крупнее" if failed == 0 else f"Проблемных файлов: {failed}"))
sys.exit(0 if failed == 0 else 1)
