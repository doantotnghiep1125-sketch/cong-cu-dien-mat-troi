"""Giả lập tải 8760 giờ cho HOMER Pro từ điện tiêu thụ trung bình tháng.

Hóa đơn chỉ cho biết TỔNG điện. Dạng ngày, mùa và dao động ở đây là GIẢ ĐỊNH, sau đó co giãn để:
- có hóa đơn từng tháng thì tháng đó khớp đúng hóa đơn; không có thì tổng cả năm bằng 12 lần điện tháng;
- phần ban ngày/ban đêm (hoặc từng khung giờ) đúng tỷ lệ ở tab 2.
Tính theo bước 30 phút vì khung giờ giá điện đổi lúc 17h30, rồi lấy trung bình từng giờ, đơn vị kW.
"""
from datetime import date, timedelta

import numpy as np

from . import tinh_cong_suat as T

NAM = 2007                   # năm mặc định: 1/1 là thứ Hai. Người dùng chọn được năm khác (ví dụ năm của số đo)
NAM_CHON = (2007, *range(2015, 2031))
# Mùng 1 Tết Nguyên đán và Giỗ Tổ Hùng Vương (10/3 âm lịch) theo dương lịch
TET = {2007: (2, 17), 2015: (2, 19), 2016: (2, 8), 2017: (1, 28), 2018: (2, 16), 2019: (2, 5), 2020: (1, 25), 2021: (2, 12), 2022: (2, 1),
       2023: (1, 22), 2024: (2, 10), 2025: (1, 29), 2026: (2, 17), 2027: (2, 6), 2028: (1, 26), 2029: (2, 13), 2030: (2, 3)}
GIO_TO = {2007: (4, 26), 2015: (4, 28), 2016: (4, 16), 2017: (4, 6), 2018: (4, 25), 2019: (4, 14), 2020: (4, 2), 2021: (4, 21), 2022: (4, 10),
          2023: (4, 29), 2024: (4, 18), 2025: (4, 7), 2026: (4, 26), 2027: (4, 16), 2028: (4, 4), 2029: (4, 23), 2030: (4, 12)}
LAM_VIEC = (True, True, True, True, True, True, False)      # thứ Hai đến Chủ nhật


def ngay_nam(nam=NAM):
    """365 ngày của năm mô phỏng; năm nhuận bỏ ngày 29/2 vì HOMER cần đúng 8760 giờ."""
    return [d for d in (date(nam, 1, 1) + timedelta(i) for i in range(366)) if d.year == nam and (d.month, d.day) != (2, 29)][:365]


def le_mac_dinh(nam=NAM, lam_viec=LAM_VIEC):
    """Ngày nghỉ lễ theo Bộ luật Lao động: Tết Dương lịch, Tết Nguyên đán (7 ngày từ 28 Tết), Giỗ Tổ, 30/4, 1/5, Quốc khánh
    (từ 2021 thêm một ngày liền kề). Lễ rơi vào ngày nghỉ hằng tuần thì nghỉ bù ngày làm việc kế tiếp."""
    le = set()
    if nam in TET:
        m1 = date(nam, *TET[nam])
        le |= {((m1 + timedelta(k)).month, (m1 + timedelta(k)).day) for k in range(-2, 5)}
    don = [(1, 1), (4, 30), (5, 1), (9, 2)] + ([GIO_TO[nam]] if nam in GIO_TO else []) + ([(9, 3)] if nam >= 2021 else [])
    le |= set(don)
    for k, d in sorted(don):
        x = date(nam, k, d)
        if not lam_viec[x.weekday()]:
            for i in range(1, 8):
                y = x + timedelta(i)
                if lam_viec[y.weekday()] and (y.month, y.day) not in le and y.year == nam:
                    le.add((y.month, y.day))
                    break
    return le


