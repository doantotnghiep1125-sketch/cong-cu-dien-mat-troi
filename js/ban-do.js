// Tab 3: tìm vị trí, vẽ mái và bố trí tấm pin trực tiếp trên ảnh vệ tinh Google Maps (thư viện bản đồ Leaflet).
// Tọa độ đỉnh mái được đổi ra mét quanh góc mái đầu tiên, nên không cần chụp màn hình hay đo tỉ lệ.
import { lanLuot, giamChuyenDong } from './hieu-ung.js';
import { $, S, DM, KQ, esc, so, gon, goi, guiFile, luu, doi, dauXep, tamPin, the, tuyChon, khiCoKetQua } from './chung.js';
import { moAnh } from './mai.js';
import { MAU_CANH, laCi, bangKiem, chonCanh, chonVat, tcHienTai, tenVat, tomKiem } from './tieu-chuan.js';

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
let che = null;           // 'mai': đang chấm góc mái, 'vat': đang chấm vật cản, 'do': chờ bấm vào giữa mái để tự nhận diện
let D = null;             // mái đang thiết kế
let hen, luot = 0, luotDo = 0;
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
function veKichThuoc(ll, kin, lop, kieu = '', danh_so = false) {
  const n = ll.length;
  for (let i = 0; i < (kin ? n : n - 1); i++) {
    const a = ll[i], b = ll[(i + 1) % n];
    nhan([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], (danh_so ? `${i + 1}: ` : '') + so(doDai(a, b), 2) + ' m', kieu).addTo(lop);
  }
  if (kin && n >= 3 && !danh_so) nhan(giua(ll), so(dienTichM(ll), 1) + ' m²', kieu + ' dt').addTo(lop);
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
  if (!che || che === 'do' || !D) return;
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
    huong: null, huong_tay: false, doc: true, chu_nhat: null, lui_bien: S.lui_bien ?? 0.5, khe: 0.02, khe_hang: '', hang: 0, bo: [], bo_tay: false, kq: null, xep: null, cap: null,
    co_tc: laCi(), tu_do: !laCi(), canh: null, vat_tt: [], goi_y: [], con_lai: null, da_tach: false, muc: 'can', can: 0, cao_mai: '', vat_lieu: '', phong: '' };
}
/** Số tấm mái đang thiết kế cần có: số tấm ở tab 2 trừ phần các mái khác đã xếp. 0: phủ kín phần được phép. */
function canCho(d) {
  if (d.muc !== 'can' || !KQ.r || KQ.r.trong) return 0;
  const con = Math.max(0, KQ.r.tam - S.ds_mai.reduce((a, m, i) => a + (i === d.sua || m.dung === false ? 0 : m.tam), 0));
  return d.con_lai && laCi() ? Math.ceil(con / 2) : con;      // nhà xưởng hai dốc: chia đều hai mặt cho cân đối
}
/** Đổi thông số thì xếp lại từ đầu, bỏ các tấm đã chọn tay. */
const xepLai = () => { D.bo = []; D.bo_tay = false; tinh(); };

/** Dữ liệu gửi đi để tính một mái vẽ trên bản đồ. */
function yeuCauMai(m) {
  const g = m.ll[0];
  return { dinh: m.ll.map(p => raM(g, p)), vat_can: (m.vat ?? m.vat_ll ?? []).map(v => v.map(p => raM(g, p))), mpp: 1, bac: 0, noc: 'dai', vi_do: g[0],
    nghieng: m.kieu === 'bang' ? 0 : m.nghieng, kieu: m.kieu, nghieng_tam: m.nghieng_tam, huong: m.huong, doc: m.doc,
    ...(m.tc ? { tc: m.tc, canh: m.canh, vat_tt: m.vat_tt, xep: m.xep, can: m.bo_tay && !m.bo.length ? 0 : m.can, cao_mai: m.cao_mai, vat_lieu: m.vat_lieu, phong: m.phong } : {}),
    ...(!m.tc && m.tu_do ? { tu_do: true, vat_tt: m.vat_tt, can: m.bo_tay && !m.bo.length ? 0 : m.can } : {}),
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
const TAM_PIN = { color: '#aebfd4', weight: 0.6, fillColor: '#22354f', fillOpacity: 0.93 };
export const MAU_MANG = '#ff8f00', MAU_LOI = '#a5d6a7';
/** Lối đi kỹ thuật (vẽ dưới tấm pin) và máng DC (vẽ trên). */
const veLoi = (r, goc, lop) => r.loi?.forEach(v => L().polygon(v.map(q => q.map(p => raLL(goc, p))), { renderer: veO, stroke: false, fillColor: MAU_LOI, fillOpacity: 0.6, interactive: false }).addTo(lop));
const veMang = (r, goc, lop) => r.mang?.forEach(m => L().polyline(m.duong.map(p => raLL(goc, p)), { renderer: veO, color: MAU_MANG, weight: m.loai === 'gom' ? 4 : 2.5, lineCap: 'square', lineJoin: 'miter', interactive: false }).addTo(lop));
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
      const bo = new Set(r.bo);
      veLoi(r, m.ll[0], lopLuu);
      r.o.forEach((o, j) => { if (!bo.has(j)) L().polygon(o.map(p => raLL(m.ll[0], p)), { renderer: veO, ...TAM_PIN, interactive: false }).addTo(lopLuu); });
      veMang(r, m.ll[0], lopLuu);
    }).catch(() => {});
  });
}

