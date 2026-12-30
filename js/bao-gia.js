// Tab 4: chọn inverter, pin lưu trữ, vật tư và lập bảng báo giá
import { doiSo } from './hieu-ung.js';
import { $, S, DM, KQ, esc, so, gon, tien, ds, tim, gia, tamPin, tamMoiDay, tuyChon, canhBao, taiExcel, doi, luu, khiCoKetQua } from './chung.js';
import { bangTietKiem, theTien } from './cong-suat.js';
import { AC, DC, maAC, maDC, maCap, nhanDay, tinhAC, tinhDC, thanhPhanTu, K_NHIET, K_NHOM } from './vat-tu.js';

export const dsInv = () => ds('inverter').filter(v => v.he === S.he && v.pha === Number(S.pha)).sort((a, b) => a.kw - b.kw);
export const invDangChon = () => S.inv.map(x => ({ ...x, v: tim('inverter', x.ma) })).filter(x => x.v);
export let BAO_GIA = { hang: [], tong: 0 };
export let VAT_TU = null;          // dây, aptomat, tủ điện đã chọn; dùng lại ở Thuyết minh

/** Một model, ít bộ nhất, nhỏ nhất mà tỷ lệ dàn pin/inverter không vượt 1,3 và công suất DC lớn hơn AC; danh mục không có máy như vậy thì chỉ giữ điều kiện đầu. */
function chonInverter(kwp) {
  const L = dsInv(), can = kwp / 1.3;
  if (!L.length) return [];
  const v = L.find(x => x.kw >= can - 1e-9);
  if (v && v.kw >= kwp - 1e-9) for (let n = 2; n <= 4; n++) { const x = L.find(x => x.kw * n >= can - 1e-9 && x.kw * n < kwp - 1e-9); if (x) return [{ ma: x.ma, sl: n }]; }
  if (v) return [{ ma: v.ma, sl: 1 }];
  const to = L.at(-1), n = Math.ceil(can / to.kw), vua = L.find(x => x.kw * n >= can) || to;
  return [{ ma: vua.ma, sl: n }];
}

const tim2 = (L, ma) => L.find(x => x.ma === ma);
const TU_RIENG = 'TU_THIET_KE', TU_TN = 'TU_TN';
const NGUON_GIA = 'Giá dây tham khảo (tra tháng 12/2026, đã gồm VAT): cáp AC theo bảng giá Cadivi CXV 0,6/1 kV, 1 pha dùng cáp 2 lõi, 3 pha dùng cáp 4 lõi; cáp DC PV theo giá bán lẻ cáp Leader. Giá dây thay đổi theo giá đồng, nên hỏi lại đại lý trước khi chốt báo giá.';
/** Tủ điện trong danh mục theo công suất dàn pin; vượt tủ lớn nhất thì phải thiết kế riêng. */
function tuDien(kwp) {
  const lon = S.pha === '1' ? 30 : 50;
  if (kwp > lon + 1e-9) return TU_RIENG;
  return `CABINET_${S.he === 'hybrid' ? 'HYBRID' : 'GRID'}_${S.pha}_${kwp <= 10 ? 10 : kwp <= 20 ? 20 : kwp <= 30 ? 30 : 50}`;
}
/** Giá tham khảo trong danh mục, 0 nếu không có. */
function giaGoc(ma) {
  const T = DM.thiet_bi;
  for (const k of ['tam_pin', 'inverter', 'bess', 'tu_dien', 'day', 'phu_kien', 'vat_tu']) { const x = (k in S.rieng ? ds(k) : T[k]).find(a => a.ma === ma); if (x) return x.gia || 0; }
  return 0;
}
const tenTu = (ma, ac) => ma === TU_TN ? (S.tu_ten.trim() || 'Tủ điện') : ma === TU_RIENG ? `Tủ điện AC/DC thiết kế riêng (${ac.loai} ${ac.cuc} ${ac.inn || ''} A)` : tim2(DM.thiet_bi.tu_dien, ma)?.ten || ma;
const tenDC = k => `Cáp DC PV ${gon(k.s)} mm²`;
const tenAC = k => `Cáp CXV ${k.pha === '1' ? 2 : 4}×${gon(k.s)} mm² (Cu/XLPE/PVC 0,6/1 kV)${k.n > 1 ? `, ${k.n} sợi song song` : ''}`;

