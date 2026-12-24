// Tab 4: tìm vị trí, vẽ mái và bố trí tấm pin trực tiếp trên ảnh vệ tinh Google Maps (thư viện bản đồ Leaflet).
// Tọa độ đỉnh mái được đổi ra mét quanh góc mái đầu tiên, nên không cần chụp màn hình hay đo tỉ lệ.
import { $, S, KQ, esc, so, gon, goi, luu, doi, tamPin, the, canhBao, tuyChon, khiCoKetQua } from './chung.js';
import { moAnh } from './mai.js';

const R = 6378137;
const LOP = {
  g: ['https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', { subdomains: '0123', maxNativeZoom: 20, attribution: 'Ảnh vệ tinh © Google' }],
  gy: ['https://mt{s}.google.com/vt/lyrs=y&hl=vi&x={x}&y={y}&z={z}', { subdomains: '0123', maxNativeZoom: 20, attribution: 'Bản đồ © Google' }],
  esri: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, attribution: 'Ảnh vệ tinh © Esri, Maxar, Earthstar Geographics' }],
};
const HUONG = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
const tenHuong = a => `${HUONG[Math.round(((a % 360) + 360) % 360 / 45) % 8]} (${so(a)}°)`;
const homer = a => ((a - 180 + 540) % 360) - 180;          // HOMER: 0 là Nam, dương về phía Tây
const kc = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

let map = null, nen = null, lopLuu, lopDang, lopTam, veO;
let che = null;           // 'mai': đang chấm góc mái, 'vat': đang chấm vật cản
let D = null;             // mái đang thiết kế
let hen, luot = 0;
const bao = t => { $('bd-bao').textContent = t; };
const L = () => window.L;

// ---------- Đổi tọa độ: mét quanh góc mái đầu tiên, x về Đông, y về Nam (như pixel ảnh, 1 m = 1 pixel) ----------
const raM = (g, [vi, kinh]) => [R * (kinh - g[1]) * Math.PI / 180 * Math.cos(g[0] * Math.PI / 180), -R * (vi - g[0]) * Math.PI / 180];
const raLL = (g, [x, y]) => [g[0] - y / R * 180 / Math.PI, g[1] + x / (R * Math.cos(g[0] * Math.PI / 180)) * 180 / Math.PI];

// ---------- Kích thước: chiều dài cạnh, diện tích mặt bằng, hình chữ nhật ----------
const doDai = (a, b) => Math.hypot(...raM(a, b));
function dienTichM(ll) {
  if (ll.length < 3) return 0;
  const p = ll.map(x => raM(ll[0], x));
  return Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
}
const giua = ll => [ll.reduce((s, p) => s + p[0], 0) / ll.length, ll.reduce((s, p) => s + p[1], 0) / ll.length];
const nhan = (p, chu, lop = '') => L().marker(p, { interactive: false, keyboard: false, icon: L().divIcon({ className: 'tk-nhan ' + lop, html: `<span>${chu}</span>`, iconSize: null }) });
/** Ghi chiều dài từng cạnh lên giữa cạnh, và diện tích mặt bằng ở giữa hình nếu đã khép. */
function veKichThuoc(ll, kin, lop, kieu = '') {
  const n = ll.length;
  for (let i = 0; i < (kin ? n : n - 1); i++) {
    const a = ll[i], b = ll[(i + 1) % n];
    nhan([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], so(doDai(a, b), 2) + ' m', kieu).addTo(lop);
  }
  if (kin && n >= 3) nhan(giua(ll), so(dienTichM(ll), 1) + ' m²', kieu + ' dt').addTo(lop);
}
/** Bốn góc hình chữ nhật: góc a, cạnh thứ nhất dài `dai` theo hướng `goc` (độ từ Bắc), bề rộng `rong` về phía `ben` (1: bên phải, -1: bên trái). */
function chuNhatTu(a, dai, rong, goc, ben) {
  const r = goc * Math.PI / 180, u = [Math.sin(r), -Math.cos(r)], n = [ben * Math.cos(r), ben * Math.sin(r)];
  return [[0, 0], [dai * u[0], dai * u[1]], [dai * u[0] + rong * n[0], dai * u[1] + rong * n[1]], [rong * n[0], rong * n[1]]].map(p => raLL(a, p));
}
/** Hình chữ nhật từ ba lần bấm: hai góc của một cạnh, rồi một điểm cho bề rộng. */
function chuNhat3(a, b, c) {
  const B = raM(a, b), C = raM(a, c), dai = Math.hypot(...B);
  if (dai < 0.05) return null;
  const goc = (Math.atan2(B[0], -B[1]) * 180 / Math.PI + 360) % 360, r = goc * Math.PI / 180;
  const d = (C[0] - B[0]) * Math.cos(r) + (C[1] - B[1]) * Math.sin(r);
  return { dai, rong: Math.abs(d), goc: Math.round(goc * 10) / 10, ben: d < 0 ? -1 : 1 };
}
const cachVe = () => $('tk-cach').value;

