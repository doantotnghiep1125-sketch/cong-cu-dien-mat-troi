// Trang khảo sát cho khách tự điền: liên hệ, vị trí mái trên ảnh vệ tinh, tiền điện, ảnh. Gửi về nhà máy để nhân viên
// tính toán (công cụ nội bộ + HOMER) rồi gửi báo cáo sau. Trang không cần tải phần tính toán Python nên mở nhanh trên điện thoại.
import { CAU_HINH } from './cau-hinh.js';
import { luuTaiCho } from './kho-tam.js';
import { noiGui } from './noi-nhan.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const so = x => Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const R = 6378137;
const TINH = document.documentElement.dataset.cheDo === 'trinh-duyet';      // bản trang tĩnh, không có máy chủ
const KHOA_NHAP = 'khao-sat-nhap';
const NOI = TINH ? noiGui() : '';
let maPhieu = null, hong = 0;                  // gửi lại vẫn dùng mã cũ, nơi nhận bỏ qua phiếu trùng

const F = { loai: 'nha_o', che: 'nha', gio_dung: 'deu', loai_mai: 'ton', nhu_cau: 'luoi', toa_do: null, zoom: null, mai_ll: [], anh: [], tep: [] };
const TOI_DA = { hoa_don: 12, mai: 4 }, MB = 1024 * 1024, TOI_DA_TONG = 24 * MB;      // cả yêu cầu, tính theo dung lượng thật của ảnh và file
let map, ghim = null, lopMai;

// ---------- Bản đồ ----------
const dienTich = ll => {
  if (ll.length < 3) return 0;
  const g = ll[0], p = ll.map(([a, b]) => [R * (b - g[1]) * Math.PI / 180 * Math.cos(g[0] * Math.PI / 180), R * (a - g[0]) * Math.PI / 180]);
  return Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
};
function taoBanDo() {
  map = L.map('f-ban-do', { maxZoom: 21, zoomSnap: 0.5 }).setView([16, 107.5], 5);
  L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&hl=vi&x={x}&y={y}&z={z}', { subdomains: '0123', maxZoom: 21, maxNativeZoom: 20, attribution: 'Bản đồ © Google' }).addTo(map);
  lopMai = L.layerGroup().addTo(map);
  map.on('click', e => {
    const p = [e.latlng.lat, e.latlng.lng];
    if (F.che === 'mai') { F.mai_ll.push(p); if (!F.toa_do) datGhim(p); }
    else datGhim(p);
    veMai();
  });
}
function datGhim(p) {
  F.toa_do = { vi: p[0], kinh: p[1] };
  F.zoom = map.getZoom();
  if (ghim) ghim.setLatLng(p); else ghim = L.marker(p).addTo(map);
  veMai();
}
function veMai() {
  lopMai.clearLayers();
  if (F.mai_ll.length) L.polygon(F.mai_ll, { color: '#ffab00', weight: 2, fillOpacity: 0.2 }).addTo(lopMai);
  F.mai_ll.forEach(p => L.circleMarker(p, { radius: 4, color: '#ffab00', fillOpacity: 1 }).addTo(lopMai));
  const m2 = dienTich(F.mai_ll);
  $('f-vi-tri').textContent = !F.toa_do ? 'Chưa đánh dấu nhà trên bản đồ.' : `Đã đánh dấu nhà${F.mai_ll.length >= 3 ? `, phần mái khoanh khoảng ${so(m2)} m²` : F.mai_ll.length ? ', đang khoanh mái: chạm thêm góc' : ''}.`;
  $('f-lui').hidden = $('f-xoa-mai').hidden = !F.mai_ll.length;
}
function den(vi, kinh, z = 19) { map.setView([vi, kinh], z); datGhim([vi, kinh]); }
async function tim() {
  const chu = $('f-tim').value.trim();
  $('f-ket-qua').innerHTML = '';
  if (!chu) return;
  const m = chu.match(/(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/) || decodeURIComponent(chu).match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (m) return den(Number(m[1]), Number(m[2]));
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: chu, format: 'jsonv2', limit: 5, countrycodes: 'vn', 'accept-language': 'vi' }));
    const ds = r.ok ? await r.json() : [];
    if (!ds.length) { $('f-ket-qua').innerHTML = '<p class="ghi-chu">Không tìm thấy địa chỉ này. Hãy kéo, phóng to bản đồ tới nhà bạn rồi chạm vào mái.</p>'; return; }
    map.setView([Number(ds[0].lat), Number(ds[0].lon)], 18);
    $('f-ket-qua').innerHTML = (ds.length > 1 ? '<p class="ghi-chu">Chọn kết quả đúng, rồi chạm vào mái nhà của bạn:</p>' + ds.map(d => `<button type="button" class="nut" data-vi="${Number(d.lat)}" data-kinh="${Number(d.lon)}">${esc(d.display_name)}</button>`).join('') : '<p class="ghi-chu">Phóng to và chạm vào đúng mái nhà của bạn.</p>');
  } catch { $('f-ket-qua').innerHTML = '<p class="ghi-chu">Không tìm được lúc này. Hãy kéo bản đồ tới nhà bạn rồi chạm vào mái.</p>'; }
}

