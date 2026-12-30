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


def khoang_hang(vi_do, cao_m):
    """Khoảng hở giữa hai hàng khung nghiêng (m) để hàng trước không che hàng sau từ 9 giờ đến 15 giờ ngày Đông chí.

    cao_m: chiều cao mép trên của tấm so với mép dưới (chiều dài theo dốc × sin góc nghiêng).
    """
    if cao_m <= 0:
        return 0.0
    phi, delta, h = math.radians(abs(vi_do)), math.radians(-23.45), math.radians(45)
    sin_a = math.sin(phi) * math.sin(delta) + math.cos(phi) * math.cos(delta) * math.cos(h)
    a = math.asin(max(0.05, min(1.0, sin_a)))
    cos_g = (sin_a * math.sin(phi) - math.sin(delta)) / (math.cos(a) * math.cos(phi))
    return cao_m / math.tan(a) * max(0.0, min(1.0, cos_g))


def tinh_mot_mai(m, tam):
    """m: mái vẽ trên bản đồ hoặc khoanh trên ảnh (dinh, vat_can, mpp) hoặc mái nhập tay (dai, rong).

    Mái vẽ trên bản đồ có thêm: huong (hướng tấm, độ từ Bắc), kieu ("doc": áp theo mái dốc, "bang": khung nghiêng trên mái bằng),
    nghieng_tam, khe, khe_hang, doc (tấm dựng dọc), bo (số thứ tự các tấm người dùng bỏ đi).
    Trả về (kết quả diện tích, số tấm dùng, kWp, mọi tấm theo thứ tự rắn bò, (đỉnh, vật cản, mpp), tập tấm bỏ).
    """
    if m.get("dinh"):
        dinh, vc, mpp, nghieng = _diem(m["dinh"]), [_diem(v) for v in m.get("vat_can", [])], so(m, "mpp", 0.1, 1e-5, 100), so(m, "nghieng", 0, 0, 70)
    else:                     # kích thước đo trên mặt mái nên không cần chia cos độ nghiêng
        d, r = so(m, "dai", 10, 0.5, 2000), so(m, "rong", 5, 0.5, 2000)
        dinh, vc, mpp, nghieng = [(0, 0), (d, 0), (d, r), (0, r)], [], 1.0, 0.0
    noc_dai = m.get("noc", "dai") == "dai" if m.get("dinh") else so(m, "dai", 10) >= so(m, "rong", 5)
    bang = m.get("kieu") == "bang"
    nghieng_tam = so(m, "nghieng_tam", 10, 0, 60) if bang else nghieng
    kq = mai_nha.tinh_mai(dinh, mpp, 0.0 if bang else nghieng, vc, so(m, "lui_bien", 0.3, 0, 20))
    goc = None if m.get("huong") in (None, "") else (-so(m, "huong", 180, -360, 720)) % 180
    doc = bool(m["doc"]) if "doc" in m else tam.get("doc", True)
    dai, rong = so(tam, "dai", 2278, 300, 4000) / 1000, so(tam, "rong", 1134, 300, 4000) / 1000
    khe, w = so(m, "khe", 0.02, 0, 2), so(tam, "w", 550, 50, 1500)
    khe_hang = None
    if m.get("khe_hang") not in (None, ""):
        khe_hang = so(m, "khe_hang", 0, 0, 20)
    elif bang:
        khe_hang = max(khe, khoang_hang(so(m, "vi_do", 16, -80, 80), (dai if doc else rong) * math.sin(math.radians(nghieng_tam))))
    hang, tu_bo = int(so(m, "hang", 0, 0, 100)), []
    if m.get("tu_do") and not m.get("tc"):
        ds, tu_bo = _xep_tu_do(m, kq, (dai, rong), nghieng_tam, 0.0 if bang else nghieng, goc, noc_dai, doc, khe, khe if khe_hang is None else khe_hang, hang, vc, mpp)
    elif m.get("tc"):
        ds, tu_bo = _xep_tieu_chuan(m, kq, (dai, rong), nghieng_tam, 0.0 if bang else nghieng, goc, noc_dai, doc, khe, khe if khe_hang is None else khe_hang, hang, vc, mpp)
    else:
        _, _, ds = mai_nha.xep_pin(kq, dai, rong, w, nghieng_tam, noc_dai, doc, khe=khe, hang_moi_cum=hang, goc=goc, khe_hang=khe_hang)
    bo = {int(i) for i in m.get("bo", []) if isinstance(i, (int, float)) and 0 <= i < len(ds)} if isinstance(m.get("bo"), list) else set()
    bo = bo or set(tu_bo)                # người dùng chưa tự bỏ tấm nào: bỏ những tấm vượt số lượng cần
    n = len(ds) - len(bo)
    kq["khe_hang"] = khe_hang
    return kq, n, n * w / 1000, ds, (dinh, vc, mpp), bo