/** Hình xem trước theo con trỏ chuột khi đang vẽ: đoạn đang kéo và chiều dài, hoặc hình chữ nhật và kích thước. */
function veTam(c) {
  lopTam.clearLayers();
  if (!che || !D) return;
  const ds = che === 'mai' ? D.ll : D.vat_dang, mau = che === 'mai' ? '#ffab00' : '#e62828', kieu = che === 'mai' ? 'tam' : 'vat';
  if (!ds.length || !c) return;
  const p = [c.lat, c.lng];
  if (cachVe() === 'cn' && ds.length === 2) {
    const h = chuNhat3(ds[0], ds[1], p);
    if (!h) return;
    const q = chuNhatTu(ds[0], h.dai, h.rong, h.goc, h.ben);
    L().polygon(q, { color: mau, weight: 2, dashArray: '5 4', fillOpacity: 0.15, interactive: false }).addTo(lopTam);
    veKichThuoc(q, true, lopTam, kieu);
    return;
  }
  const cuoi = ds.at(-1);
  L().polyline([cuoi, p], { color: mau, weight: 2, dashArray: '5 4', interactive: false }).addTo(lopTam);
  nhan([(cuoi[0] + p[0]) / 2, (cuoi[1] + p[1]) / 2], so(doDai(cuoi, p), 2) + ' m', kieu).addTo(lopTam);
  if (cachVe() !== 'cn' && ds.length >= 2) {
    const q = [...ds, p];
    L().polygon(q, { stroke: false, fillColor: mau, fillOpacity: 0.12, interactive: false }).addTo(lopTam);
    nhan(giua(q), so(dienTichM(q), 1) + ' m²', kieu + ' dt').addTo(lopTam);
  }
}

function maiMoi() {
  return { sua: null, ll: [], dong: false, vat: [], vat_dang: [], ten: 'Mái ' + (S.ds_mai.length + 1), kieu: 'doc', nghieng: S.nghieng ?? 10, nghieng_tam: 10,
    huong: null, huong_tay: false, doc: true, chu_nhat: null, lui_bien: S.lui_bien ?? 0.5, khe: 0.02, khe_hang: '', hang: 0, bo: [], kq: null };
}

/** Dữ liệu gửi đi để tính một mái vẽ trên bản đồ. */
function yeuCauMai(m) {
  const g = m.ll[0];
  return { dinh: m.ll.map(p => raM(g, p)), vat_can: (m.vat ?? m.vat_ll ?? []).map(v => v.map(p => raM(g, p))), mpp: 1, bac: 0, noc: 'dai', vi_do: g[0],
    nghieng: m.kieu === 'bang' ? 0 : m.nghieng, kieu: m.kieu, nghieng_tam: m.nghieng_tam, huong: m.huong, doc: m.doc,
    lui_bien: m.lui_bien, khe: m.khe, khe_hang: m.khe_hang === '' ? null : m.khe_hang, hang: m.hang, bo: m.bo };
}

