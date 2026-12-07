"""Виджет: плитка почти как клетка, чек с равными отступами, плюс в углу."""
import glob
import sys

from PIL import Image

BASE = (17, 23, 18)
ACCENT = (99, 214, 203)


def analyze(path):
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    visible = []
    accent = []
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
    tile_w = max(vx) - min(vx) + 1
    tile_left = min(vx)
    tile_right = w - 1 - max(vx)

    # Чек — акцент слева сверху, без плюса
    mark = [p for p in accent if p[0] < tile_left + tile_w * 0.72 and p[1] < min(vy) + tile_w * 0.72]
    if not mark:
        print(f"✗ {path}: чек не найден")
        failed += 1
        continue

    mark_left = min(p[0] for p in mark) - tile_left
    mark_top = min(p[1] for p in mark) - min(vy)
    mark_width = (max(p[0] for p in mark) - min(p[0] for p in mark)) / tile_w

    tile_share = tile_w / w
    corner = [p for p in accent if p[0] > tile_left + tile_w * 0.6 and p[1] > min(vy) + tile_w * 0.6]

    ok = (
        0.78 <= tile_share <= 0.86
        and abs(mark_left - mark_top) <= 2
        and 0.45 <= mark_width <= 0.65
        and len(corner) > 20
        and abs(tile_left - tile_right) <= 2
    )
    if not ok:
        failed += 1

    print(
        f"{'✓' if ok else '✗'} {path} {size}: плитка {tile_share:.0%} файла, "
        f"чек {mark_width:.0%} плитки, отступы {mark_left}/{mark_top}, плюс {len(corner)} px"
    )

print("\n" + ("Виджет как обычная иконка" if failed == 0 else f"Проблемных файлов: {failed}"))
sys.exit(0 if failed == 0 else 1)
