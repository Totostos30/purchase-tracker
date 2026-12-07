"""Рисует правдоподобное «фото» чека на столе: бумага с текстом, наклон, тени."""
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 3000, 4000
random.seed(7)

# Стол: тёмное дерево с лёгким градиентом и шумом
table = Image.new("RGB", (W, H), (86, 63, 45))
pixels = table.load()
for y in range(H):
    shade = 1 - y / H * 0.35
    for x in range(0, W, 1):
        n = random.randint(-10, 10)
        pixels[x, y] = (
            int((86 + n) * shade),
            int((63 + n) * shade),
            int((45 + n) * shade),
        )
table = table.filter(ImageFilter.GaussianBlur(2))

# Чек: белая бумага с неровным низом
receipt_w, receipt_h = 1500, 2300
receipt = Image.new("RGB", (receipt_w, receipt_h), (247, 246, 242))
draw = ImageDraw.Draw(receipt)

try:
    font = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 46)
    small = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 38)
except OSError:
    font = ImageFont.load_default()
    small = font

y = 90
draw.text((90, y), "ООО «ПЯТЁРОЧКА»", font=font, fill=(20, 20, 20))
y += 80
draw.text((90, y), "ИНН 7701234567  КАССА 0012", font=small, fill=(60, 60, 60))
y += 70
draw.text((90, y), "ЧЕК № 0042  01.12.2026 19:42", font=small, fill=(60, 60, 60))
y += 90
draw.line([(80, y), (receipt_w - 80, y)], fill=(120, 120, 120), width=3)
y += 50

goods = [
    ("Молоко 3,2% 1 л", 1, 89.99),
    ("Хлеб Бородинский", 1, 59.99),
    ("Сыр Гауда 200 г", 1, 219.0),
    ("Йогурт питьевой", 2, 45.5),
    ("Бананы 1 кг", 1, 109.9),
    ("Кофе зерновой 250 г", 1, 599.0),
    ("Салфетки 100 шт", 1, 79.9),
    ("Сметана 20% 300 г", 1, 129.9),
]
total = 0
for name, qty, price in goods:
    s = qty * price
    total += s
    draw.text((80, y), name, font=small, fill=(25, 25, 25))
    y += 56
    draw.text((80, y), f"{qty} x {price:.2f}", font=small, fill=(70, 70, 70))
    draw.text((receipt_w - 340, y), f"{s:.2f}", font=small, fill=(20, 20, 20))
    y += 74

y += 20
draw.line([(80, y), (receipt_w - 80, y)], fill=(120, 120, 120), width=3)
y += 40
draw.text((80, y), "ИТОГ", font=font, fill=(10, 10, 10))
draw.text((receipt_w - 380, y), f"{total:.2f}", font=font, fill=(10, 10, 10))
y += 90
draw.text((80, y), "БЕЗНАЛИЧНЫМИ", font=small, fill=(40, 40, 40))
draw.text((receipt_w - 380, y), f"{total:.2f}", font=small, fill=(40, 40, 40))
y += 80
draw.text((80, y), "СДАЧА 0.00", font=small, fill=(40, 40, 40))

# Неровный (рваный) низ чека
for x in range(0, receipt_w, 60):
    draw.polygon([(x, receipt_h - 8), (x + 30, receipt_h - 46), (x + 60, receipt_h - 8)], fill=(86, 63, 45))

receipt = receipt.rotate(-3.2, resample=Image.BICUBIC, expand=True, fillcolor=(0, 0, 0))
mask = Image.new("L", receipt.size, 0)
mask_draw = ImageDraw.Draw(mask)
mask_draw.rectangle([6, 6, receipt.size[0] - 6, receipt.size[1] - 6], fill=255)

# Тень под чеком
shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
shadow_draw = ImageDraw.Draw(shadow)
px, py = 700, 900
shadow_draw.rectangle([px + 26, py + 34, px + receipt.size[0] + 26, py + receipt.size[1] + 34], fill=(0, 0, 0, 130))
shadow = shadow.filter(ImageFilter.GaussianBlur(26))
table = Image.alpha_composite(table.convert("RGBA"), shadow)

table.paste(receipt, (px, py), mask)

out = Path("docs/photo-pipeline")
out.mkdir(parents=True, exist_ok=True)
table.convert("RGB").save(out / "sample-scene.jpg", quality=92)
print("готово:", out / "sample-scene.jpg", table.size)
