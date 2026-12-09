"""Kiểm tra bố cục: bảng có bị vỡ qua trang không, header lặp lại không."""

import pymupdf

PDF = r'd:\automotive-service-platform\LamDocx\_scripts\preview_test.pdf'

doc = pymupdf.open(PDF)
W, H = doc[0].rect.width, doc[0].rect.height
print(f'Kích thước trang: {W:.1f} x {H:.1f} pt')
print(f'Vùng in (sau lề 3cm trái, 2cm phải): {W - 85 - 57:.1f} pt\n')

for i, page in enumerate(doc, start=1):
    txt = page.get_text().strip()
    lines = [l for l in txt.split('\n') if l.strip()]
    has_id_header = any('Tên trường hợp kiểm thử' in l for l in lines)
    ids = []
    for l in lines:
        s = l.strip()
        if s.isdigit() and 1 <= int(s) <= 174:
            ids.append(int(s))
    print(f'--- Trang {i:2d} | {len(lines):3d} dòng | '
          f'header bảng TC: {"CÓ" if has_id_header else "không"} | '
          f'ID: {ids[:3]}...{ids[-2:] if len(ids) > 3 else ""}')

    # phat hien noi dung tran ra ngoai le
    for b in page.get_text('blocks'):
        x0, y0, x1, y1 = b[:4]
        if x1 > W - 50 or x0 < 45:
            print(f'    [!] Tran ngoai vung in: x0={x0:.0f} x1={x1:.0f} '
                  f'| {b[4][:60]!r}')

doc.close()
