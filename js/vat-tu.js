// Tab 3, phần vật tư điện: chọn dây DC, dây AC, aptomat và thành phần tủ điện theo công suất lắp đặt.
// Căn cứ:
//  - TCVN 7447-5-52 (IEC 60364-5-52): khả năng mang dòng của cáp, hệ số hiệu chỉnh nhiệt độ và ghép nhóm.
//  - TCVN 7447-4-43 (IEC 60364-4-43): phối hợp dây và thiết bị bảo vệ, I_B ≤ I_n ≤ I_z.
//  - TCVN 7447-7-712 (IEC 60364-7-712) và IEC 62548: phía DC của hệ thống điện mặt trời.
//  - EN 50618: cáp DC dùng cho pin mặt trời (H1Z2Z2-K).
//  - TCVN 7447-5-54 (IEC 60364-5-54): tiết diện dây bảo vệ PE.
// Đây là chọn sơ bộ để báo giá. Bản vẽ thi công cần kỹ sư điện kiểm tra lại theo tuyến dây thực tế.
import { S, so, gon, tamPin, tamMoiDay, dienPin } from './chung.js';

export const RHO = 0.0225;            // điện trở suất của đồng ở nhiệt độ làm việc, Ω·mm²/m
export const K_NHIET = 0.91;          // cáp XLPE ở 40 °C (bảng B.52.14)
export const K_NHOM = 0.80;           // đi chung ống, máng với một mạch khác (bảng B.52.17)
const K_AC = K_NHIET * K_NHOM;

// Cáp đồng cách điện XLPE 90 °C, lắp kiểu C (kẹp trên tường hoặc máng một lớp), không khí 30 °C.
// [tiết diện mm², I_z khi 2 ruột mang tải (1 pha), I_z khi 3 ruột mang tải (3 pha)] theo IEC 60364-5-52 bảng B.52.3 và B.52.5, cột C.
export const AC = [[1.5, 24, 22], [2.5, 33, 30], [4, 45, 40], [6, 58, 52], [10, 80, 71], [16, 107, 96], [25, 138, 119], [35, 171, 147],
  [50, 209, 179], [70, 269, 229], [95, 328, 278], [120, 382, 322], [150, 441, 371], [185, 506, 424], [240, 599, 500], [300, 693, 576]];
// Cáp PV H1Z2Z2-K (EN 50618), hai sợi + và − đặt sát nhau trên bề mặt, không khí 60 °C. [tiết diện mm², I_z A]
export const DC = [[4, 44], [6, 57], [10, 79]];
/** Mã giá của cáp AC trong danh mục: 1 pha dùng cáp CXV 2 lõi, 3 pha dùng cáp CXV 4 lõi (3 pha + trung tính). */
export const maCap = (s, pha) => (pha === '1' ? 'CXV2_' : 'CXV4_') + s;
export const APTOMAT = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000];
const CAU_CHI = [10, 12, 15, 16, 20, 25, 30, 32, 40];
const AP_DC = [600, 800, 1000, 1100, 1200, 1500];

export const maAC = s => 'AC_' + s;
export const maDC = s => 'DC_' + s;
export const loaiAptomat = i => !i ? 'ACB' : i <= 63 ? 'MCB' : i <= 630 ? 'MCCB' : 'ACB';
export const nhanDay = k => `${k.n > 1 ? k.n + ' × ' : ''}${gon(k.s)} mm²`;
const len = (ds, x) => ds.find(a => a >= x - 1e-9);

/**
 * Dây AC từ inverter đến điểm đấu nối và aptomat tổng.
 * kw: tổng công suất AC của inverter; pha '1' | '3'; L: chiều dài tuyến (m); sut: sụt áp cho phép (%); ma: dây người dùng chọn, '' để tự chọn.
 */
