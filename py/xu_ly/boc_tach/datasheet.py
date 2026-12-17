"""Mục 3.3: bóc tách datasheet tấm pin, inverter, pin lưu trữ và đổi sang thông số HOMER.

Mỗi trường có: mẫu nhãn, mẫu loại trừ, khoảng giá trị hợp lý. Giá trị ngoài khoảng bị bỏ.
Datasheet thường có nhiều model nằm ở nhiều cột; mọi trường được lấy theo cùng một thứ tự cột.
"""
import re
from dataclasses import dataclass

from .doc_van_ban import bo_dau, doc_file, van_ban


@dataclass
class Truong:
    ten: str
    don_vi: str
    nhan: str                 # mẫu tìm nhãn, trên chữ đã bỏ dấu
    tu: float
    den: float
    tru: str = ""             # có mẫu này thì không phải trường cần tìm
    can: str = ""             # đơn vị bắt buộc phải có trong dòng
    dien: bool = False        # thông số điện: có thể xen kẽ cột STC / NOCT


_NHIET = r"temp|coefficient|nhiet"
MAU = {
    "Tấm pin PV": {
        "pmax": Truong("Công suất Pmax (STC)", "W", r"(max\w*|rated|peak|nominal)\.? *(output *)?power(?! *(volt|curr|tol))|p ?max|p ?mpp|cong suat (cuc dai|toi da|dinh)", 50, 800, _NHIET + r"|toleran|voltage|current|fuse|system|dien ap|dong", dien=True),
        "vmp": Truong("Điện áp Vmp", "V", r"v ?mpp?\b|max\w*\.? *power *(point *)?voltage|voltage at (max|p)\w*|dien ap (tai )?(diem )?(cong suat|cuc dai|lam viec)", 10, 100, _NHIET, dien=True),
        "imp": Truong("Dòng điện Imp", "A", r"i ?mpp?\b|max\w*\.? *power *(point *)?current|current at (max|p)\w*|dong dien (tai )?(diem )?(cong suat|cuc dai|lam viec)", 1, 30, _NHIET, dien=True),
        "voc": Truong("Điện áp hở mạch Voc", "V", r"v ?oc\b|open.?circuit|ho mach", 10, 100, _NHIET, dien=True),
        "isc": Truong("Dòng ngắn mạch Isc", "A", r"i ?sc\b|short.?circuit|ngan mach", 1, 30, _NHIET, dien=True),
        "eff": Truong("Hiệu suất", "%", r"efficiency|hieu suat", 10, 30, _NHIET + r"|reduction|loss"),
        "tk": Truong("Hệ số nhiệt Pmax", "%/°C", r"(temp\w*\.? *coeff\w*.*(p ?max|p ?mpp|power))|((p ?max|p ?mpp|power).*temp\w*\.? *coeff\w*)|he so nhiet.*(p ?max|cong suat)", 0.15, 0.6),
        "noct": Truong("NOCT / NMOT", "°C", r"\bnoct\b|\bnmot\b|nominal (operating|module).*temp|operating cell temp", 38, 55),
    },
    "Inverter": {
        "pac": Truong("Công suất AC định mức", "kW", r"(rated|nominal|max\w*)\.? *(ac *|grid *|output *|active *)*(output *|active *)?power|cong suat (ac|dau ra|dinh muc)", 0.5, 500000, r"\bdc\b|\bpv\b|input|apparent|factor|consum|night|backup|eps"),
        "eff_max": Truong("Hiệu suất tối đa", "%", r"max\w*\.? *efficiency|peak efficiency|hieu suat (toi da|cuc dai)", 85, 99.9, r"mppt"),
        "eff_eu": Truong("Hiệu suất châu Âu", "%", r"(euro\w*|eu|weighted)\.? *(weighted *)?efficiency|hieu suat (chau au|euro)", 85, 99.9),
        "mppt": Truong("Dải điện áp MPPT", "V", r"mppt?.*(voltage|range)|dai.*mppt", 40, 1600, r"full|rated|number|current|\bno\b|so luong"),
        "vdc": Truong("Điện áp DC tối đa", "V", r"max\w*\.? *(dc|pv|input)\w*\.? *(input *)?voltage|dien ap (dc|dau vao) (toi da|cuc dai)", 100, 1600, r"mppt"),
        "so_mppt": Truong("Số MPPT", "", r"(number|no|quantity)\.? *(of *)?(independent *)?mppt?|so (luong )?mppt", 1, 30),
    },
    "Pin lưu trữ BESS": {
        "kwh": Truong("Năng lượng danh định", "kWh", r"energy|capacity|nang luong|dung luong", 0.5, 10000, r"densit|usable|through", can=r"k ?wh"),
        "kwh_dung": Truong("Năng lượng sử dụng được", "kWh", r"usable (energy|capacity)|dung luong su dung", 0.5, 10000, can=r"k ?wh"),
        "ah": Truong("Dung lượng", "Ah", r"capacity|dung luong", 5, 5000, can=r"(?<![a-z])ah\b"),
        "v": Truong("Điện áp danh định", "V", r"(nominal|rated|battery|system)? *voltage|dien ap", 10, 1600, r"range|charge|\bmax|\bmin\b|cut|grid|\bac\b|\bsac\b|\bxa\b"),
        "i_sac": Truong("Dòng sạc tối đa", "A", r"charg\w*(?:/discharg\w*)? *current|dong (dien )?sac", 1, 5000, r"(?<!/)(?<!/ )\bdischarg"),
        "i_xa": Truong("Dòng xả tối đa", "A", r"discharg\w* *current|dong (dien )?(sac/)?xa", 1, 5000),
        "rt": Truong("Hiệu suất khứ hồi", "%", r"round.?trip|efficiency|hieu suat", 70, 100),
        "dod": Truong("Độ xả sâu DoD", "%", r"depth of discharge|\bdod\b|do xa sau", 50, 100, r"cycle|chu ky"),
        "chu_ky": Truong("Số chu kỳ", "chu kỳ", r"cycle|chu ky", 500, 30000, r"warrant"),
    },
}
_DON_VI = re.compile(r"[\s\[\(/]*(wp?|kwp?|v|vdc|vac|a|adc|%|mm|kg|kwh|ah|c|°c|%/°?c|kva|va|cycles?)[\s\]\)]*", re.I)


