"""Đọc ảnh hoặc PDF thành các dòng, mỗi dòng gồm nhiều ô có tọa độ.

PDF có lớp chữ: đọc thẳng (chính xác nhất). Ảnh và PDF scan: OCR bằng RapidOCR, chạy ngay trên máy.
Bản chạy trong trình duyệt không có RapidOCR: JavaScript đọc chữ ảnh trước (Tesseract.js) rồi đưa kết quả vào OCR_SAN.
"""
import io
import math
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

OCR_SAN = None       # bản trình duyệt: {khóa: [ô chữ]}; khóa là "anh" cho file ảnh, số trang (từ 0) cho trang PDF scan


class CanOCR(Exception):
    """Bản trình duyệt: cần JavaScript đọc chữ các ảnh hoặc trang PDF này rồi gọi lại."""
    def __init__(self, khoa):
        super().__init__("Cần đọc chữ ảnh")
        self.can_ocr = list(khoa)


@dataclass
class O:
    """Một ô chữ và vị trí của nó."""
    chu: str
    x0: float
    y0: float
    x1: float
    y1: float


def bo_dau(s):
    """Bỏ dấu tiếng Việt, về chữ thường, GIỮ NGUYÊN độ dài để vị trí ký tự không đổi."""
    dac_biet = {"đ": "d", "Đ": "d", "℃": "c", "−": "-", "–": "-", "—": "-", "×": "x", "：": ":"}
    return "".join(dac_biet.get(c) or unicodedata.normalize("NFD", c)[0].lower()[:1] for c in s)


@lru_cache(maxsize=1)
def _may_ocr():
    from rapidocr import RapidOCR
    return RapidOCR(params={"Global.log_level": "error"})


def _ocr(anh):
    """anh: mảng BGR. Trả về danh sách ô; tự xoay thẳng nếu ảnh chụp nghiêng."""
    import cv2
    if anh.shape[1] < 1000:          # ảnh nhỏ: phóng to để chữ rõ hơn
        k = 1000 / anh.shape[1]
        anh = cv2.resize(anh, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    r = _may_ocr()(anh)
    if r.boxes is None:
        return []
    canh = [(b[1][0] - b[0][0], b[1][1] - b[0][1]) for b in r.boxes]
    dai = [math.degrees(math.atan2(dy, dx)) for dx, dy in canh if math.hypot(dx, dy) > 100]
    goc = float(np.median(dai)) if dai else 0.0
    if abs(goc) > 0.7:
        h, w = anh.shape[:2]
        c, s = abs(math.cos(math.radians(goc))), abs(math.sin(math.radians(goc)))
        W, H = int(w * c + h * s), int(w * s + h * c)
        m = cv2.getRotationMatrix2D((w / 2, h / 2), goc, 1)
        m[:, 2] += ((W - w) / 2, (H - h) / 2)
        r = _may_ocr()(cv2.warpAffine(anh, m, (W, H), borderValue=(255, 255, 255)))
        if r.boxes is None:
            return []
    return [O(t, *b.min(axis=0).tolist(), *b.max(axis=0).tolist()) for b, t in zip(r.boxes, r.txts)]


def _tu_pdf(trang):
    """Ghép các từ đứng sát nhau thành ô; khoảng trống rộng là ranh giới giữa hai ô."""
    o = []
    for w in trang.extract_words(keep_blank_chars=False, use_text_flow=False):
        cao = w["bottom"] - w["top"]
        t = o[-1] if o else None
        if t and abs(t.y0 - w["top"]) < 0.4 * cao and -1 <= w["x0"] - t.x1 < 0.7 * cao:
            t.chu, t.x1 = f"{t.chu} {w['text']}", w["x1"]
        else:
            o.append(O(w["text"], w["x0"], w["top"], w["x1"], w["bottom"]))
    return o


def _thanh_dong(o):
    """Gom các ô có cùng độ cao thành dòng, xếp từ trên xuống, trái sang phải."""
    dong = []
    for x in sorted(o, key=lambda a: (a.y0 + a.y1) / 2):
        giua, cao = (x.y0 + x.y1) / 2, x.y1 - x.y0
        if dong and abs(giua - np.mean([(a.y0 + a.y1) / 2 for a in dong[-1]])) < 0.45 * cao:
            dong[-1].append(x)
        else:
            dong.append([x])
    return [sorted(d, key=lambda a: a.x0) for d in dong]


def doc_file(du_lieu: bytes, ten: str):
    """Trả về (danh sách dòng, cách đọc)."""
    dong, cach = _doc(du_lieu, ten)
    for d in dong:                  # mọi kiểu gạch nối, dấu trừ (kể cả gạch ẩn U+00AD) về '-'
        for o in d:
            o.chu = re.sub(r"[­‐-―−]", "-", o.chu)
    return dong, cach


def tu_tu_ngoai(tu):
    """Kết quả đọc chữ từ JavaScript: danh sách từ [chữ, x0, y0, x1, y1, số dòng]. Ghép các từ sát nhau trong cùng dòng thành ô như _tu_pdf."""
    o, truoc = [], None
    for chu, x0, y0, x1, y1, dong in tu:
        chu = str(chu).strip()
        if not chu:
            continue
        cao = max(y1 - y0, 1)
        t = o[-1] if o else None
        if t and dong == truoc and -2 <= x0 - t.x1 < 0.7 * cao:
            t.chu, t.x1, t.y0, t.y1 = f"{t.chu} {chu}", x1, min(t.y0, y0), max(t.y1, y1)
        else:
            o.append(O(chu, float(x0), float(y0), float(x1), float(y1)))
        truoc = dong
    return o


def _doc(du_lieu, ten):
    if OCR_SAN is not None and not ten.lower().endswith(".pdf"):
        if "anh" not in OCR_SAN:
            raise CanOCR(["anh"])
        return _thanh_dong(OCR_SAN["anh"]), "OCR"
    if not ten.lower().endswith(".pdf"):
        import cv2
        anh = cv2.imdecode(np.frombuffer(du_lieu, np.uint8), cv2.IMREAD_COLOR)
        if anh is None:
            raise ValueError("Không mở được ảnh. Hãy dùng JPG, PNG hoặc PDF.")
        return _thanh_dong(_ocr(anh)), "OCR"
    import pdfplumber
    dong, cach = [], set()
    with pdfplumber.open(io.BytesIO(du_lieu)) as pdf:
        if OCR_SAN is not None:
            thieu = [i for i, trang in enumerate(pdf.pages) if len(trang.chars) <= 50 and i not in OCR_SAN]
            if thieu:
                raise CanOCR(thieu)
        for i, trang in enumerate(pdf.pages):
            if len(trang.chars) > 50:
                dong += _thanh_dong(_tu_pdf(trang))
                cach.add("chữ trong PDF")
            elif OCR_SAN is not None:
                dong += _thanh_dong(OCR_SAN[i])
                cach.add("OCR")
            else:
                import pypdfium2
                anh = pypdfium2.PdfDocument(du_lieu)[i].render(scale=2.5).to_numpy()[:, :, :3]
                dong += _thanh_dong(_ocr(np.ascontiguousarray(anh)))
                cach.add("OCR")
    return dong, " + ".join(sorted(cach))


def van_ban(dong):
    return "\n".join("  |  ".join(o.chu for o in d) for d in dong)