def _xep_tieu_chuan(m, kq, kt, nghieng_tam, nghieng_mai, goc, noc_dai, doc, khe, khe_hang, hang, vc, mpp):
    """Xếp một mái theo bộ tiêu chuẩn m["tc"] = {loai, sua}. Bổ sung kết quả vào kq, trả về (các tấm, tấm tự bỏ vì chỉ cần m["can"] tấm).

    m["canh"]: loại từng cạnh mái (None: tự đoán); m["vat_tt"]: loại và chiều cao từng vật cản, cùng thứ tự với m["vat_can"].
    """
    from . import tieu_chuan
    from .boc_tach import xep_mai
    p = kq["_mai"]
    loai, g, sua = tieu_chuan.gia_tri(m["tc"])
    khe = g["khe"]
    khe_hang = max(khe, khe_hang)
    kieu_xep = m.get("xep") if m.get("xep") in tieu_chuan.KIEU_XEP else "dai" if loai == "ci" else "lien"
    huong = None if m.get("huong") in (None, "") else so(m, "huong", 180, -360, 720)
    bac, vi_do = so(m, "bac", 0, -360, 360), so(m, "vi_do", 16, -80, 80)
    n_canh = len(p.exterior.coords) - 1
    canh = m.get("canh")
    if not isinstance(canh, list) or len(canh) != n_canh:
        canh = xep_mai.goi_y_canh(p, m.get("kieu"), huong, loai, bac)
    canh = [c if c in tieu_chuan.CANH else "tu_do" for c in canh]
    tt = m.get("vat_tt") if isinstance(m.get("vat_tt"), list) else []
    vat = []
    for i, v in enumerate(vc):
        t = tt[i] if i < len(tt) and isinstance(tt[i], dict) else {}
        vat.append((mai_nha._da_giac(v, mpp), t.get("loai") if t.get("loai") in tieu_chuan.VAT_CAN else "khac", so(t, "cao", 0, 0, 50)))
    if goc is None:
        goc = mai_nha._goc_canh_dai(p) + (0 if noc_dai else 90)
    k = xep_mai.xep(p, canh, g, sua, loai, vat, *kt, nghieng_tam, nghieng_mai, goc, doc, khe, khe_hang, hang, vi_do, bac,
                    int(so(m, "can", 0, 0, 1_000_000)), huong if m.get("kieu") != "bang" else None, kieu_xep)
    kq.update(_vung=k["vung"], dung_duoc_m2=k["vung"].area / math.cos(math.radians(nghieng_mai)), _tc=(loai, g, sua, canh, vat, k, nghieng_mai))
    return k["o"], k["bo"]


def _xep_tu_do(m, kq, kt, nghieng_tam, nghieng_mai, goc, noc_dai, doc, khe, khe_hang, hang, vc, mpp):
    """Nhà dân dụng: không áp tiêu chuẩn lắp đặt. Chỉ chừa mép mái (lui_bien) và khe do người dùng nhập, chừa vật cản và bóng của nó,
    không chia nhóm, không đối chiếu. Vẫn chọn một khối gọn khi chỉ cần m["can"] tấm."""
    from . import tieu_chuan
    from .boc_tach import xep_mai
    p, lui = kq["_mai"], so(m, "lui_bien", 0.3, 0, 20)
    g = {**dict.fromkeys(tieu_chuan.THAM_SO, 0.0), "mep": lui, "khe": khe, "nhom": 1e6, "loi_mang": 0.6}
    tt = m.get("vat_tt") if isinstance(m.get("vat_tt"), list) else []
    cao = [so(t, "cao", 0, 0, 50) if isinstance(t, dict) else 0.0 for t in tt[:len(vc)]] + [0.0] * (len(vc) - len(tt))
    vat = [(mai_nha._da_giac(v, mpp), "khac", h) for v, h in zip(vc, cao)]
    huong = None if m.get("huong") in (None, "") else so(m, "huong", 180, -360, 720)
    if goc is None:
        goc = mai_nha._goc_canh_dai(p) + (0 if noc_dai else 90)
    k = xep_mai.xep(p, ["tu_do"] * (len(p.exterior.coords) - 1), g, set(), "dan_dung", vat, *kt, nghieng_tam, nghieng_mai, goc, doc, khe, max(khe, khe_hang), hang,
                    so(m, "vi_do", 16, -80, 80), so(m, "bac", 0, -360, 360), int(so(m, "can", 0, 0, 1_000_000)), huong if m.get("kieu") != "bang" else None)
    kq.update(_vung=k["vung"], dung_duoc_m2=k["vung"].area / math.cos(math.radians(nghieng_mai)), _tu_do=k)
    return k["o"], k["bo"]


def _vong(p, mpp):
    """Các đa giác theo tọa độ của mái đã gửi lên."""
    vong = lambda r: [[x / mpp, -v / mpp] for x, v in r.coords[:-1]]
    return [[vong(q.exterior), *map(vong, q.interiors)] for q in getattr(p, "geoms", [p]) if q.geom_type == "Polygon" and q.area > 0.01]


