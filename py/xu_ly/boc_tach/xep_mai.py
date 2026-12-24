"""Xếp tấm pin theo bộ tiêu chuẩn dân dụng hoặc C&I (số liệu ở xu_ly/tieu_chuan.py), và đo lại phương án để kiểm tra.

Tọa độ: mét, x về bên phải, y lên trên. Với mái vẽ trên bản đồ, phía trên là hướng Bắc.
Mọi khoảng cách đo trên hình chiếu bằng. Trên mái dốc khoảng thật dài hơn (chia cos độ dốc) nên cách đo này thiên về an toàn.
"""
import math

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, Point, box
from shapely.ops import substring, unary_union

from .. import tieu_chuan as TC
from . import mai_nha

EPS = 1e-6


# ---------- Mép mái, vật cản, bóng che ----------
def goi_y_canh(p, kieu, huong, loai, bac=0.0):
    """Đoán loại từng cạnh: cạnh phía trên của mái dốc là nóc; mái bằng nhà xưởng thường có lan can. Người dùng sửa lại được."""
    q = list(p.exterior.coords)
    if kieu == "bang":
        return ["lan_can" if loai == "ci" else "tu_do"] * (len(q) - 1)
    if huong is None:
        return ["tu_do"] * (len(q) - 1)
    h = math.radians(huong + bac)
    len_doc = (-math.sin(h), -math.cos(h))                  # hướng đi lên nóc
    chieu = 1 if p.exterior.is_ccw else -1
    ra = []
    for (x0, y0), (x1, y1) in zip(q, q[1:]):
        d = math.hypot(x1 - x0, y1 - y0) or 1
        ngoai = (chieu * (y1 - y0) / d, -chieu * (x1 - x0) / d)
        ra.append("noc" if ngoai[0] * len_doc[0] + ngoai[1] * len_doc[1] > math.cos(math.radians(30)) else "tu_do")
    return ra


def vung_bong(p, cao, vi_do, bac=0.0):
    """Vùng bị vật cao `cao` (m, tính từ mặt pin) che từ 9 giờ đến 15 giờ vào Đông chí, Xuân phân và Hạ chí. Coi mặt pin là phẳng ngang."""
    if cao <= 0:
        return p
    phi, b = math.radians(vi_do), math.radians(bac)
    ra = [p]
    for do in (-23.45, 0.0, 23.45):
        d, truoc = math.radians(do), None
        for gio in range(9, 16):
            h = math.radians(15 * (gio - 12))
            len_ = math.sin(phi) * math.sin(d) + math.cos(phi) * math.cos(d) * math.cos(h)
            if len_ < 0.1:
                truoc = None
                continue
            dong, bac_ = -math.cos(d) * math.sin(h), math.sin(d) * math.cos(phi) - math.cos(d) * math.sin(phi) * math.cos(h)
            x, y = -dong / len_ * cao, -bac_ / len_ * cao                      # bóng đổ ngược phía mặt trời
            x, y = x * math.cos(b) + y * math.sin(b), -x * math.sin(b) + y * math.cos(b)
            q = affinity.translate(p, x, y)
            if truoc is not None:
                ra.append(unary_union([p, truoc, q]).convex_hull)
            truoc = q
    return unary_union(ra)


def _vung(p, canh, g, vat, vi_do, bac):
    """Phần mái được đặt tấm sau khi trừ mép mái, vật cản và bóng che. vat: [(đa giác, loại, chiều cao)]."""
    cach = {"tu_do": g["mep"], "lan_can": g["lan_can"], "noc": g["noc"], "noi": g["khe_nhom"] / 2}
    q = list(p.exterior.coords)
    bo = [LineString([a, b]).buffer(cach[c], quad_segs=16) for a, b, c in zip(q, q[1:], canh) if cach[c] > 0]
    bo += [v.buffer(g[loai], quad_segs=16) if g[loai] > 0 else v for v, loai, _ in vat]
    bong = unary_union([vung_bong(v, cao, vi_do, bac) for v, _, cao in vat if cao > 0]) if any(c > 0 for *_, c in vat) else None
    trong = p.difference(unary_union(bo)) if bo else p
    return (trong.difference(bong) if bong is not None else trong), bong


# ---------- Lưới tấm có chia nhóm ----------
def _truc(W, a, khe, gh, khe_nhom, them=lambda s, i: 0.0, it_nhat=1):
    """Vị trí đầu mỗi tấm và số thứ tự nhóm trên một chiều dài W: nhiều tấm nhất, ít nhóm nhất, các nhóm gần bằng nhau.

    them(s, i): phần lối đi cộng vào trước tấm thứ i của nhóm có s tấm.
    """
    L = [0.0]
    while True:
        s = len(L)
        d = s * a + (s - 1) * khe + them(s, s - 1)
        if d > W + EPS:
            break
        L.append(d)
    toi_da = len(L) - 1
    if toi_da < 1:
        return [], []
    moi = max(1, sum(1 for x in L[1:] if x <= gh + EPS))
    tot = (0, 0)
    k = it_nhat
    while True:
        n = min(k * moi, toi_da)
        while n:
            c, du = divmod(n, k)
            if (k - du) * L[c] + du * L[min(c + 1, toi_da)] + (min(k, n) - 1) * khe_nhom <= W + EPS:
                break
            n -= 1
        if n > tot[0]:
            tot = (n, k)
        if k * moi >= toi_da or k > 400:
            break
        k += 1
    n, k = tot
    if not n:
        return [], []
    c, du = divmod(n, k)
    vt, nhom, x = [], [], 0.0
    for j in range(k):
        s = c + (1 if j < du else 0)
        if not s:
            continue
        for i in range(s):
            vt.append(x + i * (a + khe) + them(s, i))
            nhom.append(j)
        x += L[s] + khe_nhom
    return vt, nhom


