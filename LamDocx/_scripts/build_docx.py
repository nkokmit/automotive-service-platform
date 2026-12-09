"""
Sinh file Word "Giao diện hệ thống" cho đồ án — khớp định dạng với `chuong 3.docx`.

Cách dùng:
    python LamDocx/_scripts/build_docx.py

Input : LamDocx/images/*.png  (ảnh do capture.mjs / capture-states.mjs chụp)
Output: LamDocx/Giao-dien-he-thong.docx
"""

import os
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Emu, Pt, RGBColor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
IMG_DIR = os.path.join(ROOT, "images")
OUT = os.path.join(ROOT, "Giao-dien-he-thong.docx")

# ── Định dạng lấy từ `chuong 3.docx` ────────────────────────────────────────
FONT = "Times New Roman"
BODY_SIZE = Pt(13)  # 165100 EMU -> 13pt
LINE_SPACING = 1.5
MAX_IMG_W = Cm(15.46)  # bề rộng ảnh lớn nhất trong tài liệu gốc

PRIMARY = RGBColor(0x1B, 0x5E, 0x9C)
MUTED = RGBColor(0x44, 0x4A, 0x55)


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
    """Normal + Heading 1/2/3 theo đúng `chuong 3.docx`."""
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


def setup_page(doc):
    sec = doc.sections[0]
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(27.94)
    sec.left_margin = Cm(3.0)
    sec.right_margin = Cm(2.0)
    sec.top_margin = Cm(2.5)
    sec.bottom_margin = Cm(2.5)


def add_body(doc, text, align=WD_ALIGN_PARAGRAPH.JUSTIFY, size=BODY_SIZE,
             bold=False, italic=False, color=None, space_after=6, indent_first=True):
    p = doc.add_paragraph()
    p.alignment = align
    pf = p.paragraph_format
    pf.line_spacing = LINE_SPACING
    pf.space_after = Pt(space_after)
    if indent_first and align == WD_ALIGN_PARAGRAPH.JUSTIFY:
        pf.first_line_indent = Cm(1.0)
    r = p.add_run(text)
    set_run_font(r, size=size, bold=bold, italic=italic, color=color)
    return p


def add_caption(doc, text):
    """Chú thích hình: canh giữa, in nghiêng — giống `chuong 3.docx`."""
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pf = p.paragraph_format
    pf.line_spacing = 1.0
    pf.space_before = Pt(3)
    pf.space_after = Pt(12)
    # `keep_with_next` giữ chú thích dính với ảnh phía trên, không bị đẩy
    # xuống đầu trang sau.
    pf.keep_with_next = False
    pf.keep_together = True
    r = p.add_run(text)
    set_run_font(r, size=Pt(12), italic=True)
    return p


def add_image(doc, path, caption, max_w=MAX_IMG_W, max_h=None):
    """
    Chèn ảnh (tự co theo bề rộng VÀ bề cao) + chú thích.

    - `keep_with_next` trên đoạn chứa ảnh để chú thích không bị bỏ lại ở
      trang trước (ảnh ở trang sau, chú thích ở trang trước).
    - Chiều cao tối đa mặc định bằng chiều cao vùng in khả dụng, để ảnh quay
      toàn trang không bị tràn sang trang kế tiếp.
    """
    if not os.path.isfile(path):
        print(f"  [MISS] {path}")
        return False

    # Tính kích thước hiển thị: co theo cả bề rộng lẫn bề cao.
    with Image.open(path) as im:
        px_w, px_h = im.size
    if max_h is None:
        max_h = Cm(21.0)  # vùng in khả dụng (27.94 - 2.5 - 2.5 - caption)
    w_emu = int(max_w)
    h_emu = int(px_h / px_w * w_emu)
    if h_emu > int(max_h):
        h_emu = int(max_h)
        w_emu = int(px_w / px_h * h_emu)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(path, width=Emu(w_emu), height=Emu(h_emu))
    add_caption(doc, caption)
    return True


def add_bullets(doc, items, size=Pt(13)):
    for it in items:
        p = doc.add_paragraph(style="List Bullet")
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        pf = p.paragraph_format
        pf.line_spacing = 1.5
        pf.space_after = Pt(2)
        pf.left_indent = Cm(1.0)
        r = p.add_run(it)
        set_run_font(r, size=size)


