"""Các việc xử lý của công cụ, dùng chung cho máy chủ (may_chu.py) và bản chạy trong trình duyệt (trinh_duyet.py).

Mỗi việc nhận dữ liệu gửi lên (file hoặc JSON) và trả về JSON hoặc file (Excel, dự án HOMER).
Thư viện nặng (OpenCV, shapely, pdfplumber) chỉ được nạp khi cần, để trình duyệt mở trang nhanh.
"""
import io
import json
import secrets
import threading
import traceback
from collections import OrderedDict
from datetime import date
from pathlib import Path

from . import ban_do, du_lieu_tho, he_thong, homer, ket_qua_homer, khao_sat, tai_8760, tieu_chuan

GOC = Path(__file__).resolve().parent.parent
KHOA_DOC = threading.Lock()              # OCR chỉ chạy từng file một
SO_ANH = 4                               # số ảnh mái giữ trong bộ nhớ; máy chủ công khai đặt lớn hơn
ANH = OrderedDict()                      # ảnh vệ tinh đang dùng, chỉ giữ trong bộ nhớ, vài ảnh gần nhất
KHOA_ANH = threading.Lock()
KHOA_HD = ("thang", "nam", "tu", "den", "BT", "CD", "TD", "KT", "tong", "tien")
EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CHI_TIET_LOI = True                      # máy chủ công khai tắt để không lộ chi tiết lỗi


def _hoa_don(du_lieu, ten):
    from .boc_tach import hoa_don
    with KHOA_DOC:
        h = hoa_don.boc_tach(du_lieu, ten)
    if "bang" in h:                      # ảnh bảng điện năng 12 tháng: trả từng tháng, tab 1 tách thành từng dòng
        return {"file": ten, "cach_doc": h["cach_doc"], "van_ban": h["van_ban"], **h["bang"]}
    return {"file": ten, "cach_doc": h["cach_doc"], "loi_doc": h["loi_doc"], "van_ban": h["van_ban"], **{k: h[k] for k in KHOA_HD}, "loi": hoa_don.kiem_tra(h)}


def _kiem_tra_hoa_don(y):
    from .boc_tach import hoa_don
    ra = []
    for h in y["hoa_don"]:
        g = {k: he_thong.so(h, k, None) for k in KHOA_HD if k not in ("tu", "den")}
        for k in ("tu", "den"):
            try:
                g[k] = date.fromisoformat(h.get(k) or "")
            except ValueError:
                g[k] = None
        ra.append({"loi": hoa_don.kiem_tra(g), "kwh": hoa_don.tong_kwh(g)})
    return ra


def _datasheet(du_lieu, ten, loai):
    from .boc_tach import datasheet
    if loai not in datasheet.MAU:
        raise ValueError("Loại thiết bị không hợp lệ.")
    with KHOA_DOC:
        kq = datasheet.boc_tach(du_lieu, ten, loai)
    truong = [dict(khoa=k, ten=t.ten, don_vi=t.don_vi) for k, t in datasheet.MAU[loai].items() if k != "mppt"]
    if loai == "Inverter":
        truong += [dict(khoa="mppt_tu", ten="Điện áp MPPT thấp nhất", don_vi="V"), dict(khoa="mppt_den", ten="Điện áp MPPT cao nhất", don_vi="V")]
    if loai == "Tấm pin PV":
        truong += [dict(khoa="dai", ten="Chiều dài tấm", don_vi="mm"), dict(khoa="rong", ten="Chiều rộng tấm", don_vi="mm")]
    return {**kq, "truong": truong}


def _kiem_tra_datasheet(y):
    from .boc_tach import datasheet
    r = {k: he_thong.so(y["so"], k, None, -1e9) for k in y["so"]}
    return {"loi": datasheet.kiem_tra(r, y["loai"]), "homer": datasheet.sang_homer(r, y["loai"])}


def _nhan_anh(du_lieu, ten):
    import cv2
    import numpy as np
    a = cv2.imdecode(np.frombuffer(du_lieu, np.uint8), cv2.IMREAD_COLOR)
    if a is None:
        raise ValueError("Không mở được ảnh. Hãy dùng JPG hoặc PNG.")
    if max(a.shape[:2]) > 8000:
        raise ValueError("Ảnh quá lớn (trên 8000 pixel). Hãy thu nhỏ ảnh rồi thử lại.")
    ma = secrets.token_urlsafe(12)       # mã ngẫu nhiên: người khác không đoán được ảnh của mình
    with KHOA_ANH:
        ANH[ma] = cv2.cvtColor(a, cv2.COLOR_BGR2RGB)
        while len(ANH) > SO_ANH:
            ANH.popitem(last=False)
    return {"anh": ma, "rong": a.shape[1], "cao": a.shape[0]}


def _anh(y):
    a = ANH.get(str(y.get("anh")))
    if a is None:
        raise ValueError("Ảnh không còn trong bộ nhớ. Hãy tải lại ảnh.")
    return a


