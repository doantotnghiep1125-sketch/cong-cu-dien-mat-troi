// Tab 7: báo cáo cho khách hàng, để in hoặc lưu PDF.
// Có kết quả HOMER (tab 6) thì dùng số của HOMER; chưa có thì in bản sơ bộ theo ước tính nhanh của tab 1 đến 4.
import { $, S, KQ, esc, so, gon, tien, tim, tamPin, canhBao, khiCoKetQua, luu } from './chung.js';
import { bangTietKiem, thongSoPin } from './cong-suat.js';
import { BAO_GIA, VAT_TU, hoanVon, thieuGia, invDangChon } from './bao-gia.js';
import { nhanDay } from './vat-tu.js';
import { SO_DO } from './bo-tri.js';
import { baoCaoTieuChuan } from './tieu-chuan.js';
import { TAI, bieuDoTai, nguonTai, duong, khung, truc, MAU } from './tai-homer.js';
import { BC, phuongAn, kwpToiDa, maiDung } from './homer.js';
import { danhDau } from './yeu-cau.js';

const hang = ds => `<table class="bang">${ds.filter(Boolean).map(([a, b, l]) => `<tr class="${l || ''}"><td style="width:45%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`;
const THANG = Array.from({ length: 12 }, (_, i) => 'T' + (i + 1));
const trieu = x => Math.abs(x) >= 1e9 ? so(x / 1e9, 2) + ' tỷ đ' : Math.abs(x) >= 1e6 ? so(x / 1e6, 1) + ' triệu đ' : tien(x);
const kh = () => (S.kh ||= { ten: '', dia_chi: '', don_vi: '' });

/** Cột đôi theo tháng: [[tên, 12 số, màu], ...]. */
function cotDoi(ds, nhan, dv) {
  const W = 840, H = 220, L = 60, D = 26, T = 10, max = Math.max(...ds.flatMap(d => d[1]), .01) * 1.08, b = (W - L - 8) / 12, r = b * .7 / ds.length;
  return `<div class="chu-giai">${ds.map(d => `<span><i style="background:${d[2]}"></i>${esc(d[0])}</span>`).join('')}</div>` + khung(W, H, nhan, truc(W, H, L, D, T, max)
    + THANG.map((t, i) => ds.map((d, j) => { const h = d[1][i] / max * (H - D - T); return `<rect x="${L + i * b + b * .15 + j * r}" y="${H - D - h}" width="${r - 1}" height="${h}" rx="2" fill="${d[2]}"><title>${t} - ${esc(d[0])}: ${so(d[1][i])} ${dv}</title></rect>`; }).join('') + `<text x="${L + (i + .5) * b}" y="${H - 8}" text-anchor="middle">${t}</text>`).join(''));
}
/** Dòng tiền cộng dồn theo năm (âm là còn đang thu hồi vốn). */
function dongTien(ds) {
  const W = 840, H = 230, L = 70, D = 26, T = 12, lon = Math.max(...ds, 1), nho = Math.min(...ds, 0), b = (W - L - 8) / ds.length;
  const y = v => T + (lon - v) / (lon - nho) * (H - D - T);
  const moc = [nho, 0, lon].filter((v, i, a) => a.indexOf(v) === i);
  return khung(W, H, 'Tiền tiết kiệm cộng dồn trừ vốn đầu tư',
    moc.map(v => `<line x1="${L}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#7c8ca6' : '#e1e8f1'}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${esc(trieu(v).replace(' đ', ''))}</text>`).join('')
    + ds.map((v, i) => `<rect x="${L + i * b + b * .15}" y="${Math.min(y(v), y(0))}" width="${b * .7}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="2" fill="${v < 0 ? '#c0504d' : '#3b8a2e'}"><title>Năm ${i + 1}: ${trieu(v)}</title></rect>`
      + ((i + 1) % 5 === 0 || i === 0 ? `<text x="${L + (i + .5) * b}" y="${H - 8}" text-anchor="middle">Năm ${i + 1}</text>` : '')).join(''));
}

