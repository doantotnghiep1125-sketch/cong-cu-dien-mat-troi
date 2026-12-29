"""Đọc file kết quả xuất từ HOMER Pro và dựng số liệu cho báo cáo khách hàng.

Các file HOMER xuất được và công cụ đọc được (hai loại đầu là CSV hoặc Excel .xlsx):
- Time Series (Results > Time Series > Export): 8760 dòng, mỗi dòng một giờ (hoặc 15, 30 phút). Đây là file chính:
  có tải, điện mặt trời, mua và bán lưới từng giờ, nên tính được tiền điện theo đúng biểu giá EVN.
- Bảng kết quả tối ưu (Optimization Results > Export): mỗi dòng một phương án, dòng đầu là phương án tốt nhất.
  Cho biết công suất PV, pin, bộ đổi điện và chi phí mà HOMER chọn.
- Báo cáo (Simulation Details > Create Proposal), dạng PDF, DOCX, HTML, RTF: một hệ và hệ gốc. Mã ở bao_cao_homer.py.

Tên cột được nhận theo từ khóa tiếng Anh của HOMER, không phân biệt hoa thường, có hoặc không có đơn vị trong ngoặc.
"""
import csv
import io
import math
import re
from datetime import date, timedelta

import numpy as np

from . import bao_cao_homer, tinh_cong_suat as T
from .he_thong import so, _loai_dien

GIO = 8760
CO2 = 0.681              # tCO2/MWh, hệ số phát thải lưới điện Việt Nam 2024 (ĐH Bách khoa Hà Nội cùng Bộ NN và MT)
NAM_MAC_DINH = 2007

# vai trò -> các cụm từ (đã viết thường), ưu tiên theo thứ tự
CHUOI_GIO = {
    "tai": ("ac primary load served", "total electrical load served", "total load served", "ac primary load", "electrical load", "electric load", "primary load", "load"),
    "mua": ("grid purchases", "grid purchase", "energy purchased"),
    "ban": ("grid sales", "grid sale", "energy sold"),
    "xa": ("discharge power",),
    "nap": ("charge power",),
    "soc": ("state of charge",),
    "du": ("excess electrical production", "excess electricity"),
    "thieu": ("unmet electrical load", "unmet load"),
}
BO_PIN = ("maximum",)             # "Maximum Discharge Power" là giới hạn của pin, không phải công suất xả thật
BO_TAI = ("unmet", "deferrable", "thermal", "capacity", "shortage", "excess", "served by")


def _chuan(t):
    """(tên viết thường bỏ đơn vị, đơn vị)."""
    t = str(t or "").strip()
    dv = " ".join(re.findall(r"[(\[]([^)\]]*)[)\]]", t))
    return re.sub(r"\s+", " ", re.sub(r"[(\[][^)\]]*[)\]]", " ", t)).strip().lower(), dv.strip()


def so_file(x):
    """Đọc số kiểu 1,234.5 hoặc 1.234,5 hoặc 1234,5; ô trống hoặc chữ trả về None."""
    if x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x) if math.isfinite(x) else None
    s = re.sub(r"[\s$€₫%]|VND|đ", "", str(x).strip())
    if not s or not re.fullmatch(r"[-+]?[\d.,]+(e[-+]?\d+)?", s, re.I):
        return None
    if "," in s and "." in s:
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", "") if re.fullmatch(r"[-+]?\d{1,3}(,\d{3})+", s) else s.replace(",", ".")
    try:
        v = float(s)
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def _dong(du_lieu, ten):
    """Danh sách dòng (mỗi dòng là danh sách ô) từ CSV hoặc Excel."""
    if du_lieu[:2] == b"PK" or str(ten).lower().endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook
        w = load_workbook(io.BytesIO(du_lieu), read_only=True, data_only=True)
        s = max(w.worksheets, key=lambda s: s.max_row or 0)
        return [list(r) for r in s.iter_rows(values_only=True)]
    for ma in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            chu = du_lieu.decode(ma)
            if "\x00" not in chu:
                break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError("Không đọc được file. Hãy xuất lại từ HOMER dạng CSV.")
    dau = chu[:20000]
    try:
        tach = csv.Sniffer().sniff(dau, delimiters=",;\t").delimiter
    except csv.Error:
        tach = max(",;\t", key=dau.count)
    return [r for r in csv.reader(io.StringIO(chu), delimiter=tach)]


