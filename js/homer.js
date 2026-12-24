// Tab 6: xử lý kín bằng HOMER Pro.
// Đủ phụ tải, vị trí và công suất tối đa thì xuất gói đầu vào vào một thư mục; nhân viên chạy HOMER và xuất kết quả vào
// cùng thư mục; trang tự nhận file kết quả (Chrome, Edge) rồi tính số liệu cho báo cáo khách hàng ở tab 7.
import { $, S, KQ, esc, so, gon, tien, the, goi, guiFile, yeuCau, tamPin, canhBao, baoLoi, luu, moTab, khiCoKetQua, luuVeMay, soNguyen, doi as doiTinh } from './chung.js';
import { TAI } from './tai-homer.js';
import { BAO_GIA, invDangChon } from './bao-gia.js';
import { buocPv, khaiBao, lay, kt, giaLuoi, veTep, taoTep, tenTep, khoiTao as khoiTaoTep } from './homer-file.js';

export let BC = null;              // số liệu báo cáo tính từ kết quả HOMER
const MAC_DINH = { gio: null, toi_uu: null, chon: 0, von_nguon: 'bao_gia', von_tay: 0, ty_gia: 25400, suy_giam: 0.5, tang_gia: 0, co2: 0.681, kwp_tay: null, xuat_luc: 0, nam_tai: null, da_doc: {} };
const H = () => (S.homer = { ...MAC_DINH, ...(S.homer || {}) });
const TEN_TAI = '1_phu_tai_8760.csv', TEN_HD = '2_huong_dan_nhap_HOMER.txt';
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
  $('hm-xuat').disabled = !duDieuKien();
  veTep(duDieuKien() ? khaiBao(kwpToiDa(), maiDung()) : null);
  $('hm-kwp-tay').placeholder = kwpMai() ? gon(kwpMai()) : '';
  $('hm-kwp-tay').value = H().kwp_tay ?? '';
  $('hm-nhap').innerHTML = duDieuKien() ? bangNhap().map(([a, b]) => b == null ? `<tr><th colspan="2">${esc(a)}</th></tr>` : `<tr><td style="width:40%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('') : '';
  $('hm-nhap-o').hidden = !duDieuKien();
}

// ---------- Gói đầu vào ----------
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
    ['File tải', `${TEN_TAI}: một cột 8760 giá trị kW, năm ${TAI.lich.nam}`],
    ['Điện năng cả năm / công suất đỉnh', `${so(TAI.nam)} kWh / ${gon(TAI.dinh)} kW`],
    ['Tấm pin (PV)', null],
    ['Search Space PV (kW)', `${buocPv(max).join('; ')} (tối đa ${gon(max)} kWp theo sức chứa mái)`],
    ['Tấm pin dùng', `${p.ten}, ${gon(p.w)} Wp${p.hieu_suat ? `, hiệu suất ${gon(p.hieu_suat)}%` : ''}`],
    ...maiDung().map(m => [`Mái "${m.ten}"`, `nghiêng ${gon(m.kieu === 'bang' ? m.nghieng_tam : m.nghieng)}°, azimuth ${so(m.homer)}°, tối đa ${so(m.tam_max ?? m.tam)} tấm = ${gon(kwpMotMai(m))} kWp`]),
    ...(D ? [
      ['Góc nghiêng, azimuth trong file .homer', `${gon(D.nghieng)}°, ${D.huong == null ? 'mặc định' : gon(D.huong) + '°'}${D.mai.length > 1 ? ' (trung bình các mặt mái theo kWp)' : ''}`],
      ['Chi phí PV (chưa gồm inverter)', chiPhi('pv', 'kW')],
      ['Derating factor', `${gon(D.derating)}% (đã gồm tổn thất nhiệt: tắt Consider temperature effects)`],
      ['Bộ đổi điện (Converter)', null],
      ['Công suất inverter đang chọn', D.kw ? `${gon(D.kw)} kW (${inv.map(x => `${x.sl} × ${x.v.ten}`).join('; ')})` : 'Chưa chọn ở tab 3'],
      ['Search Space Converter (kW)', D.co_inv.join('; ')],
      ['Hiệu suất, chi phí Converter', `${gon(D.hs)}%; ${chiPhi('inv', 'kW')}`],
      ...(D.b ? [['Pin lưu trữ', null], ['Pin đang chọn', `0 hoặc ${S.bess_sl} × ${D.b.ten} (${gon(D.b.kwh)} kWh/bộ, DoD ${gon(D.pin_dod)}%)`], ['Chi phí pin', chiPhi('pin', 'bộ')]] : []),
    ] : [['Chi phí', 'Chưa có báo giá ở tab 3']]),
    ['Lưới điện (Grid)', null],
    ['Giá mua điện', gl.length ? gl.map(([t, v]) => `${t}: ${so(v)} đ/kWh`).join('; ') + ' (đã gồm VAT' + (gl.length > 1 ? ', nhập bằng Rate Schedule theo khung giờ)' : ')') : ''],
    ['Giá bán điện dư (Sellback)', S.gia_ban ? `${so(S.gia_ban)} đ/kWh` : '0 (không bán)'],
  ];
}
const cacBuoc = lop => [...document.querySelectorAll(`.${lop} li`)].map((li, i) => `${i + 1}. ${li.textContent}`);
const vanBanHuongDan = ten_tep => ['GÓI ĐẦU VÀO HOMER PRO - lập ngày ' + new Date().toLocaleString('vi-VN'), '',
  ten_tep ? `File dự án: ${ten_tep}. Các số dưới đây đã khai sẵn trong file này, dùng để kiểm tra lại.` : 'Chưa tạo được file .homer, hãy nhập tay các số dưới đây.',
  ...bangNhap().map(([a, b]) => b == null ? `\n== ${a.toUpperCase()} ==` : `${a}: ${b}`), '',
  'CÁCH CHẠY', ...cacBuoc('buoc-homer'), '',
  'NẾU KHÔNG MỞ ĐƯỢC FILE .HOMER', ...cacBuoc('buoc-tay'), '',
  'Lưu file Time Series (và Optimization Results) vào chính thư mục này. Trang web sẽ tự nhận và dựng báo cáo cho khách hàng.'].join('\r\n');
const csvTai = () => TAI.tai.map(v => v.toFixed(4)).join('\r\n');

async function ghi(ten, noi_dung) {
  const f = await (await thuMuc.getFileHandle(ten, { create: true })).createWritable();
  await f.write(noi_dung);
  await f.close();
}
/** Tên chưa có trong thư mục: HOMER lưu kết quả vào chính file .homer, nên không ghi đè file đã xuất trước. */
async function tenTrong() {
  for (let i = 1; ; i++) {
    const ten = `3_du_an_HOMER${i > 1 ? '_' + i : ''}.homer`;
    try { await thuMuc.getFileHandle(ten); } catch (e) { if (e.name === 'NotFoundError') return ten; throw e; }
  }
}
const baoTep = chu => { $('th-hm-ghi').textContent = chu; };
async function xuat() {
  if (!duDieuKien()) return;
  const nut = $('hm-xuat'), vaoThuMuc = thuMuc && quyen;
  nut.disabled = true;
  try {
    let tep = null, loi = '';
    try { tep = await taoTep(TEN_TAI, baoTep); } catch (e) { loi = e.message; }
    const ten = tep && (vaoThuMuc ? await tenTrong() : tenTep()), hd = '\ufeff' + vanBanHuongDan(ten);
    const ra = [[TEN_TAI, csvTai()], [TEN_HD, hd], ...(tep ? [[ten, tep.blob]] : [])];
    for (const [t, n] of ra) if (vaoThuMuc) await ghi(t, n); else luuVeMay(t, n);
    H().xuat_luc = Date.now();
    H().nam_tai = TAI.lich.nam;
    luu();
    baoTep(`${vaoThuMuc ? `Đã ghi vào thư mục "${thuMuc.name}"` : 'Đã tải về máy'}: ${ra.map(x => x[0]).join(', ')}. ${tep ? tep.ghi : ''}`);
    baoLoi(loi && `Chưa tạo được file .homer: ${loi}`);
    trangThai(vaoThuMuc ? 'Đang chờ file kết quả từ HOMER...' : 'Chạy HOMER xong thì kéo thả file kết quả vào ô dưới.');
  } catch (e) { baoTep(''); baoLoi('Không ghi được gói đầu vào: ' + e.message); }
  nut.disabled = !duDieuKien();
}
async function taiTep() {
  try {
    const tep = await taoTep(TEN_TAI, baoTep), ten = tenTep();
    luuVeMay(ten, tep.blob);
    H().nam_tai = TAI.lich.nam;
    luu();
    baoLoi('');
    baoTep(`Đã tải ${ten}. ${tep.ghi} Trong HOMER Pro: File > Open, chọn file này, rồi bấm Calculate.`);
  } catch (e) { baoTep(''); baoLoi('Chưa tạo được file .homer: ' + e.message); }
}

// ---------- Thư mục trao đổi: nhớ giữa các lần mở trang (IndexedDB) ----------
const kho = () => new Promise((ok, loi) => { const r = indexedDB.open('cong-cu-homer', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error); });
async function khoDat(v) { const d = await kho(); d.transaction('k', 'readwrite').objectStore('k').put(v, 'thu_muc'); }
async function khoLay() { const d = await kho(); return new Promise(ok => { const r = d.transaction('k').objectStore('k').get('thu_muc'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); }

async function chonThuMuc() {
  if (thuMuc && !quyen) {                          // đã nhớ thư mục, chỉ cần cho phép lại
    quyen = (await thuMuc.requestPermission({ mode: 'readwrite' })) === 'granted';
  } else {
    try { thuMuc = await window.showDirectoryPicker({ id: 'homer', mode: 'readwrite' }); } catch { return; }
    quyen = true;
    khoDat(thuMuc).catch(() => {});
  }
  veThuMuc();
  theoDoi();
}
function veThuMuc() {
  if (!CO_THU_MUC) {
    $('hm-thu-muc').hidden = true;
    $('hm-thu-muc-ghi').textContent = 'Trình duyệt này không tự theo dõi được thư mục. Dùng Chrome hoặc Edge để trang tự nhận kết quả HOMER; ở đây gói đầu vào sẽ được tải về, còn kết quả thì kéo thả vào bước 3.';
    return;
  }
  $('hm-thu-muc').textContent = !thuMuc ? 'Chọn thư mục trao đổi với HOMER' : quyen ? 'Đổi thư mục khác' : `Cho phép lại thư mục "${thuMuc.name}"`;
  $('hm-thu-muc-ghi').textContent = thuMuc && quyen ? `Thư mục trao đổi: "${thuMuc.name}". Gói đầu vào được ghi vào đây; file kết quả HOMER lưu vào đây sẽ được nhận tự động.` : 'Chọn một thư mục (ví dụ Documents\\HOMER\\ten-khach-hang). Trang ghi gói đầu vào vào đó và tự nhận file kết quả HOMER lưu cùng chỗ.';
}

async function quet() {
  if (!thuMuc || !quyen || dangDoc || document.hidden) return;
  dangDoc = true;
  try {
    const moi = [];
    for await (const [ten, h] of thuMuc.entries()) {
      if (h.kind !== 'file' || !/\.(csv|xlsx)$/i.test(ten) || ten === TEN_TAI) continue;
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
  $('hm-canh-bao').innerHTML = (tH ? `<div class="hop la"><p>Công suất lắp đặt chính thức theo HOMER: <b>${gon(pa.pv_kw)} kWp</b>, tức ${so(tH)} tấm ${gon(tamPin().w)} Wp. Số tấm ở tab 2, báo giá ở tab 3 và chia chuỗi ở tab 5 đã tự đổi theo.</p></div>`
    : canhBao(['Chưa có bảng Optimization Results nên chưa biết công suất HOMER chọn. Hãy Export bảng này từ HOMER vào thư mục trao đổi; trong lúc chờ, báo cáo dùng tạm số tấm ở tab 2.'])) + canhBao(BC.canh_bao);
}

/** Số tấm theo công suất PV của phương án HOMER (null nếu chưa có bảng tối ưu). */
export function tamHomer() {
  const pa = phuongAn(), w = tamPin().w;
  return pa?.pv_kw > 0 && w ? Math.max(1, Math.round(pa.pv_kw * 1000 / w)) : null;
}
/** Công suất lắp đặt là kết quả của HOMER: đặt số tấm theo phương án đã chọn. */
function apDung() {
  const t = tamHomer();
  if (t && S.so_tam !== t) { S.so_tam = t; S.inv_tay = false; doiTinh(); }
}

// ---------- Khởi tạo ----------
export function khoiTao() {
  H();
  const doi = (k, f = Number) => e => { H()[k] = f(e.target.value); luu(); veDaNhan(); tinhBaoCao(); };
  $('hm-dk').addEventListener('click', e => { const b = e.target.closest('[data-mo]'); if (b) moTab(b.dataset.mo); });
  $('hm-kwp-tay').addEventListener('change', e => { H().kwp_tay = e.target.value === '' ? null : Math.max(0, Number(e.target.value)); luu(); veDieuKien(); tinhBaoCao(); });
  $('hm-thu-muc').onclick = chonThuMuc;
  $('hm-xuat').onclick = xuat;
  $('th-hm-tai').onclick = taiTep;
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
  $('hm-bo').onclick = () => { Object.assign(H(), { gio: null, toi_uu: null, chon: 0, da_doc: {} }); S.so_tam = null; doiTinh(); trangThai(''); veDaNhan(); tinhBaoCao(); };
  document.addEventListener('tai-xong', () => { veDieuKien(); if (H().gio || H().toi_uu) tinhBaoCao(); });
  document.addEventListener('mo-tab', () => { if ($('trang-homer').classList.contains('mo-ra')) veDieuKien(); });
  khiCoKetQua(() => { veDieuKien(); apDung(); if (BC || H().gio || H().toi_uu) tinhBaoCao(); });
  veThuMuc();
  veDaNhan();
  if (CO_THU_MUC) khoLay().then(async d => {
    if (!d) return;
    thuMuc = d;
    quyen = (await d.queryPermission({ mode: 'readwrite' })) === 'granted';
    veThuMuc();
    theoDoi();
  }).catch(() => {});
}
