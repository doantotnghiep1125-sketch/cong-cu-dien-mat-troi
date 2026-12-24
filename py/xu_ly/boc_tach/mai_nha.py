"""Mục 3.2: diện tích mái và số tấm pin từ ảnh vệ tinh.

Tọa độ ảnh tính bằng pixel của ảnh GỐC, gốc ở góc trên bên trái. Sau khi đổi ra mét, trục y hướng lên Bắc.
"""
import math

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import Polygon
from shapely.ops import unary_union


# ---------- Tỉ lệ ảnh ----------
def ti_le_tu_zoom(vi_do, zoom, he_so_anh=1.0):
    """Mét/pixel của bản đồ Web Mercator, ô 256 px. he_so_anh = 2 nếu ảnh xuất ở chế độ scale=2."""
    return 156543.03392 * math.cos(math.radians(vi_do)) / 2**zoom / he_so_anh


def ti_le_tu_hai_diem(a, b, met):
    d = math.dist(a, b)
    if d < 5:
        raise ValueError("Hai điểm quá gần nhau, hãy chọn một cạnh dài hơn.")
    return met / d


# ---------- Khoanh mái tự động ----------
def khoanh_tu_dong(anh_rgb, diem, do_nhay=14):
    """Loang từ điểm bấm ra vùng có màu tương tự, rồi rút gọn thành đa giác. None nếu không tìm được."""
    import cv2                      # nạp khi cần: bản trình duyệt không phải tải OpenCV nếu không khoanh mái
    x, y = int(diem[0]), int(diem[1])
    lab = cv2.cvtColor(cv2.bilateralFilter(anh_rgb, 9, 40, 9), cv2.COLOR_RGB2LAB)
    h, w = lab.shape[:2]
    mat_na = np.zeros((h + 2, w + 2), np.uint8)
    # Độ sáng thay đổi nhiều hơn màu (bóng, nếp tôn) nên cho dung sai rộng hơn
    ds = (do_nhay * 1.6, do_nhay * 0.7, do_nhay * 0.7)
    cv2.floodFill(lab, mat_na, (x, y), 0, ds, ds, 4 | cv2.FLOODFILL_FIXED_RANGE | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
    m = mat_na[1:-1, 1:-1]
    k = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
    m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_CLOSE, k), cv2.MORPH_OPEN, k)
    vien, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    vien = [c for c in vien if cv2.pointPolygonTest(c, (x, y), False) >= 0 and cv2.contourArea(c) > 100]
    if not vien:
        return None
    c = max(vien, key=cv2.contourArea)
    hop = cv2.minAreaRect(c)
    if cv2.contourArea(c) > 0.93 * hop[1][0] * hop[1][1]:      # gần như chữ nhật
        dinh = cv2.boxPoints(hop)
    else:
        dinh = cv2.approxPolyDP(c, 0.012 * cv2.arcLength(c, True), True)[:, 0]
    return [(float(a), float(b)) for a, b in dinh] if len(dinh) >= 3 else None


# ---------- Hình học ----------
def _da_giac(dinh, mpp):
    p = Polygon([(x * mpp, -y * mpp) for x, y in dinh])
    if not p.is_valid:
        raise ValueError("Đường viền tự cắt nhau. Hãy chọn các đỉnh lần lượt theo một chiều.")
    return p


def _goc_canh_dai(p):
    """Góc của cạnh dài so với hướng Đông, độ, ngược chiều kim đồng hồ."""
    q = list(p.minimum_rotated_rectangle.exterior.coords)
    a, b = max(zip(q, q[1:]), key=lambda e: math.dist(*e))
    return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180


def huong_mai(dinh, bac=0.0, noc_canh_dai=True):
    """Hai hướng dốc có thể có (độ từ Bắc, theo chiều kim đồng hồ), vuông góc với nóc mái.

    bac: hướng Bắc lệch bao nhiêu độ theo chiều kim đồng hồ so với phía trên của ảnh.
    """
    noc = _goc_canh_dai(_da_giac(dinh, 1.0)) + (0 if noc_canh_dai else 90)
    a = (90 - (noc + 90) - bac) % 180
    return sorted((round(a, 1) % 360, round(a + 180, 1) % 360))


def homer_azimuth(tu_bac):
    """HOMER quy ước 0 = Nam, dương về phía Tây."""
    return (tu_bac - 180 + 180) % 360 - 180


def tinh_mai(dinh, mpp, nghieng=0.0, vat_can=(), lui_bien=0.0):
    """Diện tích theo mặt mái thật (đã chia cos độ nghiêng), m²."""
    p = _da_giac(dinh, mpp)
    trong = p.buffer(-lui_bien) if lui_bien else p
    if vat_can:
        trong = trong.difference(unary_union([_da_giac(v, mpp) for v in vat_can]))
    c = math.cos(math.radians(nghieng))
    return {"chieu_bang_m2": p.area, "mai_m2": p.area / c, "dung_duoc_m2": trong.area / c, "_vung": trong, "_mai": p}


