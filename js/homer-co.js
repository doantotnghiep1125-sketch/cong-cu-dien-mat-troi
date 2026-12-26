// Tab 6: Search Space cho HOMER Pro (PV, Converter, Storage). Mỗi cỡ là một hệ lắp được thật, từ 0 đến mức lớn nhất đã thiết kế ở tab 4, 5.
//   - PV: 0, các mức cách đều và mức lớn nhất; mỗi mức là số tấm nguyên nhân với công suất tấm đang chọn.
//   - Inverter: khai theo các tỷ số DC/AC (coTyLe), HOMER lấy công suất PV chia tỷ số nên không có hệ nào vượt mức; mayGan đổi ra số máy thật.
//     Kiểu khác là Converter riêng (coInv): 0 và số máy nguyên nhân với công suất inverter, HOMER ghép mọi cỡ với mọi mức PV.
//   - Storage: 0 và các mức số bộ nguyên (hệ hybrid).
// Số 0 là phương án không lắp, để HOMER tính được phần tiết kiệm.
// Các hàm ở đây chỉ nhận số và trả về số, không đọc trang.

const tron = (x, le = 3) => +x.toFixed(le);
/** Giữ lần lượt các cỡ theo thứ tự ưu tiên, bỏ cỡ quá sát cỡ đã giữ, rồi xếp tăng dần kèm số 0. */
function chon(ds, gan, toi_da) {
  const giu = [];
  for (const x of ds) if (x > 0 && isFinite(x) && giu.length < toi_da && !giu.some(y => Math.abs(x - y) < gan * Math.max(x, y) - 1e-9 || x === y)) giu.push(x);
  return [0, ...giu.sort((a, b) => a - b)];
}

/** Công suất PV (kWp) làm tròn xuống số tấm nguyên. */
export const kwpNguyen = (kwp, wp) => wp > 0 ? tron(Math.floor(kwp * 1000 / wp + 1e-6) * wp / 1000) : tron(kwp, 2);

/** Các mức PV (kWp) từ 0 đến max: chia đều thành muc mức, mỗi mức là số tấm nguyên. */
export function coPv(max, wp, muc) {
  const n = Math.max(1, Math.round(max * 1000 / wp)), tam = new Set();
  for (let i = 1; i <= muc; i++) tam.add(Math.max(1, Math.round(n * i / muc)));
  return [0, ...[...tam].map(x => x === n ? max : tron(x * wp / 1000))];
}

/** Các cách ghép inverter cho dàn pin P (kWp) có DC/AC từ 1 (hoặc tran nếu nhỏ hơn) đến tran: cung là thêm bớt máy đang chọn, khac là máy khác, tối đa 4 máy, ưu tiên ít máy. */
function cachGhep({ P, ty_le, tran, may, danh_muc, chuoi = 0 }) {
  const lech = x => Math.abs(Math.log(P / x.kw / ty_le)), diem = x => lech(x) + 0.06 * (x.n - 1), thap = Math.min(1, tran), ma = new Set(may.map(m => m.ma)), hang = may[0]?.hang;
  const cac = (L, n_max) => L.flatMap(m => {
    const ra = [];
    for (let n = Math.max(1, Math.ceil(P / tran / m.kw - 1e-9)); n <= Math.min(n_max, Math.floor(P / thap / m.kw + 1e-9)); n++) if (!chuoi || n * m.dau >= chuoi) ra.push({ ma: m.ma, kw: tron(m.kw * n, 2), n, hang: m.hang });
    return ra;
  });
  return { lech, cung: may.length === 1 ? cac(may, 5000).sort((a, b) => lech(a) - lech(b)) : [],
    khac: cac(danh_muc.filter(m => !ma.has(m.ma)), 4).sort((a, b) => (a.hang !== hang) - (b.hang !== hang) || diem(a) - diem(b)) };
}

/**
 * Cỡ Converter (kW AC) cho các mức PV trong pv, giữ tỷ số DC/AC gần với web.
 * kw, ty_le: công suất inverter và tỷ số DC/AC của hệ đã thiết kế; tran: DC/AC tối đa ở tab 5.
 * may: inverter đang chọn, danh_muc: inverter cùng loại hệ và số pha, mỗi máy { ma, hang, kw, dau } với dau là số chuỗi đấu được.
 * chuoi: số chuỗi của mức PV lớn nhất, máy thiếu đầu vào thì bỏ. Mức PV nào không có máy đạt DC/AC thì không thêm cỡ riêng.
 */
export function coInv({ pv, kw, ty_le, tran, may, danh_muc, chuoi = 0 }) {
  const P = pv[pv.length - 1], ghep = x => cachGhep({ P: x, ty_le, tran, may, danh_muc, chuoi: Math.ceil(chuoi * x / P) });
  const lon = ghep(P), goc = Math.abs(Math.log(P / kw / ty_le)) < 0.02 ? tron(kw, 2) : (lon.cung[0] || lon.khac[0])?.kw ?? tron(P / ty_le, 1);
  const nho = pv.filter(x => x > 0 && x < P).reverse().map(x => { const g = ghep(x); return (g.cung[0] || g.khac[0])?.kw; });
  return chon([goc, ...nho, ...chon([goc, ...lon.cung.map(x => x.kw), ...lon.khac.map(x => x.kw)], 0.05, 4)], 0.03, 24);
}

