"""Tính toán cho các tab: công suất, tiền điện trước và sau khi lắp, bố trí tấm pin, chia dây (string)."""
import math
from datetime import date

import numpy as np

from . import chuan_hoa, du_lieu_tho, tai_8760
from . import tinh_cong_suat as T
class _NapKhiCan:
    """mai_nha cần shapely: chỉ nạp khi tính mái, bố trí (bản trình duyệt mở trang nhanh hơn)."""
    def __getattr__(self, k):
        from .boc_tach import mai_nha as m
        return getattr(m, k)


mai_nha = _NapKhiCan()

TEN = {"BT": "Giờ bình thường", "CD": "Giờ cao điểm", "TD": "Giờ thấp điểm"}
HS_PIN = 0.9                 # hiệu suất sạc và xả của pin lưu trữ


def so(y, ten, mac_dinh=0.0, tu=0.0, den=1e12):
    """Lấy số từ dữ liệu người dùng gửi lên, báo lỗi dễ hiểu nếu sai."""
    v = y.get(ten)
    if v is None or v == "":
        return mac_dinh
    try:
        v = float(v)
    except (TypeError, ValueError):
        raise ValueError(f"Giá trị '{ten}' không phải là số.")
    if not math.isfinite(v):
        raise ValueError(f"Giá trị '{ten}' không hợp lệ.")
    return min(max(v, tu), den)


def bieu_gia():
    """Danh mục biểu giá cho giao diện."""
    return {"sinh_hoat": list(T.SINH_HOAT), "ba_gia": {k: list(v) for k, v in T.BA_GIA.items()}, "mot_gia": {k: list(v) for k, v in T.MOT_GIA.items()}}


def _ten_bac(bac, ho):
    ten, dau = [], 0
    vn = lambda x: f"{x:,.0f}".replace(",", ".")
    for i, (muc, _) in enumerate(bac):
        if len(bac) == 1:
            ten.append("Một giá")
        elif math.isinf(muc):
            ten.append(f"Bậc {i + 1} (trên {vn(dau)} kWh)")
        else:
            ten.append(f"Bậc {i + 1} ({vn(dau + 1 if dau else 0)}-{vn(dau + muc * ho)} kWh)")
            dau += muc * ho
    return ten


def _loai_dien(y):
    """(bậc thang, số hộ, giá theo khung giờ, lịch khung giờ); phần không dùng là None."""
    loai, nhom, cap = y.get("loai"), y.get("nhom"), y.get("cap")
    if loai == "sinh_hoat":
        return T.SINH_HOAT.get(y.get("bieu")) or next(iter(T.SINH_HOAT.values())), int(so(y, "ho", 1, 1, 10000)), None, None
    if loai == "mot_gia":
        gia = T.MOT_GIA.get(nhom, {}).get(cap) or so(y, "gia_tu_nhap", 2289, 100, 20000)
        return [(math.inf, gia)], 1, None, None
    if loai != "ba_gia":
        raise ValueError("Chưa chọn hình thức sử dụng điện.")
    bang = T.BA_GIA.get(nhom) or next(iter(T.BA_GIA.values()))
    return None, 1, dict(zip(T.TOU, bang.get(cap) or next(iter(bang.values())))), T.lich_tou("cu" if y.get("khung") == "cu" else "moi")


def _bu_tru_thang(tong, ngay, dem, tai, tou, san_luong, pin, hybrid):
    """Cách của web mẫu: hòa lưới coi như bù trừ hết trong tháng; hybrid giới hạn theo dung lượng pin.

    Trả về (kWh còn mua, kWh còn mua từng khung giờ).
    """
    chuyen = pin * T.NGAY * HS_PIN
    if tou is None:
        dung = min(san_luong, tong) if not hybrid else min(san_luong, ngay) + min(max(0, san_luong - ngay), dem, chuyen)
        return tong - dung, None
    con = T.theo_tou(tai, tou)
    dung = min(con["BT"], san_luong)
    con["BT"] -= dung
    du = min(san_luong - dung, chuyen if hybrid else 0)
    for k in ("CD", "TD"):
        x = min(con[k], du)
        con[k] -= x
        du -= x
    return sum(con.values()), con


