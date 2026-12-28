"""Yêu cầu khảo sát do khách tự điền ở trang khao-sat.html.

Mỗi yêu cầu được lưu trong thư mục khao-sat/<mã>/ của máy chủ: yeu-cau.json, các ảnh và file (PDF hóa đơn, số đo thô) khách gửi.
Nhân viên xem danh sách và mở từng yêu cầu trong công cụ nội bộ (tab 1). Máy chủ công khai cần khóa quản trị
(biến môi trường KHOA_QUAN_TRI) mới xem được, vì đây là thông tin cá nhân của khách.
"""
import base64
import io
import json
import re
import secrets
import shutil
import threading
import zipfile
from datetime import datetime
from pathlib import Path

THU_MUC = Path(__file__).resolve().parent.parent / "khao-sat"
TOI_DA_YEU_CAU = 5000
TOI_DA_ANH, TOI_DA_ANH_BYTE = 16, 4 * 1024 * 1024          # 12 hóa đơn và 4 ảnh mái
TOI_DA_TEP, TOI_DA_TEP_BYTE = 13, 15 * 1024 * 1024         # hóa đơn PDF và một file số đo
TOI_DA_GIAI_NEN = 300 * 1024 * 1024                        # file .xlsx là file nén: chặn file bung ra quá lớn
DUOI_TEP = {"hoa_don": ("pdf",), "do_tho": ("xlsx", "xlsm", "csv", "txt")}
KHOA = threading.Lock()
LOAI_CT = {"nha_o": "Nhà ở", "kinh_doanh": "Kinh doanh, cửa hàng", "san_xuat": "Nhà xưởng sản xuất", "cong_cong": "Trường học, bệnh viện, cơ quan"}
LOAI_MAI = {"ton": "Mái tôn", "be_tong": "Mái bê tông", "ngoi": "Mái ngói", "khac": "Khác"}
NHU_CAU = {"luoi": "Giảm tiền điện", "luu_tru": "Có điện khi mất điện (pin lưu trữ)", "chua_ro": "Chưa rõ, cần tư vấn"}
GIO_DUNG = {"ngay": "Ban ngày nhiều", "deu": "Đều cả ngày", "toi": "Buổi tối nhiều"}
NHAN_QUA = {"email": "Email", "zalo": "Zalo", "goi": "Gọi điện"}


def _chu(x, dai=200):
    return re.sub(r"[\x00-\x1f\x7f]", " ", str(x or "")).strip()[:dai]


def _so(x, tu, den):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if tu <= v <= den else None


def _chon(x, ds):
    return x if x in ds else None


def _dung_loai(b, duoi):
    """Nội dung file đúng với đuôi file, và file Excel không bung ra quá lớn."""
    if duoi == "pdf":
        return b[:1024].lstrip().startswith(b"%PDF")
    if duoi in ("csv", "txt"):
        return b"\0" not in b[:4096] or b[:2] in (b"\xff\xfe", b"\xfe\xff")
    try:
        with zipfile.ZipFile(io.BytesIO(b)) as z:
            return "[Content_Types].xml" in z.namelist() and sum(i.file_size for i in z.infolist()) <= TOI_DA_GIAI_NEN
    except zipfile.BadZipFile:
        return False


def _tep(y):
    """File khách gửi kèm: danh sách (tên lưu trên máy chủ, tên gốc, bytes). Tên lưu do máy chủ đặt, không theo tên khách gửi."""
    ra = []
    for a in y["tep"][:TOI_DA_TEP] if isinstance(y.get("tep"), list) else []:
        if not isinstance(a, dict) or a.get("loai") not in DUOI_TEP:
            continue
        goc = _chu(a.get("ten"), 120)
        duoi = goc.rpartition(".")[2].lower()
        m = re.fullmatch(r"data:application/octet-stream;base64,([A-Za-z0-9+/=]+)", str(a.get("du_lieu") or ""))
        if not m or duoi not in DUOI_TEP[a["loai"]] or len(m.group(1)) > TOI_DA_TEP_BYTE * 4 / 3 + 4:
            continue
        b = base64.b64decode(m.group(1))
        if _dung_loai(b, duoi):
            ra.append((f"{len(ra) + 1}_{a['loai']}.{duoi}", goc, b))
    return ra


