// Bản cài vào máy (PWA): nút cài, dùng khi mất mạng, báo có bản mới. Phần giữ file nằm ở sw.js (tạo từ ung-dung/sw.js khi chạy tao_trang_tinh.py).
import { $, TRINH_DUYET, luu } from './chung.js';
import { CAU_HINH } from './cau-hinh.js';

let loiMoi = null, thuVien = null;
const daCai = () => matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); loiMoi = e; nutCai(); });
addEventListener('appinstalled', () => { loiMoi = null; nutCai(); if ($('ud-hop').open) $('ud-ghi').textContent = 'Đã cài xong. Mở Moon Energy từ màn hình chính hoặc menu Start.'; });
document.addEventListener('thu-vien-tai', e => { thuVien = e.detail; giuThuVien(); });

/** Địa chỉ gửi cho người khác để cài: luôn là trang công khai, mở ra là thấy ngay hộp cài. */
const linkCai = () => (TRINH_DUYET && !['127.0.0.1', 'localhost'].includes(location.hostname) ? location.origin + location.pathname.replace(/index\.html$/, '') : CAU_HINH.link_cong_khai) + '#cai';

function nutCai() {
  $('ud-cai').hidden = daCai();
  $('ud-cai-ngay').hidden = !loiMoi;
  $('ud-cach').open = !loiMoi;
}

const CACH = {
  pc: ['Windows, macOS, Linux (Edge hoặc Chrome)', ['Mở trang này bằng Microsoft Edge hoặc Google Chrome.', 'Bấm biểu tượng cài đặt ở cuối thanh địa chỉ. Nếu không thấy: Edge vào menu ba chấm > Ứng dụng > Cài đặt trang này như một ứng dụng; Chrome vào menu ba chấm > Truyền, lưu và chia sẻ > Cài đặt trang dưới dạng ứng dụng.', 'Bấm Cài đặt. Moon Energy có trong menu Start và ghim được vào thanh tác vụ.']],
  android: ['Điện thoại Android (Chrome)', ['Mở trang này bằng Chrome.', 'Bấm menu ba chấm > Thêm vào màn hình chính > Cài đặt.']],
  ios: ['iPhone, iPad (Safari)', ['Mở trang này bằng Safari.', 'Bấm nút Chia sẻ > Thêm vào MH chính > Thêm.', 'Ứng dụng trên iPhone, iPad giữ dữ liệu riêng, không thấy khách hàng đã lưu trong Safari.']],
};
const may = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'pc';

export function moHopCai() {
  const m = may();
  nutCai();
  $('ud-ghi').textContent = !TRINH_DUYET ? 'Bản bạn đang mở chạy bằng py chay.py. Ứng dụng được cài từ trang công khai, ở link bên dưới.' : daCai() ? 'Bạn đang dùng bản đã cài.' : '';
  $('ud-cac-cach').innerHTML = [m, ...Object.keys(CACH).filter(k => k !== m)].map(k => `<h3>${CACH[k][0]}</h3><ol>${CACH[k][1].map(x => `<li>${x}</li>`).join('')}</ol>`).join('');
  $('ud-link').value = linkCai();
  $('ud-hop').showModal();
}

function giuThuVien() {                     // bộ tính toán đã tải từ lần mở này: nhờ sw.js giữ lại để lần sau không cần mạng
  if (thuVien) navigator.serviceWorker?.controller?.postMessage({ viec: 'giu', ds: thuVien });
}

async function dangKy() {
  if (!TRINH_DUYET || !('serviceWorker' in navigator)) return;
  let co_san = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!co_san) { co_san = true; return giuThuVien(); }      // lần đầu có sw: không cần nạp lại trang
    luu();
    location.reload();
  });
  try {
    const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const cho = () => { if (r.waiting && navigator.serviceWorker.controller) $('ud-moi').hidden = false; };
    cho();
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', cho));
    $('ud-moi').onclick = () => { luu(); $('ud-moi').disabled = true; r.waiting?.postMessage({ viec: 'doi' }); };
    const xem = () => navigator.onLine && r.update().catch(() => {});      // mỗi lần mở và mỗi giờ: hỏi xem có bản mới không
    if (r.active) xem();
    setInterval(xem, 3600e3);
    giuThuVien();
  } catch (e) { console.warn('Chưa bật được chế độ dùng không cần mạng:', e.message); }
}

export function khoiTao() {
  nutCai();
  $('ud-cai').onclick = moHopCai;
  $('ud-cai-ngay').onclick = async () => {
    const l = loiMoi;
    loiMoi = null;                          // mỗi lời mời chỉ dùng được một lần
    await l?.prompt();
    if ((await l?.userChoice)?.outcome !== 'accepted') nutCai();
  };
  $('ud-chep').onclick = async () => {
    try { await navigator.clipboard.writeText($('ud-link').value); $('ud-chep').textContent = 'Đã sao chép'; setTimeout(() => { $('ud-chep').textContent = 'Sao chép link'; }, 2000); } catch { $('ud-link').select(); }
  };
  dangKy();
}