function tinhVatTu(r) {
  // dữ liệu lưu từ phiên bản cũ có thể còn mã không dùng nữa
  if (S.day_ac && !AC.some(d => maAC(d[0]) === S.day_ac)) S.day_ac = '';
  if (S.day_dc && !DC.some(d => maDC(d[0]) === S.day_dc)) S.day_dc = '';
  if (S.tu && S.tu !== TU_TN && S.tu !== TU_RIENG && !tim2(DM.thiet_bi.tu_dien, S.tu)) S.tu = '';
  if (!tim2(DM.thiet_bi.vat_tu, S.ban_kinh)) S.ban_kinh = 'TC20';
  const inv = invDangChon(), kw = inv.reduce((a, x) => a + x.v.kw * x.sl, 0);
  const ac = tinhAC(kw, S.pha, S.ac_m, S.sut_ac, S.day_ac), acTD = S.day_ac ? tinhAC(kw, S.pha, S.ac_m, S.sut_ac) : ac;
  const dc = tinhDC(r.tam, inv, S.dc_m, S.sut_dc, S.day_dc), dcTD = S.day_dc ? tinhDC(r.tam, inv, S.dc_m, S.sut_dc) : dc;
  const tuTD = tuDien(r.kwp);
  return VAT_TU = { kw, inv, ac, acTD, dc, dcTD, tuTD, tu: S.tu || tuTD, tp: thanhPhanTu(ac, dc, inv, S.pha) };
}

function lapBang(r) {
  const p = tamPin(), T = DM.thiet_bi, kwp = r.kwp, h = [], V = tinhVatTu(r);
  const them = (ma, ten, sl, dv, g) => h.push({ ma, ten, sl, dv, gia: gia(ma, g || 0) });
  them(p.ma, 'Tấm pin ' + p.ten, r.tam, 'tấm', p.gia);
  V.inv.forEach(x => them(x.v.ma, 'Inverter ' + x.v.ten, x.sl, 'bộ', x.v.gia));
  const b = tim('bess', S.bess);
  if (S.he === 'hybrid' && b) them(b.ma, 'Pin lưu trữ ' + b.ten, S.bess_sl, 'bộ', b.gia);
  them(V.tu, tenTu(V.tu, V.ac), 1, 'bộ', giaGoc(V.tu));
  const vt = (ma, sl, dv) => { const v = tim2(T.vat_tu, ma); them(ma, v.ten.replace(/ \((kWp|bộ)\)$/, ''), sl, dv, v.gia); };
  vt(S.mai_loai === 'ton' ? 'KHUNG_TON' : 'KHUNG_BT', kwp, 'kWp');
  them(V.dc.ma, tenDC(V.dc), S.dc_m, 'm', giaGoc(V.dc.ma));
  them(V.ac.ma_gia, tenAC(V.ac), S.ac_m * V.ac.n, 'm', giaGoc(V.ac.ma_gia));
  vt('PHU', kwp, 'kWp'); vt('TIEP_DIA', 1, 'bộ'); vt(S.ban_kinh, kwp, 'kWp');
  T.phu_kien.filter(x => S.phu_kien[x.ma]).forEach(x => them(x.ma, x.ten, S.phu_kien[x.ma], 'bộ', x.gia));
  S.pk_tn.filter(x => x.sl > 0).forEach(x => them('TN_' + x.id, x.ten.trim() || 'Thiết bị khác', x.sl, x.dv.trim() || 'bộ', 0));
  h.forEach(x => { x.tien = x.sl * x.gia; });
  BAO_GIA = { hang: h, tong: h.reduce((a, x) => a + x.tien, 0) };
}

