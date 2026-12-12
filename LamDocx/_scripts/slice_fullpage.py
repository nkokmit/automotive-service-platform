"""Cat anh chup toan trang thanh nhieu doan de doc duoc trong Word."""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.abspath(os.path.join(HERE, "..", "images"))

# (file goc, so doan) - moi doan cao toi da 1400px (viewport cao 900 -> an overlap)
TARGETS = [
    ("50-full-home", 3),
    ("51-full-admin-dashboard", 2),
    ("52-full-admin-bookings", 3),
    ("53-full-admin-work-orders", 2),
]

MAX_H = 1400
OVERLAP = 120

for name, parts in TARGETS:
    src = os.path.join(IMG, f"{name}.png")
    if not os.path.isfile(src):
        print("MISS", src)
        continue
    im = Image.open(src)
    w, h = im.size
    if h <= MAX_H:
        print("skip (short)", name)
        continue

    # Chia deu theo `parts` doan, co overlap de khong mat noi dung.
    seg = h // parts + 1
    step = max(1, (h - OVERLAP) // parts)
    for i in range(parts):
        top = i * step
        bottom = min(h, top + seg)
        if top >= h:
            break
        crop = im.crop((0, top, w, bottom))
        out = os.path.join(IMG, f"{name}-part{i + 1}.png")
        crop.save(out, optimize=True)
        print(f"{name}-part{i+1}.png  {crop.size}")
