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
    kq = {"file": ten, "cach_doc": cach, **phan_tich(dong), "van_ban": van_ban(dong)}
    if not tong_kwh(kq) and (b := bang_thang(dong)):     # không phải hóa đơn EVN mà là bảng điện năng từng tháng
        kq["bang"] = b
    return kq


# ---- Bảng điện năng 12 tháng (ảnh chụp bảng Excel, bảng tổng hợp), không phải hóa đơn EVN ----
THANG_CHU = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}
THANG_DU = {"january": 1, "february": 2, "march": 3, "april": 4, "june": 6, "july": 7, "august": 8, "september": 9,
            "october": 10, "november": 11, "december": 12, "sept": 9}
TONG_CHU = re.compile(r"^(annual|total|sum|tong|tongcong|canam|cong|year)", re.I)


def so_bang(s):
    """'44,300' và '44.300' đều là 44300 (dấu ngăn hàng nghìn); '1234,5' là 1234.5."""
    s = s.strip().rstrip(".,")
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", s):
        return float(re.sub(r"[.,]", "", s))
    return so_vn(s)


def _thang_chu(chu):
    """Tháng từ nhãn 'Jan', 'January', 'Tháng 1', 'T01', '1', '01/2021'. Trả về (tháng, năm hoặc None) hoặc None."""
    s = bo_dau(chu).strip().lower().replace(" ", "")
    if s[:3] in THANG_CHU and (len(s) <= 4 or s in THANG_DU or s == "may"):
        return THANG_CHU[s[:3]], None
    if s in THANG_DU:
        return THANG_DU[s], None
    if m := re.fullmatch(r"(?:thang|th|t)?\.?(\d{1,2})(?:[/.-](20\d\d))?", s):
        if 1 <= int(m[1]) <= 12:
            return int(m[1]), int(m[2]) if m[2] else None
    return None


def bang_thang(dong):
    """Tìm bảng tháng | (năm) | kWh. Trả về {'bang': [{thang, nam, kwh}], 'tong': số hoặc None, 'loi': [...]} hoặc None."""
    hang, tong, cho_tong = [], None, False
    for d in dong:
        o = [x.chu.strip() for x in d if x.chu.strip()]
        if not o:
            continue
        if any(TONG_CHU.match(re.sub(r"[^a-z]", "", bo_dau(t))) for t in o):
            so = [so_bang(t) for t in o if re.fullmatch(r"[\d.,]+", t) and re.search(r"\d", t)]
            if so:
                tong = so[-1]
            else:
                cho_tong = True
            continue
        if cho_tong and len(o) == 1 and re.fullmatch(r"[\d.,]+", o[0]):
            tong, cho_tong = so_bang(o[0]), False
            continue
        cho_tong = False
        thang = _thang_chu(o[0])
        nam = next((int(t) for t in o[1:] if re.fullmatch(r"(19|20)\d\d", t)), None)
        if thang and thang[1]:
            nam = thang[1]
        so = [so_bang(t) for t in o[1:] if re.fullmatch(r"[\d.,]+", t) and re.search(r"\d", t) and not re.fullmatch(r"(19|20)\d\d", t)]
        if not so:
            continue
        if thang is None and not (re.search(r"[a-zA-Z]", o[0]) or nam):
            continue                    # dòng không có nhãn tháng nào: bỏ
        hang.append([thang[0] if thang else None, nam, so[-1]])
    # nhãn tháng đọc sai (vd 'Jul' thành 'lnf'): suy ra từ tháng liền trước, liền sau
    for i, h in enumerate(hang):
        if h[0] is None:
            if i and hang[i - 1][0]:
                h[0] = hang[i - 1][0] % 12 + 1
            elif i + 1 < len(hang) and hang[i + 1][0]:
                h[0] = (hang[i + 1][0] - 2) % 12 + 1
    hang = [h for h in hang if h[0]]
    if len(hang) < 3:
        return None
    nam_chung = max({h[1] for h in hang if h[1]}, key=[h[1] for h in hang].count, default=None)
    loi = []
    if nam_chung is None:
        nam_chung = date.today().year - 1
        loi.append(f"Bảng không ghi năm, tạm lấy năm {nam_chung}; sửa lại nếu sai")
    bang, truoc = [], None
    for t, n, kwh in hang:
        n = n or (truoc[1] + (1 if t < truoc[0] else 0) if truoc else nam_chung)
        bang.append({"thang": t, "nam": n, "kwh": kwh})
        truoc = (t, n)
    cong = sum(b["kwh"] for b in bang)
    if tong is not None and not _gan(cong, tong):
        loi.append(f"Cộng {len(bang)} tháng được {cong:,.0f} kWh, bảng ghi tổng {tong:,.0f} kWh; hãy đối chiếu lại".replace(",", "."))
    return {"bang": bang, "tong": tong, "loi": loi}