LE = le_mac_dinh()
# Dạng tải tương đối 24 giờ: (Thứ 2 - Thứ 6, Thứ 7, Chủ nhật và ngày lễ)
_toi = [.45, .40, .38, .37, .38, .48, .65, .62, .45, .38, .40, .52, .50, .40, .38, .42, .55, .80, 1.1, 1.25, 1.25, 1.15, .90, .62]
_nha = [.48, .42, .40, .38, .40, .50, .65, .70, .68, .68, .75, .90, .88, .78, .72, .72, .78, .92, 1.1, 1.22, 1.22, 1.1, .90, .65]
_vp = [.15] * 6 + [.22, .50, .90, 1, 1, .90, .65, .90, 1, 1, .90, .50, .25, .20] + [.15] * 4
_ch = [.18] * 6 + [.22, .35, .60, .80, .90, .95, .90, .85, .85, .88, .92, 1, 1.1, 1.15, 1.05, .75, .35, .20]
_lt = [.72, .70, .68, .68, .70, .75, .85, .95, 1, 1, 1, 1, .98, .98, 1, 1, .98, .95, .98, 1, .98, .92, .85, .78]
_c1 = [.15] * 6 + [.25, .75, 1, 1, 1, .85, .70, 1, 1, 1, .95, .45, .20] + [.15] * 5
_c2 = [.15] * 5 + [.25, .85, 1, 1, 1, 1, .88, .95, .95, 1, 1, 1, .90, .85, .95, .95, .85, .30, .15]
_c3 = [.90, .90, .88, .88, .88, .85, .90, 1, 1, 1, 1, .92, .92, 1, 1, 1, 1, .95, .92, .95, .95, .92, .88, .90]
_nhan = lambda d, k: [x * k for x in d]
KIEU = {
    "ho_toi": ("Hộ gia đình, đi làm ban ngày", (_toi, _nha, _nha)),
    "ho_ngay": ("Hộ gia đình, có người ở nhà cả ngày", (_nha, _nha, _nha)),
    "van_phong": ("Văn phòng, trường học", (_vp, [.15 + (x - .15) * .4 for x in _vp], [.15] * 24)),
    "cua_hang": ("Cửa hàng, dịch vụ, mở cả tuần", (_ch, _nhan(_ch, 1.08), _nhan(_ch, 1.1))),
    "lien_tuc": ("Khách sạn, bệnh viện, hoạt động liên tục", (_lt, _lt, _nhan(_lt, .95))),
    "ca_1": ("Nhà máy 1 ca, nghỉ Chủ nhật", (_c1, _c1, [.15] * 24)),
    "ca_2": ("Nhà máy 2 ca, nghỉ Chủ nhật", (_c2, _c2, [.15] * 24)),
    "ca_3": ("Nhà máy 3 ca, giảm tải Chủ nhật", (_c3, _c3, _nhan(_c3, .35))),
}
# Hệ số mùa giả định theo khí hậu, từ tháng 1 đến tháng 12
MUA = {
    "khong": ("Các tháng như nhau", [1] * 12),
    "bac": ("Miền Bắc, cao điểm tháng 5 đến 8", [.86, .82, .85, .93, 1.10, 1.25, 1.25, 1.20, 1.06, .94, .86, .88]),
    "trung": ("Miền Trung, cao điểm tháng 5 đến 8", [.86, .86, .94, 1.02, 1.12, 1.17, 1.18, 1.15, 1.04, .94, .88, .84]),
    "nam": ("Miền Nam, cao điểm tháng 3 đến 5", [.93, .94, 1.05, 1.12, 1.10, 1.02, .99, .99, .97, .97, .97, .95]),
}


def danh_muc():
    return {"kieu": {k: v[0] for k, v in KIEU.items()}, "mua": {k: v[0] for k, v in MUA.items()}, "lam_viec": list(LAM_VIEC), "nam": list(NAM_CHON)}


def tu_chon(loai, nhom):
    """Kiểu tải mặc định theo hình thức sử dụng điện."""
    nhom = (nhom or "").lower()
    if loai == "sinh_hoat" or "nhà trọ" in nhom:
        return "ho_toi"
    if loai == "mot_gia":
        return "van_phong"
    return "ca_3" if "sản xuất" in nhom else "lien_tuc" if "lưu trú" in nhom else "cua_hang"


def _ar1(rng, n, rho, do_lech):
    """Nhiễu có quán tính: giờ sau gần giống giờ trước."""
    e, eps = np.zeros(n), rng.normal(0, do_lech * np.sqrt(1 - rho**2), n)
    e[0] = rng.normal(0, do_lech)
    for i in range(1, n):
        e[i] = rho * e[i - 1] + eps[i]
    return e


def _muc_tieu_thang(tai, nhom, he_so, so_ngay, hoa_don):
    """kWh từng tháng, từng nhóm giờ. Tháng thiếu hóa đơn suy từ các tháng có hóa đơn theo hệ số mùa."""
    thang = tai * T.SO_NGAY
    ty_le = {n: float(thang[nhom == n].sum() / thang.sum()) for n in np.unique(nhom)}
    trong_so = he_so * so_ngay
    nen = sum(h["kwh"] for h in hoa_don.values()) / sum(trong_so[k - 1] for k in hoa_don)
    ra = []
    for k in range(1, 13):
        h = hoa_don.get(k)
        if h and h.get("tou") and set(ty_le) <= set(T.TOU):
            ra.append({n: h["tou"][n] for n in ty_le})
        else:
            e = h["kwh"] if h else nen * trong_so[k - 1]
            ra.append({n: e * ty_le[n] for n in ty_le})
    return ra


def lich_nam(lam_viec=LAM_VIEC, ngay_nghi=None, nam=NAM):
    """Loại từng ngày của năm mô phỏng: 0 làm việc, 1 nghỉ trong tuần, 2 nghỉ lễ, Tết."""
    ngay_nghi = le_mac_dinh(nam, lam_viec) if ngay_nghi is None else ngay_nghi
    return np.array([2 if (d.month, d.day) in ngay_nghi else 0 if lam_viec[d.weekday()] else 1 for d in ngay_nam(nam)])


