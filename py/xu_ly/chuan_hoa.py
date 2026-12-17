"""Các bước 2 đến 6 để dựng tải 8760 giờ cho HOMER từ số đo (bước 1 ở du_lieu_tho.py).

2. Chuẩn hóa theo ngày, tuần. Ba cách:
   - "mau_thu" (mặc định, giống cách xử lý tay trong Excel): mẫu 24 giờ của từng thứ = trung bình công suất từng giờ
     của các ngày đo cùng thứ (giờ không có số đo thì bỏ qua). Ngày lễ dùng mẫu ngày lễ đo được, không có thì mẫu Chủ nhật;
   - "chuan": mỗi ngày tách thành điện năng ngày và dạng trong ngày, điện năng theo tháng nhân hệ số từng thứ;
   - "ghep": mỗi ngày của năm lấy nguyên một ngày đo cùng loại, cùng tháng (giữ dao động và đỉnh thật).
3. Ghép lịch làm việc và ngày nghỉ, lễ của năm đã chọn. Ngày đo được xếp loại theo lịch lễ thật của năm đo.
4. Tải sơ bộ: trải mẫu lên 365 ngày của năm đã chọn.
5. Hiệu chỉnh theo hóa đơn: nhân hệ số để từng tháng (hoặc tổng năm) bằng điện năng trên hóa đơn.
6. Kiểm tra lại toàn bộ.
"""
from datetime import date, timedelta

import numpy as np

from . import du_lieu_tho as D
from . import tai_8760

THU = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
LOP = ["Ngày làm việc", "Ngày nghỉ trong tuần", "Ngày lễ, Tết, nghỉ đột xuất"]
NGHI_DOT_XUAT = 0.4          # ngày làm việc dưới 40% mức thường của tháng: coi là nghỉ (cách chuan, ghep)
GIONG_LAM = 0.75             # ngày nghỉ trên 75% mức ngày làm việc: trông như vẫn làm việc
# Phạt khi lấy ngày khác loại (cách "ghep"): [loại cần][loại có]
PHAT = np.array([[0, 60, 80], [60, 0, 20], [80, 20, 0]]) * 1000


def _s(x, le=0):
    """Số kiểu Việt Nam: 1.234,5"""
    return f"{x:,.{le}f}".replace(",", " ").replace(".", ",").replace(" ", ".")


def _lop_do(ngay, lam_viec, ngay_nghi, nam):
    """Loại của ngày đo: lễ theo lịch lễ thật của năm đo (cùng năm đã chọn thì theo lịch người dùng sửa)."""
    le = {}
    ra = []
    for d in ngay:
        if d.year not in le:
            le[d.year] = set(ngay_nghi) if d.year == nam else tai_8760.le_mac_dinh(d.year, lam_viec)
        ra.append(2 if (d.month, d.day) in le[d.year] else 0 if lam_viec[d.weekday()] else 1)
    return np.array(ra)


def _gan(bang, co, he_so):
    """Điền tháng thiếu bằng tháng gần nhất có số liệu, nhân theo hệ số mùa. Trả về (bảng, các tháng mượn)."""
    ra, muon = bang.copy(), []
    co_k = np.flatnonzero(co)
    for m in range(12):
        if co[m]:
            continue
        kc = np.abs(co_k - m)
        j = int(co_k[np.argmin(np.minimum(kc, 12 - kc))])
        ra[m] = bang[j] * he_so[m] / he_so[j]
        muon.append(m + 1)
    return ra, muon


def _chuan(x):
    s = x.sum(axis=-1, keepdims=True)
    return x / np.where(s > 0, s, 1)


def _nanmean(x):
    """Trung bình theo cột, bỏ ô trống; cột trống hết thì NaN (không cảnh báo)."""
    co = ~np.isnan(x)
    n = co.sum(axis=0)
    return np.where(n > 0, np.where(co, x, 0).sum(axis=0) / np.maximum(n, 1), np.nan)