def _phuong_an(y, tai, tong, ngay, dem, bac, ho, gia, tou, kwp, gio, pr, pin, vat):
    """Kết quả của một cấu hình cụ thể (số tấm và dung lượng pin dùng được)."""
    san_luong = kwp * gio * T.NGAY * pr
    if y.get("cach") == "thang":
        mua, con = _bu_tru_thang(tong, ngay, dem, tai, tou, san_luong, pin, y.get("he") == "hybrid")
        du, r = max(0.0, san_luong - (tong - mua)), None
    else:
        r = T.mo_phong(tai, kwp, gio, pr, pin, HS_PIN)
        mua, du = T.thang(r["mua"]), T.thang(r["du"])
        con = T.theo_tou(r["mua"], tou) if tou is not None else None
    if tou is None:
        ten, don_gia = _ten_bac(bac, ho), [g for _, g in bac]
        truoc, sau = T.chia_bac(tong, bac, ho), T.chia_bac(mua, bac, ho)
    else:
        goc = T.theo_tou(tai, tou)
        ten, don_gia = [TEN[t] for t in T.TOU], [gia[t] for t in T.TOU]
        truoc, sau = [goc[t] for t in T.TOU], [con[t] for t in T.TOU]
    t0, t1 = (sum(a * g for a, g in zip(x, don_gia)) * (1 + vat) for x in (truoc, sau))
    ban = min(du, 0.5 * san_luong) * so(y, "gia_ban", 0, 0, 10000) if y.get("cach") != "thang" else 0.0
    kq = {"san_luong": san_luong, "tu_dung": tong - mua, "du": du, "mua": mua, "tien_truoc": t0, "tien_sau": t1, "tiet_kiem": t0 - t1, "ban": ban,
          "bang": [dict(ten=a, gia=b, truoc=c, sau=d) for a, b, c, d in zip(ten, don_gia, truoc, sau)]}
    if r is not None:
        kq["ngay"] = {"tai": (tai[0] * 2).tolist(), "nang": (r["nang"] * 2).tolist(), "mua": (r["mua"][0] * 2).tolist()}
    return kq


def _tai(y):
    """Dạng tải ngày điển hình 2 × 48 (kWh mỗi nửa giờ) cùng biểu giá."""
    bac, ho, gia, tou = _loai_dien(y)
    vat, kieu = so(y, "vat", 8, 0, 30) / 100, y.get("kieu")
    if tou is None:
        kwh = T.kwh_tu_tien_bac(so(y, "tien") / (1 + vat), bac, ho) if kieu == "tien" else so(y, "kwh")
        tai = T.tao_tai(so(y, "ty_le_ngay", 40, 1, 99) / 100, kwh)
    else:
        hd = {t: so(y, "kwh_" + t) for t in T.TOU}
        if kieu != "khung" or not sum(hd.values()):
            cd = so(y, "pct_cd", 30, 0, 100) / 100
            td = min(so(y, "pct_td", 20, 0, 100) / 100, 1 - cd)
            phan = {"CD": cd, "TD": td, "BT": 1 - cd - td}
            kwh = so(y, "tien") / (1 + vat) / sum(phan[t] * gia[t] for t in T.TOU) if kieu == "tien" else so(y, "kwh")
            hd = {t: kwh * phan[t] for t in T.TOU}
        tai = T.tao_tai(0.5, kwh_tou=hd, tou=tou)
    return tai, bac, ho, gia, tou, vat


def _hoa_don_thang(ds):
    """Gộp hóa đơn theo tháng dương lịch; cùng tháng của nhiều năm thì lấy trung bình."""
    ra = {}
    for h in ds or []:
        k, kwh = int(so(h, "thang", 0, 0, 13)), so(h, "kwh")
        if 1 <= k <= 12 and kwh > 0:
            ra.setdefault(k, []).append((kwh, {t: so(h, t) for t in T.TOU} if h.get("du") else None))
    return {k: {"kwh": sum(a for a, _ in v) / len(v), "tou": {t: sum(b[t] for _, b in v) / len(v) for t in T.TOU} if all(b for _, b in v) else None} for k, v in ra.items()}