def _khoanh(y):
    """Tự khoanh mái quanh điểm bấm. Không gửi do_nhay thì tự chọn độ nhạy."""
    from .boc_tach import mai_nha, xep_mai
    a = _anh(y)
    px, py = y["diem"]
    if not (0 <= px < a.shape[1] and 0 <= py < a.shape[0]):
        raise ValueError("Điểm bấm nằm ngoài ảnh.")
    nhay = he_thong.so(y, "do_nhay", None, 2, 60)
    d, tin = xep_mai.khoanh_on_dinh(a, (px, py)) if nhay is None else (mai_nha.khoanh_tu_dong(a, (px, py), nhay), None)
    if not d and nhay is None:              # tự chọn độ nhạy: nơi gọi sẽ thử vùng ảnh khác
        return {"dinh": None, "tin": 0}
    if not d:
        raise ValueError("Không tự khoanh được mái. Hãy bấm chỗ khác, tăng độ nhạy, hoặc chọn từng góc.")
    return {"dinh": d, "tin": tin}


def _vat_can(y):
    """Gợi ý vật cản trên mái đã khoanh (dinh theo pixel của ảnh, mpp: mét mỗi pixel)."""
    from .boc_tach import xep_mai
    return {"vat": xep_mai.nhan_vat_can(_anh(y), he_thong._diem(y["dinh"]), he_thong.so(y, "mpp", 0.1, 1e-4, 10), he_thong.so(y, "do_nhay", 1, 0.3, 4))}


def _excel(y):
    from openpyxl import Workbook
    w = Workbook()
    w.remove(w.active)
    for ten, hang in list(y["bang"].items())[:20]:
        s = w.create_sheet(ten[:31])
        for i, h in enumerate(hang, 1):
            for j, v in enumerate(h, 1):
                o = s.cell(i, j)
                o.value = v
                if isinstance(v, str):
                    o.data_type = "s"          # chữ đọc từ file không được hiểu thành công thức
        for c in s.columns:
            s.column_dimensions[c[0].column_letter].width = max(12, *(min(50, len(str(x.value if x.value is not None else "")) + 2) for x in c))
    b = io.BytesIO()
    w.save(b)
    return b.getvalue()


def danh_muc():
    from .boc_tach import datasheet
    return {"thiet_bi": json.loads((GOC / "du-lieu" / "thiet-bi.json").read_text("utf-8")), "bieu_gia": he_thong.bieu_gia(), "tai_8760": tai_8760.danh_muc(),
            "tieu_chuan": tieu_chuan.danh_muc(),
            "loai_datasheet": list(datasheet.MAU)}


NHAN_FILE = {"/api/hoa-don": _hoa_don, "/api/mai/anh": _nhan_anh, "/api/datasheet": _datasheet, "/api/du-lieu-tho": du_lieu_tho.doc, "/api/homer/doc": ket_qua_homer.doc}
CO_LOAI = ("/api/datasheet", "/api/du-lieu-tho", "/api/homer/doc")      # nhận thêm một tham số; với homer/doc là DC/AC tối đa
NHAN_JSON = {"/api/hoa-don/kiem-tra": _kiem_tra_hoa_don, "/api/datasheet/kiem-tra": _kiem_tra_datasheet, "/api/tinh": he_thong.tinh, "/api/mai/khoanh": _khoanh, "/api/mai/vat-can": _vat_can,
             "/api/mai/tinh": he_thong.mai, "/api/bo-tri": he_thong.bo_tri, "/api/excel": _excel, "/api/tai-8760": he_thong.tai_homer, "/api/ban-do": ban_do.tim,
             "/api/homer": homer.tao, "/api/homer/luoi": homer.mo_ta_luoi, "/api/homer/bao-cao": ket_qua_homer.bao_cao, "/api/homer/gop": ket_qua_homer.gop, "/api/khao-sat": khao_sat.luu}


def json_bytes(kq):
    return json.dumps(kq, ensure_ascii=False, default=lambda v: v.isoformat() if isinstance(v, date) else float(v)).encode()


def co_viec(duong):
    return duong == "/api/danh-muc" or duong in NHAN_FILE or duong in NHAN_JSON


def xu_ly(duong, than=b"", ten="file", loai=""):
    """Làm một việc. Trả về (mã trạng thái HTTP, nội dung bytes, kiểu nội dung).

    Lỗi thiếu thư viện (ModuleNotFoundError) được ném ra ngoài để bản trình duyệt nạp thư viện rồi gọi lại.
    """
    try:
        if duong == "/api/danh-muc":
            kq = danh_muc()
        elif duong in NHAN_FILE:
            kq = NHAN_FILE[duong](than, ten, *([loai] if duong in CO_LOAI else []))
        elif duong in NHAN_JSON:
            kq = NHAN_JSON[duong](json.loads(than))
        else:
            return 404, json_bytes({"loi": "Không tìm thấy."}), "application/json; charset=utf-8"
        if isinstance(kq, bytes):
            return 200, kq, EXCEL
        return 200, json_bytes(kq), "application/json; charset=utf-8"
    except ModuleNotFoundError:
        raise
    except ValueError as e:
        return 400, json_bytes({"loi": str(e)}), "application/json; charset=utf-8"
    except Exception as e:
        if getattr(e, "can_ocr", None) is not None:     # bản trình duyệt: cần đọc chữ ảnh bằng JavaScript trước
            raise
        traceback.print_exc()
        loi = f"Không xử lý được: {e}" if CHI_TIET_LOI else "Không xử lý được file hoặc số liệu này. Hãy kiểm tra lại file."
        return 500, json_bytes({"loi": loi}), "application/json; charset=utf-8"
