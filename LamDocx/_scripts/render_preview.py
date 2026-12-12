"""Rasterise các trang PDF để kiểm tra bố cục bằng mắt."""

import os
import sys

import pymupdf

PDF = r'd:\automotive-service-platform\LamDocx\_scripts\preview_test.pdf'
OUT_DIR = r'd:\automotive-service-platform\LamDocx\_scripts\_preview'

os.makedirs(OUT_DIR, exist_ok=True)

pages = [int(p) for p in sys.argv[1:]] or [1, 2, 3, 8, 20, 34]

doc = pymupdf.open(PDF)
print('Tổng số trang:', doc.page_count)

for pno in pages:
    if pno < 1 or pno > doc.page_count:
        continue
    page = doc[pno - 1]
    pix = page.get_pixmap(dpi=110)
    path = os.path.join(OUT_DIR, f'page-{pno:02d}.png')
    pix.save(path)
    print('  ->', path)

doc.close()
