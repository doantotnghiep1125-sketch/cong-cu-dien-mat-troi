"""Tạo file dự án HOMER Pro (.homer) để mở thẳng trong HOMER.

File .homer là file zip gồm: version, problem (XML của HOMER), state. Khuôn mẫu du-lieu/homer-mau.xml lấy cấu trúc
từ một file do HOMER Pro 3.13 lưu, đã xóa hết số liệu của dự án gốc; chỗ cần điền ghi dạng {{TEN}}.
Đơn vị tiền là VND. Các thành phần: tấm pin (PV), inverter (Converter), pin lưu trữ (Storage, chỉ hệ hybrid),
lưới điện EVN (Grid) và tải 8760 giờ (Electric Load).

Inverter khai được hai kiểu:
- inv.ty_le là danh sách tỷ số DC/AC: inverter gắn liền với PV (dedicated inverter), công suất = PV ÷ tỷ số, nên mọi hệ HOMER
  mô phỏng đều có DC/AC trong danh sách. Hệ hòa lưới: PV nằm ở bus AC, không có Converter. Hệ hybrid: PV vẫn ở bus DC cùng pin,
  tỷ số khai ở thẻ MPPT kèm toàn bộ giá inverter; Converter chỉ có một cỡ đủ lớn, giá bằng 0, để giữ hiệu suất đổi DC sang AC.
- không có inv.ty_le: Converter riêng với các cỡ trong inv.kich_thuoc, HOMER ghép mọi cỡ với mọi mức PV.
"""
import io
import math
import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from . import tinh_cong_suat as T
from .he_thong import _loai_dien, so, tinh

