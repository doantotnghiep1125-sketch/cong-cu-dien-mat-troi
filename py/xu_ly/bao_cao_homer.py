"""Đọc báo cáo của HOMER Pro (Simulation Details > Create Proposal) ở dạng PDF, DOCX, HTML hoặc RTF.

HOMER có hai loại báo cáo:
- Engineer Detail (PDF, DOCX, HTML, RTF): đủ cỡ thiết bị, NPC, COE, vốn, chi phí mỗi năm, điện mua và bán từng tháng theo từng giá.
- Client Proposal (chỉ DOCX): không ghi công suất inverter và NPC, nên chỉ dùng được một phần.

Bốn định dạng được đưa về cùng một danh sách khối theo thứ tự trong file: ("p", chữ) là một đoạn, ("h", [ô, ô...]) là một hàng bảng.
Mỗi báo cáo chỉ có một hệ, kèm hệ gốc (Base System) để so sánh. Số tiền trong báo cáo HOMER làm tròn ba chữ số, trừ tổng NPC.
"""
import io
import re
import zipfile
from html.parser import HTMLParser
from xml.etree import ElementTree as ET

TOI_DA = 250_000_000                 # PDF của HOMER chứa ảnh chưa nén, thường 100 đến 120 MB
TOI_DA_XML = 80_000_000
THANG = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december")
KHUNG = {"giobinhthuong": "BT", "giocaodiem": "CD", "giothapdiem": "TD"}          # tên giá trong file .homer do trang này tạo
CHON_MUC = "Khi tạo báo cáo hãy chọn Engineer Detail và giữ dấu chọn ở System Architecture, Cost Summary, Electrical Summary, Grid, Compare Economics."


def loai_tep(b, ten=""):
    """'pdf', 'docx', 'rtf', 'html' theo nội dung file; None nếu không phải một trong bốn loại này."""
    dau = b[:2048]
    if b"%PDF-" in dau[:1024]:
        return "pdf"
    if dau.lstrip().startswith(b"{\\rtf"):
        return "rtf"
    if dau[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(b)) as z:
                return "docx" if "word/document.xml" in z.namelist() else None
        except zipfile.BadZipFile:
            return None
    if dau[:4] == b"\xd0\xcf\x11\xe0":
        raise ValueError("File .doc hoặc .xls đời cũ chưa đọc được. Hãy lưu lại thành .docx hoặc .xlsx.")
    thu = dau.replace(b"\x00", b"").lower()
    return "html" if b"<html" in thu or b"<!doctype html" in thu else None


def _gon(s):
    return re.sub(r"\s+", " ", str(s or "").replace("\xa0", " ")).strip()


def _khoa(s):
    """Bỏ dấu cách và ký hiệu để so nhãn: chữ trong PDF có thể dính liền."""
    return re.sub(r"[\W_]+", "", str(s or "").lower())


# ---------------------------------------------------------------- Bốn định dạng -> danh sách khối
def _docx(b):
    W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        if z.getinfo("word/document.xml").file_size > TOI_DA_XML:
            raise ValueError("File DOCX quá lớn.")
        xml = z.read("word/document.xml")
    if b"<!DOCTYPE" in xml[:2000]:
        raise ValueError("File DOCX không hợp lệ.")
    ra = []

    def chu(p):
        return _gon("".join((t.text or "") if t.tag == W + "t" else " " for t in p.iter() if t.tag in (W + "t", W + "br", W + "tab")))

    def di(goc):
        for c in goc:
            if c.tag == W + "p":
                if chu(c):
                    ra.append(("p", chu(c)))
            elif c.tag == W + "tbl":
                for r in c.findall(W + "tr"):
                    o = r.findall(W + "tc")
                    ra.append(("h", [_gon(" ".join(chu(p) for p in x.findall(W + "p"))) for x in o]))
                    for x in o:                          # bảng lồng trong ô
                        for con in x.findall(W + "tbl"):
                            di([con])
            else:
                di(c)
    di(ET.fromstring(xml))
    return ra


