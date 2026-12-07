"""Проверяет, что марка реально отрисована на иконках, виджете и сплэше."""
import glob
import sys

from PIL import Image

ACCENT = (99, 214, 203)


def stats(path):
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    accent = 0
    visible = 0
    box = None
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if a < 20:
                continue
            visible += 1
            if abs(r - ACCENT[0]) < 60 and abs(g - ACCENT[1]) < 60 and abs(b - ACCENT[2]) < 60:
                accent += 1
                if box is None:
                    box = [x, y, x, y]
                else:
                    box[0] = min(box[0], x)
                    box[1] = min(box[1], y)
                    box[2] = max(box[2], x)
                    box[3] = max(box[3], y)
    return image.size, visible, accent, box


checks = []
checks += sorted(glob.glob("android/app/src/main/res/mipmap-*/ic_launcher.png"))
checks += ["android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png"]
checks += sorted(glob.glob("android/app/src/main/res/drawable-*/ic_widget_logo.png"))
checks += ["android/app/src/main/res/drawable-port-xxhdpi/splash.png", "android/app/src/main/res/drawable-land-xxhdpi/splash.png"]
checks += ["public/icon-192.png", "public/icon-512.png", "public/icon-maskable-512.png"]

failed = 0
for path in checks:
    size, visible, accent, box = stats(path)
    ok = accent > 30
    if not ok:
        failed += 1
    print(f"{'✓' if ok else '✗'} {path} {size} видимых={visible} акцентных={accent} bbox={box}")

print("\n" + ("Все иконки содержат марку" if failed == 0 else f"Проблемных файлов: {failed}"))
sys.exit(0 if failed == 0 else 1)