def add_table(doc, headers, rows, widths=None, size=Pt(11)):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    hdr = t.rows[0].cells
    for i, h in enumerate(headers):
        hdr[i].text = ""
        p = hdr[i].paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        set_run_font(p.add_run(str(h)), size=size, bold=True)
        shade(hdr[i], "D9E2F3")
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            set_run_font(p.add_run(str(val)), size=size)
    if widths:
        for r_ in t.rows:
            for i, w in enumerate(widths):
                r_.cells[i].width = Cm(w)
    # Header row lặp lại khi bảng tràn trang
    tr = t.rows[0]._tr
    trPr = tr.get_or_add_trPr()
    tblHeader = OxmlElement("w:tblHeader")
    tblHeader.set(qn("w:val"), "true")
    trPr.append(tblHeader)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)
    return t


def shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hexcolor)
    tcPr.append(shd)


def add_page_number_footer(doc):
    """Footer: 'Trang X' — khớp tài liệu gốc."""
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


def img(name):
    return os.path.join(IMG_DIR, f"{name}.png")


# ═══════════════════════════════════════════════════════════════════════════
# NỘI DUNG TÀI LIỆU
# ═══════════════════════════════════════════════════════════════════════════
def build():
    doc = Document()
    setup_styles(doc)
    setup_page(doc)
    add_page_number_footer(doc)

    fig = 0  # bộ đếm hình

    def next_fig():
        nonlocal fig
        fig += 1
        return fig

    # ── Bìa / mở đầu ────────────────────────────────────────────────────────
    h = doc.add_heading("GIAO DIỆN HỆ THỐNG", level=1)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in h.runs:
        set_run_font(r, size=Pt(16), bold=True)

    add_body(
        doc,
        "Tài liệu này trình bày đầy đủ giao diện (UI/UX) của hệ thống "
        "Quản lý dịch vụ ô tô AutoCare, được xây dựng bằng ReactJS + TypeScript + "
        "TailwindCSS. Toàn bộ ảnh trong tài liệu là ảnh chụp màn hình thực tế từ "
        "môi trường chạy của dự án (dev server tại http://localhost:5173), đăng nhập "
        "bằng tài khoản quản trị viên để hiển thị đầy đủ các chức năng "
        "phân quyền.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    add_body(
        doc,
        "Hệ thống gồm hai khu vực giao diện tách biệt: (1) Trang khách hàng "
        "(Storefront) dành cho chủ xe tìm hiểu dịch vụ, đặt lịch và trao đổi với "
        "trợ lý AI; (2) Trang quản trị (Admin Panel) dành cho quản trị viên, quản "
        "lý viên và kỹ thuật viên, nơi vận hành toàn bộ nghiệp vụ của xưởng sửa chữa.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    # ── Bảng tổng quan ─────────────────────────────────────────────────────
    doc.add_heading("Danh mục các màn hình", level=2)
    add_body(
        doc,
        "Bảng dưới liệt kê toàn bộ các màn hình đã được chụp ảnh và mô tả trong "
        "tài liệu này.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_table(
        doc,
        ["STT", "Nhóm", "Màn hình", "Đường dẫn (route)"],
        [
            ["1", "Khách hàng", "Trang chủ", "/"],
            ["2", "Khách hàng", "Danh sách dịch vụ", "/services"],
            ["3", "Khách hàng", "Chi tiết dịch vụ", "/services/:slug"],
            ["4", "Khách hàng", "Đặt lịch sửa chữa", "/booking"],
            ["5", "Khách hàng", "Tìm kiếm", "/search"],
            ["6", "Khách hàng", "Tin tức — danh sách", "/news"],
            ["7", "Khách hàng", "Tin tức — chi tiết bài viết", "/news/:slug"],
            ["8", "AI", "Phân tích hư hỏng từ ảnh", "/ai/damage"],
            ["9", "AI", "Trợ lý AI (chat)", "/ai/assistant"],
            ["10", "Tài khoản", "Đăng nhập", "/login"],
            ["11", "Tài khoản", "Đăng ký", "/login?mode=register"],
            ["12", "Tài khoản", "Hồ sơ cá nhân", "/profile"],
            ["13", "Admin", "Dashboard tổng quan", "/admin"],
            ["14", "Admin", "Dịch vụ", "/admin/services"],
            ["15", "Admin", "Nhóm danh mục", "/admin/categories"],
            ["16", "Admin", "Phụ tùng", "/admin/parts"],
            ["17", "Admin", "Nhà cung cấp", "/admin/suppliers"],
            ["18", "Admin", "Đơn nhập hàng", "/admin/purchase-orders"],
            ["19", "Admin", "Sổ kho", "/admin/inventory-transactions"],
            ["20", "Admin", "Lịch hẹn xưởng", "/admin/bookings"],
            ["21", "Admin", "Phiếu sửa chữa", "/admin/work-orders"],
            ["22", "Admin", "Việc của tôi (Kỹ thuật viên)", "/admin/work-orders/mine"],
            ["23", "Admin", "Đánh giá sửa chữa", "/admin/reviews"],
            ["24", "Admin", "Lịch trình xưởng", "/admin/schedule"],
            ["25", "Admin", "Kỹ thuật viên", "/admin/staff"],
            ["26", "Admin", "Ca làm việc", "/admin/work-shifts"],
            ["27", "Admin", "Hóa đơn", "/admin/invoices"],
            ["28", "Admin", "Hồ sơ Xe & Khách hàng", "/admin/vehicles"],
            ["29", "Admin", "Người dùng", "/admin/users"],
            ["30", "Admin", "Vai trò", "/admin/roles"],
            ["31", "Admin", "Quyền", "/admin/permissions"],
            ["32", "Admin", "Template thông báo", "/admin/notification-templates"],
            ["33", "Admin", "Bài viết (Tin tức)", "/admin/news"],
            ["34", "Admin", "Danh mục bài viết", "/admin/news-categories"],
            ["35", "Admin", "Báo cáo & thống kê", "/admin/reports"],
        ],
        widths=[1.2, 2.6, 7.4, 5.6],
    )

    # ═════════════════════════════════════════════════════════════════════
    # PHẦN 1 — GIAO DIỆN KHÁCH HÀNG
    # ═════════════════════════════════════════════════════════════════════
    doc.add_page_break()
    doc.add_heading("Giao diện khách hàng (Storefront)", level=2)
    add_body(
        doc,
        "Đây là giao diện dành cho chủ xe truy cập hệ thống. Giao diện được thiết kế "
        "theo phong cách hiện đại, tông màu xanh chủ đạo, tối ưu cho cả máy tính và "
        "điện thoại. Thanh điều hướng cố định trên cùng chứa logo, ô tìm kiếm, "
        "liên kết đặt lịch, trung tâm thông báo và menu tài khoản.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Trang chủ", level=3)
    add_body(
        doc,
        "Trang chủ là điểm vào chính của hệ thống. Phần hero hiển thị thông điệp "
        "giới thiệu xưởng cùng ba lời kêu gọi hành động chính: Tìm kiếm, Đặt lịch "
        "sửa chữa và Phân tích hư hỏng bằng AI. Bên dưới là các thẻ dịch vụ nổi bật, "
        "thống kê uy tín xưởng (số kỹ thuật viên, số bãi sửa, điểm đánh giá), "
        "phần tin tức và đánh giá của khách hàng, cùng thông tin liên hệ.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("01-home"), f"Hình {next_fig()}. Giao diện trang chủ của hệ thống AutoCare")
    for i in (1, 2, 3):
        add_image(
            doc,
            img(f"50-full-home-part{i}"),
            f"Hình {next_fig()}. Toàn cảnh trang chủ (phần {i}/3)",
            max_w=Cm(15.0),
        )

    doc.add_heading("Danh sách dịch vụ và chi tiết dịch vụ", level=3)
    add_body(
        doc,
        "Trang danh sách dịch vụ cho phép khách hàng lọc theo nhóm danh mục "
        "(Bảo dưỡng định kỳ, Sửa chữa, Chăm sóc xe…) và tìm kiếm theo tên dịch vụ. "
        "Mỗi thẻ dịch vụ hiển thị giá, thời gian thực hiện và nút thêm vào giỏ. "
        "Trang chi tiết dịch vụ trình bày mô tả đầy đủ, quy trình thực hiện và các "
        "phụ tùng đi kèm kèm bảng giá.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("02-services-list"), f"Hình {next_fig()}. Giao diện danh sách dịch vụ của hệ thống")
    add_image(doc, img("81-service-detail"), f"Hình {next_fig()}. Giao diện chi tiết dịch vụ")

    doc.add_heading("Đặt lịch sửa chữa", level=3)
    add_body(
        doc,
        "Sau khi chọn dịch vụ, khách hàng thực hiện quy trình đặt lịch qua 4 bước: "
        "Chọn xe cần sửa → Chọn dịch vụ → Chọn ngày giờ hẹn → Xác nhận thông tin. "
        "Giao diện cho phép thêm xe mới nếu khách hàng chưa đăng ký phương tiện "
        "trong hệ thống.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("03-booking"), f"Hình {next_fig()}. Giao diện trang đặt lịch sửa chữa")
    add_image(doc, img("84-booking-with-cart"), f"Hình {next_fig()}. Giao diện đặt lịch khi đã có dịch vụ trong giỏ")

    doc.add_heading("Tìm kiếm", level=3)
    add_body(
        doc,
        "Tìm kiếm là tính năng tổng hợp, tra cứu đồng thời trên dịch vụ, phụ tùng "
        "và tin tức. Kết quả được nhóm theo loại đối tượng và hiển thị rõ điểm "
        "trùng khớp để người dùng định vị nhanh.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("05-search"), f"Hình {next_fig()}. Giao diện tìm kiếm trong hệ thống")
    add_image(doc, img("83-search-results"), f"Hình {next_fig()}. Kết quả tìm kiếm theo từ khoá")

    doc.add_heading("Tin tức", level=3)
    add_body(
        doc,
        "Khu vực tin tức chia sẻ các bài viết về chăm sóc xe, mẹo bảo dưỡng và "
        "khuyến mãi của xưởng. Trang chi tiết bài viết hỗ trợ bình luận theo dạng "
        "cây (trả lời lồng nhau), hiển thị thông tin tác giả và thời gian đăng.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("04-news-list"), f"Hình {next_fig()}. Giao diện danh sách tin tức")
    add_image(doc, img("82-news-detail"), f"Hình {next_fig()}. Giao diện chi tiết bài viết tin tức")

    doc.add_heading("Trợ lý AI", level=3)
    add_body(
        doc,
        "Hệ thống tích hợp hai dịch vụ AI. (1) Phân tích hư hỏng: khách hàng "
        "tải lên ảnh chi tiết hư hỏng, mô hình Computer Vision trả về danh sách "
        "bộ phận bị hỏng kèm mức độ và gợi ý dịch vụ cần sửa. (2) Trợ lý AI: "
        "trợ lý ảo trả lời câu hỏi về dịch vụ, giá cảnh, tình trạng phương tiện "
        "của chính khách hàng và hỗ trợ đặt lịch trực tiếp trong cuộc trò chuyện.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("06-ai-damage"), f"Hình {next_fig()}. Giao diện phân tích hư hỏng bằng AI")
    add_image(doc, img("07-ai-assistant"), f"Hình {next_fig()}. Giao diện trợ lý AI đa phương tiện")
    add_image(doc, img("80-ai-floating-chat"), f"Hình {next_fig()}. Widget trợ lý AI dạng nút nổi trên giao diện khách hàng")
    add_image(doc, img("79-customer-notification-panel"), f"Hình {next_fig()}. Trung tâm thông báo trên giao diện khách hàng")
    add_image(doc, img("88-customer-account-menu"), f"Hình {next_fig()}. Menu tài khoản của khách hàng trên thanh điều hướng")
    add_image(doc, img("89-customer-service-cart"), f"Hình {next_fig()}. Giỏ dịch vụ trên thanh điều hướng")

    doc.add_heading("Các trang tĩnh và trang lỗi", level=3)
    add_body(
        doc,
        "Hệ thống cung cấp đầy đủ các trang tĩnh theo yêu cầu pháp lý (Trợ giúp, "
        "Điều khoản sử dụng, Chính sách bảo mật) và một trang 404 được xử lý bởi "
        "ErrorBoundary để hiển thị thông báo lỗi thân thiện thay vì màn hình trắng.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("08-help"), f"Hình {next_fig()}. Giao diện trang Trợ giúp")
    add_image(doc, img("09-terms"), f"Hình {next_fig()}. Giao diện trang Điều khoản sử dụng")
    add_image(doc, img("10-privacy"), f"Hình {next_fig()}. Giao diện trang Chính sách bảo mật")
    add_image(doc, img("11-not-found"), f"Hình {next_fig()}. Giao diện trang không tồn tại (404)")

    # ═════════════════════════════════════════════════════════════════════
    # PHẦN 2 — ĐĂNG NHẬP / ĐĂNG KÝ / HỒ SƠ
    # ═════════════════════════════════════════════════════════════════════
    doc.add_page_break()
    doc.add_heading("Giao diện đăng nhập, đăng ký và hồ sơ cá nhân", level=2)
    add_body(
        doc,
        "Tương tự bất kỳ hệ thống quản lý nào khác, người dùng phải đăng nhập vào "
        "hệ thống theo tài khoản đã được cấp. Giao diện đăng nhập gồm hai cột: "
        "bên trái là biểu mẫu nhập liệu, bên phải là hình ảnh giới thiệu các tính "
        "năng nổi bật của hệ thống. Cơ chế xác thực sử dụng JWT (Access Token + "
        "Refresh Token), trong đó Access Token mang danh sách quyền (authorities) "
        "để giao diện tự ẩn/hiện các chức năng theo phân quyền.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_body(
        doc,
        "Nếu đăng nhập thành công, hệ thống hiển thị thông báo “Chào mừng … quay "
        "lại!” và chuyển hướng về trang hồ sơ. Nếu tài khoản hoặc mật khẩu không "
        "đúng, hệ thống hiển thị thông báo lỗi tương ứng do backend trả về. Các "
        "thông báo thành công và lỗi đều có cùng một kiểu hiển thị.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("12-login"), f"Hình {next_fig()}. Giao diện chức năng Đăng nhập")
    add_image(doc, img("13-register"), f"Hình {next_fig()}. Giao diện chức năng Đăng ký tài khoản mới")
    add_image(doc, img("60-profile"), f"Hình {next_fig()}. Giao diện hồ sơ cá nhân của người dùng")

    # ═════════════════════════════════════════════════════════════════════
    # PHẦN 3 — ADMIN PANEL
    # ═════════════════════════════════════════════════════════════════════
    doc.add_page_break()
    doc.add_heading("Giao diện quản trị (Admin Panel)", level=2)
    add_body(
        doc,
        "Khu vực quản trị nằm trên đường dẫn /admin, dùng bố cục riêng: thanh "
        "điều hướng dọc cố định bên trái (240px) chứa các nhóm nghiệp vụ dạng "
        "accordion, thanh trên cùng chứa ô tìm kiếm toàn hệ thống, nút quay về "
        "trang khách hàng, trung tâm thông báo và thông tin tài khoản. Giao diện "
        "tự ẩn các mục menu mà người dùng không có quyền truy cập, dựa trên danh "
        "sách authority trong Access Token — cùng nguồn dữ liệu mà backend dùng "
        "để kiểm tra quyền, nhờ đó không xảy ra tình trạng hiển thị menu nhưng "
        "gọi API bị từ chối 403.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Dashboard tổng quan", level=3)
    add_body(
        doc,
        "Dashboard là trung tâm điều khiển của toàn bộ xưởng, cung cấp số liệu "
        "tổng quan về hoạt động: số lịch hẹn trong ngày, số phiếu sửa chữa đang "
        "xử lý, doanh thu tháng và tình trạng tồn kho phụ tùng. Khu vực giữa trang "
        "hiển thị biểu đồ doanh thu theo ngày bắt đầu và kết thúc.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("20-admin-dashboard"), f"Hình {next_fig()}. Giao diện Dashboard của quản trị viên")
    for i in (1, 2):
        add_image(
            doc,
            img(f"51-full-admin-dashboard-part{i}"),
            f"Hình {next_fig()}. Toàn cảnh trang Dashboard quản trị (phần {i}/2)",
            max_w=Cm(15.0),
        )
    add_image(doc, img("77-admin-sidebar-folders-open"), f"Hình {next_fig()}. Giao diện thanh điều hướng Admin Panel với các nhóm nghiệp vụ")
    add_image(doc, img("78-admin-notification-panel"), f"Hình {next_fig()}. Trung tâm thông báo trong Admin Panel")
    add_image(doc, img("87-admin-account-menu"), f"Hình {next_fig()}. Khu vực tài khoản của quản trị viên trong Admin Panel")

    doc.add_heading("Quản lý dịch vụ và danh mục", level=3)
    add_body(
        doc,
        "Cho phép quản trị viên khai báo danh mục dịch vụ (nhóm dịch vụ), định "
        "giá, thời gian thực hiện và danh sách phụ tùng (BOM — Bill of Materials) "
        "đi kèm cho từng dịch vụ. BOM quyết định những phụ tùng nào bị trừ kho "
        "khi thực hiện phiếu sửa chữa.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("21-admin-services"), f"Hình {next_fig()}. Giao diện quản lý dịch vụ")
    add_image(doc, img("22-admin-categories"), f"Hình {next_fig()}. Giao diện quản lý nhóm danh mục dịch vụ")

    doc.add_heading("Quản lý kho và phụ tùng", level=3)
    add_body(
        doc,
        "Khu vực quản lý kho gồm bốn màn hình liên kết thành một dòng chảy "
        "nghiệp vụ: Nhà cung cấp → Đơn nhập hàng → Sổ kho (giao dịch tồn kho) → "
        "Phụ tùng. Mỗi màn hình hỗ trợ tìm kiếm, lọc và phân trang; các thao tác "
        "tăng/giảm tồn kho đều được ghi nhận vào sổ kho để đối chiếu.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("23-admin-parts"), f"Hình {next_fig()}. Giao diện quản lý phụ tùng")
    add_image(doc, img("24-admin-suppliers"), f"Hình {next_fig()}. Giao diện quản lý nhà cung cấp")
    add_image(doc, img("25-admin-purchase-orders"), f"Hình {next_fig()}. Giao diện quản lý đơn nhập hàng")
    add_image(doc, img("26-admin-inventory-transactions"), f"Hình {next_fig()}. Giao diện sổ kho — giao dịch tồn kho")

    doc.add_heading("Quản lý vận hành xưởng", level=3)
    add_body(
        doc,
        "Lịch hẹn xưởng là màn hình trung tâm của vận hành: hiển thị lịch hẹn theo "
        "trạng thái (Chờ xác nhận, Đã xác nhận, Đang thực hiện, Hoàn thành, Đã hủy) "
        "và nguồn đặt (Online, Tại quầy), cho phép tiếp nhận xe, chuyển trạng thái "
        "và huỷ lịch hẹn kèm popup xác nhận.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("27-admin-bookings"), f"Hình {next_fig()}. Giao diện quản lý lịch hẹn xưởng")
    for i in (1, 2, 3):
        add_image(
            doc,
            img(f"52-full-admin-bookings-part{i}"),
            f"Hình {next_fig()}. Toàn cảnh danh sách lịch hẹn xưởng (phần {i}/3)",
            max_w=Cm(15.0),
        )
    add_image(doc, img("70-admin-create-booking-modal"), f"Hình {next_fig()}. Giao diện tiếp nhận xe — thêm mới lịch hẹn xưởng")
    add_body(
        doc,
        "Phiếu sửa chữa là hồ sơ theo dõi toàn bộ quá trình sửa chữa của một "
        "phương tiện: hạng mục sửa chữa, phụ tùng đã cấp, báo giá được khách "
        "duyệt, tiến trình thi công và chi phí thực tế. Kỹ thuật viên chỉ thấy "
        "các hạng mục được phân công cho mình tại màn hình “Việc của tôi”.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("28-admin-work-orders"), f"Hình {next_fig()}. Giao diện quản lý phiếu sửa chữa")
    for i in (1, 2):
        add_image(
            doc,
            img(f"53-full-admin-work-orders-part{i}"),
            f"Hình {next_fig()}. Toàn cảnh danh sách phiếu sửa chữa (phần {i}/2)",
            max_w=Cm(15.0),
        )
    add_image(doc, img("71-admin-create-work-order-modal"), f"Hình {next_fig()}. Giao diện tạo mới phiếu sửa chữa")
    add_image(doc, img("72-admin-work-order-detail"), f"Hình {next_fig()}. Giao diện chi tiết phiếu sửa chữa")
    add_image(doc, img("29-admin-work-orders-mine"), f"Hình {next_fig()}. Giao diện “Việc của tôi” dành cho kỹ thuật viên")
    add_image(doc, img("30-admin-reviews"), f"Hình {next_fig()}. Giao diện quản lý đánh giá sửa chữa")
    add_image(doc, img("31-admin-schedule"), f"Hình {next_fig()}. Giao diện lịch trình xưởng")

    doc.add_heading("Quản lý nhân sự", level=3)
    add_body(
        doc,
        "Màn hình quản lý kỹ thuật viên hiển thị thông tin nhân viên, chuyên môn "
        "và lịch làm việc. Màn hình ca làm việc định nghĩa các ca (Sáng, Chiều, "
        "Tối) và phân công ca cho kỹ thuật viên; màn hình lịch trình xưởng hiển "
        "thị bảng xếp ca theo tuần để quản lý nhân sự theo thời gian thực.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("32-admin-staff"), f"Hình {next_fig()}. Giao diện quản lý kỹ thuật viên")
    add_image(doc, img("33-admin-work-shifts"), f"Hình {next_fig()}. Giao diện quản lý ca làm việc")

    doc.add_heading("Hóa đơn và thanh toán", level=3)
    add_body(
        doc,
        "Quản lý hóa đơn cho phép theo dõi doanh thu theo từng hóa đơn, trạng "
        "thái thanh toán (Chưa thanh toán, Đã thanh toán, Đã hoàn tiền) và thực "
        "hiện thao tác hoàn tiền khi khách hàng hủy dịch vụ.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("34-admin-invoices"), f"Hình {next_fig()}. Giao diện quản lý hóa đơn")

    doc.add_heading("Quản lý hồ sơ xe và khách hàng", level=3)
    add_body(
        doc,
        "Màn hình này quản lý song song ba loại dữ liệu: hồ sơ khách hàng, "
        "phương tiện thuộc sở hữu của khách hàng và lịch sử bảo dưỡng. Ba tab "
        "được tổ chức trong cùng một không gian làm việc để quản lý viên tra "
        "cứu nhanh lịch sử sửa chữa của một biển số xe.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("35-admin-vehicles"), f"Hình {next_fig()}. Giao diện quản lý hồ sơ xe và khách hàng")
    add_image(doc, img("75-admin-vehicles-customers-tab"), f"Hình {next_fig()}. Giao diện quản lý hồ sơ khách hàng")
    add_image(doc, img("73-admin-add-customer-modal"), f"Hình {next_fig()}. Giao diện thêm mới hồ sơ khách hàng")
    add_image(doc, img("74-admin-add-vehicle-modal"), f"Hình {next_fig()}. Giao diện thêm mới phương tiện")

    doc.add_heading("Quản lý người dùng, vai trò và phân quyền", level=3)
    add_body(
        doc,
        "Chức năng phân quyền cho phép Quản trị viên thiết lập giới hạn truy cập "
        "cho từng tài khoản dựa trên vai trò (Role). Hệ thống đảm bảo nguyên tắc "
        "bảo mật: mỗi nhân sự chỉ được phép thao tác trên các chức năng và dữ liệu "
        "nằm trong phạm vi trách nhiệm của mình. Mô hình phân quyền gồm ba thực "
        "thể: Người dùng (User) — Vai trò (Role) — Quyền (Permission); mỗi vai trò "
        "gắn một tập quyền, mỗi quyền gắn với đúng một API phía backend. Nếu nhân "
        "viên đã có tài khoản, Quản trị viên có thể kích hoạt/khoá hoặc sửa thông "
        "tin tài khoản.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("36-admin-users"), f"Hình {next_fig()}. Giao diện quản lý tài khoản của quản trị viên")
    add_image(doc, img("85-admin-assign-role-modal"), f"Hình {next_fig()}. Giao diện gán vai trò cho tài khoản")
    add_image(doc, img("76-admin-confirm-modal"), f"Hình {next_fig()}. Popup yêu cầu xác nhận trước khi xoá tài khoản")
    add_image(doc, img("37-admin-roles"), f"Hình {next_fig()}. Giao diện quản lý vai trò")
    add_image(doc, img("86-admin-role-edit-modal"), f"Hình {next_fig()}. Giao diện chỉnh sửa quyền hạn của một vai trò")
    add_image(doc, img("38-admin-permissions"), f"Hình {next_fig()}. Giao diện quản lý quyền hạn")

    doc.add_heading("Quản lý tin tức và thông báo", level=3)
    add_body(
        doc,
        "Quản trị viên có thể đăng bài viết tin tức, phân loại theo danh mục và "
        "quản lý các mẫu thông báo (template) dùng để gửi thông báo tự động tới "
        "khách hàng qua email hoặc thông báo trong hệ thống.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("40-admin-news"), f"Hình {next_fig()}. Giao diện quản lý bài viết tin tức")
    add_image(doc, img("41-admin-news-categories"), f"Hình {next_fig()}. Giao diện quản lý danh mục bài viết")
    add_image(doc, img("39-admin-notification-templates"), f"Hình {next_fig()}. Giao diện quản lý template thông báo")

    doc.add_heading("Báo cáo và thống kê", level=3)
    add_body(
        doc,
        "Màn hình báo cáo tổng hợp doanh thu theo dịch vụ, theo khách hàng và "
        "theo khoảng thời gian, kèm biểu đồ trực quan phục vụ việc ra quyết "
        "định kinh doanh của xưởng.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_image(doc, img("42-admin-reports"), f"Hình {next_fig()}. Giao diện báo cáo và thống kê")

    # ═════════════════════════════════════════════════════════════════════
    # PHẦN 4 — ĐẶC TẢ THIẾT KẾ GIAO DIỆN
    # ═════════════════════════════════════════════════════════════════════
    doc.add_page_break()
    doc.add_heading("Đặc tả thiết kế giao diện", level=2)

    doc.add_heading("Công nghệ và kiến trúc giao diện", level=3)
    add_body(
        doc,
        "Toàn bộ giao diện được xây dựng bằng ReactJS 18 với TypeScript, định "
        "tạo bằng Vite. TailwindCSS 3.4 cung cấp hệ thống utility class phục vụ "
        "thiết kế responsive. React Router v6 điều hướng giữa các màn hình, "
        "Axios làm HTTP client kết hợp interceptor tự động gia hạn Access Token. "
        "Các thành phần dùng chung (Button, Input, Card, Table, Modal, Badge, "
        "Toast, NotificationBell, RichTextEditor…) được tách riêng trong thư mục "
        "components để tái sử dụng và đảm bảo tính nhất quán thị giác.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )
    add_body(
        doc,
        "Kiến trúc thư mục giao diện chia theo mô-đun nghiệp vụ: modules/auth "
        "(đăng nhập, hồ sơ), modules/commerce (dịch vụ, đặt lịch), modules/ai "
        "(AI), modules/news (tin tức), modules/review (đánh giá), modules/search, "
        "modules/content (trang tĩnh), modules/admin (toàn bộ chức năng quản "
        "trị), cùng các thư mục api, components, hooks, data, config và utils. "
        "Cấu trúc này cho phép mở rộng thêm mô-đun mới mà không ảnh hưởng đến "
        "các phần đang hoạt động.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Hệ thống màu sắc và typography", level=3)
    add_body(
        doc,
        "Bảng màu được định nghĩa tập trung trong file cấu hình Tailwind, gồm màu "
        "chủ đạo (primary) dùng cho các hành động chính và liên kết, nền mềm "
        "(bgsoft) cho vùng nền phân tách, và bảng màu thang xám cho văn bản "
        "chính / phụ. Font chữ tiếng Việt có dấu đầy đủ, bo góc mềm mại tạo cảm "
        "giác thân thiện nhưng vẫn chuyên nghiệp.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Cơ chế phân quyền hiển thị trên giao diện", level=3)
    add_body(
        doc,
        "Giao diện không phải lớp bảo vệ bảo mật — backend vẫn là nơi thực thi "
        "thực sự các kiểm tra quyền. Tuy nhiên để trải nghiệm người dùng tốt, "
        "giao diện chủ động ẩn các chức năng mà người dùng không được phép sử "
        "dụng. Nguồn dữ liệu là claim authorities trong Access Token (JWT) — cùng "
        "nguồn với nơi backend kiểm tra @PreAuthorize — nên hiển thị luôn khớp với "
        "quyền thực tế, không xảy ra tình trạng người dùng bấm nút rồi mới nhận "
        "lỗi 403. Danh sách quyền theo từng màn hình được khai báo tập trung tại "
        "file cấu hình adminAccess.ts.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Trạng thái thông báo và phản hồi", level=3)
    add_body(
        doc,
        "Hệ thống sử dụng thông báo dạng Toast (thành công, lỗi, cảnh báo, thông "
        "tin) đặt ở góc trên bên phải, tự động biến mất sau vài giây. Trung tâm "
        "thông báo trên thanh điều hướng nhận dữ liệu thời gian thực qua kênh "
        "SSE (Server-Sent Events); số thông báo chưa đọc hiển thị trên biểu tượng "
        "chuông và giảm đi khi người dùng đọc. Các thao tác xoá dữ liệu đều yêu "
        "cầu xác nhận bằng popup để tránh thao tác nhầm.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Khả năng đáp ứng (responsive)", level=3)
    add_body(
        doc,
        "Toàn bộ màn hình được thiết kế responsive với các mốc ngưỡng của "
        "TailwindCSS. Trên máy tính, Admin Panel hiển thị thanh điều hướng dọc "
        "cố định; trên máy tính bảng và điện thoại, thanh này thu gọn thành nút "
        "menu trượt (drawer). Bảng dữ liệu chuyển sang dạng thẻ xếp dọc để vẫn "
        "đọc được trên màn hình hẹp.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.add_heading("Tổng hợp", level=2)
    add_body(
        doc,
        "Giao diện hệ thống AutoCare được xây dựng đầy đủ, thống nhất và hiện đại, "
        "bao gồm 35 màn hình thuộc hai khu vực chính: storefront dành cho khách "
        "hàng và Admin Panel dành cho đội ngũ vận hành xưởng. Toàn bộ ảnh trình "
        "bày là ảnh chụp màn hình thực tế từ hệ thống đang chạy, phản ánh đúng "
        "giao diện mà người dùng cuối và quản trị viên sẽ gặp khi sử dụng sản "
        "phẩm. Giao diện được thiết kế có tính đáp ứng, hỗ trợ thiết bị di động, "
        "và tích hợp chặt chẽ với cơ chế phân quyền phía backend, bảo đảm mỗi "
        "người dùng chỉ thấy và chỉ thao tác được trên phần chức năng thuộc "
        "phạm vi trách nhiệm của mình.",
        align=WD_ALIGN_PARAGRAPH.JUSTIFY,
    )

    doc.save(OUT)
    print(f"OK -> {OUT}  ({fig} hình)")


if __name__ == "__main__":
    build()
