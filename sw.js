// Giữ công cụ trong máy để mở nhanh và dùng khi mất mạng. File mẫu: tao_trang_tinh.py điền BAN và DS rồi ghi ra trang-tinh/sw.js.
const BAN = 'c4c246a711';
const DS = {"bieu-tuong.png": "a9195e2b6f785bd9", "css/phan-mem.css": "b644564fb280e8ce", "css/style.css": "9dd0b11af75ea121", "index.html": "fddff08aa68b35c9", "js/ban-do.js": "6b497a4f3c75796d", "js/bao-gia.js": "5da1403bbaaf1232", "js/bieu-tuong.js": "7eb5d1d196336751", "js/bo-tri.js": "8ee9702a6d0cc6ed", "js/cau-hinh.js": "3bb972765f3b1e79", "js/chinh.js": "7ff3adba4f712468", "js/chung.js": "f1b03928d938edd1", "js/cong-suat.js": "9a290cacc6a5c09a", "js/datasheet.js": "a0e1c4e69ec10bac", "js/du-lieu-tho.js": "e79dd44f7793646d", "js/hien-truong.js": "c00841abaea6674d", "js/hieu-ung.js": "c2d42a0d0689fdf0", "js/hoa-don.js": "4ccc1a61aa72c603", "js/homer-co.js": "9e062b91a7b2678f", "js/homer-file.js": "7984cff05142e359", "js/homer.js": "205a60fe4c10375d", "js/khao-sat.js": "4bd5ca53df6fe870", "js/kho-tam.js": "32b02f1a7556d09c", "js/mai.js": "13e7fc00047c60cd", "js/noi-nhan.js": "32548dbedffa3c8c", "js/py-worker.js": "9ba749e88fe97630", "js/tai-homer.js": "58fe387a22dbb6c1", "js/thuyet-minh.js": "327e2394235c9e1a", "js/tieu-chuan.js": "3ff9805ce4a03462", "js/trinh-duyet.js": "06114e8e21f10c27", "js/ung-dung.js": "e5b4e4a0be3e0d9e", "js/vat-tu.js": "55251f717d7da898", "js/yeu-cau.js": "d9e91e6b0c1d8bb7", "khao-sat.html": "05cc106738924651", "logo-ngang.png": "7f5049b8eb5c6232", "logo-sang.png": "bddbc85e521d0c8c", "logo.png": "c4e74bdb81be83bb", "manifest.webmanifest": "6de7062dc121e470", "nhan-khao-sat.gs": "610edce0eba09a6e", "py/danh-sach.json": "e2c19c4f1218b181", "py/du-lieu/homer-mau-pin.xml": "51e4db08ea74e8e3", "py/du-lieu/homer-mau.xml": "43950bf3cf3a8c65", "py/du-lieu/thiet-bi.json": "ce1bf5a858dc9bb7", "py/xu_ly/api.py": "98ea74117a3401b2", "py/xu_ly/ban_do.py": "65f0b980b87f59f1", "py/xu_ly/bao_cao_homer.py": "fada573a2a4b217b", "py/xu_ly/boc_tach/datasheet.py": "ea5a1aa1c9f3ac82", "py/xu_ly/boc_tach/doc_van_ban.py": "c98d7f664f39236e", "py/xu_ly/boc_tach/hoa_don.py": "d905a3346a810043", "py/xu_ly/boc_tach/mai_nha.py": "22b6cdbb888fda42", "py/xu_ly/boc_tach/xep_mai.py": "b9b36359cedbc25c", "py/xu_ly/chuan_hoa.py": "2537307202a68e27", "py/xu_ly/du_lieu_tho.py": "d45851c16c867f3a", "py/xu_ly/he_thong.py": "34498d12c23ee59d", "py/xu_ly/homer.py": "8015228fcbde2321", "py/xu_ly/ket_qua_homer.py": "42f052bc4c4769a2", "py/xu_ly/khao_sat.py": "6eb3e148d7ccfb20", "py/xu_ly/tai_8760.py": "326ff53be29897bc", "py/xu_ly/tieu_chuan.py": "65b0a6e1a4465e6d", "py/xu_ly/tinh_cong_suat.py": "05781ccebd6904ac", "py/xu_ly/trinh_duyet.py": "0b59fa892f8ee2c2", "ung-dung/bieu-tuong-192.png": "f87481d0c7d42603", "ung-dung/bieu-tuong-512.png": "24252c746e09c162", "ung-dung/bieu-tuong-kin-512.png": "73b84362aa9c8434", "vendor/leaflet/images/layers-2x.png": "d81d21ea3dd4837f", "vendor/leaflet/images/layers.png": "0e925677517376de", "vendor/leaflet/images/marker-icon-2x.png": "5f0baacc9cf8ad0b", "vendor/leaflet/images/marker-icon.png": "ffc65c6d900fee51", "vendor/leaflet/images/marker-shadow.png": "294b39225fe1fa25", "vendor/leaflet/leaflet.css": "a783710282418482", "vendor/leaflet/leaflet.js": "db49d009c841f5ca", "vendor/leaflet/LICENSE": "53e8dc25862014e4"};                                            // đường dẫn: 16 ký tự đầu của SHA-256
const LUON_MOI = ['js/cau-hinh.js'];                      // người dùng sửa tay trên GitHub: có mạng thì luôn lấy bản mới
const KHO = 'moon-' + BAN, THU_VIEN = 'moon-thu-vien';
const GOC = new URL('./', self.location.href);
const CDN = ['cdn.jsdelivr.net', 'files.pythonhosted.org'];   // địa chỉ có số phiên bản, nội dung không đổi

