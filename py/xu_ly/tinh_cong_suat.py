"""Tính công suất điện mặt trời và tiền điện tiết kiệm theo giá điện EVN.

Mô phỏng một ngày điển hình, bước 30 phút, riêng ngày thường (Thứ 2 - Thứ 7) và Chủ nhật, rồi nhân ra 30 ngày.
Đơn giá tính bằng đ/kWh, CHƯA gồm VAT. Khi EVN đổi giá, chỉ cần sửa các bảng ngay dưới đây.
"""
import math

import numpy as np

NGAY = 30
SO_NGAY = np.array([NGAY * 6 / 7, NGAY / 7])[:, None]       # số ngày thường, số Chủ nhật trong tháng
TOU = ("BT", "CD", "TD")

# ---------- Biểu giá ----------
# Mỗi bậc: (số kWh của bậc, đơn giá); bậc cuối không giới hạn
SINH_HOAT = {
    "5 bậc (từ 1/11/2026)": [(100, 1901), (100, 2289), (200, 2894), (300, 3456), (math.inf, 3844)],       # QĐ 2892/QĐ-BCT
    "6 bậc (trước 1/11/2026)": [(50, 1984), (50, 2050), (100, 2380), (100, 2998), (100, 3350), (math.inf, 3460)],  # QĐ 1279/QĐ-BCT
}
# (bình thường, cao điểm, thấp điểm), QĐ 2892/QĐ-BCT
BA_GIA = {
    "Kinh doanh, dịch vụ": {"Đến 1 kV": (3089, 5313, 1880), "Trên 1 kV": (2829, 4924, 1577)},
    "Lưu trú du lịch": {"Đến 1 kV": (1966, 3586, 1274), "Trên 1 kV": (1814, 3348, 1166)},
    "Trạm sạc xe điện": {"Đến 1 kV": (2700, 4212, 1620), "Trên 1 kV": (2549, 3758, 1534)},
    "Sản xuất": {"Đến 1 kV": (1966, 3586, 1274), "Trên 1 kV đến 35 kV": (1814, 3348, 1166),
                 "Trên 35 kV đến dưới 220 kV": (1792, 3218, 1123), "Từ 220 kV": (1771, 3110, 1101)},
}
MOT_GIA = {
    "Bệnh viện, trường học": {"Đến 1 kV": 2030, "Trên 1 kV": 1901},
    "Cơ quan nhà nước, chiếu sáng công cộng": {"Đến 1 kV": 2181, "Trên 1 kV": 2095},
}


def lich_tou(bieu):
    """Ma trận 2 × 48 (ngày thường, Chủ nhật) ghi khung giờ của từng nửa giờ."""
    h = np.arange(48) / 2
    if bieu == "moi":        # QĐ 963/QĐ-BCT: cao điểm 17h30-22h30, thấp điểm 0h-6h
        cd, td = (h >= 17.5) & (h < 22.5), h < 6
    else:                    # cao điểm 9h30-11h30 và 17h-20h, thấp điểm 22h-4h
        cd, td = ((h >= 9.5) & (h < 11.5)) | ((h >= 17) & (h < 20)), (h >= 22) | (h < 4)
    return np.array([np.where(td, "TD", np.where(cd, "CD", "BT")), np.where(td, "TD", "BT")])


# ---------- Tiền điện ----------
def chia_bac(kwh, bac, so_ho=1):
    """Số kWh rơi vào từng bậc; nhiều hộ dùng chung công tơ thì định mức mỗi bậc nhân số hộ."""
    ra = []
    for muc, _ in bac:
        x = min(kwh, muc * so_ho)
        ra.append(x)
        kwh -= x
    return ra


def tien_bac(kwh, bac, so_ho=1):
    return sum(x * g for x, (_, g) in zip(chia_bac(kwh, bac, so_ho), bac))


def kwh_tu_tien_bac(tien, bac, so_ho=1):
    """Suy ngược kWh từ tiền điện chưa VAT."""
    kwh = 0.0
    for muc, g in bac:
        if tien <= muc * so_ho * g:
            return kwh + tien / g
        tien -= muc * so_ho * g
        kwh += muc * so_ho
    return kwh


def theo_tou(x, tou):
    """Cộng kWh cả tháng của ma trận 2 × 48 theo từng khung giờ."""
    thang = x * SO_NGAY
    return {t: float(thang[tou == t].sum()) for t in TOU}


# ---------- Tải và mô phỏng ----------
def dang_tai(ty_le_ngay):
    """Dạng tải một ngày (tổng = 1): phần ban ngày rải đều 6h-18h, phần còn lại rải đều ban đêm."""
    d = np.full(48, (1 - ty_le_ngay) / 24)
    d[12:36] = ty_le_ngay / 24
    return np.array([d, d])


def tao_tai(ty_le_ngay, kwh=None, kwh_tou=None, tou=None):
    """kWh mỗi nửa giờ. Có kWh từng khung giờ thì co giãn từng khung cho khớp hóa đơn."""
    d = dang_tai(ty_le_ngay)
    if kwh_tou is None:
        return d * kwh / NGAY
    d = np.maximum(d, 1e-6)
    tong = theo_tou(d, tou)
    return d * sum((tou == t) * (kwh_tou[t] / tong[t]) for t in TOU)


def dem_ngay(tai):
    """(kWh ban ngày 6h-18h, kWh ban đêm) mỗi tháng."""
    t = tai * SO_NGAY
    ngay = float(t[:, 12:36].sum())
    return ngay, float(t.sum()) - ngay


def cong_suat_de_xuat(ngay, dem, gio_nang, pr, muc_tieu_dem=0.0, hs_pin=0.9):
    """kWp để sản lượng bằng điện dùng ban ngày, cộng phần nạp pin cho ban đêm (nếu có)."""
    return (ngay + muc_tieu_dem * dem / hs_pin) / (gio_nang * NGAY * pr)


def mo_phong(tai, kwp, gio_nang, pr, pin_kwh=0.0, hs_pin=0.9):
    """pin_kwh: dung lượng DÙNG ĐƯỢC. Trả về các ma trận 2 × 48, kWh mỗi nửa giờ.

    Điện mặt trời cấp cho tải trước, dư thì nạp pin, pin đầy mới ra lưới; thiếu thì xả pin rồi mới mua lưới.
    """
    g = np.arange(48)
    hinh = np.where((g >= 12) & (g < 36), np.sin(np.pi * (g + 0.5 - 12) / 24), 0)
    nang = hinh / hinh.sum() * kwp * gio_nang * pr
    ra = {k: np.zeros((2, 48)) for k in ("tu_dung", "xa_pin", "mua", "du")}
    for d in range(2):
        soc = 0.0
        for vong in range(4):                     # lặp vài ngày để mức pin đầu ngày ổn định
            for i in range(48):
                truc = min(nang[i], tai[d, i])
                du, thieu = nang[i] - truc, tai[d, i] - truc
                nap = min(du, (pin_kwh - soc) / hs_pin)
                xa = min(thieu, soc)
                soc += nap * hs_pin - xa
                if vong == 3:
                    ra["tu_dung"][d, i], ra["xa_pin"][d, i] = truc, xa
                    ra["mua"][d, i], ra["du"][d, i] = thieu - xa, du - nap
    return ra | {"nang": nang}


def thang(x):
    return float((x * SO_NGAY).sum())
