// Tab 1: khách hàng. Gồm yêu cầu khảo sát khách tự gửi từ trang khao-sat.html, việc đưa dữ liệu khách gửi vào các ô của tab 1
// (tiền điện vào ô nhập, hóa đơn qua phần trích xuất hóa đơn, file số đo qua phần dữ liệu đo thô), và lưu, mở lại, xóa khách hàng.
// Yêu cầu có thể nằm ở nhiều nơi cùng lúc (cột nguon): 'may' là máy chủ chay.py, 'drive' là Google Drive qua Apps Script,
// 'tai_cho' là trình duyệt này (điền tại chỗ hoặc mở từ file). Khách đã lưu mà không có yêu cầu thì nguon là 'luu'.
import { bieuTuong } from './bieu-tuong.js';
import { $, S, DM, KQ, MAC_DINH, esc, so, gon, tien, baoLoi, luu, moTab, tinhNgay, TRINH_DUYET, CONG_KHAI } from './chung.js';
import * as NOI from './noi-nhan.js';
import * as KHO from './kho-tam.js';
import { docHoaDon, dungKetQua } from './hoa-don.js';
import { docTep, apDung } from './du-lieu-tho.js';

const KHOA_TRUOC = 'cong-cu-dien-mat-troi-truoc';      // phần đang làm trước khi mở yêu cầu, để quay lại được
let DS = [], MO = null, LOC = '', KHACH = new Map();
const DA_BIET = {};                            // mã yêu cầu đã thấy ở từng nơi, để biết khách vừa gửi
const LOAI = { nha_o: 'Nhà ở', kinh_doanh: 'Kinh doanh, cửa hàng', san_xuat: 'Nhà xưởng sản xuất', cong_cong: 'Trường học, bệnh viện, cơ quan' };
const MAI = { ton: 'Mái tôn', be_tong: 'Mái bê tông', ngoi: 'Mái ngói', khac: 'Khác' };
const NHU_CAU = { luoi: 'Giảm tiền điện', luu_tru: 'Có điện khi mất điện (pin lưu trữ)', chua_ro: 'Chưa rõ, cần tư vấn' };
const GIO = { ngay: 'Ban ngày nhiều', deu: 'Đều cả ngày', toi: 'Buổi tối nhiều' };
const TT = { moi: 'Mới', dang_lam: 'Đang làm', da_gui: 'Đã gửi báo cáo' };
const ngay = s => s ? new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '';

const khoa = () => $('yc-khoa').value || sessionStorage.getItem('khoa-quan-tri') || '';
const tomTat = y => ({ ma: y.ma, luc: y.luc, ten: y.lien_he.ten, sdt: y.lien_he.sdt, dia_chi: y.cong_trinh.dia_chi, loai: LOAI[y.cong_trinh.loai] || '', tien: y.dien?.tien, kwh: y.dien?.kwh,
  hoa_don: demTep(y, 'hoa_don'), do_tho: demTep(y, 'do_tho'), trang_thai: y.trang_thai || 'moi' });
const demTep = (y, loai) => [...(y.anh_du_lieu || []), ...(y.tep_du_lieu || [])].filter(a => a.ten.includes(loai)).length;
async function goiMay(duong, than) {
  const dau = { 'X-Khoa': encodeURIComponent(khoa()) };
  if (than) dau['Content-Type'] = 'application/json';
  const r = await fetch('api/khao-sat/' + duong, than ? { method: 'POST', headers: dau, body: JSON.stringify(than) } : { headers: dau });
  const k = await r.json().catch(() => ({}));
  if (r.status === 401) { $('yc-khoa-o').hidden = false; throw new Error(k.loi || 'Cần khóa quản trị.'); }
  if (!r.ok) throw new Error(k.loi || 'Không tải được yêu cầu khảo sát.');
  if ($('yc-khoa').value) sessionStorage.setItem('khoa-quan-tri', $('yc-khoa').value);
  return k;
}
const NGUON = {
  tai_cho: { co: () => true, ds: async () => (await KHO.dsTaiCho()).map(tomTat), mot: KHO.layTaiCho, xoa: KHO.xoaTaiCho,
    dau: async (ma, trang_thai) => { const y = await KHO.layTaiCho(ma); if (y) await KHO.luuTaiCho({ ...y, trang_thai }); } },
  may: { co: () => !TRINH_DUYET, ds: async () => (await goiMay('ds')).ds, mot: ma => goiMay('mot?ma=' + encodeURIComponent(ma)), xoa: ma => goiMay('xoa', { ma }), dau: (ma, trang_thai) => goiMay('trang-thai', { ma, trang_thai }) },
  drive: { co: NOI.daNoi, ds: async () => (await NOI.goiScript('ds')).ds, mot: ma => NOI.goiScript('mot', { ma }), xoa: ma => NOI.goiScript('xoa', { ma }), dau: (ma, trang_thai) => NOI.goiScript('trang-thai', { ma, trang_thai }) },
  luu: { co: () => false, xoa: async () => {}, dau: async (ma, trang_thai) => { const x = await KHO.layKhach(ma); if (x) await KHO.luuKhach({ ...x, trang_thai }); } },
};
const nguonCua = ma => NGUON[DS.find(x => x.ma === ma)?.nguon || (S.yeu_cau?.ma === ma && S.yeu_cau.nguon) || (S.khach_ma === ma ? 'luu' : TRINH_DUYET ? 'tai_cho' : 'may')];
async function layMot(ma) {
  const y = await nguonCua(ma).mot(ma);
  if (!y) throw new Error('Không tìm thấy yêu cầu này.');
  return y;
}