/** Tính mái đã lưu, nhớ kết quả để khỏi tính lại mỗi lần vẽ lại bản đồ. */
const NHO = new Map();
function tinhNho(y) {
  const k = JSON.stringify(y);
  if (!NHO.has(k)) {
    if (NHO.size > 50) NHO.delete(NHO.keys().next().value);
    NHO.set(k, goi('mai/tinh', y).catch(e => { NHO.delete(k); throw e; }));
  }
  return NHO.get(k);
}

// ---------- Vẽ ----------
function veLuu() {
  if (!map) return;
  lopLuu.clearLayers();
  const yc = S.yeu_cau;
  if (yc?.toa_do) L().circleMarker([yc.toa_do.vi, yc.toa_do.kinh], { radius: 7, color: '#c2185b', weight: 2, fillOpacity: 0.3, interactive: false }).bindTooltip('Nhà khách đánh dấu').addTo(lopLuu);
  if (yc?.mai_ll?.length >= 3) L().polygon(yc.mai_ll, { color: '#c2185b', weight: 2, dashArray: '6 5', fill: false, interactive: false }).bindTooltip(`Phần mái khách khoanh${yc.mai_m2 ? `, khoảng ${so(yc.mai_m2)} m²` : ''}`).addTo(lopLuu);
  S.ds_mai.forEach((m, i) => {
    if (m.nguon !== 'ban_do' || (D && D.sua === i)) return;
    const vien = L().polygon(m.ll, { color: '#ffab00', weight: 2, fillOpacity: 0.08 }).addTo(lopLuu);
    vien.bindTooltip(`${esc(m.ten)}: ${so(m.tam)} tấm, ${so(m.kwp, 2)} kWp`, { sticky: true });
    vien.on('click', e => { L().DomEvent.stopPropagation(e); if (che) themDiem(e.latlng); else suaMai(i); });
    m.vat_ll?.forEach(v => L().polygon(v, { color: '#e62828', weight: 1, fillOpacity: 0.4, interactive: false }).addTo(lopLuu));
    tinhNho({ ...yeuCauMai(m), tam: tamPin() }).then(r => {
      if (S.ds_mai[i] !== m || (D && D.sua === i)) return;
      r.o.forEach((o, j) => { if (!r.bo.includes(j)) L().polygon(o.map(p => raLL(m.ll[0], p)), { renderer: veO, color: '#c4dbff', weight: 0.6, fillColor: '#1d3f8f', fillOpacity: 0.8, interactive: false }).addTo(lopLuu); });
    }).catch(() => {});
  });
}

