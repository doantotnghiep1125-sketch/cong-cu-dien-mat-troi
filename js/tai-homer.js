// Tab 6 (Xử lý HOMER): giả lập tải 8760 giờ và xuất CSV cho HOMER Pro
import { $, S, DM, KQ, so, gon, the, goi, yeuCau, dungPin, tim, tamPin, tuyChon, canhBao, taiExcel, baoLoi, luu, moTab, esc, tien, khiCoKetQua, soNguyen } from './chung.js';
import { invDangChon } from './bao-gia.js';

export let TAI = null;             // kết quả gần nhất, dùng lại trong Thuyết minh
let luot = 0;
export const MAU = ['#257de0', '#e0631f', '#0a9479'];
const le = x => x < 10 ? 2 : x < 100 ? 1 : 0;

export function truc(W, H, L, D, T, max) {
  const b = [1, 2, 2.5, 5, 10].map(m => m * 10 ** Math.floor(Math.log10(max / 4))).find(x => max / x <= 5);
  let s = '';
  for (let v = 0; v <= max; v += b) { const y = H - D - v / max * (H - D - T); s += `<line x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}" stroke="#e6e7e0"/><text x="${L - 7}" y="${y + 4}" text-anchor="end">${gon(v)}</text>`; }
  return s;
}
export const khung = (W, H, nhan, s) => `<svg viewBox="0 0 ${W} ${H}" font-size="12" fill="#5f605a" role="img" aria-label="${nhan}" style="width:100%;height:auto;display:block">${s}</svg>`;