def _la_chu(o):
    return o not in (None, "") and so_file(o) is None


def _tim_tieu_de(dong):
    """Chỉ số dòng tiêu đề: dòng nhiều ô chữ nhất trong 15 dòng đầu mà dưới nó có dòng số."""
    tot, i_tot = -1, None
    for i, r in enumerate(dong[:15]):
        n = sum(_la_chu(o) for o in r)
        sau = next((x for x in dong[i + 1:i + 4] if sum(so_file(o) is not None for o in x) >= 2), None)
        if n >= 2 and sau is not None and n > tot:
            tot, i_tot = n, i
    if i_tot is None:
        raise ValueError("Không tìm thấy dòng tiêu đề cột. Hãy xuất lại từ HOMER (Time Series hoặc Optimization Results).")
    return i_tot


def _tim(ten, cum, bo=()):
    for c in cum:
        for j, t in enumerate(ten):
            if re.search(r"\b" + re.escape(c) + r"\b", t) and not any(b in t for b in bo) and not (c == "charge power" and "discharge" in t):
                return j
    return None


def _nam(o):
    """Năm của ô thời gian đầu tiên (2007 nếu không đọc được)."""
    if hasattr(o, "year"):
        return o.year
    m = re.search(r"(19|20)\d\d", str(o or ""))
    return int(m.group()) if m else None


def _gop_gio(x, buoc):
    x = np.asarray(x[:GIO * buoc], float)
    return x.reshape(GIO, buoc).mean(1) if buoc > 1 else x


def _doc_gio(ten, cot, du_lieu_so, dong_dau):
    """File Time Series: trả về mảng 8760 giờ cho từng vai trò (kW, coi như kWh mỗi giờ)."""
    n = len(du_lieu_so)
    buoc = max(1, round(n / GIO))
    if n < GIO * buoc - 24 * buoc:
        raise ValueError(f"File có {n} dòng số liệu, cần đủ một năm (8760 giờ). Hãy xuất Time Series của cả năm.")
    M = np.array([r + [None] * (len(ten) - len(r)) for r in du_lieu_so], dtype=object)[:, :len(ten)]
    def lay(j):
        v = np.array([so_file(x) if x is not None else np.nan for x in M[:, j]], float)
        v = np.nan_to_num(v)
        if len(v) < GIO * buoc:
            v = np.concatenate([v, v[-(GIO * buoc - len(v)):]])
        return _gop_gio(v, buoc)
    ra, cot_dung, canh_bao = {}, {}, []
    for k, cum in CHUOI_GIO.items():
        j = _tim(ten, cum, BO_TAI if k == "tai" else BO_PIN if k in ("xa", "nap") else ())
        if j is not None:
            ra[k], cot_dung[k] = lay(j), cot[j]
    pv = [j for j, t in enumerate(ten) if "output" in t and "power" in t and re.search(r"\bpv\b|photovoltaic|flat plate", t)]
    if not pv:
        pv = [j for j, t in enumerate(ten) if re.search(r"\bpv\b|photovoltaic|flat plate", t) and "output" in t]
    if pv:
        ra["pv"] = sum(lay(j) for j in pv)
        cot_dung["pv"] = " + ".join(cot[j] for j in pv)
    if "tai" not in ra:
        raise ValueError("Không thấy cột phụ tải (Total Electrical Load Served hoặc AC Primary Load) trong file Time Series.")
    if "pv" not in ra:
        raise ValueError("Không thấy cột sản lượng điện mặt trời (PV Power Output) trong file Time Series.")
    if "mua" not in ra:
        ra["mua"] = np.maximum(0, ra["tai"] - ra["pv"] - ra.get("xa", 0))
        canh_bao.append("File không có cột Grid Purchases: điện mua lưới được ước tính bằng tải trừ điện mặt trời.")
    if "ban" not in ra and "du" in ra and "mua" in cot_dung:
        ra["ban"] = np.zeros(GIO)          # HOMER bỏ cột Grid Sales khi không cho bán điện; điện dư nằm ở Excess Electrical Production
    elif "ban" not in ra:
        ra["ban"] = np.maximum(0, ra["pv"] - ra["tai"] - ra.get("nap", 0))
        canh_bao.append("File không có cột Grid Sales: điện dư được ước tính bằng điện mặt trời trừ tải.")
    if "ban" in cot_dung and "total electrical load served" in _chuan(cot_dung["tai"])[0]:
        ra["tai"] = np.maximum(0, ra["tai"] - ra["ban"])          # cột tổng của HOMER gồm cả điện bán lên lưới
    nam = _nam(dong_dau[0] if dong_dau else None)
    return {"loai": "gio", "buoc_phut": 60 // buoc, "nam": nam, "cot": cot_dung, "canh_bao": canh_bao,
            **{k: np.round(v, 3).tolist() for k, v in ra.items()}, "tong": {k: float(np.sum(v)) for k, v in ra.items() if k != "soc"}}


