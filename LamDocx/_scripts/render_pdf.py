"""Render cac trang PDF thanh PNG de kiem tra truc quan bo cuc."""
import os
import sys

import pypdfium2 as pdfium

HERE = os.path.dirname(os.path.abspath(__file__))
PDF = os.path.join(HERE, "preview.pdf")
OUT = os.path.join(HERE, "preview_pages")
os.makedirs(OUT, exist_ok=True)

pages = [int(x) for x in sys.argv[1:]] or [1, 3, 4, 5, 6, 19, 20, 30, 40, 49]

doc = pdfium.PdfDocument(PDF)
print("total pages:", len(doc))
for n in pages:
    if n < 1 or n > len(doc):
        continue
    page = doc[n - 1]
    bitmap = page.render(scale=1.4)
    img = bitmap.to_pil()
    out = os.path.join(OUT, f"page-{n:02d}.png")
    img.save(out)
    print("wrote", out, img.size)
