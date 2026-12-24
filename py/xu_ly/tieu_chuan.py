"""Bộ tiêu chuẩn bố trí tấm pin trên mái: dân dụng và C&I (thương mại, công nghiệp).

Chỉ có số liệu và nguồn, không cần shapely, để giao diện đọc được ngay khi mở trang. Phần xếp tấm ở boc_tach/xep_mai.py.

Căn cứ (muc):
  pccc      hướng dẫn của Cục Cảnh sát PCCC và CNCH, công văn 2075/C07-P4 ngày 09/8/2022 (thay công văn 3288/C07-P4).
            Văn bản viết cho công trình thuộc diện thẩm duyệt PCCC; với nhà không thuộc diện này thì coi là khuyến nghị.
  quoc_te   Việt Nam chưa có con số riêng: tham khảo IFC mục 1204 (bản bang Minnesota, Minn. R. 7511.1204).
  du_an     hai số cố định của công cụ này: mép mái đến tấm pin 2 m, khe giữa hai tấm 2 cm.
  thong_le  thông lệ thi công, không có văn bản quy định: người thiết kế tự quyết.
"""

NGUON = {
    "c07": {"ten": "Công văn 2075/C07-P4 (Cục Cảnh sát PCCC và CNCH, 09/8/2022)", "link": "https://hethongphapluat.com/cong-van-2075-c07-p4-nam-2022-huong-dan-cong-tac-tham-duyet-thiet-ke-nghiem-thu-ve-phong-chay-chua-chay-do-cuc-canh-sat-phong-chay-chua-chay-va-cuu-nan-cuu-ho-ban-hanh.html"},
    "ifc": {"ten": "IFC mục 1204, bản bang Minnesota (Minn. R. 7511.1204)", "link": "https://www.law.cornell.edu/regulations/minnesota/Minn-R-7511-1204"},
    "tl": {"ten": "Thông lệ thi công", "link": ""},
    "da": {"ten": "Số cố định do người thiết kế đặt ra cho công cụ này", "link": ""},
}
LOAI = {"dan_dung": "Dân dụng", "ci": "C&I"}

# khóa: (tên, đơn vị, (dân dụng, mức, nguồn), (C&I, mức, nguồn))
THAM_SO = {
    "mep": ("Từ mép mái đến tấm pin", "m", (2, "du_an", "da"), (2, "du_an", "da")),
    "khe": ("Khe giữa hai tấm pin cạnh nhau", "m", (0.02, "du_an", "da"), (0.02, "du_an", "da")),
    "nhom": ("Kích thước tối đa mỗi nhóm tấm pin, mỗi chiều", "m", (40, "pccc", "c07"), (40, "pccc", "c07")),
    "khe_nhom": ("Khoảng cách giữa hai nhóm tấm pin", "m", (1.5, "pccc", "c07"), (1.5, "pccc", "c07")),
    "lan_can": ("Cách lan can, tường chắn mái", "m", (2.5, "pccc", "c07"), (2.5, "pccc", "c07")),
    "loi_ra": ("Cách lối ra mái, buồng thang, thang chữa cháy, cửa sập", "m", (3, "pccc", "c07"), (3, "pccc", "c07")),
    "noc": ("Cách nóc mái, mỗi bên (hai bên cộng lại đủ khoảng cách giữa hai nhóm)", "m", (0.75, "pccc", "c07"), (0.75, "pccc", "c07")),
    "loi_mang": ("Lối đi kỹ thuật chạy dọc mái, có máng DC", "m", (0.8, "thong_le", "tl"), (0.8, "thong_le", "tl")),
    "khe_dai": ("Lối nhỏ giữa hai dải tấm (kiểu xếp theo dải)", "m", (0.5, "thong_le", "tl"), (0.5, "thong_le", "tl")),
    "loi_doc": ("Lối đi từ diềm lên nóc trên mái dốc trên 9,5°", "m", (0.9, "quoc_te", "ifc"), (0, "thong_le", "tl")),
    "hut_khoi": ("Cách quạt hút khói, cửa thoát khói, thiết bị chữa cháy trên mái", "m", (1.2, "quoc_te", "ifc"), (1.2, "quoc_te", "ifc")),
    "gieng_troi": ("Cách giếng trời, tấm lấy sáng", "m", (0.5, "thong_le", "tl"), (1.2, "quoc_te", "ifc")),
    "thiet_bi": ("Cách bồn nước, cục nóng, quạt thông gió (chỗ đứng bảo trì)", "m", (0.6, "thong_le", "tl"), (0.9, "thong_le", "tl")),
    "khac": ("Cách ống khói, cột, vật cản khác", "m", (0.3, "thong_le", "tl"), (0.5, "thong_le", "tl")),
}
CANH = {"tu_do": "Mép mái, không lan can", "lan_can": "Có lan can, tường chắn mái", "noc": "Nóc mái", "noi": "Nối với phần mái khác"}
VAT_CAN = {"loi_ra": "Lối ra mái, tum thang, cửa sập", "hut_khoi": "Quạt hút khói, thiết bị PCCC", "gieng_troi": "Giếng trời, tấm lấy sáng",
           "thiet_bi": "Bồn nước, cục nóng, quạt thông gió", "khac": "Ống khói, cột, vật cản khác"}
