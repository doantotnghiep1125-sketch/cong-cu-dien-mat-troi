"""Mục 3.1: bóc tách hóa đơn tiền điện EVN (bảng kê chi tiết).

OCR hay làm rụng dấu tiếng Việt ("Thấp điểm" -> "Thp đim") nên nhãn được so khớp gần đúng.
Con số chỉ được tin khi phép tính khớp: (chỉ số mới - chỉ số cũ) × hệ số nhân = kWh.
Cố ý KHÔNG lấy tên, địa chỉ, số điện thoại, mã khách hàng.
"""
import re
from datetime import date, datetime
from difflib import SequenceMatcher

from .doc_van_ban import bo_dau, doc_file, van_ban

NHAN = {"BT": "binhthuong", "CD": "caodiem", "TD": "thapdiem", "KT": "toanthoigian",
        "VC": "vocong", "PK": "phankhang"}
TEN = {"BT": "Bình thường", "CD": "Cao điểm", "TD": "Thấp điểm", "KT": "Toàn thời gian"}
KHUNG = ("BT", "CD", "TD", "KT")


def so_vn(s):
    """'1.633.764' -> 1633764; '1.234,5' -> 1234.5; '12.5' -> 12.5"""
    s = s.strip().rstrip(".,")
    if "," in s:
        return float(s.replace(".", "").replace(",", ".")) if s.count(",") == 1 else float(s.replace(",", ""))
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")
    return float(s)


def _nhan(chu):
    """Khung giờ giống nhất với ô chữ, hoặc None."""
    s = re.sub(r"[^a-z]", "", bo_dau(chu))
    diem = {}
    for k, mau in NHAN.items():
        n = len(mau)
        cua_so = [s[i:i + d] for d in range(n - 3, n + 2) for i in range(max(1, len(s) - d + 1))]
        diem[k] = max((SequenceMatcher(None, c, mau).ratio() for c in cua_so if len(c) >= n - 3), default=0)
    k = max(diem, key=diem.get)
    return k if diem[k] >= 0.8 else None


def _cac_so(o_sau_nhan):
    so = []
    for o in o_sau_nhan:
        if not re.fullmatch(r"[\d.,\s]+", o.chu):
            break
        so += [so_vn(t) for t in o.chu.split() if re.search(r"\d", t)]
    return so


def _gan(a, b, tuong_doi=0.002):
    return abs(a - b) <= max(1.0, tuong_doi * abs(b))


def _phan_loai(so):
    """Nhận ra dòng công tơ hay dòng tiền nhờ phép tính, không phụ thuộc vị trí cột."""
    for i in range(len(so) - 3):
        a, b, c, d = so[i:i + 4]
        if d > 0 and a > 0 and _gan(a * abs(b - c), d):
            return "cong_to", {"he_so_nhan": a, "moi": max(b, c), "cu": min(b, c), "kwh": d}
    for i in range(len(so) - 2):
        a, b, c = so[i:i + 3]
        if c > 0 and 500 < a < 10000 and _gan(a * b, c):
            return "tien", {"don_gia": a, "kwh": b, "thanh_tien": c}
        if c > 0 and _gan(abs(a - b), c) and max(a, b) > c:
            return "cong_to", {"he_so_nhan": 1, "moi": max(a, b), "cu": min(a, b), "kwh": c}
    return ("loi", {"so": so}) if len(so) >= 3 else (None, None)


def _ngay(s):
    try:
        return datetime.strptime(re.sub(r"[-.]", "/", s), "%d/%m/%Y").date()
    except ValueError:
        return None


