// Tab 1: đọc dữ liệu đo thô (Excel, CSV) và chọn nguồn số liệu cho tải 8760 giờ
import { $, S, KQ, so, gon, esc, guiFile, tuyChon, the, canhBao, doi, moTab, khiCoKetQua, taiExcel } from './chung.js';

const DON_VI = { kwh: 'kWh trong mỗi khoảng đo', kw: 'kW trung bình của khoảng đo', wh: 'Wh trong mỗi khoảng đo', w: 'W trung bình của khoảng đo', chi_so: 'Chỉ số công tơ cộng dồn (kWh)' };
let F = null, R = null;          // file và kết quả đọc gần nhất, chỉ giữ trong bộ nhớ

async function doc(tuy = {}) {
  $('tho-tien-do').textContent = `Đang đọc ${F.name}…`;
  try {
    R = await guiFile('du-lieu-tho', F, JSON.stringify(tuy));
    $('tho-tien-do').textContent = '';
  } catch (e) { $('tho-tien-do').textContent = e.message; }
  ve();
}
/** Nút "Dùng dữ liệu đo này": đưa số đo sang tab 2, kèm bảng điện năng tháng nhận diện được cho tab 6. */
export function apDung() {
  const a = R.ap_dung, cu = S.tho;
  if (R.kieu === 'thang' && cu && cu.kieu !== 'thang') {          // đã có số đo theo giờ: bảng tháng dùng để hiệu chỉnh, không thay số đo
    Object.assign(cu, { hd: R.bang_du, hd_trang: R.trang, hd_file: R.file });
    S.hd_uu = 'file';
    Object.assign(S, { nguon_tai: 'tho', hieu_chinh: 'thang' });
    return doi();
  }
  const moi = !cu || cu.file !== R.file, b = R.bang_thang;
  const giu = cu?.kieu === 'thang' ? { hd: cu.hd_du || cu.thang, hd_file: cu.file } : !moi ? { hd: cu.hd, hd_trang: cu.hd_trang, hd_file: cu.hd_file } : {};     // bảng tháng đã nạp trước đó vẫn dùng để hiệu chỉnh
  // giữ mức điện ở tab 1 trước khi tab 1, 2 chuyển sang số đo
  if (S.nguon_tai !== 'tho' || S.kieu === 'tien' || !S.doi_chieu) S.doi_chieu = { thang: S.hd_thang.slice(), kwh: Math.round(KQ.r?.tong || 0) };
  S.tho = { file: R.file, mo_ta: R.mo_ta, tu: R.tu, den: R.den, ...(b ? { hd: b.ds, hd_trang: b.trang } : R.kieu === 'thang' ? { hd_du: R.bang_du } : giu), ...R.du_lieu };     // chỉ lưu số đo và điện năng tháng
  S.nguon_tai = 'tho';
  if (b || cu?.kieu === 'thang') S.hd_uu = 'file';
  const co = S.tho.hd?.length || S.doi_chieu.thang.length || S.hd_doc.length;
  if (moi) Object.assign(S, { nam_lich: null, ngay_nghi: null, bo_ngay: '', hieu_chinh: co ? 'thang' : 'khong' });
  else if (b) S.hieu_chinh = 'thang';
  S.hd_thang = [];
  if (a.tou && S.loai === 'ba_gia') {
    S.kieu = 'khung';
    for (const t of ['BT', 'CD', 'TD']) S['kwh_' + t] = Math.round(a.tou[S.khung === 'cu' ? 'cu' : 'moi'][t]);
  } else { S.kieu = 'kwh'; S.kwh = Math.round(a.kwh); }
  if (a.ty_le_ngay != null) S.ty_le_ngay = Math.min(99, Math.max(1, Math.round(a.ty_le_ngay)));
  doi();
}
/** Đọc file số đo khách gửi kèm yêu cầu; trả về kết quả đọc, hoặc ném lỗi nếu không đọc được. */
export async function docTep(f) {
  F = f;
  R = null;
  await doc();
  if (!R) throw new Error($('tho-tien-do').textContent);
  return R;
}
const tuyChonHienTai = () => ({ trang: R.trang, cot: R.cot_chon, don_vi: R.don_vi, moc: R.moc, lam_sach: $('tho-sach').checked });
const ngayVN = s => s.split('-').reverse().join('/');