let veLuc = 0, dungHien = () => {};
function veDang() {
  if (!map) return;
  dungHien();
  const lan_luot = performance.now() - veLuc > 1200 && !D?.bo_tay && !giamChuyenDong(), cho = [];      // đang kéo góc mái thì vẽ ngay, không đặt lại từng tấm
  lopDang.clearLayers();
  lopTam?.clearLayers();
  if (!D) return;
  const goc = D.ll[0], hinh = v => v.map(r => r.map(p => raLL(goc, p)));
  if (D.dong && D.kq) {
    veLuc = performance.now();
    D.kq.cam?.forEach(v => L().polygon(hinh(v), { renderer: veO, stroke: false, fillColor: '#ff5252', fillOpacity: 0.13, interactive: false }).addTo(lopDang));
    D.kq.bong?.forEach(v => L().polygon(hinh(v), { renderer: veO, stroke: false, fillColor: '#102027', fillOpacity: 0.45, interactive: false }).addTo(lopDang));
    veLoi(D.kq, goc, lopDang);
    const da_bo = new Set(D.bo);
    D.kq.o.forEach((o, j) => {
      const bo = da_bo.has(j), tam = L().polygon(o.map(p => raLL(goc, p)), bo
        ? { renderer: veO, color: '#ffffff', weight: 1, dashArray: '3 3', fillColor: '#ffffff', fillOpacity: 0.12 }
        : { renderer: veO, ...TAM_PIN, ...(lan_luot ? { opacity: 0, fillOpacity: 0 } : {}) })
        .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); D.bo = bo ? D.bo.filter(x => x !== j) : [...D.bo, j]; D.bo_tay = true; tinh(); })
        .addTo(lopDang);
      if (lan_luot && !bo) cho.push(tam);
    });
    if (cho.length) dungHien = lanLuot(cho, t => t._map && t.setStyle({ opacity: 1, fillOpacity: TAM_PIN.fillOpacity }));
    veMang(D.kq, goc, lopDang);
    if (D.kq.nhom) D.kq.nhom.forEach((n, i) => {
      const k = n.khung.map(p => raLL(goc, p));
      L().polygon(k, { color: '#fff', weight: 1.5, dashArray: '6 4', fill: false, interactive: false }).addTo(lopDang);
      const px = k.map(q => map.latLngToLayerPoint(q)), rong = Math.max(...px.map(q => q.x)) - Math.min(...px.map(q => q.x));
      if (rong > 95) nhan(giua(k), `Nhóm ${i + 1}: ${so(n.tam)} tấm`, 'nhom').addTo(lopDang);
    });
  }
  if (D.ll.length > 1) (D.dong ? L().polygon : L().polyline)(D.ll, { color: '#ffab00', weight: 2.5, fillOpacity: 0.05, interactive: false }).addTo(lopDang);
  if (D.dong && D.kq?.canh?.length === D.ll.length) D.ll.forEach((a, k) => {
    const c = D.kq.canh[k];
    L().polyline([a, D.ll[(k + 1) % D.ll.length]], { color: MAU_CANH[c], weight: 6, opacity: 0.95 })
      .bindTooltip(`Cạnh ${k + 1}: ${esc(DM.tieu_chuan.canh[c].toLowerCase())}. Bấm để đổi.`, { sticky: true })
      .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); const ds = Object.keys(MAU_CANH); doiCanh(k, ds[(ds.indexOf(c) + 1) % ds.length]); })
      .addTo(lopDang);
  });
  if (D.ll.length > 1) veKichThuoc(D.ll, D.dong, lopDang, '', D.dong && D.co_tc);
  D.goi_y.forEach((v, k) => L().polygon(v.ll, { color: '#e040fb', weight: 2, dashArray: '4 3', fillOpacity: 0.25 })
    .bindTooltip(`Gợi ý: ${so(v.m2, 1)} m²${v.toi ? ', mảng tối, có thể chỉ là bóng đổ' : ''}. Bấm để nhận là vật cản.`, { sticky: true })
    .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); nhanGoiY([k]); })
    .addTo(lopDang));
  D.vat.forEach(v => veKichThuoc(v, true, lopDang, 'vat'));
  D.vat.forEach((v, k) => L().polygon(v, { color: '#e62828', weight: 1.5, fillOpacity: 0.45 })
    .bindTooltip(`${esc(tenVat(D.vat_tt[k]?.loai))}. Bấm để xóa.`, { sticky: true })
    .on('click', e => { L().DomEvent.stopPropagation(e); if (che) return themDiem(e.latlng); xoaVat(k); })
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
      D.chu_nhat = null;
      if (D.dong) xepLai(); else veDang();
    });
  });
}

