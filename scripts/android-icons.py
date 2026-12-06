"""Готовит PNG-иконки Android из нашего логотипа (public/icon-512.png)."""
from pathlib import Path

from PIL import Image

src = Image.open("public/icon-512.png").convert("RGBA")
res = Path("android/app/src/main/res")

# Плотности: имя папки → размер иконки запуска
DENSITIES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

for folder, size in DENSITIES.items():
    target = res / folder
    target.mkdir(parents=True, exist_ok=True)
    icon = src.resize((size, size), Image.LANCZOS)
    icon.save(target / "ic_launcher.png")
    icon.save(target / "ic_launcher_round.png")
    # Адаптивная иконка: рисунок в безопасной зоне 66%
    fg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * 0.66)
    scaled = src.resize((inner, inner), Image.LANCZOS)
    fg.paste(scaled, ((size - inner) // 2, (size - inner) // 2), scaled)
    fg.save(target / "ic_launcher_foreground.png")

# Логотип для виджета: отдельный PNG, чтобы RemoteViews не спотыкался об адаптивную иконку
for folder, size in {"drawable-mdpi": 56, "drawable-hdpi": 84, "drawable-xhdpi": 112, "drawable-xxhdpi": 168}.items():
    target = res / folder
    target.mkdir(parents=True, exist_ok=True)
    src.resize((size, size), Image.LANCZOS).save(target / "ic_widget_logo.png")

print("иконки записаны")