function buoc1() {
  const c = R.lam_sach;
  if (!c) return '';
  const dong = [
    c.gop && `Gộp theo giờ: ${c.gop}.`,
    c.giu ? `Giữ nguyên mọi số đo như cách xử lý tay. Chương trình phát hiện ${so(c.ky_di)} giờ vọt cao, ${so(c.mat_so)} giờ bằng 0 giữa hai giờ có tải, ${so(c.dung_so)} ngày cả ngày một giá trị; các điểm này vẫn được dùng (bấm ô "Bỏ điểm kỳ dị" nếu muốn bỏ).`
      : `Đã bỏ ${so(c.ky_di)} giờ vọt cao bất thường, ${so(c.mat_so)} giờ mất số (bằng 0 giữa hai giờ có tải), ${so(c.dung_so)} ngày công tơ đứng số.`,
    c.thieu_mot_phan && `${so(c.thieu_mot_phan)} giờ thiếu một phần số đo: công suất giờ đó là trung bình các số đo có trong giờ.`,
    c.trong && `${so(c.trong)} giờ không có số đo nào: để trống; ở tab 6 mẫu của giờ đó lấy trung bình các ngày cùng thứ có số đo.`,
    c.noi_suy && `Nội suy ${so(c.noi_suy)} giờ nằm trong lỗ hổng ngắn (tối đa 3 giờ liền).`,
  ].filter(Boolean);
  const n = c.ky_di + c.mat_so + c.dung_so;
  const bang = c.chi_tiet?.length ? `<details><summary>Xem ${c.chi_tiet.length < n ? c.chi_tiet.length + ' điểm lệch nhiều nhất' : c.giu ? 'các điểm bất thường (vẫn giữ)' : 'các điểm đã bỏ'}</summary><div class="cuon"><table class="bang"><tr><th>Ngày</th><th>Giờ</th><th class="so">Số đo (kWh)</th><th class="so">Mức thường (kWh)</th><th>Lý do</th></tr>`
    + c.chi_tiet.map(x => `<tr><td>${ngayVN(x.ngay)}</td><td>${x.gio == null ? 'cả ngày' : x.gio + 'h'}</td><td class="so">${so(x.gia_tri, 1)}</td><td class="so">${so(x.thuong, 1)}</td><td>${esc(x.ly_do)}</td></tr>`).join('') + '</table></div></details>' : '';
  return `<div class="hop xanh">${dong.map(x => `<p>${esc(x)}</p>`).join('')}${bang}</div>`;
}

/** Bảng số đo sau khi gộp theo giờ và làm sạch, để kiểm tra hoặc dùng ở chương trình khác. */
function taiTheoGio() {
  const d = R.du_lieu, k = d.kieu === 'gio' ? 24 : 1, d0 = Date.parse(d.bat_dau + 'T00:00:00Z');
  const dong = d.gia_tri.map((v, i) => {
    const t = new Date(d0 + Math.floor(i / k) * 864e5);
    return [`${String(t.getUTCDate()).padStart(2, '0')}/${String(t.getUTCMonth() + 1).padStart(2, '0')}/${t.getUTCFullYear()}`, ...(k === 24 ? [i % 24] : []), v ?? ''];
  });
  taiExcel(`so_do_theo_${k === 24 ? 'gio' : 'ngay'}.xlsx`, { [k === 24 ? 'Theo gio' : 'Theo ngay']: [['Ngày', ...(k === 24 ? ['Giờ bắt đầu'] : []), k === 24 ? 'kWh trong giờ (bằng kW trung bình)' : 'kWh trong ngày'], ...dong] });
}