def phan_tich(dong):
    """Từ các dòng chữ, trả về dict số liệu hóa đơn."""
    kq = {k: None for k in ("thang", "nam", "tu", "den", *KHUNG, "tong", "tien", *(f"gia_{k}" for k in KHUNG))}
    kq["loi_doc"], tien_kwh = [], {}
    tho = "\n".join(" ".join(o.chu for o in d) for d in dong)

    n = r"(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})"
    for m in re.finditer(n + r"[^\d]{1,25}" + n, tho):
        a, b = _ngay(m[1]), _ngay(m[2])
        if a and b and 0 < (b - a).days < 100:
            kq["tu"], kq["den"] = a, b
            break
    if m := re.search(r"th.{0,3}ng\s*(\d{1,2})\s*/\s*(20\d\d)", tho, re.I):
        kq["thang"], kq["nam"] = int(m[1]), int(m[2])
    elif kq["den"]:
        kq["thang"], kq["nam"] = kq["den"].month, kq["den"].year

    for d in dong:
        for i, o in enumerate(d):
            if m := re.fullmatch(r"t[^\s\d]{0,2}ng\s*:?\s*([\d.,]+)", bo_dau(o.chu).strip()):
                if kq["tong"] is None:
                    kq["tong"] = so_vn(m[1])
            k = _nhan(o.chu)
            if not k:
                continue
            so = _cac_so(d[i + 1:])
            if not so and (m := re.search(r"[a-zA-ZÀ-ỹ)]\s*((?:[\d.,]+\s*){3,})$", o.chu)):
                so = [so_vn(t) for t in m[1].split()]
            loai, x = _phan_loai(so)
            if k in ("VC", "PK") or loai is None:
                continue
            if loai == "cong_to":            # nhiều công tơ, hoặc thay công tơ giữa kỳ: cộng dồn
                kq[k] = (kq[k] or 0) + x["kwh"]
            elif loai == "tien":
                kq[f"gia_{k}"] = x["don_gia"]
                tien_kwh[k] = tien_kwh.get(k, 0) + x["kwh"]
            else:
                kq["loi_doc"].append(f"{TEN[k]}: các số {', '.join(f'{v:g}' for v in x['so'])} không khớp phép tính")
            break
    for k, v in tien_kwh.items():
        if kq[k] is None:
            kq[k] = v
        elif not _gan(kq[k], v):
            kq["loi_doc"].append(f"{TEN[k]}: kWh công tơ {kq[k]:g} khác kWh tính tiền {v:g}")

    tien = [so_vn(x) for x in re.findall(r"(\d{1,3}(?:\.\d{3})+)\s*(?:đ|d|VN)", tho)]
    kq["tien"] = max(tien) if tien else None
    return kq


def kiem_tra(h):
    """Danh sách vấn đề còn lại; rỗng nghĩa là đạt. Dùng lại được sau khi người dùng sửa tay."""
    co = lambda k: h.get(k) is not None and h[k] == h[k]
    loi = []
    if not (co("thang") and co("nam")):
        loi.append("Thiếu tháng hoặc năm")
    if co("tu") and co("den"):
        ngay = (h["den"] - h["tu"]).days + 1
        if not 8 <= ngay <= 35:         # khách hàng lớn có thể bị ghi 2-3 kỳ mỗi tháng
            loi.append(f"Kỳ hóa đơn dài {ngay} ngày")
    else:
        loi.append("Thiếu ngày đầu hoặc cuối kỳ")
    khung = [k for k in ("BT", "CD", "TD") if co(k)]
    if 0 < len(khung) < 3:
        loi.append("Thiếu khung giờ " + ", ".join(TEN[k] for k in ("BT", "CD", "TD") if not co(k)))
    tong = tong_kwh(h)
    if not tong:
        loi.append("Không có kWh")
    elif co("tong") and not _gan(tong, h["tong"]):
        loi.append(f"Cộng các khung được {tong:g} kWh, hóa đơn ghi tổng {h['tong']:g}")
    if tong and co("tien") and not 1000 <= h["tien"] / tong <= 7000:
        loi.append(f"Đơn giá bình quân {h['tien'] / tong:,.0f} đ/kWh bất thường")
    return loi


def tong_kwh(h):
    so = lambda k: h[k] if h.get(k) is not None and h[k] == h[k] else 0
    return sum(so(k) for k in ("BT", "CD", "TD")) or so("KT") or so("tong")


def boc_tach(du_lieu: bytes, ten: str):
    dong, cach = doc_file(du_lieu, ten)
    return {"file": ten, "cach_doc": cach, **phan_tich(dong), "van_ban": van_ban(dong)}
