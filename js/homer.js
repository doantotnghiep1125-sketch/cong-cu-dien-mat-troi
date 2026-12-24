// Tab 6: dữ liệu HOMER Pro.
// Đủ phụ tải, vị trí và công suất tối đa thì một nút tải về file dự án .homer. Nhân viên chạy HOMER, xuất kết quả rồi thả
// vào trang (hoặc lưu vào một thư mục để trang tự nhận, Chrome và Edge); trang tính số liệu cho báo cáo khách hàng ở tab 7.
import { $, S, KQ, esc, so, gon, tien, the, goi, guiFile, yeuCau, tamPin, canhBao, baoLoi, luu, moTab, khiCoKetQua, luuVeMay, soNguyen, doi as doiTinh } from './chung.js';
import { TAI } from './tai-homer.js';
import { BAO_GIA, invDangChon } from './bao-gia.js';
import { daiCo, khaiBao, lay, kt, giaLuoi, veTep, taoTep, tenTep, xuatDuoc, khoiTao as khoiTaoTep } from './homer-file.js';

export let BC = null;              // số liệu báo cáo tính từ kết quả HOMER
const MAC_DINH = { gio: null, toi_uu: null, chon: 0, von_nguon: 'bao_gia', von_tay: 0, ty_gia: 25400, suy_giam: 0.5, tang_gia: 0, co2: 0.681, kwp_tay: null, xuat_luc: 0, nam_tai: null, da_doc: {} };
const H = () => (S.homer = { ...MAC_DINH, ...(S.homer || {}) });
const TEN_TAI = 'phu_tai_8760.csv';                   // tên hiện trong HOMER; tải nằm sẵn trong file .homer
const CO_THU_MUC = 'showDirectoryPicker' in window;
let thuMuc = null, quyen = false, hen = null, dangDoc = false, luot = 0;

// ---------- Điều kiện ----------
export const maiDung = () => S.ds_mai.filter(m => m.dung !== false);
/** Sức chứa của một mái: phần được phép đặt tấm, có thể lớn hơn số tấm đang xếp vừa đủ công suất. */
export const kwpMotMai = m => m.kwp_max ?? m.kwp ?? 0;
export const kwpMai = () => maiDung().reduce((a, m) => a + kwpMotMai(m), 0);
export const kwpToiDa = () => H().kwp_tay > 0 ? H().kwp_tay : kwpMai();
const dieuKien = () => [
  ['Dữ liệu phụ tải 8760 giờ', TAI ? `${so(TAI.nam)} kWh/năm, đỉnh ${gon(TAI.dinh)} kW` : '', 'dien', 'Nhập ở tab 1'],
  ['Vị trí lắp đặt pin', S.toa_do ? `${S.toa_do.vi.toFixed(5)}, ${S.toa_do.kinh.toFixed(5)}${maiDung().length ? `, ${maiDung().length} mặt mái` : ''}` : '', 'mai', 'Tìm vị trí ở tab 4'],
  ['Công suất tối đa có thể lắp', kwpToiDa() > 0 ? `${gon(kwpToiDa())} kWp${H().kwp_tay > 0 ? ' (nhập tay)' : ` (${so(maiDung().reduce((a, m) => a + (m.tam_max ?? m.tam), 0))} tấm trên mái)`}` : '', 'mai', 'Vẽ mái ở tab 4'],
];
export const duDieuKien = () => dieuKien().every(d => d[1]);

