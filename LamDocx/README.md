# LamDocx - Tai lieu do an AutoCare

Thu muc nay chua **tai lieu dung cho bao cao do an** - KHONG thuoc ve he thong
chay that, nen tach rieng de quan ly.

## Ket qua

| File | Mo ta |
|---|---|
| `Kiem-thu-he-thong.docx` | **Phan kiem thu he thong** - 36 trang, 174 test case, 15 bang |
| `Giao-dien-he-thong.docx` | **Tai lieu giao dien** - 52 trang, 67 hinh chup man hinh that |
| `images/` | 68 anh PNG chup tu dong tu he thong dang chay |
| `_scripts/` | Script dung de sinh lai tai lieu |

## 1. Phan kiem thu he thong

Sinh file Word theo dung dinh dang cua `chuong 3.docx` (Times New Roman 13pt,
gian dong 1.5, bang luoi den, 6 cot: ID / Ten truong hop / Cac buoc thuc hien /
Du lieu dau vao / Ket qua mong doi / Trang thai).

```bash
# Sinh lai tai lieu
python LamDocx/_scripts/build_test_docx.py

# Kiem tra cau truc (so bang, o rong, co mau, font)
python LamDocx/_scripts/check_test_docx.py

# (Tu chon) Xuat PDF de kiem tra bo cuc
powershell -ExecutionPolicy Bypass -File to_pdf.ps1   # sua path sang Kiem-thu-he-thong.docx
python LamDocx/_scripts/check_layout_test.py
python LamDocx/_scripts/render_preview.py 1 5 15 36
```

### Noi dung

12 chuyen de, 174 test case:

| Chuyen de | So test case |
|---|---|
| Xac thuc, tai khoan va phan quyen | 14 |
| Quan ly nguoi dung, vai tro va quyen | 14 |
| Quan ly lich hen | 15 |
| Quan ly khach hang va phuong tien | 11 |
| Quan ly nhan su, ca lam viec va lich | 17 |
| Quan ly dich vu, phu tung va kho | 19 |
| Quan ly phieu sua chua va bao gia | 21 |
| Quan ly hoa don, thanh toan va bao cao | 19 |
| Quan ly thong bao va tin tuc | 15 |
| Tro ly AI | 7 |
| Giao dien quan tri | 10 |
| Phi chuc nang | 12 |

**Moi test case deu dua tren hanh vi that** cua he thong, da doi chieu truc tiep
voi ma nguon va kiem thu tren cac API dang chay. Cac ma loi trong cot "Ket
qua mong doi" la ma loi that tu tung service (1000/9999 chung, 10xx user,
20xx khach hang + xe, 30xx nhan su, 40xx-46xx kho, 50xx-53xx lich hen,
60xx-65xx phieu sua chua, 71xx-72xx hoa don, 14xx xac thuc).

## 2. Tai lieu giao dien he thong

Yeu cau: Node.js, Python 3 (`python-docx`, `Pillow`), backend + frontend dev server
dang chay (`localhost:8000` va `localhost:5173`).

```bash
    20|# 1. Cai Playwright (chi mot lan)
cd LamDocx/_scripts && npm install && npx playwright install chromium

# 2. Chup man hinh
node capture.mjs          # 41 man hinh co ban
node capture-states.mjs   # modal / popup / panel
node capture-states2.mjs  # bell, chat widget, menu (selector chinh xac)

# 3. Cat anh quay toan trang thanh doan de doc
python slice_fullpage.py

# 4. Sinh file Word
python build_docx.py

# 5. (Tu chon) Xuat PDF de kiem tra bo cuc
powershell -ExecutionPolicy Bypass -File to_pdf.ps1
python check_layout.py    # doi chieu so anh / chu thich tung trang
```

## Tai khoan dung de chup
    40|
- `admin` / `Admin@123` - tai khoan seed cua `user-service` (V4__seed_data.sql)

## Diem can luu

- Script chup **chan SSE** (`/api/notifications/stream`) vi stream nay khong bao gio
  dung, `networkidle` se treo vo han.
- Tren giao dien khach hang, `header button` cuoi cung la **"Mo menu"** (mobile),
  khong phai chuong thong bao - phai dung selector `aria-label="Thong bao"`.
- Anh chup toan trang rat cao (1440x4081) nen duoc cat thanh nhieu doan de khong
    50|  tran trang trong Word.
- API tra ve envelope `{code, message, result}` - doc `result`, khong phai `data`.
- Khi tach mot test case, dung `~` lam dau dong moi trong o "Du lieu dau vao" va
  "Ket qua mong doi"; script tu tach thanh dong `<w:br/>`.
- Moi dong trong bang co `cantSplit` nen mot test case luon nam tron mot trang;
  dong header bang lap lai tren moi trang tiep theo.