def _xep(v, a, b, khe, khe_hang, g, gh_y, lan, cap=1, len_nguoc=0, chia=None):
    """Lưới trên vùng v đã xoay cho hàng tấm nằm ngang. Trả về mảng tấm và (hàng, cột, nhóm) của từng tấm.

    len_nguoc: phía có nóc mái (1: trên, -1: dưới), mảng pin đặt sát phía này để hai mặt dốc cân đối; 0: đặt giữa.
    lan(s, i): lối đi dọc mái trong nhóm có s hàng; cap: số cột tấm liền nhau trong một dải (1: liền khối).
    chia: (bề rộng lối đi) nếu cần chẻ đôi mảng để có lối từ diềm lên nóc.
    """
    x0, y0, x1, y1 = v.bounds
    W, H = x1 - x0, y1 - y0
    A = cap * a + (cap - 1) * khe
    if A > W + EPS:                                             # mái hẹp hơn một dải
        cap, A = 1, a
    if W * H / (a * b) > 200_000:
        raise ValueError("Vùng mái quá lớn so với tấm pin. Hãy kiểm tra lại tỉ lệ ảnh.")
    tot, tt = np.empty(0, object), None

    def cot(d, khe_nhom, it_nhat):
        vt, nh = _truc(d, A, g["khe_dai"] if cap > 1 else khe, g["nhom"], khe_nhom, it_nhat=it_nhat)
        return [x + i * (a + khe) for x in vt for i in range(cap)], [j for j in nh for _ in range(cap)]

    def cac_lech(thu, dai, cuoi, buoc, ti=0.5):
        """Các vị trí bắt đầu: mảng nằm giữa trước, sau đó dịch dần."""
        vt, nh = thu(dai)
        giua = [((dai - vt[-1] - cuoi) * ti, vt, nh)] if vt else []
        return giua + [(d, *thu(dai - d)) for d in np.linspace(0, buoc, 5, endpoint=False)]
    mot_nhom = bool(chia) and W <= g["nhom"] + EPS              # hai nửa hai bên lối đi vẫn là một nhóm
    if chia and not mot_nhom:
        chia = max(chia, g["khe_nhom"])
    ds_cot = cac_lech(lambda d: cot(d, chia or g["khe_nhom"], 2 if chia else 1), W, a, A)
    for dy, ys, ny in cac_lech(lambda d: _truc(d, b, khe_hang, gh_y, g["khe_nhom"], lan), H, b, b, (len_nguoc + 1) / 2):
        if not ys:
            continue
        for dx, xs, nx in ds_cot:
            if not xs or len(xs) * len(ys) <= len(tot):
                continue
            X, Y = np.meshgrid(np.asarray(xs) + x0 + dx, np.asarray(ys) + y0 + dy)
            o = shapely.box(X.ravel() + EPS, Y.ravel() + EPS, X.ravel() + a - EPS, Y.ravel() + b - EPS)
            giu = shapely.covers(v, o)
            if cap > 1:                                         # mỗi dải luôn đủ cặp để mép mảng thẳng
                giu = np.repeat(giu.reshape(-1, cap).all(1), cap)
            if giu.sum() > len(tot) * 1.02:                     # chỉ lệch khỏi chính giữa khi được thêm trên 2% số tấm
                C, R = np.meshgrid(np.arange(len(xs)), np.arange(len(ys)))
                NX, NY = np.meshgrid(nx, ny)
                if mot_nhom:
                    NX = NX * 0
                tot, tt = o[giu], np.stack([R.ravel()[giu], C.ravel()[giu], (NY * 1000 + NX).ravel()[giu]], axis=1)
    return tot, tt


