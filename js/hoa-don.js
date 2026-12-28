// Tab 1: trích xuất hóa đơn điện
import { $, S, DM, esc, so, goi, guiFile, taiExcel, canhBao, doi, luu, moTab, khiCoKetQua } from './chung.js';

const COT = [['thang', 'Tháng', 'number'], ['nam', 'Năm', 'number'], ['tu', 'Từ ngày', 'date'], ['den', 'Đến ngày', 'date'], ['BT', 'Bình thường (kWh)', 'number'], ['CD', 'Cao điểm (kWh)', 'number'],
  ['TD', 'Thấp điểm (kWh)', 'number'], ['KT', 'Không chia giờ (kWh)', 'number'], ['tong', 'Tổng trên hóa đơn (kWh)', 'number'], ['tien', 'Tiền thanh toán (đ)', 'number']];
let HD = [], THANG = [];      // chỉ giữ trong bộ nhớ, không lưu xuống máy
let daDoc = false;

/** Ghi điện năng từng tháng của các hóa đơn đã đọc (chỉ tháng, năm, kWh) để tab 6 tự điền, không cần nhập tay. */
function ghiThang() {
  S.hd_doc = THANG.map(({ thang, nam, kwh }) => ({ thang, nam, kwh }));
  luu();
  document.dispatchEvent(new Event('hoa-don-doc'));
}

/** Đọc một hay nhiều file hóa đơn (ảnh, PDF). can_xem: có số không khớp phép kiểm tra (không kể ngày đầu, cuối kỳ). */
export async function docHoaDon(files) {
  const bao = t => { $('hd-tien-do').textContent = t; };
  const hong = [];
  for (const [i, f] of files.entries()) {
    bao(`Đang đọc ${f.name} (${i + 1}/${files.length})…`);
    try { themKetQua(await guiFile('hoa-don', f)); daDoc = true; } catch (l) { hong.push(`${f.name}: ${l.message}`); }
  }
  bao(hong.join(' '));
  await kiemTra().catch(l => bao(l.message));
  const lech = l => !/^(Thiếu ngày|Kỳ hóa đơn dài)/.test(l);
  return { hong, thang: THANG.length, kwh: THANG.reduce((a, t) => a + t.kwh, 0) / (THANG.length || 1), can_xem: HD.some(h => h.loi?.some(lech)) || THANG.some(t => t.n > 1) };
}

/** Ảnh bảng điện năng 12 tháng (vd chụp bảng Excel) được tách thành từng dòng tháng; hóa đơn EVN giữ nguyên. */
function themKetQua(r) {
  if (!r.bang) { HD.push(r); return; }
  r.bang.forEach((b, i) => HD.push({ file: `${r.file} (tháng ${b.thang}/${b.nam})`, cach_doc: r.cach_doc + ', bảng điện năng từng tháng', van_ban: i ? '' : r.van_ban,
    thang: b.thang, nam: b.nam, tu: null, den: null, BT: null, CD: null, TD: null, KT: b.kwh, tong: b.kwh, tien: null, bang: true, loi_doc: i ? [] : r.loi }));
}

async function kiemTra() {
  if (!HD.length) return ve();
  const kq = await goi('hoa-don/kiem-tra', { hoa_don: HD.map(h => Object.fromEntries(COT.map(([k]) => [k, h[k]]))) });
  HD.forEach((h, i) => { h.loi = [...kq[i].loi.filter(l => !(h.bang && l.startsWith('Thiếu ngày'))), ...(h.da_sua ? [] : h.loi_doc)]; h.kwh = kq[i].kwh; });
  ve();
}

function gopThang() {
  const m = new Map();
  for (const h of HD) {
    if (!h.thang || !h.nam || !h.kwh) continue;
    const k = h.nam * 100 + h.thang, x = m.get(k) || { thang: h.thang, nam: h.nam, kwh: 0, tien: 0, BT: 0, CD: 0, TD: 0, n: 0, du: true };
    x.kwh += h.kwh; x.tien += h.tien || 0; x.n++;
    for (const t of ['BT', 'CD', 'TD']) { if (h[t] == null) x.du = false; x[t] += h[t] || 0; }
    m.set(k, x);
  }
  return [...m].sort((a, b) => a[0] - b[0]).map(x => x[1]);
}