def dang_ngay(lich, nam=NAM):
    """Dạng tải dùng cho từng ngày: 0 dạng ngày thường, 1 dạng thứ Bảy, 2 dạng Chủ nhật và ngày lễ."""
    thu = np.array([d.weekday() for d in ngay_nam(nam)])
    return np.where(lich > 0, 2, np.where(thu == 5, 1, 0))


def tao(tai, kieu, mua, tou=None, dao_dong=0.10, hat=1, hoa_don=None, lich=None, nam=NAM):
    """tai: ma trận 2 × 48 kWh mỗi nửa giờ ở tab 2. hoa_don: {tháng: {kwh, tou}}. lich: kết quả lich_nam(). Trả về 8760 giá trị kW."""
    dang, he_so = KIEU[kieu][1], np.array(MUA[mua][1], float)
    ngay = ngay_nam(nam)
    loai = dang_ngay(lich_nam(nam=nam) if lich is None else lich, nam)
    thang = np.array([d.month - 1 for d in ngay])
    # nội suy dạng 24 giờ sang 48 nửa giờ, nối vòng qua nửa đêm
    h = (np.arange(48) + 0.5) / 2
    d48 = np.array([np.interp(h, np.arange(-1, 25) + 0.5, [d[-1], *d, d[0]]) for d in dang])
    rng = np.random.default_rng(hat)
    x = d48[loai] * he_so[thang][:, None]
    x = x * np.clip(1 + _ar1(rng, 365, 0.5, dao_dong * 0.7), 0.4, 1.6)[:, None] * np.clip(1 + _ar1(rng, 365 * 48, 0.7, dao_dong), 0.3, 1.7).reshape(365, 48)
    # co giãn từng nhóm giờ cho khớp điện năng
    if tou is None:
        nhom = np.where((np.arange(48) >= 12) & (np.arange(48) < 36), "ngay", "dem")[None, :].repeat(2, 0)
    else:
        nhom = tou
    lich = nhom[(np.array([d.weekday() for d in ngay]) == 6).astype(int)]          # giờ cao điểm chỉ bỏ vào Chủ nhật, không bỏ ngày lễ
    if hoa_don:
        for k, can in enumerate(_muc_tieu_thang(tai, nhom, he_so, np.bincount(thang), hoa_don)):
            for n, e in can.items():
                o = (lich == n) & (thang == k)[:, None]
                x[o] *= e / x[o].sum()
        return x.reshape(-1, 2).sum(axis=1)
    for n in np.unique(nhom):
        can = float((tai * T.SO_NGAY)[nhom == n].sum()) * 12
        x[lich == n] *= can / x[lich == n].sum()
    return x.reshape(-1, 2).sum(axis=1)          # kWh hai nửa giờ = kW trung bình của giờ đó


def mo_phong_nam(p, kwp, gio_nang, pr, pin_kwh=0.0, hs_pin=0.9, hat=1):
    """Cân bằng năng lượng từng giờ với công suất và pin đã chọn. Trả về các mảng 8760 kW (kWh mỗi giờ).

    Ngày nắng, ngày mây là giả định ngẫu nhiên, trung bình năm đúng bằng số giờ nắng ở tab 2.
    """
    h = np.arange(24)
    hinh = np.where((h >= 6) & (h < 18), np.sin(np.pi * (h + 0.5 - 6) / 12), 0)
    troi = np.clip(1 + _ar1(np.random.default_rng(hat + 1000), 365, 0.4, 0.25), 0.2, 1.35)
    nang = (troi / troi.mean())[:, None] * (hinh / hinh.sum())[None, :] * kwp * gio_nang * pr
    nang, mua, du, muc = nang.ravel(), np.zeros(8760), np.zeros(8760), np.zeros(8760)
    soc = 0.0
    for i in range(8760):
        c = nang[i] - p[i]
        if c >= 0:
            nap = min(c, (pin_kwh - soc) / hs_pin)
            soc += nap * hs_pin
            du[i] = c - nap
        else:
            xa = min(-c, soc)
            soc -= xa
            mua[i] = -c - xa
        muc[i] = soc
    return {"nang": nang, "mua": mua, "du": du, "pin": muc}


def tom_tat(p, nam=NAM):
    ngay = ngay_nam(nam)
    m, t = p.reshape(365, 24), np.array([d.weekday() for d in ngay])
    i = int(p.argmax())
    return {"nam": float(p.sum()), "tb_ngay": float(p.sum() / 365), "tb": float(p.mean()), "dinh": float(p.max()), "dinh_luc": f"{i % 24}h ngày {ngay[i // 24]:%d/%m}", "he_so_tai": float(p.mean() / p.max()),
            "thang": [float(m[[d.month == k for d in ngay]].sum()) for k in range(1, 13)],
            "ngay_tb": {"Thứ 2 đến thứ 6": m[t < 5].mean(axis=0).tolist(), "Thứ 7": m[t == 5].mean(axis=0).tolist(), "Chủ nhật": m[t == 6].mean(axis=0).tolist()}}
