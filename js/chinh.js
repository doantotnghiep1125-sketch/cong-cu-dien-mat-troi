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

function moTab(t) {
  const nut = document.querySelector(`[data-tab="${CSS.escape(t)}"]`) || document.querySelector('[data-tab]');
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b === nut)));
  document.querySelectorAll('.trang').forEach(s => s.classList.toggle('mo-ra', s.id === 'trang-' + nut.dataset.tab));
  history.replaceState(null, '', '#' + nut.dataset.tab);
  document.dispatchEvent(new Event('mo-tab'));
  scrollTo(0, 0);
}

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