TOI_UU = {   # vai trò -> (từ khóa bắt buộc, từ khóa loại trừ, đơn vị cần có)
    "pv_kw": ((r"\bpv\b|photovoltaic|flat plate",), ("production", "cost", "capital", "npc", "o&m", "hours", "lcoe", "output", "mean"), "kw"),
    "pin": ((r"li-ion|lithium|battery|batteries|storage|lead acid|\bbess\b|\d+ ?kwh",), ("cost", "capital", "npc", "o&m", "autonomy", "throughput", "life", "nominal", "usable"), None),
    "bo_doi_dien": ((r"converter|inverter",), ("cost", "capital", "npc", "o&m", "hours", "losses", "mean"), "kw"),
    "ty_le": ((r"\bpv[ -](inv|mppt)\b",), ("cost", "capital", "npc", "o&m", "hours", "output", "input", "mean"), None),      # DC/AC của inverter gắn với PV
    "npc": ((r"\bnpc\b|net present cost",), ("pv", "converter", "battery", "grid /"), None),
    "coe": ((r"\bcoe\b|cost of energy|levelized cost",), ("pv", "lcoe"), None),
    "van_hanh": ((r"operating cost",), ("pv", "converter", "battery"), None),
    "von": ((r"initial capital",), ("pv", "converter", "battery"), None),
    "ren": ((r"ren frac|renewable fraction",), (), None),
    "mua": ((r"energy purchased|grid purchases",), (), None),
    "ban": ((r"energy sold|grid sales",), (), None),
    "pv_sx": ((r"(pv|photovoltaic|flat plate).*production|production.*(pv|photovoltaic|flat plate)",), ("cost",), None),
}


