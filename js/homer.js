// Tab 6: dữ liệu HOMER Pro.
// Đủ phụ tải, vị trí và công suất tối đa thì một nút tải về file dự án .homer. Nhân viên chạy HOMER, xuất kết quả rồi thả
// vào trang (hoặc lưu vào một thư mục để trang tự nhận, Chrome và Edge); trang tính số liệu cho báo cáo khách hàng ở tab 7.
import { $, S, KQ, esc, so, gon, tien, the, goi, guiFile, yeuCau, tamPin, canhBao, baoLoi, luu, moTab, TRINH_DUYET, CONG_KHAI, khiCoKetQua, luuVeMay, soNguyen, doi as doiTinh } from './chung.js';
import { TAI } from './tai-homer.js';
import { BAO_GIA, dsInv, invDangChon } from './bao-gia.js';
import { dungHetMai } from './mai.js';
import { daiCo, khaiBao, mayCuaCo, mayThat, lay, kt, giaLuoi, veTep, taoTep, tenTep, xuatDuoc, khoiTao as khoiTaoTep } from './homer-file.js';

export let BC = null;              // số liệu báo cáo tính từ kết quả HOMER
const MAC_DINH = { gio: null, toi_uu: null, chon: 0, von_nguon: 'bao_gia', von_tay: 0, ty_gia: 25400, suy_giam: 0.5, tang_gia: 0, co2: 0.681, kwp_tay: null, xuat_luc: 0, nam_tai: null, da_doc: {}, inv_truoc: null, max_truoc: 0, chuoi_truoc: null, pin_truoc: 0 };
const H = () => (S.homer = { ...MAC_DINH, ...(S.homer || {}) });
const TEN_TAI = 'phu_tai_8760.csv';                   // tên hiện trong HOMER; tải nằm sẵn trong file .homer
const CO_THU_MUC = 'showDirectoryPicker' in window;
let D = null;                                         // số khai cho HOMER, vẽ lần gần nhất
let thuMuc = null, quyen = false, hen = null, dangDoc = false, luot = 0;

// ---------- Điều kiện ----------
export const maiDung = () => S.ds_mai.filter(m => m.dung !== false);
/** Sức chứa của một mái: phần được phép đặt tấm, có thể lớn hơn số tấm đang xếp vừa đủ công suất. */
export const kwpMotMai = m => m.kwp_max ?? m.kwp ?? 0;
export const kwpMai = () => maiDung().reduce((a, m) => a + kwpMotMai(m), 0);
export const kwpToiDa = () => H().kwp_tay > 0 ? H().kwp_tay : kwpMai();
const dieuKien = () => [
  ['Dữ liệu phụ tải 8760 giờ', TAI ? `${so(TAI.nam)} kWh/năm, đỉnh ${gon(TAI.dinh)} kW` : '', 'dien', 'Nhập ở tab 1'],
  ['Vị trí lắp đặt pin', S.toa_do ? `${S.toa_do.vi.toFixed(5)}, ${S.toa_do.kinh.toFixed(5)}${maiDung().length ? `, ${maiDung().length} mặt mái` : ''}` : '', 'mai', 'Tìm vị trí ở tab 3'],
  ['Công suất tối đa có thể lắp', kwpToiDa() > 0 ? `${gon(kwpToiDa())} kWp${H().kwp_tay > 0 ? ' (nhập tay)' : ` (${so(maiDung().reduce((a, m) => a + (m.tam_max ?? m.tam), 0))} tấm trên mái)`}` : '', 'mai', 'Vẽ mái ở tab 3'],
];
export const duDieuKien = () => dieuKien().every(d => d[1]);