GOC = Path(__file__).resolve().parent.parent / "du-lieu"
PHIEN_BAN = "3.13"
TRANG_THAI = """{
  "$type": "HomerControls.Controls.ViewStates.ViewState, HomerControls",
  "MapZoomLevel": 11,
  "ResultColumnsVisibility": {
    "$type": "System.Collections.Generic.Dictionary`2[[System.String, mscorlib],[System.Boolean, mscorlib]], mscorlib"
  },
  "OptimalSystemTypePlotColors": {
    "$type": "System.Collections.Generic.Dictionary`2[[HomerModel.Model.Results.ResultCategory, HomerModel],[System.Windows.Media.Color, PresentationCore]], mscorlib"
  },
  "ReportViewStates": {
    "$type": "System.Collections.Generic.List`1[[HomerControls.Controls.ViewStates.ReportViewState, HomerControls]], mscorlib",
    "$values": []
  },
  "ReportSectionsIncluded": null,
  "ReportSectionSettings": null,
  "ReportSectionsOrder": null
}"""
# Kết quả rỗng (chưa tính): HOMER cần mục results; MatchModel false để HOMER biết phải bấm Calculate
KET_QUA_TRONG = """<?xml version="1.0" encoding="utf-8"?>
<HomerResults xmlns:s="http://www.w3.org/2001/XMLSchema" xmlns:z="http://schemas.microsoft.com/2003/10/Serialization/" xmlns:a="http://schemas.microsoft.com/2003/10/Serialization/Arrays" xmlns:i="http://www.w3.org/2001/XMLSchema-instance">
  <CalculationTime>PT0S</CalculationTime>
  <MatchModel>false</MatchModel>
  <Report>
    <EngineVersion i:nil="true" />
    <Errors />
    <Optimization xmlns:d2p1="http://schemas.datacontract.org/2004/07/HomerModel.Model">
      <d2p1:InfeasibleHydrogenTankLevel>0</d2p1:InfeasibleHydrogenTankLevel>
      <d2p1:InfeasibleMaxCapacityShortage>0</d2p1:InfeasibleMaxCapacityShortage>
      <d2p1:InfeasibleMaxEmissionsCo>0</d2p1:InfeasibleMaxEmissionsCo>
      <d2p1:InfeasibleMaxEmissionsCo2>0</d2p1:InfeasibleMaxEmissionsCo2>
      <d2p1:InfeasibleMaxEmissionsNOx>0</d2p1:InfeasibleMaxEmissionsNOx>
      <d2p1:InfeasibleMaxEmissionsPm>0</d2p1:InfeasibleMaxEmissionsPm>
      <d2p1:InfeasibleMaxEmissionsSo2>0</d2p1:InfeasibleMaxEmissionsSo2>
      <d2p1:InfeasibleMaxEmissionsUhc>0</d2p1:InfeasibleMaxEmissionsUhc>
      <d2p1:InfeasibleMaxNetGridPurchases>0</d2p1:InfeasibleMaxNetGridPurchases>
      <d2p1:InfeasibleMaxUnmetHydrogen>0</d2p1:InfeasibleMaxUnmetHydrogen>
      <d2p1:InfeasibleMinBatteryLife>0</d2p1:InfeasibleMinBatteryLife>
      <d2p1:InfeasibleMinRenewableFraction>0</d2p1:InfeasibleMinRenewableFraction>
      <d2p1:InfeasibleThermalLoadController>0</d2p1:InfeasibleThermalLoadController>
      <d2p1:InfeasibleUnmetFlywheelLoad>0</d2p1:InfeasibleUnmetFlywheelLoad>
      <d2p1:NumberAttempted>0</d2p1:NumberAttempted>
      <d2p1:NumberFeasible>0</d2p1:NumberFeasible>
      <d2p1:NumberSimulated>0</d2p1:NumberSimulated>
      <d2p1:OmittedCustomComponent>0</d2p1:OmittedCustomComponent>
      <d2p1:OmittedDieselOffNotAllowedButNoGenerator>0</d2p1:OmittedDieselOffNotAllowedButNoGenerator>
      <d2p1:OmittedIncompleteVrbBattery>0</d2p1:OmittedIncompleteVrbBattery>
      <d2p1:OmittedInfeasible>0</d2p1:OmittedInfeasible>
      <d2p1:OmittedMissingConverter>0</d2p1:OmittedMissingConverter>
      <d2p1:OmittedMissingHydrogenSource>0</d2p1:OmittedMissingHydrogenSource>
      <d2p1:OmittedNoGenerationSources>0</d2p1:OmittedNoGenerationSources>
      <d2p1:OmittedPreviousYearInfeasible>0</d2p1:OmittedPreviousYearInfeasible>
      <d2p1:OmittedUndersizedGenerator>0</d2p1:OmittedUndersizedGenerator>
      <d2p1:OmittedUselessConverter>0</d2p1:OmittedUselessConverter>
      <d2p1:OmittedUselessElectrolyzer>0</d2p1:OmittedUselessElectrolyzer>
      <d2p1:OmittedUselessReformer>0</d2p1:OmittedUselessReformer>
    </Optimization>
    <ProductVersion i:nil="true" />
    <Warnings />
  </Report>
  <SimulationSpeed>0</SimulationSpeed>
  <SimulationSpeedSlowest>0</SimulationSpeedSlowest>
  <TotalOptimizations>0</TotalOptimizations>
  <TotalSensitivities>0</TotalSensitivities>
</HomerResults>"""
TEN_GIA = {"BT": "Gio binh thuong", "CD": "Gio cao diem", "TD": "Gio thap diem"}
ID_GIA = (4285152666, 4289122019, 4293073436)        # mã biểu giá trong khuôn; giá thứ nhất gắn với biểu giá công suất


def _so(x, le=4):
    """Số viết theo kiểu HOMER đọc được: dấu chấm thập phân, không dùng dạng 1e-05."""
    x = round(float(x), le)
    if x == int(x):
        return str(int(x))
    return f"{x:.{le}f}".rstrip("0").rstrip(".")


def _chu(x, toi_da=200):
    return escape(str(x or "").strip()[:toi_da])


def _ds(v, kieu="decimal"):
    return "".join(f"\n              <{kieu}>{_so(x) if kieu != 'int' else int(x)}</{kieu}>" for x in v)