/** Các tỷ số DC/AC để HOMER thử: từ 1 (hoặc tran nếu nhỏ hơn) đến tran, cách nhau buoc, kèm đúng tỷ số ty_le của web nếu không vượt tran. */
export function coTyLe(ty_le, tran, buoc) {
  const ds = [], web = ty_le >= 0.5 && ty_le <= tran * 1.0001 ? tron(ty_le, 4) : 0;
  for (let i = 0, x = Math.min(1, tran); x < tran - buoc / 4; x = Math.min(1, tran) + ++i * buoc) ds.push(tron(x, 2));
  ds.push(tran);
  return [...ds.filter(x => !web || Math.abs(x - web) > (x === tran ? 0.005 : 0.4 * buoc)), ...(web ? [web] : [])].sort((a, b) => a - b);
}

/** Inverter thật gần nhất với công suất kw mà HOMER tính theo tỷ số cho dàn pin P: DC/AC không vượt tran, ưu tiên máy đang chọn rồi máy cùng hãng, ít máy. */
export function mayGan({ P, kw, tran, may, danh_muc, chuoi = 0 }) {
  const { lech, cung, khac } = cachGhep({ P, ty_le: P / kw, tran: Math.max(tran, P / kw), may, danh_muc, chuoi }), hang = may[0]?.hang;
  const x = [...cung.map(m => [m, lech(m)]), ...khac.map(m => [m, lech(m) + 0.05 + 0.03 * (m.n - 1) + (m.hang === hang ? 0 : 0.05)])].sort((a, b) => a[1] - b[1])[0]?.[0];
  return x ? { ma: x.ma, sl: x.n, kw: x.kw } : null;
}

/** Tìm inverter ứng với công suất Converter HOMER chọn: máy đang dùng trước, rồi máy cùng hãng, rồi cách ghép ít máy nhất. */
export function timMay(kw, may, danh_muc) {
  const vua = m => { const n = Math.round(kw / m.kw); return n >= 1 && Math.abs(n * m.kw / kw - 1) < 0.005 ? { ma: m.ma, sl: n, hang: m.hang } : null; };
  const a = may.map(vua).find(Boolean) || danh_muc.map(vua).filter(Boolean).sort((x, y) => (x.hang !== may[0]?.hang) - (y.hang !== may[0]?.hang) || x.sl - y.sl)[0];
  return a ? { ma: a.ma, sl: a.sl } : null;
}

/**
 * Số bộ pin: tám mức cách đều từ 0, thêm số bộ ở tab 3, đến mức đủ chứa điện dư ban ngày cho buổi tối ở cỡ PV lớn nhất, thêm 25%.
 * Trả về { ds, can }: can là điện chuyển được từ ngày sang đêm (kWh/ngày, mức mà 90% số ngày không vượt).
 */
export function coPin({ sl, kwh, dod, tai, nang, kwp, max }) {
  const dung = kwh * dod / 100, k = kwp > 0 ? max / kwp : 0, ngay = [];
  if (tai?.length === 8760 && nang?.length === 8760 && k > 0) {
    for (let d = 0; d < 365; d++) {
      let du = 0, thieu = 0;
      for (let h = d * 24; h < d * 24 + 24; h++) { const x = nang[h] * k - tai[h]; if (x > 0) du += x; else thieu -= x; }
      ngay.push(Math.min(du, thieu));
    }
    ngay.sort((a, b) => a - b);
  }
  const can = ngay.length ? ngay[328] : 0, s = Math.max(1, Math.round(sl || 1));
  const tren = Math.max(3, 2 * s, dung > 0 ? Math.ceil(1.25 * can / dung - 1e-9) : 0);
  const ds = [s, tren, ...[4, 2, 6, 1, 3, 5, 7].map(i => tren * i / 8)].map(x => Math.max(1, Math.round(x)));
  return { ds: chon(ds, 0.1, 9), can };
}

/** Cỡ PV nhỏ nhất trong dải có điện dư vượt trần (mặc định 50% sản lượng), theo tải và điện mặt trời từng giờ; không có thì null. */
export function vuotTranBan({ pv, tai, nang, kwp, tran = 0.5 }) {
  if (tai?.length !== 8760 || nang?.length !== 8760 || !(kwp > 0)) return null;
  for (const P of pv) {
    let du = 0, tong = 0;
    if (P > 0) for (let i = 0; i < 8760; i++) { const x = nang[i] * P / kwp; tong += x; if (x > tai[i]) du += x - tai[i]; }
    if (tong > 0 && du > tran * tong) return P;
  }
  return null;
}

/** Đọc dải người dùng gõ: "0; 2,5; 5". Trả về mảng tăng dần, hoặc chuỗi báo lỗi. */
export function docCo(chu, { nguyen = false } = {}) {
  const ra = [];
  for (const t of chu.split(/[;\s]+/).filter(Boolean)) {
    const x = Number((/^0\./.test(t) ? t : t.replace(/\.(?=\d{3}(?!\d))/g, '')).replace(',', '.'));
    if (!isFinite(x) || x < 0) return `"${t}" không phải là số. Các cỡ cách nhau bằng dấu chấm phẩy, ví dụ 0; 2,5; 5.`;
    if (nguyen && !Number.isInteger(x)) return `Số bộ pin phải là số nguyên, "${t}" chưa đúng.`;
    ra.push(x);
  }
  const ds = [...new Set(ra)].sort((a, b) => a - b);
  if (!ds.length || ds[ds.length - 1] <= 0) return 'Cần ít nhất một cỡ lớn hơn 0.';
  if (ds.length > 40) return 'Tối đa 40 cỡ cho mỗi thành phần.';
  return ds;
}