function veDang() {
  if (!map) return;
  lopDang.clearLayers();
  lopTam?.clearLayers();
  if (!D) return;
  const goc = D.ll[0];
  if (D.dong && D.kq) {
    D.kq.o.forEach((o, j) => {
      const bo = D.bo.includes(j);
      L().polygon(o.map(p => raLL(goc, p)), bo
        ? { renderer: veO, color: '#ffffff', weight: 1, dashArray: '3 3', fillColor: '#ffffff', fillOpacity: 0.12 }
        : { renderer: veO, color: '#c4dbff', weight: 0.8, fillColor: '#1d3f8f', fillOpacity: 0.85 })
        .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); D.bo = bo ? D.bo.filter(x => x !== j) : [...D.bo, j]; tinh(); })
        .addTo(lopDang);
    });
  }
  if (D.ll.length > 1) (D.dong ? L().polygon : L().polyline)(D.ll, { color: '#ffab00', weight: 2.5, fillOpacity: 0.05, interactive: false }).addTo(lopDang);
  if (D.ll.length > 1) veKichThuoc(D.ll, D.dong, lopDang);
  D.vat.forEach(v => veKichThuoc(v, true, lopDang, 'vat'));
  D.vat.forEach((v, k) => L().polygon(v, { color: '#e62828', weight: 1.5, fillOpacity: 0.45 })
    .bindTooltip('Vật cản. Bấm để xóa.', { sticky: true })
    .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); D.vat.splice(k, 1); D.bo = []; tinh(); })
    .addTo(lopDang));
  if (D.vat_dang.length) L().polyline(D.vat_dang, { color: '#e62828', weight: 2, interactive: false }).addTo(lopDang);
  D.vat_dang.forEach(p => L().circleMarker(p, { radius: 4, color: '#e62828', fillOpacity: 1, interactive: false }).addTo(lopDang));
  D.ll.forEach((p, k) => {
    const m = L().marker(p, { draggable: true, icon: L().divIcon({ className: 'tk-dinh' + (k === 0 && !D.dong ? ' dau' : ''), iconSize: [14, 14] }) }).addTo(lopDang);
    m.on('click', e => {
      L().DomEvent.stopPropagation(e);
      if (che === 'mai' && k === 0 && D.ll.length >= 3) khep();
      else if (che === 'vat') themDiem(e.latlng);
    });
    m.on('dragend', () => {
      const q = m.getLatLng();
      D.ll[k] = [q.lat, q.lng];
      D.bo = []; D.chu_nhat = null;
      if (D.dong) tinh(); else veDang();
    });
  });
}

function huongDan() {
  const n = (che === 'mai' ? D?.ll : D?.vat_dang)?.length || 0, vat = che === 'vat' ? ' của vật cản' : '';
  const t = che && cachVe() === 'cn' ? ['Bấm góc thứ nhất' + vat + '.', 'Bấm góc thứ hai, hết một cạnh' + vat + '.', 'Rê chuột để chọn bề rộng rồi bấm lần nữa.'][Math.min(n, 2)]
    : che === 'mai' ? `Bấm lần lượt từng góc mái (${n} góc). Bấm lại góc đầu tiên hoặc nút Xong để khép hình.`
    : che === 'vat' ? 'Bấm các góc của vật cản (bồn nước, giếng trời, quạt hút…), rồi bấm Xong.'
      : D?.dong ? 'Bấm vào một tấm để bỏ hoặc lấy lại. Kéo chấm tròn để sửa góc mái. Bấm vào vật cản để xóa. Xong thì bấm "Lưu mái này".'
        : 'Đưa mái vào giữa bản đồ, phóng to hết cỡ, rồi bấm "Vẽ mái".';
  $('tk-huong-dan').textContent = t;
  $('tk-ve-mai').classList.toggle('chinh', che !== 'mai' && !D?.dong);
  $('tk-ve-mai').setAttribute('aria-pressed', String(che === 'mai'));
  $('tk-ve-vat').setAttribute('aria-pressed', String(che === 'vat'));
  $('tk-ve-vat').disabled = !D?.dong;
  $('tk-xong').disabled = !(che === 'mai' && D?.ll.length >= 3) && !(che === 'vat' && D?.vat_dang.length >= 3);
  $('tk-lui').disabled = !(che === 'mai' && D?.ll.length) && !(che === 'vat' && D?.vat_dang.length);
  $('tk-huy').disabled = !D;
  $('tk-ban-do').classList.toggle('dang-ve', !!che);
  if (map) che ? map.doubleClickZoom.disable() : map.doubleClickZoom.enable();
}

function themDiem(ll) {
  const p = [ll.lat, ll.lng];
  const ds = che === 'mai' ? D.ll : che === 'vat' ? D.vat_dang : null;
  if (!ds) return;
  ds.push(p);
  if (cachVe() === 'cn' && ds.length === 3) {
    const h = chuNhat3(...ds);
    if (!h || h.rong < 0.05) { ds.pop(); return; }
    const q = chuNhatTu(ds[0], h.dai, h.rong, h.goc, h.ben);
    if (che === 'mai') { D.ll = q; D.chu_nhat = h; } else D.vat_dang = q;
    return khep();
  }
  veDang(); huongDan();
}

