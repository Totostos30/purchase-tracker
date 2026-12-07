"""Проверяет виджет: плитка по размеру иконки, смещена чуть вверх, плюс на месте."""
import glob
import sys

from PIL import Image

ACCENT = (99, 214, 203)


def analyze(path):
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    visible, accent = [], []
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if a < 20:
                continue
            visible.append((x, y))
            if abs(r - ACCENT[0]) < 60 and abs(g - ACCENT[1]) < 60 and abs(b - ACCENT[2]) < 60:
                accent.append((x, y))
    return image.size, visible, accent


failed = 0
for path in sorted(glob.glob("android/app/src/main/res/drawable-*/ic_widget_logo.png")):
    size, visible, accent = analyze(path)
    w, h = size
    if not visible or not accent:
        print(f"✗ {path}: пусто")
        failed += 1
        continue

    vx = [p[0] for p in visible]
    vy = [p[1] for p in visible]
    tile_h = max(vy) - min(vy) + 1
    tile_w = max(vx) - min(vx) + 1
    top = min(vy)
    bottom = h - 1 - max(vy)
    left = min(vx)
    right = w - 1 - max(vx)

    shifted_up = top < bottom  # компенсация: сверху меньше, снизу больше
    size_ok = 0.78 <= tile_w / w <= 0.86
    ok = shifted_up and size_ok and abs(left - right) <= 2
    if not ok:
        failed += 1
    print(
        f"{'✓' if ok else '✗'} {path} {size}: плитка {tile_w / w:.0%}, "
        f"поля слева/справа {left}/{right}, сверху/снизу {top}/{bottom}"
    )

print("\n" + ("Виджет поднят и по размеру иконки" if failed == 0 else f"Проблемных файлов: {failed}"))
sys.exit(0 if failed == 0 else 1)
