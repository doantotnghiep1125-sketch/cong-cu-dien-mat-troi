"""Lấy tọa độ từ chữ người dùng dán vào: tọa độ, hoặc link Google Maps (cả link rút gọn)."""
import http.client
import re
import sys
from urllib.parse import unquote, urlsplit

SO = r"(-?\d{1,3}(?:\.\d+)?)"
RUT_GON = {"maps.app.goo.gl": "/", "goo.gl": "/maps/"}         # chỉ mở link rút gọn của Google


def _hop_le(a, b):
    a, b = float(a), float(b)
    return (a, b) if abs(a) <= 85 and abs(b) <= 180 else None


def _tu_link(s):
    s = unquote(unquote(s))
    for mau in (rf"!3d{SO}!4d{SO}", rf"[?&](?:q|query|ll|center|destination)=(?:loc:)?{SO},\+?\s*{SO}", rf"/(?:search|place)/{SO},\+?\s*{SO}", rf"@{SO},{SO}"):
        m = re.search(mau, s)
        if m and _hop_le(*m.groups()):
            return _hop_le(*m.groups())
    return None


def _mo_rut_gon(s):
    """Đọc địa chỉ đích của link rút gọn, không tải trang đích."""
    u = urlsplit(s)
    if not u.path.startswith(RUT_GON.get(u.hostname, "\0")):
        return None
    if sys.platform == "emscripten":         # bản chạy trong trình duyệt không mở được link của tên miền khác
        raise ValueError("Bản web không mở được link rút gọn. Hãy mở link đó, chép link đầy đủ trên thanh địa chỉ (hoặc tọa độ) rồi dán vào đây.")
    c = http.client.HTTPSConnection(u.hostname, timeout=10)
    try:
        c.request("GET", u.path, headers={"User-Agent": "Mozilla/5.0"})
        return c.getresponse().getheader("Location")
    except OSError:
        raise ValueError("Không mở được link rút gọn. Hãy kiểm tra mạng, hoặc dán tọa độ.")
    finally:
        c.close()


def tim(y):
    """Trả về {vi, kinh}; {} nếu là địa chỉ bằng chữ."""
    s = str(y.get("chu") or "").strip()[:4000]
    m = re.fullmatch(rf"\(?{SO}\s*[,;\s]\s*{SO}\)?", s)
    kq = _hop_le(*m.groups()) if m else None
    dms = re.findall(r"(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)[\"″]\s*([NSEWBNĐT])", s)
    if not kq and len(dms) == 2:
        kq = _hop_le(*((int(d) + int(p) / 60 + float(g) / 3600) * (-1 if h in "SW" else 1) for d, p, g, h in dms))
    if not kq and re.match(r"https?://", s):
        kq = _tu_link(s) or _tu_link(_mo_rut_gon(s) or "")
        if not kq:
            raise ValueError("Link này không có tọa độ. Trong Google Maps, bấm chuột phải vào mái nhà, bấm vào dòng tọa độ để chép rồi dán vào đây.")
    return {"vi": kq[0], "kinh": kq[1]} if kq else {}
