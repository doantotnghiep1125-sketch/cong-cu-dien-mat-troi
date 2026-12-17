// Tab 6: bản thuyết minh để in hoặc lưu PDF
import { $, S, DM, KQ, esc, so, gon, tien, tim, tamPin, canhBao, khiCoKetQua } from './chung.js';
import { bangTietKiem, thongSoPin } from './cong-suat.js';
import { BAO_GIA, hoanVon, thieuGia, invDangChon } from './bao-gia.js';
import { SO_DO } from './bo-tri.js';
import { TAI, bieuDoTai, nguonTai } from './tai-homer.js';

const hang = ds => `<table class="bang">${ds.filter(Boolean).map(([a, b, l]) => `<tr class="${l || ''}"><td style="width:45%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`;

function ve() {
  const r = KQ.r;
  $('tm-in').disabled = !r || r.trong;
  if (!r || r.trong) { $('tm-noi-dung').innerHTML = canhBao(['Nhập dữ liệu ở tab 1 để lập thuyết minh.']); return; }
  const c = r.chinh_thuc, p = tamPin(), b = tim('bess', S.bess), hy = S.he === 'hybrid', hv = hoanVon(c), khach = S.loai === 'sinh_hoat' ? `Sinh hoạt, ${S.bieu}` : `${S.nhom}${S.cap ? ', ' + S.cap.toLowerCase().replace('kv', 'kV') : ''}`;
  $('tm-noi-dung').innerHTML = `
    <h1>Thuyết minh giải pháp hệ thống điện mặt trời mái nhà</h1>
    <p class="ngay">Ngày lập: ${new Date().toLocaleDateString('vi-VN')}</p>
    <h2>1. Hiện trạng sử dụng điện</h2>
    ${hang([['Hình thức sử dụng điện', khach], S.toa_do && ['Tọa độ công trình', `${S.toa_do.vi.toFixed(6)}, ${S.toa_do.kinh.toFixed(6)}`], ['Điện tiêu thụ', so(r.tong) + ' kWh/tháng'], ['Ban ngày / ban đêm', `${so(r.ngay)} / ${so(r.dem)} kWh/tháng`], ['Tiền điện hiện tại, đã gồm VAT', tien(c.tien_truoc) + '/tháng']])}
    ${TAI ? `<h3>Phụ tải giả lập 8760 giờ</h3>${hang([...nguonTai(TAI), ['Kiểu tải giả định', DM.tai_8760.kieu[TAI.kieu]], ['Điện năng cả năm', so(TAI.nam) + ' kWh'], ['Công suất đỉnh / trung bình', `${so(TAI.dinh, 2)} / ${so(TAI.tb, 2)} kW`], ['Hệ số tải', so(TAI.he_so_tai, 2)]])}${bieuDoTai(TAI)}<p class="ghi-chu">Đồ thị được giả lập từ điện tiêu thụ ở trên, không phải số đo.</p>` : ''}
    <h2>2. Giải pháp đề xuất</h2>
    ${hang([['Loại hệ thống', hy ? 'Hybrid, có pin lưu trữ' : 'Hòa lưới, không lưu trữ'], ['Công suất lắp đặt', `${so(r.kwp, 2)} kWp`], ['Tấm pin', `${so(r.tam)} tấm ${p.ten}`], ['Thông số tấm pin', thongSoPin(p)], ['Inverter', invDangChon().map(x => `${x.sl} × ${x.v.ten}`).join('; ') || 'Chưa chọn'],
      hy && b && ['Pin lưu trữ', `${S.bess_sl} × ${b.ten}, dùng được ${so(r.pin_dung, 1)} kWh`], ['Sản lượng dự kiến', so(c.san_luong) + ' kWh/tháng'], ['Tự dùng được', so(c.tu_dung) + ' kWh/tháng'], S.cach === 'gio' && ['Điện dư', so(c.du) + ' kWh/tháng']])}
    ${S.ds_mai.length ? `<h2>3. Diện tích mái</h2><table class="bang"><tr><th>Mái</th><th class="so">Diện tích (m²)</th><th class="so">Dùng được (m²)</th><th class="so">Nghiêng</th><th class="so">Sức chứa</th></tr>${S.ds_mai.map(m => `<tr><td>${esc(m.ten)}</td><td class="so">${so(m.mai_m2)}</td><td class="so">${so(m.dung_duoc_m2)}</td><td class="so">${gon(m.nghieng)}°</td><td class="so">${so(m.tam)} tấm</td></tr>`).join('')}</table>` : '<h2>3. Diện tích mái</h2><p class="ghi-chu">Chưa có số liệu mái. Khoanh mái ở tab 4 để thêm phần này.</p>'}
    <h2>4. Bố trí tấm pin</h2>
    ${SO_DO ? canhBao(SO_DO.canh_bao) + `<p>${esc(SO_DO.tom)} Mỗi màu và số trên sơ đồ là một dây.</p>` + SO_DO.html + SO_DO.bang : '<p class="ghi-chu">Chưa có sơ đồ. Thêm mái ở tab 4 hoặc tab 5 để vẽ.</p>'}
    <h2>5. Nguyên lý vận hành</h2>
    <p>Tấm pin tạo ra điện một chiều, inverter đổi thành điện xoay chiều cấp cho phụ tải. Khi trời nắng, phụ tải dùng điện mặt trời trước; phần thiếu lấy từ lưới EVN và việc chuyển đổi diễn ra tự động.</p>
    <p>${hy ? 'Điện dư ban ngày được nạp vào pin lưu trữ rồi xả ra dùng khi hết nắng. Pin đầy thì phần dư còn lại mới phát lên lưới.' : 'Hệ thống không có pin lưu trữ nên không cấp điện khi mất điện lưới. Điện dư ban ngày được phát lên lưới nếu có thỏa thuận mua bán với điện lực.'}</p>
    <h2>6. Báo giá</h2>
    <table class="bang"><tr><th>Hạng mục</th><th class="so">Số lượng</th><th class="so">Đơn giá (đ)</th><th class="so">Thành tiền (đ)</th></tr>${BAO_GIA.hang.map(h => `<tr><td>${esc(h.ten)}</td><td class="so">${gon(h.sl)} ${h.dv}</td><td class="so">${so(h.gia)}</td><td class="so">${so(h.tien)}</td></tr>`).join('')}<tr class="tong"><td colspan="3">Tổng giá trị</td><td class="so">${so(BAO_GIA.tong)}</td></tr></table>
    ${thieuGia() ? canhBao([thieuGia()]) : ''}
    <h2>7. Hiệu quả</h2>
    <table class="bang">${bangTietKiem(r, c)}</table>
    ${hang([['Tiền điện trước khi lắp', tien(c.tien_truoc) + '/tháng'], ['Tiền điện sau khi lắp', tien(c.tien_sau) + '/tháng'], ['Tiết kiệm', tien(c.tiet_kiem) + '/tháng', 'tong'], c.ban > 0 && ['Bán điện dư', tien(c.ban) + '/tháng'], ['Thời gian hoàn vốn giản đơn', hv ? so(hv, 1) + ' năm' : 'Không hoàn vốn']])}
    <p class="ghi-chu">Tiền điện đã gồm VAT ${gon(S.vat)}%. Giả định: ${gon(S.gio_nang)} giờ nắng quy đổi mỗi ngày, hiệu suất hệ thống ${gon(S.pr)}%. ${S.cach === 'gio' ? 'Tiết kiệm được tính bằng cách so tải với nắng theo từng nửa giờ của một ngày điển hình.' : 'Tiết kiệm được tính theo cách bù trừ cả tháng, thường cao hơn thực tế.'} Thời gian hoàn vốn chưa kể lãi vay, bảo trì, suy giảm tấm pin và tăng giá điện. Đây là ước tính sơ bộ.</p>
    ${p.bao_hanh ? `<h2>8. Bảo hành</h2>${hang([['Tấm pin', p.bao_hanh], ['Thiết bị khác', 'Theo chính sách của hãng sản xuất']])}` : ''}`;
}

export function khoiTao() {
  $('tm-in').onclick = () => window.print();
  khiCoKetQua(ve);
  document.addEventListener('so-do-xong', ve);
  document.addEventListener('tai-xong', ve);
  document.addEventListener('mo-tab', ve);
}
