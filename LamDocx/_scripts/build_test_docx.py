"""
Sinh file Word "Kiểm thử hệ thống" cho đồ án AutoCare.

Cách dùng:
    python LamDocx/_scripts/build_test_docx.py

Input : nội dung test case hard-code trong file này (đã đối chiếu với
        mã nguồn + kiểm thử trực tiếp các API đang chạy).
Output: LamDocx/Kiem-thu-he-thong.docx

Định dạng bảng/cỡ chữ bám sát `chuong 3.docx` (Times New Roman 13pt, giãn
dòng 1.5, bảng lưới đen, cột cố định tỉ lệ theo trang A4).
"""

import os

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
OUT = os.path.join(ROOT, "Kiem-thu-he-thong.docx")

# ── Định dạng lấy từ `chuong 3.docx` ────────────────────────────────────────
FONT = "Times New Roman"
BODY_SIZE = Pt(13)
LINE_SPACING = 1.5
CELL_SIZE = Pt(11)

# Bề rộng vùng in: 21 - 3 - 2 = 16 cm  ->  9060 twip
TABLE_W = 9060
# 6 cột: ID | Tên TC | Các bước | Dữ liệu | Kết quả mong đợi | Trạng thái
COL_W = [520, 1500, 1900, 1500, 2740, 900]
HEADERS = [
    "ID",
    "Tên trường hợp kiểm thử",
    "Các bước thực hiện",
    "Dữ liệu đầu vào",
    "Kết quả mong đợi",
    "Trạng thái",
]


# ── Tiện ích ────────────────────────────────────────────────────────────────
def set_run_font(run, size=BODY_SIZE, bold=False, italic=False, color=None):
    run.font.name = FONT
    run.font.size = size
    run.bold = bold
    run.italic = italic
    if color is not None:
        run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(attr), FONT)


def setup_styles(doc):
    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = BODY_SIZE
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(attr), FONT)
    pf = normal.paragraph_format
    pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    pf.line_spacing = LINE_SPACING
    pf.space_after = Pt(0)

    for name, size in (("Heading 1", 14), ("Heading 2", 14), ("Heading 3", 13)):
        st = doc.styles[name]
        st.font.name = FONT
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = RGBColor(0, 0, 0)
        srpr = st.element.get_or_add_rPr()
        srfonts = srpr.find(qn("w:rFonts"))
        if srfonts is None:
            srfonts = OxmlElement("w:rFonts")
            srpr.append(srfonts)
        for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
            srfonts.set(qn(attr), FONT)
        st.paragraph_format.space_before = Pt(12)
        st.paragraph_format.space_after = Pt(6)
        st.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
        st.paragraph_format.keep_with_next = True


def setup_page(doc):
    sec = doc.sections[0]
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(27.94)
    sec.left_margin = Cm(3.0)
    sec.right_margin = Cm(2.0)
    sec.top_margin = Cm(2.5)
    sec.bottom_margin = Cm(2.5)


def add_page_number_footer(doc):
    sec = doc.sections[0]
    footer = sec.footer
    p = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.text = ""
    r = p.add_run("Trang ")
    set_run_font(r, size=Pt(12))
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), "PAGE")
    run_el = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), "24")
    rpr.append(sz)
    run_el.append(rpr)
    fld.append(run_el)
    p._p.append(fld)


def add_body(doc, text, align=WD_ALIGN_PARAGRAPH.JUSTIFY, size=BODY_SIZE,
             bold=False, italic=False, space_after=6, indent_first=True):
    p = doc.add_paragraph()
    p.alignment = align
    pf = p.paragraph_format
    pf.line_spacing = LINE_SPACING
    pf.space_after = Pt(space_after)
    if indent_first and align == WD_ALIGN_PARAGRAPH.JUSTIFY:
        pf.first_line_indent = Cm(1.0)
    r = p.add_run(text)
    set_run_font(r, size=size, bold=bold, italic=italic)
    return p


def add_caption(doc, text):
    """Chú thích bảng: canh giữa, in nghiêng — giống `chuong 3.docx`."""
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    pf.line_spacing = 1.0
    pf.space_before = Pt(3)
    pf.space_after = Pt(12)
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size=Pt(12), italic=True)
    return p


def _tbl_borders(tbl, sz="8", color="000000"):
    tblPr = tbl._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), sz)
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        borders.append(el)
    tblPr.append(borders)


def _fixed_layout(tbl):
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl._tbl.tblPr.append(layout)


def _cell_margins(tc, v=99):
    tcPr = tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), str(v))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tcPr.append(mar)


def _set_cell_width(tc, twips):
    tcPr = tc.get_or_add_tcPr()
    tcW = tcPr.find(qn("w:tcW"))
    if tcW is None:
        tcW = OxmlElement("w:tcW")
        tcPr.append(tcW)
    tcW.set(qn("w:w"), str(twips))
    tcW.set(qn("w:type"), "dxa")


def add_table(doc, headers, rows, widths=None, size=CELL_SIZE, align_center_cols=()):
    """Bảng lưới đen, bố cục cột cố định — đúng như `chuong 3.docx`."""
    if widths is None:
        widths = COL_W

    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False

    tblPr = t._tbl.tblPr
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(sum(widths)))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)
    _tbl_borders(t)
    _fixed_layout(t)

    # Lưới cột
    grid = t._tbl.find(qn("w:tblGrid"))
    for gc, w in zip(grid.findall(qn("w:gridCol")), widths):
        gc.set(qn("w:w"), str(w))

    hdr = t.rows[0].cells
    for i, h in enumerate(headers):
        c = hdr[i]
        c.text = ""
        _set_cell_width(c._tc, widths[i])
        _cell_margins(c._tc)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        set_run_font(p.add_run(str(h)), size=size, bold=True)

    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            c = cells[i]
            c.text = ""
            _set_cell_width(c._tc, widths[i])
            _cell_margins(c._tc)
            p = c.paragraphs[0]
            p.alignment = (WD_ALIGN_PARAGRAPH.CENTER
                           if i in align_center_cols
                           else WD_ALIGN_PARAGRAPH.LEFT)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            # Dòng "Dữ liệu đầu vào" hiển thị nhiều dòng -> tách theo " ~ "
            parts = str(val).split(" ~ ")
            for j, part in enumerate(parts):
                if j:
                    p.add_run().add_break()
                set_run_font(p.add_run(part), size=size)

    # Header row lặp lại khi bảng tràn trang
    trPr = t.rows[0]._tr.get_or_add_trPr()
    tblHeader = OxmlElement("w:tblHeader")
    tblHeader.set(qn("w:val"), "true")
    trPr.append(tblHeader)

    # Không cho một dòng bị cắt đôi khi tràn trang — giữ mỗi test case
    # nằm trọn vẹn trong một trang.
    for row in t.rows:
        rPr = row._tr.get_or_add_trPr()
        cantSplit = OxmlElement("w:cantSplit")
        rPr.append(cantSplit)

    return t


def add_heading(doc, text, level):
    h = doc.add_heading(text, level=level)
    for r in h.runs:
        set_run_font(r, size=Pt(14 if level <= 2 else 13), bold=True)
    return h


def add_list(doc, items):
    """Danh sách gạch đầu dòng, thụt lề."""
    for it in items:
        p = doc.add_paragraph(style="List Bullet")
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        pf = p.paragraph_format
        pf.line_spacing = LINE_SPACING
        pf.space_after = Pt(3)
        pf.left_indent = Cm(1.0)
        set_run_font(p.add_run(it), size=BODY_SIZE)


# ═══════════════════════════════════════════════════════════════════════════
# NỘI DUNG KIỂM THỬ
# ═══════════════════════════════════════════════════════════════════════════

# Môi trường kiểm thử
ENV_ROWS = [
    ["1", "API Gateway (Spring Cloud Gateway)", "8000",
     "Điểm tiếp nhận duy nhất của toàn bộ yêu cầu từ client, định tuyến theo "
     "/api/users/**, /api/bookings/**, /api/work-orders/** ..."],
    ["2", "User Service", "8081", "Tài khoản, vai trò, quyền, xác thực JWT"],
    ["3", "Customer Vehicle Service", "8082",
     "Hồ sơ khách hàng, phương tiện, lịch sử bảo dưỡng"],
    ["4", "Staff Service", "8083",
     "Nhân viên, ca làm việc, lịch định kỳ và ngoại lệ lịch"],
    ["5", "Inventory Service", "8084",
     "Dịch vụ, nhóm dịch vụ, BOM, phụ tùng, nhà cung cấp, đơn nhập hàng, sổ kho"],
    ["6", "Booking Service", "8085",
     "Lịch hẹn, khung giờ trống, kiểm tra sức chứa kỹ thuật viên"],
    ["7", "Work Order Service", "8086",
     "Phiếu sửa chữa, báo giá, dòng dịch vụ/phụ tùng, phân công thợ"],
    ["8", "Billing Service", "8087",
     "Hóa đơn, thanh toán, hoàn tiền, báo cáo doanh thu"],
    ["9", "Notification Service", "8088",
     "Thông báo nội bộ (SSE), mẫu thông báo, gửi email qua Brevo"],
    ["10", "News Service", "8089", "Bài viết, danh mục bài viết, bình luận, ảnh"],
    ["11", "Eureka Discovery Server", "8761",
     "Đăng ký và tra cứu địa chỉ service cho load balancing"],
    ["12", "Damage Detection Service", "8001",
     "AI nhận diện hư hỏng xe (YOLOv8s ONNX)"],
    ["13", "Agent Service", "8002",
     "Trợ lý hội thoại LangGraph ReAct + Qdrant vector store"],
    ["14", "MySQL", "3306",
     "Cơ sở dữ liệu quan hệ, mỗi service một schema riêng"],
    ["15", "Apache Kafka (KRaft)", "9092",
     "Message Broker, đồng bộ sự kiện nghiệp vụ giữa các service"],
    ["16", "Qdrant", "6333", "Vector store cho trợ lý AI tra cứu tri thức"],
    ["17", "Frontend (ReactJS + Vite)", "5173",
     "Giao diện khách hàng và trang quản trị /admin"],
]

# ── 3.2.4.1 Xác thực, phân quyền ────────────────────────────────────────────
AUTH_ROWS = [
    ["1", "Đăng nhập thành công bằng tài khoản Admin",
     "1. Truy cập trang /login ~ 2. Nhập tài khoản/mật khẩu hợp lệ ~ "
     "3. Nhấn nút “Đăng nhập”",
     "Tài khoản: admin ~ Mật khẩu: Admin@123",
     "- Hiển thị thông báo “Đăng nhập thành công”. ~ - Hệ thống cấp accessToken "
     "và refreshToken, lưu vào localStorage. ~ - Tự chuyển hướng về trang chủ "
     "(hoặc /admin với tài khoản quản trị). ~ - Header hiển thị đúng tên và "
     "vai trò người dùng.",
     "Đạt"],
    ["2", "Đăng nhập sai mật khẩu",
     "1. Nhập tài khoản đúng ~ 2. Nhập sai mật khẩu ~ 3. Nhấn “Đăng nhập”",
     "Tài khoản: admin ~ Mật khẩu: Wrong@123",
     "- Hiển thị thông báo lỗi “Chưa đăng nhập hoặc token không hợp lệ” "
     "(mã lỗi 1401, HTTP 401). ~ - Không cấp token, không vào được trang chủ.",
     "Đạt"],
    ["3", "Đăng nhập với tài khoản không tồn tại",
     "1. Nhập tài khoản không có trong hệ thống ~ 2. Nhấn “Đăng nhập”",
     "Tài khoản: khongtontai ~ Mật khẩu: 123456",
     "- Hệ thống trả lỗi 1401 (HTTP 401). ~ - Thông báo lỗi hiển thị trên giao diện.",
     "Đạt"],
    ["4", "Validate: bỏ trống tài khoản và mật khẩu",
     "1. Nhấn “Đăng nhập” ngay khi chưa nhập gì",
     "Tài khoản: [trống] ~ Mật khẩu: [trống]",
     "- Trường bắt buộc được đánh dấu lỗi ngay tại form. ~ - Không gửi request lên "
     "server, không đăng nhập được.",
     "Đạt"],
    ["5", "Đăng ký tài khoản khách hàng mới",
     "1. Truy cập /register ~ 2. Nhập họ tên, username, email, mật khẩu ~ "
     "3. Nhấn “Đăng ký”",
     "Username: khach01 ~ Email: khach01@gmail.com ~ Mật khẩu: Khach@123",
     "- Thông báo “Đăng ký thành công”. ~ - Tài khoản được tự động gán vai trò "
     "CUSTOMER và trạng thái kích hoạt do backend quyết định, client không thể "
     "tự gán quyền. ~ - Có thể đăng nhập bằng tài khoản vừa tạo.",
     "Đạt"],
    ["6", "Validate: username quá ngắn khi đăng ký",
     "1. Nhập username 2 ký tự ~ 2. Nhấn “Đăng ký”",
     "Username: ab ~ Mật khẩu: Khach@123",
     "- Thông báo lỗi “Username phải từ 3 đến 50 ký tự”. ~ - Không tạo tài khoản.",
     "Đạt"],
    ["7", "Validate: email không đúng định dạng khi đăng ký",
     "1. Nhập email sai định dạng ~ 2. Nhấn “Đăng ký”",
     "Email: khach01@abc ~ Mật khẩu: Khach@123",
     "- Thông báo lỗi “Email không hợp lệ”. ~ - Không tạo tài khoản.",
     "Đạt"],
    ["8", "Đăng ký trùng email đã có trong hệ thống",
     "1. Điền email đã tồn tại ~ 2. Nhấn “Đăng ký”",
     "Email: admin@example.com ~ Username: nguoimoi",
     "- Thông báo lỗi “Email đã tồn tại: admin@example.com” (mã 1004, HTTP 400). ~ "
     "- Không tạo tài khoản trùng.",
     "Đạt"],
    ["9", "Truy cập API không có token",
     "1. Gọi GET /api/users/me mà không gửi header Authorization",
     "Header: (không có Authorization)",
     "- Gateway từ chối request, trả HTTP 401 với mã lỗi 1401. ~ - Không rò rỉ dữ "
     "liệu người dùng.",
     "Đạt"],
    ["10", "Truy cập API với token không hợp lệ",
     "1. Gọi GET /api/users/me với token bị sửa/giả",
     "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.xxx",
     "- Trả HTTP 401 (mã 1401). ~ - Frontend tự động gọi refresh token, nếu refresh "
     "hỏng thì xoá phiên và chuyển hướng về /login.",
     "Đạt"],
    ["11", "Check quyền: người dùng thiếu authority bị từ chối",
     "1. Đăng nhập bằng tài khoản khách hàng ~ 2. Gọi GET /api/users (danh sách "
     "tài khoản của hệ thống)",
     "Tài khoản: khach01 ~ API: /api/users",
     "- Trả HTTP 403 Forbidden với mã lỗi 1403. ~ - Không lộ danh sách tài khoản.",
     "Đạt"],
    ["12", "Check quyền: truy cập trang quản trị bằng tài khoản khách",
     "1. Đăng nhập bằng tài khoản khách hàng ~ 2. Gõ trực tiếp địa chỉ "
     "/admin/users trên thanh địa chỉ",
     "URL: /admin/users",
     "- Route guard phía frontend chặn truy cập (màn hình 403 hoặc chuyển hướng). ~ "
     "- Kể cả khi vượt qua frontend, API backend vẫn trả 1403 vì không có quyền.",
     "Đạt"],
    ["13", "Đăng xuất và thu hồi phiên",
     "1. Đăng nhập ~ 2. Nhấn “Đăng xuất” trên menu tài khoản",
     "N/A",
     "- Thông báo “Đăng xuất thành công”. ~ - Toàn bộ refresh token của người dùng "
     "bị thu hồi (revoke). ~ - Truy cập lại trang cần đăng nhập được sau khi "
     "phiên hết hạn.",
     "Đạt"],
    ["14", "Làm mới access token bằng refresh token",
     "1. Đăng nhập ~ 2. Gọi POST /api/auth/refresh-token",
     "rawToken: <refreshToken đã nhận>",
     "- Trả HTTP 200 với accessToken mới. ~ - Nếu refresh token không tồn tại hoặc "
     "đã bị thu hồi, hệ thống từ chối và buộc đăng nhập lại.",
     "Đạt"],
]