function veDieuKien() {
  $('hm-dk').innerHTML = dieuKien().map(([ten, gt, tab, goi_y]) => `<li class="${gt ? 'dat' : 'chua'}"><span>${gt ? '✓' : '✗'}</span><b>${esc(ten)}</b>${gt ? esc(gt) : `<button class="nut nho-nut" data-mo="${tab}">${esc(goi_y)}</button>`}</li>`).join('');
  D = duDieuKien() ? khaiBao(maiDung()) : null;
  veTep(D);
  $('hm-kwp-tay').placeholder = D && !(H().kwp_tay > 0) ? gon(D.max) : '';
  $('hm-kwp-tay').value = H().kwp_tay ?? '';
  $('hm-nhap').innerHTML = duDieuKien() ? bangNhap().map(([a, b]) => b == null ? `<tr><th colspan="2">${esc(a)}</th></tr>` : `<tr><td style="width:40%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('') : '';
  $('hm-nhap-o').hidden = !duDieuKien();
  veSoSanh();
}

// ---------- Xuất file .homer ----------
function bangNhap() {
  const p = tamPin(), inv = invDangChon();
  const chiPhi = (k, dv) => `vốn ${so(lay(D, k + '_von'))} đ/${dv}; thay thế ${so(lay(D, k + '_thay'))} đ/${dv}; O&M ${so(lay(D, k + '_om'))} đ/${dv}/năm; tuổi thọ ${gon(lay(D, k + '_tuoi'))} năm`;
  const gl = giaLuoi();
  return [
    ['Dự án', null],
    ['Vị trí (Latitude, Longitude)', `${S.toa_do.vi.toFixed(6)}, ${S.toa_do.kinh.toFixed(6)}`],
    ['Đơn vị tiền tệ', 'VND'],
    ['Thời gian dự án', `${gon(kt('vd'))} năm, lãi suất chiết khấu ${gon(kt('lai'))}%, lạm phát ${gon(kt('lp'))}%`],
    ['Phụ tải (Electric Load)', null],
    ['Dữ liệu tải', `8760 giá trị kW có sẵn trong file, năm ${TAI.lich.nam}`],
    ['Điện năng cả năm / công suất đỉnh', `${so(TAI.nam)} kWh / ${gon(TAI.dinh)} kW`],
    ['Tấm pin (PV)', null],
    ...(D ? [['Search Space PV (kW)', `${daiCo(D.co_pv)} (0 là chỉ dùng điện lưới)`]] : []),
    ['Tấm pin dùng', `${p.ten}, ${gon(p.w)} Wp${p.hieu_suat ? `, hiệu suất ${gon(p.hieu_suat)}%` : ''}`],
    ...maiDung().map(m => [`Mái "${m.ten}"`, `nghiêng ${gon(m.kieu === 'bang' ? m.nghieng_tam : m.nghieng)}°, azimuth ${so(m.homer)}°, tối đa ${so(m.tam_max ?? m.tam)} tấm = ${gon(kwpMotMai(m))} kWp`]),
    ...(D ? [
      ['Góc nghiêng, azimuth trong file .homer', `${gon(D.nghieng)}°, ${D.huong == null ? 'mặc định' : gon(D.huong) + '°'}${D.mai.length > 1 ? ' (trung bình các mặt mái theo kWp)' : ''}`],
      ['Chi phí PV (chưa gồm inverter)', chiPhi('pv', 'kW')],
      ['Derating factor', `${gon(D.derating)}% (đã gồm tổn thất nhiệt: tắt Consider temperature effects)`],
      [D.theo_ty ? 'Inverter (khai trong thành phần PV)' : D.b ? 'Biến tần hybrid (Converter)' : 'Biến tần (Converter)', null],
      ['Công suất inverter đang chọn', D.kw ? `${gon(D.kw)} kW (${inv.map(x => `${x.sl} × ${x.v.ten}`).join('; ')})` : 'Chưa chọn ở tab 4'],
      D.theo_ty ? ['Các tỷ số DC/AC HOMER thử', daiCo(D.co_ty)] : ['Search Space Converter (kW)', daiCo(D.co_inv)],
      ['Tỷ số DC/AC trên web', so(D.tk.ty_le, 2)],
      ['Hiệu suất, chi phí inverter', `${gon(D.hs)}%; ${chiPhi('inv', 'kW')}`],
      ...(D.b ? [['Pin lưu trữ', null], ['Loại pin', `${D.b.ten} (${gon(D.b.kwh)} kWh/bộ, DoD ${gon(D.pin_dod)}%)`], ['Search Space Storage (số bộ)', daiCo(D.co_pin)], ['Chi phí pin', chiPhi('pin', 'bộ')]] : []),
    ] : [['Chi phí', 'Chưa có báo giá ở tab 4']]),
    ['Lưới điện (Grid)', null],
    ['Giá mua điện', gl.length ? gl.map(([t, v]) => `${t}: ${so(v)} đ/kWh`).join('; ') + ' (đã gồm VAT' + (gl.length > 1 ? ', nhập bằng Rate Schedule theo khung giờ)' : ')') : ''],
    ['Giá bán điện dư (Sellback)', S.gia_ban ? `${so(S.gia_ban)} đ/kWh` : '0 (không bán)'],
  ];
}
const baoTep = chu => { $('th-hm-ghi').textContent = chu; };
async function xuat() {
  if (!duDieuKien() || !xuatDuoc()) return;
  try {
    const tep = await taoTep(TEN_TAI, baoTep), ten = tenTep();
    luuVeMay(ten, tep.blob);
    H().xuat_luc = Date.now();
    H().nam_tai = TAI.lich.nam;
    luu();
    baoLoi('');
    baoTep(`Đã tải về ${ten}. ${tep.ghi} Trong HOMER Pro bấm File > Open, chọn file này rồi bấm Calculate.`);
    trangThai('Chạy HOMER xong thì thả file kết quả vào ô dưới.');
  } catch (e) { baoTep(''); baoLoi('Chưa tạo được file .homer: ' + e.message); }
}

// ---------- Thư mục kết quả: trang chỉ đọc, nhớ giữa các lần mở trang (IndexedDB) ----------
const kho = () => new Promise((ok, loi) => { const r = indexedDB.open('cong-cu-homer', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error); });
async function khoDat(v) { const d = await kho(); d.transaction('k', 'readwrite').objectStore('k').put(v, 'thu_muc'); }
async function khoLay() { const d = await kho(); return new Promise(ok => { const r = d.transaction('k').objectStore('k').get('thu_muc'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); }

async function chonThuMuc() {
  if (thuMuc && !quyen) {                          // đã nhớ thư mục, chỉ cần cho phép lại
    quyen = (await thuMuc.requestPermission({ mode: 'read' })) === 'granted';
  } else {
    try { thuMuc = await window.showDirectoryPicker({ id: 'homer', mode: 'read' }); } catch { return; }
    quyen = true;
    khoDat(thuMuc).catch(() => {});
  }
  veThuMuc();
  theoDoi();
}
function veThuMuc() {
  if (!CO_THU_MUC) {
    $('hm-thu-muc').hidden = true;
    $('hm-thu-muc-ghi').textContent = '';
    return;
  }
  $('hm-thu-muc').textContent = !thuMuc ? 'Tự nhận kết quả từ một thư mục' : quyen ? 'Đổi thư mục khác' : `Cho phép lại thư mục "${thuMuc.name}"`;
  $('hm-thu-muc-ghi').textContent = thuMuc && quyen ? `Đang theo dõi thư mục "${thuMuc.name}": file kết quả HOMER lưu vào đây được nhận tự động.` : 'Không bắt buộc: chọn thư mục bạn lưu kết quả HOMER, trang sẽ tự nhận file mới trong đó.';
}

async function quet() {
  if (!thuMuc || !quyen || dangDoc || document.hidden) return;
  dangDoc = true;
  try {
    const moi = [];
    for await (const [ten, h] of thuMuc.entries()) {
      if (h.kind !== 'file' || !(/\.(csv|xlsx)$/i.test(ten) || LA_BAO_CAO.test(ten)) || /^~\$|phu_tai_8760|tai_homer_8760/i.test(ten)) continue;
      const f = await h.getFile();
      if (f.lastModified <= (H().xuat_luc || 0) - 60000 || H().da_doc[ten] === f.lastModified) continue;
      moi.push(f);
    }
    for (const f of moi.sort((a, b) => a.lastModified - b.lastModified)) await nhanFile(f, true);
  } catch (e) {
    if (e.name === 'NotAllowedError') { quyen = false; veThuMuc(); }
  } finally { dangDoc = false; }
}
function theoDoi() {
  clearInterval(hen);
  if (thuMuc && quyen) { hen = setInterval(quet, 3000); quet(); }
}

// ---------- Nhận kết quả ----------
const LA_BAO_CAO = /\.(pdf|docx|html?|rtf)$/i, MB = 1024 * 1024;
function trangThai(chu) { $('hm-trang-thai').textContent = chu; }
const tranDcAc = () => String(S.bt_dcac || 1.3);       // DC/AC tối đa ở tab 5, để không đề xuất phương án vượt mức
async function nhanFile(f, tuDong = false) {
  let la_bang = false;
  trangThai(`Đang đọc ${f.name}${f.size > 30 * MB ? ` (${so(f.size / MB)} MB, có thể mất chừng nửa phút)` : ''}...`);
  try {
    if (CONG_KHAI && !TRINH_DUYET && f.size > 40 * MB) throw new Error('File lớn hơn 40 MB. Báo cáo PDF của HOMER rất nặng, hãy chọn DOCX, HTML hoặc RTF; số liệu giống hệt.');
    const kq = await guiFile('homer/doc', f, tranDcAc());
    let ghi = 'Time Series';
    if (kq.loai === 'gio') H().gio = kq;
    else { ghi = kq.bao_cao ? await nhanBaoCao(kq) : nhanBang(kq); la_bang = true; }
    baoLoi('');
    trangThai(`${tuDong ? 'Đã tự nhận' : 'Đã đọc'} ${f.name} (${ghi}).`);
  } catch (e) {
    trangThai('');
    if (!(tuDong && LA_BAO_CAO.test(f.name))) baoLoi(`${f.name}: ${e.message}`);      // thư mục theo dõi có thể chứa tài liệu khác
  }
  if (tuDong) H().da_doc[f.name] = f.lastModified;
  luu();
  veDaNhan();
  apDung(la_bang);
  tinhBaoCao();
}

/** Cùng một hệ trong hai file kết quả: báo cáo HOMER làm tròn kW và tiền còn ba chữ số nên so với sai số nhỏ. */
const cungHe = (a, b) => (a.pv_kw > 0 ? gan(a.pv_kw, b.pv_kw) : !b.pv_kw) && (a.pin || 0) === (b.pin || 0) && (!a.bo_doi_dien || !b.bo_doi_dien || Math.abs(a.bo_doi_dien / b.bo_doi_dien - 1) < 0.012) && gan(a.npc, b.npc);
/** Số chỉ báo cáo mới có: điện mua từng tháng, từng khung giờ, hoàn vốn và IRR do HOMER tính. */
function themTuBaoCao(x, r) { for (const k of ['mua_thang', 'ban_thang', 'mua_khung', 'homer', 'du', 'tai']) if (r[k] != null) x[k] = r[k]; for (const k of ['mua', 'ban', 'pv_sx', 'ren']) x[k] ??= r[k]; }
/** Báo cáo ghi kW ba chữ số (506 thay cho 506,23): lấy lại đúng cỡ đã khai trong file .homer nếu có cỡ khớp. */
function lamDung(x) {
  if (!D || !x.pv_kw) return;
  const gn = (ds, v) => (ds || []).filter(c => c > 0).reduce((a, c) => a == null || Math.abs(c - v) < Math.abs(a - v) ? c : a, null);
  const ty = x.bo_doi_dien ? x.pv_kw / x.bo_doi_dien : null, pv = gn(D.co_pv, x.pv_kw);
  if (gan(pv, x.pv_kw)) x.pv_kw = pv;
  const t = ty && D.theo_ty ? gn(D.co_ty, ty) : null;
  if (t && Math.abs(t / ty - 1) < 0.012) x.bo_doi_dien = Math.round(x.pv_kw / t * 100) / 100;
  const c = x.bo_doi_dien && !D.theo_ty ? gn(D.co_inv, x.bo_doi_dien) : null;
  if (c && gan(c, x.bo_doi_dien)) x.bo_doi_dien = c;
}
/** Bảng Optimization Results: thay kết quả cũ, giữ số liệu của các báo cáo đã nhận nếu là cùng một hệ. */
function nhanBang(kq) {
  const cu = H().toi_uu;
  if (cu) for (const r of cu.ds) if (r.mua_thang) { const x = kq.ds.find(x => cungHe(x, r)); if (x) themTuBaoCao(x, r); }
  H().toi_uu = kq; H().chon = kq.chon ?? 0;
  return 'bảng kết quả tối ưu';
}
/** Báo cáo HOMER (PDF, DOCX, HTML, RTF) chỉ có một hệ: chọn đúng hệ đó trong bảng đã nhận, hoặc gộp với các báo cáo trước. */
async function nhanBaoCao(kq) {
  const cu = H().toi_uu, x = kq.ds[0], goc = kq.ds[1], ten = `báo cáo HOMER dạng ${kq.dang}`;
  if (x.pin == null && x.pin_kwh > 0 && D?.b?.kwh) x.pin = Math.max(1, Math.round(x.pin_kwh / D.b.kwh));      // Client Proposal ghi pin theo kWh
  lamDung(x);
  const i = cu ? cu.ds.findIndex(r => cungHe(r, x)) : -1;
  if (i >= 0) {
    themTuBaoCao(cu.ds[i], x);
    H().chon = i;
    if (!cu.file.includes(kq.file)) cu.file += `, ${kq.file}`;
    return `${ten}, trùng với ${tenPA(cu.ds[i])} đã nhận`;
  }
  const g = cu?.bao_cao ? cu.ds[cu.goc] : null;
  if (g && goc && cu.tien_te === kq.tien_te && gan(g.npc, goc.npc)) {           // cùng công trình: thêm một phương án để so
    const r = await goi('homer/gop', { ds: [...cu.ds, x], tran: tranDcAc() });
    H().toi_uu = { ...cu, ...r, theo_ty: cu.theo_ty && kq.theo_ty, file: `${cu.file}, ${kq.file}`, canh_bao: [...new Set([...cu.canh_bao, ...kq.canh_bao])] };
    H().chon = r.chon ?? 0;
    return `${ten}, thêm vào so sánh`;
  }
  H().toi_uu = kq; H().chon = kq.chon ?? 0;
  return cu ? `${ten}, thay kết quả cũ vì là công trình hoặc giá điện khác` : ten;
}

function veDaNhan() {
  const h = H(), g = h.gio, t = h.toi_uu;
  const dong = [];
  if (g) dong.push(`<tr><td>Time Series</td><td>${esc(g.file)}</td><td>${Object.entries(g.cot).map(([k, v]) => `${esc({ tai: 'Tải', pv: 'Điện mặt trời', mua: 'Mua lưới', ban: 'Bán lưới', xa: 'Pin xả', nap: 'Pin nạp', soc: 'Mức pin', du: 'Điện thừa', thieu: 'Thiếu điện' }[k] || k)}: ${esc(v)}`).join('<br>')}</td></tr>`);
  if (t) dong.push(`<tr><td>${t.bao_cao ? 'Báo cáo HOMER' : 'Bảng tối ưu'}</td><td>${esc(t.file)}</td><td>${t.ds.length} phương án, đơn vị tiền ${esc(t.tien_te)}</td></tr>`);
  $('hm-da-nhan').innerHTML = dong.length ? `<div class="cuon"><table class="bang"><tr><th>Loại</th><th>File</th><th>Cột đã nhận</th></tr>${dong.join('')}</table></div>${[...(g?.canh_bao || []), ...(t?.canh_bao || [])].length ? canhBao([...(g?.canh_bao || []), ...(t?.canh_bao || [])]) : ''}`
    + (t ? `<label>Phương án dùng cho báo cáo<select id="hm-chon">${hangHien(t).map(([x, i]) => `<option value="${i}"${i === h.chon ? ' selected' : ''}>${i === (t.tot ?? 0) ? 'NPC thấp nhất: ' : ''}${tenPA(x)}${x.npc != null ? `, NPC ${tienHm(x.npc)}` : ''}</option>`).join('')}</select></label>` : '')
    : '';
  $('hm-tham-so').hidden = !g && !t;
  $('hm-von-nguon').value = h.von_nguon;
  $('hm-von-tay-o').hidden = h.von_nguon !== 'tay';
  $('hm-von-tay').value = so(h.von_tay);
  $('hm-ty-gia-o').hidden = !(t && h.von_nguon === 'homer' && !/vnd|đ|₫/i.test(t.tien_te));
  $('hm-ty-gia').value = so(h.ty_gia);
  $('hm-suy-giam').value = h.suy_giam;
  $('hm-tang-gia').value = h.tang_gia;
  $('hm-co2').value = h.co2;
}

// ---------- So sánh các phương án HOMER ----------
const laVnd = () => /vnd|đ|₫/i.test(H().toi_uu?.tien_te || '');
/** Tiền trong bảng HOMER: đồng thì viết gọn theo triệu, tỷ; tiền khác giữ đơn vị của file. */
function tienHm(x) {
  if (x == null) return '';
  if (!laVnd()) return `${so(x)} ${esc(H().toi_uu.tien_te)}`;
  return Math.abs(x) >= 1e9 ? so(x / 1e9, 2) + ' tỷ đ' : Math.abs(x) >= 1e6 ? so(x / 1e6, 1) + ' triệu đ' : tien(x);
}
/** Tên một phương án theo thiết bị HOMER chọn. */
function tenPA(x) {
  const pin = x.pin ? `${so(x.pin)} bộ pin lưu trữ` : '';
  if (!x.pv_kw) return pin ? `Điện lưới và ${pin}, không lắp PV` : 'Chỉ dùng điện lưới';
  return `PV ${gon(x.pv_kw)} kWp${x.bo_doi_dien ? `, inverter ${gon(x.bo_doi_dien)} kW` : ''}${pin ? `, ${pin}` : ''}`;
}
const gan = (a, b) => b > 0 && Math.abs((a || 0) / b - 1) < 0.005;
/** Phương án trùng với hệ đang thiết kế trên web: cùng PV, inverter và số bộ pin. */
const laWeb = x => !!D && gan(x.pv_kw, D.web) && gan(x.bo_doi_dien, D.kw) && (x.pin || 0) === (D.b ? S.bess_sl : 0);

/** Bảng khai inverter theo tỷ số DC/AC: thiết bị thật gần nhất cho một phương án. */
function thietBi(x) {
  const m = H().toi_uu?.theo_ty ? mayThat(D, x.pv_kw, x.bo_doi_dien) : null, v = m && dsInv().find(v => v.ma === m.ma);
  return v ? `<small class="thiet-bi">Thiết bị gần nhất: ${so(m.sl)} × ${esc(v.ten)}, ${gon(m.kw)} kW, DC/AC ${so(x.pv_kw / m.kw, 2)}</small>` : '';
}

/** Các dòng đáng xem: phương án tốt nhất ở từng mức PV (DC lớn hơn AC, DC/AC không vượt mức ở tab 5) và các phương án được đánh dấu. Xếp theo công suất PV. */
function hangHien(t) {
  const ds = t.ds, xep = ds.map((x, i) => [x, i]).sort((a, b) => (a[0].npc ?? 1e99) - (b[0].npc ?? 1e99));
  if (ds.length <= 12) return xep;
  const muc = new Map();
  for (const [x, i] of xep) { const k = x.pv_kw || 0; if (k && !muc.has(k) && !x.vuot && !x.nguoc) muc.set(k, i); }
  const giu = new Set([t.goc, t.tot, t.chon, t.nhanh, t.nhieu, H().chon, ds.findIndex(laWeb), ...muc.values()]);
  return xep.filter(([, i]) => giu.has(i)).sort((a, b) => (a[0].pv_kw || 0) - (b[0].pv_kw || 0));
}

function veSoSanh() {
  const h = H(), t = h.toi_uu;
  $('hm-so-sanh').hidden = !t;
  if (!t) return;
  if (t.tot_homer === undefined) { $('hm-so-sanh').innerHTML = canhBao(['Bảng kết quả này được đọc bằng bản cũ của trang. Hãy thả lại file Optimization Results để xem phần so sánh.']); return; }
  const ds = t.ds, g = ds[t.goc], tot = ds[t.tot], chon = ds[t.chon], nam = gon(kt('vd')), i_web = ds.findIndex(laWeb), web = ds[i_web];
  const xep = ds.map((x, i) => [x, i]).sort((a, b) => (a[0].npc ?? 1e99) - (b[0].npc ?? 1e99));
  const nhan = i => [[t.tot, 'NPC thấp nhất', 'da_gui'], [t.nhanh, 'Hoàn vốn nhanh nhất', 'dang_lam'], [t.nhieu, 'Giảm chi phí mỗi năm nhiều nhất', 'dang_lam'], [i_web, 'Đang thiết kế trên web', 'moi'], [ds[i].vuot ? i : -1, `DC/AC vượt ${gon(t.tran)}`, 'moi'], [ds[i].nguoc ? i : -1, 'DC không lớn hơn AC', 'moi']]
    .filter(([k]) => k === i).map(([, chu, lop]) => ` <span class="nhan-tt ${lop}">${chu}</span>`).join('');
  const dong = ([x, i]) => `<tr${i === h.chon ? ' class="giam"' : ''}><td><b>${tenPA(x)}</b>${thietBi(x)}${nhan(i)}${i === h.chon ? '<div style="margin-top:6px"><em>Đang dùng</em></div>' : x.pv_kw && !x.nguoc ? `<div style="margin-top:6px"><button class="nut nho-nut" data-pa="${i}">Dùng</button></div>` : ''}</td><td class="so">${x.dc_ac ? so(x.dc_ac, 2) : ''}</td><td class="so">${tienHm(x.von)}</td><td class="so">${tienHm(x.van_hanh)}</td><td class="so">${tienHm(x.npc)}</td><td class="so">${x.coe != null ? (laVnd() ? so(x.coe) : gon(x.coe)) : ''}</td>`
    + `<td class="so">${i === t.goc ? 'Mốc so sánh' : tienHm(x.tk_nam)}</td><td class="so">${tienHm(x.tk_doi)}</td><td class="so">${x.hoan_von != null ? so(x.hoan_von, 1) + ' năm' : ''}</td></tr>`;
  const dau = '<tr><th>Phương án</th><th class="so">DC/AC</th><th class="so">Vốn đầu tư</th><th class="so">Chi phí mỗi năm</th><th class="so">NPC</th><th class="so">COE (mỗi kWh)</th>' + `<th class="so">Giảm chi phí mỗi năm</th><th class="so">Tiết kiệm trong ${nam} năm</th><th class="so">Hoàn vốn ước tính</th></tr>`;
  const ngan = ds.length <= 12, tren = hangHien(t), cat = 300, so_pv = new Set(ds.filter(x => x.pv_kw).map(x => x.pv_kw)).size;
  const cau = [];
  if (tot && !tot.pv_kw && chon?.pv_kw) cau.push(['vang', `HOMER cho thấy ${tenPA(tot).toLowerCase()} có NPC thấp nhất (${tienHm(tot.npc)}). Phương án có PV tốt nhất là ${tenPA(chon)}, NPC ${tienHm(chon.npc)}, đắt hơn ${tienHm(chon.npc - tot.npc)} trong ${nam} năm. Hãy xem lại đơn giá ở tab 4, giá điện và lãi suất trước khi tư vấn cho khách.`]);
  else if (tot?.pv_kw) cau.push(['la', `Đề xuất theo HOMER: ${tenPA(tot)}${tot.dc_ac ? `, DC/AC ${so(tot.dc_ac, 2)}` : ''}. NPC thấp nhất, ${tienHm(tot.npc)}${tot.tk_doi != null ? `, tiết kiệm ${tienHm(tot.tk_doi)} trong ${nam} năm so với chỉ dùng điện lưới` : ''}${tot.hoan_von != null ? `, hoàn vốn sau khoảng ${so(tot.hoan_von, 1)} năm` : ''}.`]);
  if (t.tot_homer !== t.tot && ds[t.tot_homer]) cau.push(['vang', `Dòng đầu bảng HOMER là ${tenPA(ds[t.tot_homer])}, NPC ${tienHm(ds[t.tot_homer].npc)}, nhưng DC/AC ${so(ds[t.tot_homer].dc_ac, 2)} ${ds[t.tot_homer].nguoc ? 'không lớn hơn 1' : `vượt mức ${gon(t.tran)} ở tab 5`} nên không được đề xuất. HOMER không biết giới hạn này.${ds[t.tot_homer].nguoc ? '' : ' Nếu nhà sản xuất inverter cho phép tỷ số cao hơn, hãy sửa mức ở tab 5 rồi thả lại file.'}`]);
  if (so_pv && chon && (chon.vuot || chon.nguoc)) cau.push(['vang', `Không có phương án nào có DC lớn hơn AC và DC/AC không quá ${gon(t.tran)}. Hãy đổi biến tần ở tab 4, xuất lại file rồi chạy HOMER.`]);
  if (web && i_web !== t.chon && web.npc != null && chon?.npc != null) cau.push(['vang', `Hệ đang thiết kế trên web có NPC ${tienHm(web.npc)}, cao hơn ${tienHm(web.npc - chon.npc)} so với phương án có PV tốt nhất.`]);
  const hm = ds[h.chon]?.homer;
  if (hm?.hoan_von != null) cau.push(['xanh', `Theo báo cáo HOMER, ${tenPA(ds[h.chon])} có Simple Payback ${so(hm.hoan_von, 2)} năm${hm.hoan_von_ck != null ? `, Discounted Payback ${so(hm.hoan_von_ck, 2)} năm` : ''}${hm.irr != null ? `, IRR ${so(hm.irr, 1)}%` : ''}.`]);
  if (t.bao_cao) cau.push(['xanh', 'Mỗi báo cáo HOMER chỉ có một phương án và làm tròn tiền còn ba chữ số (trừ NPC). Có thể thả thêm báo cáo của phương án khác để so. Muốn so mọi trường hợp HOMER đã chạy, hãy Export bảng Optimization Results ở chế độ Overall.']);
  if (!g && !t.bao_cao) cau.push(['vang', 'Bảng không có phương án chỉ dùng điện lưới nên chưa tính được phần tiết kiệm. Hãy giữ số 0 trong Search Space của PV và các thành phần khác. Nếu bảng đã đủ 2.000 dòng thì HOMER cắt bớt các dòng có NPC cao, hãy giảm số cỡ rồi chạy lại.']);
  if (!t.bao_cao && D && D.co_pv.length > 2 && so_pv === 1 && ds.length <= 4) cau.push(['vang', 'Bảng này chỉ có phương án tốt nhất của mỗi loại hệ (Categorized). Muốn xem mọi mức PV và inverter, trong HOMER chọn ô Overall ở góc trên bên phải bảng Optimization Results rồi Export lại.']);
  $('hm-so-sanh').innerHTML = `<h3>So sánh các phương án</h3>${cau.map(([lop, chu]) => canhBao([chu], lop)).join('')}${ngan ? '' : `<p class="ghi-chu">HOMER đã so ${so(ds.length)} phương án với ${so(so_pv)} mức PV. Bảng dưới lấy phương án có NPC thấp nhất ở từng mức PV.</p>`}<div class="cuon"><table class="bang bt-pa so-sanh-pa">${dau}${tren.map(dong).join('')}</table></div>`
    + (ngan ? '' : `<details class="chi-tiet"><summary>${ds.length > cat ? `Xem ${so(cat)} phương án có NPC thấp nhất` : `Xem tất cả ${so(ds.length)} phương án`}</summary><div class="cuon"><table class="bang bt-pa so-sanh-pa">${dau}${xep.slice(0, cat).map(dong).join('')}</table></div></details>`)
    + `<p class="ghi-chu">Mọi số lấy từ kết quả HOMER. NPC là tổng chi phí ${nam} năm quy về hiện tại, càng thấp càng tối ưu; COE là chi phí cho mỗi kWh. Chi phí mỗi năm là Operating cost của HOMER, gồm tiền điện lưới, O&amp;M và tiền thay thiết bị chia đều các năm. Hoàn vốn ước tính = vốn tăng thêm ÷ phần chi phí giảm mỗi năm; vì chi phí này đã gồm tiền thay pin, inverter nên số năm dài hơn Simple Payback ở thẻ Summary của HOMER (lấy theo dòng tiền thật từng năm) và khác số ở tab 7 (tính lại theo biểu giá EVN, chưa trừ bảo trì). Mỗi hệ HOMER chạy hai kiểu điều khiển LF và CC, bảng giữ kiểu có NPC thấp hơn.${t.theo_ty ? ' Inverter = PV ÷ tỷ số DC/AC, nên số kW có thể lẻ; dòng "Thiết bị gần nhất" là máy thật trong danh mục, giá trong HOMER tính theo đơn giá mỗi kW nên chênh đôi chút với báo giá tab 4.' : ''}</p>`;
}
/** Đổi phương án dùng cho báo cáo: số tấm, inverter và số bộ pin trên web đi theo. */
function chonPA(i) { H().chon = i; luu(); veDaNhan(); apDung(true); veSoSanh(); tinhBaoCao(); }

export const phuongAn = () => H().toi_uu?.ds?.[H().chon] || null;
export function vonDauTu() {
  const h = H(), p = phuongAn();
  if (h.von_nguon === 'tay') return h.von_tay || 0;
  if (h.von_nguon === 'homer' && p?.von) return p.von * (/vnd|đ|₫/i.test(h.toi_uu.tien_te) ? 1 : h.ty_gia);
  return BAO_GIA.tong || 0;
}

export async function tinhBaoCao() {
  const h = H(), toi = ++luot;
  if (!h.gio && !h.toi_uu) { BC = null; veSo(); document.dispatchEvent(new Event('homer-xong')); return; }
  if (!h.gio && !TAI?.tai) return; // vừa mở trang, tải 8760 giờ chưa xong: sự kiện tai-xong sẽ gọi lại
  try {
    const r = await goi('homer/bao-cao', { ...yeuCau(), homer: { gio: h.gio, toi_uu: phuongAn() }, tai: TAI?.tai || null, nam: TAI?.lich?.nam ?? h.nam_tai ?? h.gio?.nam ?? 2007,
      von: vonDauTu(), kwp_toi_da: kwpToiDa(), co2: h.co2, suy_giam: h.suy_giam, tang_gia: h.tang_gia, gia_ban: S.gia_ban });
    if (toi !== luot) return;
    BC = r.trong ? null : r;
  } catch (e) { if (toi === luot) { BC = null; baoLoi('Báo cáo HOMER: ' + e.message); } }
  veSo();
  document.dispatchEvent(new Event('homer-xong'));
}

function veSo() {
  if (!BC) { $('hm-so').innerHTML = $('hm-canh-bao').innerHTML = ''; return; }
  const t = BC.tien, n = BC.nam;
  $('hm-so').innerHTML = the([['Điện mặt trời cả năm', so(n.pv) + ' kWh'], ['Đáp ứng nhu cầu điện', so(n.dap_ung_pct) + '%'], ['Tiền điện mỗi năm: trước / sau', `${tien(t.truoc)} / ${tien(t.sau)}`],
    ['Lợi ích năm đầu', tien(t.loi_nam), 'noi'], ['Vốn đầu tư', t.von ? tien(t.von) : 'Chưa có'], ['Hoàn vốn', t.hoan_von ? so(t.hoan_von, 1) + ' năm' : 'Không xác định', 'noi']]);
  const pa = phuongAn(), tH = tamHomer();
  $('hm-canh-bao').innerHTML = (tH ? `<div class="hop la"><p>Công suất lắp đặt chính thức theo HOMER: <b>${gon(pa.pv_kw)} kWp</b>, tức ${so(tH)} tấm ${gon(tamPin().w)} Wp${pinHomer() ? `, và <b>${so(pinHomer())} bộ pin lưu trữ</b>` : ''}. Số tấm ở tab 2, báo giá ở tab 4 và chia chuỗi ở tab 5 đã tự đổi theo. Mái ở tab 3 giữ nguyên cách xếp; bấm "Xếp lại mọi mái" ở đó nếu muốn bản vẽ chỉ còn đúng số tấm này.${invGhi(pa)}${S.he === 'hybrid' && !pa.pin ? ' Phương án này không có pin lưu trữ; nếu dùng nó, hãy đổi sang hệ hòa lưới ở tab 2.' : ''}</p></div>`
    : canhBao(['Chưa có bảng Optimization Results hoặc báo cáo HOMER nên chưa biết công suất HOMER chọn. Hãy xuất một trong hai từ HOMER rồi thả vào ô nhận kết quả; trong lúc chờ, báo cáo dùng tạm số tấm ở tab 2.'])) + canhBao(BC.canh_bao);
}

/** Câu báo inverter ở tab 4 có khớp Converter của phương án HOMER không. */
function invGhi(pa) {
  if (!pa.bo_doi_dien) return '';
  const inv = invDangChon(), kw = inv.reduce((a, x) => a + x.v.kw * x.sl, 0);
  if (H().toi_uu.theo_ty && !gan(kw, pa.bo_doi_dien)) return ` HOMER chọn tỷ số DC/AC ${so(pa.pv_kw / pa.bo_doi_dien, 2)}, tức inverter ${gon(pa.bo_doi_dien)} kW. Inverter ở tab 4 đang là ${esc(inv.map(x => `${x.sl} × ${x.v.ten}`).join(', ') || 'chưa chọn')}, ${gon(kw)} kW${kw ? `, DC/AC ${so(pa.pv_kw / kw, 2)}` : ''}.`;
  return gan(kw, pa.bo_doi_dien) ? ` Inverter ở tab 4 đang là ${esc(inv.map(x => `${x.sl} × ${x.v.ten}`).join(', '))}, ${gon(kw)} kW, tỷ số DC/AC ${so(pa.pv_kw / kw, 2)} đúng như HOMER.`
    : ` HOMER chọn Converter ${gon(pa.bo_doi_dien)} kW (DC/AC ${so(pa.pv_kw / pa.bo_doi_dien, 2)}), khác ${gon(kw)} kW ở tab 4. Hãy chọn lại inverter ở tab 4, hoặc bấm Dùng ở phương án khác.`;
}
/** Số tấm theo công suất PV của phương án HOMER (null nếu chưa có bảng tối ưu). */
export function tamHomer() {
  const pa = phuongAn(), w = tamPin().w;
  return pa?.pv_kw > 0 && w ? Math.max(1, Math.round(pa.pv_kw * 1000 / w)) : null;
}
/** Số bộ pin HOMER chọn (null nếu hệ không có pin hoặc cột trong bảng không phải số bộ). */
function pinHomer() {
  const n = phuongAn()?.pin;
  return S.he === 'hybrid' && n > 0 && Number.isInteger(n) ? n : null;
}
/** Công suất lắp đặt là kết quả của HOMER: đặt số tấm và số bộ pin theo phương án đã chọn.
 *  ca_inv: vừa chọn phương án thì đổi cả inverter ở tab 4 để DC/AC trên web bằng HOMER; các lần tính lại sau giữ inverter người dùng sửa. */
function apDung(ca_inv = false) {
  const t = tamHomer(), n = pinHomer(), kw = phuongAn()?.bo_doi_dien, cu = invDangChon();
  const doi_tam = t && S.so_tam !== t, doi_pin = t && n && (S.bess_sl !== n || !S.bess_tay);
  const may = ca_inv && t && kw && !gan(cu.reduce((a, x) => a + x.v.kw * x.sl, 0), kw) ? (!D ? [] : H().toi_uu.theo_ty ? [mayThat(D, phuongAn().pv_kw, kw)].filter(Boolean) : mayCuaCo(D, kw) || []) : [];
  if (doi_tam || may.length) H().inv_truoc ||= { inv: structuredClone(S.inv), tay: S.inv_tay };      // để lấy lại khi bỏ kết quả HOMER
  if (doi_tam && D && !(H().max_truoc > 0)) { H().max_truoc = D.max; H().chuoi_truoc = D.tk.ds; }      // giữ mức PV và số bộ pin lớn nhất cho lần xuất sau
  if (doi_pin && !(H().pin_truoc > 0)) H().pin_truoc = S.bess_sl;
  if (doi_tam) { S.so_tam = t; if (!kw) S.inv_tay = false; else S.inv_tay = true; }      // giữ inverter theo HOMER, không để tab 4 tự chọn lại
  if (may.length) { S.inv = may.map(m => ({ ma: m.ma, sl: m.sl })); S.inv_tay = true; }
  if (doi_pin) { S.bess_sl = n; S.bess_tay = true; }      // không để tab 2 tự tính lại số bộ
  if (doi_tam || doi_pin || may.length) doiTinh();
}

// ---------- Khởi tạo ----------
export function khoiTao() {
  H();
  const doi = (k, f = Number) => e => { H()[k] = f(e.target.value); luu(); veDaNhan(); tinhBaoCao(); };
  $('hm-dk').addEventListener('click', e => { const b = e.target.closest('[data-mo]'); if (b) moTab(b.dataset.mo); });
  $('hm-kwp-tay').addEventListener('change', e => { H().kwp_tay = e.target.value === '' ? null : Math.max(0, Number(e.target.value)); luu(); veDieuKien(); tinhBaoCao(); });
  $('hm-thu-muc').onclick = chonThuMuc;
  $('hm-xuat').onclick = xuat;
  khoiTaoTep(veDieuKien);
  $('hm-file').addEventListener('change', async e => { for (const f of e.target.files) await nhanFile(f); e.target.value = ''; });
  $('hm-da-nhan').addEventListener('change', e => { if (e.target.id === 'hm-chon') chonPA(Number(e.target.value)); });
  $('hm-so-sanh').addEventListener('click', e => { const b = e.target.closest('[data-pa]'); if (b) chonPA(Number(b.dataset.pa)); });
  $('hm-het-mai').onclick = async () => { $('hm-het-mai').disabled = true; try { await dungHetMai(); } finally { veDieuKien(); } };
  $('hm-von-nguon').addEventListener('change', doi('von_nguon', String));
  $('hm-von-tay').addEventListener('change', doi('von_tay', v => Number(v.replace(/\D/g, '')) || 0));
  $('hm-ty-gia').addEventListener('change', doi('ty_gia', v => soNguyen(v) || MAC_DINH.ty_gia));
  $('hm-suy-giam').addEventListener('change', doi('suy_giam'));
  $('hm-tang-gia').addEventListener('change', doi('tang_gia'));
  $('hm-co2').addEventListener('change', doi('co2'));
  $('hm-xem').onclick = () => moTab('baocao');
  $('hm-bo').onclick = () => { const cu = H().inv_truoc; if (pinHomer()) S.bess_tay = false; if (cu) { S.inv = cu.inv; S.inv_tay = cu.tay; } Object.assign(H(), { gio: null, toi_uu: null, chon: 0, da_doc: {}, inv_truoc: null, max_truoc: 0, chuoi_truoc: null, pin_truoc: 0 }); S.so_tam = null; doiTinh(); trangThai(''); veDaNhan(); tinhBaoCao(); };
  document.addEventListener('tai-xong', () => { veDieuKien(); if (H().gio || H().toi_uu) tinhBaoCao(); });
  document.addEventListener('so-do-xong', veDieuKien);          // tab 5 chia chuỗi xong thì công suất và DC/AC đổi theo
  document.addEventListener('mo-tab', () => { if ($('trang-homer').classList.contains('mo-ra')) veDieuKien(); });
  khiCoKetQua(() => { veDieuKien(); apDung(); if (BC || H().gio || H().toi_uu) tinhBaoCao(); });
  veThuMuc();
  veDaNhan();
  if (CO_THU_MUC) khoLay().then(async d => {
    if (!d) return;
    thuMuc = d;
    quyen = (await d.queryPermission({ mode: 'read' })) === 'granted';
    veThuMuc();
    theoDoi();
  }).catch(() => {});
}