VAT_LIEU = {"": "Chưa khai", "khong_chay": "Tôn thép, bê tông, ngói (không cháy)", "cach_nhiet": "Tôn có lớp cách nhiệt PU, EPS, xốp", "chay": "Vật liệu cháy được"}
PHONG = {"": "Chưa khai", "thuong": "Phòng ở, văn phòng, xưởng thường", "kho": "Kho chứa hàng", "ab": "Phòng hạng nguy hiểm cháy nổ A, B"}
XAC_NHAN = {
    "ngat": "Có thiết bị ngắt khẩn cấp ở cả inverter và tủ điện, kèm quy trình ngắt niêm yết",
    "so_do": "Có sơ đồ bố trí tấm pin và sơ đồ đấu nối đặt gần lối lên mái",
    "chen": "Chèn bịt chống cháy chỗ cáp xuyên vào nhà",
    "ket_cau": "Đã kiểm tra khả năng chịu tải của mái, cả khi có cháy",
    "binh": "Có bình chữa cháy ở phòng đặt inverter, tủ điện",
    "tham_duyet": "Đã hỏi cảnh sát PCCC địa phương về diện thẩm duyệt",
}

KIEU_XEP = {"dai": "Theo dải 2 tấm, có lối kỹ thuật (kiểu nhà xưởng)", "lien": "Liền khối (được nhiều tấm hơn)"}
CAP = 2                      # số cột tấm liền nhau trong một dải: tấm nào cũng sát một lối đi
TY_LE_NOC = 0.33             # tấm pin phủ quá 33% diện tích mái thì IFC đòi chừa mỗi bên nóc 36 in thay vì 18 in
NOC_LON = 0.91
DOC_IFC = 9.5                # độ (2:12): mái dốc hơn mức này mới cần lối đi từ diềm lên nóc


def danh_muc():
    """Cho giao diện: bảng số liệu, danh sách loại mép mái, loại vật cản."""
    return {"loai": LOAI, "nguon": NGUON, "canh": CANH, "vat_can": VAT_CAN, "vat_lieu": VAT_LIEU, "phong": PHONG, "xac_nhan": XAC_NHAN, "kieu_xep": KIEU_XEP,
            "tham_so": [dict(khoa=k, ten=t, dv=dv, **{loai: dict(gt=g, muc=m, nguon=n) for loai, (g, m, n) in (("dan_dung", dd), ("ci", ci))})
                        for k, (t, dv, dd, ci) in THAM_SO.items()]}


def goc_chuan(loai):
    """Giá trị gốc của bộ tiêu chuẩn."""
    i = 3 if loai == "ci" else 2
    return {k: v[i][0] for k, v in THAM_SO.items()}


def gia_tri(tc):
    """(loại, giá trị đang dùng sau khi người dùng sửa, tập khóa đã sửa)."""
    loai = "ci" if tc.get("loai") == "ci" else "dan_dung"
    g, sua = goc_chuan(loai), set()
    for k, v in (tc.get("sua") or {}).items():
        if k in g and isinstance(v, (int, float)) and 0 <= v <= 1000:
            if abs(v - g[k]) > 1e-9:
                sua.add(k)
            g[k] = float(v)
    g["nhom"] = max(g["nhom"], 1.0)
    return loai, g, sua