function ve() {
  $('tho-ket-qua').hidden = !R;
  if (!R) return;
  const ngay = R.kieu !== 'gio', moc = R.buoc < 1440 ? `${R.buoc < 60 ? '0:' + String(R.buoc).padStart(2, '0') : '1:00'}` : '';
  $('tho-trang').innerHTML = tuyChon(R.trang_ds.map(t => [t, t]), R.trang);
  $('tho-trang-o').hidden = R.trang_ds.length < 2;
  $('tho-cot').innerHTML = tuyChon(R.cot.map((c, i) => [i, c]), R.cot_chon);
  $('tho-cot').disabled = R.cot.length < 2;
  $('tho-don-vi').innerHTML = tuyChon(R.don_vi_ds.map(k => [k, ngay ? DON_VI[k].replace('trong mỗi khoảng đo', R.kieu === 'thang' ? 'mỗi tháng' : 'mỗi ngày') : DON_VI[k]]), R.don_vi);
  $('tho-moc').innerHTML = tuyChon([['dau', `Đầu khoảng: ${moc ? '0:00 là số của 0:00 đến ' + moc : ''}`], ['cuoi', `Cuối khoảng: ${moc ? moc + ' là số của 0:00 đến ' + moc : ''}`]], R.moc);
  $('tho-moc-o').hidden = !R.co_moc;
  const a = R.ap_dung;
  $('tho-so').innerHTML = the([
    ['Dạng dữ liệu', R.mo_ta],
    ['Khoảng thời gian', R.kieu === 'thang' ? `Tháng ${R.tu} đến ${R.den}` : `${R.tu.split('-').reverse().join('/')} đến ${R.den.split('-').reverse().join('/')}`],
    ...(R.so_ngay ? [['Ngày đủ số liệu', `${so(R.ngay_du)}/${so(R.so_ngay)} ngày`]] : []),
    ['Trung bình mỗi tháng', so(a.kwh) + ' kWh', 'noi'],
    ...(a.ty_le_ngay != null ? [['Phần dùng ban ngày 6h-18h', gon(Math.round(a.ty_le_ngay * 10) / 10) + '%']] : []),
  ]);
  $('tho-buoc1').innerHTML = buoc1();
  $('tho-tai-gio').hidden = $('tho-sach').closest('label').hidden = R.kieu === 'thang';
  $('tho-canh-bao').innerHTML = R.canh_bao.length ? canhBao(R.canh_bao) : canhBao(['Đã đọc đủ số liệu. Hãy đối chiếu điện năng từng tháng dưới đây với hóa đơn để chắc chắn đúng cột và đúng đơn vị.'], 'la');
  $('tho-thang').innerHTML = '<tr><th>Tháng</th><th class="so">Điện năng đo được (kWh)</th>' + (R.kieu === 'thang' ? '' : '<th class="so">Số ngày có đủ số liệu</th><th class="so">Ước cả tháng (kWh)</th>') + '</tr>'
    + R.thang_do.map(t => `<tr><td>${t.thang}/${t.nam}</td><td class="so">${so(t.kwh)}</td>${R.kieu === 'thang' ? '' : `<td class="so">${t.ngay_du}/${t.so_ngay}</td><td class="so">${t.uoc == null ? '' : so(t.uoc)}</td>`}</tr>`).join('');
}

function ghiNguon() {
  const t = S.tho;
  $('nguon-tai-ghi').textContent = S.nguon_tai === 'tho'
    ? t ? `Tab 6 dùng số đo trong file ${t.file} (${t.mo_ta}). Tab 2 vẫn tính công suất theo điện năng ở ô "Tiền điện hằng tháng".` : 'Chưa có dữ liệu đo thô. Hãy tải file ở trên rồi bấm "Dùng dữ liệu đo này".'
    : S.hd_thang.length ? `Tab 6 giả lập tải từ hóa đơn đã đọc của tháng ${[...new Set(S.hd_thang.map(h => h.thang))].sort((a, b) => a - b).join(', ')}.` : 'Tab 6 giả lập tải từ tiền điện hoặc điện năng ở ô "Tiền điện hằng tháng".';
}

export function khoiTao() {
  $('tho-file').addEventListener('change', e => {
    if (!e.target.files[0]) return;
    F = e.target.files[0];
    e.target.value = '';
    R = null;
    doc();
  });
  $('tho-trang').addEventListener('change', e => doc({ trang: e.target.value }));
  $('tho-cot').addEventListener('change', e => doc({ trang: R.trang, cot: Number(e.target.value) }));
  $('tho-don-vi').addEventListener('change', e => doc({ ...tuyChonHienTai(), don_vi: e.target.value }));
  $('tho-moc').addEventListener('change', e => doc({ ...tuyChonHienTai(), moc: e.target.value }));
  $('tho-sach').addEventListener('change', () => { if (R) doc(tuyChonHienTai()); });
  $('tho-tai-gio').onclick = taiTheoGio;
  $('tho-xoa').onclick = () => { R = null; $('tho-tien-do').textContent = ''; ve(); };
  $('tho-dung').onclick = () => { apDung(); moTab('congsuat'); };
  khiCoKetQua(ghiNguon);
  ghiNguon();
}
