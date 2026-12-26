// Tab 1: yêu cầu khảo sát khách tự gửi từ trang khao-sat.html.
// Bản máy chủ: xem danh sách lưu trên máy chủ. Bản trang tĩnh: mở file .json (từ Google Drive, email) do Apps Script lưu.
import { $, S, DM, esc, so, tien, canhBao, baoLoi, luu, TRINH_DUYET } from './chung.js';
import { CAU_HINH } from './cau-hinh.js';

let DS = [], MO = null, LOC = '';
const LOAI = { nha_o: 'Nhà ở', kinh_doanh: 'Kinh doanh, cửa hàng', san_xuat: 'Nhà xưởng sản xuất', cong_cong: 'Trường học, bệnh viện, cơ quan' };
const MAI = { ton: 'Mái tôn', be_tong: 'Mái bê tông', ngoi: 'Mái ngói', khac: 'Khác' };
const NHU_CAU = { luoi: 'Giảm tiền điện', luu_tru: 'Có điện khi mất điện (pin lưu trữ)', chua_ro: 'Chưa rõ, cần tư vấn' };
const GIO = { ngay: 'Ban ngày nhiều', deu: 'Đều cả ngày', toi: 'Buổi tối nhiều' };
const TT = { moi: 'Mới', dang_lam: 'Đang làm', da_gui: 'Đã gửi báo cáo' };
const ngay = s => s ? new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '';

async function layApi(duong, than) {
  const dau = { 'X-Khoa': encodeURIComponent($('yc-khoa').value || sessionStorage.getItem('khoa-quan-tri') || '') };
  if (than) dau['Content-Type'] = 'application/json';
  const r = await fetch('api/khao-sat/' + duong, than ? { method: 'POST', headers: dau, body: JSON.stringify(than) } : { headers: dau });
  const k = await r.json().catch(() => ({}));
  if (r.status === 401) { $('yc-khoa-o').hidden = false; throw new Error(k.loi || 'Cần khóa quản trị.'); }
  if (!r.ok) throw new Error(k.loi || 'Không tải được yêu cầu khảo sát.');
  if ($('yc-khoa').value) sessionStorage.setItem('khoa-quan-tri', $('yc-khoa').value);
  return k;
}

async function taiDs(im) {
  try {
    DS = (await layApi('ds')).ds;
    baoLoi('');
  } catch (e) { if (im !== true) baoLoi(e.message); return; }
  veDs();
}

const nhanTt = t => `<span class="nhan-tt ${esc(t)}">${esc(TT[t] || t)}</span>`;
const khongDau = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

function veDs() {
  const tim = khongDau($('yc-tim').value.trim());
  const hop = DS.filter(x => (!LOC || x.trang_thai === LOC) && (!tim || khongDau([x.ten, x.sdt, x.dia_chi, x.ma].join(' ')).includes(tim)));
  $('yc-loc').hidden = !DS.length;
  $('yc-tt').innerHTML = [['', 'Tất cả'], ...Object.entries(TT)].map(([k, t]) => `<button data-loc="${k}" aria-pressed="${LOC === k}">${t} <b>${k ? DS.filter(x => x.trang_thai === k).length : DS.length}</b></button>`).join('');
  $('yc-ds').innerHTML = !DS.length ? '<div class="yc-trong"><b>Chưa có yêu cầu nào</b><p>Gửi link biểu mẫu ở trên cho khách. Yêu cầu mới sẽ hiện tại đây.</p></div>'
    : !hop.length ? '<div class="yc-trong"><b>Không có yêu cầu phù hợp</b><p>Đổi trạng thái hoặc từ khóa tìm kiếm.</p></div>'
      : `<div class="cuon"><table class="yc-bang"><thead><tr><th>Khách hàng</th><th>Công trình</th><th class="so">Tiền điện mỗi tháng</th><th>Ngày gửi</th><th>Trạng thái</th><th></th></tr></thead><tbody>${hop.map(x =>
        `<tr${MO?.ma === x.ma ? ' class="mo"' : ''}><td><b>${esc(x.ten)}</b><small>${esc(x.sdt)}</small></td><td>${esc(x.loai)}<small>${esc(x.dia_chi)}</small></td><td class="so">${x.tien ? esc(tien(x.tien)) : x.kwh ? esc(so(x.kwh) + ' kWh') : ''}</td><td>${esc(ngay(x.luc))}</td><td>${nhanTt(x.trang_thai)}</td><td><button class="nut nho-nut" data-xem="${esc(x.ma)}">Xem</button></td></tr>`).join('')}</tbody></table></div>`;
}