def _lech_tuan(muc_thu, lam_viec):
    """So mức điện từng thứ đo được với lịch làm việc đã chọn."""
    lam = [muc_thu[w] for w in range(7) if lam_viec[w] and muc_thu[w] is not None]
    if not lam:
        return []
    chuan = float(np.median(lam))
    ra = []
    for w in range(7):
        x = muc_thu[w]
        if x is None or chuan <= 0:
            continue
        if not lam_viec[w] and x >= GIONG_LAM * chuan:
            ra.append(f"{THU[w]} được chọn là ngày nghỉ nhưng số đo {THU[w].lower()} dùng {_s(x / chuan * 100)}% mức ngày làm việc.")
        if lam_viec[w] and x < NGHI_DOT_XUAT * chuan:
            ra.append(f"{THU[w]} được chọn là ngày làm việc nhưng số đo {THU[w].lower()} chỉ dùng {_s(x / chuan * 100)}% mức ngày làm việc, giống ngày nghỉ.")
    return ra


def _mau_thu(M, ngay, lop, lam_viec, lich, ds_ngay, he_so, thang_nam, dang):
    """Cách mẫu 24 giờ theo thứ. Trả về (tải sơ bộ 365 × 24, bước 2, bước 3 thêm, số liệu đo để kiểm tra)."""
    k = M.shape[1]
    thu = np.array([d.weekday() for d in ngay])
    T = np.full((7, k), np.nan)
    so_ngay = np.zeros(7, int)
    for w in range(7):
        o = (thu == w) & (lop != 2)
        so_ngay[w] = o.sum()
        if o.any():
            T[w] = _nanmean(M[o])
    lam_ds = [w for w in range(7) if lam_viec[w] and so_ngay[w]]
    nghi_ds = [w for w in range(7) if not lam_viec[w] and so_ngay[w]]
    thay_the = []
    for w in range(7):                         # thứ không có số đo, hoặc giờ không có số đo nào: lấy theo thứ cùng loại
        cung = [x for x in (lam_ds if lam_viec[w] else nghi_ds) if x != w] or [x for x in range(7) if so_ngay[x] and x != w]
        if not so_ngay[w]:
            thay_the.append(f"Số đo không có {THU[w].lower()}; lấy trung bình các thứ cùng loại.")
        thieu = np.isnan(T[w])
        if thieu.any() and cung:
            T[w, thieu] = _nanmean(T[cung])[thieu]
    T = np.nan_to_num(T)
    le_do = lop == 2
    lam_muc = np.mean([T[w].sum() for w in range(7) if lam_viec[w]]) if any(lam_viec) else T.sum(axis=1).mean()
    for i in np.flatnonzero(le_do):                # ngày lễ trong số đo mà vẫn chạy như ngày làm việc: không lấy làm mẫu ngày lễ
        co = ~np.isnan(M[i])
        if co.any() and M[i][co].sum() >= GIONG_LAM * lam_muc * co.sum() / k:
            le_do[i] = False
            thay_the.append(f"Ngày lễ {ngay[i]:%d/%m/%Y} trong số đo vẫn dùng điện như ngày làm việc nên không lấy làm mẫu ngày lễ.")
    if le_do.any():
        T_le = np.nan_to_num(_nanmean(M[le_do]))
        nguon_le = f"trung bình {int(le_do.sum())} ngày lễ trong số đo"
    else:
        w_le = 6 if not lam_viec[6] else (nghi_ds[0] if nghi_ds else int(np.argmin(T.sum(axis=1))))
        T_le = T[w_le]
        nguon_le = f"mẫu {THU[w_le]} (số đo không có ngày lễ)"
    muc = T.sum(axis=1)
    muc_thu = [float(muc[w]) if so_ngay[w] else None for w in range(7)]
    lech = _lech_tuan(muc_thu, lam_viec)
    lam_tb = float(np.mean([muc[w] for w in range(7) if lam_viec[w]])) if any(lam_viec) else float(muc.mean())
    doi = [w for w in range(7) if not lam_viec[w] and muc[w] >= GIONG_LAM * lam_tb]
    for w in doi:
        thay_the.append(f"{THU[w]} được chọn là ngày nghỉ nhưng mẫu đo được giống ngày làm việc; trong năm mô phỏng dùng mẫu ngày lễ.")
    # mức từng tháng: tháng có số đo lấy tỷ số số đo / mẫu của chính các ngày đó (đã trừ ảnh hưởng thứ trong tuần);
    # tháng không có số đo theo hệ số mùa. Khi hiệu chỉnh theo hóa đơn từng tháng thì mức này được thay bằng hóa đơn.
    ty = [[] for _ in range(12)]
    for x, d, c in zip(M, ngay, lop):
        co = ~np.isnan(x)
        mau_d = T[d.weekday()][co].sum()
        if c != 2 and mau_d > 0:
            ty[d.month - 1].append(x[co].sum() / mau_d)
    thang_do = [m for m in range(12) if ty[m]]
    R = np.ones(12)
    for m in thang_do:
        R[m] = float(np.mean(ty[m]))
    if thang_do:
        goc = float(np.mean([R[m] / he_so[m] for m in thang_do]))
        for m in range(12):
            if m not in thang_do:
                R[m] = he_so[m] * goc
    so_bo = np.empty((365, 24))
    for i, d in enumerate(ds_ngay):
        w = d.weekday()
        # ngày lễ rơi vào ngày nghỉ hằng tuần (thứ Bảy, Chủ nhật nghỉ) giữ mẫu của thứ đó, như cách làm trong Excel
        mau = T_le if (lich[i] == 2 and lam_viec[w]) or w in doi else T[w]
        mau = mau * R[thang_nam[i]]
        so_bo[i] = mau if k == 24 else dang[i] * mau[0]
    buoc2 = {"cach": "mau_thu",
             "tuan": [{"thu": THU[w], "lam": bool(lam_viec[w]), "so_ngay": int(so_ngay[w]), "kwh": muc_thu[w],
                       "he_so": float(muc[w] / lam_tb) if lam_tb else None} for w in range(7)],
             "muc": [{"ten": "Ngày làm việc", "kwh": lam_tb, "co_so_do": bool(lam_ds)},
                     {"ten": "Ngày nghỉ trong tuần", "kwh": float(np.mean([muc[w] for w in range(7) if not lam_viec[w]])) if not all(lam_viec) else 0.0, "co_so_do": bool(nghi_ds)},
                     {"ten": "Ngày lễ, Tết", "kwh": float(T_le.sum()), "co_so_do": bool(le_do.any())}],
             "tuan_dien_hinh": float(muc.sum()), "thay_the": thay_the + [f"Ngày lễ, Tết dùng {nguon_le}."],
             "thang_muon": [m + 1 for m in range(12) if m not in thang_do],
             "mau": {**{THU[w]: [round(float(x), 4) for x in T[w]] for w in range(7)}, "Ngày lễ, Tết": [round(float(x), 4) for x in T_le]} if k == 24 else None}
    lam_do = [w for w in range(7) if lam_viec[w]]
    nghi_do = [w for w in range(7) if not lam_viec[w]]
    do = {"ty_nghi": float(muc[nghi_do].mean() / muc[lam_do].mean()) if nghi_do and lam_do and muc[lam_do].mean() else None,
          "dinh": float(np.nanmax(M)), "ban_ngay": float(T[:, 6:18].sum() / T.sum() * 100) if k == 24 and T.sum() else None,
          "he_so_tai": float(np.nanmean(M) / np.nanmax(M)) if k == 24 else None}
    return so_bo, buoc2, {"lech_tuan": lech, "dot_xuat": [], "so_dot_xuat": 0}, do