def _doc_toi_uu(dong, i, tran=None):
    """Bảng kết quả tối ưu: mỗi dòng một phương án. Dòng trên tiêu đề (nếu có) là nhóm cột, ví dụ Architecture, Cost."""
    cot = [str(o or "").strip() for o in dong[i]]
    nhom = [""] * len(cot)
    if i > 0 and 0 < sum(_la_chu(o) for o in dong[i - 1]) < sum(_la_chu(o) for o in dong[i]):
        cur = ""
        for j in range(len(cot)):
            o = dong[i - 1][j] if j < len(dong[i - 1]) else ""
            cur = str(o).strip() if o not in (None, "") else cur
            nhom[j] = cur
    ten, dv = zip(*(_chuan((f"{g} / " if g else "") + c) for g, c in zip(nhom, cot)))
    ten = list(ten)
    vai = {}
    for k, (can, bo, don_vi) in TOI_UU.items():
        for j, t in enumerate(ten):
            if j in vai.values() or not all(re.search(c, t) for c in can) or any(b in t for b in bo):
                continue
            if don_vi and don_vi != dv[j].lower().replace(" ", ""):
                continue
            if k == "ty_le" and dv[j]:
                continue                   # khai inverter của PV theo kW, không phải tỷ số
            if k in ("pv_kw", "pin", "bo_doi_dien") and nhom[j] and not re.search(r"architecture|kiến trúc|system", nhom[j].lower()) and "cost" in nhom[j].lower():
                continue
            vai[k] = j
            break
    if "npc" not in vai and "pv_kw" not in vai:
        raise ValueError("File không giống Time Series hay bảng Optimization Results của HOMER. Hãy kiểm tra lại file đã xuất.")
    tien_te = dv[vai["npc"]] if "npc" in vai else (dv[vai["von"]] if "von" in vai else "")
    ds = []
    for r in dong[i + 1:i + 20001]:
        h = {k: so_file(r[j]) if j < len(r) else None for k, j in vai.items()}
        if sum(v is not None for v in h.values()) >= 2:
            ds.append({k: v for k, v in h.items()})
    if not ds:
        raise ValueError("Bảng kết quả tối ưu không có dòng số liệu nào.")
    canh_bao = []
    if "ty_le" in vai:
        ds, canh_bao = _theo_ty_le(ds, "bo_doi_dien" in vai)
    # Bảng Overall ghi mỗi hệ hai dòng theo kiểu điều khiển (LF, CC): giữ dòng có NPC thấp hơn
    if all(k in vai for k in ("pv_kw", "npc")):
        he = {}
        for h in ds:
            k = tuple(h.get(x) or 0 for x in ("pv_kw", "bo_doi_dien", "pin"))
            if k not in he or (h["npc"] is not None and (he[k]["npc"] is None or h["npc"] < he[k]["npc"])):
                he[k] = h
        ds = list(he.values())
    return {"loai": "toi_uu", "tien_te": tien_te.strip() or "$", "cot": {k: cot[j] for k, j in vai.items()}, "ds": ds, "theo_ty": "ty_le" in vai, "canh_bao": canh_bao, **so_sanh(ds, tran)}


def _theo_ty_le(ds, co_converter):
    """File khai inverter theo tỷ số DC/AC: đổi tỷ số ra công suất inverter = PV ÷ tỷ số.

    Bảng có cả Converter là file hybrid do bản cũ của trang tạo: công suất là số nhỏ hơn trong hai số. Trong file đó, giá inverter
    nằm ở PV nên hệ chỉ có pin, không PV, thiếu tiền inverter: bỏ các dòng đó để không so sai.
    """
    giu, bo = [], []
    for h in ds:
        ty, pv, kw = h.pop("ty_le", None), h.get("pv_kw"), h.get("bo_doi_dien")
        rieng = round(pv / ty, 2) if pv and ty else None
        h["bo_doi_dien"] = min(rieng, kw) if rieng and kw else rieng
        (bo if co_converter and h.get("pin") and not pv else giu).append(h)
    if not giu:
        return ds, []
    npc = lambda L: min((h["npc"] for h in L if h.get("npc") is not None), default=math.inf)
    return giu, ["HOMER xếp đầu một hệ chỉ có pin lưu trữ, không có PV. File này tính tiền inverter theo PV nên hệ đó thiếu tiền inverter; trang không đưa vào so sánh."] if npc(bo) < npc(giu) else []


