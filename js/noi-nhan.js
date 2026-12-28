// Nơi nhận yêu cầu khảo sát: một Web app Google Apps Script (nhan-khao-sat.gs) trong tài khoản Google của nhân viên.
// Dùng chung cho biểu mẫu của khách (chỉ biết địa chỉ gửi) và tab 1 (biết thêm khóa xem, chỉ lưu trong trình duyệt của nhân viên).
import { CAU_HINH } from './cau-hinh.js';

const KHOA_LUU = 'cong-cu-noi-nhan';
/** Mã Web app trong link https://script.google.com/macros/s/<mã>/exec (tài khoản trường, công ty có thêm tên miền ở giữa). */
export const maTuLink = chu => (String(chu || '').trim().match(/^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/([\w-]{20,150})\/exec(?:[?#].*)?$/) || [])[1] || '';
export const diaChi = ma => `https://script.google.com/macros/s/${ma}/exec`;
export const maCaiSan = () => maTuLink(CAU_HINH.noi_nhan);

/** Biểu mẫu của khách: nơi nhận cài sẵn trong cau-hinh.js, hoặc nằm trong link nhân viên gửi (?n=<mã>). */
export function noiGui() {
  const n = maCaiSan() || new URLSearchParams(location.search).get('n') || '';
  return /^[\w-]{20,150}$/.test(n) ? diaChi(n) : '';
}

// ---------- Phía nhân viên ----------
export function docCai() { try { return JSON.parse(localStorage.getItem(KHOA_LUU)) || {}; } catch { return {}; } }
export function luuCai(x) { localStorage.setItem(KHOA_LUU, JSON.stringify(x)); }
export function maNoi() { return maCaiSan() || docCai().ma || ''; }
export const daNoi = () => !!(maNoi() && docCai().khoa);

/** Link biểu mẫu gửi khách. Chạy trên máy này (127.0.0.1) thì khách không mở được, nên dùng địa chỉ công khai trong cau-hinh.js. */
export function linkKhach() {
  const tai_may = ['127.0.0.1', 'localhost'].includes(location.hostname), cong_khai = /^https:\/\/.+/.test(CAU_HINH.link_cong_khai) ? CAU_HINH.link_cong_khai.replace(/\/*$/, '/') : '';
  const u = new URL('khao-sat.html', tai_may && cong_khai ? cong_khai : location.href);
  if (!maCaiSan() && maNoi()) u.searchParams.set('n', maNoi());
  return { link: u.href, mo_duoc: !tai_may || !!cong_khai };
}

/** Việc của nhân viên. Khóa nằm trong nội dung gửi, không nằm trên địa chỉ. */
export async function goiScript(viec, than = {}, ma = maNoi(), khoa = docCai().khoa) {
  let k;
  try {
    const r = await fetch(diaChi(ma), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...than, viec, khoa }) });
    k = await r.json();
  } catch { throw new Error('Không đọc được từ Google. Hãy kiểm tra mạng, và khi triển khai mục "Người có quyền truy cập" phải là "Bất kỳ ai".'); }
  if (k.loi) throw new Error(k.loi);
  return k;
}
export const taoKhoa = () => [...crypto.getRandomValues(new Uint8Array(18))].map(x => x.toString(16).padStart(2, '0')).join('');
/** Mã Apps Script đã điền sẵn khóa xem và email, để dán thẳng vào Google. */
export async function maScript(khoa, email = '') {
  const r = await fetch('nhan-khao-sat.gs');
  if (!r.ok) throw new Error('Không tải được mã. Hãy tải lại trang.');
  const ma = await r.text(), dien = (s, o, v) => s.replace(new RegExp(`^(\\s*${o}: )'',`, 'm'), (_, d) => `${d}'${v}',`);
  return dien(dien(ma, 'khoa_xem', khoa), 'email_nhan', /^[\w.+-]+@[\w.-]+\.\w+$/.test(email) ? email : '');
}
