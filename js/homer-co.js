// Tab 6: đề xuất Search Space cho HOMER Pro (PV, Converter, Storage).
// HOMER chỉ mô phỏng đúng các cỡ ghi trong Search Space rồi chọn tổ hợp có chi phí vòng đời (NPC) thấp nhất, nên:
//   - luôn có số 0 để HOMER so với phương án không có thành phần đó (hướng dẫn HOMER Pro 3.14, mục PV, Converter, Storage);
//   - cỡ lớn nhất rộng hơn hẳn mức dự kiến, để phương án tốt nhất không nằm ở mép dải;
//   - mọi cỡ đều lắp được thật: PV là số tấm nguyên, Converter là cỡ inverter có bán hoặc ghép nhiều máy, pin là số bộ nguyên.
// Các hàm ở đây chỉ nhận số và trả về số, không đọc trang.

const tron = (x, le = 3) => +x.toFixed(le);
/** Giữ lần lượt các cỡ theo thứ tự ưu tiên, bỏ cỡ quá sát cỡ đã giữ, rồi xếp tăng dần kèm số 0. */
function chon(ds, gan, toi_da) {
  const giu = [];
  for (const x of ds) if (x > 0 && isFinite(x) && giu.length < toi_da && !giu.some(y => Math.abs(x - y) < gan * Math.max(x, y) - 1e-9 || x === y)) giu.push(x);
  return [0, ...giu.sort((a, b) => a - b)];
}

/** Cỡ PV (kW): từ 0 đến sức chứa của mái, dày hơn quanh công suất đã tính ở tab 2. */
export function coPv({ max, wp, kwp }) {
  const tam = v => wp > 0 ? tron(Math.floor(Math.min(v, max) * 1000 / wp + 1e-6) * wp / 1000) : tron(Math.min(v, max), 1);
  const goc = kwp > 0 ? Math.min(kwp, max) : max;
  const ds = [max, goc, max * 0.5, max * 0.75, max * 0.25, goc * 0.75, goc * 1.25, goc * 0.5, goc * 1.5, max * 0.9, max * 0.625, max * 0.375, max * 0.125];
  const ra = chon(ds.map(tam), 0.07, 9);
  return ra.length > 1 ? ra : [0, tron(max)];
}

/**
 * Cỡ Converter (kW AC), làm tròn về cỡ lắp được, gồm hai nhóm:
 *   - theo dàn pin: tỷ số DC/AC từ 1,0 đến khoảng 1,4 của từng cỡ PV;
 *   - theo đỉnh tải (dinh, kW): không bán điện hoặc có pin nối bên DC thì công suất AC vượt đỉnh tải ít có ích.
 * may: công suất từng loại inverter đang chọn; danh_muc: công suất các inverter cùng loại hệ, cùng số pha.
 */
export function coInv({ pv, kw, may, danh_muc, dinh = 0 }) {
  const P = Math.max(...pv), dm = danh_muc.filter(x => x > 0), chinh = new Set(dm), ghep = new Set();
  const them = (co, m, n) => { for (let i = 1; m > 0 && i <= n; i++) co.add(tron(m * i, 2)); };
  // ghép nhiều máy đang chọn; dàn pin lớn hơn hẳn thì cả cỡ máy lớn nhất trong danh mục
  for (const m of [...may, Math.max(0, ...dm)]) them(chinh, m, Math.min(5000, Math.ceil(P / m)));
  for (const m of dm) them(ghep, m, 4);                  // ghép 2 đến 4 máy cùng cỡ khi máy đang chọn không có cỡ gần
  if (kw > 0) chinh.add(tron(kw, 2));
  const a = [...chinh], b = [...a, ...ghep], lech = (x, t) => Math.abs(Math.log(x / t));
  if (!a.length) return [0];
  const gan = t => { const n = ds => ds.reduce((x, y) => lech(y, t) < lech(x, t) ? y : x); const x = n(a); return lech(x, t) < 0.08 ? x : n(b); };
  const ds = [...(kw > 0 && kw <= P * 1.35 ? [tron(kw, 2)] : []), gan(P / 1.2), Math.min(...b.filter(x => x >= P * 0.9), Infinity)];
  if (dinh > 0 && dinh < P) ds.push(gan(dinh), gan(dinh * 0.8), gan(dinh * 1.2), gan(dinh * 0.6));
  ds.push(gan(P / 1.4));
  const giam = pv.filter(x => x > 0).sort((x, y) => y - x);
  // cỡ PV lớn, nhỏ xen kẽ để khi đủ số lượng thì dải vẫn phủ đều
  while (giam.length) { ds.push(gan(giam.shift() / 1.2)); if (giam.length) ds.push(gan(giam.pop() / 1.2)); }
  return chon(ds, 0.06, 10);
}

/**
 * Số bộ pin: từ 0 đến mức đủ chứa điện dư ban ngày cho buổi tối ở cỡ PV lớn nhất, thêm 25%.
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
  const ds = [s, tren, tren / 2, tren / 4, tren * 0.75, tren / 8, ...(tren > 8 * s ? [tren / 20] : [s > 8 ? s / 4 : 1, s * 2, s * 1.5, s / 2]), tren * 0.375].map(x => Math.max(1, Math.round(x)));
  return { ds: chon(ds, 0.1, 8), can };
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
export function docCo(chu, { nguyen = false, max = Infinity } = {}) {
  const ra = [];
  for (const t of chu.split(/[;\s]+/).filter(Boolean)) {
    const x = Number((/^0\./.test(t) ? t : t.replace(/\.(?=\d{3}(?!\d))/g, '')).replace(',', '.'));
    if (!isFinite(x) || x < 0) return `"${t}" không phải là số. Các cỡ cách nhau bằng dấu chấm phẩy, ví dụ 0; 2,5; 5.`;
    if (nguyen && !Number.isInteger(x)) return `Số bộ pin phải là số nguyên, "${t}" chưa đúng.`;
    if (x > max + 1e-6) return `Cỡ ${t} lớn hơn sức chứa của mái.`;
    ra.push(x);
  }
  const ds = [...new Set(ra)].sort((a, b) => a - b);
  if (!ds.length || ds[ds.length - 1] <= 0) return 'Cần ít nhất một cỡ lớn hơn 0.';
  if (ds.length > 30) return 'Tối đa 30 cỡ cho mỗi thành phần.';
  return ds;
}