export function tinhAC(kw, pha, L, sut, ma = '') {
  const mot = pha === '1', U = mot ? 230 : 400, hs = mot ? 2 : Math.sqrt(3), cot = mot ? 1 : 2;
  const ib = kw * 1000 / (mot ? U : Math.sqrt(3) * U);                  // cosφ = 1: inverter phát ở công suất danh định
  const inn = len(APTOMAT, 1.25 * ib) || null, can = inn || 1.25 * ib;
  const thu = (d, n) => {
    const iz = d[cot] * K_AC * n * (n > 1 ? 0.8 : 1), du = hs * ib * L * RHO / (d[0] * n) / U * 100;
    return { s: d[0], n, iz, du, du_v: du * U / 100, dat_dong: iz >= can - 1e-9, dat_sut: du <= sut + 1e-9, ngoai_iec: !!d[3] };
  };
  const tim = dieuKien => { for (let n = 1; n <= 8; n++) for (const d of AC) { if (d[3] || d[0] < 2.5 || (n > 1 && d[0] > 240)) continue; /* tự chọn: mạch động lực tối thiểu 2,5 mm² */ const t = thu(d, n); if (dieuKien(t)) return t; } return null; };
  const theoDong = tim(t => t.dat_dong), tuDong = tim(t => t.dat_dong && t.dat_sut);
  let k;
  const d = ma && AC.find(x => maAC(x[0]) === ma);
  if (d) { k = null; for (let n = 1; n <= (d[0] >= 50 ? 8 : 1) && !k; n++) { const t = thu(d, n); if (t.dat_dong) k = t; } k = k || thu(d, 1); }   // chỉ đi song song cáp từ 50 mm²
  else k = tuDong || thu(AC.at(-1), 8);
  const pe = k.s * k.n <= 16 ? k.s * k.n : k.s * k.n <= 35 ? 16 : len(AC.filter(x => !x[3]).map(x => x[0]), k.s * k.n / 2) || k.s * k.n / 2;
  return {
    ...k, U, ib, inn, loai: loaiAptomat(inn), cuc: mot ? '2P' : '4P', ma: maAC(k.s), ma_gia: maCap(k.s, pha), tu_chon: !d, khong_dat: !tuDong && !d,
    vi_sut: !!(theoDong && tuDong && (tuDong.s * tuDong.n > theoDong.s * theoDong.n)), pe, L, sut, kw, pha,
  };
}

/** Ước tính số chuỗi: chuỗi dài nhất mà inverter cho phép, mỗi bộ inverter ít nhất một chuỗi. */
export function chuoi(tam, inv) {
  const nmax = inv.length ? Math.min(...inv.map(x => tamMoiDay(x.v))) : 10, so_inv = inv.reduce((a, x) => a + x.sl, 0) || 1;
  const ns = Math.max(Math.ceil(tam / nmax), Math.min(so_inv, tam), 1), nt = Math.ceil(tam / ns);
  const mppt = inv.reduce((a, x) => a + (x.v.mppt || 1) * x.sl, 0) || 1, dau_vao = inv.reduce((a, x) => a + (x.v.mppt || 1) * (x.v.day || 1) * x.sl, 0) || 1;
  return { ns, nt, mppt, dau_vao, moi_mppt: Math.ceil(ns / mppt) };      // ns chuỗi, mỗi chuỗi nt tấm
}

/** Dây DC chuỗi pin: L là tổng chiều dài dây DC (cả dây + và −, mọi chuỗi). */
export function tinhDC(tam, inv, L, sut, ma = '') {
  const p = dienPin(), c = chuoi(tam, inv), L1 = L / (2 * c.ns), ib = 1.25 * p.isc, U = c.nt * p.vmp, k = c.ns > 1 ? 0.8 : 1;
  const thu = d => { const iz = d[1] * k, du = 2 * L1 * p.imp * RHO / d[0] / U * 100; return { s: d[0], n: 1, iz, du, dat_dong: iz >= ib - 1e-9, dat_sut: du <= sut + 1e-9 }; };
  const theoDong = DC.map(thu).find(t => t.dat_dong), tuDong = DC.map(thu).find(t => t.dat_dong && t.dat_sut);
  const d = ma && DC.find(x => maDC(x[0]) === ma);
  const kq = d ? thu(d) : tuDong || thu(DC.at(-1));
  const t = tamPin(), uoc_isc = !t.isc && !(S.dien_pin[t.ma] || {}).isc;
  return { ...kq, ...c, p, L, L1, ib, U, sut, k, ma: maDC(kq.s), tu_chon: !d, khong_dat: !tuDong && !d, vi_sut: !!(theoDong && tuDong && tuDong.s > theoDong.s), uoc_isc };
}

