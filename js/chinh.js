// Điểm bắt đầu: nạp danh mục, nối các tab, tính lần đầu
import { $, S, DM, KQ, layDanhMuc, baoLoi, noiONhap, khiCoKetQua, doi, luu } from './chung.js';
import * as hoaDon from './hoa-don.js';
import * as duLieuTho from './du-lieu-tho.js';
import * as congSuat from './cong-suat.js';
import * as baoGia from './bao-gia.js';
import * as datasheet from './datasheet.js';
import * as tieuChuan from './tieu-chuan.js';
import * as mai from './mai.js';
import * as banDo from './ban-do.js';
import * as taiHomer from './tai-homer.js';
import * as boTri from './bo-tri.js';
import * as homer from './homer.js';
import * as yeuCau from './yeu-cau.js';
import * as thuyetMinh from './thuyet-minh.js';

/** Chế độ khách hàng: chỉ hiện báo cáo, ẩn mọi phần dành cho nhân viên khảo sát. */
function cheDo(khach) {
  document.body.classList.toggle('khach', khach);
  const b = $('cd-doi');
  b.textContent = khach ? 'Về chế độ nhân viên' : 'Xem như khách hàng';
  b.setAttribute('aria-pressed', String(khach));
  S.che_do = khach ? 'khach' : 'nv';
  luu();
  if (khach) moTab('baocao');
}

const MO_TA = {
  dien: 'Nhập tiền điện, hóa đơn hoặc số đo để biết công trình dùng bao nhiêu điện.',
  congsuat: 'Chọn hệ hòa lưới hay có pin lưu trữ, rồi ước tính công suất cần lắp.',
  baogia: 'Chọn inverter, pin lưu trữ, vật tư và lập bảng báo giá.',
  mai: 'Chọn tiêu chuẩn lắp đặt, vẽ mái trên ảnh vệ tinh và xếp tấm pin.',
  botri: 'Chia chuỗi pin vào từng MPPT và kiểm tra điện áp, dòng điện.',
  homer: 'Tạo tải 8760 giờ, xuất file HOMER Pro và nhận lại kết quả tối ưu.',
  baocao: 'Điền thông tin khách, xem báo cáo rồi in hoặc gửi cho khách.',
};
const TAB = [...document.querySelectorAll('[data-tab]')], tenTab = b => b.textContent.trim();

/** Pha trăng của bước thứ i: trăng non ở bước đầu, tròn dần, bước cuối là mặt trời. */
function phaTrang(i, n) {
  const f = (i + 1) / n, k = (9 * Math.abs(1 - 2 * f)).toFixed(2);
  const hinh = i === n - 1
    ? `<circle class="sang" r="5.2"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(g => `<path class="tia" d="M0-7.6V-10.2" stroke-width="1.8" stroke-linecap="round" transform="rotate(${g})"/>`).join('')}`
    : `<circle class="toi" r="9"/><path class="sang" d="M0-9A9 9 0 0 1 0 9A${k} 9 0 0 ${f < .5 ? 0 : 1} 0-9Z"/>`;
  return `<svg class="pha" viewBox="-11 -11 22 22" aria-hidden="true">${hinh}</svg>`;
}

/** Tên bước ở đầu trang và hai nút sang bước trước, bước sau. */
function dauTrang(nut) {
  const i = TAB.indexOf(nut);
  $('tt-ten').textContent = tenTab(nut).replace(/^\d+\.\s*/, '');
  $('tt-mo-ta').textContent = MO_TA[nut.dataset.tab] || '';
  for (const [id, b, chu] of [['tab-truoc', TAB[i - 1], 'Bước trước'], ['tab-sau', TAB[i + 1], 'Bước tiếp theo']]) {
    $(id).hidden = !b;
    if (b) { $(id).innerHTML = `<small>${chu}</small>${tenTab(b)}`; $(id).onclick = () => moTab(b.dataset.tab); }
  }
}

function moTab(t) {
  const nut = document.querySelector(`[data-tab="${CSS.escape(t)}"]`) || document.querySelector('[data-tab]');
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b === nut)));
  document.querySelectorAll('.trang').forEach(s => s.classList.toggle('mo-ra', s.id === 'trang-' + nut.dataset.tab));
  history.replaceState(null, '', '#' + nut.dataset.tab);
  dauTrang(nut);
  document.dispatchEvent(new Event('mo-tab'));
  nut.scrollIntoView({ block: 'nearest', inline: 'center' });
  scrollTo(0, 0);
}

// Lần đầu mở phải chờ tải phần tính toán: hiện sẵn tên bước và biểu tượng, chưa cho chuyển bước
TAB.forEach((b, i) => b.insertAdjacentHTML('afterbegin', phaTrang(i, TAB.length)));
const nutDau = TAB.find(b => b.dataset.tab === location.hash.slice(1)) || TAB[0];
nutDau.setAttribute('aria-selected', 'true');
dauTrang(nutDau);
$('tab-truoc').hidden = $('tab-sau').hidden = true;

try {
  Object.assign(DM, await layDanhMuc());
  for (const k of ['tam_pin', 'inverter', 'bess']) S.rieng[k] ||= [];
  khiCoKetQua(r => { $('bg-kwp').dataset.kwp = r.kwp || 0; });
  for (const m of [yeuCau, hoaDon, duLieuTho, congSuat, baoGia, datasheet, tieuChuan, mai, banDo, boTri, taiHomer, homer, thuyetMinh]) m.khoiTao();
  congSuat.danhSachChon();
  noiONhap();
  document.querySelector('.tabs').addEventListener('click', e => { if (e.target.dataset.tab) moTab(e.target.dataset.tab); });
  $('cd-doi').onclick = () => cheDo(!document.body.classList.contains('khach'));
  const dau = location.hash.slice(1);
  moTab(dau === 'khach' ? 'baocao' : dau || 'dien');
  if (dau === 'khach' || S.che_do === 'khach') cheDo(true);
  doi();
  yeuCau.napTep();                            // hóa đơn, số đo khách gửi kèm yêu cầu vừa mở
} catch (e) {
  baoLoi(e.message);
  console.error(e);
}
