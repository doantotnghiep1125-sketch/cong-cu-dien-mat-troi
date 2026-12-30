// Tab 3: chọn loại công trình. C&I xếp theo bảng Tiêu chuẩn lắp đặt và có kết quả đối chiếu; dân dụng không áp tiêu chuẩn. Số liệu và nguồn ở xu_ly/tieu_chuan.py.
import { $, S, DM, esc, so, gon, luu, tuyChon } from './chung.js';

const TC = () => DM.tieu_chuan;
export const loaiTc = () => S.tc_loai || (S.loai === 'sinh_hoat' ? 'dan_dung' : 'ci');      // chưa chọn thì theo loại khách ở tab 1
const suaTc = () => ((S.tc_sua ||= {})[loaiTc()] ||= {});
export const laCi = () => loaiTc() === 'ci';
/** Bộ tiêu chuẩn gửi kèm khi xếp tấm; null: dân dụng, xếp tự do theo khoảng chừa người dùng nhập. */
export const tcHienTai = () => laCi() ? { loai: 'ci', sua: { ...suaTc() } } : null;
export const tenTc = l => TC().loai[l] || 'Chưa áp';
export const chonCanh = v => tuyChon(Object.entries(TC().canh), v);
export const chonVat = v => tuyChon(Object.entries(TC().vat_can), v);
export const tenVat = v => TC().vat_can[v] || TC().vat_can.khac;
export const MAU_CANH = { tu_do: '#ffab00', lan_can: '#b388ff', noc: '#18ffff', noi: '#cfd8dc' };

const CAN_CU = { du_an: () => 'Số cố định', pccc: l => l === 'ci' ? 'Hướng dẫn PCCC' : 'Khuyến nghị PCCC', quoc_te: () => 'Tham khảo quốc tế', thong_le: () => 'Thông lệ' };
const nhanCanCu = (muc, nguon) => {
  const n = TC().nguon[nguon], t = `<span class="tc-cc ${esc(muc)}">${CAN_CU[muc](loaiTc())}</span>`;
  return n?.link ? `<a href="${esc(n.link)}" target="_blank" rel="noopener" title="${esc(n.ten)}">${t}</a>` : t;
};
const baoDoi = () => document.dispatchEvent(new Event('doi-tieu-chuan'));