def _chuan_ghep(M, d0, lam_viec, ngay_nghi, nam, lich, ds_ngay, he_so, thang_nam, dang, cach):
    """Cách chuẩn hóa điện năng ngày × dạng, hoặc ghép ngày đo thật. Chỉ dùng ngày đủ 24 giờ."""
    k = M.shape[1]
    idx = np.flatnonzero((~np.isnan(M)).all(axis=1))
    if len(idx) < 7:
        raise ValueError("Có ít hơn 7 ngày đủ số liệu cả ngày. Hãy dùng cách Mẫu 24 giờ theo thứ.")
    ngay = [d0 + timedelta(int(i)) for i in idx]
    X = M[idx]
    E = X.sum(axis=1)
    thang = np.array([d.month - 1 for d in ngay])
    thu = np.array([d.weekday() for d in ngay])
    nam_thang = np.array([d.year * 12 + d.month for d in ngay])
    lop = _lop_do(ngay, lam_viec, ngay_nghi, nam)
    muc_lam = {}
    for t in np.unique(nam_thang):
        e = E[(nam_thang == t) & (lop == 0)]
        if len(e):
            muc_lam[t] = float(np.median(e))
    tham_chieu = np.array([muc_lam.get(t, np.nan) for t in nam_thang])
    dot_xuat = (lop == 0) & (E < NGHI_DOT_XUAT * tham_chieu)
    lop[dot_xuat] = 2
    L, co_L = np.zeros((3, 12)), np.zeros((3, 12), bool)
    for c in range(3):
        for m in range(12):
            o = (lop == c) & (thang == m)
            if o.any():
                L[c, m], co_L[c, m] = E[o].mean(), True
    if not co_L[0].any():
        raise ValueError("Số đo không có ngày làm việc nào theo lịch đã chọn. Hãy kiểm tra các thứ làm việc trong tuần ở tab 6.")
    L[0], muon = _gan(L[0], co_L[0], he_so)
    P = _chuan(X)
    nen_lam = _chuan(P[lop == 0].mean(axis=0))
    thay_the = []
    for c in (1, 2):
        if co_L[c].any():
            L[c] = _gan(L[c], co_L[c], he_so)[0]
    for c, khac in ((1, 2), (2, 1)):
        if not co_L[c].any():
            if co_L[khac].any():
                L[c] = L[khac]
                thay_the.append(f"Số đo không có {LOP[c].lower()}; lấy theo {LOP[khac].lower()}.")
            else:
                ty = 24 * float(np.sort(nen_lam)[:4].mean()) if k == 24 else 0.3
                L[c] = L[0] * ty
                thay_the.append(f"Số đo không có ngày nghỉ nào; ngày nghỉ lấy bằng tải nền ({_s(ty * 100)}% điện năng ngày làm việc).")
    r = E / L[0][thang]
    F = np.ones(7)
    for w in range(7):
        o = (lop == 0) & (thu == w)
        if o.any():
            F[w] = r[o].mean()
    F /= r[lop == 0].mean()
    if k == 24:
        Pm = np.zeros((3, 12, 24))
        for c in range(3):
            o_c = lop == c
            chung = _chuan(P[o_c].mean(axis=0)) if o_c.any() else (nen_lam if c == 0 else np.full(24, 1 / 24))
            for m in range(12):
                o = o_c & (thang == m)
                Pm[c, m] = _chuan(P[o].mean(axis=0)) if o.sum() >= 3 else chung
        Pw = np.ones((7, 24))
        for w in range(7):
            o = (lop == 0) & (thu == w)
            if o.sum() >= 3:
                Pw[w] = _chuan(P[o].mean(axis=0)) / np.maximum(nen_lam, 1e-9)
    muc_thu = [float(E[thu == w].mean()) if (thu == w).any() else None for w in range(7)]
    buoc2 = {"cach": cach, "tuan": [{"thu": THU[w], "lam": bool(lam_viec[w]), "so_ngay": int((thu == w).sum()), "kwh": muc_thu[w],
                                     "he_so": float(F[w]) if lam_viec[w] else None} for w in range(7)],
             "muc": [{"ten": LOP[c], "kwh": float(L[c].mean()), "co_so_do": bool(co_L[c].any())} for c in range(3)],
             "tuan_dien_hinh": float(sum(L[0].mean() * F[w] if lam_viec[w] else L[1].mean() for w in range(7))), "thay_the": thay_the,
             "thang_muon": muon, "mau": None}
    ngay_thang = np.array([d.day for d in ngay])
    so_bo = np.empty((365, 24))
    for i, ngay_i in enumerate(ds_ngay):
        c, m, w = lich[i], thang_nam[i], ngay_i.weekday()
        if cach == "ghep":
            kc = np.abs(thang - m)
            kc = np.minimum(kc, 12 - kc)
            j = int(np.argmin(PHAT[c][lop] + kc * 1000 + (thu != w) * (500 if c == 0 else 200) + np.abs(ngay_thang - ngay_i.day) * 10 - idx / (len(M) + 1)))
            e = E[j] * he_so[m] / he_so[thang[j]]
            so_bo[i] = (P[j] if k == 24 else dang[i]) * e
        else:
            e = L[c, m] * (F[w] if c == 0 else 1)
            so_bo[i] = _chuan(Pm[c, m] * (Pw[w] if c == 0 else 1)) * e if k == 24 else dang[i] * e
    buoc3 = {"lech_tuan": _lech_tuan(muc_thu, lam_viec), "dot_xuat": [ngay[i].isoformat() for i in np.flatnonzero(dot_xuat)][:30], "so_dot_xuat": int(dot_xuat.sum())}
    do = {"ty_nghi": float(E[lop > 0].mean() / E[lop == 0].mean()) if (lop > 0).any() else None, "dinh": float(X.max()),
          "ban_ngay": float(X[:, 6:18].sum() / X.sum() * 100) if k == 24 else None, "he_so_tai": float(X.mean() / X.max()) if k == 24 else None}
    return so_bo, buoc2, buoc3, do, lop, ngay


