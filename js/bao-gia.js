// Tab 3: chọn inverter, pin lưu trữ, vật tư và lập bảng báo giá
import { $, S, DM, KQ, esc, so, gon, tien, ds, tim, gia, tamPin, tamMoiDay, tuyChon, canhBao, taiExcel, doi, luu, khiCoKetQua } from './chung.js';
import { bangTietKiem, theTien } from './cong-suat.js';

export const dsInv = () => ds('inverter').filter(v => v.he === S.he && v.pha === Number(S.pha)).sort((a, b) => a.kw - b.kw);
export const invDangChon = () => S.inv.map(x => ({ ...x, v: tim('inverter', x.ma) })).filter(x => x.v);
export let BAO_GIA = { hang: [], tong: 0 };

/** Một model, ít bộ nhất, nhỏ nhất mà tỷ lệ dàn pin/inverter không vượt 1,3. */
function chonInverter(kwp) {
  const L = dsInv(), can = kwp / 1.3;
  if (!L.length) return [];
  const v = L.find(x => x.kw >= can - 1e-9);
  if (v) return [{ ma: v.ma, sl: 1 }];
  const to = L.at(-1), n = Math.ceil(can / to.kw), vua = L.find(x => x.kw * n >= can) || to;
  return [{ ma: vua.ma, sl: n }];
}

// Dòng điện liên tục cho phép gần đúng của dây đồng đi trong ống, A
const DAY_AC = [['AC_6', 40], ['AC_8', 48], ['AC_10', 57], ['AC_16', 76]];
function dayAC() {
  const kw = invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), dong = kw * 1000 / (S.pha === '1' ? 230 : 400 * Math.sqrt(3)), can = dong * 1.25;
  return { dong, can, ma: (DAY_AC.find(d => d[1] >= can) || ['AC_LON'])[0] };
}
function tuDien(kwp) {
  const h = `CABINET_${S.he === 'hybrid' ? 'HYBRID' : 'GRID'}_${S.pha}_`;
  return h + (kwp <= 10 ? 10 : kwp <= 20 ? 20 : kwp <= 30 || S.pha === '1' ? 30 : 50);
}

function lapBang(r) {
  const p = tamPin(), T = DM.thiet_bi, kwp = r.kwp, h = [];
  const them = (ma, ten, sl, dv, g) => h.push({ ma, ten, sl, dv, gia: gia(ma, g || 0) });
  them(p.ma, 'Tấm pin ' + p.ten, r.tam, 'tấm', p.gia);
  invDangChon().forEach(x => them(x.v.ma, 'Inverter ' + x.v.ten, x.sl, 'bộ', x.v.gia));
  const b = tim('bess', S.bess);
  if (S.he === 'hybrid' && b) them(b.ma, 'Pin lưu trữ ' + b.ten, S.bess_sl, 'bộ', b.gia);
  const tu = tim2(T.tu_dien, S.tu || tuDien(kwp));
  them(tu.ma, tu.ten, 1, 'bộ', tu.gia);
  const vt = (ma, sl, dv) => { const v = tim2(T.vat_tu, ma); them(ma, v.ten.replace(/ \((kWp|bộ)\)$/, ''), sl, dv, v.gia); };
  vt(S.mai_loai === 'ton' ? 'KHUNG_TON' : 'KHUNG_BT', kwp, 'kWp');
  them('DC_4', 'Dây DC 4 mm²', S.dc_m, 'm', tim2(T.day, 'DC_4').gia);
  const ac = S.day_ac || dayAC().ma, d = tim2(T.day, ac);
  them(ac, d ? d.ten.replace(/(\d+)\.0mm/, '$1 mm²') : 'Dây AC trên 16 mm²', S.ac_m, 'm', d?.gia);
  vt('PHU', kwp, 'kWp'); vt('TIEP_DIA', 1, 'bộ'); vt(S.ban_kinh, kwp, 'kWp');
  T.phu_kien.filter(x => S.phu_kien[x.ma]).forEach(x => them(x.ma, x.ten, S.phu_kien[x.ma], 'bộ', x.gia));
  h.forEach(x => { x.tien = x.sl * x.gia; });
  BAO_GIA = { hang: h, tong: h.reduce((a, x) => a + x.tien, 0) };
}
const tim2 = (L, ma) => L.find(x => x.ma === ma);