def _lich(y, nam):
    """Các thứ làm việc và ngày nghỉ lễ của năm nam do người dùng chọn ở tab 6; thiếu, sai hoặc của năm khác thì dùng lịch lễ mặc định."""
    lv = y.get("lam_viec")
    lam_viec = tuple(bool(x) for x in lv) if isinstance(lv, list) and len(lv) == 7 and any(lv) else tai_8760.LAM_VIEC
    nn = y.get("ngay_nghi")
    if not isinstance(nn, dict) or nn.get("nam") != nam or not isinstance(nn.get("ds"), list):
        return lam_viec, tai_8760.le_mac_dinh(nam, lam_viec), True
    ngay_nghi = set()
    for s in nn["ds"][:366]:
        try:
            k, d = map(int, str(s).split("-"))
            date(2001, k, d)
            ngay_nghi.add((k, d))
        except ValueError:
            continue
    return lam_viec, ngay_nghi, False


def _nam_lich(y, tho):
    """Năm của lịch 8760 giờ: người dùng chọn; nếu chưa chọn thì lấy năm của số đo, không có số đo thì 2007."""
    n = y.get("nam_lich")
    if isinstance(n, int) and n in tai_8760.NAM_CHON:
        return n
    if tho and tho.get("kieu") in ("gio", "ngay"):
        try:
            k = 24 if tho["kieu"] == "gio" else 1
            cuoi = date.fromisoformat(tho["bat_dau"]).toordinal() + len(tho["gia_tri"]) // k - 1
            n = date.fromordinal(cuoi).year
        except (KeyError, TypeError, ValueError):
            n = None
        if n in tai_8760.NAM_CHON:
            return n
    return tai_8760.NAM

def tai_homer(y):
    """Tải 8760 giờ để nhập vào HOMER, dựa trên điện tiêu thụ (tab 1) và công suất đã chọn (tab 2)."""
    r = tinh(y)
    if r["trong"]:
        return r
    tai, _, _, _, tou, _ = _tai(y)
    tho = None
    if y.get("nguon_tai") == "tho":
        tho = y.get("tho")
        if not isinstance(tho, dict) or tho.get("kieu") not in ("gio", "ngay", "thang"):
            return {"trong": True, "thieu_tho": True}
    hd = _hoa_don_thang(tho["thang"] if tho and tho["kieu"] == "thang" else None if tho else y.get("hd_thang"))
    tu_dong = tai_8760.tu_chon(y.get("loai"), y.get("nhom"))
    kieu = y["kieu_tai"] if y.get("kieu_tai") in tai_8760.KIEU else tu_dong
    mua = y["mua"] if y.get("mua") in tai_8760.MUA else "nam"
    dao, hat, tt = so(y, "dao_dong", 10, 0, 30) / 100, int(so(y, "hat", 1, 0, 1e6)), None
    nam = _nam_lich(y, tho)
    lam_viec, ngay_nghi, mac_dinh = _lich(y, nam)
    lich = tai_8760.lich_nam(lam_viec, ngay_nghi, nam)
    if tho and tho["kieu"] != "thang":
        dc = y.get("doi_chieu") if isinstance(y.get("doi_chieu"), dict) else {}
        hd_dc, kwh_dc, hc = _hoa_don_thang(dc.get("thang")), so(dc, "kwh", 0, 0, 1e9), y.get("hieu_chinh")
        dct = y.get("dc_thang")
        tay = {k + 1: float(x) for k, x in enumerate(dct[:12]) if isinstance(x, (int, float)) and 0 < x < 1e9} if isinstance(dct, list) else {}
        thang_hd = tay or {k: v["kwh"] for k, v in hd_dc.items()}
        muc = None
        if hc == "thang" and thang_hd:
            muc = {"kieu": "thang", "thang": thang_hd}
        elif hc in ("nam", "thang") and (kwh_dc or thang_hd):
            muc = {"kieu": "nam", "kwh": 12 * (kwh_dc or sum(thang_hd.values()) / len(thang_hd))}
        bo = [str(x) for x in y.get("bo_ngay", [])[:800]] if isinstance(y.get("bo_ngay"), list) else []
        cach = y.get("cach_dung") if y.get("cach_dung") in ("mau_thu", "chuan", "ghep") else "mau_thu"
        p, tt = chuan_hoa.dung(tho, lam_viec, ngay_nghi, np.array(tai_8760.MUA[mua][1], float),
                               lambda: tai_8760.tao(tai, kieu, mua, tou, dao, hat, lich=lich, nam=nam).reshape(365, 24), cach, muc, nam, bo)
        tt["kieu"] = tho["kieu"]
    else:
        p = tai_8760.tao(tai, kieu, mua, tou, dao, hat, hd, lich, nam)
        tt = {"kieu": "thang"} if tho else None
    p = p.round(4)
    can = tai_8760.mo_phong_nam(p, r["kwp"], so(y, "gio_nang", 4, 1, 8), so(y, "pr", 80, 30, 100) / 100, r["pin_dung"], HS_PIN)
    return {"trong": False, "tu_dong": tu_dong, "kieu": kieu, "tai": p.tolist(), **tai_8760.tom_tat(p, nam), "thang_hd": sorted(hd), "tho": tt, "tong": r["tong"], "kwp": r["kwp"], "so_tam": r["tam"], "pin_dung": r["pin_dung"],
            "lich": {"nam": nam, "le": sorted(f"{k}-{d}" for k, d in ngay_nghi), "mac_dinh": mac_dinh, "thu_dau": date(nam, 1, 1).weekday()},
            "can_bang": {k: v.round(4).tolist() for k, v in can.items()}, "nam_can_bang": {k: float(v.sum()) for k, v in can.items() if k != "pin"}}