def xep_pin(kq, dai, rong, wp, nghieng=0.0, noc_canh_dai=True, doc_theo_doc=True,
            khe=0.02, hang_moi_cum=0, loi_di=0.6, goc=None, khe_hang=None):
    """Xếp tấm pin thành lưới song song với nóc mái, thử nhiều vị trí bắt đầu và giữ phương án nhiều tấm nhất.

    doc_theo_doc: cạnh dài của tấm nằm theo chiều dốc. hang_moi_cum = 0: không chừa lối đi.
    goc: hướng của hàng tấm (độ so với hướng Đông, ngược chiều kim đồng hồ); None thì theo nóc mái.
    khe_hang: khoảng hở giữa hai hàng (m), ví dụ để hàng trước không che hàng sau khi lắp khung nghiêng; None thì bằng khe.
    Trả về (số tấm, kWp, danh sách tấm theo mét), tấm xếp theo đường rắn bò: hết hàng này quay đầu sang hàng kế tiếp,
    để các tấm liền nhau trong danh sách nằm cạnh nhau trên mái (thứ tự đi dây của chuỗi).
    """
    vung = kq["_vung"]
    if vung.is_empty:
        return 0, 0.0, []
    if goc is None:
        goc = _goc_canh_dai(kq["_mai"]) + (0 if noc_canh_dai else 90)
    khe_hang = khe if khe_hang is None else khe_hang
    tam = vung.centroid
    v = affinity.rotate(vung, -goc, origin=tam)
    a, b = (rong, dai) if doc_theo_doc else (dai, rong)
    b *= math.cos(math.radians(nghieng))          # nhìn từ trên xuống, chiều dốc bị ngắn lại
    x0, y0, x1, y1 = v.bounds
    if (x1 - x0) * (y1 - y0) / (a * b) > 200_000:
        raise ValueError("Vùng mái quá lớn so với tấm pin. Hãy kiểm tra lại tỉ lệ ảnh.")
    shapely.prepare(v)
    tot = np.empty(0, object)
    for dy in np.linspace(0, b, 5, endpoint=False):
        ys, y, n = [], y0 + dy, 0
        while y + b <= y1:
            ys.append(y)
            n += 1
            y += b + (loi_di if hang_moi_cum and n % hang_moi_cum == 0 else khe_hang)
        for dx in np.linspace(0, a, 5, endpoint=False):
            xs = np.arange(x0 + dx, x1 - a, a + khe)
            if not len(xs) or not ys:
                continue
            X, Y = np.meshgrid(xs, ys)
            o = shapely.box(X.ravel(), Y.ravel(), X.ravel() + a, Y.ravel() + b)
            o = o[shapely.covers(v, o)]
            if len(o) > len(tot):
                tot = o
    tam_pin = [affinity.rotate(o, goc, origin=tam) for o in _ran_bo(tot)]
    return len(tam_pin), len(tam_pin) * wp / 1000, tam_pin


def _ran_bo(o):
    """Sắp tấm (lưới chưa xoay) theo từng hàng từ trên xuống, hàng lẻ đi trái sang phải, hàng chẵn đi ngược lại."""
    if not len(o):
        return []
    b = shapely.bounds(o)
    hang = {}
    for i, (x, y) in enumerate(zip(b[:, 0], b[:, 1])):
        hang.setdefault(round(y, 4), []).append((x, i))
    ra = []
    for k, y in enumerate(sorted(hang, reverse=True)):
        ra += [o[i] for _, i in sorted(hang[y], reverse=bool(k % 2))]
    return ra


def ve(anh_rgb, mpp=None, dinh=(), vat_can=(), tam_pin=(), thuoc=()):
    """Vẽ kết quả lên bản sao của ảnh."""
    import cv2
    a = anh_rgb.copy()
    net = max(2, round(max(a.shape[:2]) / 500))
    def diem(ds):
        return np.array(ds, dtype=np.float64).round().astype(np.int32)
    if len(tam_pin):
        lop = a.copy()
        hinh = [diem([(x / mpp, -y / mpp) for x, y in p.exterior.coords]) for p in tam_pin]
        cv2.fillPoly(lop, hinh, (20, 60, 150))
        a = cv2.addWeighted(lop, 0.65, a, 0.35, 0)
        cv2.polylines(a, hinh, True, (190, 215, 255), 1)
    for ds, mau, kin in [(dinh, (255, 170, 0), True), *((v, (230, 40, 40), True) for v in vat_can), (thuoc, (0, 220, 90), False)]:
        if len(ds) > 1:
            cv2.polylines(a, [diem(ds)], kin and len(ds) > 2, mau, net, cv2.LINE_AA)
        for p in diem(ds) if len(ds) else ():
            cv2.circle(a, tuple(int(i) for i in p), net * 2, mau, -1, cv2.LINE_AA)
    return a
