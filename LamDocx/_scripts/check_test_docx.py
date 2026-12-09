import os
import re

from docx import Document

PATH = r'd:\automotive-service-platform\LamDocx\Kiem-thu-he-thong.docx'
d = Document(PATH)

print('=' * 60)
print('TÀI LIỆU:', os.path.basename(PATH))
print('Kích thước:', round(os.path.getsize(PATH) / 1024), 'KB')
print('Số đoạn văn:', len(d.paragraphs))
print('Số bảng:', len(d.tables))
print('=' * 60)

print('\n--- CÁC HEADING ---')
for p in d.paragraphs:
    if p.style.name.startswith('Heading'):
        print(f'  [{p.style.name}] {p.text}')

print('\n--- CÁC BẢNG ---')
for i, t in enumerate(d.tables):
    hdr = ' | '.join(c.text for c in t.rows[0].cells)
    print(f'  Bảng {i}: {len(t.rows)} hàng x {len(t.columns)} cột | header: {hdr[:70]}')
    # check all rows have same cell count and no empty ID
    for r in t.rows[1:]:
        assert len(r.cells) == len(t.columns), 'Sai so cot'
    if len(t.rows) > 1:
        ids = [r.cells[0].text for r in t.rows[1:]]
        print(f'      ID: {ids[0]} .. {ids[-1]} ({len(ids)} dong)')

print('\n--- KIỂM TRA CÁC Ô KHÔNG RỖNG ---')
empty = 0
for i, t in enumerate(d.tables):
    for ri, r in enumerate(t.rows):
        for ci, c in enumerate(r.cells):
            if not c.text.strip():
                empty += 1
                print(f'  [RỖNG] bảng {i} hàng {ri} cột {ci}')
print('  Số ô rỗng:', empty)

print('\n--- KIỂM TRA ĐỘ DÀI Ô (quá dài sẽ vỡ bố cục) ---')
for i, t in enumerate(d.tables):
    for ri, r in enumerate(t.rows):
        for ci, c in enumerate(r.cells):
            longest = max((len(line) for line in c.text.split('\n')), default=0)
            if longest > 120:
                print(f'  [DÀI] bảng {i} hàng {ri} cột {ci}: {longest} ký tự')

print('\n--- ĐỊNH DẠNG ---')
sec = d.sections[0]
print('  Trang:', sec.page_width.cm, 'x', sec.page_height.cm, 'cm')
print('  Lề trái/phải/trên/dưới:',
      sec.left_margin.cm, sec.right_margin.cm, sec.top_margin.cm, sec.bottom_margin.cm)
n = d.styles['Normal']
print('  Normal:', n.font.name, n.font.size.pt, 'pt | giãn dòng',
      n.paragraph_format.line_spacing)

print('\n--- KIỂM TRA CỠ CHỮ TRONG BẢNG ---')
t0 = d.tables[3]
sizes = set()
for r in t0.rows:
    for c in r.cells:
        for p in c.paragraphs:
            for run in p.runs:
                if run.font.size:
                    sizes.add(run.font.size.pt)
print('  Các cỡ chữ dùng trong bảng:', sorted(sizes))

print('\n--- LƯU Ý ĐỊNH DẠNG BẢNG ---')
xml = d.tables[3]._tbl.tblPr.xml
print('  tblBorders có trong XML:', 'tblBorders' in xml)
print('  tblLayout fixed:', 'tblLayout' in xml)

print('\n--- FOOTER ---')
fp = sec.footer.paragraphs[0]
print('  Nội dung footer:', repr(fp.text), '| có field PAGE:', 'PAGE' in fp._p.xml)

print('\nOK - kiểm tra hoàn tất.')