function dauBaoCao(tieu_de) {
  const k = kh();
  return `<div class="dau-bc"><img class="logo-bc" src="logo.png" width="900" height="516" alt="Moon Energy"><div><h1>${esc(tieu_de)}</h1>
    ${k.ten ? `<p class="ngay">Khách hàng: <b>${esc(k.ten)}</b></p>` : ''}${k.dia_chi ? `<p class="ngay">Công trình: ${esc(k.dia_chi)}</p>` : ''}
    <p class="ngay">Ngày lập: ${new Date().toLocaleDateString('vi-VN')}</p>${k.don_vi ? `<p class="ngay">Đơn vị lập: ${esc(k.don_vi)}</p>` : ''}</div></div>`;
}
const thietBi = () => {
  const r = KQ.r, p = tamPin(), b = tim('bess', S.bess), inv = invDangChon();
  return { r, p, b, inv, hy: S.he === 'hybrid' };
};

/** Dây dẫn và aptomat chọn ở tab 4: chỉ in ở báo cáo sơ bộ và phụ lục cho nhân viên. */
const dayDan = () => VAT_TU ? [['Dây DC', `${nhanDay(VAT_TU.dc)} cáp PV, ${VAT_TU.dc.ns} chuỗi × ${VAT_TU.dc.nt} tấm, sụt áp ${so(VAT_TU.dc.du, 2)}%`],
  ['Dây AC và aptomat tổng', `${nhanDay(VAT_TU.ac)}, ${VAT_TU.ac.loai} ${VAT_TU.ac.cuc} ${VAT_TU.ac.inn} A, sụt áp ${so(VAT_TU.ac.du, 2)}% trên ${gon(S.ac_m)} m`]] : [];

