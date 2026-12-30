// Tab 3: ảnh công trình và thông tin khảo sát công trình. Cả hai lưu theo từng dự án và không bắt buộc.
import { $, S, esc, luu } from './chung.js';
import * as KHO from './kho-tam.js';

const O_KS = [['ngay', 'Ngày khảo sát'], ['nguoi', 'Người khảo sát'], ['loai_mai', 'Loại mái, kết cấu đỡ'], ['tinh_trang', 'Tình trạng mái (rỉ sét, dột)'], ['kich_thuoc', 'Kích thước từng mặt mái (m)'],
  ['huong_doc', 'Hướng và độ dốc mái'], ['che_nang', 'Vật che nắng (cây, nhà cao, bồn nước)'], ['vi_tri_tu', 'Vị trí đặt inverter, tủ điện'], ['cach_mai', 'Khoảng cách từ inverter lên mái (m)'],
  ['dau_noi', 'Điểm đấu nối, vị trí công tơ'], ['van_chuyen', 'Đường vận chuyển vật tư lên mái'], ['ke_hoach', 'Kế hoạch dùng điện sắp tới'], ['ghi_chu', 'Ghi chú khác']];
const CANH_MAX = 2000;                     // ảnh điện thoại thu nhỏ còn 2000 px để kho trong trình duyệt chứa được nhiều dự án
let DS = [], LINK = [], daXoa = null, ksXoa = null;

// ---------- Ảnh công trình ----------
async function thuNho(f) {
  const i = new Image(), url = URL.createObjectURL(f);
  try {
    i.src = url;
    await i.decode();
    const k = Math.min(1, CANH_MAX / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .86));
    if (!b) throw new Error();
    return b;
  } catch { throw new Error('trình duyệt không mở được ảnh này. Hãy chuyển sang JPG hoặc PNG.'); } finally { URL.revokeObjectURL(url); }
}

const noi = (chu, nut = '') => { $('ks-anh-ghi').innerHTML = `${esc(chu)}${nut}`; };
const GHI = 'Ảnh lưu theo dự án, trong trình duyệt trên máy này.';

async function veAnh() {
  DS = S.bo_anh ? (await KHO.dsAnh(S.bo_anh)).sort((a, b) => a.luc - b.luc) : [];
  LINK.forEach(u => URL.revokeObjectURL(u));
  LINK = DS.map(x => URL.createObjectURL(x.du_lieu));
  $('ks-luoi-anh').innerHTML = DS.map((x, i) => `<figure><button type="button" data-mo="${i}" title="Xem ảnh lớn"><img src="${LINK[i]}" alt="${esc(x.ten)}"></button><figcaption><span title="${esc(x.ten)}">${esc(x.ten)}</span><button type="button" class="nut nho-nut" data-xoa="${i}">Xóa</button></figcaption></figure>`).join('');
}

async function themAnh(tep) {
  const loi = [];
  let n = 0;
  noi('Đang lưu ảnh…');
  S.bo_anh ||= 'A-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  luu();
  for (const f of tep) try {
    await KHO.luuAnh({ ma: `${S.bo_anh}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, bo: S.bo_anh, ten: f.name, luc: Date.now() + n / 1000, du_lieu: await thuNho(f) });
    n++;
  } catch (e) { loi.push(`${f.name}: ${e.message}`); }
  navigator.storage?.persist?.().catch(() => {});
  await veAnh();
  noi([n && `Đã lưu ${n} ảnh.`, ...loi, GHI].filter(Boolean).join(' '));
}

// ---------- Khảo sát công trình ----------
function veKs() {
  $('ks-chua').hidden = !!S.ks; $('ks-dien').hidden = !S.ks;
  if (!S.ks) return;
  $('ks-o').innerHTML = O_KS.map(([k, ten]) => `<label>${ten}<input data-k="${k}" ${k === 'ngay' ? 'type="date"' : 'maxlength="500"'} value="${esc(S.ks[k] || '')}"></label>`).join('');
}
/** Bảng khảo sát để đưa vào file Excel; chưa điền gì thì không có. */
export const bangKhaoSat = () => S.ks && O_KS.some(([k]) => k !== 'ngay' && S.ks[k]) ? { 'Khao sat': [['Hạng mục', 'Thông tin'], ...O_KS.filter(([k]) => S.ks[k]).map(([k, ten]) => [ten, k === 'ngay' ? S.ks.ngay.split('-').reverse().join('/') : S.ks[k]])] } : {};

export function khoiTao() {
  const hong = e => noi(e.message);
  noi(GHI);
  veAnh().catch(hong);
  $('ks-anh').addEventListener('change', e => {
    const tep = [...e.target.files];
    e.target.value = '';
    if (tep.length) themAnh(tep).catch(hong);
  });
  $('ks-luoi-anh').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.mo != null) { const i = b.dataset.mo; $('ks-xem-ten').textContent = DS[i].ten; $('ks-xem-anh').src = LINK[i]; $('ks-xem').showModal(); }
    if (b?.dataset.xoa != null) {
      b.disabled = true;
      daXoa = DS[b.dataset.xoa];
      KHO.xoaAnh(daXoa.ma).then(veAnh).then(() => noi(`Đã xóa ${daXoa.ten}. `, '<button type="button" class="nut nho-nut" data-lay-lai="1">Lấy lại</button>')).catch(hong);
    }
  });
  $('ks-anh-ghi').addEventListener('click', e => {
    if (!e.target.dataset.layLai || !daXoa) return;
    const x = daXoa;
    daXoa = null;
    KHO.luuAnh(x).then(veAnh).then(() => noi(GHI)).catch(hong);
  });
  veKs();
  $('ks-bat-dau').onclick = () => { S.ks = ksXoa || { ngay: new Date().toLocaleDateString('sv') }; ksXoa = null; luu(); veKs(); $('ks-o').querySelector('[data-k=nguoi]').focus(); };
  $('ks-o').addEventListener('input', e => { S.ks[e.target.dataset.k] = e.target.value; luu(); });
  $('ks-xoa').onclick = () => {
    ksXoa = O_KS.some(([k]) => k !== 'ngay' && S.ks[k]) ? S.ks : null;
    S.ks = null; luu(); veKs();
    $('ks-bat-dau').textContent = ksXoa ? 'Lấy lại thông tin vừa xóa' : 'Bắt đầu khảo sát';
  };
}