function khep() {
  if (che === 'mai' && D.ll.length >= 3) { D.dong = true; che = null; tinh(); }
  else if (che === 'vat' && D.vat_dang.length >= 3) { D.vat.push(D.vat_dang); D.vat_dang = []; D.bo = []; che = null; tinh(); }
  huongDan();
}

// ---------- Tính và bảng thông số mái ----------
function tinh() {
  veDang(); huongDan(); oMai();
  if (!D?.dong) return;
  clearTimeout(hen);
  hen = setTimeout(async () => {
    const toi = ++luot;
    try {
      const r = await goi('mai/tinh', { ...yeuCauMai(D), tam: tamPin() });
      if (toi !== luot || !D) return;
      if (D.huong == null) D.huong = r.huong.map(h => h.tu_bac).sort((a, b) => kc(a, 180) - kc(b, 180))[0];
      D.kq = r;
      D.bo = r.bo;
      $('tk-ghi').textContent = '';
    } catch (e) {
      if (toi !== luot || !D) return;
      D.kq = null;
      $('tk-ghi').textContent = e.message;
    }
    veDang(); oMai();
  }, 150);
}

function oMai() {
  $('tk-o-mai').hidden = !D?.dong;
  if (!D?.dong) return;
  const r = D.kq, p = tamPin();
  $('tk-tieu-de').textContent = D.sua == null ? 'Mái đang thiết kế' : `Sửa ${D.ten}`;
  $('tk-bo-mai').hidden = D.sua == null;
  const dat = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  dat('tk-ten', D.ten); dat('tk-kieu', D.kieu); dat('tk-nghieng', D.nghieng); dat('tk-nghieng-tam', D.nghieng_tam); dat('tk-doc', D.doc ? '1' : '0');
  dat('tk-lui', D.lui_bien); dat('tk-khe', D.khe); dat('tk-khe-hang', D.khe_hang); dat('tk-hang', D.hang);
  $('tk-o-cn').hidden = !D.chu_nhat;
  if (D.chu_nhat) { dat('tk-cn-dai', +D.chu_nhat.dai.toFixed(2)); dat('tk-cn-rong', +D.chu_nhat.rong.toFixed(2)); dat('tk-cn-goc', D.chu_nhat.goc); }
  const canh = D.ll.map((a, i) => doDai(a, D.ll[(i + 1) % D.ll.length]));
  $('tk-kich').innerHTML = canh.map((x, i) => `<span>Cạnh ${i + 1}: <b>${so(x, 2)} m</b></span>`).join('')
    + `<span>Chu vi: <b>${so(canh.reduce((a, b) => a + b, 0), 2)} m</b></span><span>Diện tích mặt bằng: <b>${so(dienTichM(D.ll), 1)} m²</b></span>`
    + (D.vat.length ? `<span>Vật cản: <b>${so(D.vat.reduce((a, v) => a + dienTichM(v), 0), 1)} m²</b></span>` : '');
  $('tk-o-nghieng').hidden = D.kieu === 'bang';
  $('tk-o-nghieng-tam').hidden = D.kieu !== 'bang';
  if (r) {
    const a = r.huong[0].tu_bac, chon = [...new Set([a, (a + 180) % 360, (a + 90) % 360, (a + 270) % 360].map(x => Math.round(x * 10) / 10))];
    const ds = chon.map(x => [x, `${tenHuong(x)}${kc(x, a) % 180 ? ', hàng tấm dọc theo cạnh ngắn' : ''}`]);
    if (D.huong != null && !chon.some(x => Math.abs(x - D.huong) < 0.05)) D.huong_tay = true;
    $('tk-huong').innerHTML = tuyChon([...ds, ['tay', 'Nhập tay']], D.huong_tay ? 'tay' : D.huong);
    $('tk-o-huong-tay').hidden = !D.huong_tay;
    dat('tk-huong-tay', D.huong ?? 180);
    const n = r.tam, can = KQ.r && !KQ.r.trong ? KQ.r.tam : null;
    $('tk-so').innerHTML = the([['Diện tích mái (theo mặt dốc)', so(r.mai_m2, 1) + ' m²'], ['Phần đặt được tấm', so(r.dung_duoc_m2, 1) + ' m²'],
      [`Số tấm ${p.w} Wp`, `${so(n)} tấm${D.bo.length ? ` (đã bỏ ${D.bo.length})` : ''}`], ['Công suất', so(r.kwp, 2) + ' kWp', 'noi']]);
    $('tk-ghi').textContent = [D.kieu === 'bang' && r.khe_hang != null && D.khe_hang === '' ? `Khoảng hở giữa hai hàng tự tính: ${gon(r.khe_hang)} m, để hàng trước không che hàng sau từ 9 giờ đến 15 giờ ngày Đông chí.` : '',
      can ? `Tab 2 đang chọn ${so(can)} tấm.` : ''].filter(Boolean).join(' ');
  }
}

