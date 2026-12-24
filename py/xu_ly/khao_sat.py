"""Yêu cầu khảo sát do khách tự điền ở trang khao-sat.html.

Mỗi yêu cầu được lưu trong thư mục khao-sat/<mã>/ của máy chủ: yeu-cau.json và các ảnh khách gửi.
Nhân viên xem danh sách và mở từng yêu cầu trong công cụ nội bộ (tab 1). Máy chủ công khai cần khóa quản trị
(biến môi trường KHOA_QUAN_TRI) mới xem được, vì đây là thông tin cá nhân của khách.
"""
import base64
import json
import re
import secrets
import threading
from datetime import datetime
from pathlib import Path

THU_MUC = Path(__file__).resolve().parent.parent / "khao-sat"
TOI_DA_YEU_CAU = 5000
TOI_DA_ANH, TOI_DA_ANH_BYTE = 6, 4 * 1024 * 1024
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


def kiem_tra(y):
    """Lọc và kiểm tra dữ liệu khách gửi; trả về (bản sạch, danh sách ảnh (tên, bytes))."""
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
    if not tien and not kwh:
        raise ValueError("Vui lòng nhập tiền điện hoặc số điện (kWh) trung bình mỗi tháng.")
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
    return sach, anh


def luu(y, thu_muc=None):
    """Lưu một yêu cầu; trả về mã yêu cầu để khách ghi nhớ."""
    sach, anh = kiem_tra(y)
    goc = Path(thu_muc or THU_MUC)
    with KHOA:
        goc.mkdir(parents=True, exist_ok=True)
        if sum(1 for _ in goc.iterdir()) >= TOI_DA_YEU_CAU:
            raise ValueError("Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng gọi điện cho chúng tôi.")
        bay_gio = datetime.now()
        ma = bay_gio.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(3)
        d = goc / ma
        d.mkdir()
        for ten, b in anh:
            (d / ten).write_bytes(b)
        sach |= {"ma": ma, "luc": bay_gio.isoformat(timespec="seconds"), "anh": [t for t, _ in anh], "trang_thai": "moi"}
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
        ra.append({"ma": y["ma"], "luc": y.get("luc"), "ten": y["lien_he"]["ten"], "sdt": y["lien_he"]["sdt"], "dia_chi": y["cong_trinh"]["dia_chi"],
                   "loai": LOAI_CT.get(y["cong_trinh"]["loai"], ""), "tien": y["dien"]["tien"], "kwh": y["dien"]["kwh"], "trang_thai": y.get("trang_thai", "moi")})
    return {"ds": ra}


def doc(ma, thu_muc=None):
    """Một yêu cầu, kèm ảnh dạng data URL để nhân viên xem ngay trong trang."""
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
    return y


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