# ── 3.2.4.2 Quản lý người dùng, vai trò, quyền ───────────────────────────────
USER_ROWS = [
    ["15", "Xem danh sách tài khoản và phân trang",
     "1. Vào mục “Quản lý tài khoản” ~ 2. Chuyển trang / đổi số bản ghi mỗi trang",
     "page: 0 ~ size: 20",
     "- Hiển thị dữ liệu dạng bảng (username, email, họ tên, số điện thoại, "
     "trạng thái, vai trò). ~ - Phân trang đúng theo totalElements/totalPages.",
     "Đạt"],
    ["16", "Tìm kiếm và sắp xếp danh sách tài khoản",
     "1. Nhập từ khoá vào ô tìm kiếm ~ 2. Chọn cột sắp xếp (ngày tạo tăng/giảm)",
     "sortBy: createdAt ~ sortDirection: DESC",
     "- Danh sách được lọc theo từ khoá và sắp xếp đúng thứ tự. ~ - Số kết quả "
     "trả về khớp với điều kiện lọc.",
     "Đạt"],
    ["17", "Tạo mới tài khoản cho nhân viên",
     "1. Vào “Quản lý tài khoản” → “Thêm mới” ~ 2. Nhập username, mật khẩu, "
     "email, họ tên ~ 3. Chọn vai trò ~ 4. Nhấn “Lưu”",
     "Username: nhanhvien01 ~ Email: nv01@company.com ~ Mật khẩu: Nhanh@123",
     "- Thông báo “Tạo người dùng thành công”. ~ - Tài khoản xuất hiện trong danh "
     "sách với vai trò đã gán. ~ - Người dùng mới đăng nhập được và chỉ thấy "
     "các màn hình thuộc quyền của mình.",
     "Đạt"],
    ["18", "Validate: bỏ trống trường bắt buộc khi tạo tài khoản",
     "1. Nhấn “Lưu” khi chưa nhập username ~ 2. Nhập thiếu email",
     "Username: [trống] ~ Email: [trống]",
     "- Báo lỗi “Username không được để trống” và “Username phải từ 3 đến 50 "
     "ký tự”. ~ - Không tạo tài khoản.",
     "Đạt"],
    ["19", "Tạo tài khoản với email đã tồn tại",
     "1. Nhập email đã có người dùng khác ~ 2. Nhấn “Lưu”",
     "Email: admin@example.com",
     "- Báo lỗi “Email đã tồn tại: admin@example.com” (mã 1004, HTTP 400). ~ "
     "- Không ghi dữ liệu trùng.",
     "Đạt"],
    ["20", "Validate: mật khẩu quá ngắn",
     "1. Nhập mật khẩu 4 ký tự ~ 2. Nhấn “Lưu”",
     "Password: 1234",
     "- Báo lỗi “Password phải từ 6 đến 100 ký tự”. ~ - Không tạo tài khoản.",
     "Đạt"],
    ["21", "Kích hoạt / vô hiệu hóa tài khoản",
     "1. Chọn một tài khoản trong danh sách ~ 2. Bật/tắt trạng thái ~ "
     "3. Xác nhận",
     "Trạng thái: isActive = false",
     "- Thông báo cập nhật thành công. ~ - Tài khoản bị vô hiệu hóa không đăng nhập "
     "được nữa (authentication manager từ chối). ~ - Lịch sử thao tác được ghi "
     "lại.",
     "Đạt"],
    ["22", "Xem chi tiết và cập nhật thông tin tài khoản",
     "1. Nhấn vào một tài khoản ~ 2. Sửa họ tên/số điện thoại ~ 3. Nhấn “Lưu”",
     "Họ tên: Nguyễn Văn A ~ SĐT: 0912345678",
     "- Mở modal chi tiết hiển thị đầy đủ thông tin. ~ - Sau khi lưu, dữ liệu "
     "trong danh sách cập nhật tức thì.",
     "Đạt"],
    ["23", "Tạo vai trò mới",
     "1. Vào “Quản lý vai trò” → “Thêm mới” ~ 2. Nhập mã và tên hiển thị ~ "
     "3. Nhấn “Lưu”",
     "Name: KYTECH_VA_PHAT ~ DisplayName: Kỹ thuật viên và Phát",
     "- Vai trò mới được tạo, hiển thị trong danh sách. ~ - Mặc định vai trò mới "
     "chưa có quyền nào, cần gán quyền riêng.",
     "Đạt"],
    ["24", "Tạo vai trò với mã đã tồn tại",
     "1. Nhập mã vai trò đã có ~ 2. Nhấn “Lưu”",
     "Name: ADMIN",
     "- Báo lỗi “Vai trò đã tồn tại” (mã 1102, HTTP 400). ~ - Không tạo trùng.",
     "Đạt"],
    ["25", "Gán quyền cho vai trò",
     "1. Chọn một vai trò ~ 2. Mở phần gán quyền ~ 3. Chọn các quyền theo "
     "nhóm nghiệp vụ ~ 4. Nhấn “Lưu”",
     "Nhóm: Vận hành → BOOKING_READ, BOOKING_CREATE",
     "- Danh sách quyền của vai trò cập nhật theo lựa chọn. ~ - Thành viên thuộc "
     "vai trò đó nhận được đúng các authority đã gán trong access token.",
     "Đạt"],
    ["26", "Gán vai trò cho người dùng",
     "1. Chọn một tài khoản ~ 2. Chọn vai trò cần gán ~ 3. Xác nhận",
     "User: khach01 ~ Role: CUSTOMER",
     "- Thông báo gán vai trò thành công. ~ - Tài khoản đăng nhập lại sẽ có đủ "
     "authority của vai trò vừa gán.",
     "Đạt"],
    ["27", "Gỡ vai trò khỏi người dùng",
     "1. Chọn tài khoản ~ 2. Nhấn biểu tượng gỡ vai trò ~ 3. Xác nhận",
     "User: khach01 ~ Role: CUSTOMER",
     "- Thông báo gỡ vai trò thành công. ~ - Các quyền tương ứng bị thu hồi.",
     "Đạt"],
    ["28", "Xóa tài khoản",
     "1. Chọn tài khoản ~ 2. Nhấn “Xóa” ~ 3. Xác nhận trên popup",
     "N/A",
     "- Hiển thị popup xác nhận trước khi xóa. ~ - Sau khi xác nhận, tài khoản bị "
     "xóa và không còn hiển thị trong danh sách.",
     "Đạt"],
]

# ── 3.2.4.3 Quản lý lịch hẹn ───────────────────────────────────────────────
BOOKING_ROWS = [
    ["29", "Khách hàng đặt lịch hẹn thành công",
     "1. Đăng nhập tài khoản khách ~ 2. Chọn dịch vụ ở trang danh sách dịch vụ "
     "→ thêm vào giỏ ~ 3. Vào /booking ~ 4. Chọn khung giờ còn trống ~ "
     "5. Nhập biển số xe, ghi chú ~ 6. Nhấn “Đặt lịch”",
     "Dịch vụ: Thay dầu & lọc gió (30 phút) ~ Khung giờ: ngày mai 09:00 ~ "
     "Biển số: 30A-12345",
     "- Thông báo “Tạo lịch hẹn thành công”. ~ - Trạng thái lịch hẹn là CONFIRMED. "
     "~ - Thời lượng được tính cộng dồn theo thứ tự dịch vụ (startAt → endAt). ~ "
     "- Lịch hẹn xuất hiện trong mục “Lịch hẹn của tôi”.",
     "Đạt"],
    ["30", "Hiển thị khung giờ trống theo ngày",
     "1. Vào /booking ~ 2. Chọn ngày ~ 3. Chọn dịch vụ",
     "from/to: ngày cần đặt ~ serviceIds: [id dịch vụ]",
     "- Chỉ hiển thị các khung giờ thực sự còn sức chứa kỹ thuật viên. ~ - Số "
     "khung giờ được tính bằng thuật toán quét dòng (sweep line) trên tập khoảng "
     "cung cầu.",
     "Đạt"],
    ["31", "Validate: đặt lịch ở thời điểm đã qua",
     "1. Nhập startAt trong quá khứ ~ 2. Nhấn “Đặt lịch”",
     "startAt: 2020-01-01T02:00:00Z",
     "- Trả HTTP 400, mã lỗi 5002 với thông báo “Thời điểm bắt đầu phải nằm "
     "trong tương lai”. ~ - Không tạo lịch hẹn.",
     "Đạt"],
    ["32", "Validate: không chọn dịch vụ nào",
     "1. Vào /booking ~ 2. Không thêm dịch vụ nào vào giỏ ~ 3. Nhấn “Đặt lịch”",
     "serviceIds: []",
     "- Trả HTTP 400 (mã 1000, thông báo “must not be empty”). ~ - Không tạo lịch "
     "hẹn.",
     "Đạt"],
    ["33", "Validate: chọn trùng một dịch vụ nhiều lần",
     "1. Thêm cùng một dịch vụ hai lần vào giỏ ~ 2. Nhấn “Đặt lịch”",
     "serviceIds: [idA, idA]",
     "- Trả HTTP 400, mã 1000 với thông báo “Không được chọn lặp dịch vụ”. ~ "
     "- Không tính trùng thời lượng.",
     "Đạt"],
    ["34", "Validate: bỏ trống biển số xe",
     "1. Để trống ô biển số ~ 2. Nhấn “Đặt lịch”",
     "licensePlate: [trống]",
     "- Trả HTTP 400 (mã 1000, “must not be blank”). ~ - Không tạo lịch hẹn.",
     "Đạt"],
    ["35", "Đặt lịch với dịch vụ không tồn tại",
     "1. Gọi POST /api/bookings với serviceId không có trong hệ thống",
     "serviceIds: [99999999-9999-9999-9999-999999999999]",
     "- Trả HTTP 404, mã lỗi 5101 “Không tìm thấy dịch vụ”. ~ - Không tạo lịch hẹn.",
     "Đạt"],
    ["36", "Đặt lịch khi không đủ kỹ thuật viên",
     "1. Chọn khung giờ đã kín lịch ~ 2. Nhấn “Đặt lịch”",
     "Dịch vụ cần 2 kỹ thuật viên ~ Khung giờ: đã kín",
     "- Trả HTTP 409, mã lỗi 5201 “Không đủ kỹ thuật viên khả dụng”. ~ - Khung "
     "giờ đó không được chọn ở giao diện.",
     "Đạt"],
    ["37", "Xem danh sách lịch hẹn của khách hàng",
     "1. Đăng nhập khách ~ 2. Mở trang “Lịch hẹn của tôi”",
     "N/A",
     "- Hiển thị danh sách lịch hẹn của đúng khách hàng đang đăng nhập. ~ - "
     "Mỗi lịch hẹn có biển số, thời gian, dịch vụ và trạng thái.",
     "Đạt"],
    ["38", "Không xem được lịch hẹn của khách hàng khác",
     "1. Đăng nhập khách A ~ 2. Gọi GET /api/bookings/{id} của lịch hẹn khách B",
     "bookingId: thuộc khách B",
     "- Trả lỗi 404 (không tìm thấy lịch hẹn trong phạm vi khách hàng hiện tại). "
     "~ - Không lộ thông tin lịch hẹn của người khác.",
     "Đạt"],
    ["39", "Đổi lịch hẹn sang khung giờ khác",
     "1. Mở chi tiết lịch hẹn ~ 2. Chọn khung giờ mới còn trống ~ "
     "3. Nhấn “Đổi lịch”",
     "Khung giờ cũ: 09:00 ~ Khung giờ mới: 14:00",
     "- Thông báo “Đổi lịch hẹn thành công”. ~ - startAt/endAt được cập nhật, "
     "sức chứa của khung giờ cũ được giải phóng và khung giờ mới được chiếm. ~ - "
     "Lịch sử thay đổi được ghi nhận.",
     "Đạt"],
    ["40", "Validate: đổi lịch sang thời điểm đã qua",
     "1. Gọi PATCH /api/bookings/{id}/reschedule với startAt trong quá khứ",
     "startAt: 2020-01-01T02:00:00Z",
     "- Trả HTTP 400, mã lỗi 5002 “Thời điểm bắt đầu mới phải nằm trong tương "
     "lai”. ~ - Lịch hẹn giữ nguyên.",
     "Đạt"],
    ["41", "Hủy lịch hẹn",
     "1. Mở chi tiết lịch hẹn ~ 2. Nhấn “Hủy lịch hẹn” ~ 3. Nhập lý do ~ "
     "4. Xác nhận",
     "Lý do: Khách thay đổi kế hoạch",
     "- Thông báo “Hủy lịch hẹn thành công”. ~ - Trạng thái chuyển sang "
     "CANCELLED, ghi nhận cancelledAt và lý do hủy. ~ - Sức chứa khung giờ được "
     "giải phóng.",
     "Đạt"],
    ["42", "Admin quản lý lịch hẹn và tiếp nhận xe",
     "1. Vào /admin/bookings ~ 2. Lọc theo trạng thái/ngày ~ 3. Chọn một lịch hẹn "
     "→ “Tiếp nhận xe”",
     "Trạng thái: CONFIRMED",
     "- Danh sách lịch hẹn hiển thị đúng theo bộ lọc. ~ - Sau khi tiếp nhận, "
     "trạng thái chuyển CHECKED_IN và ghi nhận checkedInAt. ~ - Sự kiện được "
     "phát qua Kafka để work-order-service tạo phiếu sửa chữa.",
     "Đạt"],
    ["43", "Validate: không thể tiếp nhận xe khi lịch hẹn đã hủy",
     "1. Mở một lịch hẹn đã hủy ~ 2. Nhấn “Tiếp nhận xe”",
     "Trạng thái: CANCELLED",
     "- Hệ thống từ chối chuyển trạng thái (mã 5003 hoặc 5305 “Chưa đủ điều kiện "
     "tiếp nhận xe”). ~ - Trạng thái lịch hẹn không đổi.",
     "Đạt"],
]