// ---------- Báo cáo từ kết quả HOMER ----------
function baoCaoHomer() {
  const B = BC, n = B.nam, t = B.tien, pa = phuongAn(), { r, p, b, inv, hy } = thietBi();
  const kwp = pa?.pv_kw || r?.kwp || 0;
  const tam = p.w ? Math.round(kwp * 1000 / p.w) : null;
  const moiThang = t.loi_nam / 12;
  const th = B.thang;
  return `${dauBaoCao('Báo cáo giải pháp điện mặt trời mái nhà')}
    <div class="tom-tat">
      <div><span>Công suất lắp đặt</span><b>${gon(kwp)} kWp</b><small>${tam ? `khoảng ${so(tam)} tấm pin` : ''}</small></div>
      <div><span>Tiết kiệm mỗi năm</span><b>${trieu(t.loi_nam)}</b><small>trung bình ${trieu(moiThang)}/tháng</small></div>
      <div><span>Hoàn vốn sau</span><b>${t.hoan_von ? so(t.hoan_von, 1) + ' năm' : '—'}</b><small>${t.von ? 'vốn ' + trieu(t.von) : 'chưa có vốn đầu tư'}</small></div>
      <div><span>Điện mặt trời đáp ứng</span><b>${so(n.dap_ung_pct)}%</b><small>nhu cầu điện cả năm</small></div>
    </div>
    <p class="loi-chinh">Lắp ${gon(kwp)} kWp điện mặt trời, tiền điện của Quý khách giảm từ khoảng <b>${trieu(t.truoc / 12)}</b> xuống còn <b>${trieu(t.sau / 12)}</b> mỗi tháng${t.ban > 0 ? `, chưa kể khoảng ${trieu(t.ban / 12)}/tháng tiền bán điện dư` : ''}.</p>

    <h2>1. Hiện trạng sử dụng điện</h2>
    ${hang([['Điện tiêu thụ cả năm', so(n.tai) + ' kWh (trung bình ' + so(n.tai / 12) + ' kWh/tháng)'], ['Tiền điện cả năm, đã gồm VAT', tien(t.truoc)], S.toa_do && ['Vị trí công trình', `${S.toa_do.vi.toFixed(5)}, ${S.toa_do.kinh.toFixed(5)}`]])}

    <h2>2. Hệ thống lắp đặt (mô phỏng bằng HOMER Pro)</h2>
    ${hang([['Loại hệ thống', hy ? 'Hybrid: có pin lưu trữ, vẫn có điện khi lưới mất (theo dung lượng pin)' : 'Hòa lưới: dùng điện mặt trời trước, thiếu thì lấy điện lưới tự động'],
      ['Công suất tấm pin', `${gon(kwp)} kWp${tam ? `, khoảng ${so(tam)} tấm ${p.ten}` : ''}`],
      kwpToiDa() > 0 && ['Mái nhà lắp tối đa được', `${gon(kwpToiDa())} kWp`],
      ['Inverter', pa?.bo_doi_dien && !S.homer?.toi_uu?.theo_ty ? `${gon(pa.bo_doi_dien)} kW${inv.length ? ` (${inv.map(x => `${x.sl} × ${x.v.ten}`).join('; ')})` : ''}` : inv.map(x => `${x.sl} × ${x.v.ten}`).join('; ') || 'Theo thiết kế'],
      hy && b && ['Pin lưu trữ', `${S.bess_sl} × ${b.ten}`],
      p.bao_hanh && ['Bảo hành tấm pin', p.bao_hanh]])}
    ${maiDung().length ? `<p class="ghi-chu">Diện tích mái sử dụng: ${so(maiDung().reduce((a, m) => a + (m.dung_duoc_m2 || 0), 0))} m² trên ${maiDung().length} mặt mái.</p>` : ''}
    ${SO_DO ? `<h3>Sơ đồ bố trí tấm pin</h3>${SO_DO.html}` : ''}
    ${baoCaoTieuChuan()}

    <h2>3. Điện mặt trời tạo ra và sử dụng</h2>
    ${hang([['Điện mặt trời sản xuất cả năm', so(n.pv) + ' kWh'], ['Phần nhà mình dùng trực tiếp', `${so(n.tu_dung)} kWh, đáp ứng ${so(n.dap_ung_pct)}% nhu cầu điện`], ['Vẫn mua từ lưới EVN', so(n.mua) + ' kWh/năm'], n.ban > 1 && ['Điện dư phát lên lưới', so(n.ban) + ' kWh/năm']])}
    ${th.pv ? `<h3>Từng tháng (kWh)</h3>${cotDoi([['Điện tiêu thụ', th.tai, MAU[0]], ['Điện mặt trời', th.pv, MAU[1]], ['Mua từ lưới', th.mua, MAU[2]]], 'Điện tiêu thụ, điện mặt trời và điện mua lưới từng tháng', 'kWh')}` : ''}
    ${B.ngay.pv ? `<h3>Một ngày trung bình (kW)</h3>${duong([['Điện tiêu thụ', B.ngay.tai], ['Điện mặt trời', B.ngay.pv], ['Mua từ lưới', B.ngay.mua]], [0, 3, 6, 9, 12, 15, 18, 21].map(h => [h, h + 'h']), 'Công suất trung bình theo giờ trong ngày')}
      <p class="ghi-chu">Ban ngày điện mặt trời gánh phần lớn nhu cầu nên điện mua lưới giảm mạnh; buổi tối và ban đêm ${hy ? 'dùng điện từ pin lưu trữ, hết pin mới lấy điện lưới' : 'vẫn dùng điện lưới như bình thường'}.</p>` : ''}

    <h2>4. Tiền điện trước và sau khi lắp</h2>
    <table class="bang"><tr><th>Tháng</th><th class="so">Trước khi lắp (đ)</th><th class="so">Sau khi lắp (đ)</th><th class="so">Tiết kiệm (đ)</th></tr>
      ${th.tien_truoc.map((v, i) => `<tr><td>Tháng ${i + 1}</td><td class="so">${so(v)}</td><td class="so">${so(th.tien_sau[i])}</td><td class="so">${so(v - th.tien_sau[i])}</td></tr>`).join('')}
      <tr class="tong"><td>Cả năm</td><td class="so">${so(t.truoc)}</td><td class="so">${so(t.sau)}</td><td class="so">${so(t.tiet_kiem)}</td></tr></table>

    <h2>5. Hiệu quả đầu tư</h2>
    ${hang([['Vốn đầu tư', t.von ? tien(t.von) : 'Chưa có'], ['Lợi ích năm đầu', tien(t.loi_nam) + (t.ban > 0 ? ` (gồm ${tien(t.ban)} bán điện dư)` : ''), 'tong'], ['Thời gian hoàn vốn', t.hoan_von ? so(t.hoan_von, 1) + ' năm' : 'Không xác định'],
      [`Tổng lợi ích ${t.so_nam} năm`, trieu(t.tong_loi)], t.von && [`Lãi ròng sau ${t.so_nam} năm (đã trừ vốn)`, trieu(t.luy_ke[t.luy_ke.length - 1])]])}
    ${t.von ? `<h3>Tiền tiết kiệm cộng dồn sau khi trừ vốn</h3>${dongTien(t.luy_ke)}<p class="ghi-chu">Cột đỏ: còn đang thu hồi vốn. Cột xanh: đã hoàn vốn, phần còn lại là tiền lời.</p>` : ''}

    <h2>6. Lợi ích môi trường</h2>
    <p>Mỗi năm hệ thống giúp giảm khoảng <b>${so(B.co2_tan, 1)} tấn CO2</b>, tương đương ${so(B.co2_tan * t.so_nam)} tấn trong ${t.so_nam} năm.</p>

    ${BAO_GIA.hang.length && BAO_GIA.tong ? `<h2>7. Báo giá</h2><table class="bang"><tr><th>Hạng mục</th><th class="so">Số lượng</th><th class="so">Thành tiền (đ)</th></tr>${BAO_GIA.hang.filter(h => h.sl > 0).map(h => `<tr><td>${esc(h.ten)}</td><td class="so">${gon(h.sl)} ${esc(h.dv)}</td><td class="so">${so(h.tien)}</td></tr>`).join('')}<tr class="tong"><td colspan="2">Tổng giá trị</td><td class="so">${so(BAO_GIA.tong)}</td></tr></table>` : ''}

    <h2>Giả định</h2>
    <p class="ghi-chu">Sản lượng và dòng điện từng giờ được mô phỏng bằng phần mềm HOMER Pro với dữ liệu nắng tại vị trí công trình và phụ tải của công trình. Tiền điện tính theo biểu giá EVN hiện hành, đã gồm VAT ${gon(S.vat)}%. Tấm pin suy giảm ${gon(t.suy_giam)}%/năm, giá điện ${t.tang_gia ? `tăng ${gon(t.tang_gia)}%/năm` : 'giữ nguyên'}; chưa tính lãi vay và chi phí bảo trì. Hệ số phát thải lưới ${gon(B.co2_he_so)} tCO2/MWh. Kết quả thực tế phụ thuộc thời tiết và thói quen dùng điện.</p>

    <details class="chi-nv khong-in phu-luc"><summary>Phụ lục kỹ thuật cho nhân viên (không in, khách không thấy)</summary>
      ${canhBao(B.canh_bao)}
      ${hang([['Nguồn số liệu', B.nguon], ['Năm lịch dùng tính khung giờ', String(B.nam_lich)], pa?.npc != null && ['NPC', so(pa.npc) + ' ' + (S.homer?.toi_uu?.tien_te || '')],
        pa?.coe != null && ['COE', gon(pa.coe) + ' ' + (S.homer?.toi_uu?.tien_te || '') + '/kWh'], pa?.ren != null && ['Renewable fraction', gon(pa.ren) + '%'], B.pv_dinh != null && ['PV cao nhất trong năm', gon(B.pv_dinh) + ' kW'], n.xa_pin > 0 && ['Pin xả cả năm', so(n.xa_pin) + ' kWh'],
        ['Tỷ lệ điện mặt trời tự dùng', so(n.tu_dung_pv_pct) + '%'], ...dayDan()])}
    </details>`;
}