async function dauVan(b) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
  return [...h].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
/** Tải đủ mọi file của một phiên bản. Thiếu hoặc lệch một file (trang đang được cập nhật dở) thì bỏ cả lần này, lần mở sau thử lại. */
async function napDu() {
  const kho = await caches.open(KHO), viec = Object.entries(DS);
  const lam = async () => {
    for (let x; (x = viec.pop());) {
      const [f, dau] = x, r = await fetch(new URL(f + '?v=' + BAN, GOC), { cache: 'reload' });
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      const b = await r.arrayBuffer();
      if (!LUON_MOI.includes(f) && await dauVan(b) !== dau) throw new Error(`${f}: chưa khớp phiên bản ${BAN}`);
      await kho.put(new URL(f, GOC), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
    }
  };
  try { await Promise.all(Array.from({ length: 6 }, lam)); } catch (e) { await caches.delete(KHO); throw e; }
}

self.addEventListener('install', e => e.waitUntil(napDu()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('moon-') && ![KHO, THU_VIEN].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  if (e.data?.viec === 'doi') self.skipWaiting();
  if (e.data?.viec === 'giu') e.waitUntil(giu(e.data.ds));
});

async function giu(ds) {
  const kho = await caches.open(THU_VIEN);
  for (const u of ds) {
    const h = new URL(u).hostname;
    if (![...CDN, 'pypi.org'].includes(h) || await kho.match(u)) continue;
    try { const r = await fetch(u); if (r.ok) await kho.put(u, r); } catch { /* lần mở sau thử lại */ }
  }
}

async function cuaTrang(yc, u) {
  const f = u.pathname.slice(GOC.pathname.length) || 'index.html', kho = await caches.open(KHO), san = await kho.match(new URL(f, GOC));
  if (san && LUON_MOI.includes(f)) {
    try { const r = await fetch(yc, { cache: 'no-cache', signal: AbortSignal.timeout(2500) }); if (r.ok) { await kho.put(new URL(f, GOC), r.clone()); return r; } } catch { /* mất mạng: dùng bản đã giữ */ }
  }
  return san || fetch(yc);
}
async function thuVien(yc) {
  const kho = await caches.open(THU_VIEN), san = await kho.match(yc.url);
  if (san) return san;
  const r = await fetch(yc);
  if (r.ok) await kho.put(yc.url, r.clone());
  return r;
}
async function mangTruoc(yc) {
  const kho = await caches.open(THU_VIEN);
  try { const r = await fetch(yc); if (r.ok) await kho.put(yc.url, r.clone()); return r; } catch (l) { const san = await kho.match(yc.url); if (san) return san; throw l; }
}

self.addEventListener('fetch', e => {
  const yc = e.request;
  if (yc.method !== 'GET') return;
  const u = new URL(yc.url);
  if (u.origin === GOC.origin) { if (u.pathname.startsWith(GOC.pathname)) e.respondWith(cuaTrang(yc, u)); }
  else if (CDN.includes(u.hostname)) e.respondWith(thuVien(yc));
  else if (u.hostname === 'pypi.org') e.respondWith(mangTruoc(yc));
});
