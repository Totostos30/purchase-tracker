"""Проверяет, что на экране APK отрисовался интерфейс, а не белый экран/ошибка."""
import sys
from collections import Counter

from PIL import Image

path = sys.argv[1] if len(sys.argv) > 1 else "shots/apk-screen.png"
image = Image.open(path).convert("RGB")
width, height = image.size

# Прореживаем, чтобы быстро считать статистику
small = image.resize((width // 4, height // 4))
pixels = list(small.getdata())
colors = Counter(pixels)

unique = len(colors)
most_common = colors.most_common(3)
dominant_share = most_common[0][1] / len(pixels)

# Тёмные пиксели = текст/иконки, цветные = акценты интерфейса
dark = sum(1 for r, g, b in pixels if r + g + b < 240)
saturated = sum(1 for r, g, b in pixels if max(r, g, b) - min(r, g, b) > 40)

print(f"размер: {width}x{height}")
print(f"уникальных цветов: {unique}")
print(f"доля самого частого цвета: {dominant_share:.1%}")
print(f"тёмных пикселей (текст): {dark / len(pixels):.1%}")
print(f"насыщенных (акценты): {saturated / len(pixels):.1%}")
print(f"топ-3 цвета: {most_common}")

ok = unique > 400 and dominant_share < 0.9 and dark > 300 and saturated > 100
print("ВЕРДИКТ:", "интерфейс отрисован" if ok else "похоже на пустой экран/ошибку")
sys.exit(0 if ok else 2)