def _so(chu):
    """Các số trong chuỗi; bỏ phần trong ngoặc và sai số ±."""
    s = re.sub(r"\([^)]*\)|\[[^\]]*\]|±\s*[\d.,]+|@.*", " ", chu.replace("−", "-").replace("–", "-"))
    kq = []
    for t in re.findall(r"\d+(?:[.,]\d+)*", s):
        if re.fullmatch(r"\d{1,3}(,\d{3})+", t):
            t = t.replace(",", "")
        t = t.replace(",", ".")
        if t.count(".") <= 1:
            kq.append(float(t))
    return kq


def _gia_tri(d, i, vi_tri):
    """Chuỗi giá trị đứng sau nhãn trên cùng dòng, dừng khi gặp nhãn khác."""
    chu = [d[i].chu[vi_tri:]]
    for o in d[i + 1:]:
        if _DON_VI.fullmatch(bo_dau(o.chu)):
            continue
        if not re.match(r"^[\s~±+\-−–≥≤<>]*\d", o.chu):
            break
        chu.append(o.chu)
    return chu


def _xen_ke(dong):
    """True nếu tiêu đề cột là STC NOCT STC NOCT..."""
    for d in dong:
        t = re.findall(r"\bstc\b|\bnoct\b|\bnmot\b", bo_dau(" ".join(o.chu for o in d)))
        if len(t) >= 2 and len(t) % 2 == 0 and all((x == "stc") == (j % 2 == 0) for j, x in enumerate(t)):
            con = re.sub(r"stc|noct|nmot|test\w*|condition\w*|[^a-z]", "", bo_dau("".join(o.chu for o in d)))
            if len(con) < 6:
                return True
    return False


def phan_tich(dong, loai):
    """Trả về danh sách dict, mỗi model một dict {khóa: giá trị}."""
    tim, xen = {}, loai == "Tấm pin PV" and _xen_ke(dong)
    for d in dong:
        ca_dong = bo_dau(" ".join(o.chu for o in d))
        for i, o in enumerate(d):
            s = bo_dau(o.chu)
            for k, t in MAU[loai].items():
                m = re.search(t.nhan, s)
                if not m or (t.tru and re.search(t.tru, s)) or (t.can and not re.search(t.can, ca_dong)):
                    continue
                v = [x for c in _gia_tri(d, i, m.end()) for x in _so(c)]
                v = [x for x in v if t.tu <= x <= t.den]
                if t.dien and xen:
                    v = v[::2]
                # Giữ dòng có nhiều giá trị nhất; bằng nhau thì lấy dòng đầu (bảng STC đứng trước NOCT)
                if len(v) > len(tim.get(k, [])):
                    tim[k] = v
    chinh = {"Tấm pin PV": "pmax", "Inverter": "pac", "Pin lưu trữ BESS": "kwh"}[loai]
    if loai == "Inverter" and "pac" in tim:
        tim["pac"] = [x / 1000 if x >= 500 else x for x in tim["pac"]]
    n = max(1, len(tim.get(chinh, [])))
    kt = None
    if loai == "Tấm pin PV":
        for d in dong:
            c = bo_dau(" ".join(o.chu for o in d)).replace(",", "")
            if m := re.search(r"(\d{3,4})(?:\.\d+)? *(?:mm)? *[x*] *(\d{3,4})(?:\.\d+)? *(?:mm)? *[x*] *(\d{2})(?:\.\d+)?", c):
                a, b = sorted((int(m[1]), int(m[2])), reverse=True)
                if 900 <= a <= 2600 and 500 <= b <= 1500:
                    kt = (a, b)
                    break
    ra = []
    for j in range(n):
        r = {}
        for k in MAU[loai]:
            v = tim.get(k, [])
            if k == "mppt":
                cap = [v[a:a + 2] for a in range(0, len(v) - 1, 2)]
                c = cap[j] if len(cap) == n else cap[0] if cap else None
                r["mppt_tu"], r["mppt_den"] = c if c else (None, None)
            else:
                r[k] = v[j] if len(v) == n else v[0] if len(set(v)) == 1 else None
        if loai == "Tấm pin PV":
            r["dai"], r["rong"] = kt or (None, None)
            if r["tk"]:
                r["tk"] = -abs(r["tk"])
        ra.append(r)
    return ra