// ---------- Ảnh: thu nhỏ trước khi gửi ----------
function thuNho(file, canh, chat) {
  return new Promise((ok, loi) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, canh / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', chat));
    };
    img.onerror = () => loi(new Error('Không mở được ảnh ' + file.name));
    img.src = URL.createObjectURL(file);
  });
}
async function themAnh(files, loai) {
  baoLoi('');
  for (const f of files) {
    if (loai === 'hoa_don' && /\.pdf$/i.test(f.name)) { await themTep(f, 'hoa_don'); continue; }
    if (dem(loai) >= TOI_DA[loai]) { baoLoi(`Tối đa ${TOI_DA[loai]} ${loai === 'hoa_don' ? 'hóa đơn' : 'ảnh mái'}.`); break; }
    try { F.anh.push({ loai, du_lieu: loai === 'hoa_don' ? await thuNho(f, 2400, 0.85) : await thuNho(f, 1600, 0.82) }); } catch (e) { baoLoi(e.message); }      // ảnh hóa đơn giữ nét để máy đọc được chữ
  }
  veAnh();
}
const dem = loai => [...F.anh, ...F.tep].filter(x => x.loai === loai).length;

/** File gửi nguyên bản: hóa đơn PDF, hoặc một file số đo (chọn file mới thì thay file cũ). */
async function themTep(f, loai) {
  const duoi = f.name.split('.').pop().toLowerCase(), cho = loai === 'hoa_don' ? ['pdf'] : ['xlsx', 'xlsm', 'csv', 'txt'];
  if (!cho.includes(duoi)) return baoLoi(duoi === 'xls' ? 'File .xls đời cũ chưa đọc được. Vui lòng mở bằng Excel và lưu lại thành .xlsx.' : 'File số đo cần là Excel (.xlsx) hoặc CSV.');
  if (f.size > 15 * MB) return baoLoi(`File ${f.name} lớn hơn 15 MB.`);
  if (loai === 'hoa_don' && dem(loai) >= TOI_DA.hoa_don) return baoLoi(`Tối đa ${TOI_DA.hoa_don} hóa đơn.`);
  const du = await new Promise((ok, loi) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => loi(r.error); r.readAsDataURL(f); }).catch(() => null);
  if (!du) return baoLoi('Không mở được file ' + f.name);
  if (loai === 'do_tho') F.tep = F.tep.filter(x => x.loai !== 'do_tho');
  F.tep.push({ loai, ten: f.name, du_lieu: 'data:application/octet-stream;base64,' + (du.split(',')[1] || '') });
  baoLoi('');
  veAnh();
}
function veAnh() {
  const anh = loai => F.anh.map((a, i) => a.loai !== loai ? '' : `<figure><img src="${a.du_lieu}" alt="${loai === 'hoa_don' ? 'Ảnh hóa đơn' : 'Ảnh mái nhà'}"><button type="button" class="nut nho-nut" data-bo="${i}">Bỏ ảnh</button></figure>`).join('');
  const tep = loai => F.tep.map((a, i) => a.loai !== loai ? '' : `<figure><div class="tep-gui">${esc(a.ten)}</div><button type="button" class="nut nho-nut" data-bo-tep="${i}">Bỏ file</button></figure>`).join('');
  $('f-ds-hd').innerHTML = anh('hoa_don') + tep('hoa_don');
  $('f-ds-do').innerHTML = tep('do_tho');
  $('f-anh').innerHTML = anh('mai');
}