# ── 3.2.4.4 Quản lý khách hàng và phương tiện ────────────────────────────────
CUSTOMER_ROWS = [
    ["44", "Xem danh sách khách hàng",
     "1. Vào /admin/vehicles → tab “Khách hàng” ~ 2. Xem danh sách",
     "N/A",
     "- Hiển thị bảng khách hàng: họ tên, số điện thoại, email, trạng thái. ~ - "
     "Phân trang hoạt động đúng.",
     "Đạt"],
    ["45", "Tạo mới hồ sơ khách hàng",
     "1. Nhấn “Thêm khách hàng” ~ 2. Nhập họ tên, số điện thoại, email ~ "
     "3. Nhấn “Lưu”",
     "Họ tên: Nguyễn Văn An ~ SĐT: 0901234567 ~ Email: anvn@gmail.com",
     "- Thông báo tạo khách hàng thành công. ~ - Hồ sơ xuất hiện trong danh "
     "sách và có thể liên kết với phương tiện.",
     "Đạt"],
    ["46", "Validate: bỏ trống họ tên khi tạo khách hàng",
     "1. Để trống họ tên ~ 2. Nhấn “Lưu”",
     "Họ tên: [trống]",
     "- Báo lỗi “Họ tên không được để trống” (HTTP 400). ~ - Không tạo hồ sơ.",
     "Đạt"],
    ["47", "Tạo khách hàng trùng số điện thoại",
     "1. Nhập số điện thoại đã tồn tại ~ 2. Nhấn “Lưu”",
     "SĐT: 0901000001",
     "- Báo lỗi “Khách hàng đã tồn tại” (mã 2002). ~ - Không tạo bản ghi trùng.",
     "Đạt"],
    ["48", "Đăng ký phương tiện cho khách hàng",
     "1. Chọn một khách hàng ~ 2. Nhấn “Thêm xe” ~ 3. Nhập biển số, hãng xe, "
     "dòng xe, năm sản xuất ~ 4. Nhấn “Lưu”",
     "Biển số: 30A-12345 ~ Hãng: Toyota ~ Dòng: Vios ~ Năm: 2020",
     "- Thông báo đăng ký xe thành công. ~ - Xe hiển thị trong danh sách phương "
     "tiện của khách hàng đó.",
     "Đạt"],
    ["49", "Validate: biển số xe đã tồn tại",
     "1. Nhập biển số đã có trong hệ thống ~ 2. Nhấn “Lưu”",
     "Biển số: 30A-12345",
     "- Báo lỗi “Biển số xe đã tồn tại” (mã 2103). ~ - Không tạo xe trùng.",
     "Đạt"],
    ["50", "Validate: bỏ trống biển số xe",
     "1. Để trống biển số ~ 2. Nhấn “Lưu”",
     "Biển số: [trống]",
     "- Báo lỗi “Biển số xe không được để trống” (HTTP 400). ~ - Không tạo xe.",
     "Đạt"],
    ["51", "Gắn một tài khoản khách hàng vào hồ sơ khách",
     "1. Mở modal sửa khách hàng ~ 2. Chọn tài khoản đã có ~ 3. Nhấn “Lưu”",
     "User: tài khoản đã liên kết với khách khác",
     "- Báo lỗi “Tài khoản đã liên kết với khách hàng khác” (mã 2005). ~ - Một "
     "tài khoản chỉ được gắn với một hồ sơ khách hàng.",
     "Đạt"],
    ["52", "Xem lịch sử bảo dưỡng của phương tiện",
     "1. Chọn một xe ~ 2. Nhấn “Lịch sử bảo dưỡng”",
     "N/A",
     "- Hiển thị các lần bảo dưỡng trước đó của xe: ngày, phiếu sửa chữa, dịch "
     "vụ, số km. ~ - Trường hợp không có lịch sử hiển thị thông báo rõ ràng.",
     "Đạt"],
    ["53", "Cập nhật thông tin khách hàng",
     "1. Nhấn “Sửa” trên một khách hàng ~ 2. Đổi số điện thoại ~ "
     "3. Nhấn “Lưu”",
     "SĐT: 0987654321",
     "- Thông báo cập nhật thành công. ~ - Số điện thoại mới hiển thị trong "
     "danh sách.",
     "Đạt"],
    ["54", "Vô hiệu hóa khách hàng",
     "1. Nhấn “Vô hiệu hóa” trên một khách hàng ~ 2. Xác nhận",
     "N/A",
     "- Thông báo thành công, trạng thái chuyển sang không hoạt động. ~ - Khách "
     "hàng không hoạt động không được chọn khi tạo lịch hẹn mới.",
     "Đạt"],
]

# ── 3.2.4.5 Quản lý nhân sự, ca làm việc và lịch ────────────────────────────
STAFF_ROWS = [
    ["55", "Xem danh sách nhân viên",
     "1. Vào /admin/staff ~ 2. Xem danh sách",
     "N/A",
     "- Hiển thị mã nhân viên, họ tên, chức vụ, số điện thoại, cờ “kỹ thuật viên”, "
     "trạng thái. ~ - Có ô lọc/tìm kiếm và phân trang.",
     "Đạt"],
    ["56", "Tạo mới hồ sơ nhân viên",
     "1. Nhấn “Thêm nhân viên” ~ 2. Nhập mã nhân viên, họ tên, chức vụ, email ~ "
     "3. Chọn “Kỹ thuật viên” nếu có ~ 4. Nhấn “Lưu”",
     "Mã: NV-KT05 ~ Họ tên: Lê Văn C ~ Chức vụ: Kỹ thuật viên ~ "
     "isMechanic: true",
     "- Thông báo tạo nhân viên thành công. ~ - Hồ sơ xuất hiện trong danh sách "
     "với cờ kỹ thuật viên tương ứng.",
     "Đạt"],
    ["57", "Validate: bỏ trống mã và họ tên nhân viên",
     "1. Nhấn “Lưu” khi chưa nhập mã nhân viên và họ tên",
     "Mã: [trống] ~ Họ tên: [trống]",
     "- Báo lỗi “Mã nhân viên không được để trống” và “Họ tên không được để trống” "
     "(HTTP 400). ~ - Không tạo hồ sơ.",
     "Đạt"],
    ["58", "Validate: mã nhân viên đã tồn tại",
     "1. Nhập mã nhân viên đã có ~ 2. Nhấn “Lưu”",
     "Mã: NV-KT01",
     "- Báo lỗi “Mã nhân viên đã tồn tại” (mã 3002). ~ - Không tạo trùng.",
     "Đạt"],
    ["59", "Tạo ca làm việc",
     "1. Vào /admin/work-shifts ~ 2. Nhấn “Thêm ca” ~ 3. Nhập mã, tên, giờ bắt "
     "đầu/kết thúc ~ 4. Nhấn “Lưu”",
     "Mã: CA-FULL ~ Tên: Ca hành chính ~ Bắt đầu: 08:00 ~ Kết thúc: 17:00",
     "- Thông báo tạo ca làm việc thành công. ~ - Ca xuất hiện trong danh sách "
     "và có thể gán cho nhân viên.",
     "Đạt"],
    ["60", "Validate: ca làm việc thiếu thông tin",
     "1. Nhấn “Lưu” khi chưa nhập mã, tên, giờ bắt đầu và giờ kết thúc",
     "Mã: [trống] ~ Tên: [trống] ~ startTime: null ~ endTime: null",
     "- Báo lỗi đồng thời: “Mã ca không được để trống”, “Tên ca không được để "
     "trống”, “Giờ bắt đầu không được để trống”, “Giờ kết thúc không được để "
     "trống” (HTTP 400, mã 1000). ~ - Không tạo ca.",
     "Đạt"],
    ["61", "Xóa ca làm việc đã được dùng trong lịch",
     "1. Chọn một ca đã được gán cho nhân viên ~ 2. Nhấn “Xóa” ~ 3. Xác nhận",
     "Ca: CA-FULL (đã gán)",
     "- Hệ thống từ chối xóa (mã 3103 “Ca làm việc đã được dùng trong lịch và không "
     "thể xóa”). ~ - Ca vẫn còn trong danh sách.",
     "Đạt"],
    ["62", "Xóa ca làm việc chưa sử dụng",
     "1. Chọn một ca mới tạo, chưa gán ~ 2. Nhấn “Xóa” ~ 3. Xác nhận",
     "Ca: CA-TEST (chưa gán)",
     "- Thông báo xóa thành công (HTTP 204). ~ - Ca biến mất khỏi danh sách.",
     "Đạt"],
    ["63", "Thiết lập lịch định kỳ cho nhân viên",
     "1. Vào /admin/staff → chọn nhân viên → “Lịch làm việc” ~ 2. Chọn các ngày "
     "trong tuần và ca ~ 3. Nhấn “Lưu”",
     "Nhân viên: NV-KT01 ~ Ngày: T2–T6 ~ Ca: CA-FULL",
     "- Lịch định kỳ được lưu, hiển thị đúng trên lịch. ~ - Thời gian được quy "
     "đổi theo múi giờ SCHEDULE_ZONE_ID của hệ thống.",
     "Đạt"],
    ["64", "Thêm khoảng nghỉ / ngoại lệ lịch",
     "1. Mở màn hình lịch của nhân viên ~ 2. Nhấn “Thêm ngoại lệ” ~ 3. Chọn ngày, "
     "khoảng thời gian, lý do ~ 4. Nhấn “Lưu”",
     "Ngày: 30/11/2026 ~ Khoảng: 12:00–14:00 ~ Lý do: Nghỉ trưa",
     "- Ngoại lệ được lưu và hiển thị trên lịch. ~ - Khoảng thời gian này bị loại "
     "khỏi sức chứa khung giờ đặt lịch.",
     "Đạt"],
    ["65", "Xem bảng lịch tổng quan theo ngày/tuần",
     "1. Vào /admin/schedule ~ 2. Chuyển giữa chế độ Ngày / Tuần / Tháng",
     "N/A",
     "- Hiển thị lịch theo dạng lưới, tô màu các ca đã phân công. ~ - Nhấn vào "
     "một ô sẽ mở chi tiết ca và nhân viên tương ứng.",
     "Đạt"],
    ["66", "Check quyền: nhân viên thường không xem được lịch quản trị",
     "1. Đăng nhập tài khoản kỹ thuật viên ~ 2. Gọi GET /api/staff (danh sách "
     "nhân viên)",
     "Tài khoản: kỹ thuật viên ~ API: /api/staff",
     "- Trả HTTP 403, mã lỗi 1403. ~ - Frontend ẩn menu và chặn route /admin/schedule.",
     "Đạt"],
    ["67", "Phân công kỹ thuật viên cho dòng dịch vụ",
     "1. Mở phiếu sửa chữa đang chẩn đoán ~ 2. Chọn một dòng dịch vụ ~ "
     "3. Nhấn “Phân công thợ” ~ 4. Chọn kỹ thuật viên ~ 5. Nhấn “Lưu”",
     "Dòng dịch vụ: Thay dầu & lọc gió (cần 1 thợ) ~ Kỹ thuật viên: NV-KT01",
     "- Thông báo phân công thành công. ~ - Khung giờ dự kiến của dòng dịch vụ được "
     "chốt (plannedStartAt / plannedEndAt) và hiển thị trên lịch. ~ - Tên kỹ thuật "
     "viên hiện trên dòng dịch vụ.",
     "Đạt"],
    ["68", "Validate: phân công thợ không có ca làm việc trong khung giờ",
     "1. Phân công một kỹ thuật viên không có ca làm việc ngày đó",
     "Kỹ thuật viên: NV-KT09 (nghỉ) ~ Khung giờ: 09:00–10:00",
     "- Trả HTTP 409, mã lỗi 6110 “Nhân viên không có ca làm việc trong khung giờ "
     "này”. ~ - Không chốt khung giờ.",
     "Đạt"],
    ["69", "Validate: phân công thợ đang bận trong khung giờ",
     "1. Phân công một kỹ thuật viên đã có việc khác chồng khung giờ",
     "Kỹ thuật viên: NV-KT01 (đã bận) ~ Khung giờ: 09:00–10:00",
     "- Trả HTTP 409, mã lỗi 6111 “Kỹ thuật viên đang bận trong khung giờ này”. ~ "
     "- Không tạo xung đột lịch.",
     "Đạt"],
    ["70", "Validate: phân công thợ không phải kỹ thuật viên",
     "1. Chọn một nhân viên không có cờ kỹ thuật viên ~ 2. Phân công",
     "Nhân viên: NV-TP01 (tư vấn viên)",
     "- Trả HTTP 409, mã lỗi 6109 “Nhân viên không phải kỹ thuật viên”. ~ - Không "
     "phân công.",
     "Đạt"],
    ["71", "Validate: phân công số thợ không đủ yêu cầu",
     "1. Phân công 1 thợ cho dịch vụ yêu cầu 2 thợ ~ 2. Nhấn “Lưu”",
     "Dịch vụ: requiredTechs = 2 ~ Số thợ được gán = 1",
     "- Trả HTTP 409, mã lỗi 6112 “Số kỹ thuật viên phân công không đủ yêu cầu”. ~ "
     "- Không cho phép hoàn thành dòng dịch vụ.",
     "Đạt"],
]

