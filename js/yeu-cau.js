// Tab 1: yêu cầu khảo sát khách tự gửi từ trang khao-sat.html.
// Bản máy chủ: xem danh sách lưu trên máy chủ. Bản trang tĩnh: mở file .json (từ Google Drive, email) do Apps Script lưu.
import { $, S, DM, esc, so, tien, canhBao, baoLoi, luu, TRINH_DUYET } from './chung.js';

let DS = [], MO = null;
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

async function taiDs() {
  try {
    DS = (await layApi('ds')).ds;
    baoLoi('');
  } catch (e) { baoLoi(e.message); return; }
  const moi = DS.filter(x => x.trang_thai === 'moi').length;
  $('yc-dem').textContent = DS.length ? `(${DS.length} yêu cầu, ${moi} mới)` : '';
  $('yc-ds').innerHTML = DS.length ? `<div class="cuon"><table class="bang"><tr><th>Ngày gửi</th><th>Khách</th><th>Địa chỉ</th><th class="so">Tiền điện</th><th>Trạng thái</th><th></th></tr>${DS.map(x =>
    `<tr><td>${esc(ngay(x.luc))}</td><td>${esc(x.ten)}<br><span class="ghi-chu">${esc(x.sdt)} · ${esc(x.loai)}</span></td><td>${esc(x.dia_chi)}</td><td class="so">${x.tien ? esc(tien(x.tien)) : x.kwh ? esc(so(x.kwh) + ' kWh') : ''}</td><td><span class="nhan-tt ${esc(x.trang_thai)}">${esc(TT[x.trang_thai] || x.trang_thai)}</span></td><td><button class="nut nho-nut" data-xem="${esc(x.ma)}">Xem</button></td></tr>`).join('')}</table></div>`
    : '<p class="ghi-chu">Chưa có yêu cầu nào.</p>';
}

function veChiTiet(y) {
  MO = y;
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien;
  const hang = [['Khách', `${lh.ten} · ${lh.sdt}${lh.email ? ' · ' + lh.email : ''}`], ['Muốn nhận báo cáo qua', { zalo: 'Zalo', email: 'Email', goi: 'Gọi điện' }[lh.nhan_qua] || ''], ['Công trình', `${LOAI[ct.loai] || ''}, ${ct.dia_chi}`],
    ['Vị trí', ct.toa_do ? `${ct.toa_do.vi.toFixed(6)}, ${ct.toa_do.kinh.toFixed(6)}${ct.mai_ll?.length ? `, có khoanh mái khoảng ${so(ct.mai_m2)} m²` : ''}` : 'Chưa đánh dấu'],
    ['Tiền điện', d.tien ? tien(d.tien) + '/tháng' : so(d.kwh) + ' kWh/tháng'], ['Dùng điện', GIO[d.gio_dung] || ''], ['Mái', MAI[ct.loai_mai] || ''], ['Nhu cầu', NHU_CAU[y.nhu_cau] || ''], y.ghi_chu && ['Ghi chú', y.ghi_chu]].filter(Boolean);
  $('yc-chi-tiet').innerHTML = `<h3>Yêu cầu ${esc(y.ma || '')}${y.luc ? ', gửi ' + esc(ngay(y.luc)) : ''}</h3>
    <div class="cuon"><table class="bang">${hang.map(([a, b]) => `<tr><td style="width:30%">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table></div>
    ${y.anh_du_lieu?.length ? `<div class="yc-anh">${y.anh_du_lieu.map(a => `<a href="${esc(a.du_lieu)}" download="${esc((y.ma || 'yeu-cau') + '_' + a.ten)}" title="Tải ảnh ${esc(a.ten)}"><img src="${esc(a.du_lieu)}" alt="${a.ten.includes('hoa_don') ? 'Ảnh hóa đơn' : 'Ảnh mái'}"></a>`).join('')}</div><p class="ghi-chu">Bấm ảnh để tải về. Ảnh hóa đơn có thể đọc ở ô hóa đơn bên dưới.</p>` : ''}
    ${canhBao(['Mở yêu cầu sẽ thay dữ liệu đang làm trong công cụ (tiền điện, vị trí, mái, kết quả HOMER) bằng dữ liệu của khách này.'])}
    <div class="hang-nut"><button class="nut chinh" id="yc-mo">Dùng yêu cầu này để khảo sát</button><button class="nut" id="yc-dong">Đóng</button></div>`;
  $('yc-chi-tiet').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Nạp yêu cầu của khách vào trạng thái công cụ. */
async function moYeuCau(y, tuMayChu) {
  const lh = y.lien_he, ct = y.cong_trinh, d = y.dien, bg = DM.bieu_gia;
  const cu_don_vi = S.kh?.don_vi || '';
  Object.assign(S, {
    ds_mai: [], mai_tay: [], hd_thang: [], so_tam: null, tho: null, nguon_tai: 'hoa_don', inv_tay: false, bess_tay: false, bt: null, khao_sat: {}, tc_loai: ct.loai === 'nha_o' ? 'dan_dung' : 'ci', tc_sua: {}, tc_xn: {},
    homer: { ...(S.homer || {}), gio: null, toi_uu: null, chon: 0, da_doc: {}, kwp_tay: null, xuat_luc: 0 },
    hm: Object.fromEntries(['lai', 'lp', 'vd'].filter(k => S.hm?.[k] != null).map(k => [k, S.hm[k]])),      // chi phí HOMER nhập tay là của khách trước
    kieu: d.tien ? 'tien' : 'kwh', tien: d.tien || S.tien, kwh: d.kwh || S.kwh,
    ty_le_ngay: { ngay: 60, deu: 40, toi: 25 }[d.gio_dung] ?? 40,
    he: y.nhu_cau === 'luu_tru' ? 'hybrid' : 'luoi',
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
  if (yc) $('yc-dang').innerHTML = `<p>Đang khảo sát cho <b>${esc(k.ten)}</b> (${esc(k.sdt)})${yc.ma ? `, mã ${esc(yc.ma)}` : ''}. ${yc.mai_ll?.length ? 'Phần mái khách khoanh hiện bằng nét đứt màu hồng ở tab 4.' : ''}${yc.ghi_chu ? ` Ghi chú của khách: "${esc(yc.ghi_chu)}"` : ''}</p>`;
}

export function khoiTao() {
  $('yc-tai').hidden = TRINH_DUYET;             // bản trang tĩnh không có máy chủ để lưu yêu cầu
  $('yc-tai').onclick = taiDs;
  $('yc-khoa').addEventListener('change', taiDs);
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
  $('yc-chi-tiet').addEventListener('click', e => {
    if (e.target.id === 'yc-dong') { MO = null; $('yc-chi-tiet').innerHTML = ''; }
    if (e.target.id === 'yc-mo' && MO) moYeuCau(MO, !MO.tu_file);
  });
  const lien = new URL('khao-sat.html', location.href).href;
  $('yc-link').textContent = lien;
  $('yc-link').href = lien;
  veDang();
}