def dung(tho, lam_viec, ngay_nghi, he_so, nen=None, cach="mau_thu", muc_tieu=None, nam=tai_8760.NAM, bo_ngay=()):
    """tho: số đo đã lưu ở tab 1. ngay_nghi: tập (tháng, ngày) nghỉ lễ của năm nam. nen: hàm trả về dạng 365 × 24
    (chỉ cần với số đo theo ngày). muc_tieu: None | {"kieu": "nam", "kwh"} | {"kieu": "thang", "thang": {tháng: kWh}}.
    bo_ngay: các ngày đo (yyyy-mm-dd) người dùng không muốn dùng. Trả về (8760 kW, thông tin các bước)."""
    try:
        d0 = date.fromisoformat(tho["bat_dau"])
        g = tho["gia_tri"]
        k = 24 if tho["kieu"] == "gio" else 1
        if not isinstance(g, list) or not 7 * k <= len(g) <= D.TOI_DA_NGAY * 24 or len(g) % k:
            raise ValueError
        M = np.array([np.nan if x is None else float(x) for x in g]).reshape(-1, k)
    except (KeyError, TypeError, ValueError):
        raise ValueError("Dữ liệu đo thô đã lưu bị hỏng. Hãy tải lại file ở tab 1.")
    co = ~np.isnan(M)
    if (M[co] < 0).any() or not np.isfinite(M[co]).all():
        raise ValueError("Dữ liệu đo thô có giá trị không hợp lệ.")
    bo = set(bo_ngay or ())
    da_bo = [(d0 + timedelta(i)).isoformat() for i in range(len(M)) if (d0 + timedelta(i)).isoformat() in bo]
    for s in da_bo:
        M[(date.fromisoformat(s) - d0).days] = np.nan
    ds_ngay = tai_8760.ngay_nam(nam)
    lich = tai_8760.lich_nam(lam_viec, ngay_nghi, nam)
    thang_nam = np.array([d.month - 1 for d in ds_ngay])
    dang = None if k == 24 else _chuan(nen())
    idx = np.flatnonzero((~np.isnan(M)).any(axis=1))
    if len(idx) < 7:
        raise ValueError("Dữ liệu đo thô có ít hơn 7 ngày có số liệu.")
    ngay = [d0 + timedelta(int(i)) for i in idx]
    if cach in ("chuan", "ghep"):
        so_bo, buoc2, b3, do, lop, ngay_lop = _chuan_ghep(M, d0, lam_viec, ngay_nghi, nam, lich, ds_ngay, he_so, thang_nam, dang, cach)
    else:
        cach = "mau_thu"
        lop = ngay_lop = None
        lop = _lop_do(ngay, lam_viec, ngay_nghi, nam)
        ngay_lop = ngay
        so_bo, buoc2, b3, do = _mau_thu(M[idx], ngay, lop, lam_viec, lich, ds_ngay, he_so, thang_nam, dang)
    le_do = sorted(d.strftime("%d/%m/%Y") for d, c in zip(ngay_lop, lop) if c == 2 and d.isoformat() not in b3["dot_xuat"])
    buoc3 = {**b3, "lop": [{"ten": LOP[c], "so_ngay": int((lop == c).sum())} for c in range(3)], "le_do": le_do, "bo_ngay": da_bo}
    p0 = so_bo.ravel().copy()
    thang_bo = [float(so_bo[thang_nam == m].sum()) for m in range(12)]
    buoc4 = {"cach": cach, "nam": float(p0.sum()), "dinh": float(p0.max()), "thang": thang_bo}

    # ---------- Bước 5: hiệu chỉnh theo hóa đơn ----------
    he = np.ones(12)
    mt = muc_tieu or {}
    if mt.get("kieu") == "thang" and mt.get("thang"):
        hd = mt["thang"]
        co_hd = [m for m in range(12) if (m + 1) in hd]
        chung = sum(hd[m + 1] for m in co_hd) / sum(thang_bo[m] for m in co_hd)
        for m in range(12):
            he[m] = hd[m + 1] / thang_bo[m] if (m + 1) in hd else chung
    elif mt.get("kieu") == "nam" and mt.get("kwh"):
        he[:] = mt["kwh"] / buoc4["nam"]
    else:
        mt = {}
    so_bo *= he[thang_nam][:, None]
    p = so_bo.ravel()
    bang5 = [{"thang": m + 1, "so_bo": thang_bo[m], "hoa_don": mt["thang"].get(m + 1) if mt.get("kieu") == "thang" else None,
              "he_so": float(he[m]), "sau": float(so_bo[thang_nam == m].sum())} for m in range(12)]
    buoc5 = {"kieu": mt.get("kieu", "khong"), "muc_tieu": mt.get("kwh"), "thang": bang5, "he_so_tb": float(p.sum() / max(p0.sum(), 1e-9))}

    # ---------- Bước 6: kiểm tra ----------
    kt = []
    hop_le = len(p) == 8760 and np.isfinite(p).all() and (p >= 0).all()
    kt.append(("Đủ 8760 giờ, không có ô trống, số âm", f"{_s(len(p))} giờ, nhỏ nhất {_s(np.nanmin(p), 1)} kW, lớn nhất {_s(np.nanmax(p), 1)} kW" if hop_le else "Có giờ trống hoặc số âm", hop_le))
    if buoc5["kieu"] == "nam":
        lech = abs(p.sum() - mt["kwh"]) / mt["kwh"] * 100
        kt.append(("Tổng năm khớp hóa đơn", f"{_s(p.sum())} / {_s(mt['kwh'])} kWh, lệch {_s(lech, 2)}%", lech < 0.5))
    if buoc5["kieu"] == "thang":
        lech = max(abs(x["sau"] - x["hoa_don"]) / x["hoa_don"] * 100 for x in bang5 if x["hoa_don"])
        thieu = [x["thang"] for x in bang5 if not x["hoa_don"]]
        kt.append(("Từng tháng khớp hóa đơn", f"lệch lớn nhất {_s(lech, 2)}%" + (f"; tháng {', '.join(map(str, thieu))} chưa có hóa đơn, nhân hệ số chung" if thieu else ""), lech < 0.5))
    if buoc5["kieu"] != "khong":
        ngoai = [x["thang"] for x in bang5 if not 1 / 3 <= x["he_so"] <= 3]
        kt.append(("Hệ số hiệu chỉnh từng tháng", f"Từ {_s(he.min(), 3)} đến {_s(he.max(), 3)}" + (
            f". Tháng {', '.join(map(str, ngoai))} lệch hơn 3 lần so với mẫu đo: kiểm tra đơn vị, cột số liệu, công tơ có đo toàn bộ tải không" if ngoai else ""), None if not ngoai else False))
    so_ngay = [int((lich == c).sum()) for c in range(3)]
    kt.append((f"Lịch năm {nam}", f"{so_ngay[0]} ngày làm việc, {so_ngay[1]} ngày nghỉ trong tuần, {so_ngay[2]} ngày lễ, Tết", None))
    pd = so_bo.sum(axis=1)
    if so_ngay[0] and (so_ngay[1] + so_ngay[2]):
        ra_ty = pd[lich > 0].mean() / pd[lich == 0].mean()
        kt.append(("Điện ngày nghỉ so với ngày làm việc", f"tải dựng ra {_s(ra_ty * 100)}%" + (f", số đo {_s(do['ty_nghi'] * 100)}%" if do["ty_nghi"] else ""), None))
    lech_tuan = buoc3["lech_tuan"]
    kt.append(("Lịch tuần khớp với số đo", "Các thứ chọn làm việc, nghỉ có mức điện đo được phù hợp" if not lech_tuan else " ".join(lech_tuan), not lech_tuan))
    if k == 24:
        ty = p.max() / (do["dinh"] * buoc5["he_so_tb"])
        kt.append(("Công suất đỉnh so với số đo", f"{_s(p.max(), 1)} kW; đỉnh giờ đo được {_s(do['dinh'], 1)} kW" + (
            ". Mẫu lấy trung bình nên đỉnh thấp hơn; nếu định cỡ pin, inverter theo đỉnh, chọn cách ghép ngày đo thật" if ty < 0.85 else ""), None))
        nd_ra = so_bo[:, 6:18].sum() / so_bo.sum() * 100
        kt.append(("Phần dùng ban ngày 6h-18h", f"tải dựng ra {_s(nd_ra, 1)}%, số đo {_s(do['ban_ngay'], 1)}%", None))
        kt.append(("Hệ số tải (trung bình / đỉnh)", f"tải dựng ra {_s(p.mean() / p.max(), 2)}, số đo {_s(do['he_so_tai'], 2)}", None))
    muon = buoc2["thang_muon"]
    kt.append(("Tháng có số đo", "Đủ 12 tháng" if not muon else f"Tháng {', '.join(map(str, muon))} không có số đo, dùng cùng mẫu" + (
        " rồi hiệu chỉnh theo hóa đơn" if buoc5["kieu"] == "thang" else " nhân hệ số mùa (ước tính); nên nhập điện năng hóa đơn từng tháng"), True if not muon or buoc5["kieu"] == "thang" else False))
    tt = {"nam_lich": nam, "ngay_dung": int(len(idx)), "thang_uoc": muon, "buoc2": buoc2, "buoc3": buoc3, "buoc4": buoc4, "buoc5": buoc5,
          "kiem_tra": [{"ten": a, "ket_qua": b, "dat": None if c is None else bool(c)} for a, b, c in kt], "lam_sach": tho.get("lam_sach")}
    return p, tt