async function taiKhach() { KHACH = new Map((await KHO.dsKhach().catch(() => [])).map(({ S: _, ...x }) => [x.ma, x])); }
/** Gộp yêu cầu ở mọi nơi với khách đã lưu. Một nơi bị lỗi thì giữ danh sách cũ của nơi đó, các nơi khác vẫn hiện. */
async function gop() {
  const noi = Object.keys(NGUON).filter(n => NGUON[n].co()), kq = await Promise.allSettled(noi.map(n => NGUON[n].ds())), ra = new Map(), vua = [];
  let loi = '';
  noi.forEach((n, i) => {
    const tot = kq[i].status === 'fulfilled', ds = tot ? kq[i].value : DS.filter(x => x.nguon === n);
    if (!tot) loi ||= kq[i].reason.message;
    ds.forEach(x => { if (!ra.has(x.ma)) ra.set(x.ma, { ...x, nguon: n }); });
    if (tot) { if (DA_BIET[n]) vua.push(...ds.filter(x => x.trang_thai === 'moi' && !DA_BIET[n].has(x.ma))); DA_BIET[n] = new Set(ds.map(x => x.ma)); }
  });
  for (const k of KHACH.values()) if (!ra.has(k.ma)) ra.set(k.ma, { ...k, nguon: 'luu' });
  const luc = x => Date.parse(x.luc || x.luc_luu) || 0;
  return { loi, vua, ds: [...ra.values()].map(x => ({ ...x, luc_luu: KHACH.get(x.ma)?.luc_luu })).sort((a, b) => luc(b) - luc(a)) };
}

let dangTai = false;
async function taiDs(im) {
  if (dangTai) return;
  dangTai = true;
  let k;
  try { k = await gop(); } finally { dangTai = false; }
  const doi = JSON.stringify(k.ds) !== JSON.stringify(DS);
  DS = k.ds;
  if (doi || !$('yc-ds').innerHTML) veDs();
  if (im !== true) baoLoi(k.loi);
  const vua = k.vua;                            // khách vừa gửi trong lúc trang đang mở
  if (!vua.length) return;
  if (chuaLam()) return napMa(vua[0].ma);
  $('yc-moi').hidden = false;
  $('yc-moi').innerHTML = `<span><b>${esc(vua[0].ten)}</b> vừa gửi yêu cầu khảo sát${vua.length > 1 ? `, và ${vua.length - 1} khách khác` : ''}.</span><button class="nut nho-nut" data-nap="${esc(vua[0].ma)}">Đưa vào tab 1</button>`;
}
/** Công cụ còn nguyên số mặc định, chưa làm cho ai: yêu cầu mới được đưa thẳng vào tab 1. */
const chuaLam = () => !S.yeu_cau && !S.khach_ma && S.kieu === MAC_DINH.kieu && S.tien === MAC_DINH.tien && S.so_tam == null && !S.tho && !S.hd_thang.length && !S.hd_doc.length && !S.ds_mai.length && !S.mai_tay.length && !S.toa_do && !S.kh?.ten && !S.bo_anh && !S.ks;
async function napMa(ma) {
  try { await moYeuCau(await layMot(ma)); } catch (l) { baoLoi(l.message); }
}
const guiGi = x => [x.tien && tien(x.tien) + '/tháng', x.kwh && so(x.kwh) + ' kWh/tháng', x.hoa_don && `${x.hoa_don} hóa đơn`, x.do_tho && 'File số đo'].filter(Boolean);

const nhanTt = t => `<span class="nhan-tt ${esc(t)}">${esc(TT[t] || t)}</span>`;
const khongDau = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

function veDs() {
  const tim = khongDau($('yc-tim').value.trim());
  const hop = DS.filter(x => (!LOC || (LOC === 'luu' ? x.luc_luu : x.trang_thai === LOC)) && (!tim || khongDau([x.ten, x.sdt, x.dia_chi, x.ma].join(' ')).includes(tim)));
  $('yc-loc').hidden = !DS.length;
  $('yc-tt').innerHTML = [['', 'Tất cả'], ...Object.entries(TT), ['luu', 'Đã lưu']].map(([k, t]) => `<button data-loc="${k}" aria-pressed="${LOC === k}">${t} <b>${k === 'luu' ? DS.filter(x => x.luc_luu).length : k ? DS.filter(x => x.trang_thai === k).length : DS.length}</b></button>`).join('');
  $('yc-ds').innerHTML = !DS.length ? '<div class="yc-trong"><b>Chưa có khách hàng nào</b><p>Gửi link biểu mẫu ở trên cho khách, hoặc nhập số liệu ở dưới rồi bấm “Lưu khách hàng”.</p></div>'
    : !hop.length ? '<div class="yc-trong"><b>Không có khách hàng phù hợp</b><p>Đổi trạng thái hoặc từ khóa tìm kiếm.</p></div>'
      : `<div class="cuon"><table class="yc-bang"><thead><tr><th>Khách hàng</th><th>Công trình</th><th>Điện năng</th><th>Thời gian</th><th>Trạng thái</th><th></th></tr></thead><tbody>${hop.map(x =>
        `<tr${MO?.ma === x.ma ? ' class="mo"' : ''}><td><b>${esc(x.ten)}</b><small>${esc(x.sdt)}</small></td><td>${esc(x.loai)}<small>${esc(x.dia_chi)}</small></td><td>${guiGi(x).map(esc).join('<br>')}</td><td>${x.luc ? `Gửi ${esc(ngay(x.luc))}` : ''}${x.luc_luu ? `<small>Lưu ${esc(ngay(x.luc_luu))}</small>` : ''}</td><td>${nhanTt(x.trang_thai)}${x.ma === maDang() ? ' <span class="nhan-tt mo">Đang mở</span>' : ''}</td><td class="yc-nut-hang">${x.nguon === 'luu' ? '' : `<button class="nut nho-nut" data-xem="${esc(x.ma)}">Xem</button>`}${x.ma === maDang() ? '' : x.luc_luu ? `<button class="nut chinh nho-nut" data-lai="${esc(x.ma)}">Mở lại</button>` : `<button class="nut chinh nho-nut" data-nap="${esc(x.ma)}">Đưa vào tab 1</button>`}<button class="nut nho-nut" data-xoa="${esc(x.ma)}" aria-label="Xóa ${esc(x.ten)}">Xóa</button></td></tr>`).join('')}</tbody></table></div>`;
}