function veDieuKien() {
  $('hm-dk').innerHTML = dieuKien().map(([ten, gt, tab, goi_y]) => `<li class="${gt ? 'dat' : 'chua'}"><span>${gt ? '✓' : '✗'}</span><b>${esc(ten)}</b>${gt ? esc(gt) : `<button class="nut nho-nut" data-mo="${tab}">${esc(goi_y)}</button>`}</li>`).join('');
  veTep(duDieuKien() ? khaiBao(kwpToiDa(), maiDung()) : null);
  $('hm-kwp-tay').placeholder = kwpMai() ? gon(kwpMai()) : '';
  $('hm-kwp-tay').value = H().kwp_tay ?? '';
  $('hm-nhap').innerHTML = duDieuKien() ? bangNhap().map(([a, b]) => b == null ? `<tr><th colspan="2">${esc(a)}</th></tr>` : `<tr><td style="width:40%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('') : '';
  $('hm-nhap-o').hidden = !duDieuKien();
}

// ---------- Xuất file .homer ----------
function bangNhap() {
  const p = tamPin(), max = kwpToiDa(), inv = invDangChon(), D = khaiBao(max, maiDung());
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
    ...(D ? [['Search Space PV (kW)', `${daiCo(D.co_pv)} (tối đa ${gon(max)} kWp theo sức chứa mái)`]] : []),
    ['Tấm pin dùng', `${p.ten}, ${gon(p.w)} Wp${p.hieu_suat ? `, hiệu suất ${gon(p.hieu_suat)}%` : ''}`],
    ...maiDung().map(m => [`Mái "${m.ten}"`, `nghiêng ${gon(m.kieu === 'bang' ? m.nghieng_tam : m.nghieng)}°, azimuth ${so(m.homer)}°, tối đa ${so(m.tam_max ?? m.tam)} tấm = ${gon(kwpMotMai(m))} kWp`]),
    ...(D ? [
      ['Góc nghiêng, azimuth trong file .homer', `${gon(D.nghieng)}°, ${D.huong == null ? 'mặc định' : gon(D.huong) + '°'}${D.mai.length > 1 ? ' (trung bình các mặt mái theo kWp)' : ''}`],
      ['Chi phí PV (chưa gồm inverter)', chiPhi('pv', 'kW')],
      ['Derating factor', `${gon(D.derating)}% (đã gồm tổn thất nhiệt: tắt Consider temperature effects)`],
      ['Bộ đổi điện (Converter)', null],
      ['Công suất inverter đang chọn', D.kw ? `${gon(D.kw)} kW (${inv.map(x => `${x.sl} × ${x.v.ten}`).join('; ')})` : 'Chưa chọn ở tab 3'],
      ['Search Space Converter (kW)', daiCo(D.co_inv)],
      ['Hiệu suất, chi phí Converter', `${gon(D.hs)}%; ${chiPhi('inv', 'kW')}`],
      ...(D.b ? [['Pin lưu trữ', null], ['Loại pin', `${D.b.ten} (${gon(D.b.kwh)} kWh/bộ, DoD ${gon(D.pin_dod)}%)`], ['Search Space Storage (số bộ)', daiCo(D.co_pin)], ['Chi phí pin', chiPhi('pin', 'bộ')]] : []),
    ] : [['Chi phí', 'Chưa có báo giá ở tab 3']]),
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
      if (h.kind !== 'file' || !/\.(csv|xlsx)$/i.test(ten) || /phu_tai_8760|tai_homer_8760/i.test(ten)) continue;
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
function trangThai(chu) { $('hm-trang-thai').textContent = chu; }
async function nhanFile(f, tuDong = false) {
  trangThai(`Đang đọc ${f.name}...`);
  try {
    const kq = await guiFile('homer/doc', f);
    if (kq.loai === 'gio') H().gio = kq;
    else { H().toi_uu = kq; H().chon = 0; }
    baoLoi('');
    trangThai(`${tuDong ? 'Đã tự nhận' : 'Đã đọc'} ${f.name} (${kq.loai === 'gio' ? 'Time Series' : 'bảng kết quả tối ưu'}).`);
  } catch (e) {
    trangThai('');
    baoLoi(`${f.name}: ${e.message}`);
  }
  if (tuDong) H().da_doc[f.name] = f.lastModified;
  luu();
  veDaNhan();
  apDung();
  tinhBaoCao();
}

function veDaNhan() {
  const h = H(), g = h.gio, t = h.toi_uu;
  const dong = [];
  if (g) dong.push(`<tr><td>Time Series</td><td>${esc(g.file)}</td><td>${Object.entries(g.cot).map(([k, v]) => `${esc({ tai: 'Tải', pv: 'Điện mặt trời', mua: 'Mua lưới', ban: 'Bán lưới', xa: 'Pin xả', nap: 'Pin nạp', soc: 'Mức pin', du: 'Điện thừa', thieu: 'Thiếu điện' }[k] || k)}: ${esc(v)}`).join('<br>')}</td></tr>`);
  if (t) dong.push(`<tr><td>Bảng tối ưu</td><td>${esc(t.file)}</td><td>${t.ds.length} phương án, đơn vị tiền ${esc(t.tien_te)}</td></tr>`);
  $('hm-da-nhan').innerHTML = dong.length ? `<div class="cuon"><table class="bang"><tr><th>Loại</th><th>File</th><th>Cột đã nhận</th></tr>${dong.join('')}</table></div>${[...(g?.canh_bao || []), ...(t?.canh_bao || [])].length ? canhBao([...(g?.canh_bao || []), ...(t?.canh_bao || [])]) : ''}`
    + (t ? `<label>Phương án dùng cho báo cáo<select id="hm-chon">${t.ds.map((x, i) => `<option value="${i}"${i === h.chon ? ' selected' : ''}>${i === 0 ? 'Tốt nhất: ' : ''}PV ${gon(x.pv_kw ?? 0)} kW${x.pin ? `, pin ${gon(x.pin)}` : ''}${x.bo_doi_dien ? `, converter ${gon(x.bo_doi_dien)} kW` : ''}${x.npc != null ? `, NPC ${so(x.npc)} ${esc(t.tien_te)}` : ''}</option>`).join('')}</select></label>` : '')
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
  $('hm-canh-bao').innerHTML = (tH ? `<div class="hop la"><p>Công suất lắp đặt chính thức theo HOMER: <b>${gon(pa.pv_kw)} kWp</b>, tức ${so(tH)} tấm ${gon(tamPin().w)} Wp${pinHomer() ? `, và <b>${so(pinHomer())} bộ pin lưu trữ</b>` : ''}. Số tấm ở tab 2, báo giá ở tab 3 và chia chuỗi ở tab 5 đã tự đổi theo.${pa.bo_doi_dien ? ` HOMER chọn Converter ${gon(pa.bo_doi_dien)} kW; hãy so với inverter đang chọn ở tab 3.` : ''}${S.he === 'hybrid' && !pa.pin ? ' Phương án này không có pin lưu trữ; nếu dùng nó, hãy đổi sang hệ hòa lưới ở tab 2.' : ''}</p></div>`
    : canhBao(['Chưa có bảng Optimization Results nên chưa biết công suất HOMER chọn. Hãy Export bảng này từ HOMER rồi thả vào ô nhận kết quả; trong lúc chờ, báo cáo dùng tạm số tấm ở tab 2.'])) + canhBao(BC.canh_bao);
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
/** Công suất lắp đặt là kết quả của HOMER: đặt số tấm và số bộ pin theo phương án đã chọn. */
function apDung() {
  const t = tamHomer(), n = pinHomer();
  const doi_tam = t && S.so_tam !== t, doi_pin = t && n && (S.bess_sl !== n || !S.bess_tay);
  if (doi_tam) { S.so_tam = t; S.inv_tay = false; }
  if (doi_pin) { S.bess_sl = n; S.bess_tay = true; }      // không để tab 2 tự tính lại số bộ
  if (doi_tam || doi_pin) doiTinh();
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
  $('hm-da-nhan').addEventListener('change', e => { if (e.target.id === 'hm-chon') { H().chon = Number(e.target.value); luu(); apDung(); tinhBaoCao(); } });
  $('hm-von-nguon').addEventListener('change', doi('von_nguon', String));
  $('hm-von-tay').addEventListener('change', doi('von_tay', v => Number(v.replace(/\D/g, '')) || 0));
  $('hm-ty-gia').addEventListener('change', doi('ty_gia', v => soNguyen(v) || MAC_DINH.ty_gia));
  $('hm-suy-giam').addEventListener('change', doi('suy_giam'));
  $('hm-tang-gia').addEventListener('change', doi('tang_gia'));
  $('hm-co2').addEventListener('change', doi('co2'));
  $('hm-xem').onclick = () => moTab('baocao');
  $('hm-bo').onclick = () => { if (pinHomer()) S.bess_tay = false; Object.assign(H(), { gio: null, toi_uu: null, chon: 0, da_doc: {} }); S.so_tam = null; doiTinh(); trangThai(''); veDaNhan(); tinhBaoCao(); };
  document.addEventListener('tai-xong', () => { veDieuKien(); if (H().gio || H().toi_uu) tinhBaoCao(); });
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