// ---------- Mép mái, vật cản ----------
function doiCanh(k, v) { D.canh = [...D.kq.canh]; D.canh[k] = v; xepLai(); }
function xoaVat(k) { D.vat.splice(k, 1); D.vat_tt.splice(k, 1); xepLai(); }
/** Mái bốn cạnh có nóc chạy giữa, dọc cạnh dài: tách thành hai mặt dốc, thiết kế mặt gần hướng Nam trước, mặt kia mở ra sau khi lưu. */
function tachDoi() {
  const p = D.ll, g = p[0], tb = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const ngang = doDai(p[0], p[1]) + doDai(p[2], p[3]) >= doDai(p[1], p[2]) + doDai(p[3], p[0]);
  const [n1, n2] = ngang ? [tb(p[1], p[2]), tb(p[3], p[0])] : [tb(p[0], p[1]), tb(p[2], p[3])];
  const mat = (ll, diem) => {                                   // hướng dốc: vuông góc với nóc, đi về phía diềm
    const a = raM(g, n1), b = raM(g, n2), d = raM(g, diem), n = [b[1] - a[1], a[0] - b[0]], phia = n[0] * (d[0] - a[0]) + n[1] * (d[1] - a[1]) < 0 ? -1 : 1;
    const vat = D.vat.map((v, i) => [v, D.vat_tt[i]]).filter(([v]) => [giua(v), ...v].some(q => trongHinh(ll, q)));
    return { ll, huong: Math.round((Math.atan2(phia * n[0], -phia * n[1]) * 180 / Math.PI + 360) % 360 * 10) / 10 % 360, vat: vat.map(x => x[0]), vat_tt: vat.map(x => ({ ...x[1] })) };
  };
  const hai = (ngang ? [mat([p[0], p[1], n1, n2], tb(p[0], p[1])), mat([n2, n1, p[2], p[3]], tb(p[2], p[3]))] : [mat([n1, p[1], p[2], n2], tb(p[1], p[2])), mat([p[0], n1, n2, p[3]], tb(p[3], p[0]))])
    .sort((a, b) => kc(a.huong, 180) - kc(b.huong, 180));
  Object.assign(D, hai[0], { con_lai: hai[1], cap: Date.now(), canh: null, chu_nhat: null, huong_tay: false, goi_y: [] });
  bao('Đã tách thành hai mặt dốc. Lưu mặt này xong thì mặt còn lại tự mở ra.');
  xepLai();
}
function nhanGoiY(ds) {
  for (const k of ds) { const v = D.goi_y[k]; D.vat.push(v.ll); D.vat_tt.push({ loai: v.loai, cao: '' }); }
  D.goi_y = D.goi_y.filter((_, k) => !ds.includes(k));
  xepLai();
}