// ---------- Gửi ----------
function baoLoi(chu) { $('f-loi').hidden = !chu; $('f-loi').textContent = chu || ''; }
function duLieu() {
  return {
    lien_he: { ten: $('f-ten').value.trim(), sdt: $('f-sdt').value.trim(), email: $('f-email').value.trim(), zalo: $('f-nhan').value === 'zalo', nhan_qua: $('f-nhan').value },
    cong_trinh: { loai: F.loai, dia_chi: $('f-dia-chi').value.trim(), toa_do: F.toa_do, zoom: F.zoom, mai_ll: F.mai_ll.length >= 3 ? F.mai_ll : [], mai_m2: F.mai_ll.length >= 3 ? Math.round(dienTich(F.mai_ll)) : null, loai_mai: F.loai_mai },
    dien: { tien: Number($('f-tien').value.replace(/\D/g, '')) || null, kwh: Number($('f-kwh').value) || null, gio_dung: F.gio_dung },
    nhu_cau: F.nhu_cau, ghi_chu: $('f-ghi-chu').value.trim(), dong_y: $('f-dong-y').checked, anh: F.anh, tep: F.tep,
  };
}
/** Bản đủ dữ liệu của yêu cầu (cả ảnh và file), cùng dạng với bản máy chủ trả về cho tab 1. */
function banDu(y, ma) {
  const anh = y.anh.map((a, i) => ({ ten: `${i + 1}_${a.loai}.jpg`, du_lieu: a.du_lieu }));
  const tep = y.tep.map((a, i) => ({ ten: `${i + 1}_${a.loai}.${a.ten.split('.').pop().toLowerCase()}`, goc: a.ten, du_lieu: a.du_lieu }));
  return { ...y, ma, luc: new Date().toISOString(), trang_thai: 'moi', anh: anh.map(a => a.ten), tep: tep.map(({ ten, goc }) => ({ ten, goc })), anh_du_lieu: anh, tep_du_lieu: tep };
}
function kiemTra(y) {
  if (!y.lien_he.ten) return ['f-ten', 'Vui lòng nhập họ tên.'];
  if (!/^\+?\d{9,13}$/.test(y.lien_he.sdt.replace(/[^\d+]/g, ''))) return ['f-sdt', 'Số điện thoại chưa đúng.'];
  if (y.lien_he.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(y.lien_he.email)) return ['f-email', 'Email chưa đúng, hoặc để trống.'];
  if (y.lien_he.nhan_qua === 'email' && !y.lien_he.email) return ['f-email', 'Bạn chọn nhận báo cáo qua email: vui lòng nhập email.'];
  if (!y.cong_trinh.dia_chi) return ['f-dia-chi', 'Vui lòng nhập địa chỉ công trình.'];
  if (!y.cong_trinh.toa_do) return ['f-ban-do', 'Vui lòng chạm vào mái nhà của bạn trên bản đồ.'];
  if (!y.dien.tien && !y.dien.kwh && !dem('hoa_don') && !dem('do_tho')) return ['f-tien', 'Vui lòng nhập tiền điện, hoặc gửi hóa đơn, hoặc gửi file số đo điện (chỉ cần một mục).'];
  if ([...y.anh, ...y.tep].reduce((a, x) => a + x.du_lieu.length * 3 / 4, 0) > TOI_DA_TONG) return ['f-anh-hd', 'Ảnh và file gửi kèm vượt quá 24 MB. Vui lòng bỏ bớt.'];
  if (!y.dong_y) return ['f-dong-y', 'Vui lòng đánh dấu đồng ý ở trên.'];
  return null;
}
const taoMa = () => new Date().toISOString().slice(0, 19).replace(/\D/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2-') + [...crypto.getRandomValues(new Uint8Array(3))].map(x => x.toString(16).padStart(2, '0')).join('');
async function guiGoogle(y) {
  const r = await fetch(NOI, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(y) }), chu = await r.text();
  if (!r.ok) throw new Error();
  if (chu === 'ok') return;                      // mã Apps Script bản cũ
  const k = JSON.parse(chu);
  if (!k.ok) throw new Error(k.loi);
}
async function gui(e) {
  e.preventDefault();
  const y = duLieu(), sai = kiemTra(y);
  if (sai) { baoLoi(sai[1]); $(sai[0]).scrollIntoView({ behavior: 'smooth', block: 'center' }); $(sai[0]).focus?.(); return; }
  baoLoi('');
  const nut = $('f-gui');
  nut.disabled = true; nut.textContent = 'Đang gửi...';
  try {
    let ma, tay = null;
    if (!TINH) {
      const r = await fetch('api/khao-sat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) });
      const k = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(k.loi || 'Chưa gửi được, vui lòng thử lại.');
      ma = k.ma;
    } else {
      ma = maPhieu ||= taoMa();
      if (NOI) try { await guiGoogle({ ...y, ma }); } catch {
        if (++hong < 2) throw new Error('Chưa gửi được, có thể do mạng yếu. Vui lòng bấm gửi lại.');
        tay = banDu(y, ma);                      // hỏng hai lần: để khách tự gửi file, không mất công điền
      } else { tay = banDu(y, ma); await luuTaiCho(tay).catch(() => {}); }      // chưa cài nơi nhận: tab 1 trên cùng máy lấy được ngay; máy khác thì gửi file
    }
    localStorage.removeItem(KHOA_NHAP);
    $('ks-form').hidden = true;
    $('ks-xong').hidden = false;
    $('ks-ma').textContent = `Mã yêu cầu: ${ma}`;
    const qua = { zalo: `qua Zalo số ${y.lien_he.sdt}`, email: `qua email ${y.lien_he.email}`, goi: `bằng cách gọi số ${y.lien_he.sdt}` }[y.lien_he.nhan_qua];
    $('ks-loi-cam-on').textContent = `Cảm ơn ${y.lien_he.ten}. Kỹ sư sẽ xem vị trí mái và điện năng sử dụng của bạn, tính toán chi tiết rồi gửi báo cáo ${qua}. Nếu cần khảo sát tận nơi, chúng tôi sẽ gọi hẹn trước.${CAU_HINH.sdt ? ` Cần hỏi gấp, vui lòng gọi ${CAU_HINH.sdt}.` : ''}`;
    if (tay) {
      $('ks-tieu-de').textContent = 'Đã tạo yêu cầu, còn một bước gửi';
      $('ks-loi-cam-on').textContent = `Bạn gửi file yêu cầu dưới đây cho kỹ sư qua Zalo hoặc email${CAU_HINH.sdt ? ` (Zalo ${CAU_HINH.sdt})` : ''}${CAU_HINH.email ? ` (${CAU_HINH.email})` : ''}. File gồm thông tin, ảnh và số liệu bạn vừa điền.`;
      const f = new File([JSON.stringify(tay)], `yeu-cau-${ma}.txt`, { type: 'text/plain' });      // điện thoại chỉ cho chia sẻ vài loại file, .txt thì được
      $('ks-chia').hidden = !navigator.canShare?.({ files: [f] });
      $('ks-chia').onclick = () => navigator.share({ files: [f], title: 'Yêu cầu khảo sát điện mặt trời' }).catch(() => {});
      $('ks-tai').classList.toggle('chinh', $('ks-chia').hidden);
      $('ks-tai').hidden = false;
      $('ks-tai').onclick = () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(tay)], { type: 'application/json' }));
        a.download = `yeu-cau-${ma}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
    }
    scrollTo(0, 0);
  } catch (l) {
    baoLoi(l.message);
  } finally { nut.disabled = false; nut.textContent = 'Gửi yêu cầu khảo sát'; }
}

// ---------- Nhớ phần đã điền (trừ ảnh và file), lỡ tải lại trang không mất ----------
const O_NHAP = ['f-ten', 'f-sdt', 'f-email', 'f-nhan', 'f-dia-chi', 'f-tien', 'f-kwh', 'f-ghi-chu'];
function nhoNhap() {
  try { localStorage.setItem(KHOA_NHAP, JSON.stringify({ o: Object.fromEntries(O_NHAP.map(id => [id, $(id).value])), F: { ...F, anh: [], tep: [] } })); } catch { /* bộ nhớ đầy */ }
}
function layNhap() {
  try {
    const c = JSON.parse(localStorage.getItem(KHOA_NHAP));
    if (!c) return;
    O_NHAP.forEach(id => { if (c.o?.[id] != null) $(id).value = c.o[id]; });
    Object.assign(F, c.F, { anh: [], tep: [] });
  } catch { /* dữ liệu cũ hỏng: bỏ qua */ }
}

function dongBo() {
  document.querySelectorAll('[data-o]').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === F[g.dataset.o]))));
  $('f-ban-do').classList.toggle('dang-khoanh', F.che === 'mai');
}

// ---------- Khởi tạo ----------
if (CAU_HINH.ten_don_vi) $('ks-don-vi').textContent = CAU_HINH.ten_don_vi + (CAU_HINH.sdt ? ` · ${CAU_HINH.sdt}` : '');
layNhap();
taoBanDo();
if (F.toa_do) { map.setView([F.toa_do.vi, F.toa_do.kinh], F.zoom || 19); ghim = L.marker([F.toa_do.vi, F.toa_do.kinh]).addTo(map); }
veMai(); dongBo();
document.querySelectorAll('[data-o]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { F[g.dataset.o] = b.dataset.v; dongBo(); nhoNhap(); } }));
$('f-tien').addEventListener('input', e => { const n = e.target.value.replace(/\D/g, ''); e.target.value = n ? so(n) : ''; });
$('ks-form').addEventListener('input', () => { nhoNhap(); baoLoi(''); });
$('ks-form').addEventListener('submit', gui);
$('f-tim-nut').onclick = tim;
$('f-tim').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tim(); } });
$('f-ket-qua').addEventListener('click', e => { const b = e.target.closest('[data-vi]'); if (b) map.setView([Number(b.dataset.vi), Number(b.dataset.kinh)], 19); });
$('f-toi').onclick = () => navigator.geolocation.getCurrentPosition(p => den(p.coords.latitude, p.coords.longitude), () => baoLoi('Không lấy được vị trí. Hãy cho phép trình duyệt dùng vị trí, hoặc tìm theo địa chỉ.'), { enableHighAccuracy: true, timeout: 15000 });
$('f-lui').onclick = () => { F.mai_ll.pop(); veMai(); nhoNhap(); };
$('f-xoa-mai').onclick = () => { F.mai_ll = []; veMai(); nhoNhap(); };
$('f-anh-hd').addEventListener('change', e => { themAnh([...e.target.files], 'hoa_don'); e.target.value = ''; });
$('f-anh-mai').addEventListener('change', e => { themAnh([...e.target.files], 'mai'); e.target.value = ''; });
$('f-do-tho').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) themTep(f, 'do_tho'); });
for (const id of ['f-anh', 'f-ds-hd', 'f-ds-do']) $(id).addEventListener('click', e => {
  const { bo, boTep } = e.target.dataset;
  if (bo != null) F.anh.splice(Number(bo), 1); else if (boTep != null) F.tep.splice(Number(boTep), 1); else return;
  veAnh();
});
document.querySelectorAll('[data-tha]').forEach(o => {
  ['dragenter', 'dragover'].forEach(t => o.addEventListener(t, ev => { ev.preventDefault(); o.classList.add('keo'); }));
  ['dragleave', 'drop'].forEach(t => o.addEventListener(t, () => o.classList.remove('keo')));
  o.addEventListener('drop', ev => { ev.preventDefault(); const ds = [...ev.dataTransfer.files], hd = o.dataset.tha === 'f-anh-hd';
    if (o.dataset.tha === 'f-do-tho') { if (ds[0]) themTep(ds[0], 'do_tho'); return; }
    themAnh(ds.filter(x => x.type.startsWith('image/') || hd && /\.pdf$/i.test(x.name)), hd ? 'hoa_don' : 'mai');
  });
});