function suaMai(i) {
  const m = S.ds_mai[i];
  D = { ...maiMoi(), ...structuredClone({ ten: m.ten, kieu: m.kieu, nghieng: m.nghieng_mai ?? m.nghieng, nghieng_tam: m.nghieng_tam, huong: m.huong, doc: m.doc, lui_bien: m.lui_bien, khe: m.khe, khe_hang: m.khe_hang ?? '', hang: m.hang, bo: m.bo || [], chu_nhat: m.chu_nhat || null }),
    sua: i, ll: structuredClone(m.ll), vat: structuredClone(m.vat_ll || []), dong: true };
  che = null;
  veLuu(); tinh();
  $('tk-o-mai').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function luuMai() {
  if (!D?.kq) return;
  const r = D.kq, y = yeuCauMai(D), p = tamPin();
  const m = { nguon: 'ban_do', ten: D.ten.trim() || 'Mái ' + (S.ds_mai.length + 1), ll: D.ll, vat_ll: D.vat, chu_nhat: D.chu_nhat, ...y, nghieng_mai: D.nghieng, khe_hang: D.khe_hang === '' ? null : D.khe_hang,
    homer: homer(D.huong), mai_m2: r.mai_m2, dung_duoc_m2: r.dung_duoc_m2, tam: r.tam, kwp: r.kwp, dung: true, theo_tam: [p.ma, p.dai, p.rong, p.w].join() };
  if (D.sua != null && S.ds_mai[D.sua]) S.ds_mai[D.sua] = { ...m, dung: S.ds_mai[D.sua].dung };
  else S.ds_mai.push(m);
  bao(`Đã lưu ${m.ten}: ${so(m.tam)} tấm, ${so(m.kwp, 2)} kWp. Xem cách chia chuỗi ở tab 5.`);
  D = null; che = null;
  doi(); veLuu(); veDang(); huongDan(); oMai();
}

// ---------- Bản đồ ----------
function capNhatToaDo() {
  const c = map.getCenter(), z = map.getZoom();
  S.toa_do = { vi: c.lat, kinh: c.lng };
  S.map_zoom = z;
  luu();
  $('bd-google').href = `https://www.google.com/maps/@${c.lat.toFixed(7)},${c.lng.toFixed(7)},${Math.min(21, z)}z/data=!3m1!1e3`;
  $('bd-toa-do').textContent = `Tâm bản đồ: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}. Mức zoom ${z}. Dùng tọa độ này cho Location trong HOMER.`;
}

function doiNen(k) {
  if (!LOP[k]) k = 'g';
  if (nen) map.removeLayer(nen);
  nen = L().tileLayer(LOP[k][0], { maxZoom: 22, ...LOP[k][1] }).addTo(map);
  S.lop_nen = k;
  $('tk-lop').value = k;
  luu();
}

function taoBanDo() {
  if (map || !window.L) return;
  const t = S.toa_do || { vi: 16.0, kinh: 107.5 };
  map = L().map('tk-ban-do', { zoomControl: true, maxZoom: 22, zoomSnap: 0.5 }).setView([t.vi, t.kinh], S.toa_do ? (S.map_zoom || 19) : 5);
  veO = L().canvas({ padding: 0.5, tolerance: 2 });
  lopLuu = L().layerGroup().addTo(map);
  lopDang = L().layerGroup().addTo(map);
  lopTam = L().layerGroup().addTo(map);
  doiNen(S.lop_nen);
  L().control.scale({ imperial: false }).addTo(map);
  map.on('click', e => { if (che) themDiem(e.latlng); });
  map.on('mousemove', e => { if (che) veTam(e.latlng); });
  map.on('mouseout', () => lopTam.clearLayers());
  map.on('moveend', capNhatToaDo);
  capNhatToaDo();
  veLuu(); huongDan();
}

function den(vi, kinh, z = 20) {
  S.mua = vi > 18 ? 'bac' : vi > 11.8 ? 'trung' : 'nam';      // gợi ý mùa tải ở tab 6, người dùng đổi được
  taoBanDo();
  map?.setView([vi, kinh], z);
  S.toa_do = { vi, kinh }; S.map_zoom = z;
  luu();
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
    den(Number(ds[0].lat), Number(ds[0].lon), 18);
    bao('Đang hiện kết quả đầu tiên. Nếu chưa đúng nhà, hãy kéo bản đồ, hoặc chép tọa độ từ Google Maps rồi dán vào ô trên.');
  } else {
    $('bd-google').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(chu);
    bao('Không tìm thấy địa chỉ này. Bấm "Mở trong Google Maps", tìm nhà, bấm chuột phải vào mái nhà, bấm dòng tọa độ để chép rồi dán vào ô trên.');
  }
}

