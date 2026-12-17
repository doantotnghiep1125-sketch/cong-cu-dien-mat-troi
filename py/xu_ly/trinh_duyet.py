"""Cửa vào của bản chạy trong trình duyệt (Pyodide, file web/js/py-worker.js gọi).

Không có máy chủ: mọi tính toán chạy trên máy người dùng, file không gửi đi đâu.
Thư viện còn thiếu được nạp khi cần lần đầu (OpenCV khi khoanh mái, shapely khi tính mái, pdfplumber khi đọc PDF).
"""
import json

import micropip
import pyodide_js
from js import Object
from pyodide.ffi import to_js

from . import api
from .boc_tach import doc_van_ban as V

# tên module -> (gói có sẵn của Pyodide, gói tải từ PyPI)
GOI = {"cv2": ("opencv-python", None), "shapely": ("shapely", None), "PIL": ("pillow", None), "cryptography": ("cryptography", None),
       "charset_normalizer": ("charset-normalizer", None), "openpyxl": (None, "openpyxl"), "et_xmlfile": (None, "et_xmlfile"),
       "pdfminer": ("cryptography", "pdfminer.six"), "pdfplumber": ("pillow", "pdfplumber")}
DA_NAP = set()


async def nap(ten):
    goc = (ten or "").split(".")[0]
    if goc in DA_NAP:
        raise ModuleNotFoundError(f"Không nạp được thư viện {goc}")
    DA_NAP.add(goc)
    san, pypi = GOI.get(goc, (None, goc))
    if san:
        await pyodide_js.loadPackage(san)
    if goc == "pdfplumber":                  # pdfplumber cần pypdfium2 chỉ để vẽ trang; bản trình duyệt vẽ trang bằng pdf.js
        await micropip.install("pdfminer.six")
        await micropip.install("pdfplumber", deps=False)
    elif pypi:
        await micropip.install(pypi)


def _ocr_san(ocr):
    """Kết quả đọc chữ từ JavaScript: {"anh" hoặc số trang: [[chữ, x0, y0, x1, y1, số dòng], ...]}."""
    if not ocr:
        return {}
    return {(k if k == "anh" else int(k)): V.tu_tu_ngoai(v) for k, v in json.loads(ocr).items()}


async def goi(duong, than, ten, loai, ocr=None):
    du_lieu = than.to_bytes() if hasattr(than, "to_bytes") else bytes(than or b"")
    V.OCR_SAN = _ocr_san(ocr)               # khác None: ảnh và PDF scan phải được JavaScript đọc chữ trước
    try:
        for _ in range(8):
            try:
                ma, noi_dung, kieu = api.xu_ly(duong, du_lieu, ten or "file", loai or "")
                return to_js({"ma": ma, "than": to_js(noi_dung), "kieu": kieu}, dict_converter=Object.fromEntries)
            except ModuleNotFoundError as e:
                await nap(e.name)
            except Exception as e:
                if getattr(e, "can_ocr", None) is not None:
                    return to_js({"can_ocr": [str(k) for k in e.can_ocr]}, dict_converter=Object.fromEntries)
                raise
        raise RuntimeError("Không nạp đủ thư viện để xử lý.")
    finally:
        V.OCR_SAN = None