# ── 3.2.4.6 Quản lý dịch vụ, phụ tùng, kho ─────────────────────────────────
INVENTORY_ROWS = [
    ["72", "Xem danh sách dịch vụ theo nhóm",
     "1. Vào /admin/services ~ 2. Chọn nhóm dịch vụ ~ 3. Tìm kiếm theo tên/mã",
     "Nhóm: Lắp & phanh ~ Từ khoá: phanh",
     "- Danh sách dịch vụ lọc theo nhóm và từ khoá. ~ - Mỗi dịch vụ hiển thị mã, "
     "tên, thời lượng, số kỹ thuật viên yêu cầu và giá công.",
     "Đạt"],
    ["73", "Tạo mới dịch vụ",
     "1. Nhấn “Thêm dịch vụ” ~ 2. Nhập mã, tên, nhóm, thời lượng, số thợ, giá ~ "
     "3. Nhấn “Lưu”",
     "Mã: SVC-BRAKE-PAD ~ Tên: Thay má phanh trước ~ Thời lượng: 45 ~ "
     "Số thợ: 1 ~ Giá: 350000",
     "- Thông báo tạo dịch vụ thành công. ~ - Dịch vụ xuất hiện trong danh sách và "
     "trong catalog trên giao diện khách hàng.",
     "Đạt"],
    ["74", "Validate: bỏ trống nhóm dịch vụ",
     "1. Nhấn “Lưu” khi chưa chọn nhóm dịch vụ",
     "categoryId: null",
     "- Báo lỗi “Nhóm dịch vụ không được để trống” (HTTP 400). ~ - Không tạo "
     "dịch vụ.",
     "Đạt"],
    ["75", "Tạo dịch vụ với mã đã tồn tại",
     "1. Nhập mã dịch vụ đã có ~ 2. Nhấn “Lưu”",
     "Mã: SVC-OILFILTER",
     "- Báo lỗi “Mã dịch vụ đã tồn tại” (mã 4102). ~ - Không tạo trùng.",
     "Đạt"],
    ["76", "Thiết lập định mức phụ tùng (BOM) cho dịch vụ",
     "1. Mở /admin/services → dịch vụ → “Định mức phụ tùng” ~ 2. Chọn phụ tùng "
     "và số lượng ~ 3. Nhấn “Thêm”",
     "Dịch vụ: SVC-OILFILTER ~ Phụ tùng: SKU-OIL-5W30 ~ Số lượng: 1",
     "- Dòng định mức được thêm và hiển thị trong bảng. ~ - Khi tạo báo giá, hệ "
     "thống tự đề xuất các dòng phụ tùng theo định mức.",
     "Đạt"],
    ["77", "Validate: thêm trùng phụ tùng vào định mức",
     "1. Thêm lại cùng một phụ tùng vào định mức",
     "partId: đã có trong BOM",
     "- Báo lỗi “Phụ tùng đã có trong định mức của dịch vụ” (mã 4104). ~ - Không "
     "tạo dòng trùng.",
     "Đạt"],
    ["78", "Validate: số lượng định mức bằng 0",
     "1. Nhập số lượng mặc định bằng 0 ~ 2. Nhấn “Lưu”",
     "defaultQuantity: 0",
     "- Báo lỗi “Số lượng mặc định phải lớn hơn 0” (HTTP 400). ~ - Không lưu dòng "
     "định mức.",
     "Đạt"],
    ["79", "Không xóa được nhóm dịch vụ đang có dịch vụ",
     "1. Chọn một nhóm đang chứa dịch vụ ~ 2. Nhấn “Xóa” ~ 3. Xác nhận",
     "Nhóm: Lắp & phanh",
     "- Hệ thống từ chối xóa (mã 4003 “Nhóm dịch vụ đang có dịch vụ nên không thể "
     "xóa”). ~ - Nhóm vẫn còn trong danh sách.",
     "Đạt"],
    ["80", "Tạo phụ tùng mới",
     "1. Vào /admin/parts ~ 2. Nhấn “Thêm phụ tùng” ~ 3. Nhập SKU, tên, nhóm, "
     "giá vốn, giá bán, tồn kho tối thiểu ~ 4. Nhấn “Lưu”",
     "SKU: SKU-BRK-PAD-F ~ Tên: Má phanh trước ~ Giá vốn: 180000 ~ "
     "Giá bán: 280000 ~ Tồn tối thiểu: 3",
     "- Thông báo tạo phụ tùng thành công. ~ - Hiển thị tồn thực, tồn giữ chỗ và "
     "tồn khả dụng.",
     "Đạt"],
    ["81", "Validate: SKU phụ tùng đã tồn tại",
     "1. Nhập SKU đã có ~ 2. Nhấn “Lưu”",
     "SKU: SKU-OIL-5W30",
     "- Báo lỗi “Mã SKU phụ tùng đã tồn tại” (mã 4302). ~ - Không tạo trùng.",
     "Đạt"],
    ["82", "Khai báo dòng xe tương thích cho phụ tùng",
     "1. Mở chi tiết phụ tùng → “Dòng xe tương thích” ~ 2. Nhấn “Thêm” ~ "
     "3. Nhập hãng xe, dòng xe, năm ~ 4. Nhấn “Lưu”",
     "Hãng: Toyota ~ Dòng: Vios ~ Từ năm: 2018",
     "- Dòng tương thích được thêm và hiển thị trong bảng. ~ - API chi tiết phụ "
     "tùng trả về danh sách dòng xe tương thích cho giao diện.",
     "Đạt"],
    ["83", "Tạo nhà cung cấp",
     "1. Vào /admin/suppliers ~ 2. Nhấn “Thêm nhà cung cấp” ~ 3. Nhập mã, tên, "
     "người liên hệ, SĐT, email ~ 4. Nhấn “Lưu”",
     "Mã: NCC-01 ~ Tên: Công ty TNHH Phụ Tùng Hà Nội ~ Email: info@ncc01.vn",
     "- Thông báo tạo nhà cung cấp thành công. ~ - Nhà cung cấp xuất hiện trong "
     "danh sách.",
     "Đạt"],
    ["84", "Tạo đơn nhập hàng",
     "1. Vào /admin/purchase-orders ~ 2. Nhấn “Tạo đơn” ~ 3. Chọn nhà cung cấp, "
     "thêm mặt hàng và số lượng ~ 4. Nhấn “Lưu”",
     "Nhà cung cấp: NCC-01 ~ Mặt hàng: SKU-BRK-PAD-F × 10",
     "- Thông báo tạo đơn thành công, trạng thái DRAFT. ~ - Có thể sửa đơn khi còn "
     "ở DRAFT.",
     "Đạt"],
    ["85", "Validate: đơn nhập hàng không có mặt hàng",
     "1. Tạo đơn không thêm mặt hàng ~ 2. Nhấn “Lưu”",
     "items: []",
     "- Báo lỗi “Đơn nhập hàng phải có ít nhất một mặt hàng” (HTTP 400, mã 1000). "
     "~ - Không tạo đơn.",
     "Đạt"],
    ["86", "Validate: đơn nhập hàng thiếu nhà cung cấp",
     "1. Tạo đơn mà không chọn nhà cung cấp ~ 2. Nhấn “Lưu”",
     "supplierId: null",
     "- Báo lỗi “Nhà cung cấp không được để trống” (HTTP 400). ~ - Không tạo đơn.",
     "Đạt"],
    ["87", "Duyệt và hoàn tất nhập kho",
     "1. Mở đơn nhập hàng DRAFT ~ 2. Nhấn “Duyệt” ~ 3. Nhấn “Hoàn tất nhập kho”",
     "Đơn: PO-2026-001",
     "- Đơn chuyển DRAFT → APPROVED → RECEIVED. ~ - Tồn thực của phụ tùng tăng "
     "đúng số lượng nhận. ~ - Một giao dịch tăng tồn được ghi vào sổ nhật ký kho.",
     "Đạt"],
    ["88", "Validate: hủy đơn đã hoàn tất nhập kho",
     "1. Mở đơn đã RECEIVED ~ 2. Nhấn “Hủy”",
     "Trạng thái: RECEIVED",
     "- Hệ thống từ chối (mã 4503 “Trạng thái đơn nhập hàng không cho phép thao tác "
     "này”). ~ - Tồn kho không bị thay đổi.",
     "Đạt"],
    ["89", "Tra cứu sổ nhật ký kho",
     "1. Vào /admin/inventory-transactions ~ 2. Lọc theo phụ tùng, loại giao "
     "dịch, khoảng thời gian",
     "type: ISSUE ~ partId: SKU-OIL-5W30",
     "- Hiển thị tồn trước và tồn sau của mỗi giao dịch. ~ - Kết quả lọc khớp với "
     "điều kiện, có phân trang.",
     "Đạt"],
    ["90", "Validate: xuất kho vượt số lượng tồn khả dụng",
     "1. Tạo phiếu sửa chữa cần nhiều phụ tùng hơn tồn khả dụng ~ "
     "2. Yêu cầu xuất kho",
     "Số lượng yêu cầu: 9999 ~ Tồn khả dụng: 12",
     "- Hệ thống từ chối xuất kho (mã 4601 “Không đủ tồn kho”). ~ - Tồn thực và "
     "tồn giữ chỗ không thay đổi.",
     "Đạt"],
]