def so_sanh(ds, tran=None, sai=0.005):
    """So các phương án HOMER với phương án chỉ dùng điện lưới; ghi thêm vào từng dòng của ds.

    dc_ac: tỷ số công suất PV và Converter. tk_nam: chi phí mỗi năm (Operating cost) giảm được.
    tk_doi: NPC giảm được. hoan_von: vốn tăng thêm chia cho tk_nam (năm).
    sai: sai số cho phép của DC/AC (báo cáo HOMER làm tròn kW nên lớn hơn).
    vuot: DC/AC lớn hơn tran, mức tối đa đặt trên web; nguoc: công suất DC không lớn hơn AC (chỉ xét khi có tran lớn hơn 1).
    HOMER không biết hai giới hạn này nên các dòng đó không được đề xuất.
    Trả về chỉ số dòng: goc (chỉ điện lưới), tot (NPC thấp nhất), chon (NPC thấp nhất trong các phương án có PV), nhanh, nhieu;
    tot_homer là dòng NPC thấp nhất kể cả khi vuot hoặc nguoc.
    """
    co = lambda r, k: r.get(k) is not None
    npc = lambda i: ds[i]["npc"]
    tat = range(len(ds))
    luoi = [i for i in tat if not ds[i].get("pv_kw") and not ds[i].get("pin") and co(ds[i], "npc")]
    goc = min(luoi, key=npc, default=None)
    for r in ds:
        r["dc_ac"] = round(r["pv_kw"] / r["bo_doi_dien"], 3) if r.get("pv_kw") and r.get("bo_doi_dien") else None
        r["vuot"] = bool(tran and r["dc_ac"] and r["dc_ac"] > tran * (1 + sai))
        r["nguoc"] = bool(tran and tran > 1 and r["dc_ac"] and r["dc_ac"] <= 1)
        r["tk_nam"] = r["tk_doi"] = r["hoan_von"] = None
        if goc is None or r is ds[goc]:
            continue
        g = ds[goc]
        if co(r, "npc"):
            r["tk_doi"] = g["npc"] - r["npc"]
        if co(r, "van_hanh") and co(g, "van_hanh"):
            r["tk_nam"] = g["van_hanh"] - r["van_hanh"]
            if co(r, "von") and r["tk_nam"] > 0:
                r["hoan_von"] = round(max(0.0, r["von"] - (g.get("von") or 0)) / r["tk_nam"], 2)
    pv = [i for i in tat if ds[i].get("pv_kw")]
    lon = [i for i in pv if not ds[i]["nguoc"]] or pv
    pv = [i for i in lon if not ds[i]["vuot"]] or lon        # không dòng nào đạt cả hai thì đành lấy dòng có DC lớn hơn AC
    it = lambda k, dau=1, L=pv: min((i for i in L if co(ds[i], k)), key=lambda i: dau * ds[i][k], default=None)
    tot, chon = it("npc", 1, [i for i in tat if not ds[i].get("pv_kw")] + pv), it("npc")
    return {"goc": goc, "tot": tot, "chon": chon if chon is not None else (pv[0] if pv else 0), "tot_homer": it("npc", 1, tat), "tran": tran, "nhanh": it("hoan_von"), "nhieu": it("tk_nam", -1)}


SAI_BAO_CAO = 0.012          # báo cáo HOMER ghi kW với ba chữ số


def gop(y):
    """Gộp các hệ đọc từ nhiều báo cáo HOMER rồi so sánh lại."""
    ds = [dict(r) for r in (y.get("ds") or [])[:200] if isinstance(r, dict)]
    if not ds:
        raise ValueError("Không có phương án nào để so sánh.")
    t = so_file(y.get("tran"))
    return {"ds": ds, **so_sanh(ds, t if t and t > 0 else None, SAI_BAO_CAO)}


def doc(du_lieu, ten="ket_qua.csv", tran=""):
    """Đọc một file kết quả HOMER (Time Series, Optimization Results hoặc báo cáo). tran: DC/AC tối đa đặt trên web, để trống thì không xét."""
    if not du_lieu:
        raise ValueError("File trống.")
    loai = bao_cao_homer.loai_tep(du_lieu, ten)
    if loai:
        k, t = bao_cao_homer.doc(du_lieu, ten, loai), so_file(tran)
        return {"loai": "toi_uu", "bao_cao": True, "dang": loai.upper(), "cot": {}, "file": str(ten)[:200], **k, **so_sanh(k["ds"], t if t and t > 0 else None, SAI_BAO_CAO)}
    if len(du_lieu) > 60_000_000:
        raise ValueError("File quá lớn (trên 60 MB).")
    dong = [r for r in _dong(du_lieu, ten) if any(o not in (None, "") for o in r)]
    i = _tim_tieu_de(dong)
    cot = [str(o or "").strip() for o in dong[i]]
    ten_cot = [_chuan(c)[0] for c in cot]
    sau = dong[i + 1:]
    if sau and sum(_la_chu(o) for o in sau[0]) >= max(2, sum(o not in (None, "") for o in sau[0]) - 1):
        sau = sau[1:]                      # dòng đơn vị (kW, %, $) dưới tiêu đề
    so_lieu = [r for r in sau if sum(so_file(o) is not None for o in r) >= 2]
    if len(so_lieu) >= GIO - 48:
        j_tg = next((j for j, t in enumerate(ten_cot) if re.search(r"time|date|thời gian|giờ", t)), 0)
        kq = _doc_gio(ten_cot, cot, so_lieu, [r[j_tg] if j_tg < len(r) else None for r in so_lieu[:1]])
    else:
        t = so_file(tran)
        kq = _doc_toi_uu(dong, i, t if t and t > 0 else None)
    return {**kq, "file": str(ten)[:200]}


