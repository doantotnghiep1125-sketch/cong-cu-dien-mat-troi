// Tab 6: Search Space cho HOMER Pro (PV, Converter, Storage). Mỗi cỡ là một hệ lắp được thật.
//   - PV: 0 và 1, 2, 3... chuỗi pin đến hết số chuỗi đã chia ở tab 5. Bỏ các mức chưa lớn hơn một biến tần, vì DC phải lớn hơn AC.
//   - Converter (biến tần, hybrid là biến tần hai chiều sạc xả được pin): 0 và 1, 2, 3... máy, tổng công suất nhỏ hơn dàn pin lớn nhất.
//   - Storage: 0 và 1, 2, 3... bộ đến số bộ đề xuất (hệ hybrid).
//   - Riêng hệ hòa lưới khai được inverter theo tỷ số DC/AC (coTyLe): HOMER lấy công suất PV chia tỷ số; mayGan đổi ra số máy thật.
// Số 0 là phương án không lắp, để HOMER tính được phần tiết kiệm.
// Các hàm ở đây chỉ nhận số và trả về số, không đọc trang.

const tron = (x, le = 3) => +x.toFixed(le);

/** Số tấm của từng chuỗi, chuỗi có số tấm phổ biến nhất đứng trước để 1, 2, 3... chuỗi là các bội số đều nhau. */
export function xepChuoi(tam) {
  const dem = tam.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
  return [...tam].sort((a, b) => dem.get(b) - dem.get(a) || b - a);
}
/** Chia n tấm thành ít chuỗi nhất, mỗi chuỗi không quá L tấm, các chuỗi chênh nhau tối đa một tấm. */
export function chiaDeu(n, L) {
  const k = Math.max(1, Math.ceil(n / L));
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}
/** Các mức PV khi đấu 1, 2, 3... chuỗi: tam là số tấm từng chuỗi, wp là công suất một tấm. */
export function coChuoi(tam, wp) {
  let n = 0;
  return tam.map((t, i) => ({ chuoi: i + 1, tam: (n += t), kwp: tron(n * wp / 1000) }));
}

/** Các cỡ biến tần khi lắp 1, 2, 3... máy, tổng công suất nhỏ hơn P (kWp) để DC lớn hơn AC.
 *  may: các model đang chọn { ma, kw, sl }. Máy lớn trước, hết số đang chọn thì thêm tiếp máy lớn nhất. Máy nào cũng không nhỏ hơn P thì trả về mảng rỗng. */
export function coMay(may, P) {
  const L = [...may].sort((a, b) => b.kw - a.kw), dem = new Map(), ra = [];
  let kw = 0;
  const them = m => { kw += m.kw; dem.set(m.ma, (dem.get(m.ma) || 0) + 1); ra.push({ so: ra.length + 1, kw: tron(kw, 2), may: [...dem].map(([ma, sl]) => ({ ma, sl })) }); };
  const vua = m => m.kw > 0 && kw + m.kw < P - 1e-6;
  for (const m of L) for (let i = 0; i < m.sl && vua(m); i++) them(m);
  while (L.length && vua(L[0]) && ra.length < 2000) them(L[0]);
  return ra;
}

/** Giữ tối đa chừng toi_da mức: quá nhiều thì lấy cách đều (2, 4, 6... hoặc 3, 6, 9...), luôn giữ mức cuối và mức giu(x) chọn. so(x) là số thứ tự của mức. */
export function thua(ds, toi_da, so, giu = () => false) {
  const b = Math.ceil(ds.length / Math.max(1, toi_da));
  return b <= 1 ? ds : ds.filter((x, i) => so(x) % b === 0 || i === ds.length - 1 || giu(x));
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

/** Các tỷ số DC/AC để HOMER thử (hệ hòa lưới): lớn hơn 1 để DC lớn hơn AC, cách nhau buoc, đến tran, kèm đúng tỷ số ty_le của web nếu nằm trong khoảng đó. */
export function coTyLe(ty_le, tran, buoc) {
  const ds = [], web = ty_le > 1 && ty_le <= tran * 1.0001 ? tron(ty_le, 4) : 0;
  for (let i = 1; 1 + i * buoc < tran - buoc / 4; i++) ds.push(tron(1 + i * buoc, 2));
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
 * Số bộ pin 0, 1, 2, 3... đến số bộ đề xuất: số bộ ở tab 3, hoặc số bộ đủ chứa điện dư ban ngày cho buổi tối ở cỡ PV lớn nhất nếu nhiều hơn.
 * Trả về { ds, tren, can }: can là điện chuyển được từ ngày sang đêm (kWh/ngày, mức mà 90% số ngày không vượt).
 */
export function coPin({ sl, kwh, dod, tai, nang, kwp, max, toi_da }) {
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
  const tren = Math.max(s, dung > 0 ? Math.ceil(can / dung - 1e-9) : 0);
  return { ds: [0, ...thua(Array.from({ length: tren }, (_, i) => i + 1), toi_da, x => x, x => x === s)], tren, can };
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
  if (ds.length > 100) return 'Tối đa 100 cỡ cho mỗi thành phần.';
  return ds;
}