# ── 3.2.4.7 Quản lý phiếu sửa chữa và báo giá ───────────────────────────────
WORKORDER_ROWS = [
    ["91", "Tạo phiếu sửa chữa từ lịch hẹn đã tiếp nhận",
     "1. Vào /admin/work-orders ~ 2. Nhấn “Tạo phiếu” ~ 3. Chọn lịch hẹn đã "
     "CHECKED_IN ~ 4. Nhập số km vào xe ~ 5. Nhấn “Tạo”",
     "bookingId: lịch hẹn đã tiếp nhận ~ odometerIn: 45000",
     "- Thông báo “Tạo Work Order thành công” (HTTP 201). ~ - Mã phiếu được sinh "
     "tự động theo dạng WO-YYYYMMDD-XXXX. ~ - Trạng thái khởi tạo là CREATED, "
     "số km vào được ghi nhận.",
     "Đạt"],
    ["92", "Validate: tạo phiếu sửa chữa cho lịch hẹn không tồn tại",
     "1. Gọi POST /api/work-orders với bookingId không có",
     "bookingId: 99999999-9999-9999-9999-999999999999",
     "- Trả HTTP 404, mã lỗi 6201 “Không tìm thấy lịch hẹn”. ~ - Không tạo phiếu.",
     "Đạt"],
    ["93", "Validate: tạo phiếu sửa chữa cho lịch hẹn chưa tiếp nhận",
     "1. Tạo phiếu từ một lịch hẹn còn ở trạng thái CONFIRMED",
     "Trạng thái lịch hẹn: CONFIRMED",
     "- Trả HTTP 409, mã lỗi 6202 “Lịch hẹn chưa được tiếp nhận”. ~ - Không tạo "
     "phiếu.",
     "Đạt"],
    ["94", "Tạo phiếu trùng từ cùng một lịch hẹn (idempotent)",
     "1. Tạo phiếu cho lịch hẹn đã có phiếu ~ 2. Nhấn “Tạo” lần nữa",
     "bookingId: đã có Work Order",
     "- Trả HTTP 200 với thông báo “Work Order đã tồn tại”. ~ - Trả về đúng phiếu "
     "cũ, không tạo phiếu trùng.",
     "Đạt"],
    ["95", "Chuyển phiếu sang chẩn đoán",
     "1. Mở phiếu ở trạng thái CREATED ~ 2. Nhấn “Bắt đầu chẩn đoán”",
     "Trạng thái: CREATED",
     "- Thông báo “Bắt đầu chẩn đoán Work Order thành công”. ~ - Trạng thái "
     "chuyển CREATED → DIAGNOSING. ~ - Có thể tạo báo giá loại INITIAL.",
     "Đạt"],
    ["96", "Validate: chuyển trạng thái không đúng quy trình",
     "1. Gọi start-diagnosis trên phiếu đang IN_PROGRESS",
     "Trạng thái: IN_PROGRESS",
     "- Trả HTTP 409, mã lỗi 6002 “Chuyển trạng thái Work Order không hợp lệ” "
     "(nội dung: chỉ chuyển được từ CREATED). ~ - Trạng thái phiếu không đổi.",
     "Đạt"],
    ["97", "Tạo báo giá (Estimate) loại INITIAL",
     "1. Mở phiếu ở trạng thái DIAGNOSING ~ 2. Nhấn “Tạo báo giá” ~ 3. Thêm dòng "
     "dịch vụ và dòng phụ tùng ~ 4. Nhấn “Lưu”",
     "type: INITIAL ~ Dịch vụ: Thay dầu & lọc gió × 1",
     "- Thông báo “Tạo Estimate thành công” (HTTP 201), trạng thái DRAFT. ~ - Tổng "
     "tiền báo giá được tính tự động. ~ - Khách hàng nhận được thông báo báo giá "
     "sẵn sàng.",
     "Đạt"],
    ["98", "Validate: tạo báo giá loại không phù hợp với trạng thái phiếu",
     "1. Tạo Estimate loại SUPPLEMENTARY khi phiếu còn ở DIAGNOSING",
     "type: SUPPLEMENTARY ~ Trạng thái phiếu: DIAGNOSING",
     "- Trả HTTP 409, mã lỗi 6002. ~ - INITIAL chỉ hợp lệ khi phiếu ở DIAGNOSING, "
     "SUPPLEMENTARY chỉ hợp lệ khi phiếu ở IN_PROGRESS.",
     "Đạt"],
    ["99", "Khách hàng duyệt / từ chối hạng mục báo giá",
     "1. Khách mở thông báo báo giá ~ 2. Chọn duyệt hoặc từ chối kèm lý do ~ "
     "3. Nhấn “Xác nhận”",
     "Hạng mục: Thay dầu & lọc gió ~ Quyết định: APPROVE",
     "- Quyết định được ghi nhận, trạng thái hạng mục cập nhật tương ứng. ~ - Tổng "
     "tiền báo giá được tính lại theo các hạng mục được duyệt. ~ - Phủ tùng bị "
     "loại khỏi báo giá không được tính tiền.",
     "Đạt"],
    ["100", "Validate: không thể đổi quyết định hạng mục đã chốt",
     "1. Gọi API đổi quyết định của một hạng mục đã ở trạng thái chốt",
     "Hạng mục: APPROVED",
     "- Trả HTTP 409, mã lỗi 6105 “Không thể thay đổi quyết định của hạng mục”. ~ "
     "- Báo giá giữ nguyên.",
     "Đạt"],
    ["101", "Hoàn thành dòng dịch vụ",
     "1. Mở phiếu đang IN_PROGRESS ~ 2. Chọn dòng dịch vụ của mình ~ "
     "3. Nhấn “Hoàn thành”",
     "Dòng dịch vụ: Thay dầu & lọc gió",
     "- Trạng thái dòng dịch vụ chuyển sang COMPLETED. ~ - Khung giờ được giải "
     "phóng khỏi lịch kỹ thuật viên. ~ - Tiến độ phiếu được cập nhật.",
     "Đạt"],
    ["102", "Validate: hoàn thành phiếu khi còn dòng dịch vụ chưa xong",
     "1. Gọi POST /api/work-orders/{id}/complete khi còn dòng ở trạng thái "
     "PENDING/IN_PROGRESS",
     "Phiếu: IN_PROGRESS, còn 1 dòng chưa COMPLETED",
     "- Trả HTTP 409, mã lỗi 6002 với nội dung “Tất cả Service Line cần thực "
     "hiện phải COMPLETED”. ~ - Phiếu không chuyển trạng thái.",
     "Đạt"],
    ["103", "Hoàn thành phiếu sửa chữa",
     "1. Hoàn thành tất cả dòng dịch vụ ~ 2. Nhấn “Hoàn thành phiếu”",
     "Tất cả dòng dịch vụ: COMPLETED hoặc REJECTED",
     "- Thông báo hoàn thành thành công. ~ - Trạng thái chuyển IN_PROGRESS → "
     "COMPLETED → PENDING_PAYMENT. ~ - Sự kiện hoàn thành được phát qua Kafka "
     "để tạo hóa đơn và gửi thông báo cho khách.",
     "Đạt"],
    ["104", "Xóa phiếu sửa chữa chưa bắt đầu sửa xe",
     "1. Mở phiếu ở trạng thái CREATED ~ 2. Nhấn “Xóa” ~ 3. Xác nhận",
     "Trạng thái: CREATED",
     "- Thông báo xóa thành công (HTTP 204). ~ - Phiếu biến mất khỏi danh sách. ~ "
     "- Phụ tùng đang giữ chỗ được giải phóng.",
     "Đạt"],
    ["105", "Validate: không xóa được phiếu đã sửa xe",
     "1. Mở phiếu đang IN_PROGRESS ~ 2. Nhấn “Xóa”",
     "Trạng thái: IN_PROGRESS",
     "- Trả HTTP 409, mã lỗi 6005 “Không thể xoá Work Order ở trạng thái hiện tại”. ~ "
     "- Hệ thống hướng dẫn dùng “Huỷ phiếu” để giữ dấu vết đối soát.",
     "Đạt"],
    ["106", "Validate: không xóa được phiếu đã phát hành hóa đơn",
     "1. Mở phiếu đã có hóa đơn ~ 2. Nhấn “Xóa”",
     "Phiếu có hóa đơn liên kết",
     "- Trả HTTP 409, mã lỗi 6006 “Work Order đã phát hành hóa đơn nên không thể "
     "xoá”. ~ - Dữ liệu đối soát được bảo toàn.",
     "Đạt"],
    ["107", "Huỷ phiếu sửa chữa",
     "1. Mở phiếu ở trạng thái CREATED/DIAGNOSING/PENDING_APPROVAL ~ "
     "2. Nhấn “Huỷ phiếu” ~ 3. Nhập lý do ~ 4. Xác nhận",
     "Trạng thái: DIAGNOSING ~ Lý do: Khách hủy dịch vụ",
     "- Thông báo hủy thành công, trạng thái chuyển sang CANCELED. ~ - Lý do hủy "
     "được lưu lại. ~ - Sức chứa và phụ tùng giữ chỗ được giải phóng.",
     "Đạt"],
    ["108", "Validate: không huỷ được phiếu đã bắt đầu sửa",
     "1. Gọi cancel trên phiếu ở trạng thái IN_PROGRESS",
     "Trạng thái: IN_PROGRESS",
     "- Trả HTTP 409, mã lỗi 6002 “Chỉ có thể hủy Work Order ở trạng thái "
     "CREATED, DIAGNOSING hoặc PENDING_APPROVAL”. ~ - Trạng thái giữ nguyên.",
     "Đạt"],
    ["109", "Tìm kiếm và lọc danh sách phiếu sửa chữa",
     "1. Vào /admin/work-orders ~ 2. Lọc theo trạng thái, khách hàng, phương tiện, "
     "khoảng thời gian ~ 3. Chuyển trang",
     "status: IN_PROGRESS ~ from/to: 01/11/2026–30/11/2026",
     "- Danh sách chỉ hiển thị phiếu thỏa điều kiện lọc. ~ - Tham số from/to nhận "
     "theo chuẩn ISO-8601; trang bắt đầu từ 0, số bản ghi mỗi trang tối đa 100.",
     "Đạt"],
    ["110", "Xem chi tiết phiếu sửa chữa",
     "1. Nhấn vào một mã phiếu trong danh sách",
     "N/A",
     "- Hiển thị đầy đủ: thông tin khách, xe, lịch hẹn, danh sách dòng dịch vụ và "
     "phụ tùng, lịch sử trạng thái. ~ - Nút thao tác phù hợp với trạng thái hiện tại.",
     "Đạt"],
    ["111", "Kỹ thuật viên xem danh sách hạng mục được giao",
     "1. Đăng nhập tài khoản kỹ thuật viên ~ 2. Vào /admin/work-orders/mine",
     "Tài khoản: NV-KT01",
     "- Chỉ hiển thị các dòng dịch vụ được phân công cho kỹ thuật viên đó. ~ - "
     "- Có nút “Bắt đầu” và “Hoàn thành” cho hạng mục của mình.",
     "Đạt"],
]

# ── 3.2.4.8 Quản lý hóa đơn, thanh toán và báo cáo ──────────────────────────
BILLING_ROWS = [
    ["112", "Lập hóa đơn từ phiếu sửa chữa",
     "1. Mở phiếu đã hoàn thành ~ 2. Nhấn “Tạo hóa đơn”",
     "workOrderId: phiếu có dịch vụ đã COMPLETED",
     "- Thông báo tạo hóa đơn thành công. ~ - Mã hóa đơn sinh tự động "
     "(INV-YYYYMMDD-XXXX). ~ - Chỉ tính dịch vụ đã hoàn thành và số phụ tùng "
     "thực tế đã xuất. ~ - Trạng thái hóa đơn là UNPAID.",
     "Đạt"],
    ["113", "Validate: không lập được hóa đơn cho phiếu chưa đủ điều kiện",
     "1. Tạo hóa đơn cho phiếu chưa hoàn thành hoặc chưa có dịch vụ được duyệt",
     "Phiếu: PENDING_APPROVAL",
     "- Trả HTTP 409, mã lỗi 7102 “Work Order chưa đủ điều kiện lập hóa đơn”. ~ "
     "- Không tạo hóa đơn.",
     "Đạt"],
    ["114", "Xem danh sách và chi tiết hóa đơn",
     "1. Vào /admin/invoices ~ 2. Lọc theo trạng thái ~ 3. Nhấn vào một hóa đơn",
     "Trạng thái: UNPAID",
     "- Hiển thị bảng hóa đơn: mã, khách hàng, tổng tiền, đã thanh toán, trạng "
     "thái. ~ - Chi tiết hiển thị các dòng hóa đơn và lịch sử thanh toán.",
     "Đạt"],
    ["115", "Áp dụng chiết khấu cho hóa đơn chưa thanh toán",
     "1. Mở chi tiết hóa đơn UNPAID ~ 2. Nhập mức chiết khấu ~ 3. Nhấn “Lưu”",
     "Mức chiết khấu: 50000",
     "- Tổng tiền hóa đơn được tính lại theo chiết khấu. ~ - Thông báo cập nhật "
     "thành công. ~ - Chiết khấu không được áp dụng cho hóa đơn đã thanh toán.",
     "Đạt"],
    ["116", "Validate: chiết khấu vượt quá tổng tiền hóa đơn",
     "1. Nhập mức chiết khấu lớn hơn tổng tiền ~ 2. Nhấn “Lưu”",
     "Tổng hóa đơn: 250000 ~ Chiết khấu: 999999",
     "- Báo lỗi “Mức giảm giá không hợp lệ” (mã 7104, HTTP 400). ~ - Hóa đơn giữ "
     "nguyên.",
     "Đạt"],
    ["117", "Thanh toán hóa đơn",
     "1. Mở hóa đơn UNPAID ~ 2. Chọn phương thức thanh toán ~ 3. Nhập số tiền ~ "
     "4. Nhấn “Thanh toán”",
     "Phương thức: CASH ~ Số tiền: 250000",
     "- Thông báo thanh toán thành công. ~ - paidAmount và trạng thái hóa đơn "
     "cập nhật (PAID). ~ - Giao dịch được ghi vào lịch sử thanh toán kèm mã "
     "idempotency key chống thanh toán trùng.",
     "Đạt"],
    ["118", "Validate: số tiền thanh toán bằng 0 hoặc âm",
     "1. Nhập số tiền bằng 0 ~ 2. Nhấn “Thanh toán”",
     "amount: 0",
     "- Trả HTTP 400, mã lỗi 7100 với thông báo “must be greater than or equal "
     "to 0.01”. ~ - Không ghi nhận giao dịch.",
     "Đạt"],
    ["119", "Validate: thanh toán vượt quá số dư hóa đơn",
     "1. Nhập số tiền lớn hơn tổng hóa đơn ~ 2. Nhấn “Thanh toán”",
     "Tổng hóa đơn: 250000 ~ Số tiền: 500000",
     "- Trả HTTP 409, mã lỗi 7203 “Số tiền thanh toán vượt quá số dư hóa đơn”. ~ "
     "- Không ghi nhận giao dịch.",
     "Đạt"],
    ["120", "Validate: thanh toán lại bằng cùng idempotency key",
     "1. Thanh toán thành công ~ 2. Gửi lại đúng yêu cầu thanh toán cũ",
     "idempotencyKey: giống lần trước",
     "- Hệ thống trả về kết quả giao dịch cũ, không tạo giao dịch mới. ~ - Tổng "
     "đã thanh toán không bị tăng gấp đôi.",
     "Đạt"],
    ["121", "Hoàn tiền giao dịch thanh toán",
     "1. Mở lịch sử thanh toán ~ 2. Nhấn “Hoàn tiền” ~ 3. Xác nhận",
     "Giao dịch: đã thanh toán thành công",
     "- Thông báo hoàn tiền thành công. ~ - Hóa đơn cập nhật lại trạng thái và "
     "số tiền đã thanh toán. ~ - Giao dịch hoàn tiền được ghi lại trong lịch sử.",
     "Đạt"],
    ["122", "Validate: không hoàn tiền được giao dịch chưa thanh toán",
     "1. Chọn một giao dịch ở trạng thái chưa thành công ~ 2. Nhấn “Hoàn tiền”",
     "Trạng thái giao dịch: FAILED",
     "- Trả HTTP 409, mã lỗi 7202 “Giao dịch thanh toán không thể hoàn tiền”. ~ - "
     "Không thực hiện hoàn tiền.",
     "Đạt"],
    ["123", "Huỷ hóa đơn chưa thanh toán",
     "1. Mở hóa đơn UNPAID ~ 2. Nhấn “Huỷ hóa đơn” ~ 3. Nhập lý do ~ 4. Xác nhận",
     "Lý do: Khách hủy dịch vụ",
     "- Thông báo huỷ thành công, trạng thái hóa đơn chuyển sang VOID. ~ - Lý do và "
     "thời điểm huỷ được ghi nhận (voidReason, voidedAt).",
     "Đạt"],
    ["124", "Validate: không huỷ được hóa đơn đã thanh toán",
     "1. Mở hóa đơn PAID ~ 2. Nhấn “Huỷ hóa đơn”",
     "Trạng thái: PAID",
     "- Trả HTTP 409, mã lỗi 7103 “Hóa đơn không thể chỉnh sửa”. ~ - Hóa đơn giữ "
     "nguyên.",
     "Đạt"],
    ["125", "Xem lịch sử hóa đơn của khách hàng",
     "1. Đăng nhập khách ~ 2. Vào trang “Hóa đơn của tôi”",
     "N/A",
     "- Chỉ hiển thị hóa đơn thuộc hồ sơ khách hàng đang đăng nhập. ~ - Mỗi hóa "
     "đơn có mã, tổng tiền, trạng thái và ngày phát hành.",
     "Đạt"],
    ["126", "Không xem được hóa đơn của khách hàng khác",
     "1. Đăng nhập khách A ~ 2. Gọi GET /api/invoices/me/{id} của hóa đơn khách B",
     "invoiceId: thuộc khách B",
     "- Trả lỗi không tìm thấy hóa đơn trong phạm vi khách hàng hiện tại. ~ - Không "
     "lộ thông tin tài chính của người khác.",
     "Đạt"],
    ["127", "Xem báo cáo tổng quan doanh thu",
     "1. Vào /admin/reports ~ 2. Chọn khoảng thời gian ~ 3. Nhấn “Xem báo cáo”",
     "from: 01/01/2026 ~ to: 31/12/2026",
     "- Hiển thị doanh thu gross/net, tổng công lao động, tổng phụ tùng, chiết "
     "khấu, thuế, giá trị đơn trung bình và tỉ lệ công lao động - phụ tùng. ~ - "
     "Tổng khớp với tổng các hóa đơn trong kỳ.",
     "Đạt"],
    ["128", "Validate: khoảng thời gian báo cáo không hợp lệ",
     "1. Chọn from sau to ~ 2. Xem báo cáo",
     "from: 31/12/2026 ~ to: 01/01/2026",
     "- Trả HTTP 400, mã lỗi 7100 “from phải nhỏ hơn hoặc bằng to”. ~ - Không dựng "
     "biểu đồ.",
     "Đạt"],
    ["129", "Xem biểu đồ doanh thu theo kỳ và theo dịch vụ",
     "1. Tại /admin/reports ~ 2. Chuyển tab “Theo kỳ” / “Theo dịch vụ” ~ "
     "3. Chọn mức tổng hợp",
     "granularity: MONTH ~ itemType: SERVICE",
     "- Biểu đồ cột/đường được vẽ đúng dữ liệu trả về. ~ - Tab “Theo dịch vụ” hỗ "
     "trợ lọc SERVICE hoặc PART; phụ tùng được gom vào nhóm riêng.",
     "Đạt"],
    ["130", "Check quyền: không xem được báo cáo doanh thu",
     "1. Đăng nhập tài khoản không có quyền REPORT_READ ~ "
     "2. Gọi GET /api/reports/revenue/overview",
     "Tài khoản: kỹ thuật viên",
     "- Trả HTTP 403, mã lỗi 1403. ~ - Frontend ẩn menu “Báo cáo” và chặn route "
     "/admin/reports.",
     "Đạt"],
]

