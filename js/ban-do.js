// Tab 4: tìm vị trí trên Google Maps và chụp vùng bản đồ làm ảnh mái.
// Bản đồ nhúng không cho trang này đọc vị trí và mức zoom, nên việc kéo và zoom do lớp phủ ở đây điều khiển: nhờ vậy luôn biết đúng tỉ lệ.
import { $, S, esc, goi, luu } from './chung.js';
import { moAnh } from './mai.js';

const ZOOM_MAX = 20;      // trên mức này Google tự hạ zoom mà không báo, tỉ lệ sẽ sai
const ZOOM_MIN = 5;
let da_mo = false, hen;
const tam = () => S.toa_do || { vi: 16.0, kinh: 107.5 };
const zoom = () => S.toa_do ? S.map_zoom : ZOOM_MIN;
const bao = t => { $('bd-bao').textContent = t; };

function ve(q) {
  const { vi, kinh } = tam(), dia = q ? 'q=' + encodeURIComponent(q) : `ll=${vi.toFixed(7)},${kinh.toFixed(7)}`;
  const url = `https://www.google.com/maps?${dia}&z=${q ? 17 : zoom()}&t=k&hl=vi&output=embed`;
  const k = $('bd-khung'), moi = k.cloneNode();     // thay khung mới để không thêm bước vào nút Quay lại của trình duyệt
  moi.style.transform = '';
  moi.src = url;
  k.replaceWith(moi);
  da_mo = true;
  $('bd-phu').hidden = !!q;
  $('bd-tam').hidden = !S.toa_do || !!q;
  $('bd-google').href = q ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : `https://www.google.com/maps/@${vi.toFixed(7)},${kinh.toFixed(7)},${zoom()}z/data=!3m1!1e3`;
  $('bd-chup').disabled = $('bd-vao').disabled = $('bd-ra').disabled = !S.toa_do || !!q;
  if (S.toa_do && !q) {
    $('bd-vao').disabled = S.map_zoom >= ZOOM_MAX;
    $('bd-toa-do').textContent = `Tâm bản đồ: ${vi.toFixed(6)}, ${kinh.toFixed(6)}. Mức zoom ${S.map_zoom}. Khung rộng khoảng ${Math.round(metMoiPixel() * $('bd-o').clientWidth)} m. Dùng tọa độ này cho Location trong HOMER.`;
  } else $('bd-toa-do').textContent = '';
}
const metMoiPixel = () => 156543.03392 * Math.cos(tam().vi * Math.PI / 180) / 2 ** zoom();

function den(vi, kinh, z = 19) {
  S.toa_do = { vi, kinh };
  S.map_zoom = z;
  S.mua = vi > 18 ? 'bac' : vi > 11.8 ? 'trung' : 'nam';      // gợi ý mùa tải ở tab 6, người dùng đổi được
  $('bd-ket-qua').innerHTML = '';
  luu(); ve();
}

async function tim() {
  const chu = $('bd-chu').value.trim();
  if (!chu) return;
  $('bd-ket-qua').innerHTML = '';
  bao('Đang tìm…');
  try {
    const r = await goi('ban-do', { chu });
    if (r.vi != null) { den(r.vi, r.kinh); return bao('Đã đến đúng tọa độ.'); }
  } catch (e) { return bao(e.message); }
  let ds = [];
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: chu, format: 'jsonv2', limit: 5, countrycodes: 'vn', 'accept-language': 'vi' }));
    ds = r.ok ? await r.json() : [];
  } catch { /* mất mạng hoặc dịch vụ bận: dùng cách dán tọa độ */ }
  if (ds.length) {
    $('bd-ket-qua').innerHTML = '<p class="ghi-chu">Chọn kết quả đúng (tìm địa chỉ bằng dữ liệu © OpenStreetMap):</p>' + ds.map(d => `<button class="nut" data-vi="${Number(d.lat)}" data-kinh="${Number(d.lon)}">${esc(d.display_name)}</button>`).join('');
    den0(ds[0]);
    bao('Đang hiện kết quả đầu tiên. Nếu chưa đúng nhà, hãy kéo bản đồ, hoặc chép tọa độ từ Google Maps rồi dán vào ô trên.');
  } else {
    ve(chu);
    bao('Google Maps đang hiện kết quả cho địa chỉ này, nhưng trang chưa biết tọa độ. Bấm "Mở trong Google Maps", bấm chuột phải vào mái nhà, bấm dòng tọa độ để chép rồi dán vào ô trên.');
  }
}
function den0(d) { const h = $('bd-ket-qua').innerHTML; den(Number(d.lat), Number(d.lon), 18); $('bd-ket-qua').innerHTML = h; }

/** Dời tâm bản đồ theo số pixel đã kéo (phép chiếu Mercator). */
function doi(dx, dy) {
  const W = 256 * 2 ** zoom(), { vi, kinh } = tam(), s = Math.sin(vi * Math.PI / 180);
  const x = (kinh + 180) / 360 * W - dx, y = (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W - dy;
  S.toa_do = { vi: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / W))) * 180 / Math.PI, kinh: x / W * 360 - 180 };
  luu(); ve();
}
function doiZoom(d) {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, S.map_zoom + d));
  if (S.toa_do && z !== S.map_zoom) { S.map_zoom = z; luu(); ve(); }
}