# ---------------------------------------------------------------- Báo cáo
def _thang_cua_gio(nam):
    """Tháng (0-11) và có phải Chủ nhật của từng giờ trong năm 365 ngày (HOMER luôn dùng 365 ngày)."""
    d0 = date(nam, 1, 1)
    ngay = [d0 + timedelta(days=i) for i in range(365)]
    thang = np.repeat([d.month - 1 for d in ngay], 24)
    cn = np.repeat([d.weekday() == 6 for d in ngay], 24)
    return thang, cn


def _theo_thang(x, thang):
    return np.bincount(thang, weights=x, minlength=12)


def _tien_thang(kwh_gio, thang, cn, bac, ho, gia, tou, vat):
    """Tiền điện từng tháng (đã gồm VAT) của chuỗi kWh từng giờ."""
    if tou is None:
        kwh = _theo_thang(kwh_gio, thang)
        return np.array([T.tien_bac(k, bac, ho) for k in kwh]) * (1 + vat)
    gio = np.arange(GIO) % 24
    tien = np.zeros(GIO)
    for hang, la_cn in ((0, False), (1, True)):
        don_gia = np.array([(gia[tou[hang, 2 * h]] + gia[tou[hang, 2 * h + 1]]) / 2 for h in range(24)])     # giờ có nửa sau đổi khung thì lấy trung bình
        m = cn == la_cn
        tien[m] = kwh_gio[m] * don_gia[gio[m]]
    return _theo_thang(tien, thang) * (1 + vat)


def _muoi_hai(v):
    """Mảng 12 tháng, hoặc None nếu không đủ 12 số không âm."""
    try:
        a = np.asarray(v, float)
    except (TypeError, ValueError):
        return None
    return a if a.shape == (12,) and np.isfinite(a).all() and (a >= 0).all() else None


TRAN_BAN = 0.5      # điện dư bán lên lưới tối đa 50% sản lượng (Nghị định 58/2025, sửa bởi Nghị định 243/2026)


