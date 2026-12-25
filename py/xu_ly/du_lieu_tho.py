"""Đọc dữ liệu đo thô (Excel, CSV) và dựng tải 8760 giờ cho HOMER từ số đo thật.

Đọc được:
- số đo theo từng 1, 2, 3, 5, 10, 15, 20, 30 hoặc 60 phút (mọi bước chia hết 60 phút): một cột ngày giờ, hoặc
  một cột ngày và một cột giờ. Số đo dưới 60 phút được tự gộp thành từng giờ;
- bảng ngang: mỗi dòng một ngày, 24, 48 hoặc 96 cột số liệu;
- điện năng từng ngày hoặc từng tháng.
Số liệu có thể là kWh (Wh) mỗi khoảng, kW (W) trung bình, hoặc chỉ số công tơ cộng dồn.

Ở đây làm bước 1 (làm sạch, bỏ điểm kỳ dị). Các bước 2 đến 6 (chuẩn hóa ngày, tuần, ghép lịch nghỉ, tải sơ bộ,
hiệu chỉnh theo hóa đơn, kiểm tra) nằm ở chuan_hoa.py.
"""
import csv
import io
import json
import math
import re
from datetime import date, datetime, time, timedelta

import numpy as np
from openpyxl import load_workbook

from . import tai_8760
from . import tinh_cong_suat as T
from .boc_tach import hoa_don

TOI_DA_DONG = 600_000            # số đo 1 phút trong hơn một năm
TOI_DA_COT = 120
TOI_DA_NGAY = 731                # giữ tối đa 2 năm gần nhất
LAP_GIO = 3                      # lỗ hổng tối đa 3 giờ liền thì nội suy, dài hơn thì bỏ cả ngày
BUOC = (1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60)      # phút, đều chia hết 60 nên gộp đúng vào từng giờ
K_KY_DI = 8                      # điểm kỳ dị: vượt trung vị cùng thứ, cùng giờ quá 8 lần độ lệch MAD ...
K_GAP = 1.5                      # ... và quá 1,5 lần mức thường của giờ đó
GOC = datetime(2000, 1, 1)
TET = tai_8760.TET
DON_VI = {"kwh": "kWh trong mỗi khoảng đo", "kw": "kW trung bình của khoảng đo", "wh": "Wh trong mỗi khoảng đo", "w": "W trung bình của khoảng đo",
          "chi_so": "Chỉ số công tơ cộng dồn (kWh)"}
TEN_BUOC = {1440: "theo ngày", 43200: "theo tháng"}

RE_NGAY = re.compile(r"(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T,]+(\d{1,2})[:hH](\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([AaPp][Mm])?)?")
RE_GIO = re.compile(r"(\d{1,2})[:hH](\d{2})(?::(\d{2}))?(\s*[-–]\s*\d{1,2}[:hH]\d{2}(?::\d{2})?)?")
RE_THANG = re.compile(r"(?:[Tt]h[aá]ng\s*|[Tt])?(\d{1,2})\s*[/.-]\s*(\d{4})|(\d{4})[/.-](\d{1,2})")
RE_COT_GIO = re.compile(r"gi[oờ]|hour|^h$|khung")
RE_STT = re.compile(r"(stt|tt|no\.?|số\s*tt|id|mã.*|n[aă]m|th[aá]ng|ng[aà]y|gi[oờ]|year|month|day|hour|date|time)")
RE_TONG = re.compile(r"t[oổ]ng|total|c[oộ]ng|sum|max|min|trung\s*b[iì]nh|average|^tb$")


# ---------------------------------------------------------------- Đọc ô
def _so(v):
    """Số trong ô; chấp nhận dấu phẩy thập phân kiểu Việt Nam."""
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    if not isinstance(v, str):
        return None
    s = v.strip().replace("\xa0", "").replace(" ", "")
    if not re.fullmatch(r"[-+]?[\d.,]*\d[\d.,]*", s):
        return None
    if "," in s and "." in s:
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif s.count(",") > 1:
        s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    elif s.count(".") > 1:
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


def _ngay(a, b, c, dmy):
    if len(a) == 4:
        return int(a), int(b), int(c)
    if len(c) not in (2, 4):
        return None
    y = int(c) + (2000 if len(c) == 2 else 0)
    return (y, int(b), int(a)) if dmy else (y, int(a), int(b))


