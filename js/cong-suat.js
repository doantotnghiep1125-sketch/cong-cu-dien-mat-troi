// Tab 2: biểu giá, công suất, tiền điện tiết kiệm
import { doiSo } from './hieu-ung.js';
import { tamHomer } from './homer.js';
import { $, S, DM, KQ, esc, so, gon, tien, ds, tamPin, tuyChon, the, canhBao, doi, khiCoKetQua } from './chung.js';

const TU_NHAP = 'Tự nhập đơn giá (nhà trọ, khác)';

export function danhSachChon() {
  const B = DM.bieu_gia;
  if (!B.sinh_hoat.includes(S.bieu)) S.bieu = B.sinh_hoat[0];
  $('cs-bieu').innerHTML = tuyChon(B.sinh_hoat.map(x => [x, x]), S.bieu);
  const nhom = S.loai === 'mot_gia' ? [...Object.keys(B.mot_gia), TU_NHAP] : Object.keys(B.ba_gia);
  if (!nhom.includes(S.nhom)) S.nhom = nhom[0];
  $('cs-nhom').innerHTML = tuyChon(nhom.map(x => [x, x]), S.nhom);
  const cap = (S.loai === 'mot_gia' ? B.mot_gia : B.ba_gia)[S.nhom] || [];
  if (!cap.includes(S.cap)) S.cap = cap[0] || '';
  $('cs-cap').innerHTML = tuyChon(cap.map(x => [x, x]), S.cap);
  $('cs-o-cap').hidden = S.loai === 'sinh_hoat' || !cap.length;
  $('cs-o-gia').hidden = !(S.loai === 'mot_gia' && S.nhom === TU_NHAP);
  $('cs-o-phan').hidden = !(S.loai === 'ba_gia' && S.kieu !== 'khung');
  $('cs-pct-bt').textContent = `Giờ bình thường là phần còn lại: ${100 - S.pct_cd - S.pct_td}%.`;
  S.ma_pin = tamPin().ma;
  $('cs-pin').innerHTML = tuyChon(ds('tam_pin').map(p => [p.ma, p.ten]), S.ma_pin);
  $('cs-pin-xoa').hidden = !S.rieng.tam_pin.some(p => p.ma === S.ma_pin);
}

export const thongSoPin = p => [`${gon(p.w)} Wp`, p.voc && `Voc ${gon(p.voc)} V`, p.vmp && `Vmp ${gon(p.vmp)} V`, p.isc && `Isc ${gon(p.isc)} A`, p.hieu_suat && `hiệu suất ${gon(p.hieu_suat)}%`, `${gon(p.dai)} × ${gon(p.rong)} mm`, p.bao_hanh && `bảo hành ${p.bao_hanh}`].filter(Boolean).join(', ');

export function bangTietKiem(r, c) {
  return `<thead><tr><th>${esc(r.cot)}</th><th class="so">Đơn giá chưa VAT (đ/kWh)</th><th class="so">Chưa lắp</th><th class="so">Sau khi lắp</th></tr></thead><tbody>` + c.bang.map(b => {
    const giam = b.truoc - b.sau;
    return `<tr class="${giam > .5 ? 'giam' : ''}"><td>${esc(b.ten)}</td><td class="so">${so(b.gia)}</td><td class="so">${so(b.truoc)} kWh</td><td class="so">${so(b.sau)} kWh${giam > .5 ? ` <em>(−${so(giam)})</em>` : ''}</td></tr>`;
  }).join('') + '</tbody>';
}
export const theTien = c => the([['Tiền điện trước khi lắp', tien(c.tien_truoc) + '/tháng'], ['Tiền điện sau khi lắp', tien(c.tien_sau) + '/tháng'],
  ['Tiết kiệm mỗi tháng, đã gồm VAT', tien(c.tiet_kiem), 'noi'], ...(c.ban > 0 ? [['Bán điện dư mỗi tháng', tien(c.ban)]] : [])]);