function veInverter(r) {
  const L = dsInv();
  $('bg-inv').innerHTML = S.inv.map((x, i) => {
    const v = tim('inverter', x.ma);
    return `<div class="dong"><label class="rong">Model<select data-i="${i}" data-k="ma">${tuyChon(L.map(a => [a.ma, a.ten]), x.ma)}</select></label><label>Số bộ<input type="number" min="1" max="1000" data-i="${i}" data-k="sl" value="${x.sl}"></label>${S.inv.length > 1 ? `<button class="nut" data-xoa="${i}">Bỏ</button>` : ''}</div>`
      + (v ? `<p class="ghi-chu">${gon(v.kw)} kW · ${v.mppt} MPPT × ${v.day} dây · tối đa ${tamMoiDay(v)} tấm/dây${v.vdc ? '' : ' (ước tính theo danh mục)'}</p>${v.thong_so ? `<details><summary>Thông số kỹ thuật</summary><pre class="thong-so">${esc(v.thong_so)}</pre></details>` : ''}${S.rieng.inverter.some(a => a.ma === v.ma) ? `<button class="nut" data-xoa-model="${v.ma}">Xóa model này</button>` : ''}` : '');
  }).join('');
  $('bg-inv-them').disabled = S.inv.length >= 5;
  $('bg-inv-tu-dong').disabled = !S.inv_tay;
  const kw = invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), t = r.kwp / kw;
  $('bg-inv-ghi').innerHTML = !kw ? canhBao(['Chưa có inverter phù hợp. Hãy thêm model từ datasheet.'])
    : t > 1.3 ? canhBao([`Dàn pin ${so(r.kwp, 1)} kWp gấp ${so(t, 2)} lần inverter ${so(kw, 1)} kW, vượt mức thường dùng 1,3 lần. Nên tăng công suất inverter hoặc giảm số tấm.`])
    : t < .8 ? canhBao([`Inverter ${so(kw, 1)} kW lớn hơn nhiều so với dàn pin ${so(r.kwp, 1)} kWp. Có thể chọn loại nhỏ hơn để tiết kiệm chi phí.`])
    : canhBao([`Tỷ lệ dàn pin/inverter là ${so(t, 2)}, hợp lý.`], 'la');
}

