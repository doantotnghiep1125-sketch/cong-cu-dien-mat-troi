// Chuyển động của khung ứng dụng: màn hình khởi động, vệt chỉ bước đang làm, số chạy, tấm pin đặt lần lượt.
// Máy bật "giảm chuyển động" thì mọi thứ hiện ngay.
const $ = id => document.getElementById(id);
const it = matchMedia('(prefers-reduced-motion: reduce)');
const em = t => 1 - (1 - t) ** 3;

/** Chạy lam(0..1) trong ms mili giây; trả về hàm dừng. */
function chay(ms, lam, xong) {
  const t0 = performance.now();
  let dung = false;
  const buoc = t => {
    if (dung) return;
    const p = Math.min(1, Math.max(0, (t - t0) / ms));
    lam(p);
    if (p < 1) requestAnimationFrame(buoc); else xong?.();
  };
  requestAnimationFrame(buoc);
  return () => { dung = true; };
}

// ---------- Màn hình khởi động: mặt trời mọc dần theo phần đã tải, tới đỉnh là xong ----------
const KD = { dich: .06, nay: 0, tat: false };
function veMatTroi(p) {
  const quy = $('kd-da');
  if (!quy) return;
  const dai = quy.getTotalLength(), q = quy.getPointAtLength(dai / 2 * p);
  quy.style.strokeDasharray = `${dai / 2 * p} ${dai}`;
  $('kd-mat').setAttribute('transform', `translate(${q.x} ${q.y})`);
  document.querySelectorAll('.kd-tam rect').forEach((r, i, a) => r.classList.toggle('sang', p >= (i + 1) / a.length - .001));
}
function nhichDan() {
  if (KD.tat || !$('khoi-dong')) return;
  // tiến nhanh tới mốc đã tải xong, rồi nhích rất chậm trong lúc chờ mốc sau
  KD.nay = KD.nay < KD.dich ? KD.nay + Math.max(.0008, (KD.dich - KD.nay) * .06) : Math.min(KD.dich + .07, KD.nay + .00025);
  veMatTroi(Math.min(KD.nay, .97));
  requestAnimationFrame(nhichDan);
}
export function batDauKhoiDong() {
  document.addEventListener('tien-do-tai', e => {
    KD.dich = Math.max(KD.dich, e.detail.phan);
    if ($('kd-chu')) $('kd-chu').textContent = e.detail.chu;
  });
  setTimeout(() => { if ($('kd-phu') && !KD.tat) $('kd-phu').textContent = 'Lần đầu cần tải khoảng 15 đến 30 MB. Những lần sau mở nhanh hơn.'; }, 3500);
  if (it.matches) veMatTroi(.5); else nhichDan();
}
export function xongKhoiDong() {
  const o = $('khoi-dong');
  if (!o || KD.tat) return Promise.resolve();
  KD.tat = true;
  const tu = Math.min(KD.nay, .97);
  return new Promise(ok => {
    const tan = () => { o.classList.add('tan'); setTimeout(() => o.remove(), it.matches ? 0 : 480); ok(); };
    if (it.matches || document.hidden) return tan();
    chay(tu > .3 ? 420 : 260, p => veMatTroi(tu + (1 - tu) * em(p)), tan);
  });
}

// ---------- Đổi bước ----------
let henMo = 0;
export function moBuoc(trang, lui) {
  if (it.matches) return;
  const o = [trang, document.querySelector('.dau-tab')];
  document.querySelectorAll('.moi-mo').forEach(e => e.classList.remove('moi-mo'));
  trang.style.setProperty('--tu', lui ? '-14px' : '14px');
  void trang.offsetWidth;                       // để chuyển động chạy lại từ đầu
  o.forEach(e => e.classList.add('moi-mo'));
  clearTimeout(henMo);
  henMo = setTimeout(thoiMo, 1700);
}
const thoiMo = () => document.querySelectorAll('.moi-mo').forEach(e => e.classList.remove('moi-mo'));

/** Vệt sáng trượt tới bước đang chọn. */
export function theoVet(nav) {
  const vet = document.createElement('i');
  vet.className = 'vet';
  nav.prepend(vet);
  const dat = () => {
    const b = nav.querySelector('[aria-selected=true]');
    if (!b?.offsetWidth) return;
    const a = nav.getBoundingClientRect(), c = b.getBoundingClientRect();
    Object.assign(vet.style, { width: c.width + 'px', height: c.height + 'px', transform: `translate(${c.left - a.left}px, ${c.top - a.top}px)` });
  };
  new ResizeObserver(dat).observe(nav);
  addEventListener('input', thoiMo, true);      // đang kéo thanh trượt, gõ số thì đồ thị không vẽ lại từ đầu
  return dat;
}

// ---------- Số chạy từ giá trị cũ sang giá trị mới ----------
const SO = /\d[\d.]*(?:,\d+)?/g, dangChay = new WeakMap();
const doc = s => Number(s.replace(/\./g, '').replace(',', '.'));
export function doiSo(o, moi) {
  const c = dangChay.get(o), cu = c?.moi ?? o.textContent;
  if (cu === moi) return;
  c?.dung();
  dangChay.delete(o);
  const a = cu.match(SO), b = moi.match(SO);
  if (it.matches || document.hidden || !o.offsetParent || !a || !b || a.length !== b.length) { o.textContent = moi; return; }
  const cap = b.map((x, i) => [doc(a[i]), doc(x), (x.split(',')[1] || '').length]);
  const dung = chay(480, p => {
    let i = 0;
    o.textContent = p === 1 ? moi : moi.replace(SO, () => { const [x, y, le] = cap[i++]; return (x + (y - x) * em(p)).toLocaleString('vi-VN', { minimumFractionDigits: le, maximumFractionDigits: le }); });
  }, () => dangChay.delete(o));
  dangChay.set(o, { moi, dung });
  o.classList.remove('vua-doi');
  void o.offsetWidth;
  o.classList.add('vua-doi');
}

/** Làm lần lượt từng món trong ds, cả loạt xong trong ms mili giây (dùng cho tấm pin trên bản đồ). */
export function lanLuot(ds, lam, ms = 700) {
  if (it.matches || document.hidden) { ds.forEach(lam); return () => {}; }
  let i = 0;
  return chay(ms, p => { const k = Math.ceil(ds.length * p); while (i < k) lam(ds[i++]); });
}
export const giamChuyenDong = () => it.matches;