function ve() {
  $('hd-ket-qua').hidden = !HD.length;
  if (!HD.length) { if (daDoc) { THANG = []; ghiThang(); } return; }
  $('hd-bang').innerHTML = `<tr><th>File</th>${COT.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr>` + HD.map((h, i) =>
    `<tr><td>${esc(h.file)}</td>${COT.map(([k, ten, t]) => `<td><input type="${t}" step="any" data-i="${i}" data-k="${k}" value="${esc(h[k] ?? '')}" aria-label="${ten}"></td>`).join('')}<td><button class="nut" data-bo="${i}">Bỏ</button></td></tr>`).join('');
  THANG = gopThang();
  const loi = HD.filter(h => h.loi.length).map(h => `${h.file}: ${h.loi.join('; ')}.`), trung = THANG.filter(t => t.n > 1);
  if (trung.length) loi.push(`Có nhiều file cùng tháng ${trung.map(t => t.thang + '/' + t.nam).join(', ')}. Điện năng đang được cộng dồn; hãy bỏ file trùng nếu là cùng một hóa đơn.`);
  $('hd-canh-bao').innerHTML = loi.length ? canhBao(loi) : canhBao(['Các số đều khớp phép kiểm tra. Bạn vẫn nên đối chiếu với hóa đơn gốc.'], 'la');
  const tb = THANG.reduce((a, t) => a + t.kwh, 0) / (THANG.length || 1);
  $('hd-thang').innerHTML = '<tr><th>Tháng</th><th class="so">Điện năng (kWh)</th><th class="so">Tiền (đ)</th></tr>' + THANG.map(t => `<tr><td>${t.thang}/${t.nam}</td><td class="so">${so(t.kwh)}</td><td class="so">${t.tien ? so(t.tien) : ''}</td></tr>`).join('')
    + (THANG.length > 1 ? `<tr><th>Trung bình</th><th class="so">${so(tb)}</th><th></th></tr>` : '');
  $('hd-dung').disabled = !THANG.length;
  $('hd-dung').textContent = S.nguon_tai === 'tho' && S.tho ? 'Dùng để hiệu chỉnh số đo thô (tab 6)' : 'Dùng số trung bình này để tính';
  ghiThang();
  $('hd-chu').textContent = HD.filter(h => h.van_ban).map(h => `${h.file} (${h.cach_doc})\n${h.van_ban}`).join('\n\n');
}

/** Đưa điện năng các hóa đơn đã đọc vào ô nhập của tab 1. */
export function dungKetQua() {
  if (S.nguon_tai === 'tho' && S.tho) {           // đang dùng số đo thô: hóa đơn chỉ để hiệu chỉnh từng tháng, giữ nguyên số đo
    S.doi_chieu = { thang: S.hd_doc.slice(), kwh: S.doi_chieu?.kwh || 0 };
    S.hieu_chinh = 'thang';
    doi();
    return;
  }
  const tb = k => Math.round(THANG.reduce((a, t) => a + t[k], 0) / THANG.length * 10) / 10;
  S.kwh = tb('kwh');
  S.nguon_tai = 'hoa_don';
  S.hd_thang = THANG.map(({ thang, nam, kwh, BT, CD, TD, du }) => ({ thang, nam, kwh, BT, CD, TD, du }));     // chỉ lưu điện năng, không lưu thông tin khách hàng
  if (THANG.every(t => t.du)) {
    for (const t of ['BT', 'CD', 'TD']) S['kwh_' + t] = tb(t);
    if (S.loai !== 'ba_gia') { S.loai = 'ba_gia'; S.nhom = 'Sản xuất'; S.cap = Object.values(DM.bieu_gia.ba_gia['Sản xuất'])[0]; S.pha = '3'; S.inv_tay = false; }
    S.kieu = 'khung';
  } else S.kieu = 'kwh';
  doi();
}

export function khoiTao() {
  $('hd-file').addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    await docHoaDon(files);
  });
  $('hd-bang').addEventListener('change', e => {
    const { i, k } = e.target.dataset;
    HD[i][k] = e.target.value === '' ? null : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
    HD[i].da_sua = true;                 // đã sửa tay thì bỏ cảnh báo lúc đọc, chỉ còn phép kiểm tra
    kiemTra();
  });
  $('hd-bang').addEventListener('click', e => { const i = e.target.dataset.bo; if (i != null) { HD.splice(i, 1); kiemTra(); } });
  $('hd-xoa').onclick = () => { HD = []; ve(); };
  $('hd-dung').onclick = () => {
    const tab = S.nguon_tai === 'tho' && S.tho ? 'homer' : 'congsuat';
    dungKetQua();
    moTab(tab);
  };
  $('hd-excel').onclick = () => taiExcel('hoa_don_dien.xlsx', {
    'Dien nang thang': [['Tháng', 'Năm', 'kWh', 'Tiền (đ)'], ...THANG.map(t => [t.thang, t.nam, t.kwh, t.tien || null])],
    'Chi tiet': [['File', ...COT.map(c => c[1])], ...HD.map(h => [h.file, ...COT.map(([k]) => h[k])])],
  });
  khiCoKetQua(r => { $('tom-tat-dien').textContent = r.trong ? 'Nhập tiền điện hoặc điện năng để bắt đầu.' : `Tương đương ${so(r.tong)} kWh và ${so(r.chinh_thuc.tien_truoc)} đ mỗi tháng, theo biểu giá đang chọn ở tab 2.`; });
}