def kiem_tra(y):
    """Lọc và kiểm tra dữ liệu khách gửi; trả về (bản sạch, danh sách ảnh (tên, bytes), danh sách file (tên, tên gốc, bytes)).

    Về điện năng, khách chỉ cần gửi một trong ba: tiền điện (hoặc kWh), hóa đơn, file số đo thô.
    """
    if not isinstance(y, dict):
        raise ValueError("Dữ liệu không hợp lệ.")
    lh, ct, d = (y.get(k) if isinstance(y.get(k), dict) else {} for k in ("lien_he", "cong_trinh", "dien"))
    ten, sdt, email = _chu(lh.get("ten"), 80), re.sub(r"[^\d+]", "", _chu(lh.get("sdt"), 30)), _chu(lh.get("email"), 120)
    if not ten:
        raise ValueError("Vui lòng nhập họ tên.")
    if not re.fullmatch(r"\+?\d{9,13}", sdt):
        raise ValueError("Số điện thoại chưa đúng. Vui lòng kiểm tra lại.")
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("Email chưa đúng. Vui lòng kiểm tra lại hoặc để trống.")
    if not y.get("dong_y"):
        raise ValueError("Vui lòng đồng ý cho chúng tôi dùng thông tin để khảo sát và liên hệ.")
    toa = ct.get("toa_do") if isinstance(ct.get("toa_do"), dict) else {}
    vi, kinh = _so(toa.get("vi"), -85, 85), _so(toa.get("kinh"), -180, 180)
    mai = []
    if isinstance(ct.get("mai_ll"), list):
        for p in ct["mai_ll"][:40]:
            if isinstance(p, list) and len(p) == 2 and _so(p[0], -85, 85) is not None and _so(p[1], -180, 180) is not None:
                mai.append([round(float(p[0]), 7), round(float(p[1]), 7)])
    tien, kwh = _so(d.get("tien"), 0, 1e11), _so(d.get("kwh"), 0, 1e8)
    sach = {
        "lien_he": {"ten": ten, "sdt": sdt, "email": email, "zalo": bool(lh.get("zalo")), "nhan_qua": _chon(lh.get("nhan_qua"), NHAN_QUA) or "goi"},
        "cong_trinh": {"loai": _chon(ct.get("loai"), LOAI_CT) or "nha_o", "dia_chi": _chu(ct.get("dia_chi"), 250),
                       "toa_do": {"vi": vi, "kinh": kinh} if vi is not None and kinh is not None else None, "zoom": _so(ct.get("zoom"), 1, 22),
                       "mai_ll": mai if len(mai) >= 3 else [], "mai_m2": _so(ct.get("mai_m2"), 0, 1e6), "loai_mai": _chon(ct.get("loai_mai"), LOAI_MAI) or "khac"},
        "dien": {"tien": tien, "kwh": kwh, "gio_dung": _chon(d.get("gio_dung"), GIO_DUNG) or "deu"},
        "nhu_cau": _chon(y.get("nhu_cau"), NHU_CAU) or "chua_ro",
        "ghi_chu": _chu(y.get("ghi_chu"), 1000),
    }
    anh = []
    for i, a in enumerate((y.get("anh") or [])[:TOI_DA_ANH] if isinstance(y.get("anh"), list) else []):
        if not isinstance(a, dict):
            continue
        m = re.fullmatch(r"data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)", str(a.get("du_lieu") or ""))
        if not m:
            continue
        b = base64.b64decode(m.group(2))
        if len(b) > TOI_DA_ANH_BYTE or not (b[:3] == b"\xff\xd8\xff" or b[:8] == b"\x89PNG\r\n\x1a\n"):
            continue
        loai = "hoa_don" if a.get("loai") == "hoa_don" else "mai"
        anh.append((f"{i + 1}_{loai}.{'jpg' if m.group(1) == 'jpeg' else 'png'}", b))
    tep = _tep(y)
    if not (tien or kwh or tep or any("hoa_don" in t for t, _ in anh)):
        raise ValueError("Vui lòng nhập tiền điện, hoặc gửi hóa đơn, hoặc gửi file số đo điện.")
    return sach, anh, tep