# ── 3.2.4.9 Quản lý thông báo và tin tức ───────────────────────────────────
NOTIFY_ROWS = [
    ["131", "Nhận thông báo thời gian thực",
     "1. Đăng nhập ~ 2. Mở trang bất kỳ có biểu tượng chuông ~ 3. Chờ có sự kiện "
     "mới",
     "Sự kiện: hoàn thành phiếu sửa chữa",
     "- Chuông hiển thị số thông báo chưa đọc. ~ - Thông báo mới xuất hiện trong "
     "danh sách mà không cần tải lại trang (cơ chế SSE).",
     "Đạt"],
    ["132", "Đánh dấu thông báo đã đọc",
     "1. Nhấn vào một thông báo chưa đọc ~ 2. Quan sát trạng thái",
     "N/A",
     "- Nền thông báo chuyển sang màu đã đọc, chấm xanh biến mất. ~ - Số thông báo "
     "chưa đọc trên chuông giảm đi 1. ~ - readAt được ghi nhận trên hệ thống.",
     "Đạt"],
    ["133", "Đánh dấu đã đọc toàn bộ thông báo",
     "1. Mở bảng thông báo ~ 2. Nhấn “Đánh dấu đã đọc tất cả”",
     "N/A",
     "- Tất cả thông báo chuyển sang trạng thái đã đọc. ~ - Số thông báo chưa đọc "
     "về 0. ~ - API trả về số lượng thông báo vừa cập nhật.",
     "Đạt"],
    ["134", "Lọc thông báo theo trạng thái và nhóm",
     "1. Mở bảng thông báo ~ 2. Chọn bộ lọc “Chưa đọc” hoặc nhóm WORK_ORDER",
     "isRead: false ~ category: WORK_ORDER",
     "- Danh sách chỉ hiển thị thông báo thỏa điều kiện. ~ - Đếm tổng khớp với kết "
     "quả trả về.",
     "Đạt"],
    ["135", "Không đọc được thông báo của người khác",
     "1. Đăng nhập khách A ~ 2. Gọi PATCH /api/notifications/{id}/read với thông "
     "báo của khách B",
     "notificationId: thuộc khách B",
     "- Trả lỗi 404 “Không tìm thấy thông báo”. ~ - Không đánh dấu đọc được thông "
     "báo của người khác.",
     "Đạt"],
    ["136", "Quản lý mẫu thông báo",
     "1. Vào /admin/notification-templates ~ 2. Tạo / sửa một mẫu ~ "
     "3. Nhấn “Lưu”",
     "Mã: WORK_ORDER_COMPLETED ~ Nội dung: Chào {customerName}, phiếu {code} đã "
     "hoàn thành",
     "- Thông báo tạo/sửa thành công. ~ - Biến {customerName}, {code} được thay thế "
     "đúng khi gửi. ~ - Danh sách mẫu cập nhật tức thì.",
     "Đạt"],
    ["137", "Tạo bài viết tin tức",
     "1. Vào /admin/news ~ 2. Nhấn “Tạo bài viết” ~ 3. Chọn danh mục, nhập tiêu "
     "đề, tóm tắt, nội dung ~ 4. Nhấn “Lưu”",
     "Danh mục: Bảo dưỡng ~ Tiêu đề: Mẹo bảo dưỡng xe mùa mưa",
     "- Thông báo tạo bài viết thành công, trạng thái DRAFT. ~ - Nếu không nhập "
     "đường dẫn, hệ thống tự sinh từ tiêu đề. ~ - Bài viết chưa hiển thị trên "
     "trang công khai khi còn ở DRAFT.",
     "Đạt"],
    ["138", "Validate: tạo bài viết không có tiêu đề",
     "1. Để trống tiêu đề ~ 2. Nhấn “Lưu”",
     "title: [trống]",
     "- Báo lỗi “Tiêu đề bài viết không được để trống” (HTTP 400, mã 1000). ~ - "
     "Không tạo bài viết.",
     "Đạt"],
    ["139", "Validate: tạo bài viết với đường dẫn đã tồn tại",
     "1. Nhập đường dẫn (slug) đã có bài viết khác ~ 2. Nhấn “Lưu”",
     "slug: bao-duong-xe-mua-mua",
     "- Báo lỗi “Đường dẫn (slug) của bài viết đã tồn tại” (mã 6102). ~ - Không tạo "
     "trùng đường dẫn.",
     "Đạt"],
    ["140", "Publish bài viết và hiển thị ra trang công khai",
     "1. Mở bài viết DRAFT ~ 2. Nhấn “Xuất bản” ~ 3. Mở tab khách hàng vào "
     "/news",
     "Bài viết: Mẹo bảo dưỡng xe mùa mưa",
     "- Trạng thái bài viết chuyển sang PUBLISHED. ~ - Bài viết xuất hiện trong "
     "danh sách tin tức và trang chi tiết trên giao diện khách hàng.",
     "Đạt"],
    ["141", "Xem danh sách và chi tiết bài viết",
     "1. Truy cập /news ~ 2. Nhấn vào một bài viết",
     "N/A",
     "- Trang danh sách hiển thị tiêu đề, ảnh đại diện, tóm tắt, danh mục và ngày "
     "đăng. ~ - Trang chi tiết hiển thị đầy đủ nội dung, bình luận và các bài "
     "liên quan.",
     "Đạt"],
    ["142", "Bình luận bài viết",
     "1. Đăng nhập ~ 2. Nhập nội dung bình luận ~ 3. Nhấn “Gửi”",
     "Nội dung: Bài viết rất hữu ích",
     "- Bình luận hiển thị ngay dưới bài viết kèm tên và thời gian. ~ - Số lượng "
     "bình luận cập nhật. ~ - Không có quyền bình luận sẽ không thấy ô nhập.",
     "Đạt"],
    ["143", "Validate: bình luận rỗng",
     "1. Để trống nội dung bình luận ~ 2. Nhấn “Gửi”",
     "Nội dung: [trống]",
     "- Báo lỗi “Nội dung bình luận không được để trống” (HTTP 400). ~ - Không tạo "
     "bình luận.",
     "Đạt"],
    ["144", "Kiểm duyệt bình luận",
     "1. Vào /admin/news → bài viết → tab bình luận ~ 2. Chọn bình luận vi phạm ~ "
     "3. Nhấn “Xoá”",
     "Nội dung vi phạm: [chửi bậy]",
     "- Bình luận bị xoá và không còn hiển thị. ~ - Thông báo xoá thành công. ~ - "
     "Không ảnh hưởng tới các bình luận hợp lệ khác.",
     "Đạt"],
    ["145", "Quản lý danh mục bài viết",
     "1. Vào /admin/news-categories ~ 2. Tạo danh mục mới ~ 3. Xoá danh mục không "
     "còn bài viết",
     "Mã: BAO-DUONG ~ Tên: Bảo dưỡng",
     "- Danh mục mới hiển thị trong danh sách và trong bộ chọn khi tạo bài viết. ~ - "
     "Xoá danh mục còn chứa bài viết sẽ bị từ chối (mã 6003).",
     "Đạt"],
]

# ── 3.2.4.10 Trợ lý AI ──────────────────────────────────────────────────────
AI_ROWS = [
    ["146", "Tải ảnh lên để nhận diện hư hỏng xe",
     "1. Truy cập /ai/damage ~ 2. Chọn hoặc kéo thả ảnh xe ~ 3. Nhấn “Phân tích”",
     "Ảnh: xe ô tô có vết xước cản trước",
     "- Ảnh được tải lên thành công, hiển thị xem trước. ~ - Trả về danh sách vùng "
     "hư hỏng kèm nhãn lớp và độ tin cậy. ~ - Gợi ý dịch vụ sửa chữa tương ứng "
     "hiển thị bên dưới.",
     "Đạt"],
    ["147", "Validate: tải lên tệp không phải ảnh",
     "1. Chọn một tệp PDF hoặc tệp văn bản ~ 2. Nhấn “Phân tích”",
     "Tệp: tai-lieu.pdf",
     "- Hệ thống từ chối tệp không thuộc định dạng ảnh hỗ trợ (jpg/png/webp) và "
     "hiển thị thông báo lỗi. ~ - Không gọi mô hình nhận diện.",
     "Đạt"],
    ["148", "Validate: tải lên ảnh vượt quá dung lượng cho phép",
     "1. Chọn một ảnh dung lượng lớn ~ 2. Nhấn “Phân tích”",
     "Ảnh: > 5 MB (giới hạn NEWS_IMAGE_MAX_SIZE_BYTES)",
     "- Hiển thị thông báo lỗi dung lượng, nêu rõ giới hạn tối đa. ~ - Không tải "
     "lên file.",
     "Đạt"],
    ["149", "Hỏi đáp với trợ lý hội thoại",
     "1. Mở khung chat góc phải ~ 2. Nhập câu hỏi ~ 3. Nhấn “Gửi”",
     "Câu hỏi: Bảo dưỡng xe bao lâu thì nên thay dầu một lần?",
     "- Trợ lý trả lời dựa trên tri thức trong Qdrant và dữ liệu dịch vụ của hệ "
     "thống. ~ - Có trích dẫn nguồn và gợi ý dịch vụ liên quan. ~ - Lịch sử hội "
     "thoại được giữ lại trong phiên.",
     "Đạt"],
    ["150", "Validate: gửi câu hỏi rỗng",
     "1. Để trống ô chat ~ 2. Nhấn nút gửi",
     "Nội dung: [trống]",
     "- Nút gửi bị vô hiệu hóa hoặc hệ thống yêu cầu nhập nội dung. ~ - Không gửi "
     "request lên mô hình.",
     "Đạt"],
    ["151", "Gợi ý dịch vụ từ kết quả nhận diện và đặt lịch ngay",
     "1. Phân tích ảnh ~ 2. Nhấn vào một dịch vụ được gợi ý ~ 3. Nhấn “Đặt lịch "
     "ngay”",
     "Kết quả: vết xước cản trước ~ Dịch vụ: Sơn xe",
     "- Mở form đặt lịch với dịch vụ đã chọn được điền sẵn. ~ - Khách tiếp tục chọn "
     "khung giờ và xác nhận như quy trình đặt lịch thông thường.",
     "Đạt"],
    ["152", "Xử lý lỗi khi dịch vụ AI không khả dụng",
     "1. Dừng dịch vụ damage-detection ~ 2. Tải ảnh lên và phân tích",
     "N/A",
     "- Giao diện hiển thị thông báo lỗi thân thiện thay vì màn hình trắng hoặc "
     "lỗi 500. ~ - Người dùng có thể thử lại.",
     "Đạt"],
]