function ve(r) {
  if (r.trong) { $('bg-kwp').textContent = 'Nhập dữ liệu ở tab 1 trước'; $('bg-bang').innerHTML = $('bg-tk-bang').innerHTML = $('bg-tien').innerHTML = ''; $('bg-tong').textContent = ''; BAO_GIA = { hang: [], tong: 0 }; return; }
  const p = tamPin();
  $('bg-kwp').textContent = `${so(r.kwp, 2)} kWp (${so(r.tam)} tấm ${gon(p.w)} Wp, ${S.he === 'hybrid' ? 'Hybrid' : 'Hòa lưới'})`;
  const L = dsInv();
  if (!S.inv_tay || !S.inv.length || S.inv.some(x => !L.some(v => v.ma === x.ma))) { S.inv = chonInverter(r.kwp); S.inv_tay = false; }
  if (!$('bg-inv').contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') veInverter(r);
  // pin lưu trữ
  const b = tim('bess', S.bess);
  $('bg-bess').innerHTML = tuyChon(ds('bess').map(x => [x.ma, x.ten]), S.bess);
  if (document.activeElement !== $('bg-bess-sl')) $('bg-bess-sl').value = S.bess_sl;
  $('bg-bess-ts').textContent = b?.thong_so || '';
  $('bg-bess-ghi').textContent = b ? `${S.bess_sl} bộ cho ${so(r.pin_dung, 1)} kWh dùng được (độ xả sâu ${b.dod || 90}%). Mức đề xuất là ${so(r.pin_goi_y, 1)} kWh. Hãy hỏi nhà cung cấp về khả năng tương thích giữa pin và inverter.` : '';
  $('bg-bess-tu-dong').disabled = !S.bess_tay;
  $('bg-bess-xoa').hidden = !S.rieng.bess.some(x => x.ma === S.bess);
  // vật tư
  const tu = tuDien(r.kwp), ac = dayAC();
  $('bg-tu').innerHTML = tuyChon([['', 'Tự chọn theo công suất: ' + tim2(DM.thiet_bi.tu_dien, tu).ten], ...DM.thiet_bi.tu_dien.map(x => [x.ma, x.ten])], S.tu);
  const tenAC = ma => ma === 'AC_LON' ? 'Dây AC trên 16 mm²' : tim2(DM.thiet_bi.day, ma).ten.replace(/(\d+)\.0mm/, '$1 mm²');
  $('bg-ac').innerHTML = tuyChon([['', 'Tự chọn: ' + tenAC(ac.ma)], ...DAY_AC.map(d => [d[0], tenAC(d[0])]), ['AC_LON', tenAC('AC_LON')]], S.day_ac);
  $('bg-ac-ghi').textContent = `Dòng AC tổng khoảng ${so(ac.dong)} A, nhân 1,25 an toàn thành ${so(ac.can)} A. Đây là chọn sơ bộ, cần kỹ sư điện tính lại theo chiều dài và cách đi dây.`
    + ((S.day_ac || ac.ma) === 'AC_LON' ? ' Danh mục không có giá dây trên 16 mm², hãy nhập đơn giá trong bảng.' : '') + (!S.tu && r.kwp > (S.pha === '1' ? 30 : 50) ? ' Công suất vượt tủ điện lớn nhất trong danh mục, cần thiết kế tủ riêng và sửa đơn giá.' : '');
  lapBang(r);
  if (!$('bg-bang').contains(document.activeElement)) veBang();
  $('bg-tk-bang').innerHTML = bangTietKiem(r, r.chinh_thuc);
  veTong(r);
}
function veBang() {
  $('bg-bang').innerHTML = '<tr><th>Hạng mục</th><th class="so">Số lượng</th><th class="so">Đơn giá (đ)</th><th class="so">Thành tiền (đ)</th></tr>' + BAO_GIA.hang.map(h =>
    `<tr><td>${esc(h.ten)}</td><td class="so">${gon(h.sl)} ${h.dv}</td><td class="so"><input inputmode="numeric" data-ma="${esc(h.ma)}" value="${so(h.gia)}" aria-label="Đơn giá ${esc(h.ten)}"></td><td class="so">${so(h.tien)}</td></tr>`).join('');
}
/** Cảnh báo khi còn hạng mục chưa có đơn giá, vì tổng sẽ thấp hơn thực tế. */
export const thieuGia = () => { const t = BAO_GIA.hang.filter(h => h.sl > 0 && !h.gia).map(h => h.ten); return t.length ? `Tổng chưa gồm hạng mục chưa có đơn giá: ${t.join(', ')}.` : ''; };
export const hoanVon = c => { const n = (c.tiet_kiem + c.ban) * 12; return n > 0 ? BAO_GIA.tong / n : null; };
function veTong(r) {
  $('bg-tong').textContent = tien(BAO_GIA.tong);
  $('bg-thieu').textContent = thieuGia();
  const hv = hoanVon(r.chinh_thuc);
  $('bg-tien').innerHTML = theTien(r.chinh_thuc) + `<div><span>Hoàn vốn giản đơn</span><b>${hv ? so(hv, 1) + ' năm' : 'Không hoàn vốn'}</b></div>`;
}

export function khoiTao() {
  S.bess = tim('bess', S.bess)?.ma || DM.thiet_bi.bess[0].ma;
  khiCoKetQua(ve);
  const suaInv = e => {
    const { i, k } = e.target.dataset;
    if (i == null) return;
    if (k === 'sl') { const n = Math.floor(Number(e.target.value)); if (!(n >= 1)) return; S.inv[i].sl = n; } else S.inv[i].ma = e.target.value;
    S.inv_tay = true;
    doi();
  };
  $('bg-inv').addEventListener('input', suaInv);
  $('bg-inv').addEventListener('focusout', () => setTimeout(() => KQ.r && !KQ.r.trong && !$('bg-inv').contains(document.activeElement) && veInverter(KQ.r)));
  $('bg-inv').addEventListener('click', e => {
    const d = e.target.dataset;
    if (d.xoa != null) { S.inv.splice(d.xoa, 1); S.inv_tay = true; doi(); }
    if (d.xoaModel) { S.rieng.inverter = S.rieng.inverter.filter(v => v.ma !== d.xoaModel); S.inv_tay = false; doi(); }
  });
  $('bg-inv-them').onclick = () => { S.inv.push({ ma: (dsInv()[0] || {}).ma, sl: 1 }); S.inv_tay = true; doi(); };
  $('bg-inv-tu-dong').onclick = () => { S.inv_tay = false; doi(); };
  $('bg-bess-sl').addEventListener('input', e => { const n = Math.floor(Number(e.target.value)); if (n >= 1) { S.bess_sl = n; S.bess_tay = true; doi(); } });
  $('bg-bess-tu-dong').onclick = () => { S.bess_tay = false; doi(); };
  $('bg-bess-xoa').onclick = () => { S.rieng.bess = S.rieng.bess.filter(x => x.ma !== S.bess); S.bess = DM.thiet_bi.bess[0].ma; S.bess_tay = false; doi(); };
  $('bg-tu').addEventListener('change', e => { S.tu = e.target.value; doi(); });
  $('bg-phu-kien').innerHTML = DM.thiet_bi.phu_kien.map(x => `<label class="danh-dau"><input type="checkbox" data-ma="${x.ma}"${S.phu_kien[x.ma] ? ' checked' : ''}><span>${esc(x.ten)}, ${tien(x.gia)}</span><input type="number" min="1" data-ma="${x.ma}" value="${S.phu_kien[x.ma] || 1}" aria-label="Số lượng ${esc(x.ten)}"></label>`).join('');
  $('bg-phu-kien').addEventListener('input', e => {
    const d = e.target.closest('label'), [o, n] = d.querySelectorAll('input');
    if (o.checked) S.phu_kien[o.dataset.ma] = Math.max(1, Math.floor(Number(n.value)) || 1); else delete S.phu_kien[o.dataset.ma];
    doi();
  });
  $('bg-bang').addEventListener('change', e => {
    const chu = e.target.value.replace(/\D/g, '');
    if (chu === '') delete S.gia[e.target.dataset.ma]; else S.gia[e.target.dataset.ma] = Number(chu);
    luu(); lapBang(KQ.r); veBang(); doi();
  });
  $('bg-gia-goc').onclick = () => { S.gia = {}; luu(); lapBang(KQ.r); veBang(); doi(); };
  $('bg-excel').onclick = () => {
    const r = KQ.r, c = r.chinh_thuc;
    if (r.trong) return;
    taiExcel('bao_gia.xlsx', {
      'Bao gia': [['Hạng mục', 'Số lượng', 'Đơn vị', 'Đơn giá (đ)', 'Thành tiền (đ)'], ...BAO_GIA.hang.map(h => [h.ten, h.sl, h.dv, h.gia, Math.round(h.tien)]), ['Tổng', null, null, null, Math.round(BAO_GIA.tong)]],
      'Tiet kiem': [[r.cot, 'Đơn giá chưa VAT (đ/kWh)', 'Chưa lắp (kWh)', 'Sau khi lắp (kWh)'], ...c.bang.map(b => [b.ten, b.gia, +b.truoc.toFixed(1), +b.sau.toFixed(1)]), [], ['Tiết kiệm mỗi tháng (đ)', Math.round(c.tiet_kiem)], ['Sản lượng (kWh/tháng)', +c.san_luong.toFixed(1)], ['Điện dư (kWh/tháng)', +c.du.toFixed(1)]],
    });
  };
}