def luu(y, thu_muc=None):
    """Lưu một yêu cầu; trả về mã yêu cầu để khách ghi nhớ."""
    sach, anh, tep = kiem_tra(y)
    goc = Path(thu_muc or THU_MUC)
    with KHOA:
        goc.mkdir(parents=True, exist_ok=True)
        if sum(1 for _ in goc.iterdir()) >= TOI_DA_YEU_CAU:
            raise ValueError("Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng gọi điện cho chúng tôi.")
        bay_gio = datetime.now()
        ma = bay_gio.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(3)
        d = goc / ma
        d.mkdir()
        for ten, b in anh + [(t, b) for t, _, b in tep]:
            (d / ten).write_bytes(b)
        sach |= {"ma": ma, "luc": bay_gio.isoformat(timespec="seconds"), "anh": [t for t, _ in anh], "tep": [{"ten": t, "goc": g} for t, g, _ in tep], "trang_thai": "moi"}
        (d / "yeu-cau.json").write_text(json.dumps(sach, ensure_ascii=False, indent=1), "utf-8")
    return {"ma": ma}


def _hop_le(ma):
    return isinstance(ma, str) and re.fullmatch(r"\d{8}-\d{6}-[0-9a-f]{6}", ma)


def danh_sach(thu_muc=None):
    goc, ra = Path(thu_muc or THU_MUC), []
    if not goc.exists():
        return {"ds": []}
    for d in sorted(goc.iterdir(), reverse=True)[:500]:
        f = d / "yeu-cau.json"
        if not _hop_le(d.name) or not f.is_file():
            continue
        try:
            y = json.loads(f.read_text("utf-8"))
        except (OSError, ValueError):
            continue
        ten = y.get("anh", []) + [t["ten"] for t in y.get("tep", [])]
        ra.append({"ma": y["ma"], "luc": y.get("luc"), "ten": y["lien_he"]["ten"], "sdt": y["lien_he"]["sdt"], "dia_chi": y["cong_trinh"]["dia_chi"],
                   "loai": LOAI_CT.get(y["cong_trinh"]["loai"], ""), "tien": y["dien"]["tien"], "kwh": y["dien"]["kwh"], "hoa_don": sum("hoa_don" in t for t in ten), "do_tho": sum("do_tho" in t for t in ten),
                   "trang_thai": y.get("trang_thai", "moi")})
    return {"ds": ra}


def doc(ma, thu_muc=None):
    """Một yêu cầu, kèm ảnh và file dạng data URL để trang nạp thẳng vào tab 1."""
    if not _hop_le(ma):
        raise ValueError("Mã yêu cầu không hợp lệ.")
    d = Path(thu_muc or THU_MUC) / ma
    f = d / "yeu-cau.json"
    if not f.is_file():
        raise ValueError("Không tìm thấy yêu cầu này.")
    y = json.loads(f.read_text("utf-8"))
    y["anh_du_lieu"] = []
    for ten in y.get("anh", []):
        p = d / ten
        if re.fullmatch(r"\d+_(hoa_don|mai)\.(jpg|png)", ten) and p.is_file():
            kieu = "jpeg" if ten.endswith("jpg") else "png"
            y["anh_du_lieu"].append({"ten": ten, "du_lieu": f"data:image/{kieu};base64," + base64.b64encode(p.read_bytes()).decode()})
    y["tep_du_lieu"] = []
    for t in y.get("tep", []):
        p = d / t["ten"]
        if re.fullmatch(r"\d+_(hoa_don|do_tho)\.(pdf|xlsx|xlsm|csv|txt)", t["ten"]) and p.is_file():
            y["tep_du_lieu"].append({**t, "du_lieu": "data:application/octet-stream;base64," + base64.b64encode(p.read_bytes()).decode()})
    return y


def xoa(ma, thu_muc=None):
    """Xóa hẳn một yêu cầu cùng ảnh và file khách gửi."""
    if not _hop_le(ma):
        raise ValueError("Mã yêu cầu không hợp lệ.")
    d = Path(thu_muc or THU_MUC) / ma
    with KHOA:
        if not (d / "yeu-cau.json").is_file():
            raise ValueError("Không tìm thấy yêu cầu này.")
        shutil.rmtree(d)
    return {"ok": True}


def danh_dau(ma, trang_thai, thu_muc=None):
    """Đổi trạng thái: moi, dang_lam, da_gui."""
    if not _hop_le(ma) or trang_thai not in ("moi", "dang_lam", "da_gui"):
        raise ValueError("Dữ liệu không hợp lệ.")
    f = Path(thu_muc or THU_MUC) / ma / "yeu-cau.json"
    with KHOA:
        y = json.loads(f.read_text("utf-8"))
        y["trang_thai"] = trang_thai
        f.write_text(json.dumps(y, ensure_ascii=False, indent=1), "utf-8")
    return {"ok": True}