def tinh(y):
    tai, bac, ho, gia, tou, vat = _tai(y)
    gio, pr, hybrid = so(y, "gio_nang", 4, 1, 8), so(y, "pr", 80, 30, 100) / 100, y.get("he") == "hybrid"
    tong = T.thang(tai)
    if tong < 1:
        return {"trong": True}
    ngay, dem = T.dem_ngay(tai)

    # ---------- Đề xuất ----------
    bu = so(y, "bu", 80, 0, 100) / 100 if hybrid else 0.0
    if not hybrid and y.get("muc_tieu") != "ngay":      # hòa lưới: mặc định theo tổng điện cả tháng
        de_xuat = tong * so(y, "phu", 85, 10, 150) / 100 / (gio * T.NGAY * pr)
    else:
        de_xuat = T.cong_suat_de_xuat(ngay, dem, gio, pr, bu, HS_PIN)
    wp = so(y, "wp", 550, 50, 1500)
    tam_de_xuat = max(1, math.ceil(de_xuat * 1000 / wp - 1e-9))
    tam = int(so(y, "so_tam", tam_de_xuat, 1, 2_000_000))
    kwp = tam * wp / 1000
    pin_goi_y = bu * dem / T.NGAY
    chung = (y, tai, tong, ngay, dem, bac, ho, gia, tou, kwp, gio, pr)
    pin_that = so(y, "pin_dung", pin_goi_y, 0, 1e7) if hybrid else 0.0
    return {"trong": False, "tong": tong, "ngay": ngay, "dem": dem, "de_xuat": de_xuat, "tam_de_xuat": tam_de_xuat, "tam": tam, "kwp": kwp, "pin_goi_y": pin_goi_y, "pin_dung": pin_that,
            "cot": "Bậc thang" if tou is None and len(bac) > 1 else "Hạng mục" if tou is None else "Khung giờ",
            "so_bo": _phuong_an(*chung, pin_goi_y, vat), "chinh_thuc": _phuong_an(*chung, pin_that, vat)}


# ---------------------------------------------------------------- Mái và bố trí tấm pin
def _diem(ds):
    return [(float(a), float(b)) for a, b in ds]


def tinh_mot_mai(m, tam):
    """m: mái khoanh trên ảnh (dinh, vat_can, mpp) hoặc mái nhập tay (dai, rong). Trả về (kết quả diện tích, số tấm, kWp, danh sách tấm)."""
    if m.get("dinh"):
        dinh, vc, mpp, nghieng = _diem(m["dinh"]), [_diem(v) for v in m.get("vat_can", [])], so(m, "mpp", 0.1, 1e-5, 100), so(m, "nghieng", 0, 0, 70)
    else:                     # kích thước đo trên mặt mái nên không cần chia cos độ nghiêng
        d, r = so(m, "dai", 10, 0.5, 2000), so(m, "rong", 5, 0.5, 2000)
        dinh, vc, mpp, nghieng = [(0, 0), (d, 0), (d, r), (0, r)], [], 1.0, 0.0
    noc_dai = m.get("noc", "dai") == "dai" if m.get("dinh") else so(m, "dai", 10) >= so(m, "rong", 5)
    kq = mai_nha.tinh_mai(dinh, mpp, nghieng, vc, so(m, "lui_bien", 0.3, 0, 20))
    n, kwp, ds = mai_nha.xep_pin(kq, so(tam, "dai", 2278, 300, 4000) / 1000, so(tam, "rong", 1134, 300, 4000) / 1000, so(tam, "w", 550, 50, 1500), nghieng, noc_dai,
                                 tam.get("doc", True), hang_moi_cum=int(so(m, "hang", 0, 0, 100)))
    return kq, n, kwp, ds, (dinh, vc, mpp)