function veChiTiet(y) {
  MO = y;
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien || {}, goi = String(lh.sdt || '').replace(/[^\d+]/g, '');
  const khoi = (ten, ds) => `<section><h4>${ten}</h4><dl>${ds.filter(x => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></section>`;
  $('yc-chi-tiet').innerHTML = `<div class="yc-ho-so">
    <div class="yc-ho-so-dau"><div><h3>${esc(lh.ten)}</h3><p class="ghi-chu">${[y.ma && 'Mã ' + esc(y.ma), y.luc && 'gửi ' + esc(ngay(y.luc))].filter(Boolean).join(', ')}</p></div><button class="dong-hop" id="yc-dong" aria-label="Đóng yêu cầu">×</button></div>
    ${y.tu_file ? '' : `<div class="yc-tt" role="group" aria-label="Đổi trạng thái">${Object.entries(TT).map(([k, t]) => `<button data-tt="${k}" aria-pressed="${(y.trang_thai || 'moi') === k}">${t}</button>`).join('')}</div>`}
    <div class="yc-khoi">
      ${khoi('Liên hệ', [['Điện thoại', goi && `<a href="tel:${esc(goi)}">${esc(lh.sdt)}</a>`], ['Email', esc(lh.email)], ['Nhận báo cáo qua', { zalo: 'Zalo', email: 'Email', goi: 'Gọi điện' }[lh.nhan_qua]]])}
      ${khoi('Công trình', [['Loại', LOAI[ct.loai]], ['Địa chỉ', esc(ct.dia_chi)], ['Loại mái', MAI[ct.loai_mai]], ['Mái khách khoanh', ct.mai_ll?.length && `khoảng ${so(ct.mai_m2)} m²`], ['Tọa độ', ct.toa_do ? `${Number(ct.toa_do.vi).toFixed(6)}, ${Number(ct.toa_do.kinh).toFixed(6)}` : 'Chưa đánh dấu']])}
      ${khoi('Điện năng', [['Tiền điện', d.tien && `${tien(d.tien)}/tháng`], ['Điện tiêu thụ', d.kwh && `${so(d.kwh)} kWh/tháng`], ['Giờ dùng điện', GIO[d.gio_dung]]])}
      ${khoi('Nhu cầu', [['Mục đích', NHU_CAU[y.nhu_cau]], ['Ghi chú', esc(y.ghi_chu)]])}
    </div>
    ${y.anh_du_lieu?.length ? `<h4>Ảnh khách gửi</h4><div class="yc-anh">${y.anh_du_lieu.map(a => { const t = a.ten.includes('hoa_don') ? 'Hóa đơn' : 'Mái nhà'; return `<a href="${esc(a.du_lieu)}" download="${esc((y.ma || 'yeu-cau') + '_' + a.ten)}"><img src="${esc(a.du_lieu)}" alt="Ảnh ${t.toLowerCase()}"><span>${t}, tải về</span></a>`; }).join('')}</div>` : ''}
    <div class="yc-chan"><p>Dữ liệu đang làm trong công cụ sẽ được thay bằng dữ liệu của khách này.</p><button class="nut chinh" id="yc-mo">Bắt đầu khảo sát</button></div>
  </div>`;
  if (DS.length) veDs();
  $('yc-chi-tiet').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** Nạp yêu cầu của khách vào trạng thái công cụ. */
async function moYeuCau(y, tuMayChu) {
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien, bg = DM.bieu_gia;
  const cu_don_vi = S.kh?.don_vi || '';
  Object.assign(S, {
    ds_mai: [], mai_tay: [], hd_thang: [], so_tam: null, tho: null, nguon_tai: 'hoa_don', hd_doc: [], hd_uu: 'hd', doi_chieu: null, hieu_chinh: 'khong', inv_tay: false, bess_tay: false, bt: null, bt_L: 0, bt_lech: false, khao_sat: {}, tc_loai: ct.loai === 'nha_o' ? 'dan_dung' : 'ci', tc_sua: {}, tc_xn: {},
    homer: { ...(S.homer || {}), gio: null, toi_uu: null, chon: 0, da_doc: {}, kwp_tay: null, xuat_luc: 0, inv_truoc: null },
    hm: Object.fromEntries(['lai', 'lp', 'vd'].filter(k => S.hm?.[k] != null).map(k => [k, S.hm[k]])),      // chi phí HOMER nhập tay là của khách trước
    kieu: d.tien ? 'tien' : 'kwh', tien: d.tien || S.tien, kwh: d.kwh || S.kwh,
    ty_le_ngay: { ngay: 60, deu: 40, toi: 25 }[d.gio_dung] ?? 40,
    he: y.nhu_cau === 'luu_tru' ? 'hybrid' : 'luoi', pha: ct.loai === 'nha_o' ? '1' : '3',
    mai_loai: ct.loai_mai === 'be_tong' ? 'be_tong' : 'ton',
    kh: { ten: lh.ten, dia_chi: ct.dia_chi, sdt: lh.sdt, email: lh.email, don_vi: cu_don_vi },
    yeu_cau: { ma: y.ma, nhan_qua: lh.nhan_qua, toa_do: ct.toa_do, mai_ll: ct.mai_ll, mai_m2: ct.mai_m2, ghi_chu: y.ghi_chu, tu_may_chu: tuMayChu },
  });
  if (ct.toa_do) { S.toa_do = { ...ct.toa_do }; S.map_zoom = Math.max(18, ct.zoom || 19); S.mua = ct.toa_do.vi > 18 ? 'bac' : ct.toa_do.vi > 11.8 ? 'trung' : 'nam'; }
  if (ct.loai === 'nha_o') { S.loai = 'sinh_hoat'; S.bieu = bg.sinh_hoat?.[0] || S.bieu; }
  else if (ct.loai === 'cong_cong') { S.loai = 'mot_gia'; S.nhom = Object.keys(bg.mot_gia)[0]; S.cap = Object.keys(bg.mot_gia[S.nhom])[0]; }
  else { S.loai = 'ba_gia'; S.nhom = ct.loai === 'san_xuat' ? 'Sản xuất' : 'Kinh doanh, dịch vụ'; S.cap = Object.keys(bg.ba_gia[S.nhom] || {})[0] || S.cap; if (S.kieu === 'khung') S.kieu = 'tien'; }
  luu();
  if (tuMayChu && y.ma) await danhDau(y.ma, 'dang_lam').catch(() => {});
  location.hash = 'dien';
  location.reload();                          // nạp lại trang để mọi tab vẽ lại theo khách mới
}

export async function danhDau(ma, trang_thai) {
  await layApi('trang-thai', { ma, trang_thai });
  const x = DS.find(x => x.ma === ma);
  if (x) x.trang_thai = trang_thai;
}

function veDang() {
  const yc = S.yeu_cau, k = S.kh || {};
  $('yc-dang').hidden = !yc;
  if (yc) $('yc-dang').innerHTML = `<span>Đang khảo sát</span><b>${esc(k.ten)}</b><p>${[k.sdt, k.dia_chi, yc.ma && 'mã ' + yc.ma].filter(Boolean).map(esc).join(' · ')}</p>${yc.mai_ll?.length ? '<p>Phần mái khách khoanh hiện bằng nét đứt màu hồng ở tab 4.</p>' : ''}${yc.ghi_chu ? `<p>Ghi chú của khách: “${esc(yc.ghi_chu)}”</p>` : ''}`;
}

export function khoiTao() {
  $('yc-tai').hidden = TRINH_DUYET;             // bản trang tĩnh không có máy chủ để lưu yêu cầu
  $('yc-tai').onclick = () => taiDs();
  if (!TRINH_DUYET) taiDs(true);
  else {
    $('yc-ds').innerHTML = '<div class="yc-trong"><b>Chưa mở yêu cầu nào</b><p>Bản web này không lưu yêu cầu trên máy chủ. Bấm “Mở file yêu cầu” và chọn file yeu-cau.json trong Google Drive hoặc email.</p></div>';
    if (!CAU_HINH.noi_nhan) $('yc-bao').innerHTML = canhBao(['Biểu mẫu trên bản web này chưa có nơi nhận nên khách chưa gửi được. Cài Google Apps Script theo README rồi dán link vào js/cau-hinh.js.']);
  }
  $('yc-tim').addEventListener('input', veDs);
  $('yc-tt').addEventListener('click', e => { const b = e.target.closest('[data-loc]'); if (b) { LOC = b.dataset.loc; veDs(); } });
  $('yc-chep').onclick = async e => {
    const b = e.target;
    try { await navigator.clipboard.writeText($('yc-link').href); b.textContent = 'Đã sao chép'; } catch { b.textContent = 'Hãy bôi đen link để chép'; }
    setTimeout(() => { b.textContent = 'Sao chép link'; }, 2500);
  };
  $('yc-file').parentElement.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('yc-file').click(); } });
  $('yc-khoa').addEventListener('change', () => taiDs());
  $('yc-file').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const y = JSON.parse(await f.text());
      if (!y?.lien_he?.ten || !y?.cong_trinh) throw new Error('File không phải yêu cầu khảo sát.');
      veChiTiet({ ...y, tu_file: true });
    } catch (l) { baoLoi(l.message); }
  });
  $('yc-ds').addEventListener('click', async e => {
    const b = e.target.closest('[data-xem]');
    if (!b) return;
    try { veChiTiet(await layApi('mot?ma=' + encodeURIComponent(b.dataset.xem))); } catch (l) { baoLoi(l.message); }
  });
  $('yc-chi-tiet').addEventListener('click', async e => {
    if (e.target.id === 'yc-dong') { MO = null; $('yc-chi-tiet').innerHTML = ''; if (DS.length) veDs(); }
    const t = e.target.dataset.tt;
    if (t && MO?.ma) try { await danhDau(MO.ma, t); veChiTiet({ ...MO, trang_thai: t }); } catch (l) { baoLoi(l.message); }
    if (e.target.id === 'yc-mo' && MO) moYeuCau(MO, !MO.tu_file);
  });
  const lien = new URL('khao-sat.html', location.href).href;
  $('yc-link').textContent = lien;
  $('yc-link').href = lien;
  veDang();
}