def kiem_tra(r, loai):
    """Danh sách vấn đề; rỗng nghĩa là các số khớp nhau."""
    loi = []
    co = lambda *k: all(r.get(x) is not None and r[x] == r[x] for x in k)
    if loai == "Tấm pin PV":
        for k in ("pmax", "eff", "tk", "noct", "dai"):
            if not co(k):
                loi.append("Thiếu " + (MAU[loai][k].ten if k in MAU[loai] else "kích thước"))
        if co("pmax", "vmp", "imp") and abs(r["vmp"] * r["imp"] / r["pmax"] - 1) > 0.02:
            loi.append(f"Vmp × Imp = {r['vmp'] * r['imp']:.0f} W, khác Pmax {r['pmax']:.0f} W. Có thể lấy nhầm cột NOCT")
        if co("pmax", "eff", "dai", "rong"):
            e = r["pmax"] / (r["dai"] * r["rong"] / 1e6 * 1000) * 100
            if abs(e / r["eff"] - 1) > 0.03:
                loi.append(f"Hiệu suất tính từ kích thước là {e:.1f}%, datasheet ghi {r['eff']:.1f}%")
        if co("voc", "vmp") and r["voc"] <= r["vmp"]:
            loi.append("Voc phải lớn hơn Vmp")
        if co("isc", "imp") and r["isc"] <= r["imp"]:
            loi.append("Isc phải lớn hơn Imp")
    elif loai == "Inverter":
        if not co("pac"):
            loi.append("Thiếu công suất AC")
        if not co("eff_max") and not co("eff_eu"):
            loi.append("Thiếu hiệu suất")
        if co("eff_max", "eff_eu") and r["eff_eu"] > r["eff_max"]:
            loi.append("Hiệu suất châu Âu không thể cao hơn hiệu suất tối đa")
        if co("mppt_tu", "mppt_den") and r["mppt_tu"] >= r["mppt_den"]:
            loi.append("Dải MPPT bị ngược")
    else:
        for k in ("kwh", "v", "dod", "rt", "chu_ky"):
            if not co(k):
                loi.append("Thiếu " + MAU[loai][k].ten)
        if co("kwh", "v", "ah") and abs(r["v"] * r["ah"] / 1000 / r["kwh"] - 1) > 0.08:
            loi.append(f"V × Ah = {r['v'] * r['ah'] / 1000:.1f} kWh, khác {r['kwh']:g} kWh. Có thể một số của cell, một số của cả bộ")
    return loi


def sang_homer(r, loai):
    """[(tên thông số trong HOMER, giá trị, đơn vị)]. Giá trị thiếu để None."""
    g = r.get
    if loai == "Tấm pin PV":
        return [("Rated capacity per module", g("pmax") and g("pmax") / 1000, "kW"), ("Efficiency at standard test conditions", g("eff"), "%"),
                ("Temperature effects on power", g("tk"), "%/°C"), ("Nominal operating cell temperature", g("noct"), "°C")]
    if loai == "Inverter":
        return [("Converter capacity", g("pac"), "kW"), ("Inverter efficiency", g("eff_eu") or g("eff_max"), "%")]
    dod, kwh, ck = g("dod"), g("kwh"), g("chu_ky")
    return [("Nominal voltage", g("v"), "V"), ("Nominal capacity", kwh, "kWh"), ("Roundtrip efficiency", g("rt"), "%"),
            ("Minimum state of charge", None if dod is None else 100 - dod, "%"), ("Maximum charge current", g("i_sac"), "A"),
            ("Maximum discharge current", g("i_xa"), "A"), ("Throughput", kwh * dod / 100 * ck if None not in (dod, kwh, ck) else None, "kWh")]


def boc_tach(du_lieu: bytes, ten: str, loai: str):
    dong, cach = doc_file(du_lieu, ten)
    return {"cach_doc": cach, "model": phan_tich(dong, loai), "van_ban": van_ban(dong)}