export function veTieuChuan() {
  const l = loaiTc(), sua = suaTc(), g = k => sua[k] ?? TC().tham_so.find(t => t.khoa === k)[l].gt;
  document.querySelectorAll('#tc-loai button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === l)));
  document.querySelectorAll('[data-tc]').forEach(e => { e.hidden = e.dataset.tc !== l; });
  if (l !== 'ci') { $('tc-tom').textContent = 'Không áp tiêu chuẩn lắp đặt. Khoảng chừa mép mái và khe giữa hai tấm nhập riêng cho từng mái.'; return; }
  $('tc-tom').textContent = `Đang áp dụng: mép mái đến tấm pin ${gon(g('mep'))} m, khe giữa hai tấm ${gon(g('khe') * 100)} cm, mỗi nhóm tối đa ${gon(g('nhom'))} × ${gon(g('nhom'))} m, các nhóm cách nhau ${gon(g('khe_nhom'))} m, lối kỹ thuật có máng DC rộng ${gon(g('loi_mang'))} m, `
    + `cách lan can ${gon(g('lan_can'))} m, cách lối ra mái ${gon(g('loi_ra'))} m, cách nóc mỗi bên ${gon(g('noc'))} m${g('loi_doc') ? `, chừa lối đi ${gon(g('loi_doc'))} m từ diềm lên nóc` : ''}.`;
  if (!$('tc-bang').contains(document.activeElement)) {
    $('tc-bang').innerHTML = '<tr><th>Khoảng cách</th><th class="so">Giá trị (m)</th><th>Căn cứ</th><th></th></tr>' + TC().tham_so.map(t => {
      const x = t[l], v = sua[t.khoa];
      return `<tr><td>${esc(t.ten)}</td><td class="so"><input type="number" min="0" max="200" step="0.01" data-k="${t.khoa}" value="${v ?? x.gt}" aria-label="${esc(t.ten)}"></td><td>${nhanCanCu(x.muc, x.nguon)}</td><td>${v == null ? '' : `<button class="nut nho-nut" data-goc="${t.khoa}">Về ${gon(x.gt)} m</button>`}</td></tr>`;
    }).join('');
  }
  const xn = Object.entries(TC().xac_nhan), da = S.tc_xn || {};
  $('tc-xn').innerHTML = xn.map(([k, t]) => `<label class="danh-dau"><input type="checkbox" data-k="${k}"${da[k] ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('');
  $('tc-xn-dem').textContent = `(${xn.filter(([k]) => da[k]).length}/${xn.length})`;
}

const MUC = { dat: ['✓', 'Đạt'], xem: ['!', 'Cần kiểm tra'], sai: ['✗', 'Không đạt'] };
export const demKiem = ds => ['sai', 'xem', 'dat'].map(m => [m, (ds || []).filter(x => x.muc === m).length]);
/** Bảng đối chiếu: việc không đạt và cần kiểm tra lên trước. */
export function bangKiem(ds) {
  const thu = { sai: 0, xem: 1, dat: 2 };
  return '<table class="bang tc-kiem"><tr><th>Kết quả</th><th>Nội dung</th><th>Chi tiết</th><th>Căn cứ</th></tr>' + [...ds].sort((a, b) => thu[a.muc] - thu[b.muc]).map(x =>
    `<tr><td class="kq ${x.muc}"><b>${MUC[x.muc][0]}</b> ${MUC[x.muc][1]}</td><td>${esc(x.ten)}</td><td>${esc(x.chu)}</td><td>${nhanCanCu(x.can_cu, x.nguon)}</td></tr>`).join('') + '</table>';
}
export const tomKiem = ds => demKiem(ds).filter(([, n]) => n).map(([m, n]) => `<span class="tc-dem ${m}">${MUC[m][0]} ${n} ${MUC[m][1].toLowerCase()}</span>`).join('');

/** Phần đưa vào báo cáo ở tab 7. */
export function baoCaoTieuChuan() {
  const ds = S.ds_mai.filter(m => m.dung !== false && m.tc && m.kiem);
  if (!ds.length) return '';
  const chuY = ds.flatMap(m => m.kiem.filter(x => x.muc !== 'dat').map(x => `<li><b>${esc(m.ten)}</b>, ${esc(x.ten.toLowerCase())}: ${esc(x.chu)}</li>`));
  const xn = Object.entries(TC().xac_nhan);
  return `<h3>Bố trí theo tiêu chuẩn lắp đặt</h3><table class="bang"><tr><th>Mái</th><th>Bộ tiêu chuẩn</th><th class="so">Số nhóm</th><th class="so">Số tấm</th><th class="so">Máng DC sơ bộ (m)</th><th>Đối chiếu</th></tr>${ds.map(m => `<tr><td>${esc(m.ten)}</td><td>${esc(tenTc(m.tc.loai))}</td><td class="so">${so(m.so_nhom)}</td><td class="so">${so(m.tam)}</td><td class="so">${so(m.mang_m)}</td><td>${tomKiem(m.kiem)}</td></tr>`).join('')}</table>
    <div class="chi-nv">${chuY.length ? `<p>Cần xem lại trước khi thi công:</p><ul>${chuY.join('')}</ul>` : ''}<p>Việc xác nhận tại công trình:</p><ul>${xn.map(([k, t]) => `<li>${S.tc_xn?.[k] ? '✓' : '☐'} ${esc(t)}</li>`).join('')}</ul></div>
    <p class="ghi-chu">Phương án sơ bộ trên ảnh vệ tinh, cần khảo sát thực tế. Khoảng cách theo ${esc(TC().nguon.c07.ten)}; phần Việt Nam chưa có con số thì tham khảo ${esc(TC().nguon.ifc.ten)} hoặc theo thông lệ thi công.</p>`;
}

/** Các bảng để xuất Excel. */
export function bangExcelTieuChuan() {
  if (!laCi()) return {};
  const l = loaiTc(), sua = suaTc(), n = TC().nguon;
  return {
    'Tieu chuan': [['Khoảng cách', 'Giá trị đang dùng (m)', 'Giá trị gốc (m)', 'Mức', 'Nguồn'], ...TC().tham_so.map(t => [t.ten, sua[t.khoa] ?? t[l].gt, t[l].gt, CAN_CU[t[l].muc](l), n[t[l].nguon].ten])],
    'Doi chieu': [['Mái', 'Kết quả', 'Nội dung', 'Chi tiết', 'Nguồn'], ...S.ds_mai.flatMap(m => (m.kiem || []).map(x => [m.ten, MUC[x.muc][1], x.ten, x.chu, n[x.nguon].ten]))],
  };
}

export function khoiTao() {
  $('tc-loai').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.tc_loai = b.dataset.v; luu(); veTieuChuan(); baoDoi(); } });
  $('tc-bang').addEventListener('change', e => {
    const k = e.target.dataset.k;
    if (!k) return;
    const goc = TC().tham_so.find(t => t.khoa === k)[loaiTc()].gt, v = Number(e.target.value);
    if (e.target.value === '' || !(v >= 0) || v > 200 || v === goc) delete suaTc()[k]; else suaTc()[k] = v;
    e.target.blur();
    luu(); veTieuChuan(); baoDoi();
  });
  $('tc-bang').addEventListener('click', e => { const k = e.target.dataset.goc; if (k) { delete suaTc()[k]; luu(); e.target.blur(); veTieuChuan(); baoDoi(); } });
  $('tc-xn').addEventListener('change', e => { (S.tc_xn ||= {})[e.target.dataset.k] = e.target.checked; luu(); veTieuChuan(); });
  let truoc = loaiTc();
  document.addEventListener('mo-tab', () => { veTieuChuan(); if (loaiTc() !== truoc) baoDoi(); truoc = loaiTc(); });
  veTieuChuan();
}