function veInverter(r) {
  const L = dsInv();
  $('bg-inv').innerHTML = S.inv.map((x, i) => {
    const v = tim('inverter', x.ma);
    return `<div class="dong"><label class="rong">Model<select data-i="${i}" data-k="ma">${tuyChon(L.map(a => [a.ma, a.ten]), x.ma)}</select></label><label>Số bộ<input type="number" min="1" max="1000" data-i="${i}" data-k="sl" value="${x.sl}"></label>${S.inv.length > 1 ? `<button class="nut" data-xoa="${i}">Bỏ</button>` : ''}</div>`
      + (v ? `<p class="ghi-chu">${gon(v.kw)} kW, ${v.mppt} MPPT × ${v.day} dây, tối đa ${tamMoiDay(v)} tấm/dây${v.vdc ? '' : ' (ước tính theo danh mục)'}</p>${v.thong_so ? `<details><summary>Thông số kỹ thuật</summary><pre class="thong-so">${esc(v.thong_so)}</pre></details>` : ''}${S.rieng.inverter.some(a => a.ma === v.ma) ? `<button class="nut" data-xoa-model="${v.ma}">Xóa model này</button>` : ''}` : '');
  }).join('');
  $('bg-inv-them').disabled = S.inv.length >= 5;
  $('bg-inv-tu-dong').disabled = !S.inv_tay;
  const kw = invDangChon().reduce((a, x) => a + x.v.kw * x.sl, 0), t = r.kwp / kw;
  $('bg-inv-ghi').innerHTML = !kw ? canhBao(['Chưa có inverter phù hợp. Hãy thêm model từ datasheet.'])
    : t > 1.3 ? canhBao([`Dàn pin ${so(r.kwp, 1)} kWp gấp ${so(t, 2)} lần inverter ${so(kw, 1)} kW, vượt mức thường dùng 1,3 lần. Nên tăng công suất inverter hoặc giảm số tấm.`])
    : t < .8 ? canhBao([`Inverter ${so(kw, 1)} kW lớn hơn nhiều so với dàn pin ${so(r.kwp, 1)} kWp. Có thể chọn loại nhỏ hơn để tiết kiệm chi phí.`])
    : canhBao([`Tỷ lệ dàn pin/inverter là ${so(t, 2)}, hợp lý.`], 'la');
}

/** Ô đơn giá: để trống là dùng giá tham khảo, hiện mờ trong ô. */
function oGia(id, ma) {
  const o = $(id), g = giaGoc(ma);
  o.dataset.ma = ma;
  o.placeholder = g ? so(g) : 'Chưa có giá, hãy nhập';
  if (o !== document.activeElement) o.value = S.gia[ma] != null ? so(S.gia[ma]) : '';
}

