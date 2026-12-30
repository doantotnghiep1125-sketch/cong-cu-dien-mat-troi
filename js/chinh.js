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
import * as ungDung from './ung-dung.js';
import { bieuTuong, ganBieuTuong } from './bieu-tuong.js';
import { batDauKhoiDong, xongKhoiDong, moBuoc, theoVet, doiSo } from './hieu-ung.js';

ganBieuTuong();
batDauKhoiDong();

/** Chế độ khách hàng: chỉ hiện báo cáo, ẩn mọi phần dành cho nhân viên khảo sát. */
function cheDo(khach) {
  document.body.classList.toggle('khach', khach);
  const b = $('cd-doi');
  b.querySelector('span').textContent = b.title = khach ? 'Về chế độ nhân viên' : 'Xem như khách hàng';
  b.setAttribute('aria-pressed', String(khach));
  S.che_do = khach ? 'khach' : 'nv';
  luu();
  if (khach) moTab('baocao'); else datVet?.();
}

const TAB = [...document.querySelectorAll('[data-tab]')], tenTab = b => b.textContent.trim();
let datVet = null;

/** Tên bước ở đầu vùng làm việc và hai nút sang bước trước, bước sau. */
function dauTrang(nut) {
  const i = TAB.indexOf(nut);
  $('tt-ten').textContent = tenTab(nut);
  $('tt-bt').innerHTML = bieuTuong(nut.dataset.tab);
  for (const [id, b] of [['tab-truoc', TAB[i - 1]], ['tab-sau', TAB[i + 1]]]) {
    $(id).disabled = !b;
    $(id).title = b ? tenTab(b) : '';
    $(id).onclick = () => moTab(b.dataset.tab);
  }
}

/** Thanh trạng thái: các số chính của dự án, nhìn thấy ở mọi tab. */
function thanhDuoi() {
  const r = KQ.r;
  const mang = navigator.onLine ? '' : '<span class="mat-mang">Đang dùng không có mạng</span>';
  if (!r || r.trong) { delete $('thanh-duoi').dataset.khoa; $('thanh-duoi').innerHTML = '<span>Chưa có số liệu điện. Nhập tiền điện hoặc hóa đơn ở tab 1.</span>' + mang; return; }
  const kw = baoGia.invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), d = boTri.SO_DO?.dien, xep = S.ds_mai.reduce((a, m) => a + (m.dung === false ? 0 : m.tam), 0);
  const ds = [['Phụ tải', `${so(r.tong)} kWh/tháng`], ['Công suất', `${so(r.kwp, 2)} kWp, ${so(r.tam)} tấm`], ['Đã xếp trên mái', xep ? `${so(xep)} tấm` : 'chưa có'], ['Inverter', kw ? `${gon(kw)} kW` : 'chưa chọn'],
    kw && ['DC/AC', so(d ? d.dc / d.ac : r.kwp / kw, 2)], baoGia.BAO_GIA.tong && ['Báo giá', tien(baoGia.BAO_GIA.tong)]].filter(Boolean);
  const khoa = ds.map(d => d[0]).join() + !mang, o = $('thanh-duoi');
  if (o.dataset.khoa !== khoa) { o.dataset.khoa = khoa; o.innerHTML = ds.map(([a, b]) => `<span>${a}: <b>${b}</b></span>`).join('') + mang; return; }
  o.querySelectorAll('b').forEach((b, i) => doiSo(b, ds[i][1]));
}

function moTab(t) {
  const nut = document.querySelector(`[data-tab="${CSS.escape(t)}"]`) || document.querySelector('[data-tab]');
  const cu = TAB.findIndex(b => b.getAttribute('aria-selected') === 'true'), doiBuoc = !document.querySelector('.trang.mo-ra') || TAB[cu] !== nut;
  TAB.forEach(b => b.setAttribute('aria-selected', String(b === nut)));
  document.querySelectorAll('.trang').forEach(s => s.classList.toggle('mo-ra', s.id === 'trang-' + nut.dataset.tab));
  history.replaceState(null, '', '#' + nut.dataset.tab);
  if (doiBuoc) moBuoc(document.querySelector('.trang.mo-ra'), TAB.indexOf(nut) < cu);
  datVet?.();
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
datVet = theoVet(document.querySelector('.tabs'));
const thuGon = g => { document.body.classList.toggle('gon', g); try { localStorage.setItem('moon-thu-gon', g ? '1' : ''); } catch { /* không nhớ được thì thôi */ } };
thuGon(localStorage.getItem('moon-thu-gon') === '1');
// Khối đang làm việc: tên khối được tô nổi
for (const s of ['pointerdown', 'focusin']) $('vung-lam').addEventListener(s, e => {
  let o = e.target.closest('.the');
  for (let c = o; (c = c?.parentElement?.closest('.the'));) o = c;
  if (!o || o.classList.contains('dang-lam')) return;
  document.querySelector('.the.dang-lam')?.classList.remove('dang-lam');
  o.classList.add('dang-lam');
});
$('thu-gon').onclick = () => thuGon(!document.body.classList.contains('gon'));

try {
  Object.assign(DM, await layDanhMuc());
  for (const k of ['tam_pin', 'inverter', 'bess']) S.rieng[k] ||= [];
  khiCoKetQua(r => { $('bg-kwp').dataset.kwp = r.kwp || 0; });
  for (const m of [yeuCau, hoaDon, duLieuTho, congSuat, baoGia, datasheet, tieuChuan, mai, banDo, hienTruong, boTri, taiHomer, homer, thuyetMinh, ungDung]) m.khoiTao();
  khiCoKetQua(thanhDuoi);
  for (const s of ['so-do-xong', 'mo-tab', 'change']) document.addEventListener(s, () => setTimeout(thanhDuoi));
  for (const s of ['online', 'offline']) addEventListener(s, thanhDuoi);
  addEventListener('keydown', e => {            // Ctrl + B thu gọn, Ctrl + S lưu dự án như trong phần mềm
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); $('thu-gon').click(); return; }
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || document.body.classList.contains('khach')) return;
    e.preventDefault();
    if (!document.querySelector('dialog[open]')) $('yc-luu').click();
  });
  $('tab-truoc').hidden = $('tab-sau').hidden = false;
  congSuat.danhSachChon();
  noiONhap();
  document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) moTab(b.dataset.tab); });
  $('cd-doi').onclick = () => cheDo(!document.body.classList.contains('khach'));
  const dau = location.hash.slice(1);
  await xongKhoiDong();
  moTab(dau === 'khach' ? 'baocao' : dau === 'cai' ? 'dien' : dau || 'dien');
  if (dau === 'khach' || S.che_do === 'khach') cheDo(true);
  doi();
  if (dau === 'cai') ungDung.moHopCai();
  yeuCau.napTep();                            // hóa đơn, số đo khách gửi kèm yêu cầu vừa mở
} catch (e) {
  xongKhoiDong();
  baoLoi(e.message);
  console.error(e);
}