// ---------- Báo cáo sơ bộ (chưa qua HOMER) ----------
function soBo() {
  const { r, p, b, hy } = thietBi(), c = r.chinh_thuc, hv = hoanVon(c), loai = S.loai === 'sinh_hoat' ? `Sinh hoạt, ${S.bieu}` : `${S.nhom}${S.cap ? ', ' + S.cap.toLowerCase().replace('kv', 'kV') : ''}`;
  return `${dauBaoCao('Báo cáo sơ bộ giải pháp điện mặt trời mái nhà')}
    <div class="hop vang chi-nv khong-in"><p>Chưa có kết quả HOMER nên đây là bản sơ bộ theo ước tính nhanh. Chạy HOMER ở tab 6 để có báo cáo cuối cùng.</p></div>
    <div class="tom-tat">
      <div><span>Hệ thống đề xuất</span><b>${gon(r.kwp)} kWp</b><small>${so(r.tam)} tấm pin</small></div>
      <div><span>Tiết kiệm mỗi tháng</span><b>${trieu(c.tiet_kiem + c.ban)}</b><small>ước tính</small></div>
      <div><span>Hoàn vốn sau</span><b>${hv ? so(hv, 1) + ' năm' : '—'}</b><small>${BAO_GIA.tong ? 'vốn ' + trieu(BAO_GIA.tong) : ''}</small></div>
      <div><span>Tiền điện hiện tại</span><b>${trieu(c.tien_truoc)}</b><small>mỗi tháng</small></div>
    </div>
    <h2>1. Hiện trạng sử dụng điện</h2>
    ${hang([['Hình thức sử dụng điện', loai], S.toa_do && ['Vị trí công trình', `${S.toa_do.vi.toFixed(5)}, ${S.toa_do.kinh.toFixed(5)}`], ['Điện tiêu thụ', so(r.tong) + ' kWh/tháng'], ['Ban ngày / ban đêm', `${so(r.ngay)} / ${so(r.dem)} kWh/tháng`], ['Tiền điện hiện tại, đã gồm VAT', tien(c.tien_truoc) + '/tháng']])}
    ${TAI ? `<div class="chi-nv">${bieuDoTai(TAI)}</div>` : ''}
    <h2>2. Giải pháp đề xuất</h2>
    ${hang([['Loại hệ thống', hy ? 'Hybrid, có pin lưu trữ' : 'Hòa lưới, không lưu trữ'], ['Công suất lắp đặt', `${so(r.kwp, 2)} kWp`], ['Tấm pin', `${so(r.tam)} tấm ${p.ten}`], ['Thông số tấm pin', thongSoPin(p)], ['Inverter', invDangChon().map(x => `${x.sl} × ${x.v.ten}`).join('; ') || 'Chưa chọn'],
      hy && b && ['Pin lưu trữ', `${S.bess_sl} × ${b.ten}, dùng được ${so(r.pin_dung, 1)} kWh`], ...dayDan(), ['Sản lượng dự kiến', so(c.san_luong) + ' kWh/tháng'], ['Tự dùng được', so(c.tu_dung) + ' kWh/tháng']])}
    ${SO_DO ? `<h3>Sơ đồ bố trí tấm pin</h3>${SO_DO.html}` : ''}
    ${baoCaoTieuChuan()}
    <h2>3. Nguyên lý vận hành</h2>
    <p>Tấm pin tạo ra điện, inverter đổi thành điện dùng được trong nhà. Khi trời nắng, nhà dùng điện mặt trời trước; phần thiếu lấy từ lưới EVN, việc chuyển đổi diễn ra tự động.</p>
    <p>${hy ? 'Điện dư ban ngày được nạp vào pin rồi dùng khi hết nắng.' : 'Hệ thống không có pin lưu trữ nên không cấp điện khi mất điện lưới.'}</p>
    ${BAO_GIA.tong ? `<h2>4. Báo giá</h2><table class="bang"><tr><th>Hạng mục</th><th class="so">Số lượng</th><th class="so">Thành tiền (đ)</th></tr>${BAO_GIA.hang.filter(h => h.sl > 0).map(h => `<tr><td>${esc(h.ten)}</td><td class="so">${gon(h.sl)} ${esc(h.dv)}</td><td class="so">${so(h.tien)}</td></tr>`).join('')}<tr class="tong"><td colspan="2">Tổng giá trị</td><td class="so">${so(BAO_GIA.tong)}</td></tr></table>${thieuGia() ? `<div class="chi-nv">${canhBao([thieuGia()])}</div>` : ''}` : ''}
    <h2>5. Hiệu quả</h2>
    <table class="bang">${bangTietKiem(r, c)}</table>
    ${hang([['Tiền điện trước khi lắp', tien(c.tien_truoc) + '/tháng'], ['Tiền điện sau khi lắp', tien(c.tien_sau) + '/tháng'], ['Tiết kiệm', tien(c.tiet_kiem) + '/tháng', 'tong'], c.ban > 0 && ['Bán điện dư', tien(c.ban) + '/tháng'], ['Thời gian hoàn vốn giản đơn', hv ? so(hv, 1) + ' năm' : 'Không hoàn vốn']])}
    <p class="ghi-chu">Số liệu sơ bộ: ${gon(S.gio_nang)} giờ nắng quy đổi mỗi ngày, hiệu suất hệ thống ${gon(S.pr)}%, tiền điện đã gồm VAT ${gon(S.vat)}%. Báo cáo cuối cùng sẽ được cập nhật sau khi mô phỏng chi tiết.</p>`;
}