class _Html(HTMLParser):
    """Lấy đoạn văn và hàng bảng (kể cả bảng lồng nhau)."""
    KHOI = {"p", "div", "h1", "h2", "h3", "h4", "li", "br"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ra, self.dem, self.bang, self.bo = [], [], [], 0

    def _o(self):
        return self.bang[-1]["o"] if self.bang else None

    def _het_doan(self):
        o = self._o()
        if o is not None:
            o.append(" ")
        elif _gon("".join(self.dem)):
            self.ra.append(("p", _gon("".join(self.dem))))
        if o is None:
            self.dem = []

    def handle_starttag(self, t, a):
        if t in ("style", "script", "title"):
            self.bo += 1
        elif t == "table":
            self._het_doan()
            self.bang.append({"hang": [], "o": None})
        elif t == "tr" and self.bang:
            self.bang[-1].update(hang=[], o=None)
        elif t in ("td", "th") and self.bang:
            self.bang[-1]["o"] = []
        elif t in self.KHOI:
            self._het_doan()

    def handle_startendtag(self, t, a):
        if t in self.KHOI:
            self._het_doan()

    def handle_endtag(self, t):
        if t in ("style", "script", "title"):
            self.bo = max(0, self.bo - 1)
        elif t in ("td", "th") and self._o() is not None:
            self.bang[-1]["hang"].append(_gon("".join(self._o())))
            self.bang[-1]["o"] = None
        elif t == "tr" and self.bang:
            self.ra.append(("h", self.bang[-1]["hang"]))
            self.bang[-1].update(hang=[], o=None)
        elif t == "table" and self.bang:
            self.bang.pop()
        elif t in self.KHOI:
            self._het_doan()

    def handle_data(self, d):
        if not self.bo:
            (self._o() if self._o() is not None else self.dem).append(d)


def _html(b):
    b = re.sub(rb"data:[\w/+.-]+;base64,[A-Za-z0-9+/=\s]+", b"", b)        # ảnh nằm trong file, chiếm gần hết dung lượng
    ma = "utf-16" if b[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    try:
        chu = b.decode(ma)
    except UnicodeDecodeError:
        chu = b.decode("cp1252", "replace")
    p = _Html()
    p.feed(chu)
    p.close()
    p._het_doan()
    return p.ra


_RTF = re.compile(rb"\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|[\r\n]+|([^\\{}\r\n]+)")
_RTF_BO = {b"fonttbl", b"colortbl", b"stylesheet", b"info", b"pict", b"header", b"headerl", b"headerr", b"headerf", b"footer", b"footerl", b"footerr", b"footerf", b"nonshppict"}


def _rtf(b):
    b = re.sub(rb"[0-9a-fA-F\r\n]{400,}", b"", b)                       # ảnh dạng số hex
    ra, dem, o = [], [], []
    bo, uc, ngan, trong_bang, nhay = False, 1, [], False, 0

    def lay():
        s = _gon("".join(dem).encode("utf-16", "surrogatepass").decode("utf-16", "replace"))
        dem.clear()
        return s
    for m in _RTF.finditer(b):
        lenh, so, hai, ky, ngoac, chu = m.groups()
        if ngoac == b"{":
            ngan.append((bo, uc))
            nhay = 0
        elif ngoac == b"}":
            bo, uc = ngan.pop() if ngan else (False, 1)
            nhay = 0
        elif ky == b"*" or lenh in _RTF_BO:
            bo = True
        elif bo:
            continue
        elif lenh:
            if lenh == b"u" and so:
                dem.append(chr(int(so) % 65536))
                nhay = uc
            elif lenh == b"uc":
                uc = int(so or 1)
            elif lenh in (b"tab", b"line", b"nestcell"):
                dem.append(" ")
            elif lenh == b"pard":
                trong_bang = False
            elif lenh == b"intbl":
                trong_bang = True
            elif lenh == b"cell":
                o.append(lay())
            elif lenh == b"row":
                ra.append(("h", o))
                o = []
            elif lenh == b"par":
                if trong_bang:
                    dem.append(" ")
                else:
                    s = lay()
                    if s:
                        ra.append(("p", s))
        elif hai:
            if nhay:
                nhay -= 1
            else:
                dem.append(bytes([int(hai, 16)]).decode("cp1252", "replace"))
        elif ky:
            dem.append({b"~": " ", b"_": "-", b"-": ""}.get(ky, ky.decode("latin-1")))
        elif chu:
            s = chu.decode("cp1252", "replace")
            dem.append(s[nhay:])
            nhay = max(0, nhay - len(s))
    s = lay()
    return ra + ([("p", s)] if s else [])


def _pdf(b):
    import pdfplumber
    try:
        pdf = pdfplumber.open(io.BytesIO(b))
        so_trang = len(pdf.pages)
    except Exception as e:
        raise ValueError("Không mở được file PDF này (file hỏng hoặc có mật khẩu).") from e
    ra = []
    with pdf:
        for i, g in enumerate(pdf.pages[:80]):
            khoi = []
            bang = g.find_tables({"text_x_tolerance": 1.5})
            for t in bang:
                for h, r in zip(t.rows, t.extract(x_tolerance=1.5)):
                    khoi.append((h.bbox[1], ("h", [_gon(c) for c in r])))
            for d in g.extract_text_lines(x_tolerance=1.5, return_chars=False):
                giua = (d["top"] + d["bottom"]) / 2
                if not any(t.bbox[1] <= giua <= t.bbox[3] for t in bang):
                    khoi.append((d["top"], ("p", _gon(d["text"]))))
            ra += [k for _, k in sorted(khoi, key=lambda x: x[0])]
            g.close()
            if i == min(2, so_trang - 1) and not _la_homer(ra):          # tài liệu khác thì khỏi đọc hết
                break
    return ra


def _la_homer(khoi):
    k = "".join(_khoa(s if t == "p" else "".join(s)) for t, s in khoi)
    return "systemsimulationreport" in k or "homerpro" in k or ("systemarchitecture" in k and "netpresentcost" in k)


def khoi_cua(b, loai):
    return {"pdf": _pdf, "docx": _docx, "rtf": _rtf, "html": _html}[loai](b)


# ---------------------------------------------------------------- Khối -> số liệu của hệ
_TIEN = re.compile(r"(\()?\s*(-)?\s*([^\d\s().,+-]{0,4})\s*(-)?\s*(\d[\d.,]*)\s*([KMBT](?![A-Za-z]))?", re.I)
_NHAN = {"K": 1e3, "M": 1e6, "B": 1e9, "T": 1e12}


class _So:
    """Đọc số của báo cáo. phay=True: máy dùng dấu phẩy thập phân (₫7,13B; 787.713 kWh)."""

    def __init__(self, phay=False):
        self.phay = phay

    def __call__(self, s):
        m = _TIEN.search(str(s or ""))
        if not m:
            return None
        n = m[5].rstrip(".,")
        n = n.replace(".", "").replace(",", ".") if self.phay else n.replace(",", "")
        try:
            v = float(n) * _NHAN.get((m[6] or "").upper(), 1)
        except ValueError:
            return None
        return -v if m[1] or m[2] or m[4] else v


def _dau_so(khoi):
    """True nếu báo cáo viết số kiểu 1.234,56. Dựa vào số có đủ cả hai loại dấu, ví dụ tổng NPC."""
    for t, s in khoi:
        if t == "p" and "netpresentcost" in _khoa(s):
            m = re.search(r"\d[\d.,]*[.,]\d\d(?!\d)", s)
            if m and "," in m[0] and "." in m[0]:
                return m[0].rfind(",") > m[0].rfind(".")
    return False


def _tien_te(s):
    s = re.sub(r"[\d.,\s()+-]|(?<=\d)[KMBT]\b", "", s.split(":", 1)[-1])
    return s[:6]


def _cong(d, k, v):
    if v is not None:
        d[k] = (d.get(k) or 0) + v


def doc(b, ten, loai):
    """Đọc một báo cáo. Trả về {"ds": [hệ trong báo cáo, hệ gốc nếu chỉ dùng điện lưới], "tien_te", "theo_ty", "canh_bao", "homer"}."""
    if len(b) > TOI_DA:
        raise ValueError("File quá lớn (trên 250 MB). Hãy xuất báo cáo HOMER dạng DOCX hoặc HTML, nhẹ hơn nhiều.")
    khoi = khoi_cua(b, loai)
    if not _la_homer(khoi):
        raise ValueError("Đây không phải báo cáo của HOMER Pro. Trong HOMER, nhấp đúp một phương án rồi bấm Create Proposal, chọn Engineer Detail để xuất báo cáo.")
    if any(t == "p" and "systemsimulationreport" in _khoa(s) for t, s in khoi) or any(t == "h" and _khoa(s[0] if s else "") == "dispatchstrategy" for t, s in khoi):
        return _ky_thuat(khoi)
    if any("proposedsystem" in _khoa(s if t == "p" else "".join(s)) for t, s in khoi) and any(t == "p" and "generatedusinghomerpro" in _khoa(s) for t, s in khoi):
        return _khach(khoi)
    return _ky_thuat(khoi)


def _thang(khoi, so):
    """Điện mua, bán từng tháng theo từng giá: {tên giá: {tháng 0-11: (mua, bán)}}."""
    ra, gia = {}, "all"
    for t, s in khoi:
        if t == "p":
            m = re.match(r"grid\s*rate\s*:\s*(.+)", s, re.I)
            gia = _khoa(m[1]) if m else gia
        elif len(s) >= 6 and _khoa(s[0]) in THANG:
            v = so(s[1]), so(s[2])
            if None not in v:
                ra.setdefault(gia, {})[THANG.index(_khoa(s[0]))] = v
    return {k: v for k, v in ra.items() if len(v) == 12}


def _mua_ban(he, thang):
    """Ghi điện mua, bán từng tháng vào hệ; tách theo khung giờ khi tên giá là của trang này và cộng lại đúng bằng tổng."""
    if not thang:
        return
    tong = thang.get("all") or max(thang.values(), key=lambda v: sum(x[0] for x in v.values()))
    he["mua_thang"], he["ban_thang"] = [tong[i][0] for i in range(12)], [tong[i][1] for i in range(12)]
    khung = {KHUNG[k]: [v[i][0] for i in range(12)] for k, v in thang.items() if k in KHUNG}
    if len(khung) == 3 and abs(sum(map(sum, khung.values())) - sum(he["mua_thang"])) <= 0.005 * max(1, sum(he["mua_thang"])):
        he["mua_khung"] = khung
    he["mua"] = he.get("mua") if he.get("mua") is not None else sum(he["mua_thang"])
    he["ban"] = he.get("ban") or sum(he["ban_thang"])


def _ky_thuat(khoi):
    """Báo cáo Engineer Detail."""
    so = _So(_dau_so(khoi))
    he, goc, homer, tien_te, muc = {}, {}, {}, "", ""
    ten_pv, khac, tb, pin_chuoi, tong_nam = set(), [], {}, 0, {}
    MUC = {"systemarchitecture", "netpresentcosts", "annualizedcosts", "productionsummary", "consumptionsummary", "excessandunmet", "compareeconomics"}
    for t, s in khoi:
        if t == "p":
            k = _khoa(s)
            if k in MUC:
                muc = k
            elif k.startswith("totalnetpresentcost"):
                he["npc"], tien_te = so(s.split(":", 1)[-1]), _tien_te(s)
            elif k.startswith("levelizedcostofenergy") and ":" in s:
                he["coe"] = so(s.rsplit(":", 1)[-1])
            for dau, ten in (("irr", "irr"), ("simplepayback", "hoan_von"), ("discountedpayback", "hoan_von_ck")):
                if k.startswith(dau) and ":" in s and muc == "compareeconomics":
                    homer[ten] = so(s.rsplit(":", 1)[-1])
            continue
        if not s:
            continue
        k, v = _khoa(s[0]), [so(x) if re.search(r"\d", x) else None for x in s]
        if muc == "systemarchitecture" and len(s) >= 4 and v[2] is not None:
            if re.fullmatch(r"pv\d*", k):
                _cong(he, "pv_kw", v[2])
                ten_pv.add(_khoa(s[1]))
            elif k.startswith("pv") and k.endswith("dedicatedconverter"):
                _cong(tb, "rieng", v[2])
            elif k.startswith("systemconverter"):
                _cong(tb, "chung", v[2])
            elif k.startswith("storage"):
                pin_chuoi += v[2]
            elif k != "grid":
                khac.append(_gon(s[0]))
        elif k == "batteries" and v[1] is not None:
            _cong(tb, "pin", v[1])
        elif k == "system" and len(v) >= 7 and muc in ("netpresentcosts", "annualizedcosts"):
            tb[muc] = v
        elif muc == "excessandunmet" and len(v) > 1:
            if k == "excesselectricity":
                he["du"] = v[1]
        elif muc == "productionsummary" and len(v) > 1 and v[1] is not None:
            if k == "gridpurchases":
                he["mua"] = v[1]
            elif k in ten_pv or (not ten_pv and k.startswith("pv")):
                _cong(he, "pv_sx", v[1])
        elif muc == "consumptionsummary" and len(v) > 1 and v[1] is not None:
            if k == "gridsales":
                he["ban"] = v[1]
            elif k == "total":
                tong_nam["dung"] = v[1]
        elif muc == "compareeconomics" and len(v) >= 3:
            ten = {"netpresentcost": "npc", "capex": "von", "opex": "van_hanh"}.get(k) or ("coe" if k.startswith("lcoe") else None)
            if ten:
                goc[ten] = v[1]
                if he.get(ten) is None:
                    he[ten] = v[2]
                if not tien_te and ten == "npc":
                    tien_te = _tien_te(s[2])
    npc, nam = tb.get("netpresentcosts"), tb.get("annualizedcosts")       # Name, Capital, Operating, Replacement, Salvage, Resource, Total
    if npc:
        he["npc"] = he.get("npc") if he.get("npc") is not None else npc[6]
        he["von"] = he.get("von") if he.get("von") is not None else npc[1]
    if nam and he.get("van_hanh") is None and None not in nam[2:6]:
        he["van_hanh"] = sum(nam[2:6])
    if he.get("npc") is None or (he.get("pv_kw") is None and not any(t == "h" and s and _khoa(s[0]) == "dispatchstrategy" for t, s in khoi)):
        raise ValueError("Báo cáo HOMER này thiếu phần cỡ thiết bị hoặc chi phí. " + CHON_MUC)
    rieng, chung = tb.get("rieng"), tb.get("chung")
    he["bo_doi_dien"] = min(rieng, chung) if rieng and chung else rieng or chung          # hybrid: Converter chỉ là cỡ chặn trên, inverter thật khai theo PV
    he["pin"] = tb.get("pin") or pin_chuoi or None
    _mua_ban(he, _thang(khoi, so))
    if tong_nam.get("dung"):
        he["tai"] = tong_nam["dung"] - (he.get("ban") or 0)
    canh_bao = []
    if khac:
        canh_bao.append(f"Hệ trong báo cáo HOMER có thêm {', '.join(dict.fromkeys(khac))}. Trang chỉ tính PV, inverter, pin lưu trữ và điện lưới.")
    if he.get("mua") is None:
        canh_bao.append("Báo cáo HOMER không có phần Electrical Summary và Grid nên thiếu điện mua lưới. " + CHON_MUC)
    return _ket(he, goc, homer, tien_te, bool(rieng), canh_bao)


def _khach(khoi):
    """Báo cáo Client Proposal: có PV, vốn, chi phí mỗi năm; NPC tính lại từ vốn và chi phí mỗi năm."""
    so = _So()
    he, goc, homer, nhan, muc = {"pv_kw": None}, {}, {}, {}, ""
    chu = " ".join(s for t, s in khoi if t == "p")
    for t, s in khoi:
        if t == "p":
            m = re.match(r"(PV|Storage|Converter|Generator|Grid)\b", s)
            muc = _khoa(m[1]) if m and len(s) < 120 else muc
            continue
        for a, b in zip(s, s[1:]):
            if a and re.search(r"\d", b):
                nhan.setdefault(_khoa(a), b)
                if muc == "pv" and _khoa(a) == "ratedcapacity":
                    _cong(he, "pv_kw", so(b))
                elif muc == "pv" and _khoa(a) == "totalproduction":
                    _cong(he, "pv_sx", so(b))
                elif muc == "storage" and _khoa(a) == "ratedcapacity":
                    _cong(he, "pin_kwh", so(b))
    m = re.search(r"operating costs to (\S+)/yr", chu)
    he["van_hanh"], he["von"] = so(m[1]) if m else None, so(nhan.get("capitalinvestment"))
    m = re.search(r"currently (\S+) per year", chu)
    goc["van_hanh"], npv = so(m[1]) if m else None, so(nhan.get("netpresentvalue"))
    homer = {"irr": so(nhan.get("internalrateofreturn")), "hoan_von": so(nhan.get("simplepayback"))}
    nam, r, lp = (so(nhan.get(k)) for k in ("projectlifetime", "nominaldiscountrate", "expectedinflationrate"))
    if None in (he["pv_kw"], he["van_hanh"], he["von"], nam, r, lp):
        raise ValueError("Báo cáo Client Proposal này thiếu số liệu. " + CHON_MUC)
    thuc = (1 + r / 100) / (1 + lp / 100) - 1
    he_so = (1 - (1 + thuc) ** -nam) / thuc if abs(thuc) > 1e-9 else nam            # HOMER: NPC = vốn + chi phí mỗi năm × hệ số này
    he["npc"] = he["von"] + he["van_hanh"] * he_so
    if goc["van_hanh"] is not None:
        goc["npc"], goc["von"] = goc["van_hanh"] * he_so, 0
        if npv is None or abs(goc["npc"] - he["npc"] - npv) > 0.03 * goc["npc"]:
            goc = {}                                                    # hệ gốc có thiết bị, không phải chỉ dùng điện lưới
    _mua_ban(he, _thang(khoi, so))
    return _ket(he, goc, homer, _tien_te(nhan.get("capitalinvestment", "")), False,
                ["Báo cáo Client Proposal không ghi công suất inverter và NPC: trang tự chọn inverter ở tab 3 và tính lại NPC từ vốn, chi phí mỗi năm, lãi suất trong báo cáo. Muốn đủ số liệu, trong HOMER chọn Report Type là Engineer Detail."])


def _ket(he, goc, homer, tien_te, theo_ty, canh_bao):
    dong = {k: None for k in ("pv_kw", "pin", "bo_doi_dien", "npc", "coe", "van_hanh", "von", "ren", "mua", "ban", "pv_sx")}
    he = {**dong, **he, "homer": {k: v for k, v in homer.items() if v is not None}}
    if he["mua"] is not None:
        he["ban"] = he["ban"] or 0
        if he.get("tai"):
            he["ren"] = round(100 * (1 - he["mua"] / (he["tai"] + he["ban"])), 1)          # cách HOMER tính Renewable fraction
    ds = [he]
    if goc.get("npc") is not None and not goc.get("von") and (he["pv_kw"] or he["pin"]):
        ds.append({**dong, "pv_kw": 0, "npc": goc["npc"], "coe": goc.get("coe"), "van_hanh": goc.get("van_hanh"), "von": 0, "mua": he.get("tai"), "ban": 0})
    elif goc.get("von"):
        canh_bao = canh_bao + ["Hệ gốc (Base Case) trong báo cáo HOMER đã có thiết bị, không phải chỉ dùng điện lưới, nên trang không tính phần tiết kiệm từ báo cáo này. Trong HOMER bấm Change Base Case, chọn hệ chỉ có Grid rồi xuất lại."]
    return {"ds": ds, "tien_te": tien_te or "$", "theo_ty": theo_ty, "canh_bao": canh_bao}
