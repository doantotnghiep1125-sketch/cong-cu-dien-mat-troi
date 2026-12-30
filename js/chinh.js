// Điểm bắt đầu: nạp danh mục, nối các tab, tính lần đầu
import { $, S, DM, KQ, so, gon, tien, layDanhMuc, baoLoi, noiONhap, khiCoKetQua, doi, luu } from './chung.js';
import * as hoaDon from './hoa-don.js';
import * as duLieuTho from './du-lieu-tho.js';
import * as congSuat from './cong-suat.js';
import * as baoGia from './bao-gia.js';
import * as datasheet from './datasheet.js';
import * as tieuChuan from './tieu-chuan.js';
import * as mai from './mai.js';
import * as banDo from './ban-do.js';
import * as hienTruong from './hien-truong.js';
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

const TAB = [...document.querySelectorAll('[data-tab]')], tenTab = b => b.textContent.trim();

/** Tên bước ở đầu vùng làm việc và hai nút sang bước trước, bước sau. */
function dauTrang(nut) {
  const i = TAB.indexOf(nut);
  $('tt-ten').textContent = tenTab(nut);
  for (const [id, b] of [['tab-truoc', TAB[i - 1]], ['tab-sau', TAB[i + 1]]]) {
    $(id).disabled = !b;
    $(id).title = b ? tenTab(b) : '';
    $(id).onclick = () => moTab(b.dataset.tab);
  }
}

/** Thanh trạng thái: các số chính của dự án, nhìn thấy ở mọi tab. */
function thanhDuoi() {
  const r = KQ.r;
  if (!r || r.trong) { $('thanh-duoi').innerHTML = '<span>Chưa có số liệu điện. Nhập tiền điện hoặc hóa đơn ở tab 1.</span>'; return; }
  const kw = baoGia.invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), d = boTri.SO_DO?.dien, xep = S.ds_mai.reduce((a, m) => a + (m.dung === false ? 0 : m.tam), 0);
  $('thanh-duoi').innerHTML = [['Phụ tải', `${so(r.tong)} kWh/tháng`], ['Công suất', `${so(r.kwp, 2)} kWp, ${so(r.tam)} tấm`], ['Đã xếp trên mái', xep ? `${so(xep)} tấm` : 'chưa có'], ['Inverter', kw ? `${gon(kw)} kW` : 'chưa chọn'],
    kw && ['DC/AC', so(d ? d.dc / d.ac : r.kwp / kw, 2)], baoGia.BAO_GIA.tong && ['Báo giá', tien(baoGia.BAO_GIA.tong)]].filter(Boolean).map(([a, b]) => `<span>${a}: <b>${b}</b></span>`).join('');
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
  $('vung-lam').scrollTop = 0;
}

// Lần đầu mở phải chờ tải phần tính toán: hiện sẵn tên bước, chưa cho chuyển bước
const nutDau = TAB.find(b => b.dataset.tab === location.hash.slice(1)) || TAB[0];
nutDau.setAttribute('aria-selected', 'true');
dauTrang(nutDau);

try {
  Object.assign(DM, await layDanhMuc());
  for (const k of ['tam_pin', 'inverter', 'bess']) S.rieng[k] ||= [];
  khiCoKetQua(r => { $('bg-kwp').dataset.kwp = r.kwp || 0; });
  for (const m of [yeuCau, hoaDon, duLieuTho, congSuat, baoGia, datasheet, tieuChuan, mai, banDo, hienTruong, boTri, taiHomer, homer, thuyetMinh]) m.khoiTao();
  khiCoKetQua(thanhDuoi);
  for (const s of ['so-do-xong', 'mo-tab', 'change']) document.addEventListener(s, () => setTimeout(thanhDuoi));
  addEventListener('keydown', e => {            // Ctrl + S lưu dự án như trong phần mềm
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || document.body.classList.contains('khach')) return;
    e.preventDefault();
    if (!document.querySelector('dialog[open]')) $('yc-luu').click();
  });
  $('tab-truoc').hidden = $('tab-sau').hidden = false;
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