function ve() {
  const r = KQ.r;
  $('tm-in').disabled = !r || r.trong;
  $('bc-nguon').textContent = BC ? `Báo cáo dùng kết quả HOMER${BC.co_gio ? ' (Time Series từng giờ)' : ' (chỉ bảng tối ưu, tiền điện là ước tính)'}.` : 'Chưa có kết quả HOMER: báo cáo đang là bản sơ bộ. Chạy HOMER ở tab 6 để có báo cáo cuối cùng.';
  if (!r || r.trong) { $('tm-noi-dung').innerHTML = canhBao(['Chưa có số liệu. Nhân viên khảo sát cần nhập tiền điện hoặc hóa đơn ở tab 1.']); return; }
  $('tm-html').disabled = !BC;
  veGui();
  $('tm-noi-dung').innerHTML = BC ? baoCaoHomer() : `<div class="chi-khach">${dauBaoCao('Báo cáo giải pháp điện mặt trời mái nhà')}<div class="hop xanh"><p>Báo cáo đang được hoàn thiện. Công suất lắp đặt sẽ được xác định sau khi mô phỏng chi tiết bằng phần mềm HOMER Pro.</p></div></div><div class="chi-nv">${soBo()}</div>`;
  for (const b of $('tm-noi-dung').querySelectorAll('table.bang')) {                  // màn hình hẹp: bảng rộng cuộn trong khung, không đẩy cả trang
    if (b.closest('.cuon')) continue;
    const o = document.createElement('div');
    o.className = 'cuon'; b.replaceWith(o); o.append(b);
  }
}