def _o(v, dmy):
    """Phân loại ô: ('tg', datetime) | ('gio', phút trong ngày) | ('thang', ngày 1 của tháng) | None.

    dmy None: thử ngày/tháng trước, sai thì thử tháng/ngày (chỉ dùng lúc dò cột)."""
    if isinstance(v, datetime):
        if v.year < 1901:                     # Excel lưu giờ thuần dạng ngày 30/12/1899
            return ("gio", v.hour * 60 + v.minute + v.second / 60)
        return ("tg", v.replace(tzinfo=None, microsecond=0))
    if isinstance(v, date):
        return ("tg", datetime(v.year, v.month, v.day))
    if isinstance(v, time):
        return ("gio", v.hour * 60 + v.minute + v.second / 60)
    if not isinstance(v, str):
        return None
    s = v.strip()
    m = RE_NGAY.fullmatch(s)
    if m:
        a, b, c, hh, mm, ss, ap = m.groups()
        for thu in ([True, False] if dmy is None else [dmy]):
            ymd = _ngay(a, b, c, thu)
            try:
                t = datetime(*ymd)
            except (TypeError, ValueError):
                continue
            if hh is not None:
                h = int(hh) % 12 + (12 if ap.lower() == "pm" else 0) if ap else int(hh)
                if h > 24 or int(mm) > 59:
                    return None
                t += timedelta(hours=h, minutes=int(mm), seconds=int(ss or 0))     # 24:00 thành 0:00 ngày sau
            return ("tg", t)
        return None
    m = RE_GIO.fullmatch(s)
    if m and int(m[1]) <= 24 and int(m[2]) < 60:
        return ("gio", int(m[1]) * 60 + int(m[2]) + int(m[3] or 0) / 60)
    m = RE_THANG.fullmatch(s)
    if m:
        k, y = (int(m[1]), int(m[2])) if m[1] else (int(m[4]), int(m[3]))
        if 1 <= k <= 12:
            return ("thang", datetime(y, k, 1))
    return None


def _dmy(cot):
    """Ngày viết kiểu ngày/tháng (Việt Nam) hay tháng/ngày: nhìn số nào vượt quá 12."""
    for v in cot:
        m = RE_NGAY.fullmatch(v.strip()) if isinstance(v, str) else None
        if m and len(m[1]) != 4:
            if int(m[1]) > 12:
                return True
            if int(m[2]) > 12:
                return False
    return True


def _chu_cot(j):
    s = ""
    j += 1
    while j:
        j, r = divmod(j - 1, 26)
        s = chr(65 + r) + s
    return s


# ---------------------------------------------------------------- Đọc file
def _doc_file(du_lieu, ten):
    duoi = ten.lower().rsplit(".", 1)[-1]
    if duoi in ("xlsx", "xlsm"):
        try:
            wb = load_workbook(io.BytesIO(du_lieu), read_only=True, data_only=True)
        except Exception:
            raise ValueError("Không mở được file Excel. Hãy mở bằng Excel rồi lưu lại dạng .xlsx.")
        ra = []
        for ws in wb.worksheets:
            hang = []
            for r in ws.iter_rows(values_only=True):
                hang.append(r[:TOI_DA_COT])
                if len(hang) >= TOI_DA_DONG:
                    break
            ra.append((ws.title, hang))
        wb.close()
        return ra
    if duoi == "xls":
        raise ValueError("File .xls đời cũ chưa đọc được. Hãy mở bằng Excel rồi lưu lại dạng .xlsx hoặc .csv.")
    if duoi in ("csv", "txt"):
        for ma in ("utf-8-sig", "cp1258", "latin-1"):
            try:
                chu = du_lieu.decode(ma)
                break
            except UnicodeDecodeError:
                continue
        mau = chu[:20000]
        try:
            dau = csv.Sniffer().sniff(mau, delimiters=",;\t|").delimiter
        except csv.Error:
            dau = max(";\t,|", key=mau.count)
        hang = []
        for r in csv.reader(io.StringIO(chu), delimiter=dau):
            hang.append(r[:TOI_DA_COT])
            if len(hang) >= TOI_DA_DONG:
                break
        return [("CSV", hang)]
    raise ValueError("Chỉ đọc được file .xlsx, .xlsm, .csv hoặc .txt.")


def _mau(ds, n=800):
    return ds if len(ds) <= n else [ds[i] for i in np.linspace(0, len(ds) - 1, n).astype(int)]