def _kich_thuoc(d, mac_dinh):
    """Các cỡ trong Search Space của HOMER (kW, hoặc số bộ pin): dải trang gửi lên, hoặc 0 và một cỡ."""
    v = d.get("kich_thuoc")
    if not isinstance(v, list):
        return [0, mac_dinh]
    try:
        v = sorted({round(float(x), 3) for x in v})
    except (TypeError, ValueError):
        raise ValueError("Dải công suất có giá trị không phải là số.")
    if len(v) > 40:
        raise ValueError("Mỗi thành phần tối đa 40 cỡ trong Search Space.")
    if not v or not all(0 <= x <= 1e6 for x in v) or v[-1] <= 0:
        raise ValueError("Dải công suất không hợp lệ.")
    return v


def _ty_le(inv):
    """Danh sách tỷ số DC/AC, hoặc None khi khai Converter riêng."""
    v = inv.get("ty_le")
    if v is None:
        return None
    try:
        v = sorted({round(float(x), 4) for x in v})
    except (TypeError, ValueError):
        raise ValueError("Tỷ số DC/AC có giá trị không phải là số.")
    if not 1 <= len(v) <= 20 or not all(0.3 <= x <= 5 for x in v):
        raise ValueError("Tỷ số DC/AC phải từ 0,3 đến 5 và tối đa 20 giá trị.")
    return v


def _nhom(y, k):
    d = y.get(k)
    if not isinstance(d, dict):
        raise ValueError(f"Thiếu thông tin '{k}'.")
    return d


def _gia_luoi(y):
    """(danh sách giá đ/kWh đã gồm VAT, lịch 24 dòng × 24 giờ, mô tả)."""
    bac, ho, gia, tou = _loai_dien(y)
    vat = so(y, "vat", 8, 0, 30) / 100
    if tou is not None:
        thu_tu = ("BT", "CD", "TD")
        ngay = [[thu_tu.index(tou[k][2 * h]) for h in range(24)] for k in (0, 1)]       # mỗi giờ lấy khung giờ của nửa giờ đầu
        lich = [ngay[k] for _ in range(12) for k in (0, 1)]
        ds = [(TEN_GIA[t], gia[t] * (1 + vat)) for t in thu_tu]
        mo = "Ba khung giờ EVN, giá đã gồm VAT; HOMER chia giờ theo từng giờ nên khung đổi lúc 30 phút được tính theo nửa giờ đầu."
        return ds, lich, mo
    r = tinh(y)
    if r["trong"]:
        raise ValueError("Nhập dữ liệu ở tab 1 trước.")
    c = r["chinh_thuc"]
    giam = r["tong"] - c["mua"]
    don = (c["tien_truoc"] - c["tien_sau"]) / giam if giam > 1e-6 else c["tien_truoc"] / r["tong"]
    mo = ("Một giá" if len(bac) == 1 else "Giá bậc thang quy về một giá") + f" {_so(don, 0)} đ/kWh (đã gồm VAT), bằng tiền điện giảm được chia cho số kWh giảm được, vì HOMER không tính được giá bậc thang."
    return [("Gia dien", don)], [[0] * 24 for _ in range(24)], mo


def _khoi_gia(ds, ban):
    s, i = "", 2000
    for k, (ten, g) in enumerate(ds):
        s += f"""
      <GridConnectionRate z:Id="i{i}">
        <DemandRateSensitivity z:Id="i{i + 1}">
          <decimal>0</decimal>
        </DemandRateSensitivity>
        <GridPowerPriceSensitivity z:Id="i{i + 2}">
          <decimal>{_so(g, 2)}</decimal>
        </GridPowerPriceSensitivity>
        <Id>{ID_GIA[k]}</Id>
        <Name>{ten}</Name>
        <OffRate>false</OffRate>
        <ProhibitAnyBatteryCharging>false</ProhibitAnyBatteryCharging>
        <ProhibitAnyGridSales>false</ProhibitAnyGridSales>
        <ProhibitBatteryFromDischarging>false</ProhibitBatteryFromDischarging>
        <ProhibitGridFromChargingBattery>false</ProhibitGridFromChargingBattery>
        <ProhibitGridSalesFromBattery>false</ProhibitGridSalesFromBattery>
        <SellbackRateSensitivity z:Id="i{i + 3}">
          <decimal>{_so(ban, 2)}</decimal>
        </SellbackRateSensitivity>
      </GridConnectionRate>"""
        i += 4
    return s