/** Trang HTML riêng cho khách: chỉ phần báo cáo, không có phần nội bộ, mở được trên mọi máy. */
async function taiHtml() {
  const ban = $('tm-noi-dung').cloneNode(true);
  ban.querySelectorAll('.chi-nv, .khong-in, .phu-luc').forEach(e => e.remove());
  const logo = ban.querySelector('.logo-bc');                               // nhúng logo vào file để mở ở máy khác vẫn thấy
  try {
    const b = await (await fetch('logo.png')).blob();
    logo.src = await new Promise((ok, loi) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = loi; r.readAsDataURL(b); });
  } catch { logo?.remove(); }
  let css = '';
  try { css = await (await fetch('css/style.css')).text(); } catch { /* không có CSS vẫn đọc được */ }
  const ten = (kh().ten || 'khach-hang').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'khach-hang';
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Báo cáo điện mặt trời${kh().ten ? ' - ' + esc(kh().ten) : ''}</title><style>${css}</style></head>`
    + `<body class="khach"><div class="khung"><div class="hang-nut khong-in"><button class="nut chinh" onclick="print()">In hoặc lưu thành PDF</button></div><article id="tm-noi-dung">${ban.innerHTML}</article></div></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `bao-cao-dien-mat-troi-${ten}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const O_KH = [['kh-ten', 'ten'], ['kh-dia-chi', 'dia_chi'], ['kh-don-vi', 'don_vi'], ['kh-sdt', 'sdt'], ['kh-email', 'email']];
function dienKh() { const k = kh(); for (const [id, f] of O_KH) $(id).value = k[f] || ''; ve(); }

/** Nút gửi báo cáo cho khách theo cách khách chọn khi đăng ký. */
function veGui() {
  const k = kh(), sdt = (k.sdt || '').replace(/[^\d]/g, '').replace(/^84/, '0'), yc = S.yeu_cau;
  const tieu_de = `Báo cáo điện mặt trời${k.ten ? ' - ' + k.ten : ''}`;
  const loi = `Kính gửi ${k.ten || 'Quý khách'},\n\nChúng tôi gửi báo cáo giải pháp điện mặt trời cho công trình${k.dia_chi ? ' tại ' + k.dia_chi : ''}${yc?.ma ? ` (mã yêu cầu ${yc.ma})` : ''}. File báo cáo đính kèm theo thư này.\n\nTrân trọng,\n${k.don_vi || ''}`;
  $('kh-gui').innerHTML = !BC ? '' : [
    yc && `<span class="ghi-chu">Khách muốn nhận qua: <b>${esc({ zalo: 'Zalo', email: 'Email', goi: 'Gọi điện' }[yc.nhan_qua] || '')}</b></span>`,
    k.email && `<a class="nut" href="mailto:${encodeURIComponent(k.email)}?subject=${encodeURIComponent(tieu_de)}&body=${encodeURIComponent(loi)}">Soạn email gửi khách</a>`,
    sdt && `<a class="nut" href="https://zalo.me/${sdt}" target="_blank" rel="noopener">Mở Zalo của khách</a>`,
    yc?.ma && yc.tu_may_chu && `<button class="nut" id="kh-da-gui">Đánh dấu đã gửi báo cáo</button>`,
  ].filter(Boolean).join('') + (BC && (k.email || sdt) ? '<p class="ghi-chu" style="flex-basis:100%">Tải trang báo cáo (HTML) hoặc lưu PDF ở dưới, rồi đính kèm vào email hoặc Zalo.</p>' : '');
}

export function khoiTao() {
  $('tm-in').onclick = () => window.print();
  $('tm-html').onclick = taiHtml;
  const k = kh();
  for (const [id, f] of O_KH) $(id).addEventListener('input', e => { kh()[f] = e.target.value; luu(); ve(); });
  dienKh();
  document.addEventListener('yeu-cau-mo', dienKh);
  $('kh-gui').addEventListener('click', e => { if (e.target.id === 'kh-da-gui' && S.yeu_cau?.ma) danhDau(S.yeu_cau.ma, 'da_gui').then(ve); });
  khiCoKetQua(ve);
  for (const s of ['so-do-xong', 'tai-xong', 'mo-tab', 'homer-xong']) document.addEventListener(s, ve);
}