function veChiTiet(y) {
  MO = y;
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien || {}, goi = String(lh.sdt || '').replace(/[^\d+]/g, '');
  const khoi = (ten, ds) => `<section><h4>${ten}</h4><dl>${ds.filter(x => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></section>`;
  $('yc-chi-tiet').innerHTML = `<div class="yc-ho-so">
    <div class="yc-ho-so-dau"><div><h3>${esc(lh.ten)}</h3><p class="ghi-chu">${[y.ma && 'Mã ' + esc(y.ma), y.luc && 'gửi ' + esc(ngay(y.luc))].filter(Boolean).join(', ')}</p></div><button class="dong-hop" id="yc-dong" aria-label="Đóng yêu cầu">×</button></div>
    ${`<div class="yc-tt" role="group" aria-label="Đổi trạng thái">${Object.entries(TT).map(([k, t]) => `<button data-tt="${k}" aria-pressed="${(y.trang_thai || 'moi') === k}">${t}</button>`).join('')}</div>`}
    <div class="yc-khoi">
      ${khoi('Liên hệ', [['Điện thoại', goi && `<a href="tel:${esc(goi)}">${esc(lh.sdt)}</a>`], ['Email', esc(lh.email)], ['Nhận báo cáo qua', { zalo: 'Zalo', email: 'Email', goi: 'Gọi điện' }[lh.nhan_qua]]])}
      ${khoi('Công trình', [['Loại', LOAI[ct.loai]], ['Địa chỉ', esc(ct.dia_chi)], ['Loại mái', MAI[ct.loai_mai]], ['Mái khách khoanh', ct.mai_ll?.length && `khoảng ${so(ct.mai_m2)} m²`], ['Tọa độ', ct.toa_do ? `${Number(ct.toa_do.vi).toFixed(6)}, ${Number(ct.toa_do.kinh).toFixed(6)}` : 'Chưa đánh dấu']])}
      ${khoi('Điện năng', [['Tiền điện', d.tien && `${tien(d.tien)}/tháng`], ['Điện tiêu thụ', d.kwh && `${so(d.kwh)} kWh/tháng`], ['Giờ dùng điện', GIO[d.gio_dung]]])}
      ${khoi('Nhu cầu', [['Mục đích', NHU_CAU[y.nhu_cau]], ['Ghi chú', esc(y.ghi_chu)]])}
    </div>
    ${y.anh_du_lieu?.length ? `<h4>Ảnh khách gửi</h4><div class="yc-anh">${y.anh_du_lieu.map(a => { const t = a.ten.includes('hoa_don') ? 'Hóa đơn' : 'Mái nhà'; return `<a href="${esc(a.du_lieu)}" download="${esc((y.ma || 'yeu-cau') + '_' + a.ten)}"><img src="${esc(a.du_lieu)}" alt="Ảnh ${t.toLowerCase()}"><span>${t}, tải về</span></a>`; }).join('')}</div>` : ''}
    ${y.tep_du_lieu?.length ? `<h4>File khách gửi</h4><ul class="yc-tep">${y.tep_du_lieu.map(a => `<li>${a.ten.includes('hoa_don') ? 'Hóa đơn' : 'Số đo điện'}: <a href="${esc(a.du_lieu)}" download="${esc((y.ma || 'yeu-cau') + '_' + a.ten)}">${esc(a.goc)}</a></li>`).join('')}</ul>` : ''}
    <div class="yc-chan"><p>${KHACH.has(y.ma) ? 'Khách này đã có phần tính toán được lưu. Bấm “Đưa vào tab 1” là làm lại từ số liệu khách gửi.' : maDang() ? 'Khách đang mở sẽ được tự lưu trước khi chuyển.' : 'Phần đang làm được cất lại, bấm “Quay lại” là lấy lại được.'}</p><button class="nut chinh" id="yc-mo">Đưa vào tab 1</button></div>
  </div>`;
  if (DS.length) veDs();
  $('yc-chi-tiet').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** Yêu cầu do khách gửi (có thể là file từ bên ngoài): chỉ giữ đúng kiểu dữ liệu cần dùng. */
function lamSach(y) {
  if (!y?.lien_he?.ten || !y?.cong_trinh) throw new Error('File không phải yêu cầu khảo sát.');
  const chu = (x, n = 250) => String(x ?? '').slice(0, n), so1 = x => { const v = Number(x); return isFinite(v) && v > 0 ? v : null; }, toa = x => isFinite(x?.vi) && isFinite(x?.kinh) && x.vi !== null ? { vi: Number(x.vi), kinh: Number(x.kinh) } : null;
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien || {};
  return { ...y, ma: chu(y.ma, 40), ghi_chu: chu(y.ghi_chu, 1000),
    lien_he: { ten: chu(lh.ten, 80), sdt: chu(lh.sdt, 30), email: chu(lh.email, 120), nhan_qua: chu(lh.nhan_qua, 10) },
    cong_trinh: { loai: LOAI[ct.loai] ? ct.loai : 'nha_o', dia_chi: chu(ct.dia_chi), loai_mai: chu(ct.loai_mai, 10), zoom: so1(ct.zoom), toa_do: toa(ct.toa_do), mai_m2: so1(ct.mai_m2),
      mai_ll: (Array.isArray(ct.mai_ll) ? ct.mai_ll : []).slice(0, 40).filter(p => isFinite(p?.[0]) && isFinite(p?.[1])).map(p => [Number(p[0]), Number(p[1])]) },
    dien: { tien: so1(d.tien), kwh: so1(d.kwh), gio_dung: chu(d.gio_dung, 5) },
    anh_du_lieu: (y.anh_du_lieu || []).filter(a => /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(a?.du_lieu)).map(a => ({ ten: chu(a.ten, 40), du_lieu: a.du_lieu })),
    tep_du_lieu: (y.tep_du_lieu || []).filter(a => /^data:application\/octet-stream;base64,[A-Za-z0-9+/=]+$/.test(a?.du_lieu)).map(a => ({ ten: chu(a.ten, 40), goc: chu(a.goc || a.ten, 120), du_lieu: a.du_lieu })) };
}

// ---------- Lưu, mở lại, xóa khách hàng ----------
const maDang = () => S.yeu_cau?.ma || S.khach_ma || null;
/** Các ô thuộc về một khách, đưa về trống. Đơn giá, thiết bị tự thêm và tên đơn vị là của nhân viên nên giữ lại. */
const oTrong = () => ({
  ds_mai: [], mai_tay: [], hd_thang: [], so_tam: null, tho: null, nguon_tai: 'hoa_don', hd_doc: [], hd_uu: 'hd', doi_chieu: null, hieu_chinh: 'khong', inv_tay: false, bess_tay: false, bt: null, bt_L: 0, bt_lech: false, bo_anh: null, ks: null, tc_loai: null, tc_sua: {}, tc_xn: {},
  homer: { ...(S.homer || {}), gio: null, toi_uu: null, chon: 0, da_doc: {}, kwp_tay: null, xuat_luc: 0, inv_truoc: null },
  hm: Object.fromEntries(['lai', 'lp', 'vd'].filter(k => S.hm?.[k] != null).map(k => [k, S.hm[k]])),      // chi phí HOMER nhập tay là của khách trước
  kh: { ten: '', dia_chi: '', sdt: '', email: '', don_vi: S.kh?.don_vi || '' }, yeu_cau: null, khach_ma: null, toa_do: null,
});
async function luuKhach() {
  const k = S.kh || {}, y = S.yeu_cau, cu = KHACH.get(maDang()), dong = DS.find(x => x.ma === maDang());
  luu();
  const x = { ma: maDang(), luc: dong?.luc || cu?.luc || '', luc_luu: new Date().toISOString(), ten: k.ten || 'Chưa có tên', sdt: k.sdt || '', dia_chi: k.dia_chi || '', loai: dong?.loai || cu?.loai || '',
    tien: S.kieu === 'tien' ? S.tien : null, kwh: S.kieu === 'kwh' ? S.kwh : null, hoa_don: 0, do_tho: 0, trang_thai: dong?.trang_thai || cu?.trang_thai || 'dang_lam' };
  await KHO.luuKhach({ ...x, S: JSON.parse(JSON.stringify(S)) });
  navigator.storage?.persist?.().catch(() => {});            // xin trình duyệt đừng tự dọn khi máy đầy
  KHACH.set(x.ma, x);
}
/** Trước khi chuyển sang khách khác: khách đang mở được tự lưu; phần chưa gắn với khách nào thì cất tạm để “Quay lại”. */
async function catHienTai() {
  if (chuaLam()) return;
  if (maDang()) return luuKhach();
  const cu = boAnhTruoc();
  try { localStorage.setItem(KHOA_TRUOC, JSON.stringify(S)); } catch { return; /* bộ nhớ đầy */ }
  if (cu && cu !== S.bo_anh && !(await KHO.dsKhach()).some(x => x.S?.bo_anh === cu)) await KHO.xoaBoAnh(cu);      // phần cất trước đó bị thay thì ảnh của nó cũng không còn ai dùng
}
const boAnhTruoc = () => { try { return JSON.parse(localStorage.getItem(KHOA_TRUOC))?.bo_anh; } catch { return null; } };
const napLai = () => { luu(); location.hash = 'dien'; location.reload(); };      // nạp lại trang để mọi tab vẽ lại theo khách mới
async function moLai(ma) {
  const x = await KHO.layKhach(ma);
  if (!x?.S) throw new Error('Không tìm thấy phần đã lưu của khách này.');
  await catHienTai();
  const rieng = S.rieng, don_vi = S.kh?.don_vi || '';
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, structuredClone(MAC_DINH), x.S, { che_do: 'nv' });
  for (const l of Object.keys(rieng || {})) S.rieng[l] = [...(S.rieng[l] || []), ...rieng[l].filter(a => !(S.rieng[l] || []).some(b => b.ma === a.ma))];      // thiết bị thêm sau ngày lưu
  if (S.kh) S.kh.don_vi ||= don_vi;
  napLai();
}
/** Hộp hỏi dùng chung; trả về true khi bấm nút làm. */
function hoi(ten, than, nut, lop = 'chinh') {
  $('yc-hop-ten').textContent = ten; $('yc-hop-than').innerHTML = than;
  $('yc-hop-duoc').textContent = nut; $('yc-hop-duoc').className = 'nut ' + lop;
  return new Promise(ok => {
    const h = $('yc-hop');
    let xong = false;
    const tra = v => { if (xong) return; xong = true; if (h.open) h.close(); ok(v); };      // trả lời ngay khi bấm: sự kiện close có thể đến trễ
    $('yc-hop-thoi').onclick = () => tra(false);
    $('yc-hop-duoc').onclick = () => { if ([...h.querySelectorAll('input')].every(o => o.reportValidity())) tra(true); };
    h.onclose = () => { if (!h.open) tra(false); };
    h.showModal();
  });
}
async function bamLuu() {
  if (!maDang() || !S.kh?.ten) {
    const k = S.kh || {}, o = (id, ten, gt, them = '') => `<label>${ten}<input id="${id}" value="${esc(gt)}" ${them}></label>`;
    if (!await hoi('Lưu khách hàng', o('kl-ten', 'Họ tên hoặc tên công trình *', k.ten, 'required maxlength="80"') + o('kl-sdt', 'Số điện thoại', k.sdt, 'type="tel" maxlength="20"') + o('kl-dia-chi', 'Địa chỉ', k.dia_chi, 'maxlength="250"'), 'Lưu')) return;
    S.kh = { don_vi: '', ...k, ten: $('kl-ten').value.trim(), sdt: $('kl-sdt').value.trim(), dia_chi: $('kl-dia-chi').value.trim() };
    if (!maDang()) S.khach_ma = 'KH-' + new Date().toISOString().slice(0, 19).replace(/\D/g, '') + '-' + Math.random().toString(16).slice(2, 6);
    document.dispatchEvent(new Event('yeu-cau-mo'));
  }
  await luuKhach();
  veDang();
  await taiDs(true);
  const b = $('yc-luu'), dat = (chu, bt) => { b.querySelector('span').textContent = chu; b.querySelector('.bt').outerHTML = bieuTuong(bt); };
  dat('Đã lưu', 'dau');
  setTimeout(dat, 2500, 'Lưu khách hàng', 'luu');
}
async function bamXoa(ma) {
  const x = DS.find(x => x.ma === ma), dang = ma === maDang();
  if (!x) return;
  const muc = [{ may: 'Yêu cầu khách gửi cùng ảnh, hóa đơn lưu trên máy này. Không lấy lại được.', tai_cho: 'Yêu cầu khách gửi lưu trong trình duyệt này. Không lấy lại được.', drive: 'Yêu cầu khách gửi trong Google Sheet và Google Drive. Ảnh và file nằm trong Thùng rác Drive thêm 30 ngày.' }[x.nguon],
    x.luc_luu && 'Phần tính toán và ảnh công trình đã lưu của khách này. Không lấy lại được.', dang && 'Khách này đang mở, nên các ô ở 7 tab sẽ về trống.'].filter(Boolean);
  if (!await hoi(`Xóa ${x.ten}?`, `<p>Những thứ bị xóa:</p><ul>${muc.map(m => `<li>${m}</li>`).join('')}</ul>`, 'Xóa khách hàng', 'xoa')) return;
  await NGUON[x.nguon].xoa(ma);
  const bo = new Set([(await KHO.layKhach(ma))?.S?.bo_anh, dang && S.bo_anh].filter(Boolean));
  await KHO.xoaKhach(ma);
  for (const b of bo) await KHO.xoaBoAnh(b);
  KHACH.delete(ma);
  try { const t = JSON.parse(localStorage.getItem(KHOA_TRUOC)); if (t && (t.yeu_cau?.ma || t.khach_ma) === ma) localStorage.removeItem(KHOA_TRUOC); } catch { /* hỏng thì bỏ */ }
  if (dang) { Object.assign(S, oTrong(), { kieu: MAC_DINH.kieu, tien: MAC_DINH.tien, kwh: MAC_DINH.kwh }); return napLai(); }
  if (MO?.ma === ma) { MO = null; $('yc-chi-tiet').innerHTML = ''; }
  DS = DS.filter(y => y.ma !== ma);
  veDs(); veDang();
}
async function khachMoi() {
  if (chuaLam()) { moTab('dien'); return document.querySelector('[data-s=tien]')?.focus(); }
  await catHienTai();
  Object.assign(S, oTrong(), { kieu: MAC_DINH.kieu, tien: MAC_DINH.tien, kwh: MAC_DINH.kwh });
  napLai();
}