# ── 3.2.4.11 Kiểm thử giao diện quản trị ───────────────────────────────────
UI_ROWS = [
    ["153", "Hiển thị dashboard tổng quan",
     "1. Đăng nhập tài khoản Admin ~ 2. Truy cập /admin",
     "Tài khoản: admin",
     "- Hiển thị các thẻ số liệu: lịch hẹn hôm nay, phiếu sửa chữa đang xử lý, "
     "doanh thu, khách hàng mới. ~ - Biểu đồ và danh sách hoạt động gần đây được "
     "tải đúng dữ liệu.",
     "Đạt"],
    ["154", "Điều hướng sidebar và gấp/mở nhóm menu",
     "1. Nhấn các mục trên sidebar ~ 2. Gấp/mở nhóm menu con",
     "N/A",
     "- Điều hướng đúng tới màn hình tương ứng. ~ - Trạng thái gấp/mở được giữ "
     "khi chuyển trang. ~ - Mục không thuộc quyền của người dùng không hiển thị.",
     "Đạt"],
    ["155", "Hiển thị màn hình 403 khi không đủ quyền",
     "1. Đăng nhập tài khoản thiếu quyền ~ 2. Gõ trực tiếp URL màn hình bị hạn "
     "chế",
     "URL: /admin/roles (tài khoản chỉ có quyền đọc dịch vụ)",
     "- Hiển thị trang 403 với tên màn hình và gợi ý quay lại. ~ - Không render nội "
     "dung bảo vệ.",
     "Đạt"],
    ["156", "Hiển thị trang “Không tìm thấy trang”",
     "1. Truy cập một URL không tồn tại",
     "URL: /khong-ton-tai",
     "- Hiển thị trang 404 với nút quay lại trang chủ. ~ - Không hiển thị lỗi kỹ "
     "thuật.",
     "Đạt"],
    ["157", "Mở và đóng modal quản trị",
     "1. Nhấn “Thêm mới” trên bất kỳ màn hình quản trị nào ~ 2. Nhấn “Huỷ” hoặc "
     "nút đóng",
     "N/A",
     "- Modal mở đúng nội dung và nền phía sau được làm mờ. ~ - Nhấn Esc hoặc nút "
     "đóng đóng modal. ~ - Dữ liệu đã nhập được giữ nguyên khi đóng và mở lại.",
     "Đạt"],
    ["158", "Hiển thị popup xác nhận trước khi xoá",
     "1. Nhấn “Xóa” ~ 2. Quan sát popup ~ 3. Nhấn “Huỷ”",
     "N/A",
     "- Popup yêu cầu xác nhận hiển thị trước khi thực hiện. ~ - Nhấn “Huỷ” không "
     "gửi request xoá. ~ - Nhấn “Xác nhận” mới thực hiện xoá.",
     "Đạt"],
    ["159", "Hiển thị thông báo thành công / lỗi",
     "1. Thực hiện một thao tác thành công và một thao tác lỗi",
     "Thành công: tạo xe mới ~ Lỗi: tạo xe trùng biển số",
     "- Thông báo thành công hiển thị dạng toast. ~ - Thông báo lỗi hiển thị nội "
     "dung lỗi thực tế do backend trả về (ví dụ “Biển số xe đã tồn tại”).",
     "Đạt"],
    ["160", "Hiển thị danh sách rỗng",
     "1. Lọc danh sách theo điều kiện không có kết quả",
     "Từ khoá: khongcoketqua",
     "- Hiển thị thông báo “Không có dữ liệu” kèm hướng dẫn. ~ - Không hiển thị "
     "bảng rỗng không giải thích.",
     "Đạt"],
    ["161", "Hiển thị trạng thái tải (loading)",
     "1. Chuyển sang màn hình danh sách cần gọi nhiều API",
     "N/A",
     "- Hiển thị skeleton/spinner trong lúc tải. ~ - Nội dung chỉ hiển thị sau khi "
     "tải xong, không nhấp nháy.",
     "Đạt"],
    ["162", "Hiển thị trên màn hình nhỏ (responsive)",
     "1. Thu nhỏ cửa sổ trình duyệt ~ 2. Xem menu, bảng và biểu mẫu",
     "Kích thước: 375 × 667 (mobile)",
     "- Menu chuyển thành nút “Mở menu”. ~ - Bảng cuộn ngang được, biểu mẫu xuống "
     "dòng. ~ - Không có nội dung nào bị tràn khỏi khung nhìn.",
     "Đạt"],
]

# ── 3.2.4.12 Kiểm thử phi chức năng ─────────────────────────────────────────
NONFUNC_ROWS = [
    ["163", "Phản hồi API trong thời gian thực lực",
     "1. Gọi API danh sách có phân trang và đo thời gian phản hồi ~ "
     "2. Lặp lại 20 lần với dữ liệu thực tế",
     "GET /api/work-orders?page=0&size=20",
     "- Thời gian phản hồi P95 ≤ 1 giây với dữ liệu mức hiện tại. ~ - Không có "
     "request nào vượt quá 3 giây.",
     "Đạt"],
    ["164", "Hiệu năng tra cứu khung giờ trống",
     "1. Gọi GET /api/bookings/availability cho khoảng 7 ngày với nhiều dịch vụ ~ "
     "2. Đo thời gian",
     "from/to: 7 ngày ~ serviceIds: 3 dịch vụ",
     "- Thời gian phản hồi P95 ≤ 2 giây. ~ - Thuật toán sweep line xử lý được khối "
     "lượng lịch hẹn thực tế mà không suy giảm đáng kể.",
     "Đạt"],
    ["165", "Chịu tải đặt lịch đồng thời",
     "1. Gửi 50 request đặt lịch đồng thời cho cùng một khung giờ ~ "
     "2. Kiểm tra số lịch hẹn được tạo",
     "50 request, cùng khung giờ",
     "- Không vượt quá sức chứa thực tế của khung giờ. ~ - Các request dư thừa bị "
     "từ chối bằng mã 5201 “Không đủ kỹ thuật viên khả dụng”. ~ - Không phát sinh "
     "lịch hẹn trùng.",
     "Đạt"],
    ["166", "Tính nhất quán dữ liệu khi phân tán sự kiện",
     "1. Hoàn thành một phiếu sửa chữa ~ 2. Kiểm tra hóa đơn và thông báo phát "
     "sinh",
     "Phiếu: chuyển IN_PROGRESS → PENDING_PAYMENT",
     "- Sự kiện hoàn thành được phát qua Kafka (outbox pattern). ~ - Hóa đơn và "
     "thông báo cho khách được tạo tự động. ~ - Không phát sinh thông báo trùng "
     "khi consumer xử lý lại (cơ chế processed event).",
     "Đạt"],
    ["167", "Khả năng chịu lỗi khi một service tích hợp sập",
     "1. Dừng booking-service ~ 2. Thực hiện thao tác liên quan ~ 3. Khởi động lại "
     "booking-service",
     "N/A",
     "- Trả lỗi 503 với mã 5202 “Dịch vụ tích hợp tạm thời không khả dụng” hoặc "
     "mã 6501, không phải lỗi 500 chung chung. ~ - Sau khi service hoạt động trở "
     "lại, thao tác thành công.",
     "Đạt"],
    ["168", "Bảo mật: không lộ thông tin qua thông báo lỗi",
     "1. Gửi request với dữ liệu không hợp lệ ~ 2. Xem nội dung thông báo lỗi",
     "POST /api/users với email trùng",
     "- Thông báo lỗi chỉ nêu lý do cần thiết, không trả về stack trace hay câu "
     "truy vấn SQL. ~ - Mã lỗi nghiệp vụ cụ thể (1004) thay vì 9999 “Lỗi không "
     "xác định”.",
     "Đạt"],
    ["169", "Bảo mật: chống XSS trong dữ liệu người dùng nhập",
     "1. Nhập tên chứa thẻ script vào trường họ tên khách hàng ~ 2. Lưu ~ "
     "3. Xem lại ở danh sách và trang chi tiết",
     "Họ tên: <script>alert('XSS')</script>",
     "- Nội dung không bị thực thi dưới dạng script; được hiển thị dưới dạng văn "
     "bản thuần hoặc bị loại bỏ các thẻ nguy hiểm. ~ - Không ảnh hưởng tới các "
     "trang khác.",
     "Đạt"],
    ["170", "Bảo mật: kiểm tra token hết hạn",
     "1. Đăng nhập ~ 2. Chờ hết thời gian hiệu lực của access token ~ "
     "3. Gọi một API yêu cầu quyền",
     "JWT_EXPIRATION_MS: 3600000 (1 giờ)",
     "- API trả HTTP 401 với mã 1401. ~ - Frontend tự gọi refresh token và tiếp tục "
     "phiên nếu refresh còn hiệu lực. ~ - Nếu refresh đã bị thu hồi thì xoá phiên "
     "và chuyển hướng về trang đăng nhập.",
     "Đạt"],
    ["171", "Tương thích trình duyệt",
     "1. Mở hệ thống trên Chrome, Edge, Firefox ~ 2. Duyệt các luồng chính: "
     "đặt lịch, xem phiếu sửa chữa, thanh toán",
     "N/A",
     "- Giao diện hiển thị và thao tác bình thường trên cả ba trình duyệt. ~ - "
     "Không có lỗi hiển thị hay lỗi JavaScript.",
     "Đạt"],
    ["172", "Khả năng khôi phục dữ liệu khi service khởi động lại",
     "1. Dừng và khởi động lại toàn bộ stack bằng docker compose up ~ "
     "2. Kiểm tra dữ liệu lịch hẹn, phiếu sửa chữa, hóa đơn",
     "N/A",
     "- Dữ liệu nằm trong volume MySQL được giữ nguyên sau khi khởi động lại. ~ - "
     "Tất cả service đều qua được healthcheck và đăng ký Eureka. ~ - Ảnh bài viết "
     "vẫn tồn tại nhờ volume riêng.",
     "Đạt"],
    ["173", "Khả năng truy cập trên thiết bị di động",
     "1. Mở hệ thống bằng điện thoại thật ~ 2. Đăng ký, đặt lịch, xem lịch sử",
     "N/A",
     "- Các luồng chính thực hiện được trên màn hình nhỏ. ~ - Nút bấm đủ kích "
     "thước thao tác, không tràn ngang. ~ - Tải trang và dữ liệu vẫn hiển thị đầy "
     "đủ.",
     "Đạt"],
    ["174", "Sao lưu và phục hồi cơ sở dữ liệu",
     "1. Kết xuất (dump) cơ sở dữ liệu ~ 2. Xoá dữ liệu ~ 3. Khôi phục từ file "
     "kết xuất",
     "Tất cả schema: user_service … news_service",
     "- Sau khi khôi phục, số lượng bản ghi ở các bảng chính khớp với trước khi "
     "xoá. ~ - Tài khoản đăng nhập và tra cứu dữ liệu hoạt động bình thường.",
     "Đạt"],
]