// ---------- Nhận diện từ ảnh vệ tinh Esri (máy chủ ảnh này cho phép trang web đọc điểm ảnh) ----------
/** Ghép ảnh Esri phủ các điểm ll thêm lề `le` mét. Trả về mã ảnh và cách đổi giữa pixel và tọa độ. */
async function anhEsri(ll, le, z) {
  const P = p => map.project(L().latLng(p), z), q = ll.map(P), mp = 156543.03392 * Math.cos(ll[0][0] * Math.PI / 180) / 2 ** z, d = le / mp;
  const x0 = Math.floor(Math.min(...q.map(p => p.x)) - d), y0 = Math.floor(Math.min(...q.map(p => p.y)) - d);
  const w = Math.ceil(Math.max(...q.map(p => p.x)) + d) - x0, h = Math.ceil(Math.max(...q.map(p => p.y)) + d) - y0;
  const o = v => Math.floor(v / 256);
  if ((o(x0 + w) - o(x0) + 1) * (o(y0 + h) - o(y0) + 1) > 64) throw new Error('Vùng quá lớn để nhận diện ở mức phóng này.');
  const hs = Math.max(w, h) < 900 ? 2 : 1, c = document.createElement('canvas'), viec = [];
  c.width = w * hs; c.height = h * hs;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  for (let tx = o(x0); tx <= o(x0 + w); tx++) for (let ty = o(y0); ty <= o(y0 + h); ty++) {
    viec.push((async () => {
      const r = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}?blankTile=false`).catch(() => null);
      if (!r?.ok) throw new Error('Không tải được ảnh vệ tinh Esri ở mức phóng này.');
      x.drawImage(await createImageBitmap(await r.blob()), (tx * 256 - x0) * hs, (ty * 256 - y0) * hs, 256 * hs, 256 * hs);
    })());
  }
  await Promise.all(viec);
  const b = await new Promise(xong => c.toBlob(xong, 'image/png'));
  return { anh: (await guiFile('mai/anh', new File([b], 'mai.png', { type: 'image/png' }))).anh, mpp: mp / hs,
    raPx: p => { const v = P(p); return [(v.x - x0) * hs, (v.y - y0) * hs]; }, raLL: ([a, b2]) => { const v = map.unproject([a / hs + x0, b2 / hs + y0], z); return [v.lat, v.lng]; } };
}

async function nhanDienMai(p) {
  che = null; huongDan();
  bao('Đang nhận diện mái từ ảnh Esri…');
  const toi = ++luotDo;
  let tot = null, loi = '';
  for (const [z, le] of [[19, 60], [18, 130], [17, 260]]) {      // mái nhỏ thử trước; chưa chắc thì xem vùng rộng hơn, giữ hình đáng tin nhất
    try {
      const a = await anhEsri([p], le, z), r = await goi('mai/khoanh', { anh: a.anh, diem: a.raPx(p) });
      if (r.dinh && (!tot || r.tin > tot.tin)) tot = { tin: r.tin, ll: r.dinh.map(a.raLL) };
      if (r.tin >= 0.85) break;
    } catch (e) { loi = e.message; }
  }
  if (toi !== luotDo || che || D) return;                        // người dùng đã chuyển sang việc khác trong lúc chờ
  if (!tot) return bao(`Không tự nhận diện được mái này. ${loi} Hãy bấm "Vẽ mái" và chấm từng góc.`);
  D = { ...maiMoi(), ll: tot.ll, dong: true };
  bao(`${tot.tin >= 0.75 ? 'Đã khoanh mái.' : 'Đã khoanh mái nhưng chưa chắc đúng, màu mái dễ lẫn với xung quanh.'} Hãy kéo các chấm tròn cho khớp mép mái, sau đó xem lại loại từng cạnh và khoanh vật cản. Mái nhiều nếp dốc thì nên vẽ riêng từng mặt dốc.`);
  map.fitBounds(tot.ll, { maxZoom: 21, padding: [40, 40] });
  veLuu(); tinh();
}

async function goiYVat() {
  if (!D?.dong) return;
  const d = D;
  $('tk-do-vat').disabled = true;
  bao('Đang tìm vật cản trên ảnh Esri…');
  try {
    let a, loi;
    for (const z of [19, 18]) { try { a = await anhEsri(d.ll, 3, z); break; } catch (e) { loi = e; } }
    if (!a) throw loi;
    const r = await goi('mai/vat-can', { anh: a.anh, dinh: d.ll.map(a.raPx), mpp: a.mpp });
    if (D !== d) return;
    D.goi_y = r.vat.map(v => ({ ll: v.dinh.map(a.raLL), m2: v.m2, toi: v.toi, loai: v.loai })).filter(v => !D.vat.some(w => trongHinh(w, giua(v.ll))));
    bao(D.goi_y.length ? `Tìm thấy ${D.goi_y.length} chỗ khác màu nền mái, có thể là vật cản (viền tím). Bấm vào từng chỗ để nhận, hoặc dùng nút ở mục Vật cản bên dưới.` : 'Không thấy chỗ nào khác màu rõ trên mái. Ảnh vệ tinh không thấy được vật nhỏ, hãy đối chiếu khi khảo sát.');
    veDang(); oMai();
  } catch (e) { bao(e.message); } finally { huongDan(); }
}
const trongHinh = (v, p) => v.reduce((t, a, i) => { const b = v[(i + 1) % v.length]; return (a[0] > p[0]) !== (b[0] > p[0]) && p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1] ? !t : t; }, false);

function huongDan() {
  const n = (che === 'mai' ? D?.ll : D?.vat_dang)?.length || 0, vat = che === 'vat' ? ' của vật cản' : '';
  const t = che === 'do' ? 'Bấm vào giữa mái cần nhận diện trên ảnh Esri.'
    : che && cachVe() === 'cn' ? ['Bấm góc thứ nhất' + vat + '.', 'Bấm góc thứ hai, hết một cạnh' + vat + '.', 'Rê chuột để chọn bề rộng rồi bấm lần nữa.'][Math.min(n, 2)]
    : che === 'mai' ? `Bấm lần lượt từng góc mái (${n} góc). Bấm lại góc đầu tiên hoặc nút Xong để khép hình.`
    : che === 'vat' ? 'Bấm các góc của vật cản (bồn nước, giếng trời, quạt hút…), rồi bấm Xong.'
      : D?.dong ? `Bấm vào một tấm để bỏ hoặc lấy lại, ${D.co_tc ? 'vào cạnh mái để đổi loại, ' : ''}vào vật cản để xóa. Kéo chấm tròn để sửa góc. Xong thì bấm "Lưu mái này".`
        : 'Đưa mái vào giữa bản đồ, phóng to hết cỡ, rồi bấm "Vẽ mái" hoặc "Tự nhận diện mái".';
  $('tk-huong-dan').textContent = t;
  $('tk-ve-mai').classList.toggle('chinh', che !== 'mai' && !D?.dong);
  $('tk-ve-mai').setAttribute('aria-pressed', String(che === 'mai'));
  $('tk-ve-vat').setAttribute('aria-pressed', String(che === 'vat'));
  $('tk-do-mai').setAttribute('aria-pressed', String(che === 'do'));
  $('tk-ve-vat').disabled = $('tk-do-vat').disabled = !D?.dong;
  $('tk-xong').disabled = !(che === 'mai' && D?.ll.length >= 3) && !(che === 'vat' && D?.vat_dang.length >= 3);
  $('tk-lui-diem').disabled = !(che === 'mai' && D?.ll.length) && !(che === 'vat' && D?.vat_dang.length);
  $('tk-huy').disabled = !D && che !== 'do';
  $('tk-ban-do').classList.toggle('dang-ve', !!che);
  if (map) che ? map.doubleClickZoom.disable() : map.doubleClickZoom.enable();
}

function themDiem(ll) {
  const p = [ll.lat, ll.lng];
  if (che === 'do') return nhanDienMai(p);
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
  else if (che === 'vat' && D.vat_dang.length >= 3) { D.vat.push(D.vat_dang); D.vat_tt.push({ loai: 'khac', cao: '' }); D.vat_dang = []; che = null; xepLai(); }
  huongDan();
}

// ---------- Tính và bảng thông số mái ----------
function tinh() {
  veDang(); huongDan(); oMai();
  if (!D?.dong) return;
  clearTimeout(hen);
  hen = setTimeout(async () => {
    const toi = ++luot;
    if (!D) return;
    try {
      D.tc = D.co_tc ? tcHienTai() : null;
      D.can = canCho(D);
      if (!D.bo_tay && (D.tc || D.tu_do)) D.bo = [];
      const r = await goi('mai/tinh', { ...yeuCauMai(D), tam: tamPin() });
      if (toi !== luot || !D) return;
      if (D.huong == null) {                       // chưa biết hướng: chọn hướng gần Nam nhất rồi tính lại để đoán được nóc mái
        D.huong = r.huong.map(h => h.tu_bac).sort((a, b) => kc(a, 180) - kc(b, 180))[0];
        if (D.tc || D.tu_do) return tinh();
      }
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
  if (!D?.dong) { $('tk-chu-giai').hidden = true; return; }
  const r = D.kq, p = tamPin();
  $('tk-tieu-de').textContent = D.sua == null ? 'Mái đang thiết kế' : `Sửa ${D.ten}`;
  $('tk-bo-mai').hidden = D.sua == null;
  const dat = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  dat('tk-ten', D.ten); dat('tk-kieu', D.kieu); dat('tk-nghieng', D.nghieng); dat('tk-nghieng-tam', D.nghieng_tam); dat('tk-doc', D.doc ? '1' : '0');
  dat('tk-lui', D.lui_bien); dat('tk-khe', D.khe); dat('tk-khe-hang', D.khe_hang); dat('tk-hang', D.hang);
  dat('tk-muc', D.muc); dat('tk-cao', D.cao_mai ?? '');
  for (const [id, k, ds] of [['tk-vat-lieu', 'vat_lieu', DM.tieu_chuan.vat_lieu], ['tk-phong', 'phong', DM.tieu_chuan.phong]]) if (document.activeElement !== $(id)) $(id).innerHTML = tuyChon(Object.entries(ds), D[k] || '');
  $('tk-o-lui').hidden = $('tk-o-khe').hidden = D.co_tc;
  $('tk-o-xep').hidden = !D.co_tc;
  dat('tk-xep', D.xep || r?.xep || 'dai');
  $('tk-ten-hang').textContent = D.co_tc ? 'Số hàng giữa hai lối kỹ thuật (0 là tự chọn)' : 'Số hàng giữa hai lối đi bảo trì (0 là không chừa)';
  for (const id of ['tk-cao', 'tk-vat-lieu', 'tk-phong']) $(id).closest('label').hidden = !D.co_tc;
  const moi = D.co_tc || D.tu_do;                    // mái lưu từ bản rất cũ thì giữ cách xếp cũ
  $('tk-muc').closest('label').hidden = !moi;
  $('tk-mep-ghi').hidden = !D.co_tc;
  $('tk-mai-cu').hidden = D.co_tc || !laCi();
  $('tk-o-tach').hidden = !(moi && D.ll.length === 4 && D.kieu === 'doc' && D.sua == null && !D.con_lai && !D.da_tach);
  $('tk-o-cn').hidden = !D.chu_nhat;
  if (D.chu_nhat) { dat('tk-cn-dai', +D.chu_nhat.dai.toFixed(2)); dat('tk-cn-rong', +D.chu_nhat.rong.toFixed(2)); dat('tk-cn-goc', D.chu_nhat.goc); }
  const canh = D.ll.map((a, i) => doDai(a, D.ll[(i + 1) % D.ll.length]));
  const loai = D.co_tc && r?.canh?.length === canh.length ? r.canh : null;
  $('tk-kich').innerHTML = canh.map((x, i) => `<span>${loai ? `<i style="background:${MAU_CANH[loai[i]]}"></i>` : ''}Cạnh ${i + 1}: <b>${so(x, 2)} m</b>${loai ? `<select data-canh="${i}" aria-label="Loại cạnh ${i + 1}">${chonCanh(loai[i])}</select>` : ''}</span>`).join('')
    + `<span>Chu vi: <b>${so(canh.reduce((a, b) => a + b, 0), 2)} m</b></span><span>Diện tích mặt bằng: <b>${so(dienTichM(D.ll), 1)} m²</b></span>`
    + (D.vat.length ? `<span>Vật cản: <b>${so(D.vat.reduce((a, v) => a + dienTichM(v), 0), 1)} m²</b></span>` : '');
  veVat();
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
      [`Số tấm ${p.w} Wp`, `${so(n)} tấm${D.bo.length ? D.bo_tay || !moi ? ` (đã bỏ ${so(D.bo.length)})` : ` (mái chứa được ${so(r.tong_o)})` : ''}`], ...(r.mang?.length ? [['Máng DC sơ bộ', `${so(r.mang_m)} m`]] : []), ['Công suất', `${so(r.kwp, 2)} kWp${moi && r.kwp_toi_da > r.kwp ? `, tối đa ${so(r.kwp_toi_da, 2)}` : ''}`, 'noi']]);
    $('tk-ghi').textContent = [D.kieu === 'bang' && r.khe_hang != null && D.khe_hang === '' ? `Khoảng hở giữa hai hàng tự tính: ${gon(r.khe_hang)} m, để hàng trước không che hàng sau từ 9 giờ đến 15 giờ ngày Đông chí.` : '',
      can ? `Tab 2 đang chọn ${so(can)} tấm.${moi && D.muc === 'can' ? D.can ? D.can < can ? D.con_lai ? ` Chia đều cho hai mặt dốc, mặt này ${so(D.can)} tấm.` : ` Các mái khác đã có ${so(can - D.can)} tấm, mái này cần ${so(D.can)} tấm.` : '' : ' Các mái khác đã đủ số tấm này nên mái đang vẽ được phủ kín.' : ''}` : '', ...(r.ghi || [])].filter(Boolean).join(' ');
  }
  $('tk-o-kiem').hidden = !r?.kiem;
  $('tk-chu-giai').hidden = !(r?.kiem || r?.tu_do);
  if (r?.kiem) {
    $('tk-kiem').innerHTML = bangKiem(r.kiem);
    $('tk-kiem-tom').innerHTML = tomKiem(r.kiem);
    $('tk-nhom').innerHTML = '<tr><th>Nhóm</th><th class="so">Số tấm</th><th class="so">kWp</th><th class="so">Dọc theo hàng (m)</th><th class="so">Theo chiều dốc (m)</th></tr>' + r.nhom.map((x, i) => `<tr><td>Nhóm ${i + 1}</td><td class="so">${so(x.tam)}</td><td class="so">${so(x.kwp, 2)}</td><td class="so">${so(x.dai, 1)}</td><td class="so">${so(x.rong, 1)}</td></tr>`).join('');
  }
  if (r?.kiem || r?.tu_do) {
    $('tk-chu-giai').innerHTML = [...new Set(r.canh || [])].map(c => `<span><i class="duong" style="background:${MAU_CANH[c]}"></i>${esc(DM.tieu_chuan.canh[c])}</span>`).join('')
      + (r.kiem ? '<span><i style="background:#ff525280"></i>Vùng không đặt tấm</span>' : '') + (r.bong.length ? '<span><i style="background:#102027a0"></i>Vùng bị bóng che</span>' : '') + `<span><i style="background:${TAM_PIN.fillColor}"></i>Tấm pin</span>` + (r.mang?.length ? `<span><i class="duong" style="background:${MAU_MANG}"></i>Máng DC</span>` : '') + (r.loi?.length ? `<span><i style="background:${MAU_LOI}"></i>Lối đi kỹ thuật</span>` : '') + (D.bo.length ? '<span><i style="background:#fff;box-shadow:0 0 0 1px #888"></i>Chỗ còn trống, bấm để thêm</span>' : '');
  }
}

/** Bảng vật cản: loại (quyết định khoảng cách) và chiều cao (để tính bóng che). */
function veVat() {
  $('tk-o-vat').hidden = !D.vat.length && !D.goi_y.length;
  $('tk-goi-y').hidden = !D.goi_y.length;
  $('tk-goi-y').innerHTML = `Có ${D.goi_y.length} chỗ được gợi ý (viền tím trên bản đồ), trong đó ${D.goi_y.filter(v => v.toi).length} chỗ tối màu có thể chỉ là bóng đổ. <button class="nut nho-nut" data-gy="het">Nhận tất cả</button> <button class="nut nho-nut" data-gy="sang">Chỉ nhận chỗ không tối</button> <button class="nut nho-nut" data-gy="bo">Bỏ qua tất cả</button>`;
  if ($('tk-vat').contains(document.activeElement) && document.activeElement.matches('input')) return;
  $('tk-vat').innerHTML = !D.vat.length ? '' : `<tr><th>Vật cản</th><th class="so">Diện tích</th>${D.co_tc ? '<th>Loại</th>' : ''}${D.co_tc || D.tu_do ? '<th>Cao hơn mặt pin (m)</th>' : ''}<th></th></tr>` + D.vat.map((v, i) => {
    const t = D.vat_tt[i] || {};
    return `<tr><td>Số ${i + 1}</td><td class="so">${so(dienTichM(v), 1)} m²</td>${D.co_tc ? `<td><select data-vat="${i}" aria-label="Loại vật cản ${i + 1}">${chonVat(t.loai || 'khac')}</select></td>` : ''}${D.co_tc || D.tu_do ? `<td><input type="number" min="0" max="50" step="0.1" data-vat="${i}" value="${esc(t.cao ?? '')}" placeholder="Chưa đo" aria-label="Chiều cao vật cản ${i + 1}"></td>` : ''}<td><button class="nut nho-nut" data-xoa="${i}">Xóa</button></td></tr>`;
  }).join('');
}

function suaMai(i) {
  const m = S.ds_mai[i];
  D = { ...maiMoi(), ...structuredClone({ ten: m.ten, kieu: m.kieu, nghieng: m.nghieng_mai ?? m.nghieng, nghieng_tam: m.nghieng_tam, huong: m.huong, doc: m.doc, lui_bien: m.lui_bien, khe: m.khe, khe_hang: m.khe_hang ?? '', hang: m.hang, bo: m.bo || [], chu_nhat: m.chu_nhat || null,
    canh: m.canh ?? null, vat_tt: (m.vat_ll || []).map((_, k) => m.vat_tt?.[k] || { loai: 'khac', cao: '' }), cao_mai: m.cao_mai ?? '', vat_lieu: m.vat_lieu || '', phong: m.phong || '', muc: m.muc || 'can', xep: m.xep || null, cap: m.cap || null, bo_tay: m.tc || m.tu_do ? !!m.bo_tay : true, co_tc: !!m.tc && laCi(), tu_do: m.tc ? !laCi() : !!m.tu_do && !laCi() }),
    sua: i, ll: structuredClone(m.ll), vat: structuredClone(m.vat_ll || []), dong: true };
  che = null;
  veLuu(); tinh();
  $('tk-o-mai').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function luuMai() {
  if (!D?.kq) return;
  const r = D.kq, y = yeuCauMai(D), p = tamPin();
  const m = { nguon: 'ban_do', ten: D.ten.trim() || 'Mái ' + (S.ds_mai.length + 1), ll: D.ll, vat_ll: D.vat, chu_nhat: D.chu_nhat, ...y, nghieng_mai: D.nghieng, khe_hang: D.khe_hang === '' ? null : D.khe_hang,
    homer: homer(D.huong), mai_m2: r.mai_m2, dung_duoc_m2: r.dung_duoc_m2, tam: r.tam, kwp: r.kwp, dung: true, theo_tam: dauXep(!!(D.tc || D.tu_do), p), bo: r.bo };
  if (r.kiem) Object.assign(m, { cap: D.cap, mang_m: r.mang_m, muc: D.muc, bo_tay: D.bo_tay, kiem: r.kiem, so_nhom: r.nhom.length, tam_max: D.bo_tay ? r.tam : r.tong_o, kwp_max: D.bo_tay ? r.kwp : r.kwp_toi_da });
  if (r.tu_do) Object.assign(m, { cap: D.cap, muc: D.muc, bo_tay: D.bo_tay, tam_max: D.bo_tay ? r.tam : r.tong_o, kwp_max: D.bo_tay ? r.kwp : r.kwp_toi_da });
  if (D.sua != null && S.ds_mai[D.sua]) S.ds_mai[D.sua] = { ...m, dung: S.ds_mai[D.sua].dung };
  else S.ds_mai.push(m);
  bao(`Đã lưu ${m.ten}: ${so(m.tam)} tấm, ${so(m.kwp, 2)} kWp. Xem cách chia chuỗi ở tab 5.`);
  const sau = D.con_lai, cu = D;
  D = null; che = null;
  if (sau) {
    D = { ...maiMoi(), ...Object.fromEntries(['nghieng', 'doc', 'khe', 'khe_hang', 'hang', 'cao_mai', 'vat_lieu', 'phong', 'muc', 'xep', 'cap'].map(k => [k, cu[k]])), ...sau, dong: true, con_lai: null, da_tach: true };
    if (D.muc === 'can' && KQ.r && !KQ.r.trong && !canCho(D)) { D = null; $('bd-bao').textContent += ' Mặt dốc này đã đủ số tấm ở tab 2 nên không mở mặt còn lại.'; }
  }
  doi(); veLuu(); veDang(); huongDan(); oMai();
  if (D) tinh();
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
  map.on('zoomend', () => { if (D?.dong) veDang(); });           // nhãn nhóm chỉ hiện khi đủ chỗ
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
    xepLai();
  });
  $('tk-ve-mai').onclick = () => {
    if (che === 'mai') return;
    D = maiMoi(); che = 'mai';
    veLuu(); veDang(); huongDan(); oMai();
  };
  $('tk-do-mai').onclick = () => {
    if (che === 'do') { che = null; return huongDan(); }
    D = null; che = 'do';
    if (S.lop_nen !== 'esri') { doiNen('esri'); bao('Đã chuyển sang ảnh Esri để nhận diện. Ảnh Esri và ảnh Google có thể lệch nhau vài mét.'); }
    if (map.getZoom() < 18) map.setZoom(18);
    veLuu(); veDang(); huongDan(); oMai();
  };
  $('tk-do-vat').onclick = goiYVat;
  $('tk-tach').onclick = () => { if (D?.dong) tachDoi(); };
  $('tk-ve-vat').onclick = () => { if (D?.dong) { che = che === 'vat' ? null : 'vat'; D.vat_dang = []; veDang(); huongDan(); } };
  $('tk-xong').onclick = khep;
  $('tk-lui-diem').onclick = () => { if (che === 'mai') D.ll.pop(); else if (che === 'vat') D.vat_dang.pop(); veDang(); huongDan(); };
  $('tk-huy').onclick = () => { D = null; che = null; veLuu(); veDang(); huongDan(); oMai(); };
  addEventListener('keydown', e => {
    if (!$('trang-mai').classList.contains('mo-ra') || !che || e.target.matches('input, select, textarea')) return;
    if (e.key === 'Escape') $('tk-huy').click();
    else if (e.key === 'Enter') khep();
    else if (e.key === 'Backspace') { e.preventDefault(); $('tk-lui-diem').click(); }
  });
  // Ô thông số của mái đang thiết kế
  const so_ = (id, k, xoaBo = true) => $(id).addEventListener('input', e => {
    if (!D) return;
    const v = e.target.value;
    if (k === 'khe_hang') D.khe_hang = v === '' ? '' : Math.max(0, Number(v));
    else { if (v === '' || !e.target.checkValidity()) return; D[k] = Number(v); }
    if (xoaBo) xepLai(); else tinh();
  });
  so_('tk-nghieng', 'nghieng'); so_('tk-nghieng-tam', 'nghieng_tam'); so_('tk-lui', 'lui_bien'); so_('tk-khe', 'khe'); so_('tk-khe-hang', 'khe_hang'); so_('tk-hang', 'hang');
  $('tk-ten').addEventListener('input', e => { if (D) D.ten = e.target.value; });
  $('tk-kieu').onchange = e => { D.kieu = e.target.value; D.canh = null; if (D.kieu === 'bang' && D.huong != null) D.huong = [D.huong, (D.huong + 180) % 360].sort((a, b) => kc(a, 180) - kc(b, 180))[0]; xepLai(); };
  $('tk-doc').onchange = e => { D.doc = e.target.value === '1'; xepLai(); };
  $('tk-huong').onchange = e => {
    if (e.target.value === 'tay') { D.huong_tay = true; oMai(); $('tk-huong-tay').focus(); return; }
    D.huong_tay = false; D.huong = Number(e.target.value); xepLai();
  };
  $('tk-huong-tay').addEventListener('input', e => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0 && v < 360) { D.huong = v; xepLai(); } });
  $('tk-luu').onclick = luuMai;
  $('tk-lay-lai').onclick = () => { if (D) { D.muc = 'kin'; xepLai(); } };
  $('tk-xep').innerHTML = tuyChon(Object.entries(DM.tieu_chuan.kieu_xep), 'dai');
  $('tk-xep').onchange = e => { D.xep = e.target.value; xepLai(); };
  $('tk-muc').onchange = e => { D.muc = e.target.value; xepLai(); };
  $('tk-cao').addEventListener('input', e => { if (D && e.target.checkValidity()) { D.cao_mai = e.target.value === '' ? '' : Number(e.target.value); tinh(); } });
  $('tk-vat-lieu').onchange = e => { D.vat_lieu = e.target.value; tinh(); };
  $('tk-phong').onchange = e => { D.phong = e.target.value; tinh(); };
  $('tk-ap-tc').onclick = () => { D.co_tc = true; D.tu_do = false; xepLai(); };
  $('tk-kich').addEventListener('change', e => { const k = e.target.dataset.canh; if (k != null) doiCanh(Number(k), e.target.value); });
  $('tk-vat').addEventListener('change', e => {
    const k = e.target.dataset.vat;
    if (k == null) return;
    const v = e.target.value;
    D.vat_tt[k] = { loai: 'khac', cao: '', ...D.vat_tt[k], ...(e.target.matches('select') ? { loai: v } : { cao: v === '' || !e.target.checkValidity() ? '' : Number(v) }) };
    xepLai();
  });
  $('tk-vat').addEventListener('click', e => { const k = e.target.dataset.xoa; if (k != null) xoaVat(Number(k)); });
  $('tk-goi-y').addEventListener('click', e => {
    const c = e.target.dataset.gy;
    if (c === 'bo') { D.goi_y = []; veDang(); oMai(); }
    else if (c) nhanGoiY(D.goi_y.map((v, i) => c === 'het' || !v.toi ? i : -1).filter(i => i >= 0));
  });
  document.addEventListener('doi-tieu-chuan', () => {
    if (!D || !(D.co_tc || D.tu_do)) return;
    if (D.co_tc !== laCi()) Object.assign(D, { co_tc: laCi(), tu_do: !laCi(), canh: null, xep: null });
    if (D.dong) xepLai();
  });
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