/** Đưa yêu cầu của khách vào công cụ. Hóa đơn và file số đo được đọc sau khi trang nạp lại (napTep). */
async function moYeuCau(tho) {
  const y = lamSach(tho), lh = y.lien_he, ct = y.cong_trinh, d = y.dien, bg = DM.bieu_gia;
  const cu_don_vi = S.kh?.don_vi || '';
  const loaiTep = loai => [...y.anh_du_lieu, ...y.tep_du_lieu].filter(a => a.ten.includes(loai)).map(a => ({ ten: a.goc || a.ten, du_lieu: a.du_lieu }));
  const cho = { nap: Date.now(), hoa_don: loaiTep('hoa_don'), do_tho: loaiTep('do_tho') }, co = cho.hoa_don.length || cho.do_tho.length;
  let hong = false;
  try { await (co ? KHO.luuCho(cho) : KHO.xoaCho()); } catch { hong = !!co; }
  await catHienTai();
  Object.assign(S, {
    ...oTrong(), tc_loai: ct.loai === 'nha_o' ? 'dan_dung' : 'ci',
    kieu: d.tien ? 'tien' : 'kwh', tien: d.tien || 0, kwh: d.kwh || 0,
    ty_le_ngay: { ngay: 60, deu: 40, toi: 25 }[d.gio_dung] ?? 40,
    he: y.nhu_cau === 'luu_tru' ? 'hybrid' : 'luoi', pha: ct.loai === 'nha_o' ? '1' : '3',
    mai_loai: ct.loai_mai === 'be_tong' ? 'be_tong' : 'ton',
    kh: { ten: lh.ten, dia_chi: ct.dia_chi, sdt: lh.sdt, email: lh.email, don_vi: cu_don_vi },
    yeu_cau: { ma: y.ma, nhan_qua: lh.nhan_qua, toa_do: ct.toa_do, mai_ll: ct.mai_ll, mai_m2: ct.mai_m2, ghi_chu: y.ghi_chu, tu_may_chu: true, nguon: DS.find(x => x.ma === y.ma)?.nguon || 'tai_cho', nap: co ? cho.nap : null,
      da_nap: [(d.tien || d.kwh) && { ten: d.tien ? 'Tiền điện' : 'Điện năng', chu: d.tien ? tien(d.tien) + '/tháng' + (d.kwh ? `, khách ghi ${so(d.kwh)} kWh/tháng` : '') : so(d.kwh) + ' kWh/tháng' },
        cho.hoa_don.length && { loai: 'hoa_don', ten: 'Hóa đơn', chu: hong ? 'Trình duyệt không lưu tạm được. Hãy tải ảnh về rồi chọn ở ô hóa đơn.' : `Chờ đọc ${cho.hoa_don.length} file...`, xem: hong },
        cho.do_tho.length && { loai: 'do_tho', ten: 'File số đo', chu: hong ? 'Trình duyệt không lưu tạm được. Hãy tải file về rồi chọn ở ô dữ liệu đo thô.' : 'Chờ đọc...', xem: hong }].filter(Boolean) },
  });
  if (ct.toa_do) { S.toa_do = { ...ct.toa_do }; S.map_zoom = Math.max(18, ct.zoom || 19); S.mua = ct.toa_do.vi > 18 ? 'bac' : ct.toa_do.vi > 11.8 ? 'trung' : 'nam'; }
  if (ct.loai === 'nha_o') { S.loai = 'sinh_hoat'; S.bieu = bg.sinh_hoat?.[0] || S.bieu; }
  else if (ct.loai === 'cong_cong') { S.loai = 'mot_gia'; S.nhom = Object.keys(bg.mot_gia)[0]; S.cap = Object.keys(bg.mot_gia[S.nhom])[0]; }
  else { S.loai = 'ba_gia'; S.nhom = ct.loai === 'san_xuat' ? 'Sản xuất' : 'Kinh doanh, dịch vụ'; S.cap = Object.keys(bg.ba_gia[S.nhom] || {})[0] || S.cap; if (S.kieu === 'khung') S.kieu = 'tien'; }
  if (y.ma) await danhDau(y.ma, 'dang_lam').catch(() => {});
  napLai();
}