def _phan_tich(hang):
    """Tìm cột thời gian, cột giờ, các cột số liệu và kiểu bảng (dọc hay ngang)."""
    hang = [list(r) for r in hang if r and any(x not in (None, "") for x in r)]
    if len(hang) < 3:
        raise ValueError("Trang này gần như trống.")
    w = max(map(len, hang))
    hang = [r + [None] * (w - len(r)) for r in hang]
    mau = _mau(hang)
    dem = [sum(1 for r in mau if (x := _o(r[j], None)) and x[0] in ("tg", "thang")) for j in range(w)]
    tc = int(np.argmax(dem))
    if dem[tc] < max(3, 0.2 * len(mau)):
        raise ValueError("Không tìm thấy cột ngày giờ. Cột thời gian cần ghi dạng ngày/tháng/năm (có thể kèm giờ:phút).")
    dmy = _dmy(r[tc] for r in hang)
    o_t = [_o(r[tc], dmy) for r in hang]
    dong = [i for i, x in enumerate(o_t) if x and x[0] in ("tg", "thang")]
    tren = range(dong[0] - 1, max(-1, dong[0] - 8), -1)
    td = next((hang[i] for i in tren if sum(isinstance(x, str) and x.strip() != "" for x in hang[i]) >= 2), [None] * w)
    ten = [str(td[j]).strip() if td[j] not in (None, "") else f"Cột {_chu_cot(j)}" for j in range(w)]
    chu_tren = " ".join(str(x) for i in tren for x in hang[i] if isinstance(x, str))
    md = [hang[i] for i in _mau(dong)]

    hc, gio_so, moc = None, False, None
    for j in range(w):
        if j != tc and sum(1 for r in md if (x := _o(r[j], dmy)) and x[0] == "gio") >= 0.8 * len(md):
            hc = j
            if any(isinstance(r[j], str) and RE_GIO.fullmatch(r[j].strip()) and RE_GIO.fullmatch(r[j].strip())[4] for r in md):
                moc = "dau"            # ghi dạng khoảng "00:00-00:30": lấy đầu khoảng
            break
    if hc is None:
        for j in range(w):
            if j != tc and RE_COT_GIO.search(ten[j].lower()):
                v = [_so(r[j]) for r in md]
                if all(x is not None and x == int(x) and 0 <= x <= 24 for x in v):
                    hc, gio_so = j, True
                    moc = "cuoi" if min(v) >= 1 and max(v) == 24 else "dau"     # giờ 1-24 là giờ kết thúc
                    break
    so_cot = [j for j in range(w) if j not in (tc, hc) and sum(_so(r[j]) is not None for r in md) >= 0.5 * len(md) and not RE_STT.fullmatch(ten[j].lower())]
    if not so_cot:
        raise ValueError("Không tìm thấy cột số liệu bên cạnh cột thời gian.")
    chi_ngay = all(o_t[i][0] == "thang" or o_t[i][1].time() == time(0) for i in dong)
    ngang = [j for j in so_cot if not RE_TONG.search(ten[j].lower())]
    la_ngang = chi_ngay and hc is None and len(ngang) >= 24
    if la_ngang:
        ngang = ngang[:96 if len(ngang) >= 96 else 48 if len(ngang) >= 48 else 24]
    return {"hang": hang, "dong": dong, "o_t": o_t, "tc": tc, "hc": hc, "gio_so": gio_so, "moc": moc, "dmy": dmy, "ten": ten, "chu_tren": chu_tren,
            "so_cot": so_cot, "ngang": ngang if la_ngang else None}


# ---------------------------------------------------------------- Chuỗi số liệu
def _chuoi(p, cot):
    """(giây kể từ 2000, giá trị) đã sắp xếp; bảng ngang trải ra thành từng khoảng."""
    hang, o_t, tg, v = p["hang"], p["o_t"], [], []
    if p["ngang"]:
        k = len(p["ngang"])
        for i in p["dong"]:
            d = o_t[i][1]
            for q, j in enumerate(p["ngang"]):
                x = _so(hang[i][j])
                if x is not None:
                    tg.append((d - GOC).total_seconds() + q * 86400 / k)
                    v.append(x)
        return np.array(tg), np.array(v), False
    hc = p["hc"]
    la_thang = False
    for i in p["dong"]:
        x = _so(hang[i][cot])
        if x is None:
            continue
        loai, t = o_t[i]
        la_thang |= loai == "thang"
        if hc is not None:
            g = _so(hang[i][hc]) if p["gio_so"] else (_o(hang[i][hc], p["dmy"]) or (None, None))[1]
            if g is None:
                continue
            g = g * 60 if p["gio_so"] else g
            if not isinstance(g, (int, float)):
                continue
            t = datetime(t.year, t.month, t.day) + timedelta(minutes=g)
        tg.append((t - GOC).total_seconds())
        v.append(x)
    return np.array(tg), np.array(v), la_thang


def _doan_don_vi(ten, v):
    t = ten.lower()
    if re.search(r"ch[iỉ]\s*s[oố]|index|reading|c[oộ]ng\s*d[oồ]n|l[uũ]y\s*k[eế]", t):
        return "chi_so"
    if len(v) > 10 and np.mean(np.diff(v) >= 0) >= 0.98 and np.mean(np.diff(v) > 0) >= 0.3 and np.median(v) > 20 * max(np.median(np.abs(np.diff(v))), 1e-9):
        return "chi_so"
    if re.search(r"kwh|kw\.h|k\s*wh", t):
        return "kwh"
    if re.search(r"(?<![kmg])wh", t):
        return "wh"
    if re.search(r"kw|c[oô]ng\s*su[aấ]t|power|demand|\bp\b", t):
        return "kw"
    if re.search(r"\bw\b", t):
        return "w"
    return "kwh"


def _buoc(tg):
    """Khoảng cách giữa các mốc (phút)."""
    d = np.diff(tg) / 60
    d = d[d > 0]
    if not len(d):
        raise ValueError("Chỉ có một mốc thời gian.")
    m = float(np.median(d))
    if m >= 27 * 1440:
        return 43200
    for b in (*BUOC, 1440):
        if abs(m - b) <= 0.1 * b:
            return b
    raise ValueError(f"Các mốc thời gian cách nhau khoảng {m:.1f} phút. Chỉ đọc được số đo 1, 2, 3, 5, 10, 15, 20, 30, 60 phút, theo ngày hoặc theo tháng.")