/** Dùng ảnh chụp từ bản đồ: he_so là số pixel ảnh trên mỗi pixel màn hình. */
async function dungAnh(blob, he_so) {
  Object.assign(S, { ti_le: 'zoom', vi_do: +tam().vi.toFixed(6), zoom: S.map_zoom, he_so_anh: +he_so.toFixed(4), bac: 0 });
  await moAnh(new File([blob], 'ban-do.png', { type: 'image/png' }), true);
  $('mai-lam').scrollIntoView({ behavior: 'smooth' });
}

async function chup() {
  if (!navigator.mediaDevices?.getDisplayMedia) return bao('Trình duyệt này không chụp được. Hãy nhấn Win + Shift + S, chụp vùng bản đồ rồi quay lại trang và nhấn Ctrl + V.');
  let luong;
  try {
    $('bd-o').scrollIntoView({ block: 'center' });
    luong = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
    const v = document.createElement('video');
    v.srcObject = luong; v.muted = true;
    await v.play();
    $('bd-o').classList.add('dang-chup');
    $('bd-o').scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 900));          // chờ thanh chia sẻ hiện xong và khung hình mới nhất
    const b = $('bd-o').getBoundingClientRect(), k = v.videoWidth / innerWidth;
    if (Math.abs(v.videoHeight / innerHeight / k - 1) > .02) throw new Error('Chưa chụp đúng: hãy chọn chính thẻ (tab) này trong hộp thoại chia sẻ.');
    if (b.top < 0 || b.bottom > innerHeight) throw new Error('Cửa sổ thấp hơn khung bản đồ. Hãy phóng to cửa sổ, hoặc thu nhỏ trang bằng Ctrl và dấu trừ, rồi chụp lại.');
    const c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext('2d').drawImage(v, b.left * k, b.top * k, b.width * k, b.height * k, 0, 0, c.width, c.height);
    luong.getTracks().forEach(t => t.stop());
    await dungAnh(await new Promise(r => c.toBlob(r, 'image/png')), k);
    bao('Đã chụp. Tỉ lệ và hướng Bắc được đặt tự động.');
  } catch (e) {
    bao(e.name === 'NotAllowedError' ? 'Chưa chụp vì bạn chưa cho phép chia sẻ thẻ này.' : e.message);
  } finally {
    luong?.getTracks().forEach(t => t.stop());
    $('bd-o').classList.remove('dang-chup');
  }
}

export function khoiTao() {
  const moTrang = () => { if (!da_mo && $('trang-mai').classList.contains('mo-ra')) ve(); };
  document.addEventListener('mo-tab', moTrang);
  $('bd-form').addEventListener('submit', e => { e.preventDefault(); tim(); });
  $('bd-ket-qua').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { den(Number(b.dataset.vi), Number(b.dataset.kinh)); bao(''); } });
  $('bd-toi').onclick = () => {
    bao('Đang lấy vị trí của máy…');
    navigator.geolocation.getCurrentPosition(p => { den(p.coords.latitude, p.coords.longitude); bao(`Vị trí của máy, sai số khoảng ${Math.round(p.coords.accuracy)} m.`); }, () => bao('Không lấy được vị trí. Hãy cho phép trình duyệt dùng vị trí, hoặc tìm theo địa chỉ.'), { enableHighAccuracy: true, timeout: 15000 });
  };
  $('bd-vao').onclick = () => doiZoom(1);
  $('bd-ra').onclick = () => doiZoom(-1);
  $('bd-chup').onclick = chup;
  const p = $('bd-phu');
  let dau = null;
  p.addEventListener('pointerdown', e => { if (S.toa_do) { dau = [e.clientX, e.clientY]; p.setPointerCapture(e.pointerId); } });
  p.addEventListener('pointermove', e => { if (dau) $('bd-khung').style.transform = `translate(${e.clientX - dau[0]}px,${e.clientY - dau[1]}px)`; });
  p.addEventListener('pointerup', e => { if (!dau) return; const [x, y] = dau; dau = null; if (Math.hypot(e.clientX - x, e.clientY - y) > 3) doi(e.clientX - x, e.clientY - y); else $('bd-khung').style.transform = ''; });
  p.addEventListener('pointercancel', () => { dau = null; $('bd-khung').style.transform = ''; });
  p.addEventListener('dblclick', () => doiZoom(1));
  addEventListener('resize', () => { clearTimeout(hen); hen = setTimeout(() => { if (da_mo && !$('bd-phu').hidden) ve(); }, 400); });
  document.addEventListener('paste', async e => {
    const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
    if (!f || !$('trang-mai').classList.contains('mo-ra')) return;
    e.preventDefault();
    if (!S.toa_do) { await moAnh(f); return bao('Đã dán ảnh. Hãy đo tỉ lệ vì chưa chọn vị trí trên bản đồ.'); }
    await dungAnh(f, devicePixelRatio);
    bao('Đã dán ảnh với tỉ lệ của bản đồ trên trang này. Nếu bạn chụp từ nơi khác, hãy chọn "Đo đoạn đã biết chiều dài" để đo lại.');
  });
}