const tepTu = async a => new File([await (await fetch(a.du_lieu)).blob()], a.ten);

/** Sau khi trang nạp lại: đọc hóa đơn và file số đo khách gửi, rồi áp dụng vào tab 1 như khi nhân viên tự bấm.
 *  Số đo thô được ưu tiên nhất, rồi tới hóa đơn, rồi tới số khách tự khai. */
export async function napTep() {
  const yc = S.yeu_cau;
  if (!yc?.nap) return;
  const cho = await KHO.layCho().catch(() => null);
  const ghi = (loai, chu, xem = false) => { const x = yc.da_nap.find(x => x.loai === loai); if (x) Object.assign(x, { chu, xem }); luu(); veDang(); };
  const xong = () => { yc.nap = null; luu(); return KHO.xoaCho().catch(() => {}); };
  if (!cho || cho.nap !== yc.nap || (cho.lan || 0) >= 2) {            // đọc dở hai lần đều hỏng: thôi, để nhân viên tự chọn file
    for (const x of yc.da_nap) if (x.loai && !x.xem) ghi(x.loai, 'Chưa đọc được. Mở yêu cầu, tải file về rồi chọn ở ô bên dưới.', true);
    return xong();
  }
  await KHO.luuCho({ ...cho, lan: (cho.lan || 0) + 1 }).catch(() => {});
  await tinhNgay();
  const khai = KQ.r && !KQ.r.trong ? KQ.r.tong : 0;                       // kWh tương đương mức khách tự khai
  const lech = kwh => khai && Math.abs(kwh / khai - 1) > .3 ? ` ${kwh > 2 * khai ? `Gấp ${gon(Math.round(kwh / khai * 10) / 10)} lần` : `${kwh > khai ? 'Cao' : 'Thấp'} hơn ${so(Math.abs(kwh / khai - 1) * 100)}% so với`} mức khách tự khai (khoảng ${so(khai)} kWh/tháng), nên hỏi lại khách.` : '';
  if (cho.hoa_don.length) {
    ghi('hoa_don', `Đang đọc ${cho.hoa_don.length} file...`);
    try {
      const r = await docHoaDon(await Promise.all(cho.hoa_don.map(tepTu)));
      const dung = r.thang && !(r.can_xem && khai), ngoai = lech(r.kwh);
      if (dung) { dungKetQua(); await tinhNgay(); }
      ghi('hoa_don', !r.thang ? r.hong.length ? `Chưa đọc được. ${r.hong[0]} Bấm “Đưa vào tab 1” ở yêu cầu này để đọc lại.` : 'Không thấy điện năng trong ảnh. Hãy nhập tay hoặc xin ảnh rõ hơn.'
        : `${r.thang} tháng, trung bình ${so(r.kwh)} kWh/tháng.` + (r.can_xem ? dung ? ' Có số chưa khớp, hãy xem lại bảng bên dưới.' : ' Có số chưa khớp nên đang giữ mức khách khai. Sửa bảng bên dưới rồi bấm “Dùng số trung bình này”.' : '') + ngoai + (r.hong.length ? ` ${r.hong.length} file không đọc được.` : ''),
      !r.thang || r.can_xem || !!ngoai || r.hong.length > 0);
    } catch (l) { ghi('hoa_don', 'Không đọc được: ' + l.message, true); }
  }
  if (cho.do_tho.length) {
    ghi('do_tho', 'Đang đọc...');
    try {
      const r = await docTep(await tepTu(cho.do_tho[0])), kwh = r.ap_dung.kwh, ngoai = lech(kwh);
      if (!(kwh > 0)) throw new Error('không thấy điện năng trong file.');
      apDung();
      await tinhNgay();
      ghi('do_tho', `${r.mo_ta}, trung bình ${so(kwh)} kWh/tháng.` + ngoai + (r.canh_bao.length ? ' Có cảnh báo, hãy xem lại phần dữ liệu đo thô bên dưới.' : ''), !!ngoai || r.canh_bao.length > 0);
    } catch (l) { ghi('do_tho', 'Không đọc được: ' + l.message, true); }
  }
  await xong();
}

