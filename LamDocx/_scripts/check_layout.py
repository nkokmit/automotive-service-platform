"""
Kiem tra bo cuc: moi trang PDF co bao nhieu anh va chu thich "Hinh N." nao,
de phat hien truong hop chu thich bi tach ra khoi anh.
"""
import os
import re

import pypdfium2 as pdfium

HERE = os.path.dirname(os.path.abspath(__file__))
PDF = os.path.join(HERE, "preview.pdf")

doc = pdfium.PdfDocument(PDF)
cap_re = re.compile(r"Hình\s+(\d+)\.")

for i in range(len(doc)):
    page = doc[i]
    text = page.get_textpage().get_text_range()
    caps = [int(m.group(1)) for m in cap_re.finditer(text)]

    # Dem so anh nhung trang nay (dung bang cach dem so object 'Do' co kich thuoc lon).
    n_img = 0
    for obj in page.get_objects():
        try:
            w = obj.get_width()
            h = obj.get_height()
            if w and h and w > 100 and h > 100:
                n_img += 1
        except Exception:
            pass

    print(f"p{i+1:02d}  imgs={n_img}  caps={caps}")