function veVatTu(r) {
  const V = VAT_TU, { ac, dc } = V, T = DM.thiet_bi;
  // thi công
  oGia('bg-tc-gia', S.ban_kinh);
  $('bg-tc-ghi').textContent = S.gia[S.ban_kinh] != null ? 'Đang dùng đơn giá bạn nhập, tính theo kWp, gồm nhân công lắp đặt và vận chuyển. Xóa trống ô để quay về giá tham khảo.'
    : giaGoc(S.ban_kinh) ? 'Đơn giá tham khảo tính theo kWp, gồm nhân công lắp đặt và vận chuyển. Nhập vào ô trên nếu giá của bạn khác.'
    : 'Danh mục chưa có giá tham khảo cho bán kính này. Hãy nhập đơn giá theo kWp; nếu để trống, bảng báo giá sẽ thiếu hạng mục thi công.';
  // dây
  const nhan = (k, ma) => { const g = gia(ma, giaGoc(ma)); return `${nhanDay(k)}${g ? ', ' + so(g) + ' đ/m' : ', chưa có giá'}`; };
  $('bg-dc').innerHTML = tuyChon([['', 'Đề xuất: ' + nhan(V.dcTD, V.dcTD.ma)], ...DC.map(d => [maDC(d[0]), nhan({ s: d[0], n: 1 }, maDC(d[0]))])], S.day_dc);
  $('bg-ac').innerHTML = tuyChon([['', 'Đề xuất: ' + nhan(V.acTD, V.acTD.ma_gia)], ...AC.filter(d => giaGoc(maCap(d[0], S.pha)) || S.day_ac === maAC(d[0])).map(d => [maAC(d[0]), nhan({ s: d[0], n: 1 }, maCap(d[0], S.pha))])], S.day_ac);
  const mot = S.pha === '1', p = dc.p, ghi = [], loi = [];
  ghi.push(`<b>Dây AC.</b> Dòng làm việc I<sub>B</sub> = ${mot ? `P / U = ${gon(V.kw)} kW / 230 V` : `P / (√3 × U) = ${gon(V.kw)} kW / (√3 × 400 V)`} = ${so(ac.ib, 1)} A (cosφ = 1).
    Aptomat chọn I<sub>n</sub> ≥ 1,25 × I<sub>B</sub> = ${so(1.25 * ac.ib, 1)} A, lấy <b>${ac.loai} ${ac.cuc} ${ac.inn || '> 4000'} A</b>.
    Dây phải có I<sub>z</sub>' = I<sub>z</sub> × ${gon(K_NHIET)} × ${gon(K_NHOM)} ≥ I<sub>n</sub> (cáp đồng XLPE, lắp kiểu C, 40 °C, đi chung với một mạch khác) và sụt áp ΔU = ${mot ? '2' : '√3'} × I<sub>B</sub> × L × ρ / S ≤ ${gon(S.sut_ac)}%.
    Dây <b>${nhanDay(ac)}</b>: I<sub>z</sub>' = ${so(ac.iz)} A, ΔU = ${so(ac.du, 2)}% (${so(ac.du_v, 1)} V) trên ${gon(S.ac_m)} m.${ac.vi_sut ? ' Tiết diện được tăng lên vì sụt áp, không phải vì dòng.' : ''}`);
  ghi.push(`<b>Dây DC.</b> Ước tính ${dc.ns} chuỗi × ${dc.nt} tấm (chuỗi dài nhất theo điện áp DC tối đa của inverter), ${dc.moi_mppt} chuỗi mỗi MPPT.
    Dòng thiết kế mỗi chuỗi 1,25 × Isc = 1,25 × ${gon(p.isc)} = ${so(dc.ib, 1)} A (IEC 62548)${dc.uoc_isc ? '; Isc đang ước tính từ công suất và Vmp vì datasheet chưa có, sửa ở tab 5' : ''}.
    Mỗi chuỗi dài khoảng ${so(dc.L1, 1)} m một chiều (${gon(S.dc_m)} m chia cho ${dc.ns} chuỗi, đi và về). Dây <b>${nhanDay(dc)}</b> cáp PV H1Z2Z2-K: I<sub>z</sub>' = ${so(dc.iz)} A, ΔU = ${so(dc.du, 2)}% ở điện áp chuỗi ${so(dc.U)} V.${dc.vi_sut ? ' Tiết diện được tăng lên vì sụt áp.' : ''}
    Dây DC chuỗi phụ thuộc dòng của tấm pin nên không lớn lên theo kW; hệ thống lớn hơn thì nhiều chuỗi hơn, tổng chiều dài dây DC tăng.`);
  ghi.push(NGUON_GIA);
  if (!ac.dat_dong) loi.push(`Dây AC ${nhanDay(ac)} đã chọn không đủ khả năng mang dòng: I_z' = ${so(ac.iz)} A nhỏ hơn aptomat ${ac.inn} A. Nên chọn ${nhanDay(V.acTD)}.`);
  else if (!ac.dat_sut) loi.push(`Dây AC ${nhanDay(ac)} có sụt áp ${so(ac.du, 2)}%, vượt mức ${gon(S.sut_ac)}%.${ac.tu_chon ? ' Tuyến dây quá dài, hãy kiểm tra lại chiều dài hoặc đặt inverter gần điểm đấu nối hơn.' : ` Nên chọn ${nhanDay(V.acTD)}.`}`);
  if (!dc.dat_dong) loi.push(`Dây DC ${nhanDay(dc)} không đủ khả năng mang dòng ${so(dc.ib, 1)} A.`);
  else if (!dc.dat_sut) loi.push(`Dây DC ${nhanDay(dc)} có sụt áp ${so(dc.du, 2)}%, vượt mức ${gon(S.sut_dc)}%.${dc.tu_chon ? ' Hãy kiểm tra lại tổng chiều dài dây DC.' : ` Nên chọn ${nhanDay(V.dcTD)}.`}`);
  const thieu = [ac, dc].filter(k => !giaGoc(k.ma_gia || k.ma) && S.gia[k.ma_gia || k.ma] == null).map(k => (k === ac ? 'dây AC ' : 'dây DC ') + nhanDay(k));
  if (thieu.length) loi.push(`Danh mục chưa có giá cho ${thieu.join(' và ')}. Hãy nhập đơn giá trong bảng báo giá.`);
  $('bg-day-ghi').innerHTML = canhBao(loi) + ghi.map(x => `<p class="ghi-chu">${x}</p>`).join('');
  // bảng tra nhanh
  const CS = [3, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
  const o = (kw, ph) => { const k = tinhAC(kw, ph, S.ac_m, S.sut_ac); return `<td class="so">${so(k.ib, 1)}</td><td>${k.loai} ${k.cuc} ${k.inn || '> 4000'} A</td><td>${nhanDay(k)}</td>`; };
  $('bg-tra-ghi').textContent = `Tính theo cùng cách ở trên cho tuyến dây AC dài ${gon(S.ac_m)} m, sụt áp tối đa ${gon(S.sut_ac)}%. Đổi chiều dài hoặc sụt áp ở trên thì bảng tính lại. Hệ 1 pha chỉ tính đến 15 kW.`;
  $('bg-tra').innerHTML = '<tr><th rowspan="2" class="so">Inverter (kW)</th><th colspan="3">1 pha 230 V</th><th colspan="3">3 pha 400 V</th></tr><tr><th class="so">I<sub>B</sub> (A)</th><th>Aptomat</th><th>Dây AC</th><th class="so">I<sub>B</sub> (A)</th><th>Aptomat</th><th>Dây AC</th></tr>'
    + CS.map(kw => `<tr${Math.abs(kw - V.kw) < 1e-9 ? ' class="cong"' : ''}><td class="so">${gon(kw)}</td>${kw <= 15 ? o(kw, '1') : '<td colspan="3">Dùng hệ 3 pha</td>'}${o(kw, '3')}</tr>`).join('');
  // tủ điện
  $('bg-tu').innerHTML = tuyChon([['', 'Đề xuất theo công suất: ' + tenTu(V.tuTD, ac)], ...T.tu_dien.map(x => [x.ma, x.ten]), [TU_RIENG, 'Tủ thiết kế riêng theo công suất'], [TU_TN, 'Thêm tủ điện']], S.tu);
  oGia('bg-tu-gia', V.tu);
  $('bg-tu-tn').hidden = V.tu !== TU_TN;
  if ($('bg-tu-ten') !== document.activeElement) $('bg-tu-ten').value = S.tu_ten;
  const gtu = [];
  if (V.tu === TU_RIENG) gtu.push(`Dàn pin ${so(r.kwp, 1)} kWp vượt tủ lớn nhất trong danh mục (${mot ? 30 : 50} kWp). Tủ được đề xuất thiết kế riêng theo bảng thành phần dưới đây; hãy nhập đơn giá tủ.`);
  if (V.tu === TU_TN && S.gia[TU_TN] == null) gtu.push('Hãy nhập tên và đơn giá tủ điện.');
  if (S.tu && S.tu !== TU_TN && S.tu !== V.tuTD) gtu.push(`Theo công suất, tủ đề xuất là: ${tenTu(V.tuTD, ac)}.`);
  $('bg-tu-ghi').innerHTML = canhBao(gtu);
  $('bg-tu-tp').innerHTML = '<tr><th>Thiết bị</th><th>Thông số đề xuất</th><th>Căn cứ</th></tr>' + V.tp.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td class="ghi-chu">${esc(c)}</td></tr>`).join('');
}

function vePhuKien() {
  const T = DM.thiet_bi, g = ma => S.gia[ma] != null ? so(S.gia[ma]) : '';
  $('bg-phu-kien').innerHTML = `<div class="cuon"><table class="bang nhap pk"><tr><th>Chọn</th><th>Thiết bị</th><th class="so">Số lượng</th><th>Đơn vị</th><th class="so">Đơn giá (đ)</th><th></th></tr>`
    + T.phu_kien.map(x => `<tr data-pk="${esc(x.ma)}"><td><input type="checkbox" class="pk-chon"${S.phu_kien[x.ma] ? ' checked' : ''} aria-label="Chọn ${esc(x.ten)}"></td><td>${esc(x.ten)}</td><td class="so"><input type="number" min="1" class="pk-sl" value="${S.phu_kien[x.ma] || 1}" aria-label="Số lượng ${esc(x.ten)}"></td><td>bộ</td><td class="so"><input class="o-gia" inputmode="numeric" data-ma="${esc(x.ma)}" value="${g(x.ma)}" placeholder="${so(x.gia)}" aria-label="Đơn giá ${esc(x.ten)}"></td><td></td></tr>`).join('')
    + S.pk_tn.map(x => `<tr data-tn="${esc(x.id)}"><td></td><td><input class="tn-ten" maxlength="120" value="${esc(x.ten)}" placeholder="Tên thiết bị" aria-label="Tên thiết bị"></td><td class="so"><input type="number" min="0" class="tn-sl" value="${x.sl}" aria-label="Số lượng"></td><td><input class="tn-dv" maxlength="20" value="${esc(x.dv)}" aria-label="Đơn vị"></td><td class="so"><input class="o-gia" inputmode="numeric" data-ma="TN_${esc(x.id)}" value="${g('TN_' + x.id)}" placeholder="Nhập giá" aria-label="Đơn giá"></td><td><button class="nut" data-xoa-tn="${esc(x.id)}">Xóa</button></td></tr>`).join('')
    + '</table></div><div class="hang-nut"><button class="nut" id="bg-tn-them">Thêm thiết bị</button></div>';
}

function ve(r) {
  if (r.trong) { $('bg-kwp').textContent = 'Nhập dữ liệu ở tab 1 trước'; $('bg-kwp-ct').textContent = ''; $('bg-bang').innerHTML = $('bg-tk-bang').innerHTML = $('bg-tien').innerHTML = ''; $('bg-tong').textContent = ''; BAO_GIA = { hang: [], tong: 0 }; VAT_TU = null; return; }
  const p = tamPin();
  doiSo($('bg-kwp'), `${so(r.kwp, 2)} kWp`);
  $('bg-kwp-ct').textContent = `${so(r.tam)} tấm ${gon(p.w)} Wp, ${S.he === 'hybrid' ? 'hệ hybrid có pin lưu trữ' : 'hệ hòa lưới'}`;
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
  lapBang(r);
  veVatTu(r);
  if (!$('bg-bang').contains(document.activeElement)) veBang();
  $('bg-tk-bang').innerHTML = bangTietKiem(r, r.chinh_thuc);
  veTong(r);
}
function veBang() {
  $('bg-bang').innerHTML = '<tr><th>Hạng mục</th><th class="so">Số lượng</th><th class="so">Đơn giá (đ)</th><th class="so">Thành tiền (đ)</th></tr>' + BAO_GIA.hang.map(h =>
    `<tr><td>${esc(h.ten)}</td><td class="so">${gon(h.sl)} ${esc(h.dv)}</td><td class="so"><input inputmode="numeric" data-ma="${esc(h.ma)}" value="${so(h.gia)}" aria-label="Đơn giá ${esc(h.ten)}"></td><td class="so">${so(h.tien)}</td></tr>`).join('');
}
/** Cảnh báo khi còn hạng mục chưa có đơn giá, vì tổng sẽ thấp hơn thực tế. */
export const thieuGia = () => { const t = BAO_GIA.hang.filter(h => h.sl > 0 && !h.gia).map(h => h.ten); return t.length ? `Tổng chưa gồm hạng mục chưa có đơn giá: ${t.join(', ')}.` : ''; };
export const hoanVon = c => { const n = (c.tiet_kiem + c.ban) * 12; return n > 0 ? BAO_GIA.tong / n : null; };
function veTong(r) {
  doiSo($('bg-tong'), tien(BAO_GIA.tong));
  $('bg-thieu').textContent = thieuGia();
  const hv = hoanVon(r.chinh_thuc);
  $('bg-tien').innerHTML = theTien(r.chinh_thuc) + `<div><span>Hoàn vốn giản đơn</span><b>${hv ? so(hv, 1) + ' năm' : 'Không hoàn vốn'}</b></div>`;
}

/** Ghi đơn giá người dùng nhập; ô trống là quay về giá tham khảo. */
function datGia(ma, chu) {
  const s = String(chu).replace(/\D/g, '');
  if (s === '') delete S.gia[ma]; else S.gia[ma] = Number(s);
}
const lamMoi = () => { luu(); if (KQ.r && !KQ.r.trong) { lapBang(KQ.r); veBang(); } doi(); };

export function khoiTao() {
  S.bess = tim('bess', S.bess)?.ma || DM.thiet_bi.bess[0].ma;
  if (!Array.isArray(S.pk_tn)) S.pk_tn = [];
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
  $('bg-tu-ten').addEventListener('input', e => { S.tu_ten = e.target.value; lamMoi(); });
  // mọi ô đơn giá trong phần vật tư: đơn giá thi công, tủ điện, phụ kiện
  const vt = $('bg-vt');
  vt.addEventListener('change', e => { if (e.target.classList.contains('o-gia')) { datGia(e.target.dataset.ma, e.target.value); e.target.value = S.gia[e.target.dataset.ma] != null ? so(S.gia[e.target.dataset.ma]) : ''; lamMoi(); } });
  vePhuKien();
  const pk = $('bg-phu-kien');
  pk.addEventListener('input', e => {
    const t = e.target, hang = t.closest('tr');
    if (!hang || t.classList.contains('o-gia')) return;
    if (hang.dataset.pk) {
      const [o, n] = hang.querySelectorAll('.pk-chon, .pk-sl');
      if (o.checked) S.phu_kien[hang.dataset.pk] = Math.max(1, Math.floor(Number(n.value)) || 1); else delete S.phu_kien[hang.dataset.pk];
    } else if (hang.dataset.tn) {
      const x = S.pk_tn.find(a => a.id === hang.dataset.tn);
      if (!x) return;
      if (t.classList.contains('tn-ten')) x.ten = t.value;
      else if (t.classList.contains('tn-dv')) x.dv = t.value;
      else if (t.classList.contains('tn-sl')) { const n = Number(t.value); if (!(n >= 0)) return; x.sl = n; }
    }
    lamMoi();
  });
  pk.addEventListener('click', e => {
    if (e.target.id === 'bg-tn-them') {
      S.pk_tn.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ten: '', sl: 1, dv: 'bộ' });
      vePhuKien(); lamMoi();
      pk.querySelector('tr:last-child .tn-ten')?.focus();
    }
    const id = e.target.dataset.xoaTn;
    if (id) { S.pk_tn = S.pk_tn.filter(a => a.id !== id); delete S.gia['TN_' + id]; vePhuKien(); lamMoi(); }
  });
  $('bg-bang').addEventListener('change', e => { datGia(e.target.dataset.ma, e.target.value); vePhuKien(); lamMoi(); });
  $('bg-gia-goc').onclick = () => {
    // chỉ bỏ giá đã sửa của hạng mục có giá tham khảo; giá bạn nhập cho hạng mục chưa có giá thì giữ lại
    S.gia = Object.fromEntries(Object.entries(S.gia).filter(([ma]) => !giaGoc(ma)));
    vePhuKien(); lamMoi();
  };
  $('bg-excel').onclick = () => {
    const r = KQ.r, c = r.chinh_thuc, V = VAT_TU;
    if (r.trong || !V) return;
    taiExcel('bao_gia.xlsx', {
      'Bao gia': [['Hạng mục', 'Số lượng', 'Đơn vị', 'Đơn giá (đ)', 'Thành tiền (đ)'], ...BAO_GIA.hang.map(h => [h.ten, h.sl, h.dv, h.gia, Math.round(h.tien)]), ['Tổng', null, null, null, Math.round(BAO_GIA.tong)]],
      'Day va tu dien': [['Hạng mục', 'Giá trị'], ['Công suất inverter (kW)', V.kw], ['Dòng làm việc AC I_B (A)', +V.ac.ib.toFixed(1)], ['Aptomat tổng', `${V.ac.loai} ${V.ac.cuc} ${V.ac.inn} A`],
        ['Dây AC', nhanDay(V.ac)], ['I_z\' dây AC (A)', +V.ac.iz.toFixed(0)], ['Sụt áp AC (%)', +V.ac.du.toFixed(2)], ['Dây DC', nhanDay(V.dc)], ['Số chuỗi × tấm mỗi chuỗi', `${V.dc.ns} × ${V.dc.nt}`], ['Dòng thiết kế DC (A)', +V.dc.ib.toFixed(1)], ['Sụt áp DC (%)', +V.dc.du.toFixed(2)],
        [], ['Thiết bị tủ điện', 'Thông số đề xuất', 'Căn cứ'], ...V.tp],
      'Tiet kiem': [[r.cot, 'Đơn giá chưa VAT (đ/kWh)', 'Chưa lắp (kWh)', 'Sau khi lắp (kWh)'], ...c.bang.map(b => [b.ten, b.gia, +b.truoc.toFixed(1), +b.sau.toFixed(1)]), [], ['Tiết kiệm mỗi tháng (đ)', Math.round(c.tiet_kiem)], ['Sản lượng (kWh/tháng)', +c.san_luong.toFixed(1)], ['Điện dư (kWh/tháng)', +c.du.toFixed(1)]],
    });
  };
}