/** Thành phần tủ điện đề xuất: [thiết bị, thông số, căn cứ]. */
export function thanhPhanTu(ac, dc, inv, pha) {
  const p = dc.p, mot = pha === '1', vocMax = dc.nt * p.voc * 1.06, vdc = Math.max(...inv.map(x => x.v.vdc || 0), 0);
  const udc = len(AP_DC, Math.max(vocMax, vdc)) || 1500, h = [];
  const icu = ac.inn <= 63 ? '6 kA' : ac.inn <= 250 ? '25 kA' : '36 kA';
  h.push(['Aptomat tổng phía AC', `${ac.loai} ${ac.cuc} ${ac.inn || '> 4000'} A, khả năng cắt Icu ≥ ${icu}`, `I_B = ${so(ac.ib, 1)} A; I_n ≥ 1,25 × I_B = ${so(1.25 * ac.ib, 1)} A và I_n ≤ I_z' = ${so(ac.iz)} A (TCVN 7447-4-43). Icu cần ≥ dòng ngắn mạch tại điểm đấu nối, hỏi điện lực.`]);
  const nhanh = inv.filter(x => x.sl > 0), soBo = nhanh.reduce((a, x) => a + x.sl, 0);
  if (soBo > 1) h.push(['Aptomat nhánh cho từng inverter', nhanh.map(x => { const i = x.v.kw * 1000 / (mot ? 230 : 400 * Math.sqrt(3)), n = len(APTOMAT, 1.25 * i); return `${x.sl} × ${loaiAptomat(n)} ${mot ? '2P' : '4P'} ${n} A (${x.v.ten})`; }).join('; '), 'Mỗi inverter một aptomat để cách ly khi bảo trì, I_n ≥ 1,25 × dòng ra của inverter.']);
  h.push(['Thiết bị chống dòng rò (RCD)', `${mot ? 'RCBO hoặc RCCB 2P' : 'RCCB 4P'}, dòng định mức ≥ ${ac.inn} A, ${mot ? '30 mA' : '300 mA (30 mA nếu mạch có ổ cắm)'}`, 'TCVN 7447-7-712: dùng loại B, hoặc loại A khi nhà sản xuất inverter xác nhận inverter không đưa dòng rò một chiều ra lưới.']);
  h.push(['Chống sét lan truyền AC (SPD)', `Loại 2, ${mot ? '1P+N' : '3P+N'}, Uc ≥ 275 V, In ≥ 5 kA (thường chọn Imax 40 kA)`, 'TCVN 7447-5-53 (IEC 60364-5-534), lắp phía lưới của aptomat tổng.']);
  h.push(['Cầu dao cách ly DC', `${dc.mppt} bộ 2P (mỗi MPPT một bộ), ${udc} V DC, ≥ ${gon(Math.ceil(1.25 * p.isc * dc.moi_mppt))} A`, `1,25 × Isc × ${dc.moi_mppt} chuỗi mỗi MPPT. Nhiều inverter đã có công tắc DC bên trong; khi đó có thể bỏ.`]);
  h.push(['Chống sét lan truyền DC (SPD)', `Loại 2, Ucpv ≥ ${udc} V, mỗi MPPT một bộ`, `Voc của chuỗi khi trời lạnh ≈ ${dc.nt} × ${gon(p.voc)} V × 1,06 = ${gon(Math.round(vocMax))} V (IEC 62548).`]);
  if (dc.moi_mppt >= 3) {
    const f = CAU_CHI.find(a => a >= 1.5 * p.isc - 1e-9 && a <= 2.4 * p.isc + 1e-9);
    h.push(['Cầu chì DC gPV', `${f ? f + ' A' : 'giữa ' + so(1.5 * p.isc, 1) + ' và ' + so(2.4 * p.isc, 1) + ' A'}, ${udc} V, mỗi chuỗi một cặp (cực + và −)`, `Có ${dc.moi_mppt} chuỗi song song mỗi MPPT nên cần cầu chì: 1,5 × Isc ≤ I_n ≤ 2,4 × Isc và không vượt dòng cầu chì tối đa trên datasheet tấm pin (IEC 62548).`]);
  } else h.push(['Cầu chì DC gPV', 'Không bắt buộc', `Mỗi MPPT có ${dc.moi_mppt} chuỗi, dưới 3 chuỗi song song (IEC 62548).`]);
  if (dc.ns > dc.dau_vao) h.push(['Hộp gom chuỗi DC (combiner box)', `Gom ${dc.ns} chuỗi về ${dc.dau_vao} đầu vào inverter`, 'Số chuỗi nhiều hơn số đầu vào của inverter.']);
  h.push(['Dây bảo vệ PE', `${gon(ac.pe)} mm² đồng`, 'TCVN 7447-5-54 bảng 54.2: S ≤ 16 mm² lấy bằng S; đến 35 mm² lấy 16 mm²; lớn hơn lấy S/2.']);
  h.push(['Vỏ tủ', 'Thép sơn tĩnh điện, IP54 trở lên nếu đặt ngoài trời, có khóa và thanh tiếp địa', 'Chọn kích thước theo số thiết bị ở trên.']);
  return h;
}