def _chon(R, C, n, a, b, len_nguoc, cap=1):
    """Chọn n tấm liền khối trong một nhóm: chữ nhật cân đối, ít tấm lẻ, gần nóc mái. Trả về chỉ số tấm được chọn."""
    r0, c0 = R.min(), C.min()
    M = np.zeros((R.max() - r0 + 1, C.max() - c0 + 1), int)
    vt = {}
    for i, (r, c) in enumerate(zip(R - r0, C - c0)):
        M[r, c] = 1
        vt[r, c] = i
    S = np.pad(M.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    tot, chon = None, None
    for h in range(1, M.shape[0] + 1):
        for w in range(max(1, math.ceil(n / h)), M.shape[1] + 1):
            dem = S[h:, w:] - S[:-h, w:] - S[h:, :-w] + S[:-h, :-w]
            hop = np.argwhere((dem >= n) & (dem - n < w))
            if not len(hop):
                continue
            du = dem[hop[:, 0], hop[:, 1]] - n
            thieu = h * w - dem[hop[:, 0], hop[:, 1]]
            xa = (M.shape[0] - h - hop[:, 0]) if len_nguoc > 0 else hop[:, 0]           # số hàng tính từ nóc
            giua = np.abs(hop[:, 1] + w / 2 - M.shape[1] / 2)
            le = ((hop[:, 1] + c0) % cap > 0) + (w % cap > 0)                                   # cắt đôi một dải
            diem = 0.6 * le + (du > 0) * 1.2 + thieu * 0.4 + abs(math.log(w * a / (h * b) / 1.8)) + 0.03 * xa + 0.01 * giua
            j = int(diem.argmin())
            if tot is None or diem[j] < tot - 1e-9:
                tot, chon = diem[j], (hop[j][0], hop[j][1], h, w)
    if chon is None:
        return None
    y, x, h, w = chon
    hang = range(y + h - 1, y - 1, -1) if len_nguoc > 0 else range(y, y + h)              # đi từ nóc xuống, bỏ tấm thừa ở hàng cuối
    ds = [vt[r, c] for r in hang for c in range(x, x + w) if M[r, c]]
    return ds[:n]


def xep(p, canh, g, sua, loai, vat, dai, rong, nghieng_tam, nghieng_mai, goc, doc, khe, khe_hang, hang, vi_do, bac, can, huong_doc, kieu_xep="lien"):
    """Xếp tấm trên một mái. Trả về dict: tấm (thứ tự đi dây), nhóm của từng tấm, chỉ số tấm tự bỏ khi chỉ cần `can` tấm, vùng cấm…"""
    a, b = (rong, dai) if doc else (dai, rong)
    b *= math.cos(math.radians(nghieng_tam))
    cos_mai = math.cos(math.radians(nghieng_mai))
    tam_xoay = p.centroid
    xoay = lambda x: affinity.rotate(x, -goc, origin=tam_xoay)
    px = xoay(p)
    mx0, my0, mx1, my1 = px.bounds
    ghi, chuan = [], TC.goc_chuan(loai)

    # Hướng đi lên nóc trong lưới đã xoay: +1 là phía trên
    len_nguoc = 0
    if huong_doc is not None:
        h = math.radians(huong_doc + bac + 180)
        r = math.radians(-goc)
        len_nguoc = 1 if math.sin(r) * math.sin(h) + math.cos(r) * math.cos(h) > 0 else -1

    cap = TC.CAP if kieu_xep == "dai" else 1

    def lan(s, i):
        """Lối kỹ thuật dọc mái: một lối ở khoảng một phần ba chiều dốc tính từ nóc (mái bằng: ở giữa), hoặc cứ `hang` hàng một lối."""
        du = max(0.0, g["loi_mang"] - khe_hang)
        if hang:
            return i // hang * du
        if cap == 1 or s < 4:
            return 0.0
        tren = max(2, round(s / 3))
        return du if i >= (s - tren if len_nguoc > 0 else tren if len_nguoc < 0 else s // 2) else 0.0

    def thu():
        vung, bong = _vung(p, canh, g, vat, vi_do, bac)
        trong = {"vung": vung, "bong": bong, "o": np.empty(0, object), "tt": None}
        if vung.is_empty:
            return trong
        v = xoay(vung)
        shapely.prepare(v)
        tot = _xep(v, a, b, khe, khe_hang, g, g["nhom"] * cos_mai, lan, cap, len_nguoc)
        if g["loi_doc"] > 0 and nghieng_mai > TC.DOC_IFC and len(tot[0]) and _loi_doc(tot[0], px) < g["loi_doc"] - EPS:
            pa = []
            if px.area > 0.9 * (mx1 - mx0) * (my1 - my0):       # mái gần chữ nhật: lối đi sát một cạnh bên
                for cat in (box(mx0 - 1, my0 - 1, mx0 + g["loi_doc"], my1 + 1), box(mx1 - g["loi_doc"], my0 - 1, mx1 + 1, my1 + 1)):
                    w = v.difference(cat)
                    if not w.is_empty:
                        shapely.prepare(w)
                        pa.append(_xep(w, a, b, khe, khe_hang, g, g["nhom"] * cos_mai, lan, cap, len_nguoc))
            pa.append(_xep(v, a, b, khe, khe_hang, g, g["nhom"] * cos_mai, lan, cap, len_nguoc, g["loi_doc"]))
            pa = [x for x in pa if len(x[0]) and _loi_doc(x[0], px) >= g["loi_doc"] - 1e-4]
            if pa:
                tot = max(pa, key=lambda x: len(x[0]))
        trong["o"], trong["tt"] = tot
        return trong
    k = thu()
    ty_le = lambda n: n * a * b / p.area
    if loai == "dan_dung" and "noc" not in sua and "noc" in canh and ty_le(min(can or 1e9, len(k["o"]))) > TC.TY_LE_NOC:
        g["noc"] = chuan["noc"] = TC.NOC_LON
        ghi.append("Tấm pin phủ quá 33% diện tích mặt mái nên khoảng chừa nóc tự tăng lên 0,91 m (IFC 1204).")
        k = thu()

    # Thứ tự đi dây: hết nhóm này sang nhóm khác, trong nhóm đi rắn bò; xếp theo dải thì đi dọc từng dải để dây không băng qua lối đi
    o, tt, thu_tu, nhom = k["o"], k["tt"], [], []
    if len(o):
        for i_nhom, m in enumerate(sorted(set(tt[:, 2]), key=lambda x: (-(x // 1000), x % 1000))):
            idx = np.flatnonzero(tt[:, 2] == m)
            doc_dai = cap > 1
            for j, r in enumerate(sorted(set(tt[idx, int(doc_dai)]), reverse=not doc_dai)):
                hang_r = sorted((i for i in idx if tt[i, int(doc_dai)] == r), key=lambda i: tt[i, int(not doc_dai)], reverse=bool(j % 2) != doc_dai)
                thu_tu += hang_r
                nhom += [i_nhom] * len(hang_r)
        o, tt = o[thu_tu], tt[thu_tu]
    nhom = np.asarray(nhom, int)

    # Chỉ cần `can` tấm: lấy trọn các nhóm lớn trước, phần còn lại lấy một khối chữ nhật gọn trong nhóm nhỏ nhất đủ chỗ
    # Xếp theo dải: lấy trọn từng dải từ một đầu mái, như vậy mảng pin vuông vức và phần mái trống dồn về một đầu
    bo = []
    dai_ds = {}
    if cap > 1 and can and can < len(o):
        for i in range(len(o)):
            dai_ds.setdefault(int(tt[i, 1]) // cap, []).append(i)
    if dai_ds and can >= 3 * max(map(len, dai_ds.values())):
        giu, truoc = [], 0
        for c in sorted(dai_ds):
            ds = sorted(dai_ds[c], key=lambda i: (-tt[i, 0] if (len_nguoc or 1) > 0 else tt[i, 0], tt[i, 1]))       # từ nóc xuống
            con = can - len(giu)
            if con < len(ds):
                if con:
                    ghi.append(f"Dải cuối mới có {con}/{len(ds)} tấm. Muốn mảng pin vuông vức hơn, hãy chọn cho mái này {can - con} hoặc {can - con + len(ds)} tấm.")
                giu += ds[:con]
                break
            giu += ds
        giu = set(giu)
        bo = [i for i in range(len(o)) if i not in giu]
    elif can and can < len(o):
        giu, con = set(), can
        cac = {j: np.flatnonzero(nhom == j) for j in range(nhom.max() + 1)}
        while con:
            du = [j for j in cac if len(cac[j]) >= con]
            if du:
                idx = cac[min(du, key=lambda j: (len(cac[j]), j))]
                c = _chon(tt[idx, 0], tt[idx, 1], con, a, b, len_nguoc or 1, cap)
                giu |= {int(idx[i]) for i in (c if c is not None else range(con))}
                break
            j = max(cac, key=lambda j: (len(cac[j]), -j))
            giu |= {int(i) for i in cac.pop(j)}
            con = can - len(giu)
        bo = [i for i in range(len(o)) if i not in giu]
    return {"o": list(affinity_nhieu(o, goc, tam_xoay)), "nhom": nhom.tolist(), "bo": bo, "vung": k["vung"], "bong": k["bong"], "ghi": ghi, "chuan": chuan,
            "xoay": xoay, "goc": goc, "tam_xoay": tam_xoay, "cos_mai": cos_mai, "o_x": o, "tt": tt, "khe_hang": khe_hang, "len_nguoc": len_nguoc, "kieu_xep": kieu_xep}


def affinity_nhieu(o, goc, tam):
    return [affinity.rotate(x, goc, origin=tam) for x in o]


def _loi_doc(o, px):
    """Bề rộng (m) của dải trống rộng nhất chạy suốt từ diềm lên nóc, kể cả dải sát hai cạnh bên. Lưới đã xoay."""
    x0, _, x1, _ = px.bounds
    b = shapely.bounds(np.asarray(o, object))
    doan = sorted(zip(b[:, 0], b[:, 2]))
    rong, den = 0.0, x0
    for c, d in doan:
        rong = max(rong, c - den)
        den = max(den, d)
    return max(rong, x1 - den)


# ---------- Máng DC và lối đi kỹ thuật ----------
def _tranh(duong, can):
    """Cho đường máng đi vòng theo mép các vật cản (đã nới rộng), theo phía ngắn hơn."""
    for q in can:
        gn = duong.intersection(q)
        if gn.length < 0.05:
            continue
        moc = sorted((duong.project(Point(x)), x) for x in shapely.get_coordinates(duong.intersection(q.exterior)))
        if len(moc) < 2:                                        # một đầu máng nằm trong vùng vật cản: cắt bỏ phần đó
            con = duong.difference(q)
            duong = max(getattr(con, "geoms", [con]), key=lambda x: x.length) if not con.is_empty else duong
            continue
        (d1, p1), (d2, p2) = moc[0], moc[-1]
        v = LineString(q.exterior.coords)
        s1, s2 = sorted((v.project(Point(p1)), v.project(Point(p2))))
        trong, ngoai = substring(v, s1, s2), LineString([*substring(v, s2, v.length).coords, *substring(v, 0, s1).coords])
        vong = list(min((trong, ngoai), key=lambda x: x.length).coords)
        if Point(vong[0]).distance(Point(p1)) > Point(vong[-1]).distance(Point(p1)):
            vong.reverse()
        dau = list(substring(duong, 0, d1).coords) if d1 > 0 else []
        cuoi = list(substring(duong, d2, duong.length).coords) if d2 < duong.length else []
        duong = LineString([*dau, *vong, *cuoi])
    return duong


def mang_loi(p, vat, g, k, giu):
    """Đường máng DC sơ bộ và các lối đi kỹ thuật cho những tấm đang giữ.

    Mỗi hàng nhóm có một máng dọc mái, đặt trong lối kỹ thuật (không có lối thì sát mép dưới mảng pin). Một máng gom chạy
    trong khe giữa hai nhóm, hoặc bên hông mảng pin, dẫn xuống mép mái phía diềm để vào inverter.
    """
    if not giu:
        return {"mang": [], "loi": None, "mang_m": 0.0, "ngoai": 0.0, "trong_loi": False}
    dau = -1 if k["len_nguoc"] < 0 else 1                        # lật lưới để nóc mái luôn ở phía trên
    lat = lambda x: affinity.scale(x, 1, dau, origin=(0, 0))
    ve = lambda x: affinity.rotate(lat(x), k["goc"], origin=k["tam_xoay"])
    B = shapely.bounds(k["o_x"][giu])
    if dau < 0:
        B = np.stack([B[:, 0], -B[:, 3], B[:, 2], -B[:, 1]], axis=1)
    px = lat(k["xoay"](p))
    x0, y0, x1, y1 = B[:, 0].min(), B[:, 1].min(), B[:, 2].max(), B[:, 3].max()

    def khoang(t, d, tu):
        """Các khoảng trống rộng từ `tu` mét trên một chiều, nằm giữa những tấm đang giữ."""
        ra, den = [], None
        for c, e in sorted(set(zip(np.round(B[t, d], 4), np.round(B[t, d + 2], 4)))):
            if den is not None and c - den >= tu - 1e-3:
                ra.append((den, c))
            den = e if den is None else max(den, e)
        return ra
    het = np.ones(len(B), bool)
    rong = max(0.4, min(g["loi_mang"], k["khe_hang"] + 0.2)) if k["khe_hang"] < g["loi_mang"] else k["khe_hang"]
    hang_nhom = k["tt"][giu, 2] // 1000

    # Máng dọc mái, mỗi hàng nhóm một máng
    ngang, loi_ngang, trong_loi = [], [], True
    for j in sorted(set(hang_nhom)):
        t = hang_nhom == j
        a0, a1, b0, b1 = B[t, 0].min(), B[t, 2].max(), B[t, 1].min(), B[t, 3].max()
        ds = khoang(t, 1, rong)
        moc = b1 - (b1 - b0) / 3 if k["len_nguoc"] else (b0 + b1) / 2
        if ds:
            c, e = min(ds, key=lambda z: abs((z[0] + z[1]) / 2 - moc))
            y = c + min(0.12, (e - c) / 2)                      # sát mép dưới của lối, chừa phần còn lại để đi
            loi_ngang += [box(a0, *z[:1], a1, z[1]) for z in ds if z[1] - z[0] >= 0.55]
        else:
            y, trong_loi = b0 - 0.2, False
        ngang.append((y, a0, a1))
    loi_ngang += [box(x0, c, x1, e) for c, e in khoang(het, 1, 1.2)]
    loi_doc = khoang(het, 0, 1.2)

    # Máng gom: thử từng khe giữa các nhóm và hai bên hông, lấy phương án ngắn nhất, không đi ra ngoài mái
    ne = unary_union([lat(k["xoay"](v)).buffer(1.5 if l == "loi_ra" else 0.15) for v, l, _ in vat]) if vat else None      # tránh lối ra mái và vật cản nếu có tuyến khác
    tren, giua, tot = max(y for y, *_ in ngang), (x0 + x1) / 2, None
    for x in [c + 0.2 for c, _ in loi_doc] + [x0 - 0.3, x1 + 0.3]:
        thang = LineString([(x, tren), (x, px.bounds[1] - 1)]).intersection(px)
        doan = [q for q in getattr(thang, "geoms", [thang]) if q.length > 0.05]
        gan = [q for q in doan if q.distance(Point(x, tren)) < 0.05]
        gom = LineString([(x, tren), (x, gan[0].bounds[1])]) if gan else LineString([(x, tren), (x, min(y for y, *_ in ngang) - 0.01)])
        ds = [gom] + [LineString([(min(a0, x), y), (max(a1, x), y)]) for y, a0, a1 in ngang]
        ngoai = sum(q.difference(px).length for q in ds) + (0 if gan else 50) + (0 if gom.bounds[1] <= min(y for y, *_ in ngang) + 0.01 else 50)
        gia = sum(q.length for q in ds) + 50 * ngoai + 0.05 * abs(x - giua) + (20 * gom.intersection(ne).length if ne is not None else 0)
        if tot is None or gia < tot[0]:
            tot = (gia, ds, sum(q.difference(px).length for q in ds))
    _, ds, ngoai = tot
    can = [lat(k["xoay"](v)).buffer(0.15, join_style="mitre") for v, *_ in vat]
    can = [q for q in getattr(unary_union(can), "geoms", [unary_union(can)]) if q.geom_type == "Polygon"] if can else []
    ds = [_tranh(q, can) for q in ds]
    that = lambda q: sum(math.hypot(u[0] - v[0], (u[1] - v[1]) / k["cos_mai"]) for u, v in zip(q.coords, q.coords[1:]))      # dài thật theo mặt mái
    tam = unary_union([lat(x) for x in k["o_x"][giu]]) if vat or len(loi_doc) or loi_ngang else None
    loi = None
    if loi_doc or loi_ngang:
        loi = unary_union([box(c, y0, e, y1) for c, e in loi_doc] + loi_ngang).intersection(px).difference(tam)
        if vat:
            loi = loi.difference(unary_union([lat(k["xoay"](v)) for v, *_ in vat]))
        loi = ve(loi)
    return {"mang": [{"loai": "gom" if i == 0 else "doc", "duong": ve(q), "m": that(q)} for i, q in enumerate(ds)], "loi": loi,
            "mang_m": sum(map(that, ds)), "ngoai": ngoai, "trong_loi": trong_loi}


# ---------- Đo lại phương án ----------
def tom_nhom(k, giu, w):
    """Từng nhóm còn tấm: số tấm, kích thước thật (mét, dọc theo mặt mái), khung bao."""
    ra = []
    for j in sorted({k["nhom"][i] for i in giu}):
        ds = [k["o"][i] for i in giu if k["nhom"][i] == j]
        x0, y0, x1, y1 = unary_union([k["xoay"](x) for x in ds]).bounds
        ra.append({"tam": len(ds), "kwp": len(ds) * w / 1000, "dai": x1 - x0, "rong": (y1 - y0) / k["cos_mai"], "hop": unary_union(ds),
                   "khung": affinity.rotate(box(x0, y0, x1, y1), k["goc"], origin=k["tam_xoay"])})
    return ra


def _vn(x, le=2):
    return f"{x:.{le}f}".rstrip("0").rstrip(".").replace(".", ",") if le else f"{x:.0f}"


def kiem_tra(p, canh, g, sua, loai, vat, k, nhom, giu, nghieng_mai, m, can, ml):
    """So phương án (các tấm đang giữ) với bộ tiêu chuẩn gốc. Mỗi dòng: muc = dat, xem (cần kiểm tra), sai."""
    chuan = k["chuan"]
    ra = []

    def them(muc, ten, chu, khoa=None, nguon=None, can_cu=None):
        t = TC.THAM_SO.get(khoa)
        cc, ng = (t[3 if loai == "ci" else 2][1:]) if t else (can_cu or "pccc", nguon or "c07")
        ra.append({"muc": muc, "ten": ten, "chu": chu, "can_cu": cc, "nguon": ng})
    if not giu:
        them("sai", "Chỗ đặt tấm pin", "Sau khi chừa các khoảng cách thì không còn chỗ đặt tấm nào. Mái hẹp dưới khoảng 6,5 m thì không đủ chỗ khi mỗi mép chừa 2 m. Xem lại loại từng cạnh (nóc, nối với mái khác), vật cản, hoặc sửa khoảng cách trong bảng ở đầu tab.", can_cu="thong_le", nguon="tl")
    pin = [k["o"][i] for i in giu]
    tat = unary_union(pin) if pin else None

    def do(khoa, ten, hinh, khong_co=None):
        """Khoảng cách nhỏ nhất từ tấm pin tới các hình, so với giá trị gốc."""
        if not hinh:
            if khong_co:
                them(*khong_co[:1], ten, khong_co[1], khoa)
            return
        if tat is None:
            return
        d, y = tat.distance(unary_union(hinh)), chuan[khoa]
        thieu = d < y - 0.005
        bat_buoc = TC.THAM_SO[khoa][3 if loai == "ci" else 2][1] in ("pccc", "du_an")
        them("dat" if not thieu else ("sai" if bat_buoc else "xem"), ten, f"Gần nhất {_vn(d)} m, yêu cầu từ {_vn(y)} m.", khoa)

    q = list(p.exterior.coords)
    cac_canh = {c: [LineString([a, b]) for a, b, x in zip(q, q[1:], canh) if x == c] for c in TC.CANH}
    do("mep", "Từ mép mái đến tấm pin", cac_canh["tu_do"])
    if len(giu) > 1:
        o = k["o_x"][giu]
        d = float(shapely.STRtree(o).query_nearest(o, exclusive=True, return_distance=True, all_matches=False)[1].min()) + 2 * EPS
        them("dat" if d >= chuan["khe"] - 0.001 else "sai", "Khe giữa hai tấm pin", f"Nhỏ nhất {_vn(d * 100, 1)} cm, yêu cầu từ {_vn(chuan['khe'] * 100, 1)} cm.", "khe")
    if nhom:
        lon = max(max(n["dai"], n["rong"]) for n in nhom)
        them("dat" if lon <= chuan["nhom"] + 0.01 else "sai", "Kích thước nhóm tấm pin", f"{len(nhom)} nhóm, chiều lớn nhất {_vn(lon, 1)} m, giới hạn {_vn(chuan['nhom'])} × {_vn(chuan['nhom'])} m.", "nhom")
        if len(nhom) > 1:
            d = min(x["hop"].distance(y["hop"]) for i, x in enumerate(nhom) for y in nhom[i + 1:])
            them("dat" if d >= chuan["khe_nhom"] - 0.005 else "sai", "Khoảng cách giữa các nhóm", f"Gần nhất {_vn(d)} m, yêu cầu từ {_vn(chuan['khe_nhom'])} m.", "khe_nhom")
    do("lan_can", "Cách lan can, tường chắn mái", cac_canh["lan_can"], ("xem", "Chưa khai cạnh nào có lan can. Nếu mái có lan can, hãy đổi loại cạnh đó để chừa 2,5 m.") if loai == "ci" or m["kieu"] == "bang" else ("dat", "Mái không khai lan can: áp mức chừa mép mái ở trên."))
    do("noc", "Cách nóc mái", cac_canh["noc"])
    theo = {l: [v for v, x, _ in vat if x == l] for l in TC.VAT_CAN}
    do("loi_ra", "Cách lối ra mái, cửa sập", theo["loi_ra"], ("xem", "Chưa khai lối ra mái. Nếu có tum thang, cửa sập hay thang chữa cháy, hãy vẽ vào để chừa 3 m."))
    for l, ten in (("hut_khoi", "Cách thiết bị PCCC, cửa thoát khói"), ("gieng_troi", "Cách giếng trời, tấm lấy sáng"), ("thiet_bi", "Cách thiết bị trên mái"), ("khac", "Cách vật cản khác")):
        do(l, ten, theo[l])
    if tat is not None and chuan["loi_doc"] and nghieng_mai > TC.DOC_IFC:
        d = _loi_doc([k["xoay"](x) for x in pin], k["xoay"](p))
        them("dat" if d >= chuan["loi_doc"] - 0.005 else "xem", "Lối đi từ diềm lên nóc", f"Dải trống rộng nhất {_vn(d)} m, nên từ {_vn(chuan['loi_doc'])} m.", "loi_doc")
    if ml["mang"]:
        chu = f"Sơ bộ {_vn(ml['mang_m'], 0)} m máng: " + (f"máng dọc mái nằm trong lối kỹ thuật rộng {_vn(g['loi_mang'])} m" if ml["trong_loi"] else "máng dọc mái đặt sát mép dưới mảng pin") + ", máng gom dẫn xuống mép mái phía diềm."
        if ml["ngoai"] > 0.1:
            chu += f" Có {_vn(ml['ngoai'], 1)} m đi ra ngoài phần mái đã vẽ, cần chỉnh tuyến khi thiết kế chi tiết."
        them("dat" if ml["ngoai"] <= 0.1 else "xem", "Máng DC và lối đi kỹ thuật", chu, can_cu="thong_le", nguon="tl")
    if nhom and theo["loi_ra"]:
        chan = [v for v, x, _ in vat if x != "loi_ra"]
        trong = p.difference(unary_union([tat.buffer(0.3, join_style="mitre"), *chan]))
        manh = [x for x in getattr(trong, "geoms", [trong]) if any(x.distance(v) < 0.05 for v in theo["loi_ra"])]
        dat = [any(x.distance(n["hop"]) < 0.35 for x in manh) for n in nhom]
        them("dat" if all(dat) else "xem", "Đường đi từ lối ra mái tới từng nhóm", f"Tới được {sum(dat)}/{len(nhom)} nhóm bằng lối rộng từ 0,6 m.")
    thieu_cao = [TC.VAT_CAN[l].split(",")[0].lower() for _, l, c in vat if c <= 0 and l in ("loi_ra", "thiet_bi")]
    if k["bong"] is not None:
        them("dat" if tat is None or tat.intersection(k["bong"]).area < 0.05 else "xem", "Bóng che của vật cản", "Đã chừa vùng bị bóng che từ 9 giờ đến 15 giờ quanh năm của các vật có khai chiều cao.", can_cu="thong_le", nguon="tl")
    if thieu_cao:
        them("xem", "Chiều cao vật cản", f"Chưa khai chiều cao của {', '.join(sorted(set(thieu_cao)))}, nên chưa tính bóng che. Ảnh vệ tinh không cho biết chiều cao, cần đo tại chỗ.", can_cu="thong_le", nguon="tl")

    cao, doc = m.get("cao_mai"), math.tan(math.radians(nghieng_mai)) * 100
    if cao:
        phai = cao > (10 if doc <= 12 else 7)
        co = "lan_can" in canh
        them("dat" if not phai or co else "xem", "Mái có thuộc diện phải có lan can", f"Diềm mái cao {_vn(cao, 1)} m, dốc {_vn(doc, 0)}%: " + (("thuộc diện cần lan can theo QCVN 06, điều 6.14" + ("." if co else ", nhưng chưa khai cạnh nào có lan can.")) if phai else "dưới mức cần lan can theo QCVN 06, điều 6.14."))
    vl, ph = m.get("vat_lieu") or "", m.get("phong") or ""
    them({"khong_chay": "dat", "chay": "sai"}.get(vl, "xem"), "Vật liệu mái", {
        "khong_chay": "Mái không cháy.", "chay": "Không lắp tấm pin trên mái bằng vật liệu cháy được.",
        "cach_nhiet": "Lớp cách nhiệt cháy được dưới tôn không được chấp nhận: cần chứng nhận vật liệu không cháy hoặc thay mái."}.get(vl, "Chưa khai. Mặt mái phía dưới tấm pin phải không cháy."))
    them({"thuong": "dat", "ab": "sai"}.get(ph, "xem"), "Phòng bên dưới mái", {
        "thuong": "Không có phòng hạng A, B.", "ab": "Không lắp tấm pin phía trên phòng hạng nguy hiểm cháy nổ A, B.", "kho": "Nên hạn chế lắp phía trên gian kho. Trao đổi với cảnh sát PCCC trước khi chốt."}.get(ph, "Chưa khai. Không lắp phía trên phòng hạng A, B."))
    if can:
        them("dat" if len(giu) >= can else "xem", "Công suất cần", f"Đã xếp {len(giu)}/{can} tấm cần cho mái này.", can_cu="thong_le", nguon="tl")
    if sua:
        them("xem", "Khoảng cách đã sửa tay", "Đã đổi so với bộ gốc: " + "; ".join(f"{TC.THAM_SO[x][0].lower()} {_vn(chuan[x])} thành {_vn(g[x])} m" for x in TC.THAM_SO if x in sua) + ".", can_cu="thong_le", nguon="tl")
    return ra


# ---------- Nhận diện mép mái và vật cản từ ảnh ----------
def khoanh_on_dinh(anh_rgb, diem):
    """Khoanh mái quanh điểm bấm bằng nhiều độ nhạy, giữ hình vuông vức nhất và trùng nhiều cạnh thật trên ảnh nhất.

    Trả về (các góc, độ tin từ 0 đến 1); (None, 0) nếu không có hình nào ra dáng mái.
    """
    import cv2
    h, w = anh_rgb.shape[:2]
    x, y = int(diem[0]), int(diem[1])
    lab = cv2.cvtColor(cv2.pyrMeanShiftFiltering(anh_rgb, 7, 14), cv2.COLOR_RGB2LAB)
    canh = cv2.dilate(cv2.Canny(cv2.GaussianBlur(cv2.cvtColor(anh_rgb, cv2.COLOR_RGB2GRAY), (5, 5), 0), 25, 70), np.ones((5, 5), np.uint8))
    tot = (0.0, None, 0.0)
    for sang in (1.6, 3.0):                                   # dung sai độ sáng rộng hơn dung sai màu: mái hay bị bóng loang
        for n in (4, 6, 8, 11, 14, 18, 23, 29, 36):
            mat, ds = np.zeros((h + 2, w + 2), np.uint8), (n * sang, n * 0.7, n * 0.7)
            cv2.floodFill(lab, mat, (x, y), 0, ds, ds, 4 | cv2.FLOODFILL_FIXED_RANGE | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
            for co in (5, 11):
                m = cv2.morphologyEx(mat[1:-1, 1:-1], cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
                m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((co, co), np.uint8))
                vien = [c for c in cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0] if cv2.pointPolygonTest(c, (x, y), False) >= 0]
                if not vien or cv2.contourArea(vien[0]) < 400:
                    continue
                c, s = vien[0], cv2.contourArea(vien[0])
                bx, by, bw, bh = cv2.boundingRect(c)
                if bx <= 2 or by <= 2 or bx + bw >= w - 2 or by + bh >= h - 2:
                    continue
                hop = cv2.minAreaRect(c)
                vuong = s / max(hop[1][0] * hop[1][1], 1)
                d = cv2.boxPoints(hop) if vuong > 0.88 else cv2.approxPolyDP(c, 0.018 * cv2.arcLength(c, True), True)[:, 0]
                if len(d) < 3 or not shapely.Polygon(d).is_valid:
                    continue
                o = np.zeros((h, w), np.uint8)
                cv2.polylines(o, [np.round(d).astype(np.int32)], True, 255, 1)
                trung = float((canh[o > 0] > 0).mean())
                tin = min(vuong, 1.0) * (0.35 + 0.65 * trung)
                diem_so = tin + 0.035 * math.log(s)
                if diem_so > tot[0]:
                    tot = (diem_so, [(float(a), float(b)) for a, b in d], tin)
    return (tot[1], tot[2]) if tot[2] >= 0.5 else (None, 0.0)


def nhan_vat_can(anh_rgb, dinh, mpp, do_nhay=1.0):
    """Gợi ý vật cản: những mảng khác màu nền mái, từ khoảng 0,5 m² trở lên. Chỉ là gợi ý, người dùng phải xem lại."""
    import cv2
    h, w = anh_rgb.shape[:2]
    d = np.array(dinh, float)
    x0, y0 = np.maximum(np.floor(d.min(0)).astype(int) - 4, 0)
    x1, y1 = np.minimum(np.ceil(d.max(0)).astype(int) + 5, (w, h))
    if x1 - x0 < 8 or y1 - y0 < 8:
        raise ValueError("Mái quá nhỏ trên ảnh để nhận diện vật cản.")
    ti = min(1.0, 1400 / max(x1 - x0, y1 - y0))
    a = cv2.resize(anh_rgb[y0:y1, x0:x1], None, fx=ti, fy=ti, interpolation=cv2.INTER_AREA)
    m = mpp / ti                                              # mét trên mỗi pixel của ảnh đang xét
    mat = np.zeros(a.shape[:2], np.uint8)
    cv2.fillPoly(mat, [np.round((d - (x0, y0)) * ti).astype(np.int32)], 255)
    mai_px = cv2.countNonZero(mat)
    vien = max(1, round(0.5 / m))
    trong = cv2.erode(np.pad(mat, 1), np.ones((3, 3), np.uint8), iterations=vien)[1:-1, 1:-1]     # bỏ sát mép: mép mái vẽ lệch không bị coi là vật cản
    if cv2.countNonZero(trong) < 30:
        raise ValueError("Mái quá nhỏ trên ảnh để nhận diện vật cản.")
    lab = cv2.cvtColor(cv2.bilateralFilter(a, 5, 25, 5), cv2.COLOR_RGB2LAB)
    nen = np.median(lab[mat > 0], axis=0)
    lab[mat == 0] = nen
    o = min(max(9, round(8 / m)) | 1, 255)                    # nền mái: trung vị trong ô khoảng 8 m, nên bóng loang và chuyển màu dần không bị tính
    lech = lab.astype(np.float32) - cv2.merge([cv2.medianBlur(c, o) for c in cv2.split(lab)]).astype(np.float32)
    kc = np.sqrt((lech[..., 0] * 0.8) ** 2 + lech[..., 1] ** 2 * 2 + lech[..., 2] ** 2 * 2)
    v = kc[trong > 0]
    nguong = max(14.0, float(np.median(v)) + 5 * float(np.median(np.abs(v - np.median(v))))) / max(0.3, do_nhay)
    c = ((kc > nguong) & (trong > 0)).astype(np.uint8)
    mo, dong = max(1, round(0.3 / m)), max(1, round(0.45 / m))
    c = cv2.morphologyEx(c, cv2.MORPH_OPEN, np.ones((mo, mo), np.uint8))
    c = cv2.morphologyEx(c, cv2.MORPH_CLOSE, np.ones((dong, dong), np.uint8))
    ra = []

    def xet(mang, lan):
        for x in cv2.findContours(mang, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
            o1 = np.zeros(mat.shape, np.uint8)
            cv2.drawContours(o1, [x], -1, 255, -1)
            o1 &= mang * 255                                    # phần thật sự khác màu, không tính lỗ ở giữa
            s = cv2.countNonZero(o1) * m * m
            hop = cv2.minAreaRect(x)
            dai, rong = sorted(((hop[1][0] + 1) * m, (hop[1][1] + 1) * m), reverse=True)
            if s < 0.5:
                continue
            if s < 0.5 * dai * rong:                            # nhiều vật dính nhau bằng vệt mảnh (máng xối, nếp tôn): tách ra rồi xét lại từng vật
                if lan < 3:
                    k = np.ones((mo + 1 + lan, mo + 1 + lan), np.uint8)
                    xet(cv2.morphologyEx((o1 > 0).astype(np.uint8), cv2.MORPH_OPEN, k), lan + 1)
                continue
            if (dai > 8 and dai > 7 * rong) or (rong < 0.8 and dai > 2.5 * rong) or s > 0.1 * mai_px * m * m:      # máng xối, đường nóc, mảng tôn khác màu
                continue
            sang = float(lech[..., 0][o1 > 0].mean())
            ra.append({"dinh": [[float(px / ti + x0), float(py / ti + y0)] for px, py in cv2.boxPoints(hop)], "m2": s,
                       "toi": sang < -12, "loai": "gieng_troi" if sang > 12 and dai > 2.5 * rong else "khac"})
    xet(c, 0)
    ra.sort(key=lambda z: -z["m2"])
    return ra[:60]