def _theo_gio(tg, v, buoc, don_vi, moc):
    """Gộp số đo thành ma trận (số ngày, 24) kWh mỗi giờ, NaN ở giờ thiếu. Trả về (ngày đầu, ma trận, số khoảng bị loại).

    Giờ đủ số đo: kWh = tổng điện năng các khoảng đo trong giờ. Giờ thiếu một phần số đo: lấy trung bình các số đo có
    rồi quy ra cả giờ (với số đo kW thì đúng bằng trung bình cộng các số kW trong giờ, như cách tính tay bằng AVERAGE
    trong Excel). Giờ không có số đo nào thì để trống."""
    loai = 0
    if don_vi == "chi_so":
        gap = np.diff(tg)
        e = np.diff(v)
        tot = (gap > 0) & (gap <= 1.5 * buoc * 60) & (e >= 0)        # mốc lệch vài giây vẫn dùng được
        loai = int((~tot).sum())
        bd, e = tg[:-1][tot], e[tot]
    else:
        e = v * (buoc / 60 if don_vi in ("kw", "w") else 1) / (1000 if don_vi in ("w", "wh") else 1)
        bd = tg - (buoc * 60 if moc == "cuoi" else 0)
    ngay0 = (GOC + timedelta(seconds=float(bd.min()))).date()
    goc = (datetime.combine(ngay0, time()) - GOC).total_seconds()
    h = ((bd - goc) // 3600).astype(int)
    n = (h.max() // 24 + 1) * 24
    tong, dem = np.zeros(n), np.zeros(n)
    np.add.at(tong, h, e)
    np.add.at(dem, h, 1)
    can = 60 // buoc
    gio = np.where(dem > 0, tong * can / np.maximum(dem, 1), np.nan)
    co = dem[int(h.min()):int(h.max()) + 1]
    return ngay0, gio.reshape(-1, 24), loai, {"thieu_mot_phan": int(((co > 0) & (co < can * 0.95)).sum()), "trong": int((co == 0).sum())}


def _noi_suy(M):
    """Nội suy tuyến tính các lỗ hổng ngắn (tối đa LAP_GIO giờ liền). Trả về (ma trận, số giờ đã nội suy)."""
    gio = M.ravel().copy()
    n, thieu, so = len(gio), np.isnan(gio), 0
    if thieu.any() and (~thieu).sum() >= 2:
        x = np.arange(n)
        noi = np.interp(x, x[~thieu], gio[~thieu])
        i = 0
        while i < n:
            if thieu[i]:
                j = i
                while j < n and thieu[j]:
                    j += 1
                if 0 < i and j < n and j - i <= LAP_GIO:
                    gio[i:j] = noi[i:j]
                    so += j - i
                i = j
            else:
                i += 1
    return gio.reshape(M.shape), so


def _lam_sach(d0, M):
    """Bước 1: bỏ điểm kỳ dị. M (số ngày, 24) hoặc (số ngày, 1). Điểm bị bỏ thành NaN để nội suy hoặc bỏ ngày.

    - Ngày đứng số: cả 24 giờ cùng một giá trị (công tơ treo, số điền bù) và tổng ngày lệch quá 50% so với trung vị
      các ngày cùng thứ.
    - Điểm vọt: lớn hơn trung vị của các giờ cùng thứ, cùng giờ quá K_KY_DI lần MAD và quá K_GAP lần mức thường.
    - Mất số giữa chừng: một giờ bằng 0 nằm giữa hai giờ có tải bình thường (chỉ với số đo từng giờ).
    """
    M = M.copy()
    n, k = M.shape
    thu = np.array([(d0 + timedelta(i)).weekday() for i in range(n)])
    tb = float(np.nanmean(M)) if (~np.isnan(M)).any() else 0.0
    ds, dung_so = [], 0
    if k == 24:
        du = ~np.isnan(M).any(axis=1)
        tong = np.where(du, np.nansum(M, axis=1), np.nan)
        for i in np.flatnonzero(du & (np.ptp(np.nan_to_num(M), axis=1) == 0)):
            cung = tong[(thu == thu[i]) & du]
            if abs(M[i, 0] * 24 - np.nanmedian(cung)) > 0.5 * np.nanmedian(cung):      # khác hẳn các ngày cùng thứ
                ds.append((i, None, float(M[i, 0]), float(np.nanmedian(cung) / 24), "Cả ngày một giá trị (công tơ đứng số hoặc mất điện)"))
                M[i] = np.nan
                dung_so += 1
    goc = M.copy()
    muc = np.full((7, k), np.nan)
    ky_di = mat_so = 0
    for w in range(7):
        nhom = thu == w if (thu == w).sum() >= 4 else np.ones(n, bool)
        for h in range(k):
            c = goc[nhom, h]
            c = c[~np.isnan(c)]
            if len(c) < 4:
                continue
            med = float(np.median(c))
            muc[w, h] = med
            nguong = med + max(K_KY_DI * 1.4826 * float(np.median(np.abs(c - med))), K_GAP * max(med, 0.25 * tb))
            for i in np.flatnonzero((thu == w) & (goc[:, h] > nguong)):
                ds.append((i, h if k == 24 else None, float(goc[i, h]), med, "Vọt cao bất thường"))
                M[i, h] = np.nan
                ky_di += 1
    if k == 24:
        p = goc.ravel()
        for t in np.flatnonzero(p == 0):
            i, h = divmod(int(t), 24)
            m = muc[thu[i], h]
            if 0 < t < len(p) - 1 and m > 0.2 * tb and p[t - 1] > 0.3 * m and p[t + 1] > 0.3 * m:
                ds.append((i, h, 0.0, float(m), "Bằng 0 giữa hai giờ có tải (mất số)"))
                M[i, h] = np.nan
                mat_so += 1
    ds.sort(key=lambda x: -abs(x[2] - x[3]) / max(x[3], 1e-9))
    chi_tiet = [{"ngay": (d0 + timedelta(int(i))).isoformat(), "gio": h, "gia_tri": round(x, 3), "thuong": round(m, 3), "ly_do": l} for i, h, x, m, l in ds[:40]]
    return M, {"ky_di": ky_di, "mat_so": mat_so, "dung_so": dung_so, "chi_tiet": chi_tiet}


def _theo_ngay(tg, v, don_vi):
    ngay = [(GOC + timedelta(seconds=float(t))).date() for t in tg]
    if don_vi == "chi_so":
        e = {a: y - x for a, b, x, y in zip(ngay, ngay[1:], v, v[1:]) if (b - a).days == 1 and y >= x}
    else:
        e = dict(zip(ngay, v / (1000 if don_vi == "wh" else 1)))
    d0, d1 = min(e), max(e)
    return d0, np.array([[e.get(d0 + timedelta(i), np.nan)] for i in range((d1 - d0).days + 1)])


def _thang_do(d0, M):
    ra = {}
    for i, r in enumerate(M):
        d = d0 + timedelta(i)
        x = ra.setdefault((d.year, d.month), {"nam": d.year, "thang": d.month, "kwh": 0.0, "ngay_du": 0,
                                              "so_ngay": ((date(d.year + d.month // 12, d.month % 12 + 1, 1)) - date(d.year, d.month, 1)).days})
        if not np.isnan(r).any():
            x["kwh"] += float(r.sum())
            x["ngay_du"] += 1
    for x in ra.values():
        x["uoc"] = x["kwh"] / x["ngay_du"] * x["so_ngay"] if x["ngay_du"] else None
    return [ra[k] for k in sorted(ra)]


def _ap_dung(M):
    """Số đưa sang tab 1 và 2: kWh trung bình tháng, phần ban ngày 6h-18h, chia ba khung giờ."""
    tb = np.nanmean(M, axis=0)                 # trung bình từng giờ trên các ngày có số đo
    kwh = float(tb.sum() * 365 / 12)
    if M.shape[1] != 24:
        return {"kwh": kwh}
    return {"kwh": kwh, "ty_le_ngay": float(tb[6:18].sum() / tb.sum() * 100) if tb.sum() else 40.0}


def _tou(d0, M):
    ok = ~np.isnan(M).any(axis=1)
    ra = {}
    for bieu in ("moi", "cu"):
        lich, tong = T.lich_tou(bieu), dict.fromkeys(T.TOU, 0.0)
        for i in np.flatnonzero(ok):
            nua = np.repeat(M[i] / 2, 2)
            dong = lich[int((d0 + timedelta(int(i))).weekday() == 6)]
            for t in T.TOU:
                tong[t] += float(nua[dong == t].sum())
        ra[bieu] = {t: x / ok.sum() * 365 / 12 for t, x in tong.items()}
    return ra


def thang_lien(ds):
    """12 tháng khác nhau (đủ một năm)."""
    return len({x["thang"] for x in ds}) == 12


def _ket_thang(ra, ds):
    """Kết quả đọc khi file là điện năng từng tháng."""
    du, ds = ds, ds[-12:] if len(ds) > 12 and thang_lien(ds[-12:]) else ds        # nhiều năm: tính theo 12 tháng gần nhất
    return {**ra, "kieu": "thang", "bang_thang": None, "bang_du": du, "mo_ta": f"Điện năng theo tháng, {DON_VI[ra['don_vi']].split(' trong')[0]}", "tu": f"{ds[0]['thang']}/{ds[0]['nam']}", "den": f"{ds[-1]['thang']}/{ds[-1]['nam']}",
            "so_ngay": None, "ngay_du": None, "thang_do": [{**x, "ngay_du": None, "so_ngay": None, "uoc": x["kwh"]} for x in ds],
            "ap_dung": {"kwh": sum(x["kwh"] for x in ds) / len(ds)}, "du_lieu": {"kieu": "thang", "thang": ds}}


RE_COT_THANG = re.compile(r"th[aá]ng(\s*/\s*n[aă]m)?|month", re.I)
RE_COT_NAM = re.compile(r"n[aă]m|year", re.I)
RE_COT_KWH = re.compile(r"[km]\s*wh|đi[eệ]n\s*n[aă]ng|s[aả]n\s*l[uư][oợ]ng|h[oó]a\s*đ[oơ]n|ti[eê]u\s*th[uụ]", re.I)
RE_COT_BO = re.compile(r"m[oô]\s*ph[oỏ]ng|gh[eé]p|hi[eệ]u\s*ch[iỉ]nh|s[oơ]\s*b[oộ]|sau|tr[uư][oớ]c|t[yỷ]\s*l[eệ]|h[eệ]\s*s[oố]|trung\s*b[iì]nh|average|simul|ng[aà]y|day|đ/|vnđ|ti[eề]n", re.I)


def _nhan_thang(v):
    """(tháng, năm hoặc None, nhãn có ghi rõ là tháng) của một ô, hoặc None."""
    if isinstance(v, (datetime, date)):
        return (v.month, v.year, True) if v.day == 1 and v.year > 1950 else None
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return (int(v), None, False) if v == int(v) and 1 <= v <= 12 else None
    x = hoa_don._thang_chu(str(v))
    return (*x, not str(v).strip().isdigit()) if x else None


def bang_thang(bang):
    """Tìm bảng điện năng từng tháng (Tháng | ... | kWh) kèm trong file đo, thường ở trang khác. bang: [(tên trang, các hàng)].

    Trả về {"trang", "cot", "ds": [{"nam", "thang", "kwh"}]} của bảng có nhiều tháng nhất, hoặc None. Trang có nhiều bảng cùng tên cột,
    mỗi bảng một năm đặt cạnh nhau, thì gộp đủ các năm. Cần ít nhất 3 tháng liền nhau
    và cột kWh; bỏ các cột mô phỏng, hiệu chỉnh, trung bình ngày vì không phải số của hóa đơn."""
    tim = []
    for trang, hang in bang:
        hang = hang[:400]
        for c in range(min(60, max((len(r) for r in hang), default=0))):
            nh = [_nhan_thang(r[c]) if c < len(r) else None for r in hang]
            i = 0
            while i < len(hang):
                j = i
                while j < len(hang) and nh[j] and (j == i or (nh[j][0] == nh[j - 1][0] % 12 + 1)):
                    j += 1
                if j - i < 3 or j - i > 60:
                    i = max(j, i + 1)
                    continue
                dau = next((q for q in range(i - 1, max(-1, i - 4), -1) if sum(isinstance(x, str) and x.strip() != "" for x in hang[q]) >= 2), None)
                o = hang[dau] if dau is not None else ()
                chu = lambda k: re.sub(r"\s+", " ", str(o[k])).strip() if k < len(o) and o[k] is not None else ""
                if all(x[2] for x in nh[i:j]) or RE_COT_THANG.search(chu(c)):
                    for k in range(c + 1, min(len(o), c + 16)):
                        if k > c + 1 and RE_COT_THANG.fullmatch(chu(k)):
                            break                                    # sang bảng khác
                        if not RE_COT_KWH.search(chu(k)) or RE_COT_BO.search(chu(k)):
                            continue
                        he = 1000 if re.search(r"mwh", chu(k), re.I) else 1
                        v = [hoa_don.so_bang(x) if isinstance(x, str) and re.fullmatch(r"[\d.,]+", x.strip()) else _so(x) for x in (r[k] if k < len(r) else None for r in hang[i:j])]
                        so = [(n, x * he) for n, x in zip(nh[i:j], v) if x is not None and x > 0]
                        if len(so) < 3:
                            continue
                        nam = next((int(m[0]) for q in range(i - 1, max(-1, i - 8), -1) for x in hang[q] if isinstance(x, str) and (m := re.search(r"\b20\d\d\b", x))), None)
                        cn = next((q for q in range(c + 1, k) if RE_COT_NAM.fullmatch(chu(q))), None)
                        if cn is not None:                           # có cột năm riêng
                            so = [((t, n or (int(y) if (y := _so(r[cn]) if cn < len(r) else None) and 1990 <= y <= 2100 else None), g), x * he)
                                  for (t, n, g), x, r in zip(nh[i:j], v, hang[i:j]) if x is not None and x > 0]
                        ds, truoc = [], None
                        for (t, n, _), x in so:
                            n = n or (truoc[1] + (t < truoc[0]) if truoc and truoc[1] else nam)
                            ds.append({"nam": n, "thang": t, "kwh": round(float(x), 3)})
                            truoc = (t, n)
                        tim.append({"trang": trang, "cot": chu(k), "ds": ds})
                        break
                i = j
    if not tim:
        return None
    tot = max(tim, key=lambda b: len(b["ds"]))
    khoa = lambda b: {x["nam"] for x in b["ds"]}
    if None not in khoa(tot):
        for b in tim:
            if b is not tot and (b["trang"], b["cot"]) == (tot["trang"], tot["cot"]) and None not in khoa(b) and not khoa(b) & khoa(tot):
                tot["ds"] = sorted(tot["ds"] + b["ds"], key=lambda x: (x["nam"], x["thang"]))
    return tot


def doc(du_lieu, ten, tuy=""):
    """Đọc file, trả về số liệu đã chuẩn hóa để tab 1 hiển thị và tab 6 dựng tải 8760 giờ.

    tuy (JSON): trang, cot, don_vi, moc do người dùng chọn lại; thiếu thì tự đoán."""
    try:
        tuy = json.loads(tuy) if tuy else {}
    except ValueError:
        tuy = {}
    bang = _doc_file(du_lieu, ten)
    ket, loi = [], None
    for trang, hang in bang:
        try:
            ket.append((trang, _phan_tich(hang)))
        except ValueError as e:
            loi = loi or e
    thang_file = bang_thang(bang)
    if not ket:
        if thang_file:                        # file chỉ có bảng điện năng tháng, cột tháng ghi 1 đến 12
            nam = date.today().year - 1
            canh = [] if all(x["nam"] for x in thang_file["ds"]) else [f"Bảng không ghi năm, tạm lấy năm {nam}."]
            return _ket_thang({"file": ten, "trang": thang_file["trang"], "trang_ds": [thang_file["trang"]], "bang": "doc", "cot": [thang_file["cot"]], "cot_chon": 0, "don_vi": "kwh", "don_vi_ds": ["kwh"],
                               "moc": "dau", "co_moc": False, "buoc": 43200, "canh_bao": canh}, [{**x, "nam": x["nam"] or nam} for x in thang_file["ds"]])
        raise loi or ValueError("Không tìm thấy số liệu trong file.")
    trang, p = next((x for x in ket if x[0] == tuy.get("trang")), max(ket, key=lambda x: len(x[1]["dong"])))

    canh = []
    if p["ngang"]:
        cot_ds, cot = [f"{len(p['ngang'])} cột trong ngày ({p['ten'][p['ngang'][0]]} đến {p['ten'][p['ngang'][-1]]})"], None
    else:
        cot_ds = [p["ten"][j] for j in p["so_cot"]]
        chon = tuy.get("cot")
        if not isinstance(chon, int) or not 0 <= chon < len(cot_ds):
            uu = [i for i, t in enumerate(cot_ds) if re.search(r"kwh|kw|wh|đi[eệ]n\s*n[aă]ng|s[aả]n\s*l[uư][oợ]ng|c[oô]ng\s*su[aấ]t|t[aả]i|load|energy|power|p\s*giao|ch[iỉ]\s*s[oố]", t.lower())]
            chon = uu[0] if uu else 0
        cot = p["so_cot"][chon]
    tg, v, la_thang = _chuoi(p, cot)
    if len(tg) < 3:
        raise ValueError("Có quá ít dòng có cả thời gian và số liệu.")
    thu_tu = np.argsort(tg, kind="stable")
    tg, v = tg[thu_tu], v[thu_tu]
    _, dau = np.unique(tg, return_index=True)
    if len(dau) < len(tg):
        canh.append(f"Có {len(tg) - len(dau)} mốc thời gian bị trùng; chỉ giữ số đầu tiên của mỗi mốc.")
        tg, v = tg[dau], v[dau]
    xa = np.abs(tg - np.median(tg)) > 3 * 365 * 86400
    if xa.any():
        canh.append(f"Bỏ {xa.sum()} dòng có ngày cách xa phần còn lại hơn 3 năm (có thể gõ nhầm năm).")
        tg, v = tg[~xa], v[~xa]
    buoc = 43200 if la_thang else _buoc(tg)
    kieu = "thang" if buoc == 43200 else "ngay" if buoc == 1440 else "gio"
    ten_cot = cot_ds[0] if cot is None else p["ten"][cot]
    don_vi = tuy.get("don_vi") if tuy.get("don_vi") in DON_VI else _doan_don_vi(ten_cot + " " + (p["chu_tren"] if p["ngang"] else ""), v)
    if kieu != "gio" and don_vi in ("kw", "w"):
        don_vi = "kwh" if don_vi == "kw" else "wh"
    if kieu == "thang" and don_vi == "chi_so":
        don_vi = "kwh"
    if don_vi != "chi_so" and (v < 0).any():
        canh.append(f"Có {(v < 0).sum()} giá trị âm (có thể là điện phát ngược lên lưới). Đã coi là 0; tải cần nhập vào HOMER là điện tiêu thụ.")
        v = np.maximum(v, 0)
    moc = tuy.get("moc") if tuy.get("moc") in ("dau", "cuoi") else p["moc"]
    if moc is None:                           # mốc đầu tiên trong ngày là 0h30 (với số đo 30 phút) thì số ghi ở cuối khoảng
        moc = "cuoi" if kieu == "gio" and not p["ngang"] and round(tg[0] % 86400 / 60) == buoc else "dau"
    ra = {"file": ten, "trang": trang, "trang_ds": [t for t, _ in ket], "kieu": kieu, "bang": "ngang" if p["ngang"] else "doc", "cot": cot_ds,
          "cot_chon": 0 if cot is None else p["so_cot"].index(cot), "don_vi": don_vi,
          "don_vi_ds": [k for k in DON_VI if kieu == "gio" or k in ("kwh", "wh") or (kieu == "ngay" and k == "chi_so")],
          "moc": moc, "co_moc": kieu == "gio" and not p["ngang"] and don_vi != "chi_so", "buoc": buoc, "canh_bao": canh, "bang_thang": thang_file if kieu != "thang" else None}
    if kieu == "thang":
        e = v / (1000 if don_vi == "wh" else 1)
        thang = {}
        for t, x in zip(tg, e):
            d = GOC + timedelta(seconds=float(t))
            thang[(d.year, d.month)] = float(x)
        ds = [{"nam": y, "thang": k, "kwh": x} for (y, k), x in sorted(thang.items())]
        return _ket_thang(ra, ds)
    so_diem, gio_tt = len(tg), {"thieu_mot_phan": 0, "trong": 0}
    if kieu == "gio":
        d0, M, bo, gio_tt = _theo_gio(tg, v, buoc, don_vi, moc)
        if bo:
            canh.append(f"Bỏ {bo} khoảng có chỉ số công tơ giảm hoặc cách quãng quá xa.")
    else:
        d0, M = _theo_ngay(tg, v, don_vi)
    if len(M) > TOI_DA_NGAY:
        canh.append(f"Dữ liệu dài {len(M)} ngày; chỉ dùng {TOI_DA_NGAY} ngày gần nhất.")
        d0, M = d0 + timedelta(len(M) - TOI_DA_NGAY), M[-TOI_DA_NGAY:]
    # Bước 1. Mặc định giữ mọi số đo như cách xử lý tay (không bỏ giờ vọt cao, giờ thiếu lấy trung bình số đo có);
    # các điểm bất thường vẫn được dò và liệt kê để người dùng xem. Bật lam_sach thì mới bỏ và nội suy.
    co_sach = tuy.get("lam_sach") is True
    M_sach, sach = _lam_sach(d0, M)
    sach["giu"] = not co_sach
    sach["noi_suy"] = 0
    if co_sach:
        M = M_sach
        if kieu == "gio":
            M, sach["noi_suy"] = _noi_suy(M)
    sach.update(gio_tt)
    sach["gop"] = (f"{so_diem:,} số đo {buoc} phút đã được tự gộp thành {int((~np.isnan(M)).sum()):,} giờ có số liệu; công suất mỗi giờ là "
                   f"trung bình các số đo trong giờ đó").replace(",", ".") if kieu == "gio" and buoc < 60 else None
    ok = ~np.isnan(M).any(axis=1)
    co_so = (~np.isnan(M)).any(axis=1)
    if co_so.sum() < 7:
        raise ValueError("Cần số liệu của ít nhất 7 ngày để dựng tải. Hãy kiểm tra lại cột thời gian, cột số liệu và đơn vị.")
    if gio_tt["thieu_mot_phan"]:
        canh.append(f"{gio_tt['thieu_mot_phan']} giờ thiếu một phần số đo: lấy trung bình các số đo có trong giờ đó.")
    if gio_tt["trong"]:
        canh.append(f"{gio_tt['trong']} giờ không có số đo nào: để trống, mẫu tải của giờ đó lấy trung bình các ngày cùng thứ có số đo.")
    so_thang = len({(d0 + timedelta(int(i))).month for i in np.flatnonzero(co_so)})
    if so_thang < 12:
        canh.append(f"Số đo chỉ có {so_thang} tháng. Các tháng còn lại dùng cùng mẫu tải; " + ("tab 6 hiệu chỉnh theo bảng điện năng tháng có trong file." if thang_file else "nên hiệu chỉnh theo điện năng hóa đơn từng tháng ở tab 6."))
    ap = _ap_dung(M)
    if kieu == "gio" and ok.sum():
        ap["tou"] = _tou(d0, M)
    ten_bc = f"Số đo {buoc} phút" if buoc < 60 else "Số đo từng giờ" if buoc == 60 else "Điện năng theo ngày"
    gia_tri = [None if np.isnan(x) else round(float(x), 4) for x in M.ravel()]
    dv = DON_VI[don_vi] if kieu == "gio" else DON_VI[don_vi].replace("trong mỗi khoảng đo", "mỗi ngày")
    return {**ra, "mo_ta": f"{ten_bc}, {dv}" +(", bảng ngang mỗi dòng một ngày" if p["ngang"] else ""), "tu": d0.isoformat(), "den": (d0 + timedelta(len(M) - 1)).isoformat(),
            "so_ngay": len(M), "ngay_du": int(ok.sum()), "ngay_co": int(co_so.sum()), "thang_do": _thang_do(d0, M), "ap_dung": ap, "lam_sach": sach,
            "du_lieu": {"kieu": kieu, "bat_dau": d0.isoformat(), "gia_tri": gia_tri, "buoc": buoc,
                        "lam_sach": {k: sach[k] for k in ("ky_di", "mat_so", "dung_so", "noi_suy", "gop", "giu", "thieu_mot_phan", "trong")}}}
