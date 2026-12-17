// Điểm bắt đầu: nạp danh mục, nối các tab, tính lần đầu
import { $, S, DM, KQ, layDanhMuc, baoLoi, noiONhap, khiCoKetQua, doi } from './chung.js';
import * as hoaDon from './hoa-don.js';
import * as duLieuTho from './du-lieu-tho.js';
import * as congSuat from './cong-suat.js';
import * as baoGia from './bao-gia.js';
import * as datasheet from './datasheet.js';
import * as mai from './mai.js';
import * as banDo from './ban-do.js';
import * as taiHomer from './tai-homer.js';
import * as boTri from './bo-tri.js';
import * as thuyetMinh from './thuyet-minh.js';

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
  for (const m of [hoaDon, duLieuTho, congSuat, baoGia, datasheet, mai, banDo, boTri, taiHomer, thuyetMinh]) m.khoiTao();
  congSuat.danhSachChon();
  noiONhap();
  document.querySelector('.tabs').addEventListener('click', e => { if (e.target.dataset.tab) moTab(e.target.dataset.tab); });
  moTab(location.hash.slice(1) || 'dien');
  doi();
} catch (e) {
  baoLoi(e.message);
  console.error(e);
}