def mai(y):
    kq, n, kwp, ds, (dinh, _, mpp) = tinh_mot_mai(y, y["tam"])
    bac = so(y, "bac", 0, -360, 360)
    return {"mai_m2": kq["mai_m2"], "dung_duoc_m2": kq["dung_duoc_m2"], "tam": n, "kwp": kwp,
            "huong": [dict(tu_bac=h, homer=mai_nha.homer_azimuth(h)) for h in mai_nha.huong_mai(dinh, bac, y.get("noc", "dai") == "dai")],
            "o": [[[x / mpp, -v / mpp] for x, v in p.exterior.coords[:4]] for p in ds]}


def chia_day(n, toi_da):
    """Chia n tấm thành các dây dài gần bằng nhau, mỗi dây không quá toi_da tấm."""
    if n <= 0:
        return []
    k = math.ceil(n / toi_da)
    return [n // k + (i < n % k) for i in range(k)]


def bo_tri(y):
    """Xếp số tấm cần lắp lên các mái, rồi chia dây. Mỗi dây chỉ nằm trên một mái vì các mái khác hướng nhau."""
    con, tam = int(so(y, "so_tam", 0, 0, 2_000_000)), y["tam"]
    toi_da, so_day_max = int(so(y, "tam_moi_day", 10, 1, 100)), int(so(y, "mppt", 2, 1, 10000) * so(y, "day_moi_mppt", 1, 1, 100))
    can, cac_mai, day = con, [], []
    xep = [tinh_mot_mai(m, tam) for m in y.get("mai", [])]
    cho = [x[1] for x in xep]
    tong_cho, phan, con_mai = sum(cho), [0] * len(xep), set(range(len(xep)))
    while con and con_mai:           # mái nhỏ nhất chứa đủ phần còn lại; không có thì mái lớn nhất, để ít dây ngắn
        vua = [i for i in con_mai if cho[i] >= con]
        i = min(vua, key=cho.__getitem__) if vua else max(con_mai, key=cho.__getitem__)
        phan[i] = min(con, cho[i])
        con -= phan[i]
        con_mai.discard(i)
    for i, (m, (kq, n, _, ds, _)) in enumerate(zip(y.get("mai", []), xep)):
        dat = phan[i]
        chia = chia_day(dat, toi_da)
        so_hieu = [len(day) + j for j, d in enumerate(chia) for _ in range(d)]
        day += [dict(mai=i, tam=d) for d in chia]
        x0, y0, x1, y1 = kq["_mai"].bounds
        ngoai = [[a - x0, y1 - b] for a, b in kq["_mai"].exterior.coords[:-1]]
        cac_mai.append({"ten": str(m.get("ten") or f"Mái {i + 1}")[:80], "rong": x1 - x0, "cao": y1 - y0, "dinh": ngoai, "cho": n, "dat": dat,
                        "vat_can": [[[a - x0, y1 - b] for a, b in mai_nha._da_giac(_diem(v), so(m, "mpp", 0.1, 1e-5, 100)).exterior.coords[:-1]] for v in m.get("vat_can", [])],
                        "o": [dict(d=[[round(a - x0, 3), round(y1 - b, 3)] for a, b in p.exterior.coords[:4]], day=s) for p, s in zip(ds[:dat], so_hieu)]})
    return {"mai": cac_mai, "day": day, "toi_da_day": so_day_max, "can": can, "thieu": con, "tong_cho": tong_cho, "vuot_day": len(day) > so_day_max,
            "day_ngan": [j + 1 for j, d in enumerate(day) if d["tam"] < max(2, toi_da * 0.4)]}