export async function danhDau(ma, trang_thai) {
  await nguonCua(ma).dau(ma, trang_thai);
  for (const x of [DS.find(x => x.ma === ma), KHACH.get(ma)]) if (x) x.trang_thai = trang_thai;
}

function veDang() {
  const yc = S.yeu_cau || {}, k = S.kh || {}, da_luu = KHACH.get(maDang())?.luc_luu;
  $('yc-dang').hidden = !maDang();
  $('da-ten').textContent = k.ten || 'Dự án chưa đặt tên';
  $('da-luu').textContent = da_luu ? `Lưu lúc ${ngay(da_luu)}` : 'Chưa lưu';
  if (maDang()) $('yc-dang').innerHTML = `<span>Đang khảo sát</span><b>${esc(k.ten)}</b><p>${[k.sdt, k.dia_chi, yc.ma && 'mã ' + yc.ma].filter(Boolean).map(esc).join(', ')}</p><p>${da_luu ? `Lưu lần cuối ${esc(ngay(da_luu))}.` : 'Chưa lưu.'}</p>${yc.mai_ll?.length ? '<p>Phần mái khách khoanh hiện bằng nét đứt màu hồng ở tab 3.</p>' : ''}${yc.ghi_chu ? `<p>Ghi chú của khách: “${esc(yc.ghi_chu)}”</p>` : ''}${yc.da_nap?.length ? `<ul aria-live="polite">${yc.da_nap.map(x => `<li${x.xem ? ' class="can-xem"' : ''}><span>${esc(x.ten)}</span><b>${esc(x.chu)}</b></li>`).join('')}</ul>` : ''}`;
  let truoc = null;
  try { truoc = JSON.parse(localStorage.getItem(KHOA_TRUOC)); } catch { /* hỏng thì bỏ */ }
  $('yc-truoc').hidden = !truoc;
  if (truoc) $('yc-truoc').firstElementChild.textContent = `Đã cất phần đang làm trước đó${truoc.kh?.ten ? `: ${truoc.kh.ten}` : ''}.`;
}