export function khoiTao() {
  const moTrang = () => { if ($('trang-mai').classList.contains('mo-ra')) { taoBanDo(); map?.invalidateSize(); } };
  document.addEventListener('mo-tab', moTrang);
  $('bd-form').addEventListener('submit', e => { e.preventDefault(); tim(); });
  $('bd-ket-qua').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { den(Number(b.dataset.vi), Number(b.dataset.kinh)); bao(''); } });
  $('bd-toi').onclick = () => {
    bao('Đang lấy vị trí của máy…');
    navigator.geolocation.getCurrentPosition(p => { den(p.coords.latitude, p.coords.longitude); bao(`Vị trí của máy, sai số khoảng ${Math.round(p.coords.accuracy)} m.`); }, () => bao('Không lấy được vị trí. Hãy cho phép trình duyệt dùng vị trí, hoặc tìm theo địa chỉ.'), { enableHighAccuracy: true, timeout: 15000 });
  };
  $('tk-lop').onchange = e => doiNen(e.target.value);
  $('tk-cach').value = S.cach_ve === 'cn' ? 'cn' : 'goc';
  $('tk-cach').onchange = e => { S.cach_ve = e.target.value; luu(); if (che === 'mai' && !D.dong) D.ll = []; if (che === 'vat') D.vat_dang = []; veDang(); huongDan(); };
  for (const [id, k] of [['tk-cn-dai', 'dai'], ['tk-cn-rong', 'rong'], ['tk-cn-goc', 'goc']]) $(id).addEventListener('input', e => {
    const v = Number(e.target.value);
    if (!D?.chu_nhat || e.target.value === '' || !e.target.checkValidity() || (k !== 'goc' && !(v >= 0.5))) return;
    D.chu_nhat = { ...D.chu_nhat, [k]: v };
    D.ll = chuNhatTu(D.ll[0], D.chu_nhat.dai, D.chu_nhat.rong, D.chu_nhat.goc, D.chu_nhat.ben);
    D.bo = [];
    tinh();
  });
  $('tk-ve-mai').onclick = () => {
    if (che === 'mai') return;
    D = maiMoi(); che = 'mai';
    veLuu(); veDang(); huongDan(); oMai();
  };
  $('tk-ve-vat').onclick = () => { if (D?.dong) { che = che === 'vat' ? null : 'vat'; D.vat_dang = []; veDang(); huongDan(); } };
  $('tk-xong').onclick = khep;
  $('tk-lui').onclick = () => { if (che === 'mai') D.ll.pop(); else if (che === 'vat') D.vat_dang.pop(); veDang(); huongDan(); };
  $('tk-huy').onclick = () => { D = null; che = null; veLuu(); veDang(); huongDan(); oMai(); };
  addEventListener('keydown', e => {
    if (!$('trang-mai').classList.contains('mo-ra') || !che || e.target.matches('input, select, textarea')) return;
    if (e.key === 'Escape') $('tk-huy').click();
    else if (e.key === 'Enter') khep();
    else if (e.key === 'Backspace') { e.preventDefault(); $('tk-lui').click(); }
  });
  // Ô thông số của mái đang thiết kế
  const so_ = (id, k, xoaBo = true) => $(id).addEventListener('input', e => {
    if (!D) return;
    const v = e.target.value;
    if (k === 'khe_hang') D.khe_hang = v === '' ? '' : Math.max(0, Number(v));
    else { if (v === '' || !e.target.checkValidity()) return; D[k] = Number(v); }
    if (xoaBo) D.bo = [];
    tinh();
  });
  so_('tk-nghieng', 'nghieng'); so_('tk-nghieng-tam', 'nghieng_tam'); so_('tk-lui', 'lui_bien'); so_('tk-khe', 'khe'); so_('tk-khe-hang', 'khe_hang'); so_('tk-hang', 'hang');
  $('tk-ten').addEventListener('input', e => { if (D) D.ten = e.target.value; });
  $('tk-kieu').onchange = e => { D.kieu = e.target.value; D.bo = []; if (D.kieu === 'bang' && D.huong != null) D.huong = [D.huong, (D.huong + 180) % 360].sort((a, b) => kc(a, 180) - kc(b, 180))[0]; tinh(); };
  $('tk-doc').onchange = e => { D.doc = e.target.value === '1'; D.bo = []; tinh(); };
  $('tk-huong').onchange = e => {
    if (e.target.value === 'tay') { D.huong_tay = true; oMai(); $('tk-huong-tay').focus(); return; }
    D.huong_tay = false; D.huong = Number(e.target.value); D.bo = []; tinh();
  };
  $('tk-huong-tay').addEventListener('input', e => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0 && v < 360) { D.huong = v; D.bo = []; tinh(); } });
  $('tk-luu').onclick = luuMai;
  $('tk-lay-lai').onclick = () => { if (D) { D.bo = []; tinh(); } };
  $('tk-bo-mai').onclick = () => { if (D?.sua != null) { S.ds_mai.splice(D.sua, 1); D = null; doi(); veLuu(); veDang(); huongDan(); oMai(); } };
  document.addEventListener('paste', async e => {
    const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
    if (!f || !$('trang-mai').classList.contains('mo-ra')) return;
    e.preventDefault();
    if (S.ti_le === 'zoom') S.ti_le = 'do';
    await moAnh(f);
    bao('Đã dán ảnh vào phần "Dùng ảnh có sẵn". Hãy đo tỉ lệ trước khi khoanh mái.');
  });
  khiCoKetQua(() => { veLuu(); if (D?.dong) tinh(); });
  huongDan();
}