def _bao_cao_tieu_chuan(y, kq, ds, bo, w, mpp):
    """Vùng không được đặt tấm, từng nhóm tấm và bảng đối chiếu tiêu chuẩn, theo tọa độ của mái đã gửi lên."""
    from .boc_tach import xep_mai
    loai, g, sua, canh, vat, k, nghieng_mai = kq["_tc"]
    giu = [i for i in range(len(ds)) if i not in bo]
    nhom = xep_mai.tom_nhom(k, giu, w)
    ml = xep_mai.mang_loi(kq["_mai"], vat, g, k, giu)
    vong = lambda r, bot=1: [[x / mpp, -v / mpp] for x, v in r.coords[:len(r.coords) - bot]]
    vong_ngoai = lambda s: [[vong(q.exterior), *map(vong, q.interiors)] for q in getattr(s, "geoms", [s]) if q.geom_type == "Polygon" and q.area > 0.01]
    dong = xep_mai.kiem_tra(kq["_mai"], canh, g, sua, loai, vat, k, nhom, giu, nghieng_mai,
                            {"kieu": y.get("kieu"), "cao_mai": so(y, "cao_mai", 0, 0, 500), "vat_lieu": y.get("vat_lieu"), "phong": y.get("phong")}, int(so(y, "can", 0, 0, 1_000_000)), ml)
    return {"xep": k["kieu_xep"], "mang": [{"loai": x["loai"], "m": x["m"], "duong": vong(x["duong"], 0)} for x in ml["mang"]], "mang_m": ml["mang_m"],
            "loi": vong_ngoai(ml["loi"]) if ml["loi"] is not None else [], "canh": canh, "tc": {"loai": loai, "gt": g, "sua": sorted(sua)}, "ghi": k["ghi"], "kiem": dong,
            "cam": vong_ngoai(kq["_mai"].difference(kq["_vung"])), "bong": vong_ngoai(k["bong"].intersection(kq["_mai"])) if k["bong"] is not None else [],
            "nhom": [{"tam": n["tam"], "kwp": n["kwp"], "dai": n["dai"], "rong": n["rong"], "khung": vong(n["khung"].exterior)} for n in nhom]}


def mai(y):
    kq, n, kwp, ds, (dinh, _, mpp), bo = tinh_mot_mai(y, y["tam"])
    bac = so(y, "bac", 0, -360, 360)
    w = so(y["tam"], "w", 550, 50, 1500)
    them = _bao_cao_tieu_chuan(y, kq, ds, bo, w, mpp) if "_tc" in kq else {}
    if "_tu_do" in kq:
        k = kq["_tu_do"]
        them = {"tu_do": True, "ghi": k["ghi"], "bong": _vong(k["bong"].intersection(kq["_mai"]), mpp) if k["bong"] is not None else []}
    return {**them, "kwp_toi_da": len(ds) * w / 1000, "mai_m2": kq["mai_m2"], "dung_duoc_m2": kq["dung_duoc_m2"], "tam": n, "kwp": kwp, "tong_o": len(ds), "khe_hang": kq["khe_hang"],
            "huong": [dict(tu_bac=h, homer=mai_nha.homer_azimuth(h)) for h in mai_nha.huong_mai(dinh, bac, y.get("noc", "dai") == "dai")],
            "o": [[[x / mpp, -v / mpp] for x, v in p.exterior.coords[:4]] for p in ds], "bo": sorted(bo)}


