// Trạng thái dùng chung, gọi máy chủ và các hàm tiện ích
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const so = (x, le = 0) => x == null || !isFinite(x) ? '' : Number(x).toLocaleString('vi-VN', { minimumFractionDigits: le, maximumFractionDigits: le });
export const gon = x => x == null ? '' : Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const tien = x => so(x) + ' đ';

const KHOA = 'cong-cu-dien-mat-troi';
export const MAC_DINH = {
  kieu: 'tien', tien: 2500000, kwh: 750, kwh_BT: 0, kwh_CD: 0, kwh_TD: 0,
  loai: 'sinh_hoat', bieu: '', ho: 1, nhom: '', cap: '', gia_tu_nhap: 2289, khung: 'moi', pct_cd: 30, pct_td: 20, vat: 8,
  ty_le_ngay: 40, bu: 80, gio_nang: 4, pr: 80, he: 'luoi', muc_tieu: 'tong', phu: 85, cach: 'gio', gia_ban: 0,
  ma_pin: '', so_tam: null, pha: '1', mai_loai: 'ton', ban_kinh: 'TC20', inv: [], inv_tay: false, bess: '', bess_sl: 1, bess_tay: false,
  tu: '', tu_ten: '', day_ac: '', day_dc: '', dc_m: 30, ac_m: 20, sut_ac: 2, sut_dc: 1.5, phu_kien: {}, pk_tn: [], gia: {}, rieng: { tam_pin: [], inverter: [], bess: [] },
  ti_le: 'do', thuoc_m: 10, vi_do: 10.8, zoom: 20, he_so_anh: 1, mpp: 0.15, nghieng: 10, lui_bien: 0.5, noc: 'dai', hang: 0, bac: 0,
  ds_mai: [], mai_tay: [], bt: null, bo_anh: null, ks: null, lop_nen: 'g', dien_pin: {}, dien_inv: {}, bt_tmin: null, bt_tmax: 70, bt_dcac: 1.3, bt_L: 0, bt_lech: false, bt_theo: 'bo_tri',
  tc_loai: null, tc_sua: {}, tc_xn: {},
  hd_thang: [], toa_do: null, map_zoom: 19, kieu_tai: '', mua: 'nam', dao_dong: 10, nguon_tai: 'hoa_don', tho: null,
  lam_viec: [true, true, true, true, true, true, false], ngay_nghi: null, nam_lich: null, cach_dung: 'mau_thu', hieu_chinh: 'khong', doi_chieu: null, hd_doc: [], hd_uu: 'hd', bo_ngay: '', hm: {},
};
let cu = {};
try { cu = JSON.parse(localStorage.getItem(KHOA)) || {}; } catch { /* dữ liệu lưu bị hỏng: dùng mặc định */ }
if (!cu.hang_tu_chon && cu.hang === 4) cu.hang = 0;      // 4 là mặc định của bản cũ; nay 0 nghĩa là tự chọn lối kỹ thuật
if (!(cu.hm_ban >= 4) && cu.hm) for (const k of ['co_pv', 'co_inv', 'co_pin', 'co_ty', 'ghep']) delete cu.hm[k];      // dải Search Space gõ ở bản cũ không còn hợp cách tính mới
export const S = { ...structuredClone(MAC_DINH), ...cu, hang_tu_chon: true, hm_ban: 4 };
delete S.khao_sat;                 // danh sách đánh dấu của bản cũ, nay thay bằng phiếu khảo sát (S.ks)
// Nhà dân dụng không còn áp tiêu chuẩn: mái đã lưu theo bộ dân dụng của bản cũ chuyển sang xếp tự do và được tính lại khi mở trang
for (const m of S.ds_mai) if (m.tc?.loai === 'dan_dung') { for (const k of ['tc', 'kiem', 'canh', 'xep', 'mang_m', 'so_nhom']) delete m[k]; Object.assign(m, { tu_do: true, theo_tam: '' }); }
for (const m of S.mai_tay) if (m.tc?.loai === 'dan_dung') delete m.tc;
export const DM = {};              // danh mục thiết bị và biểu giá, nạp khi mở trang
export const KQ = { r: null };     // kết quả tính gần nhất

