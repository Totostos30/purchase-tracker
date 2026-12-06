"""Копирует иконку приложения в PNG для виджета: виджет должен выглядеть как иконка."""
from pathlib import Path

from PIL import Image

res = Path("android/app/src/main/res")

# Плотности как у иконок запуска; берём круглую версию — она совпадает с тем,
# что видно на рабочем столе.
SOURCES = {
    "drawable-mdpi": ("mipmap-mdpi", 56),
    "drawable-hdpi": ("mipmap-hdpi", 84),
    "drawable-xhdpi": ("mipmap-xhdpi", 112),
    "drawable-xxhdpi": ("mipmap-xxhdpi", 168),
    "drawable-xxxhdpi": ("mipmap-xxxhdpi", 224),
}

for target_folder, (source_folder, size) in SOURCES.items():
    source = res / source_folder / "ic_launcher_round.png"
    if not source.exists():
        source = res / source_folder / "ic_launcher.png"
    image = Image.open(source).convert("RGBA")
    if image.size != (size, size):
        image = image.resize((size, size), Image.LANCZOS)
    target = res / target_folder
    target.mkdir(parents=True, exist_ok=True)
    image.save(target / "ic_widget_logo.png")

print("иконка для виджета обновлена")