export function duong(ds, nhanX, nhan) {
  const W = 840, H = 220, L = 54, D = 26, T = 10, max = Math.max(...ds.flatMap(d => d[1]), .01) * 1.08, n = ds[0][1].length;
  const x = i => L + i * (W - L - 8) / (n - 1), y = v => H - D - v / max * (H - D - T);
  return (ds.length > 1 ? `<div class="chu-giai">${ds.map((d, i) => `<span><i style="background:${MAU[i]}"></i>${d[0]}</span>`).join('')}</div>` : '')
    + khung(W, H, nhan, truc(W, H, L, D, T, max) + nhanX.map(([i, t]) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${t}</text>`).join('')
      + ds.map((d, i) => `<polyline fill="none" stroke="${MAU[i]}" stroke-width="${n > 100 ? 1.5 : 2}" stroke-linejoin="round" points="${d[1].map((v, j) => `${x(j).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join(''));
}
function cot(d, nhan) {
  const W = 840, H = 200, L = 54, D = 26, T = 10, max = Math.max(...d) * 1.08, b = (W - L - 8) / 12;
  return khung(W, H, nhan, truc(W, H, L, D, T, max) + d.map((v, i) => { const h = v / max * (H - D - T); return `<rect x="${L + i * b + b * .18}" y="${H - D - h}" width="${b * .64}" height="${h}" rx="3" fill="${MAU[0]}"><title>Tháng ${i + 1}: ${so(v)} kWh</title></rect><text x="${L + (i + .5) * b}" y="${H - 8}" text-anchor="middle">T${i + 1}</text>`; }).join(''));
}
export const bieuDoTai = t => `<h3>Ngày trung bình (kW)</h3>${duong(Object.entries(t.ngay_tb), [0, 3, 6, 9, 12, 15, 18, 21].map(h => [h, h + 'h']), 'Công suất tải trung bình theo giờ')}<h3>Điện năng từng tháng (kWh)</h3>${cot(t.thang, 'Điện năng tiêu thụ từng tháng')}`;

const ngayVN = s => s.includes('-') ? s.split('-').reverse().join('/') : s;
function nguonTho(t) {
  const o = t.tho, f = S.tho || {}, lech = Math.abs(t.nam / 12 - t.tong) / t.tong;
  return [
    ['Điện tiêu thụ (tab 1)', `Dữ liệu đo thô trong file ${f.file}`],
    ['Dạng số đo', `${f.mo_ta}, từ ${ngayVN(f.tu)} đến ${ngayVN(f.den)}`],
    o.kieu !== 'thang' && ['Dựng năm của HOMER', `${so(o.ngay_dung)} ngày đủ số liệu, ` + (o.buoc4?.cach === 'ghep'
      ? 'mỗi ngày của năm HOMER lấy nguyên một ngày đo cùng loại (làm việc, nghỉ, lễ), cùng tháng theo lịch đã chọn'
      : o.buoc4?.cach === 'chuan' ? 'chuẩn hóa thành ngày điển hình theo tháng, thứ trong tuần và loại ngày, rồi trải theo lịch đã chọn'
      : `lấy mẫu 24 giờ của từng thứ (trung bình các ngày đo cùng thứ), trải lên lịch năm ${t.lich.nam}; ngày lễ dùng mẫu ngày lễ`)],
    o.buoc5 && o.buoc5.kieu !== 'khong' && ['Hiệu chỉnh theo hóa đơn', o.buoc5.kieu === 'nam' ? `Nhân ${so(o.buoc5.he_so_tb, 3)} để tổng năm bằng ${so(o.buoc5.muc_tieu)} kWh` : 'Từng tháng có hóa đơn bằng đúng hóa đơn, tháng còn lại nhân hệ số trung bình'],
    o.thang_uoc?.length && ['Tháng không có số đo', `Tháng ${o.thang_uoc.join(', ')} mượn tháng gần nhất rồi nhân theo hệ số mùa, chỉ là ước tính`],
    o.kieu === 'thang' && ['Tháng có số đo', `Tháng ${t.thang_hd.join(', ')}${t.thang_hd.length < 12 ? `; ${12 - t.thang_hd.length} tháng còn lại ước tính theo mùa` : ''}`],
    o.kieu !== 'gio' && ['Phân bố trong ngày', 'Theo kiểu tải chọn bên dưới, vì số đo chỉ có tổng điện năng ' + (o.kieu === 'ngay' ? 'từng ngày' : 'từng tháng')],
    [o.buoc5 && o.buoc5.kieu !== 'khong' ? 'Điện năng sau hiệu chỉnh' : 'Điện năng theo số đo', `Trung bình ${so(t.nam / 12)} kWh/tháng` + (lech > .05 && !(o.buoc5 && o.buoc5.kieu !== 'khong') ? `. Tab 2 đang tính công suất theo ${so(t.tong)} kWh/tháng; bấm "Dùng dữ liệu đo này" ở tab 1 để hai số khớp nhau` : '')],
  ];
}

export function nguonTai(t) {
  const n = t.thang_hd.length, c = S.loai === 'ba_gia';
  if (t.tho) return [...nguonTho(t), ['Công suất đã chọn (tab 2)', `${so(t.kwp, 2)} kWp, ${so(t.so_tam)} tấm ${gon(tamPin().w)} Wp`], S.he === 'hybrid' && ['Pin lưu trữ dùng được', so(t.pin_dung, 1) + ' kWh']].filter(Boolean);
  return [
    ['Điện tiêu thụ (tab 1)', n ? `Hóa đơn đã đọc của tháng ${t.thang_hd.join(', ')}` : S.kieu === 'tien' ? `Tiền điện ${tien(S.tien)}/tháng` : S.kieu === 'khung' ? 'Điện năng nhập theo khung giờ' : 'Điện năng nhập tay'],
    ['Quy ra điện năng', `Trung bình ${so(t.tong)} kWh/tháng${n && n < 12 ? `; ${12 - n} tháng chưa có hóa đơn được ước tính theo mùa` : ''}`],
    ['Phân bố trong ngày (tab 2)', c ? 'Theo ba khung giờ bình thường, cao điểm, thấp điểm' : `Ban ngày ${gon(S.ty_le_ngay)}%, ban đêm ${gon(100 - S.ty_le_ngay)}%`],
    ['Công suất đã chọn (tab 2)', `${so(t.kwp, 2)} kWp, ${so(t.so_tam)} tấm ${gon(tamPin().w)} Wp`],
    S.he === 'hybrid' && ['Pin lưu trữ dùng được', so(t.pin_dung, 1) + ' kWh'],
  ].filter(Boolean);
}

function bangNguon(t) {
  const dong = ds => ds.map(([a, b]) => `<tr><td style="width:45%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');
  $('th-nguon').innerHTML = dong(nguonTai(t));
  const kw = invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), b = tim('bess', S.bess), n = t.nam_can_bang;
  $('th-homer').innerHTML = dong([
    ['Electric Load, Scaled annual average', so(t.tb_ngay, 2) + ' kWh/ngày (giữ nguyên số HOMER tự tính)'],
    ['PV, Capacity', so(t.kwp, 2) + ' kW'],
    ['PV, Derating factor', gon(S.pr) + '% (đã gộp mọi tổn thất; nếu khai riêng nhiệt độ hay hiệu suất inverter thì tăng số này)'],
    ['Converter, Capacity', kw ? so(kw, 1) + ' kW' : 'Chọn inverter ở tab 3'],
    ...(S.he === 'hybrid' && b ? [['Storage', `${S.bess_sl} × ${b.ten}, dùng được ${so(t.pin_dung, 1)} kWh`]] : []),
    ['Location', S.toa_do ? `${S.toa_do.vi.toFixed(4)}, ${S.toa_do.kinh.toFixed(4)}` : 'Chọn vị trí ở tab 4'],
  ]);
  $('th-can').innerHTML = the([['Điện mặt trời cả năm', so(n.nang) + ' kWh'], ['Mua từ lưới cả năm', so(n.mua) + ' kWh'], ['Điện dư cả năm', so(n.du) + ' kWh'], ['Phần tải không phải mua từ lưới', so((1 - n.mua / t.nam) * 100) + '%', 'noi']]);
}

// ---------- Lịch làm việc trong tuần và ngày nghỉ lễ ----------
const THU = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const nhuan = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Ngày thứ n (từ 0) của năm mô phỏng; năm nhuận bỏ 29/2 để đủ 8760 giờ. */
const ngayCua = (n, nam) => new Date(Date.UTC(nam, 0, 1 + n + (nhuan(nam) && n >= 59 ? 1 : 0)));
const thuCua = d => (d.getUTCDay() + 6) % 7;
const ngayNghi = () => new Set(TAI?.lich?.le || []);
function veLich() {
  const L = TAI.lich, nam = L.nam, le = ngayNghi();
  $('th-nam').innerHTML = tuyChon([['', S.nguon_tai === 'tho' ? 'Tự động: năm của số đo' : 'Tự động: 2007'], ...DM.tai_8760.nam.map(n => [n, n === 2007 ? '2007 (1/1 là thứ Hai)' : String(n)])], S.nam_lich ?? '');
  $('th-thu').innerHTML = THU.map((t, i) => `<button type="button" data-thu="${i}" aria-pressed="${!!S.lam_viec[i]}">${t}</button>`).join('');
  let s = '';
  for (let m = 0; m < 12; m++) {
    const n = m === 1 ? 28 : new Date(Date.UTC(nam, m + 1, 0)).getUTCDate(), dau = thuCua(new Date(Date.UTC(nam, m, 1)));
    s += `<div class="lich-thang"><b>Tháng ${m + 1}/${nam}</b><div class="luoi">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(t => `<span>${t}</span>`).join('')}${'<i></i>'.repeat(dau)}`;
    for (let d = 1; d <= n; d++) {
      const w = (dau + d - 1) % 7, k = `${m + 1}-${d}`, l = le.has(k) ? 'le' : S.lam_viec[w] ? '' : 'nghi';
      s += `<button type="button" data-ngay="${k}" class="${l}" aria-pressed="${le.has(k)}" title="${THU[w]} ${d}/${m + 1}/${nam}: ${l === 'le' ? 'nghỉ lễ' : l ? 'nghỉ trong tuần' : 'làm việc'}">${d}</button>`;
    }
    s += '</div></div>';
  }
  $('th-lich').innerHTML = s;
  $('th-le-dem').textContent = `Năm ${nam}: ${le.size} ngày nghỉ lễ, Tết${L.mac_dinh ? ' (theo Bộ luật Lao động, có nghỉ bù)' : ' (đã sửa tay)'}; ${S.lam_viec.filter(Boolean).length} ngày làm việc mỗi tuần`;
  $('th-csv-ghi').textContent = `File CSV có 8760 dòng, mỗi dòng là công suất trung bình một giờ (kW), bắt đầu 0h ngày 1/1/${nam} (${THU[L.thu_dau].toLowerCase()})${nhuan(nam) ? ', đã bỏ ngày 29/2 để đủ 8760 giờ' : ''}. Trong HOMER Pro: Load, Electric, chọn Import rồi mở file này.`;
}
// ---------- Các bước xử lý số đo thô ----------
const dat = d => d == null ? '' : d ? '<span class="kt-dat">Đạt</span>' : '<span class="kt-sai">Cần xem</span>';
const buoc = (so_buoc, ten, noi) => `<details class="buoc-xl" open><summary>Bước ${so_buoc}. ${ten}</summary>${noi}</details>`;
const ds = a => `<ul>${a.filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const TEN_CACH = { mau_thu: 'Mẫu 24 giờ theo từng thứ: mỗi giờ là trung bình công suất giờ đó của các ngày đo cùng thứ (giống cách xử lý tay trong Excel)', chuan: 'Ngày điển hình = điện năng chuẩn hóa × dạng trung bình của tháng và thứ đó', ghep: 'Ghép ngày đo thật cùng loại, cùng tháng (ưu tiên cùng thứ)' };
const isoTuVN = s => { const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
const boNgay = () => (S.bo_ngay || '').split(/[,;\s]+/).map(isoTuVN).filter(Boolean);
/** Điện năng hóa đơn 12 tháng để hiệu chỉnh: nhập tay, hoặc lấy từ hóa đơn đã đọc (cùng tháng nhiều năm thì trung bình). */
function hoaDon12() {
  if (Array.isArray(S.dc_thang)) return S.dc_thang;
  const ra = Array(12).fill(null), dem = Array(12).fill(0);
  for (const h of S.doi_chieu?.thang || []) if (h.thang >= 1 && h.thang <= 12 && h.kwh > 0) { ra[h.thang - 1] = (ra[h.thang - 1] || 0) + h.kwh; dem[h.thang - 1]++; }
  return ra.map((x, i) => x == null ? null : Math.round(x / dem[i]));
}
function veBuoc(t) {
  const o = t.tho, coTho = !!o && o.kieu !== 'thang';
  $('th-tho-o').hidden = !coTho;
  if (!coTho) return;
  const dc = S.doi_chieu || { thang: [], kwh: 0 };
  $('th-cach').value = S.cach_dung;
  $('th-hc').value = S.hieu_chinh;
  $('th-dc-o').hidden = S.hieu_chinh !== 'nam';
  $('th-dc-thang-o').hidden = S.hieu_chinh !== 'thang';
  if (document.activeElement !== $('th-dc-kwh')) $('th-dc-kwh').value = dc.kwh ? so(dc.kwh) : '';
  if (!$('th-dc-thang-o').contains(document.activeElement)) {
    const h = hoaDon12();
    $('th-dc-thang').innerHTML = h.map((x, i) => `<label>Tháng ${i + 1}<input inputmode="numeric" data-thang="${i}" value="${x == null ? '' : so(x)}"></label>`).join('');
  }
  if (document.activeElement !== $('th-bo')) $('th-bo').value = S.bo_ngay || '';
  const c = o.lam_sach || {}, b2 = o.buoc2, b3 = o.buoc3, b4 = o.buoc4, b5 = o.buoc5;
  const h1 = ds([c.gop,
    c.giu ? `Giữ nguyên mọi số đo, không bỏ giờ vọt cao (phát hiện ${so(c.ky_di)} giờ vọt cao, ${so(c.mat_so)} giờ bằng 0 giữa hai giờ có tải; xem danh sách ở tab 1)`
      : `Đã bỏ ${so(c.ky_di)} giờ vọt cao bất thường, ${so(c.mat_so)} giờ mất số, ${so(c.dung_so)} ngày công tơ đứng số; nội suy ${so(c.noi_suy)} giờ`,
    c.thieu_mot_phan && `${so(c.thieu_mot_phan)} giờ thiếu một phần số đo: lấy trung bình các số đo có trong giờ`,
    c.trong && `${so(c.trong)} giờ không có số đo nào: bỏ qua, mẫu của giờ đó lấy trung bình các ngày cùng thứ`,
    `${so(o.ngay_dung)} ngày có số đo được dùng` + (b3.bo_ngay.length ? `; bỏ ${b3.bo_ngay.length} ngày theo lựa chọn: ${b3.bo_ngay.map(ngayVN).join(', ')}` : '')]);
  const mau = b2.mau ? `<details><summary>Xem mẫu 24 giờ (kW)</summary><div class="cuon"><table class="bang"><tr><th>Giờ</th>${Object.keys(b2.mau).map(k => `<th class="so">${k}</th>`).join('')}</tr>`
    + Array.from({ length: 24 }, (_, h) => `<tr><td>${h}h</td>${Object.values(b2.mau).map(v => `<td class="so">${so(v[h], 1)}</td>`).join('')}</tr>`).join('') + '</table></div></details>' : '';
  const h2 = `<p class="ghi-chu">${b2.cach === 'mau_thu' ? 'Mẫu 24 giờ của mỗi thứ = trung bình công suất từng giờ của các ngày đo cùng thứ (ngày lễ đo được không tính vào). Cột cuối là điện năng của thứ đó so với trung bình ngày làm việc.' : 'Mỗi ngày đo tách thành điện năng cả ngày và dạng trong ngày (tổng bằng 1). Hệ số tuần là điện năng của thứ đó chia cho mức trung bình ngày làm việc cùng tháng.'}</p>`
    + `<div class="cuon"><table class="bang"><tr><th>Thứ</th><th>Theo lịch</th><th class="so">Số ngày đo</th><th class="so">kWh/ngày</th><th class="so">So với ngày làm việc</th></tr>${b2.tuan.map(x => `<tr><td>${x.thu}</td><td>${x.lam ? 'Làm việc' : 'Nghỉ'}</td><td class="so">${so(x.so_ngay)}</td><td class="so">${x.kwh == null ? '' : so(x.kwh, 1)}</td><td class="so">${x.he_so == null ? '' : so(x.he_so, 3)}</td></tr>`).join('')}</table></div>`
    + mau + ds([...b2.muc.map(x => `${x.ten}: ${so(x.kwh, 1)} kWh/ngày${x.co_so_do ? '' : ' (không có số đo, lấy thay thế)'}`), `Một tuần theo mẫu: ${so(b2.tuan_dien_hinh)} kWh`, ...b2.thay_the,
      b2.thang_muon.length && `Tháng ${b2.thang_muon.join(', ')} không có số đo: dùng cùng mẫu, mức điện lấy theo hóa đơn ở bước 5 (nếu không hiệu chỉnh thì nhân hệ số mùa)`]);
  const h3 = ds([...b3.lop.map(x => `${x.ten}: ${so(x.so_ngay)} ngày đo`), `Lịch năm ${t.lich.nam}: ngày lễ, Tết dùng mẫu ngày lễ; lễ rơi vào ngày nghỉ hằng tuần thì giữ mẫu của thứ đó`,
    b3.le_do.length && `Ngày lễ trong số đo: ${b3.le_do.join(', ')}`,
    b3.so_dot_xuat && `${so(b3.so_dot_xuat)} ngày làm việc dùng dưới 40% mức thường, coi là nghỉ đột xuất: ${b3.dot_xuat.map(ngayVN).join(', ')}`, ...b3.lech_tuan]);
  const h4 = ds([TEN_CACH[b4.cach], `Tải sơ bộ cả năm ${so(b4.nam)} kWh, đỉnh ${so(b4.dinh, 1)} kW`]);
  const h5 = b5.kieu === 'khong' ? ds(['Không hiệu chỉnh: tải giữ đúng mức số đo. Chọn hiệu chỉnh theo hóa đơn ở trên để từng tháng khớp điện năng hóa đơn.'])
    : ds([b5.kieu === 'nam' ? `Hệ số ${so(b5.he_so_tb, 3)} cho mọi giờ, để tổng năm bằng ${so(b5.muc_tieu)} kWh (${so(b5.muc_tieu / 12)} kWh/tháng)` : 'Hệ số tháng = điện năng hóa đơn tháng ÷ điện năng tải sơ bộ của tháng; tháng chưa có hóa đơn nhân hệ số chung'])
      + `<div class="cuon"><table class="bang"><tr><th>Tháng</th><th class="so">Tải sơ bộ (kWh)</th>${b5.kieu === 'thang' ? '<th class="so">Hóa đơn (kWh)</th>' : ''}<th class="so">Hệ số</th><th class="so">Sau hiệu chỉnh (kWh)</th></tr>${b5.thang.map(x => `<tr><td>${x.thang}</td><td class="so">${so(x.so_bo)}</td>${b5.kieu === 'thang' ? `<td class="so">${x.hoa_don == null ? '' : so(x.hoa_don)}</td>` : ''}<td class="so">${so(x.he_so, 4)}</td><td class="so">${so(x.sau)}</td></tr>`).join('')}</table></div>`;
  const h6 = `<div class="cuon"><table class="bang"><tr><th>Hạng mục</th><th>Kết quả</th><th></th></tr>${o.kiem_tra.map(x => `<tr><td>${esc(x.ten)}</td><td>${esc(x.ket_qua)}</td><td>${dat(x.dat)}</td></tr>`).join('')}</table></div>`;
  $('th-buoc').innerHTML = buoc(1, 'Số đo: gộp theo giờ, điểm kỳ dị, giờ thiếu', h1) + buoc(2, 'Chuẩn hóa tiêu thụ theo ngày, tuần', h2) + buoc(3, 'Ghép thông tin ngày nghỉ, lễ', h3)
    + buoc(4, 'Tính tải sơ bộ từ số liệu đã chuẩn hóa', h4) + buoc(5, 'Hiệu chỉnh theo hóa đơn', h5) + buoc(6, 'Kiểm tra lại toàn bộ', h6);
}
/** Cảnh báo tải sai cỡ: hiệu chỉnh theo hóa đơn lệch quá xa số đo, hoặc tải quá nhỏ so với điện mặt trời của hệ đã chọn. */
export function canhBaoTai(t) {
  const ra = [], b5 = t.tho?.buoc5;
  if (b5 && b5.kieu !== 'khong' && (b5.he_so_tb < 0.1 || b5.he_so_tb > 10))
    ra.push(`Bước 5 đang nhân tải đo được với ${so(b5.he_so_tb, b5.he_so_tb < 0.1 ? 5 : 1)}: điện năng hóa đơn nhập vào lệch hơn 10 lần so với số đo, tải 8760 giờ chỉ còn ${so(t.nam)} kWh/năm. Hãy kiểm tra các ô điện năng hóa đơn ở Bước 5 (gõ 67.500 hoặc 67500 cho 67 nghìn kWh; bản trước hiểu nhầm 67.500 thành 67,5).`);
  const nang = t.nam_can_bang?.nang;
  if (nang > 3 * t.nam) ra.push(`Tải cả năm ${so(t.nam)} kWh nhỏ hơn nhiều so với ${so(nang)} kWh điện mặt trời của hệ ${so(t.kwp, 2)} kWp. Kiểm tra lại dữ liệu tải ở tab 1 và Bước 5 trước khi xuất file cho HOMER.`);
  return ra;
}
async function tinh() {
  const toi = ++luot;
  $('th-mua').value = S.mua;
  $('th-dao').value = S.dao_dong;
  $('th-dao').nextElementSibling.textContent = `±${S.dao_dong}%`;
  let t;
  try { t = await goi('tai-8760', { ...yeuCau(), wp: tamPin().w, pin_dung: dungPin(), hd_thang: S.hd_thang, nguon_tai: S.nguon_tai, tho: S.nguon_tai === 'tho' ? S.tho : null, kieu_tai: S.kieu_tai, mua: S.mua, dao_dong: S.dao_dong,
    lam_viec: S.lam_viec, ngay_nghi: S.ngay_nghi && !Array.isArray(S.ngay_nghi) ? S.ngay_nghi : null, nam_lich: S.nam_lich ?? null, cach_dung: S.cach_dung,
    hieu_chinh: S.hieu_chinh, doi_chieu: S.doi_chieu, dc_thang: S.hieu_chinh === 'thang' ? hoaDon12() : null, bo_ngay: boNgay() }); } catch (e) { if (toi === luot) baoLoi(e.message); return; }
  if (toi !== luot) return;
  TAI = t.trong ? null : t;
  $('th-ra').hidden = !TAI;
  $('th-trong').innerHTML = TAI ? canhBao(canhBaoTai(TAI)) : canhBao([t.thieu_tho ? 'Tab 1 đang chọn nguồn Dữ liệu đo thô nhưng chưa có file. Hãy tải file đo ở tab 1, hoặc chọn nguồn Hóa đơn hoặc tiền điện.' : 'Nhập dữ liệu ở tab 1 để giả lập tải.']);
  document.dispatchEvent(new Event('tai-xong'));
  if (!TAI) return;
  const D = DM.tai_8760.kieu;
  $('th-kieu').innerHTML = tuyChon([['', `Tự chọn: ${D[t.tu_dong]}`], ...Object.entries(D)], S.kieu_tai);
  bangNguon(t);
  veLich();
  veBuoc(t);
  $('th-kieu').closest('label').hidden = $('th-dao').closest('label').hidden = t.tho?.kieu === 'gio';     // số đo từng giờ đã có dạng tải thật
  let t5 = 120;
  while (thuCua(ngayCua(t5, t.lich.nam))) t5++;          // thứ Hai đầu tiên của tháng 5
  $('th-so').innerHTML = the([['Điện năng cả năm', so(t.nam) + ' kWh'], ['Trung bình mỗi ngày', so(t.tb_ngay, 1) + ' kWh'], [`Công suất đỉnh, lúc ${t.dinh_luc}`, so(t.dinh, le(t.dinh)) + ' kW'], ['Hệ số tải', so(t.he_so_tai, 2)]]);
  $('th-bieu-do').innerHTML = bieuDoTai(t) + '<h3>Một tuần tháng 5, từ thứ Hai (kW)</h3>' + duong([['Tải tiêu thụ', t.tai], [`Điện mặt trời ${so(t.kwp, 2)} kWp`, t.can_bang.nang], ['Mua từ lưới', t.can_bang.mua]].map(([n, d]) => [n, d.slice(t5 * 24, (t5 + 7) * 24)]), ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((n, i) => [i * 24 + 12, n]), 'Tải từng giờ trong một tuần');
}

const luuVaTinh = () => { luu(); tinh(); };
function taiCsv() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([TAI.tai.map(v => v.toFixed(4)).join('\r\n')], { type: 'text/csv' }));     // một cột, không tiêu đề, dấu chấm thập phân
  a.download = `tai_homer_8760_${TAI.tho ? 'so-do_' : ''}${Math.round(TAI.nam / 12)}kWh-thang.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function taiChiTiet() {
  const THU = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'], c = TAI.can_bang, pin = S.he === 'hybrid';
  const dong = TAI.tai.map((v, i) => {
    const n = Math.floor(i / 24), h = i % 24, d = ngayCua(n, TAI.lich.nam);
    return [i + 1, d.getUTCMonth() + 1, d.getUTCDate(), THU[thuCua(d)], h, v, c.nang[i], c.mua[i], c.du[i], ...(pin ? [c.pin[i]] : [])];
  });
  taiExcel(`can_bang_8760_${TAI.kwp.toFixed(2)}kWp.xlsx`, { 'Nguon so lieu': nguonTai(TAI), 'Tai 8760': [['Giờ thứ', 'Tháng', 'Ngày', 'Thứ', 'Giờ bắt đầu', 'Tải (kW)', `Điện mặt trời ${so(TAI.kwp, 2)} kWp (kW)`, 'Mua từ lưới (kW)', 'Điện dư (kW)', ...(pin ? ['Điện trong pin cuối giờ (kWh)'] : [])], ...dong], 'Theo thang': [['Tháng', 'kWh'], ...TAI.thang.map((v, i) => [i + 1, Math.round(v * 10) / 10])],
    ...(TAI.tho?.buoc2?.mau ? { 'Mau 24 gio': [['Giờ', ...Object.keys(TAI.tho.buoc2.mau).map(k => k + ' (kW)')], ...Array.from({ length: 24 }, (_, h) => [h, ...Object.values(TAI.tho.buoc2.mau).map(v => v[h])])] } : {}),
    ...(TAI.tho?.buoc5 ? { 'Hieu chinh thang': [['Tháng', 'Tải sơ bộ (kWh)', 'Hóa đơn (kWh)', 'Hệ số', 'Sau hiệu chỉnh (kWh)'], ...TAI.tho.buoc5.thang.map(x => [x.thang, x.so_bo, x.hoa_don ?? '', x.he_so, x.sau])] } : {}),
    ...(TAI.tho?.kiem_tra ? { 'Kiem tra': [['Hạng mục', 'Kết quả', 'Đạt'], ...TAI.tho.kiem_tra.map(x => [x.ten, x.ket_qua, x.dat == null ? '' : x.dat ? 'Đạt' : 'Cần xem'])] } : {}) });
}

export function khoiTao() {
  $('th-mua').innerHTML = tuyChon(Object.entries(DM.tai_8760.mua), S.mua);
  $('th-kieu').addEventListener('change', e => { S.kieu_tai = e.target.value; luuVaTinh(); });
  $('th-mua').addEventListener('change', e => { S.mua = e.target.value; luuVaTinh(); });
  $('th-dao').addEventListener('input', e => { S.dao_dong = Number(e.target.value); luuVaTinh(); });
  $('th-sua1').onclick = () => moTab('dien');
  $('th-sua2').onclick = () => moTab('congsuat');
  $('th-csv').onclick = taiCsv;
  $('th-thu').addEventListener('click', e => {
    const b = e.target.closest('[data-thu]');
    if (!b) return;
    const i = Number(b.dataset.thu);
    if (S.lam_viec[i] && S.lam_viec.filter(Boolean).length === 1) return;       // giữ ít nhất một ngày làm việc
    S.lam_viec = S.lam_viec.map((x, j) => j === i ? !x : x);
    if (TAI?.lich?.mac_dinh) S.ngay_nghi = null;       // lịch lễ mặc định tính lại ngày nghỉ bù
    veLich(); luuVaTinh();
  });
  $('th-lich').addEventListener('click', e => {
    const b = e.target.closest('[data-ngay]');
    if (!b) return;
    const le = ngayNghi();
    le.has(b.dataset.ngay) ? le.delete(b.dataset.ngay) : le.add(b.dataset.ngay);
    S.ngay_nghi = { nam: TAI.lich.nam, ds: [...le] };
    veLich(); luuVaTinh();
  });
  $('th-le-goc').onclick = () => { S.ngay_nghi = null; luuVaTinh(); };
  $('th-le-xoa').onclick = () => { S.ngay_nghi = { nam: TAI.lich.nam, ds: [] }; luuVaTinh(); };
  $('th-nam').addEventListener('change', e => { S.nam_lich = e.target.value ? Number(e.target.value) : null; S.ngay_nghi = null; luuVaTinh(); });
  $('th-bo').addEventListener('change', e => { S.bo_ngay = e.target.value; luuVaTinh(); });
  $('th-dc-thang').addEventListener('change', e => {
    const o = e.target.closest('[data-thang]');
    if (!o) return;
    const h = hoaDon12().slice();
    h[Number(o.dataset.thang)] = soNguyen(o.value);
    S.dc_thang = h; luuVaTinh();
  });
  $('th-cach').addEventListener('change', e => { S.cach_dung = e.target.value; luuVaTinh(); });
  $('th-hc').addEventListener('change', e => { S.hieu_chinh = e.target.value; luuVaTinh(); });
  $('th-dc-kwh').addEventListener('change', e => { S.doi_chieu = { thang: S.doi_chieu?.thang || [], kwh: soNguyen(e.target.value) || 0 }; luuVaTinh(); });
  $('th-excel').onclick = taiChiTiet;
  const neuMo = () => { if (['trang-homer', 'trang-baocao'].some(t => $(t).classList.contains('mo-ra'))) tinh(); };
  khiCoKetQua(neuMo);
  document.addEventListener('mo-tab', () => { if (KQ.r) neuMo(); });
}