function bieuDo(n) {
  const W = 840, H = 250, L = 50, R = 8, T = 10, D = 26, max = Math.max(...n.tai, ...n.nang, .1) * 1.08;
  const x = i => L + i * (W - L - R) / 47, y = v => H - D - v / max * (H - D - T);
  const MAU = [['Tải tiêu thụ', n.tai, '#257de0'], ['Điện mặt trời', n.nang, '#e0631f'], ['Mua từ lưới', n.mua, '#0a9479']];
  const buoc = [1, 2, 2.5, 5, 10].map(m => m * 10 ** Math.floor(Math.log10(max / 4))).find(b => max / b <= 5);
  let s = '';
  for (let v = 0; v <= max; v += buoc) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e8f1"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${gon(v)}</text>`;
  for (let h = 0; h < 24; h += 3) s += `<text x="${x(h * 2)}" y="${H - 8}" text-anchor="middle">${h}h</text>`;
  s += MAU.map(([, d, m]) => `<polyline pathLength="1" fill="none" stroke="${m}" stroke-width="2" stroke-linejoin="round" points="${d.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('');
  $('cs-bieu-do').innerHTML = `<div class="chu-giai">${MAU.map(m => `<span><i style="background:${m[2]}"></i>${m[0]} (kW)</span>`).join('')}<span id="cs-re"></span></div>
    <svg viewBox="0 0 ${W} ${H}" font-size="12" fill="#53627b" role="img" aria-label="Công suất tải, điện mặt trời và điện mua từ lưới trong ngày">${s}<line id="cs-vach" y1="${T}" y2="${H - D}" stroke="#7c8ca6" visibility="hidden"/></svg>`;
  const svg = $('cs-bieu-do').querySelector('svg');
  svg.onpointermove = e => {
    const b = svg.getBoundingClientRect(), i = Math.min(47, Math.max(0, Math.round(((e.clientX - b.left) * W / b.width - L) / (W - L - R) * 47)));
    $('cs-vach').setAttribute('x1', x(i)); $('cs-vach').setAttribute('x2', x(i)); $('cs-vach').setAttribute('visibility', 'visible');
    $('cs-re').textContent = `Lúc ${Math.floor(i / 2)}h${i % 2 ? '30' : '00'}: ${MAU.map(m => gon(m[1][i])).join(' / ')}`;
  };
  svg.onpointerleave = () => { $('cs-vach').setAttribute('visibility', 'hidden'); $('cs-re').textContent = ''; };
}

function ve(r) {
  danhSachChon();
  const p = tamPin();
  $('cs-pin-thong-so').textContent = thongSoPin(p);
  $('cs-nguon').textContent = S.kieu === 'tien' ? tien(S.tien) + '/tháng' : so(S.kieu === 'khung' ? S.kwh_BT + S.kwh_CD + S.kwh_TD : S.kwh) + ' kWh/tháng';
  $('cs-cach').textContent = S.cach === 'gio' ? 'Chỉ tính phần điện mặt trời dùng đúng lúc phát ra hoặc lấy từ pin lưu trữ. Điện dư tính riêng.'
    : 'Coi như điện dư ban ngày được trừ hết vào điện dùng lúc khác trong tháng. Cách này cho số tiết kiệm cao hơn thực tế, vì EVN không trừ ngang số kWh.';
  for (const id of ['cs-o-ngay', 'cs-so-lieu', 'cs-tien']) $(id).hidden = r.trong;
  if (r.trong) { $('cs-canh-bao').innerHTML = canhBao(['Nhập tiền điện hoặc điện năng ở tab 1 để bắt đầu tính.']); $('cs-bang').innerHTML = ''; return; }
  const c = r.so_bo;
  doiSo($('cs-de-xuat'), so(r.de_xuat, 1) + ' kWp');
  $('cs-ly-do').textContent = S.he === 'hybrid' ? `Đủ cho ban ngày và ${S.bu}% ban đêm` : S.muc_tieu === 'tong' ? `Sản lượng bằng ${gon(S.phu)}% điện dùng cả tháng (${so(r.tong)} kWh)` : `Đủ cho điện dùng ban ngày (${so(r.ngay)} kWh/tháng)`;
  doiSo($('cs-lap'), so(r.kwp, 2) + ' kWp');
  $('cs-cong-thuc').textContent = `${so(r.tam)} tấm × ${gon(p.w)} Wp = ${so(r.tam * p.w)} Wp`;
  if (document.activeElement !== $('cs-so-tam')) $('cs-so-tam').value = r.tam;
  const hm = tamHomer();
  $('cs-tam-tu-dong').disabled = S.so_tam == null;
  $('cs-so-tam').disabled = $('cs-tam-tu-dong').hidden = !!hm;
  $('cs-lap-nhan').textContent = hm ? 'Công suất lắp đặt (kết quả HOMER)' : 'Công suất lắp tạm tính (chờ HOMER)';
  $('cs-homer-ghi').textContent = hm ? 'Số tấm đang lấy theo phương án HOMER ở tab 6. Muốn đổi, chọn phương án khác ở tab 6 hoặc bỏ kết quả HOMER.' : 'Công suất ở đây chỉ để ước tính sơ bộ và lập báo giá tạm. Công suất lắp đặt chính thức là kết quả HOMER ở tab 6.';
  $('cs-so-lieu').innerHTML = the([['Điện ban ngày / ban đêm', `${so(r.ngay)} / ${so(r.dem)} kWh`], ['Số tấm pin', `${so(r.tam)} tấm`], ['Sản lượng dự kiến', `${so(c.san_luong)} kWh/tháng`], ['Tự dùng được', `${so(c.tu_dung)} kWh/tháng`],
    ['Dải công suất inverter phù hợp', `${so(r.kwp * .8, 1)} – ${so(r.kwp * 1.2, 1)} kW`], S.he === 'hybrid' ? ['Pin lưu trữ cần có (phần dùng được)', `${so(r.pin_goi_y, 1)} kWh`] : ['Điện dư', `${so(c.du)} kWh/tháng`]]);
  $('cs-canh-bao').innerHTML = S.cach === 'gio' && c.du > .15 * c.san_luong ? canhBao([`Điện dùng ban ngày khoảng ${so(r.ngay)} kWh, hệ thống phát ${so(c.san_luong)} kWh: ${so(c.du / c.san_luong * 100)}% sản lượng phát ra lúc tải không dùng hết. Phần này chỉ có giá trị nếu bán được lên lưới hoặc lưu vào pin, nên chưa tính vào tiền tiết kiệm.${S.he === 'luoi' ? ' Muốn dùng hết, hãy chọn Hybrid hoặc đề xuất theo điện ban ngày.' : ''}`]) : '';
  $('cs-o-ngay').hidden = !c.ngay;
  if (c.ngay) bieuDo(c.ngay);
  $('cs-bang').innerHTML = bangTietKiem(r, c);
  $('cs-tien').innerHTML = theTien(c);
}

export function khoiTao() {
  khiCoKetQua(ve);
  $('cs-so-tam').addEventListener('input', e => { const n = Math.floor(Number(e.target.value)); if (n >= 1) { S.so_tam = n; doi(); } });
  $('cs-so-tam').addEventListener('blur', e => { if (KQ.r && !KQ.r.trong) e.target.value = S.so_tam ?? KQ.r.tam; });
  $('cs-tam-tu-dong').onclick = () => { S.so_tam = null; doi(); };
  $('cs-pin-xoa').onclick = () => { S.rieng.tam_pin = S.rieng.tam_pin.filter(p => p.ma !== S.ma_pin); S.ma_pin = ''; doi(); };
}