def _khoi_lich(lich):
    return "".join("\n      <a:ArrayOfint>" + "".join(f"\n        <a:int>{x}</a:int>" for x in dong) + "\n      </a:ArrayOfint>" for dong in lich)


def _do_phut(x):
    d = abs(x)
    return str(int(d)), _so((d - int(d)) * 60, 6)


def _thang(v, ten, tu, den):
    if not isinstance(v, list) or len(v) != 12:
        return None
    try:
        v = [float(x) for x in v]
    except (TypeError, ValueError):
        raise ValueError(f"Số liệu {ten} không hợp lệ.")
    if not all(tu <= x <= den for x in v):
        raise ValueError(f"Số liệu {ten} nằm ngoài khoảng hợp lý.")
    return v


def tao(y):
    """Trả về nội dung file .homer (bytes)."""
    tai = y.get("tai")
    if not isinstance(tai, list) or len(tai) != 8760:
        raise ValueError("Cần tải đủ 8760 giờ. Hãy mở tab 6 để dựng tải trước.")
    try:
        tai = [max(0.0, float(x)) for x in tai]
    except (TypeError, ValueError):
        raise ValueError("Tải 8760 giờ có giá trị không phải là số.")
    if not all(math.isfinite(x) for x in tai) or sum(tai) <= 0:
        raise ValueError("Tải 8760 giờ không hợp lệ.")
    nam = int(so(y, "nam", 2007, 2000, 2100))
    pv, inv = _nhom(y, "pv"), _nhom(y, "inv")
    kt = y.get("kinh_te") if isinstance(y.get("kinh_te"), dict) else {}
    kwp, kw = so(pv, "kwp", 0, 0.01, 1e6), so(inv, "kw", 0, 0.01, 1e6)
    if kwp <= 0.01 or kw <= 0.01:
        raise ValueError("Chưa có công suất dàn pin hoặc inverter.")
    hs_inv = so(inv, "hs", 97.5, 80, 100)
    ds_gia, lich, mo_gia = _gia_luoi(y)
    ban = so(y, "gia_ban", 0, 0, 10000)
    nang = _thang(y.get("nang"), "bức xạ", 0.5, 9.5)
    nhiet = _thang(y.get("nhiet"), "nhiệt độ", -10, 45)
    gio = so(y, "gio_nang", 4, 1, 8)
    if nang is None:
        nang = [gio] * 12
    if nhiet is None:
        nhiet = [27.0] * 12
    nguon_nang = _chu(y.get("nguon_nang") or f"Không tải được số liệu NASA; tạm lấy {gio} kWh/m2/ngày cho mọi tháng theo số giờ nắng ở tab 2. Hãy bấm Download trong HOMER để lấy số liệu theo vị trí.", 600)
    vt = y.get("vi_tri") if isinstance(y.get("vi_tri"), dict) else None
    vi, kinh = (so(vt, "vi", 16, -90, 90), so(vt, "kinh", 107.5, -180, 180)) if vt else (16.0, 107.5)
    vd, vp = _do_phut(vi)
    kd, kp = _do_phut(kinh)

    pin = y.get("pin") if y.get("he") == "hybrid" and isinstance(y.get("pin"), dict) else None
    ty_le, tien = _ty_le(inv), lambda k: _so(so(inv, k, 0, 0, 1e12), 0)
    co_pv, co_inv = _kich_thuoc(pv, kwp), _kich_thuoc(inv, kw)
    if ty_le:
        co_inv = [0, math.ceil(co_pv[-1] / ty_le[0])]
    o = {
        "PV_AC": "true" if ty_le and not pin else "false", "PV_THEO_TY_LE": "true" if ty_le else "false", "PV_INV_BO_QUA": "false" if ty_le else "true",
        "PV_TY_LE": "".join(f"\n        <decimal>{_so(x)}</decimal>" for x in ty_le or [1]),
        "PV_INV_VON": tien("von") if ty_le else "0", "PV_INV_THAY": tien("thay") if ty_le else "0", "PV_INV_OM": tien("om") if ty_le else "0",
        "PV_INV_HS": _so(hs_inv, 2) if ty_le and not pin else "100" if ty_le else "95", "PV_INV_TUOI": _so(so(inv, "tuoi", 12, 1, 100), 2) if ty_le else "15",
        "TIEU_DE": _chu(y.get("tieu_de") or f"PV {_so(kwp, 2)} kWp"), "GHI_CHU": _chu(y.get("ghi_chu"), 4000),
        "PV_VIET_TAT": _chu(pv.get("viet_tat") or "PV", 30), "PV_HANG": _chu(pv.get("hang") or "Generic", 60), "PV_TEN": _chu(pv.get("ten") or "Tam pin"),
        "PV_GHI": _chu(pv.get("ghi"), 600), "PV_NHIET": "false",
        "PV_DERATING": _so(so(pv, "derating", 80, 10, 100), 2), "PV_HIEU_SUAT": _so(so(pv, "hieu_suat", 21, 5, 40), 2),
        "PV_HE_SO_NHIET": _so(-abs(so(pv, "he_so_nhiet", -0.3, -1, 1)), 3), "PV_NGHIENG": _so(so(pv, "nghieng", 10, 0, 90), 2), "PV_NGHIENG_MAC_DINH": "false",
        "PV_VON": _so(so(pv, "von", 0, 0, 1e12), 0), "PV_THAY": _so(so(pv, "thay", 0, 0, 1e12), 0), "PV_OM": _so(so(pv, "om", 0, 0, 1e12), 0),
        "PV_TUOI": _so(so(pv, "tuoi", 25, 1, 100), 2), "PV_KICH_THUOC": _ds(co_pv),
        "PV_HUONG": _so(so(pv, "huong", 0, -180, 180), 2), "PV_HUONG_MAC_DINH": "true" if pv.get("huong") is None else "false",
        "INV_VIET_TAT": _chu(inv.get("viet_tat") or "INV", 30), "INV_HANG": _chu(inv.get("hang") or "Generic", 60), "INV_TEN": "Converter (giá inverter đã tính theo tỷ số DC/AC)" if ty_le else _chu(inv.get("ten") or "Inverter"),
        "INV_GHI": _chu(inv.get("ghi"), 600), "INV_VON": "0" if ty_le else tien("von"), "INV_THAY": "0" if ty_le else tien("thay"),
        "INV_OM": "0" if ty_le else tien("om"), "INV_TUOI": _so(so(inv, "tuoi", 12, 1, 100), 2), "INV_KICH_THUOC": "".join(f"\n      <decimal>{_so(x)}</decimal>" for x in co_inv),
        "INV_HS": _so(hs_inv, 2), "INV_HS_NAP": _so(so(inv, "hs_nap", hs_inv, 50, 100), 2), "INV_NAP": _so(so(inv, "nap", 100, 0, 100), 0),
        "TAI_TB": _so(sum(tai) / 365, 5), "TAI_FILE": _chu(y.get("tai_file") or "tai_8760.csv"),
        "TAI_8760": "".join(f"\n          <a:float>{_so(x)}</a:float>" for x in tai), "NAM": str(nam),
        "VI_TRI": _chu(f"{vi:.5f}, {kinh:.5f}"), "VD_DO": vd, "VD_BAC": "true" if vi >= 0 else "false", "VD_PHUT": vp,
        "KD_DO": kd, "KD_DONG": "true" if kinh >= 0 else "false", "KD_PHUT": kp,
        "NANG_NGUON": nguon_nang, "NANG_THANG": "".join(f"\n        <a:decimal>{_so(x, 3)}</a:decimal>" for x in nang), "NANG_TB": _so(sum(nang) / 12, 4),
        "NHIET_NGUON": nguon_nang if y.get("nhiet") else "Không có số liệu; tạm lấy 27 độ C cho mọi tháng.",
        "NHIET_THANG": "".join(f"\n        <a:decimal>{_so(x, 2)}</a:decimal>" for x in nhiet), "NHIET_TB": _so(sum(nhiet) / 12, 4),
        "LUOI_GIA": _khoi_gia(ds_gia, ban), "LUOI_LICH": _khoi_lich(lich), "LUOI_BAN": "999999" if ban > 0 else "0",
        "LUOI_CO2": _so(so(y, "co2", 659.2, 0, 2000), 1), "LUOI_ID0": str(ID_GIA[0]),
        "LAI_SUAT": _so(so(kt, "lai_suat", 8, 0, 100), 2), "LAM_PHAT": _so(so(kt, "lam_phat", 4, 0, 100), 2), "VONG_DOI": _so(so(kt, "vong_doi", 25, 1, 100), 0),
    }
    if pin:
        kwh, v = so(pin, "kwh", 5, 0.1, 1e5), so(pin, "v", 51.2, 2, 2000)
        ah = kwh * 1000 / v
        so_bo = _kich_thuoc(pin, int(so(pin, "so_bo", 1, 1, 100000)))
        if any(x != int(x) for x in so_bo):
            raise ValueError("Số bộ pin trong Search Space phải là số nguyên.")
        p = {
            "PIN_VIET_TAT": _chu(pin.get("viet_tat") or "BESS", 30), "PIN_HANG": _chu(pin.get("hang") or "Generic", 60), "PIN_TEN": _chu(pin.get("ten") or "Pin luu tru"),
            "PIN_GHI": _chu(pin.get("ghi"), 600), "PIN_DONG": _so(ah * so(pin, "c", 1, 0.1, 5), 3), "PIN_SOC_MIN": _so(100 - so(pin, "dod", 90, 10, 100), 2),
            "PIN_AH": _so(ah, 3), "PIN_V": _so(v, 2), "PIN_HS": _so(so(pin, "hs", 90, 50, 100), 2),
            "PIN_VON": _so(so(pin, "von", 0, 0, 1e12), 0), "PIN_THAY": _so(so(pin, "thay", 0, 0, 1e12), 0), "PIN_OM": _so(so(pin, "om", 0, 0, 1e12), 0),
            "PIN_TUOI": _so(so(pin, "tuoi", 10, 1, 100), 2), "PIN_THONG_LUONG": _so(so(pin, "thong_luong", kwh * 6000, 1, 1e12), 0),
            "PIN_SO_BO": _ds(so_bo, "int"),
        }
        o["BESS"] = _dien((GOC / "homer-mau-pin.xml").read_text("utf-8"), p)
    else:
        o["BESS"] = "  <Storage />"
    mau = (GOC / "homer-mau.xml").read_text("utf-8")
    if ty_le and not pin:          # PV ở bus AC đã có inverter riêng: còn Converter thì HOMER bắt xóa mới cho tính
        mau, n = re.subn(r"<Converter z:Id.*?</Converter>", '<Converter i:nil="true" />', mau, flags=re.S)
        assert n == 1
    xml = _dien(mau, o)
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("version", PHIEN_BAN)
        z.writestr("problem", xml.encode("utf-8"))
        z.writestr("calculated-problem", xml.encode("utf-8"))      # HOMER báo lỗi khi mở nếu thiếu hai mục này
        z.writestr("results", KET_QUA_TRONG)
        z.writestr("state", TRANG_THAI)
    return b.getvalue()


def _dien(mau, o):
    ra = re.sub(r"\{\{(\w+)\}\}", lambda m: o[m.group(1)], mau)
    return ra


def mo_ta_luoi(y):
    """Mô tả giá điện sẽ ghi vào file, để hiện trên trang."""
    ds, lich, mo = _gia_luoi(y)
    return {"gia": [[a, round(b, 2)] for a, b in ds], "mo_ta": mo, "lich": lich[:2]}