def bao_cao(y):
    """Số liệu báo cáo khách hàng từ kết quả HOMER và biểu giá điện của khách."""
    h = y.get("homer") if isinstance(y.get("homer"), dict) else {}
    g, tu = h.get("gio"), h.get("toi_uu")
    if not isinstance(g, dict) and not isinstance(tu, dict):
        return {"trong": True}
    bac, ho, gia, tou, vat = *_loai_dien(y)[:4], so(y, "vat", 8, 0, 30) / 100
    nam = int(so(y, "nam", NAM_MAC_DINH, 1990, 2100))
    thang, cn = _thang_cua_gio(nam)
    canh_bao = []
    tai_web = np.asarray(y.get("tai") or [], float)
    tai_web = tai_web if tai_web.size == GIO else None
    kwp_max = so(y, "kwp_toi_da", 0, 0, 1e7)
    co2 = so(y, "co2", CO2, 0, 2)
    gia_ban = so(y, "gia_ban", 0, 0, 10000)

    if isinstance(g, dict):
        mang = lambda k: np.asarray(g.get(k) or np.zeros(GIO), float)[:GIO]
        tai, pv, mua, ban = mang("tai"), mang("pv"), mang("mua"), mang("ban")
        if min(map(len, (tai, pv, mua, ban))) < GIO:
            raise ValueError("Số liệu Time Series không đủ 8760 giờ.")
        tai_mt = np.maximum(0, tai - mua - mang("thieu"))              # phần tải do điện mặt trời (và pin) cấp
        t_truoc = _tien_thang(tai, thang, cn, bac, ho, gia, tou, vat)
        t_sau = _tien_thang(mua, thang, cn, bac, ho, gia, tou, vat)
        thang_ra = {"tai": _theo_thang(tai, thang), "pv": _theo_thang(pv, thang), "mua": _theo_thang(mua, thang), "ban": _theo_thang(ban, thang), "tien_truoc": t_truoc, "tien_sau": t_sau}
        ngay = {k: v.reshape(365, 24).mean(0) for k, v in (("tai", tai), ("pv", pv), ("mua", mua))}
        n = {"tai": tai.sum(), "pv": pv.sum(), "mua": mua.sum(), "ban": ban.sum(), "tu_dung": tai_mt.sum(), "du": mang("du").sum()}
        if tai_web is not None and n["tai"] > 0 and abs(n["tai"] / max(tai_web.sum(), 1e-9) - 1) > 0.03:
            canh_bao.append(f"Phụ tải trong kết quả HOMER ({n['tai']:,.0f} kWh/năm) khác phụ tải đã xuất từ web ({tai_web.sum():,.0f} kWh/năm). Hãy kiểm tra HOMER đã nạp đúng file tải chưa.".replace(",", "."))
        pv_dinh = float(pv.max())
        xa = float(np.sum(g.get("xa") or [0]))
    else:
        if tai_web is None:
            raise ValueError("Chỉ có bảng tối ưu: cần tải 8760 giờ của web để tính tiền điện. Hãy mở tab Xử lý HOMER một lần.")
        r = tu
        tai = tai_web
        pv_n, mua_n, ban_n = (so(r, k, 0, 0, 1e12) for k in ("pv_sx", "mua", "ban"))
        if not mua_n:
            raise ValueError("Kết quả HOMER thiếu điện mua lưới (Energy Purchased). Hãy xuất thêm file Time Series của phương án đã chọn.")
        t_truoc = _tien_thang(tai, thang, cn, bac, ho, gia, tou, vat)
        tai_thang, mua_thang = _theo_thang(tai, thang), _muoi_hai(r.get("mua_thang"))
        khung = r.get("mua_khung") if isinstance(r.get("mua_khung"), dict) else {}
        khung = {k: _muoi_hai(khung.get(k)) for k in T.TOU}
        if tou is not None and mua_thang is not None and all(v is not None for v in khung.values()):
            t_sau, cach = sum(khung[k] * gia[k] for k in T.TOU) * (1 + vat), "khung"      # báo cáo HOMER có điện mua từng khung giờ
        else:
            cach = "nam" if mua_thang is None else "thang"
            he_so = min(1.0, mua_n / max(tai.sum(), 1e-9)) if mua_thang is None else np.minimum(1, mua_thang / np.maximum(tai_thang, 1e-9))[thang]
            t_sau = _tien_thang(tai * he_so, thang, cn, bac, ho, gia, tou, vat)
        thang_ra = {"tai": tai_thang, "tien_truoc": t_truoc, "tien_sau": t_sau}
        ngay = {"tai": tai.reshape(365, 24).mean(0)}
        n = {"tai": tai.sum(), "pv": pv_n, "mua": mua_n, "ban": ban_n, "tu_dung": tai.sum() - mua_n, "du": so(r, "du", 0, 0, 1e12)}
        tai_n = so(r, "tai", 0, 0, 1e12)
        if tai_n and abs(tai_n / max(tai.sum(), 1e-9) - 1) > 0.03:
            canh_bao.append(f"Phụ tải trong báo cáo HOMER ({tai_n:,.0f} kWh/năm) khác phụ tải trên web ({tai.sum():,.0f} kWh/năm). Hãy kiểm tra báo cáo có đúng của công trình này không.".replace(",", "."))
        if cach == "khung":
            canh_bao.append("Tiền điện sau khi lắp tính từ điện mua lưới từng tháng, từng khung giờ trong báo cáo HOMER. Xuất thêm Time Series nếu cần biểu đồ từng giờ của điện mặt trời.")
        elif cach == "thang":
            canh_bao.append("Tiền điện sau khi lắp tính từ điện mua lưới từng tháng trong báo cáo HOMER" + ("; phần chia theo khung giờ là ước tính. Xuất thêm Time Series từ HOMER để có số chính xác." if tou is not None else ". Xuất thêm Time Series nếu cần biểu đồ từng giờ của điện mặt trời."))
        else:
            canh_bao.append("Chưa có file Time Series nên tiền điện sau khi lắp là ước tính theo tỷ lệ điện mua lưới. Xuất thêm Time Series từ HOMER để có số chính xác.")
        pv_dinh, xa = None, 0.0

    pv_kw = so(tu, "pv_kw", 0, 0, 1e7) if isinstance(tu, dict) else 0.0
    if kwp_max and pv_kw > kwp_max * 1.005:
        canh_bao.append(f"HOMER chọn {pv_kw:g} kWp, lớn hơn công suất tối đa lắp được trên mái ({kwp_max:g} kWp). Hãy giới hạn Search Space của PV trong HOMER rồi chạy lại.")
    elif kwp_max and pv_dinh and pv_dinh > kwp_max * 1.05:
        canh_bao.append(f"Công suất PV cao nhất trong Time Series ({pv_dinh:.1f} kW) vượt công suất tối đa của mái ({kwp_max:g} kWp). Hãy kiểm tra cấu hình PV trong HOMER.")

    truoc, sau = float(np.sum(t_truoc)), float(np.sum(t_sau))
    ban_tinh = min(n["ban"], TRAN_BAN * n["pv"]) if n["pv"] > 0 else n["ban"]
    if gia_ban and ban_tinh < n["ban"] * 0.999:
        canh_bao.append(f"HOMER bán {n['ban']:,.0f} kWh/năm, bằng {100 * n['ban'] / n['pv']:.0f}% sản lượng. Quy định chỉ cho bán tối đa {100 * TRAN_BAN:.0f}%, nên báo cáo chỉ tính tiền {ban_tinh:,.0f} kWh.".replace(",", "."))
    ban_tien = ban_tinh * gia_ban
    loi_nam = truoc - sau + ban_tien
    von = so(y, "von", 0, 0, 1e13)
    sg, tg, so_nam = so(y, "suy_giam", 0.5, 0, 5) / 100, so(y, "tang_gia", 0, 0, 15) / 100, int(so(y, "so_nam", 25, 5, 40))
    luy_ke, cong = [], -von
    for k in range(so_nam):
        cong += loi_nam * (1 - sg) ** k * (1 + tg) ** k
        luy_ke.append(cong)
    hoan_von = None
    if von > 0 and loi_nam > 0:
        truoc_do = -von
        for k, v in enumerate(luy_ke):
            if v >= 0:
                hoan_von = k + (0 - truoc_do) / (v - truoc_do)
                break
            truoc_do = v
    tron = lambda x: [round(float(v), 2) for v in x]
    return {
        "trong": False, "co_gio": isinstance(g, dict), "nam_lich": nam,
        "nguon": {"khung": "Báo cáo HOMER (điện mua từng tháng, từng khung giờ)", "thang": "Báo cáo HOMER (điện mua từng tháng)"}.get(cach, "Chỉ bảng tối ưu (ước tính)") if not isinstance(g, dict) else "Time Series của HOMER (từng giờ)",
        "nam": {k: float(v) for k, v in n.items()} | {
            "dap_ung_pct": 100 * n["tu_dung"] / n["tai"] if n["tai"] else 0,
            "tu_dung_pv_pct": 100 * max(0.0, n["pv"] - n["ban"] - n.get("du", 0)) / n["pv"] if n["pv"] else 0,
            "xa_pin": xa},
        "thang": {k: tron(v) for k, v in thang_ra.items()},
        "ngay": {k: tron(v) for k, v in ngay.items()},
        "tien": {"truoc": truoc, "sau": sau, "tiet_kiem": truoc - sau, "ban": ban_tien, "loi_nam": loi_nam, "von": von, "hoan_von": hoan_von,
                 "luy_ke": tron(luy_ke), "tong_loi": float(sum(loi_nam * (1 - sg) ** k * (1 + tg) ** k for k in range(so_nam))), "so_nam": so_nam,
                 "suy_giam": sg * 100, "tang_gia": tg * 100},
        "co2_tan": n["pv"] * co2 / 1000, "co2_he_so": co2, "pv_dinh": pv_dinh,
        "canh_bao": canh_bao,
    }