export const luu = () => { try { localStorage.setItem(KHOA, JSON.stringify(S)); } catch { /* bộ nhớ đầy: bỏ qua */ } };

export function baoLoi(chu) {
  $('bao-loi').hidden = !chu;
  $('bao-loi').textContent = chu || '';
}

/** Bản chạy trong trình duyệt (trang tĩnh, không có máy chủ): <html data-che-do="trinh-duyet">. */
export const TRINH_DUYET = document.documentElement.dataset.cheDo === 'trinh-duyet';
export const CONG_KHAI = !['127.0.0.1', 'localhost'].includes(location.hostname);
const ngu = ms => new Promise(r => setTimeout(r, ms));
/** Gửi yêu cầu; mất kết nối hoặc máy chủ đang khởi động lại (502, 503, 504) thì tự thử lại trong khoảng 3 phút. */
async function nhan(tao) {
  const het = Date.now() + (CONG_KHAI ? 180000 : 6000);
  for (let lan = 0; ; lan++) {
    let r = null;
    try { r = await tao(); } catch { /* mất mạng hoặc máy chủ chưa chạy */ }
    if (r && r.status !== 502 && r.status !== 503 && r.status !== 504) {
      if (lan) baoLoi('');
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).loi || (r.status === 429 ? 'Máy chủ đang bận, hãy thử lại sau ít phút.' : 'Có lỗi khi xử lý.'));
      return r;
    }
    if (Date.now() > het) throw new Error(CONG_KHAI ? 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi tải lại trang.' : 'Mất kết nối với chương trình. Hãy chạy lại chay.py rồi tải lại trang.');
    baoLoi(CONG_KHAI ? 'Máy chủ đang khởi động hoặc mạng chập chờn, đang tự kết nối lại... Dữ liệu bạn đã nhập vẫn được giữ.' : 'Đang chờ chương trình chạy lại...');
    await ngu(Math.min(2000 * (lan + 1), 10000));
  }
}
/** Một việc xử lý: gửi cho máy chủ, hoặc chạy ngay trong trình duyệt nếu là bản trang tĩnh. */
async function api(duong, than = null, ten = 'file', loai = '') {
  if (!TRINH_DUYET) {
    const dau = typeof than === 'string' ? { 'Content-Type': 'application/json' } : { 'X-Ten': encodeURIComponent(ten), 'X-Loai': encodeURIComponent(loai) };
    return nhan(() => fetch('/api/' + duong, than == null ? {} : { method: 'POST', headers: dau, body: than }));
  }
  const { goiTrinhDuyet } = await import('./trinh-duyet.js');
  const r = await goiTrinhDuyet(duong, than, ten, loai);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).loi || 'Có lỗi khi xử lý.');
  return r;
}
export const goi = async (duong, du_lieu) => (await api(duong, JSON.stringify(du_lieu))).json();
export const guiFile = async (duong, file, loai = '') => (await api(duong, file, file.name, loai)).json();
export const layDanhMuc = async () => (await api('danh-muc')).json();
/** Gửi dữ liệu, nhận lại một file (Excel, dự án HOMER) dạng Blob. */
export const layFile = async (duong, du_lieu) => (await api(duong, JSON.stringify(du_lieu))).blob();
export function luuVeMay(ten, noi_dung) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(noi_dung instanceof Blob ? noi_dung : new Blob([noi_dung], { type: 'text/plain' }));
  a.download = ten;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export async function taiExcel(ten, bang) {
  try { luuVeMay(ten, await layFile('excel', { bang })); } catch (e) { baoLoi(e.message); }
}
/** Số nguyên người dùng gõ: bỏ dấu chấm, dấu cách phân cách nghìn (67.500 là 67500, không phải 67,5); phần sau dấu phẩy bỏ đi. */
export const soNguyen = chu => { const d = String(chu).replace(/,.*$/, '').replace(/\D/g, ''); return d === '' ? null : Number(d); };