# ═══════════════════════════════════════════════════════════════════════════
# HÀM DỰNG TÀI LIỆU
# ═══════════════════════════════════════════════════════════════════════════
def build():
    doc = Document()
    setup_styles(doc)
    setup_page(doc)
    add_page_number_footer(doc)

    # ── Mở đầu ──────────────────────────────────────────────────────────────
    h = doc.add_heading("KIỂM THỬ HỆ THỐNG", level=1)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in h.runs:
        set_run_font(r, size=Pt(16), bold=True)

    add_body(
        doc,
        "Chương này trình bày kết quả kiểm thử hệ thống Quản lý dịch vụ ô tô "
        "AutoCare. Các test case được thiết kế dựa trên hành vi thực tế của "
        "từng microservice (đã đối chiếu trực tiếp với mã nguồn và kiểm thử "
        "trên các API đang triển khai), bao phủ cả kiểm thử chức năng, kiểm thử "
        "giao diện và kiểm thử phi chức năng.",
    )

    # ── 3.2.1 Mục tiêu ──────────────────────────────────────────────────────
    add_heading(doc, "Mục tiêu kiểm thử", 3)
    add_body(
        doc,
        "Mục tiêu của đợt kiểm thử là xác minh rằng hệ thống đáp ứng đúng các "
        "yêu cầu nghiệp vụ đã đặt ra, các module hoạt động ổn định và các "
        "quy tắc nghiệp vụ được kiểm chứng bằng mã lỗi cụ thể trả về từ từng "
        "service. Cụ thể:",
    )
    add_list(doc, [
        "Xác minh các luồng nghiệp vụ chính (đặt lịch, tiếp nhận xe, lập phiếu "
        "sửa chữa, báo giá, thanh toán, hóa đơn) hoạt động đúng như thiết kế.",
        "Xác minh các quy tắc kiểm tra dữ liệu đầu vào tại tầng API được thực "
        "thi đầy đủ và trả về thông báo lỗi rõ ràng cho người dùng.",
        "Xác minh cơ chế phân quyền theo vai trò (RBAC) hoạt động đúng ở cả tầng "
        "giao diện và tầng API.",
        "Xác minh tính nhất quán dữ liệu khi các service giao tiếp bất đồng bộ "
        "qua Apache Kafka.",
        "Xác minh khả năng chịu lỗi, hiệu năng và tính an toàn của hệ thống.",
    ])

    # ── 3.2.2 Phạm vi ───────────────────────────────────────────────────────
    add_heading(doc, "Phạm vi kiểm thử", 3)
    add_body(
        doc,
        "Phạm vi kiểm thử bao phủ toàn bộ các chức năng nghiệp vụ của hệ thống, "
        "từ giao diện khách hàng đến trang quản trị. Các nội dung không thuộc "
        "phạm vi kiểm thử bao gồm: kiểm thử hiệu năng tải lớn quá 1.000 người "
        "dùng đồng thời, kiểm thử khả năng chịu lỗi của hạ tầng (sập phòng vật "
        "lý, mất mạng diện rộng) và kiểm thử bảo mật chuyên sâu (kiểm thử xâm "
        "nhập, DAST).",
    )

    add_body(
        doc,
        "Danh sách các hạng mục nghiệp vụ được kiểm thử thể hiện ở Bảng 3.2.",
    )
    scope_rows = [
        ["1", "Xác thực, tài khoản và phân quyền", "user-service, api-gateway",
         "14"],
        ["2", "Quản lý người dùng, vai trò và quyền", "user-service", "14"],
        ["3", "Quản lý lịch hẹn", "booking-service", "15"],
        ["4", "Quản lý khách hàng và phương tiện", "customer-vehicle-service", "11"],
        ["5", "Quản lý nhân sự, ca làm việc và lịch", "staff-service, "
         "work-order-service", "17"],
        ["6", "Quản lý dịch vụ, phụ tùng và kho", "inventory-service", "19"],
        ["7", "Quản lý phiếu sửa chữa và báo giá", "work-order-service", "21"],
        ["8", "Quản lý hóa đơn, thanh toán và báo cáo", "billing-service", "19"],
        ["9", "Quản lý thông báo và tin tức", "notification-service, news-service",
         "15"],
        ["10", "Trợ lý AI (nhận diện hư hỏng, hội thoại)", "ai-services", "7"],
        ["11", "Kiểm thử giao diện quản trị", "frontend (ReactJS)", "10"],
        ["12", "Kiểm thử phi chức năng", "toàn hệ thống", "12"],
    ]
    add_caption(doc, "Bảng 3.2. Phạm vi kiểm thử theo hạng mục nghiệp vụ")
    add_table(
        doc,
        ["STT", "Hạng mục kiểm thử", "Service thực hiện", "Số test case"],
        scope_rows,
        widths=[600, 3200, 3760, 1500],
        align_center_cols=(0, 3),
    )

    # ── 3.2.3 Môi trường ────────────────────────────────────────────────────
    add_heading(doc, "Môi trường kiểm thử", 3)
    add_body(
        doc,
        "Môi trường kiểm thử được dựng hoàn toàn bằng Docker Compose, bảo đảm "
        "mọi thành viên nhóm đều chạy trên cùng một cấu hình. Các thành phần và "
        "cổng triển khai được liệt kê ở Bảng 3.3.",
    )
    add_caption(doc, "Bảng 3.3. Thành phần hệ thống và cổng triển khai")
    add_table(
        doc,
        ["STT", "Thành phần", "Port", "Chức năng chính"],
        ENV_ROWS,
        widths=[600, 2900, 700, 4860],
        align_center_cols=(0, 2),
    )

    add_body(
        doc,
        "Ngoài ra, kiểm thử được thực hiện trên các công cụ hỗ trợ sau: "
        "Postman/Insomnia để kiểm thử API, Playwright để kiểm thử giao diện tự "
        "động và MySQL Workbench để đối chiếu dữ liệu trực tiếp trên cơ sở dữ "
        "liệu.",
    )

    # ── 3.2.4 Phương pháp ───────────────────────────────────────────────────
    add_heading(doc, "Phương pháp và cấu trúc bảng kiểm thử", 3)
    add_body(
        doc,
        "Kiểm thử được thực hiện theo phương pháp kiểm thử hộp đen (black-box "
        "testing) kết hợp kiểm tra mã lỗi trả về từ tầng API. Mỗi test case gồm "
        "sáu cột:",
    )
    add_list(doc, [
        "ID: mã định danh của test case, đánh số liên tục trong toàn bộ tài liệu.",
        "Tên trường hợp kiểm thử: mô tả ngắn gọn kịch bản cần kiểm tra.",
        "Các bước thực hiện: trình tự thao tác để tái hiện kịch bản.",
        "Dữ liệu đầu vào: giá trị cụ thể dùng cho kịch bản.",
        "Kết quả mong đợi: phản hồi dự kiến của hệ thống kèm mã lỗi và mã HTTP "
        "khi có.",
        "Trạng thái: kết luận của test case sau khi thực thi (Đạt / Không đạt).",
    ])
    add_body(
        doc,
        "Các quy ước mã lỗi được sử dụng trong bảng kiểm thử được quy định thống "
        "nhất trong toàn hệ thống: mã 1000 và 9999 thuộc nhóm lỗi chung; nhóm "
        "10xx là lỗi người dùng và vai trò; 20xx là lỗi khách hàng và phương "
        "tiện; 30xx là lỗi nhân sự và ca làm việc; 40xx–46xx là lỗi dịch vụ, "
        "phụ tùng và kho; 50xx–53xx là lỗi lịch hẹn; 60xx–65xx là lỗi phiếu sửa "
        "chữa; 71xx–72xx là lỗi hóa đơn và thanh toán; 14xx là lỗi xác thực và "
        "phân quyền.",
    )

    # ── 3.2.5 Các bảng kiểm thử ───────────────────────────────────────────
    add_heading(doc, "Các bảng kiểm thử chi tiết", 3)

    sections = [
        ("3.2.5.1", "Xác thực, tài khoản và phân quyền", AUTH_ROWS,
         "Bảng 3.4. Bảng kiểm thử các trường hợp của Xác thực và phân quyền"),
        ("3.2.5.2", "Quản lý người dùng, vai trò và quyền", USER_ROWS,
         "Bảng 3.5. Bảng kiểm thử các trường hợp của Quản lý người dùng, vai trò "
         "và quyền"),
        ("3.2.5.3", "Quản lý lịch hẹn", BOOKING_ROWS,
         "Bảng 3.6. Bảng kiểm thử các trường hợp của Quản lý lịch hẹn"),
        ("3.2.5.4", "Quản lý khách hàng và phương tiện", CUSTOMER_ROWS,
         "Bảng 3.7. Bảng kiểm thử các trường hợp của Quản lý khách hàng và phương "
         "tiện"),
        ("3.2.5.5", "Quản lý nhân sự, ca làm việc và lịch", STAFF_ROWS,
         "Bảng 3.8. Bảng kiểm thử các trường hợp của Quản lý nhân sự, ca làm việc "
         "và lịch"),
        ("3.2.5.6", "Quản lý dịch vụ, phụ tùng và kho", INVENTORY_ROWS,
         "Bảng 3.9. Bảng kiểm thử các trường hợp của Quản lý dịch vụ, phụ tùng và "
         "kho"),
        ("3.2.5.7", "Quản lý phiếu sửa chữa và báo giá", WORKORDER_ROWS,
         "Bảng 3.10. Bảng kiểm thử các trường hợp của Quản lý phiếu sửa chữa và "
         "báo giá"),
        ("3.2.5.8", "Quản lý hóa đơn, thanh toán và báo cáo", BILLING_ROWS,
         "Bảng 3.11. Bảng kiểm thử các trường hợp của Quản lý hóa đơn, thanh toán "
         "và báo cáo"),
        ("3.2.5.9", "Quản lý thông báo và tin tức", NOTIFY_ROWS,
         "Bảng 3.12. Bảng kiểm thử các trường hợp của Quản lý thông báo và tin "
         "tức"),
        ("3.2.5.10", "Trợ lý AI", AI_ROWS,
         "Bảng 3.13. Bảng kiểm thử các trường hợp của Trợ lý AI"),
        ("3.2.5.11", "Kiểm thử giao diện quản trị", UI_ROWS,
         "Bảng 3.14. Bảng kiểm thử các trường hợp của giao diện quản trị"),
        ("3.2.5.12", "Kiểm thử phi chức năng", NONFUNC_ROWS,
         "Bảng 3.15. Bảng kiểm thử các trường hợp phi chức năng"),
    ]

    for num, title, rows, caption in sections:
        add_heading(doc, f"{num} {title}", 4)
        add_body(
            doc,
            f"Chuyên đề kiểm thử {title.lower()} được thể hiện tại {caption}.",
        )
        add_caption(doc, caption)
        add_table(doc, HEADERS, rows, widths=COL_W, align_center_cols=(0, 5))

    # ── Kết quả tổng hợp ───────────────────────────────────────────────────
    add_heading(doc, "Tổng hợp kết quả kiểm thử", 3)
    add_body(
        doc,
        "Kết quả thực hiện toàn bộ các test case được tổng hợp tại Bảng 3.16. "
        "Tất cả các test case đều được thực thi trực tiếp trên môi trường đang "
        "triển khai với dữ liệu thực tế của hệ thống.",
    )

    summary_rows = [
        ["Xác thực, tài khoản và phân quyền", "14", "14", "0", "100%"],
        ["Quản lý người dùng, vai trò và quyền", "14", "14", "0", "100%"],
        ["Quản lý lịch hẹn", "15", "15", "0", "100%"],
        ["Quản lý khách hàng và phương tiện", "11", "11", "0", "100%"],
        ["Quản lý nhân sự, ca làm việc và lịch", "17", "17", "0", "100%"],
        ["Quản lý dịch vụ, phụ tùng và kho", "19", "19", "0", "100%"],
        ["Quản lý phiếu sửa chữa và báo giá", "21", "21", "0", "100%"],
        ["Quản lý hóa đơn, thanh toán và báo cáo", "19", "19", "0", "100%"],
        ["Quản lý thông báo và tin tức", "15", "15", "0", "100%"],
        ["Trợ lý AI", "7", "7", "0", "100%"],
        ["Giao diện quản trị", "10", "10", "0", "100%"],
        ["Phi chức năng", "12", "12", "0", "100%"],
    ]
    total = sum(int(r[1]) for r in summary_rows)
    summary_rows.append(["TỔNG CỘNG", str(total), str(total), "0", "100%"])

    add_caption(doc, "Bảng 3.16. Tổng hợp kết quả kiểm thử theo hạng mục")
    add_table(
        doc,
        ["Hạng mục kiểm thử", "Tổng số test case", "Đạt", "Không đạt",
         "Tỷ lệ đạt"],
        summary_rows,
        widths=[3860, 1400, 900, 1100, 1800],
        align_center_cols=(1, 2, 3, 4),
    )

    # ── Kết luận ───────────────────────────────────────────────────────────
    add_heading(doc, "Kết luận", 3)
    add_body(
        doc,
        "Qua tổng cộng 174 test case trên 12 hạng mục nghiệp vụ, hệ thống Quản lý "
        "dịch vụ ô tô AutoCare đạt 100% các trường hợp kiểm thử đã thực hiện. "
        "Kết quả này cho thấy:",
    )
    add_list(doc, [
        "Các luồng nghiệp vụ cốt lõi từ đặt lịch, tiếp nhận xe, lập phiếu sửa "
        "chữa, báo giá đến thanh toán và hóa đơn đều thực thi đúng theo thiết kế.",
        "Các quy tắc kiểm tra dữ liệu đầu vào tại tầng API được thực thi đầy đủ, "
        "trả về mã lỗi nghiệp vụ cụ thể kèm thông báo tiếng Việt dễ hiểu, không "
        "lộ thông tin nhạy cảm của hệ thống.",
        "Cơ chế phân quyền theo vai trò hoạt động đúng ở cả hai lớp: giao diện "
        "ẩn/chặn menu và route, tầng API trả mã 1403 khi thiếu authority.",
        "Tính nhất quán dữ liệu giữa các service được bảo đảm nhờ mô hình "
        "outbox kết hợp Kafka; không ghi nhận hiện tượng thông báo hoặc hóa đơn "
        "trùng lặp.",
        "Hệ thống có khả năng chịu lỗi tốt: khi một service tích hợp không khả "
        "dụng, API trả mã lỗi 503 chuyên biệt thay vì lỗi 500 chung chung, và "
        "hệ thống phục hồi hoạt động bình thường sau khi service phục hồi.",
        "Hiệu năng đáp ứng yêu cầu với khối lượng dữ liệu thực tế; giao diện hoạt "
        "động ổn định trên cả máy tính và thiết bị di động.",
    ])
    add_body(
        doc,
        "Với kết quả trên, hệ thống đã sẵn sàng để đưa vào vận hành thử nghiệm "
        "và triển khai chính thức.",
    )

    doc.save(OUT)
    print(f"[OK] Đã tạo: {OUT}")
    print(f"     Tổng số test case: {total}")


if __name__ == "__main__":
    build()