export function khoiTao() {
  $('yc-tai').onclick = () => taiDs();
  taiKhach().then(() => { veDang(); return taiDs(true); });
  $('yc-luu').onclick = () => bamLuu().catch(l => baoLoi('Chưa lưu được: ' + l.message));
  $('yc-khach-moi').onclick = () => khachMoi().catch(l => baoLoi(l.message));
  veNoi(); noiGoogle();
  // tự xem có yêu cầu mới khi đang mở tab 1, và ngay khi quay lại cửa sổ này
  const xem = () => { if (!document.hidden && $('trang-dien').classList.contains('mo-ra') && ($('yc-khoa-o').hidden || khoa())) taiDs(true); };
  let dem = 0;
  setInterval(() => { if (!NOI.daNoi() || ++dem % 4 === 0) xem(); }, 15000);      // qua Google thì mỗi phút một lần
  document.addEventListener('visibilitychange', xem);
  $('yc-moi').addEventListener('click', e => { if (e.target.dataset.nap) napMa(e.target.dataset.nap); });
  $('yc-lui').onclick = () => {                 // đổi chỗ phần đang làm với phần đã cất, nên bấm lần nữa là trở lại
    const truoc = localStorage.getItem(KHOA_TRUOC), nay = JSON.stringify(S);
    if (!truoc) return;
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, JSON.parse(truoc));
    localStorage.setItem(KHOA_TRUOC, nay);
    luu();
    location.reload();
  };
  $('yc-tim').addEventListener('input', veDs);
  $('yc-tt').addEventListener('click', e => { const b = e.target.closest('[data-loc]'); if (b) { LOC = b.dataset.loc; veDs(); } });
  $('yc-chep').onclick = async e => {
    const b = e.target;
    try { await navigator.clipboard.writeText(NOI.linkKhach().link); b.textContent = 'Đã sao chép'; } catch { b.textContent = 'Hãy bôi đen link để chép'; }
    setTimeout(() => { b.textContent = 'Sao chép link'; }, 2500);
  };
  $('yc-file').parentElement.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('yc-file').click(); } });
  $('yc-khoa').addEventListener('change', () => taiDs());
  $('yc-file').addEventListener('change', async e => {
    const ds = [...e.target.files], nhan = [];
    e.target.value = '';
    baoLoi('');
    for (const f of ds) try {
      let y;
      try { y = JSON.parse(await f.text()); } catch { throw new Error('không phải yêu cầu khảo sát.'); }
      y = { ...lamSach(y), luc: y.luc || new Date().toISOString(), trang_thai: 'moi' };
      y.ma = y.ma.replace(/[^\w-]/g, '') || 'F-' + Date.now() + '-' + nhan.length;
      if (!DS.some(x => x.ma === y.ma && x.nguon !== 'luu')) await KHO.luuTaiCho(y);      // giữ trong danh sách, lần sau không cần file nữa
      DA_BIET.tai_cho?.add(y.ma);
      nhan.push(y);
    } catch (l) { baoLoi(`${f.name}: ${l.message}`); }
    if (nhan.length) await taiDs(true);
    if (nhan.length === 1 && !KHACH.has(nhan[0].ma)) await moYeuCau(nhan[0]).catch(l => baoLoi(l.message));
  });
  $('yc-ds').addEventListener('click', async e => {
    const b = e.target.closest('[data-xem], [data-nap], [data-lai], [data-xoa]');
    if (!b) return;
    const { xem: x, nap, lai, xoa } = b.dataset;
    b.disabled = true;
    try {
      if (nap) await napMa(nap); else if (lai) await moLai(lai); else if (xoa) await bamXoa(xoa); else veChiTiet(lamSach(await layMot(x)));
    } catch (l) { baoLoi(l.message); } finally { b.disabled = false; }
  });
  $('yc-chi-tiet').addEventListener('click', async e => {
    if (e.target.id === 'yc-dong') { MO = null; $('yc-chi-tiet').innerHTML = ''; if (DS.length) veDs(); }
    const t = e.target.dataset.tt;
    if (t && MO?.ma) try { await danhDau(MO.ma, t); veChiTiet({ ...MO, trang_thai: t }); } catch (l) { baoLoi(l.message); }
    if (e.target.id === 'yc-mo' && MO) { e.target.disabled = true; moYeuCau(MO).catch(l => baoLoi(l.message)); }
  });
  veDang();
}