// ---------- Thiết bị: danh mục có sẵn + model thêm từ datasheet ----------
export const ds = loai => [...DM.thiet_bi[loai], ...S.rieng[loai]];
export const tim = (loai, ma) => ds(loai).find(x => x.ma === ma);
export const tamPin = () => tim('tam_pin', S.ma_pin) || DM.thiet_bi.tam_pin[0];
/** Dấu của lần xếp mái: đổi tấm pin hoặc đổi cách xếp theo tiêu chuẩn (số hiệu cuối) thì mái đã lưu phải xếp lại. */
export const dauXep = (co_tc, p = tamPin()) => [p.ma, p.dai, p.rong, p.w, ...(co_tc ? ['xep3'] : [])].join();
export const gia = (ma, goc) => S.gia[ma] ?? goc;
export const tuyChon = (ds, chon) => ds.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(chon) ? ' selected' : ''}>${esc(t)}</option>`).join('');
export const the = ds => ds.map(([ten, gt, lop]) => `<div class="${lop || ''}"><span>${esc(ten)}</span><b>${esc(gt)}</b></div>`).join('');
export const canhBao = (ds, lop = 'vang') => ds.map(x => `<div class="hop ${lop}"><p>${esc(x)}</p></div>`).join('');

/** Thông số điện tấm pin: datasheet, rồi số người dùng sửa ở tab 5. Thiếu Imp, Isc thì ước tính từ công suất và Vmp. */
export function dienPin() {
  const p = tamPin(), imp = p.imp || +(p.w / p.vmp).toFixed(2);
  const goc = { voc: p.voc, vmp: p.vmp, imp, isc: p.isc || +(imp * 1.06).toFixed(2), he_so_voc: -0.26, he_so_vmp: p.he_so_nhiet ? -Math.abs(p.he_so_nhiet) : -0.30 };
  return { ...goc, ...(S.dien_pin[p.ma] || {}) };
}

/** Số tấm tối đa mỗi dây: theo điện áp nếu biết điện áp DC tối đa, nếu không thì theo danh mục. */
export function tamMoiDay(inv, pin = tamPin()) {
  return inv.vdc && pin.voc ? Math.max(1, Math.floor(inv.vdc / (pin.voc * 1.06))) : inv.tam || 10;   // 1,06: Voc tăng khi trời lạnh
}

// ---------- Tính lại ----------
const nghe = [];
export const khiCoKetQua = f => nghe.push(f);
let hen, luot = 0;
export function doi() {
  luu();
  dongBo();
  clearTimeout(hen);
  hen = setTimeout(tinh, 120);
}
/** Tính ngay và chờ xong (doi() thì hẹn tính sau một chút). */
export function tinhNgay() { luu(); dongBo(); clearTimeout(hen); return tinh(); }
export const dungPin = () => {
  const b = tim('bess', S.bess);
  return S.he === 'hybrid' && b ? S.bess_sl * b.kwh * (b.dod || 90) / 100 : null;
};
export const yeuCau = () => Object.fromEntries(YEU_CAU.map(k => [k, S[k]]));
const YEU_CAU = ['kieu', 'tien', 'kwh', 'kwh_BT', 'kwh_CD', 'kwh_TD', 'loai', 'bieu', 'ho', 'nhom', 'cap', 'gia_tu_nhap', 'khung', 'pct_cd', 'pct_td', 'vat', 'ty_le_ngay', 'bu', 'gio_nang', 'pr', 'he', 'muc_tieu', 'phu', 'cach', 'gia_ban', 'so_tam'];
async function tinh() {
  const toi = ++luot, y = yeuCau();
  try {
    let r = await goi('tinh', { ...y, wp: tamPin().w, pin_dung: dungPin() });
    const b = tim('bess', S.bess);
    if (!r.trong && S.he === 'hybrid' && !S.bess_tay && b) {
      const n = Math.max(1, Math.ceil(r.pin_goi_y / (b.kwh * (b.dod || 90) / 100) - 1e-6));
      if (n !== S.bess_sl && toi === luot) {
        S.bess_sl = n;
        r = await goi('tinh', { ...y, wp: tamPin().w, pin_dung: dungPin() });
      }
    }
    if (toi !== luot) return;          // đã có thay đổi mới hơn
    KQ.r = r;
    baoLoi('');
    nghe.forEach(f => f(r));
    luu();
  } catch (e) { if (toi === luot) baoLoi(e.message); }
}

// ---------- Nối ô nhập với trạng thái ----------
const hienKhi = bt => { const [, k, ph, v] = bt.match(/^(\w+)(!?=)(.*)$/); return (S[k] === v) === (ph === '='); };
export function dongBo() {
  document.querySelectorAll('[data-hien]').forEach(e => { e.hidden = !hienKhi(e.dataset.hien); });
  document.querySelectorAll('[data-khi]').forEach(e => { e.hidden = S.loai !== e.dataset.khi; });
  document.querySelectorAll('[data-s]').forEach(e => {
    const v = S[e.dataset.s];
    if (e.classList.contains('chon')) e.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
    else if (e !== document.activeElement || e.type === 'range') e.value = 'tien' in e.dataset ? so(v) : v;
    if (e.type === 'range') e.nextElementSibling.textContent = gon(e.value) + e.dataset.dv;
  });
}
export function noiONhap() {
  document.querySelectorAll('[data-s]').forEach(e => {
    const k = e.dataset.s;
    if (e.classList.contains('chon')) {
      e.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { S[k] = b.dataset.v; truocKhiDoi(k); doi(); } });
      return;
    }
    e.addEventListener(e.tagName === 'SELECT' ? 'change' : 'input', () => {
      if ('tien' in e.dataset) S[k] = soNguyen(e.value) || 0;
      else if (e.tagName === 'SELECT') S[k] = e.value;
      else { if (e.value === '' || !e.checkValidity() && e.type !== 'number') return; S[k] = Number(e.value); }
      truocKhiDoi(k);
      doi();
    });
    e.addEventListener('blur', dongBo);
  });
  document.querySelectorAll('[data-tha]').forEach(o => {
    const f = $(o.dataset.tha);
    ['dragenter', 'dragover'].forEach(t => o.addEventListener(t, ev => { ev.preventDefault(); o.classList.add('keo'); }));
    ['dragleave', 'drop'].forEach(t => o.addEventListener(t, () => o.classList.remove('keo')));
    o.addEventListener('drop', ev => { ev.preventDefault(); f.files = ev.dataTransfer.files; f.dispatchEvent(new Event('change')); });
  });
}
/** Giữ các lựa chọn liên quan luôn hợp lệ với nhau. */
export function truocKhiDoi(k) {
  if (k === 'loai' && S.loai !== 'ba_gia' && S.kieu === 'khung') { S.kieu = 'kwh'; S.kwh = Math.round(S.kwh_BT + S.kwh_CD + S.kwh_TD) || S.kwh; }
  if (['tien', 'kwh', 'kwh_BT', 'kwh_CD', 'kwh_TD', 'kieu'].includes(k)) S.hd_thang = [];      // nhập tay thì thôi dùng hóa đơn đã đọc
  if (k === 'pct_cd') S.pct_td = Math.min(S.pct_td, 100 - S.pct_cd);
  if (k === 'pct_td') S.pct_cd = Math.min(S.pct_cd, 100 - S.pct_td);
  if (k === 'pha' || k === 'he') S.inv_tay = false;
  if (k === 'bess') S.bess_tay = false;
}
export const moTab = t => document.querySelector(`[data-tab=${t}]`).click();