def chia_day(n, toi_da):
    """Chia n tấm thành các dây dài gần bằng nhau, mỗi dây không quá toi_da tấm."""
    if n <= 0:
        return []
    k = math.ceil(n / toi_da)
    return [n // k + (i < n % k) for i in range(k)]


# ---------------------------------------------------------------- Chia chuỗi và MPPT (cách tính như Huawei SmartDesign)
def _so_hoac(d, k, mac_dinh, tu=-1e9, den=1e9):
    v = so(d, k, None, tu, den)
    return mac_dinh if v is None else v


def gioi_han_chuoi(tam, inv, t_min=10.0, t_max=70.0):
    """Số tấm mỗi chuỗi nhỏ nhất, lớn nhất và số chuỗi mỗi MPPT theo dòng điện cho một model inverter.

    Voc tăng khi trời lạnh: Voc(t_min) × số tấm phải nhỏ hơn điện áp DC tối đa của inverter.
    Vmp giảm khi tấm nóng: Vmp(t_max) × số tấm phải lớn hơn điện áp MPPT thấp nhất và điện áp khởi động.
    Vmp lúc lạnh × số tấm không nên vượt điện áp MPPT cao nhất.
    """
    voc, vmp = so(tam, "voc", 49.5, 1, 200), so(tam, "vmp", 41.5, 1, 200)
    imp = _so_hoac(tam, "imp", None, 0.1, 100) or so(tam, "w", 550, 50, 1500) / vmp
    isc = _so_hoac(tam, "isc", None, 0.1, 100) or imp * 1.06
    kv, kp = _so_hoac(tam, "he_so_voc", -0.26, -1, 0), _so_hoac(tam, "he_so_vmp", -0.30, -1, 0)
    voc_lanh = voc * (1 + kv / 100 * (t_min - 25))
    vmp_nong = vmp * (1 + kp / 100 * (t_max - 25))
    vmp_lanh = vmp * (1 + kp / 100 * (t_min - 25))
    vdc = so(inv, "vdc", 1100, 50, 2000)
    tu, den = so(inv, "mppt_tu", 200, 0, 2000), so(inv, "mppt_den", vdc, 10, 2000)
    khoi = so(inv, "v_khoi_dong", 0, 0, 2000)
    lmax = int(min(vdc / voc_lanh, den / vmp_lanh) + 1e-9)
    lmin = max(1, math.ceil(max(tu, khoi) / vmp_nong - 1e-9))
    day = int(so(inv, "day", 1, 1, 20))
    imax, isc_max = _so_hoac(inv, "imax", None, 0.1, 1000), _so_hoac(inv, "isc_max", None, 0.1, 1000)
    theo_dong = day
    if imax:
        theo_dong = min(theo_dong, int(imax / imp + 1e-9))
    if isc_max:
        theo_dong = min(theo_dong, int(isc_max / isc + 1e-9))
    return {"voc": voc, "vmp": vmp, "imp": imp, "isc": isc, "voc_lanh": voc_lanh, "vmp_nong": vmp_nong, "vmp_lanh": vmp_lanh,
            "vdc": vdc, "mppt_tu": tu, "mppt_den": den, "v_khoi_dong": khoi, "lmin": lmin, "lmax": lmax, "day": day,
            "chuoi_moi_mppt": max(1, theo_dong), "qua_dong": theo_dong < 1, "imax": imax, "isc_max": isc_max}


NGAN_NHAT = 0.6          # để chia đều vào các MPPT, không rút chuỗi ngắn hơn 60% số tấm tối đa


def _chia_deu(k, m):
    """k chuỗi vào m MPPT, chênh nhau tối đa một chuỗi."""
    return [k // m + (i < k % m) for i in range(m)]


def _so_tam_tung_mppt(n, co, lo, hi):
    """Số tấm mỗi chuỗi cho từng MPPT (co: số chuỗi của từng MPPT) và số tấm còn thừa; None nếu chuỗi quá ngắn.

    Mọi chuỗi trên một MPPT cùng số tấm; các MPPT chênh nhau tối đa một tấm mỗi chuỗi."""
    k = sum(co)
    goc = min(n // k, hi)
    if goc < lo:
        return None
    du = n - k * goc
    dai, them = [goc] * len(co), 0
    if goc < hi and du:
        nho = min(co)
        lon = [i for i, c in enumerate(co) if c > nho]
        be = [i for i, c in enumerate(co) if c == nho]
        x, y = max(((x, min(len(be), (du - x * (nho + 1)) // nho)) for x in range(min(len(lon), du // (nho + 1)) + 1)),
                   key=lambda t: t[0] * (nho + 1) + t[1] * nho)
        for i in lon[:x] + be[:y]:
            dai[i] += 1
            them += co[i]
    return dai, du - them


def _phuong_an_chuoi(ds_n, m, p, lo, hi, lmax, so_may=0):
    """Cách chia tốt nhất khi mỗi chuỗi dài từ lo đến hi tấm.

    ds_n: số tấm từng nhóm cùng hướng; m: tổng số MPPT; p: số chuỗi tối đa mỗi MPPT;
    so_may: số inverter khi mọi inverter cùng loại, 0 nếu khác loại.
    Trả về (điểm, [(số chuỗi từng MPPT, số tấm mỗi chuỗi từng MPPT, tấm thừa)]) hoặc None. Điểm càng nhỏ càng tốt, xét lần lượt:
    tấm không còn MPPT để đấu, tấm thừa quá mức, chuỗi bị rút quá ngắn, MPPT và inverter chênh số chuỗi, số chuỗi và tấm thừa (thừa 1% số tấm
    tính bằng thêm 20% số chuỗi), số cỡ chuỗi."""
    dung = [i for i, n in enumerate(ds_n) if n >= lo]
    if not dung or hi < lo:
        return None
    nhieu = {i: ds_n[i] // lo for i in dung}
    it = {i: min(math.ceil(ds_n[i] / hi), nhieu[i]) for i in dung}
    ngan = {i: math.ceil(ds_n[i] / lmax) for i in dung}
    thu = [dict(it)]
    for q in range(1, p + 1):                    # thử cho mọi MPPT đều đúng q chuỗi, rồi cho mọi inverter cùng số chuỗi
        k = {i: math.ceil(it[i] / q) * q for i in dung}
        if any(k[i] > nhieu[i] for i in dung):
            continue
        tong = sum(k.values())
        if q == 1 or tong == m * q:
            thu.append(dict(k))
        moc = {m * q} if q > 1 else set()
        if so_may:
            moc.add(math.ceil(tong / (so_may * q)) * so_may * q)
        for dich in sorted(x for x in moc if tong < x <= m * p):
            while tong < dich:                   # tách thêm chuỗi ở nhóm đang có chuỗi dài nhất
                con = [i for i in dung if k[i] + q <= nhieu[i]]
                if not con:
                    break
                i = max(con, key=lambda i: ds_n[i] / k[i])
                k[i] += q
                tong += q
            if tong == dich:
                thu.append(dict(k))
    tot = None
    for k in thu:
        so_mppt = {i: math.ceil(k[i] / p) for i in dung}
        while sum(so_mppt.values()) < m:
            con = [i for i in dung if so_mppt[i] < k[i]]
            if not con:
                break
            so_mppt[max(con, key=lambda i: k[i] / so_mppt[i])] += 1
        ra, hong = [([], [], n) for n in ds_n], False
        for i in dung:
            co = _chia_deu(k[i], so_mppt[i])
            d = _so_tam_tung_mppt(ds_n[i], co, lo, hi)
            if d is None:
                hong = True
                break
            ra[i] = (co, *d)
        if hong:
            continue
        o = [(c, d) for co, dai, _ in ra for c, d in zip(co, dai)]
        het = sum(sorted((c * d for c, d in o), reverse=True)[m:])
        thua = sum(x[2] for x in ra)               # kể cả nhóm quá ít tấm cho cỡ chuỗi này
        rut = sum(ds_n[i] for i in dung if k[i] > ngan[i] and ds_n[i] / k[i] < NGAN_NHAT * lmax)
        lech = max(c for c, _ in o) - min(c for c, _ in o)
        tong = sum(k.values())
        if so_may and (tong // so_may) < 0.75 * math.ceil(tong / so_may):
            lech += 1                            # có inverter nhận ít hơn inverter khác quá một phần tư số chuỗi
        diem = (het and het + thua, max(0, thua - (p - 1) * len(dung)), rut, lech, round(tong / sum(ngan.values()) + 20 * thua / sum(ds_n), 6), len({d for _, d in o}))
        if tot is None or diem < tot[0]:
            tot = (diem, ra)
    return tot


def _mo_ta(pa):
    """Tóm tắt một phương án: {số tấm: số chuỗi}, {số chuỗi mỗi MPPT: số MPPT}."""
    cd, mp = {}, {}
    for co, dai, _ in pa[1]:
        for c, d in zip(co, dai):
            cd[d] = cd.get(d, 0) + c
            mp[c] = mp.get(c, 0) + 1
    return {"chuoi": sorted(cd.items(), reverse=True), "mppt": sorted(mp.items(), reverse=True), "thua": sum(x[2] for x in pa[1]), "het_mppt": pa[0][0]}


def chia_chuoi(nhom, cac_inv, tam, t_min=10.0, t_max=70.0, co_dinh=0, dc_ac_max=1.3, lech_mot=False):
    """Chia chuỗi và gán vào MPPT.

    nhom: [{"ten", "n"}] mỗi nhóm là các tấm cùng hướng, cùng độ nghiêng (đã xếp theo thứ tự đi dây).
    cac_inv: [{"ten", "sl", "kw", "mppt", "day", "vdc", "mppt_tu", "mppt_den", "v_khoi_dong", "imax", "isc_max"}].
    co_dinh: số tấm mỗi chuỗi do người dùng chọn, 0 là tự đề xuất; lech_mot: cho một số chuỗi dài hơn co_dinh một tấm để dùng hết tấm.
    Quy tắc: chuỗi cùng một MPPT phải cùng số tấm và cùng hướng; số chuỗi được chia đều cho các MPPT (2 và 2, không phải 3 và 1);
    các inverter được chia đều theo tỷ lệ DC/AC.
    """
    w = so(tam, "w", 550, 50, 1500)
    may, gh = [], []
    for v in cac_inv:
        g = gioi_han_chuoi(tam, v, t_min, t_max)
        gh.append({"ten": str(v.get("ten", ""))[:80], **g})
        for _ in range(int(so(v, "sl", 1, 1, 1000))):
            may.append({"so": len(may) + 1, "ten": str(v.get("ten", ""))[:80], "kw": so(v, "kw", 5, 0.1, 10000), "mppt": int(so(v, "mppt", 2, 1, 64)),
                        "gh": g, "dung": [], "dc": 0.0})
    canh_bao = []
    if not may:
        return {"gioi_han": [], "chuoi": [], "may": [], "khong_dau": [x["n"] for x in nhom], "canh_bao": ["Chưa chọn inverter ở tab 4."], "lmin": 0, "lmax": 0, "de_xuat": []}
    lmin, lmax = max(g["lmin"] for g in gh), min(g["lmax"] for g in gh)
    p = min(g["chuoi_moi_mppt"] for g in gh)
    if co_dinh and not lmin <= co_dinh <= lmax:
        canh_bao.append(f"Số tấm mỗi chuỗi đã chọn ({co_dinh}) nằm ngoài khoảng cho phép {lmin} đến {lmax} tấm.")
    if lmin > lmax:
        canh_bao.append(f"Tấm pin này không hợp với inverter đã chọn: cần ít nhất {lmin} tấm mỗi chuỗi để đủ điện áp MPPT, "
                        f"nhưng nhiều nhất chỉ {lmax} tấm để không vượt điện áp DC tối đa. Hãy chọn inverter khác.")
    if any(g["qua_dong"] for g in gh):
        canh_bao.append("Dòng của một chuỗi đã lớn hơn dòng vào tối đa của MPPT. Inverter sẽ cắt bớt công suất; nên chọn inverter có dòng vào lớn hơn.")

    # 1. Các phương án: từng số tấm mỗi chuỗi, có hoặc không cho lệch một tấm; phương án điểm tốt nhất là đề xuất
    ds_n, so_mppt = [int(g["n"]) for g in nhom], sum(m["mppt"] for m in may)
    so_may = len(may) if len({(m["kw"], m["mppt"]) for m in may}) == 1 else 0
    pas = []
    for L in range(lmax, lmin - 1, -1):
        for lech in (False, True) if L < lmax else (False,):
            x = _phuong_an_chuoi(ds_n, so_mppt, p, L, L + lech, lmax, so_may)
            if x:
                pas.append((x[0], -L, lech, x))
    x = _phuong_an_chuoi(ds_n, so_mppt, p, lmin, lmax, lmax, so_may)
    if x:
        pas.append((x[0], 0, False, x))
    pas.sort(key=lambda t: t[:3])
    if co_dinh:
        chon = _phuong_an_chuoi(ds_n, so_mppt, p, co_dinh, co_dinh + (lech_mot and co_dinh < lmax), max(lmax, co_dinh), so_may)
    else:
        chon = pas[0][3] if pas else None
    de_xuat, thay = [], set()
    for i, (_, L, lech, x) in enumerate(pas):
        mt = _mo_ta(x)
        dau = str((mt["chuoi"], mt["mppt"], mt["thua"]))
        if dau in thay or (i and (x[0][2] or mt["thua"] > 0.1 * sum(ds_n))):
            continue
        thay.add(dau)
        cao = mt["chuoi"][0][0]
        de_xuat.append({**mt, "L": -L if i else 0, "lech": bool(lech and i), "voc": cao * gh[0]["voc_lanh"], "vmp": mt["chuoi"][-1][0] * gh[0]["vmp"],
                        "chon": chon is not None and mt == _mo_ta(chon)})
        if len(de_xuat) == 6:
            break

    # 2. Cắt chuỗi theo thứ tự đi dây: các chuỗi của một MPPT nằm cạnh nhau trên mái
    chuoi, khong_dau, phan = [], [], []
    for gi, g in enumerate(nhom):
        co, dai, thua = chon[1][gi] if chon else ([], [], ds_n[gi])
        bat_dau = 0
        cac_loai = {}
        for t in zip(co, dai):
            cac_loai[t] = cac_loai.get(t, 0) + 1
        rai = sorted(((j + 0.5) / n, -t[1], -t[0]) for t, n in cac_loai.items() for j in range(n))      # rải đều các cỡ dọc mái để inverter nào cũng nhận gần bằng nhau
        for _, L, c in ((x, -b, -a) for x, b, a in rai):
            ph = []
            for _ in range(c):
                ph.append({"id": len(chuoi), "nhom": gi, "tam": L, "tu": bat_dau, "kw": L * w / 1000})
                chuoi.append(ph[-1])
                bat_dau += L
            phan.append(ph)
        khong_dau.append(thua)
        if thua and not co:
            canh_bao.append(f"{g['ten']}: {thua} tấm chưa đủ một chuỗi (cần {co_dinh or lmin} đến {co_dinh or lmax} tấm). Hãy bỏ các tấm này ở tab 3 hoặc thêm tấm cho đủ.")
        elif thua:
            lo, hi = (co_dinh, co_dinh + (lech_mot and co_dinh < lmax)) if co_dinh else (lmin, lmax)
            them = next((x for x in range(1, max(co) * 2 + 1) if (_so_tam_tung_mppt(ds_n[gi] + x, co, lo, hi) or (0, 1))[1] == 0), None)
            canh_bao.append(f"{g['ten']}: thừa {thua} tấm khi chia đều. Hãy bỏ {thua} tấm này ở tab 3" + (f", hoặc thêm {them} tấm để đủ chuỗi." if them else
                            (", hoặc chọn phương án khác trong bảng đề xuất.")))

    # 3. Gán vào inverter. Ưu tiên phát lần lượt theo thứ tự trên mái để các chuỗi của một inverter nằm cạnh nhau;
    #    nếu cách đó làm tỷ lệ DC/AC lệch nhiều thì giao từng phần cho inverter đang có tỷ lệ thấp nhất.
    kw_ph = [sum(c["kw"] for c in ph) for ph in phan]

    def lan_luot():
        dem = [0] * len(may)
        for _ in phan[:so_mppt]:
            i = min((i for i, m in enumerate(may) if dem[i] < m["mppt"]), key=lambda i: ((dem[i] + 1) / may[i]["kw"], i))
            dem[i] += 1
        return [i for i, d in enumerate(dem) for _ in range(d)]

    def can_bang():
        dem, dc, ra = [0] * len(may), [0.0] * len(may), [None] * len(phan)
        for j in sorted(range(len(phan)), key=lambda j: (-kw_ph[j], j)):
            con = [i for i, m in enumerate(may) if dem[i] < m["mppt"]]
            if not con:
                break
            i = min(con, key=lambda i: ((dc[i] + kw_ph[j]) / may[i]["kw"], i))
            dem[i], dc[i], ra[j] = dem[i] + 1, dc[i] + kw_ph[j], i
        return ra

    def do_lech(gan):
        dc = [0.0] * len(may)
        for j, i in enumerate(gan):
            if i is not None:
                dc[i] += kw_ph[j]
        tl = [d / m["kw"] for d, m in zip(dc, may)]
        return max(tl) - min(tl)

    gan, deu = lan_luot(), can_bang()
    if len(phan) > so_mppt or do_lech(gan) > do_lech(deu) + 0.12:
        gan = deu
    for j, ph in enumerate(phan):
        i = gan[j] if j < len(gan) else None
        if i is None:
            for c in ph:
                c["thua"] = True
        else:
            may[i]["dung"].append(ph)
            may[i]["dc"] += kw_ph[j]
    thua = [c for c in chuoi if c.get("thua")]
    if thua:
        canh_bao.append(f"Còn {len(thua)} chuỗi ({sum(c['tam'] for c in thua)} tấm) không còn MPPT để đấu. Hãy thêm inverter hoặc chọn loại nhiều MPPT hơn.")

    # 4. Đánh số: inverter N, MPPT, đầu vào PV
    ra_may, qua_tai = [], {}
    for m in may:
        m["dung"].sort(key=lambda ph: (ph[0]["nhom"], ph[0]["tu"]))
        dsm = []
        for k, ph in enumerate(m["dung"]):
            for j, c in enumerate(ph):
                pv = k * m["gh"]["day"] + j + 1
                c.update(may=m["so"], mppt=k + 1, pv=pv, nhan=f"N{m['so']}-PV{pv}" if len(may) > 1 else f"PV{pv}")
            L = ph[0]["tam"]
            dsm.append({"so": k + 1, "chuoi": [c["id"] for c in ph], "tam": L, "so_chuoi": len(ph), "nhom": ph[0]["nhom"],
                        "voc": L * m["gh"]["voc_lanh"], "vmp": L * m["gh"]["vmp"], "vmp_nong": L * m["gh"]["vmp_nong"],
                        "imp": len(ph) * m["gh"]["imp"], "isc": len(ph) * m["gh"]["isc"], "kw": sum(c["kw"] for c in ph)})
        ty_le = m["dc"] / m["kw"]
        if ty_le > dc_ac_max + 1e-9:
            qua_tai.setdefault(m["ten"], []).append((ty_le, m["so"]))
        ra_may.append({"so": m["so"], "ten": m["ten"], "kw": m["kw"], "dc": m["dc"], "ty_le": ty_le, "so_mppt": m["mppt"], "mppt": dsm})
    vn = lambda x: f"{x:.2f}".replace(".", ",")
    for ten, ds in qua_tai.items():
        thap, cao = vn(min(ds)[0]), vn(max(ds)[0])
        canh_bao.append((f"{len(ds)} inverter {ten}" if len(ds) > 1 else f"Inverter {ds[0][1]} ({ten})") +
                        f": công suất DC gấp {thap if thap == cao else thap + ' đến ' + cao} lần công suất AC, vượt mức {vn(dc_ac_max)}. Hãy tăng số inverter ở tab 4 hoặc bớt tấm.")
    for c in chuoi:
        c["voc"], c["vmp"] = c["tam"] * may[0]["gh"]["voc_lanh"], c["tam"] * may[0]["gh"]["vmp"]
        c.setdefault("nhan", f"Chuỗi {c['id'] + 1}")
    return {"gioi_han": gh, "lmin": lmin, "lmax": lmax, "chuoi_moi_mppt": p, "chuoi": chuoi, "may": ra_may, "khong_dau": khong_dau,
            "canh_bao": canh_bao, "de_xuat": de_xuat}


def _huong_mai(m):
    """(hướng độ từ Bắc, độ nghiêng của tấm) để gom các mái cùng hướng vào một nhóm chuỗi; None nếu không rõ."""
    if m.get("huong") not in (None, ""):
        h = so(m, "huong", 180, -360, 720) % 360
    elif m.get("homer") not in (None, ""):
        h = (so(m, "homer", 0, -360, 360) + 180) % 360
    else:
        return None
    t = so(m, "nghieng_tam", 10, 0, 60) if m.get("kieu") == "bang" else so(m, "nghieng", 0, 0, 70)
    return round(h / 5) * 5 % 360, round(t / 2) * 2


def bo_tri(y):
    """Lấy các tấm đã bố trí trên các mái, chia chuỗi và gán vào MPPT của inverter.

    theo = "bo_tri": đấu mọi tấm đang giữ trên mái (mặc định); "so_tam": chỉ xếp đúng số tấm của tab 2, lấp mái nhỏ vừa đủ trước.
    Không gửi "inv" thì dùng cách cũ: mppt, day_moi_mppt, tam_moi_day.
    """
    tam = y["tam"]
    cac_mai = y.get("mai", [])
    xep = [tinh_mot_mai(m, tam) for m in cac_mai]
    giu = [[i for i in range(len(x[3])) if i not in x[5]] for x in xep]
    cho = [len(g) for g in giu]
    tong_cho = sum(cho)
    if y.get("theo") == "bo_tri":
        can = tong_cho
        phan = cho[:]
    else:
        can = con = int(so(y, "so_tam", 0, 0, 2_000_000))
        phan, con_mai = [0] * len(xep), set(range(len(xep)))
        while con and con_mai:           # mái nhỏ nhất chứa đủ phần còn lại; không có thì mái lớn nhất, để ít dây ngắn
            vua = [i for i in con_mai if cho[i] >= con]
            i = min(vua, key=cho.__getitem__) if vua else max(con_mai, key=cho.__getitem__)
            phan[i] = min(con, cho[i])
            con -= phan[i]
            con_mai.discard(i)

    # Gom mái cùng hướng, cùng độ nghiêng: chuỗi được đi qua nhiều mái như vậy
    nhom, cua_nhom = [], {}
    for i, m in enumerate(cac_mai):
        if not phan[i]:
            continue
        k = _huong_mai(m)
        k = ("mai", i) if k is None else k
        if k not in cua_nhom:
            cua_nhom[k] = len(nhom)
            nhom.append({"ten": [], "mai": [], "n": 0})
        g = nhom[cua_nhom[k]]
        g["ten"].append(str(m.get("ten") or f"Mái {i + 1}")[:80])
        g["mai"].append(i)
        g["n"] += phan[i]
    for g in nhom:
        g["ten"] = ", ".join(g["ten"])

    if isinstance(y.get("inv"), list):
        cac_inv = y["inv"]
    else:                               # cách cũ: chỉ biết số MPPT, số dây và số tấm tối đa mỗi dây
        toi_da = int(so(y, "tam_moi_day", 10, 1, 100))
        voc = so(tam, "voc", 49.5, 1, 200)
        cac_inv = [{"ten": "Inverter", "sl": 1, "kw": 1e6, "mppt": int(so(y, "mppt", 2, 1, 10000)), "day": int(so(y, "day_moi_mppt", 1, 1, 100)),
                    "vdc": (toi_da + 0.5) * voc * 1.0001, "mppt_tu": 0, "mppt_den": 1e5}]
        tam = {**tam, "he_so_voc": 0, "voc": voc}
    t_min, t_max = so(y, "t_min", 10, -40, 40), so(y, "t_max", 70, 20, 100)
    kq = chia_chuoi(nhom, cac_inv, tam, t_min, t_max, int(so(y, "tam_moi_chuoi", 0, 0, 100)), so(y, "dc_ac_max", 1.3, 0.5, 3), bool(y.get("lech_mot")))

    # Tấm nào thuộc chuỗi nào: đi theo thứ tự rắn bò, hết mái này sang mái kế tiếp trong cùng nhóm
    cua_tam = {}
    for c in kq["chuoi"]:
        g = nhom[c["nhom"]]
        thu_tu = [(i, j) for i in g["mai"] for j in giu[i][:phan[i]]]
        for t in thu_tu[c["tu"]:c["tu"] + c["tam"]]:
            cua_tam[t] = c["id"]
    ra_mai = []
    for i, (m, (kq_mai, n, _, ds, _, _)) in enumerate(zip(cac_mai, xep)):
        dat = phan[i]
        x0, y0, x1, y1 = kq_mai["_mai"].bounds
        ngoai = [[a - x0, y1 - b] for a, b in kq_mai["_mai"].exterior.coords[:-1]]
        ra_mai.append({"ten": str(m.get("ten") or f"Mái {i + 1}")[:80], "rong": x1 - x0, "cao": y1 - y0, "dinh": ngoai, "cho": cho[i], "dat": dat,
                       "vat_can": [[[a - x0, y1 - b] for a, b in mai_nha._da_giac(_diem(v), so(m, "mpp", 0.1, 1e-5, 100)).exterior.coords[:-1]] for v in m.get("vat_can", [])],
                       "o": [dict(d=[[round(a - x0, 3), round(y1 - b, 3)] for a, b in ds[j].exterior.coords[:4]], day=cua_tam.get((i, j))) for j in giu[i][:dat]]})
    day = [dict(mai=nhom[c["nhom"]]["mai"][0], nhom=c["nhom"], tam=c["tam"], nhan=c.get("nhan"), may=c.get("may"), mppt=c.get("mppt")) for c in kq["chuoi"]]
    so_day_max = sum(int(so(v, "sl", 1, 1, 1000)) * int(so(v, "mppt", 2, 1, 64)) * int(so(v, "day", 1, 1, 20)) for v in cac_inv)
    return {**kq, "mai": ra_mai, "nhom": nhom, "day": day, "toi_da_day": so_day_max, "can": can, "tong_cho": tong_cho,
            "thieu": max(0, can - sum(phan)), "vuot_day": any(c.get("thua") for c in kq["chuoi"]),
            "day_ngan": []}