// ---------- Kết nối Google để tự nhận yêu cầu ----------
function veNoi() {
  const { link, mo_duoc } = NOI.linkKhach(), noi = NOI.daNoi();
  $('yc-link').textContent = link; $('yc-link').href = link;
  $('yc-noi').classList.toggle('duoc', noi && mo_duoc);
  $('yc-noi').innerHTML = !mo_duoc ? '<p>Link này chỉ mở được trên máy này. Hãy điền địa chỉ trang web công khai vào <b>link_cong_khai</b> trong web/js/cau-hinh.js.</p>'
    : noi ? '<p>Đã kết nối Google: khách điền xong là yêu cầu tự hiện trong danh sách dưới đây.</p><button class="nut nho-nut" id="yc-noi-nut">Đổi kết nối</button>'
      : TRINH_DUYET || !CONG_KHAI ? '<p><b>Khách mở được link này, nhưng yêu cầu chưa tự về đây.</b> Khách điền xong phải gửi file cho bạn qua Zalo, rồi bạn bấm “Mở file yêu cầu”. Kết nối Google một lần (khoảng 5 phút) để yêu cầu tự về.</p><button class="nut chinh nho-nut" id="yc-noi-nut">Kết nối Google</button>' : '';
  $('yc-noi').hidden = !$('yc-noi').innerHTML;
}
function noiGoogle() {
  const h = $('nn-hop'), loi = chu => { $('nn-loi').hidden = !chu; $('nn-loi').textContent = chu; };
  $('yc-noi').addEventListener('click', e => {
    if (e.target.id !== 'yc-noi-nut') return;
    const c = NOI.docCai();
    c.khoa_cho ||= c.khoa || NOI.taoKhoa();                  // khóa tạo một lần, đóng hộp rồi mở lại vẫn khớp với mã đã chép
    NOI.luuCai(c);
    $('nn-khoa').value = c.khoa_cho;
    $('nn-link').value = NOI.maNoi() ? NOI.diaChi(NOI.maNoi()) : '';
    $('nn-ngat').hidden = !NOI.daNoi();
    $('nn-chep-ghi').textContent = '';
    loi('');
    h.showModal();
  });
  $('nn-chep').onclick = async () => {
    try {
      await navigator.clipboard.writeText(await NOI.maScript(NOI.docCai().khoa_cho, $('nn-email').value.trim()));
      $('nn-khoa').value = NOI.docCai().khoa_cho;
      $('nn-chep-ghi').textContent = 'Đã chép. Sang bước 2.';
    } catch (l) { loi('Chưa chép được: ' + l.message); }
  };
  $('nn-xong').onclick = async e => {
    const b = e.target, ma = NOI.maTuLink($('nn-link').value), khoa = $('nn-khoa').value.trim();
    if (!ma) return loi('Link chưa đúng. Link cần có dạng https://script.google.com/macros/s/.../exec (không phải /dev, không phải link trang soạn mã).');
    b.disabled = true; b.textContent = 'Đang kiểm tra...'; loi('');
    try {
      await NOI.goiScript('ds', {}, ma, khoa);
      NOI.luuCai({ ma, khoa, khoa_cho: khoa });
      delete DA_BIET.drive;
      h.close(); veNoi(); taiDs();
    } catch (l) { loi(l.message); } finally { b.disabled = false; b.textContent = 'Kiểm tra và lưu'; }
  };
  $('nn-ngat').onclick = () => {
    NOI.luuCai({ khoa_cho: NOI.docCai().khoa });              // yêu cầu trong Drive vẫn còn nguyên
    DS = DS.filter(x => x.nguon !== 'drive');
    h.close(); veNoi(); veDs(); taiDs(true);
  };
}
