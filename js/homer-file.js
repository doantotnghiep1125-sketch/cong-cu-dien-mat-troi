// Tab 6, Dữ liệu HOMER Pro: file dự án .homer từ tải 8760 giờ, mái ở tab 4 và đơn giá ở tab 3.
// Search Space tính theo số chuỗi pin, số biến tần và số bộ pin lưu trữ (homer-co.js).
import { $, S, KQ, so, gon, esc, tim, gia, tamPin, dienPin, dungPin, yeuCau, goi, layFile, canhBao, luu, the } from './chung.js';
import { BAO_GIA, invDangChon, dsInv, thieuGia } from './bao-gia.js';
import { xepChuoi, chiaDeu, coChuoi, coMay, coPin, coTyLe, docCo, mayGan, thua, timMay, vuotTranBan } from './homer-co.js';
import { SO_DO, dienInv } from './bo-tri.js';
import { TAI, canhBaoTai } from './tai-homer.js';

const THANG = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const OM_PV = 1, OM_INV = 1, OM_PIN = 2;                // % vốn đầu tư mỗi năm
const TUOI_PV = 25, TUOI_INV = 12, TUOI_PIN = 10;      // năm
const DONG_HOMER = 2000;                                   // bảng Overall của HOMER chỉ giữ chừng này dòng, mỗi hệ hai dòng (LF, CC)
const MUC = { pv: 60, may: 20, may_hybrid: 8, pin: 10 };   // số mức nhiều nhất của mỗi thành phần; vượt thì lấy cách đều
const BUOC_TY = 0.05;                                      // bước của tỷ số DC/AC
const KT = { lai: 8, lp: 4, vd: 25 };
export let LUOI = null;                                 // giá điện ghi vào Grid, máy chủ tính theo biểu giá tab 2

const soTrong = (chu, k) => { const m = String(chu || '').match(k); return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : null; };
const soThap = (chu, k) => { const m = String(chu || '').match(k); return m ? parseFloat(m[1].replace(',', '.')) : null; };
const hang = ten => String(ten || '').trim().split(/\s+/)[0] || 'Generic';
const RAD = Math.PI / 180;

/** Góc nghiêng và hướng cho một khối PV: pháp tuyến trung bình của các mặt mái, tính theo kWp. Hướng theo HOMER: 0 là Nam, dương về Tây. */
export function huongMai(mai) {
  let x = 0, y = 0, z = 0;
  for (const m of mai) {
    const t = (m.kieu === 'bang' ? m.nghieng_tam : m.nghieng) * RAD, a = (m.homer || 0) * RAD, w = m.kwp || 0;
    if (!isFinite(t) || !w) continue;
    x += w * Math.sin(t) * Math.sin(a); y += w * Math.sin(t) * Math.cos(a); z += w * Math.cos(t);
  }
  if (!z) return { nghieng: S.nghieng ?? 10, huong: null };
  const ngang = Math.hypot(x, y);
  return { nghieng: +(Math.atan2(ngang, z) / RAD).toFixed(1), huong: ngang / z < 1e-3 ? 0 : +(Math.atan2(x, y) / RAD).toFixed(1) };
}

/** Inverter ở dạng homer-co.js cần: dau là số chuỗi một máy đấu được. */
export const mayCo = v => { const d = dienInv(v), k = SO_DO?.dien?.moi_mppt; return { ma: v.ma, hang: hang(v.ten), kw: v.kw, dau: d.mppt * Math.max(1, k ? Math.min(d.day, k) : d.day) }; };
/** Số tấm mỗi chuỗi khi tab 5 chưa chia chuỗi: số tấm chọn ở tab 5, hoặc chuỗi dài nhất theo điện áp biến tần. */
function tamMotChuoi() {
  const v = invDangChon()[0]?.v, p = dienPin();
  if (S.bt_L > 0) return S.bt_L;
  if (!v) return 16;
  const d = dienInv(v);
  return Math.max(1, Math.floor(Math.min(d.vdc / p.voc, d.mppt_den / p.vmp) / 1.06));      // 1,06: điện áp tăng khi trời lạnh
}
/** Hệ đã tính trên web: web là công suất PV đang thiết kế (tab 5, chưa chia chuỗi thì lấy số sơ bộ ở tab 2), P là mức PV lớn nhất đưa vào HOMER, ds là số tấm từng chuỗi của mức đó.
 *  Khi đang dùng một phương án của HOMER, hệ trên web có thể nhỏ đi; mức lớn nhất vẫn giữ như lúc trước đó để xuất lại không bị hẹp dải. */
function heThietKe(mai_max, kwp, kw) {
  const d = SO_DO?.dien, wp = tamPin().w, h = S.homer || {}, tay = h.kwp_tay > 0 ? h.kwp_tay : 0;
  const tong = L => L.reduce((a, x) => a + x, 0), tam = x => Math.max(1, Math.floor(x * 1000 / wp + 1e-6));
  const nay = d ? xepChuoi(d.ds_chuoi) : chiaDeu(tam(Math.min(kwp, mai_max || kwp)), tamMotChuoi()), web_tam = tong(nay);
  const truoc = !h.toi_uu ? [] : h.chuoi_truoc?.length ? h.chuoi_truoc : h.max_truoc > 0 ? chiaDeu(tam(h.max_truoc), nay[0]) : [];
  const ds = tay ? chiaDeu(tam(tay), nay[0]) : tong(truoc) > web_tam ? truoc : nay, muc = coChuoi(ds, wp), web = +(web_tam * wp / 1000).toFixed(3);
  return { P: muc[muc.length - 1].kwp, web, ds, muc, ty_le: kw > 0 ? web / kw : 0, nguon: tay ? 'tay' : ds === truoc ? 'truoc' : d ? 'chuoi' : 'so_bo', chuoi: ds.length };
}
/** Cỡ người dùng gõ: đưa về mức gần nhất lắp được thật, luôn có 0 và các mức trong them. */
const veMuc = (go, muc, them = []) => [...new Set([0, ...go.filter(x => x > 0).map(x => muc.reduce((a, m) => Math.abs(m - x) < Math.abs(a - x) ? m : a)), ...them])].sort((a, b) => a - b);
/** Số đề xuất cho từng ô của HOMER, tính từ bảng báo giá tab 3 và hệ đã thiết kế ở tab 4, 5. */
export function khaiBao(mai) {
  const kwp = KQ.r?.kwp, inv = invDangChon(), kw = inv.reduce((a, x) => a + x.v.kw * x.sl, 0);
  if (!kwp || !BAO_GIA.hang.length) return null;
  const p = tamPin(), maInv = new Set(inv.map(x => x.v.ma)), hyb = S.he === 'hybrid', b = hyb ? tim('bess', S.bess) : null;
  const t = { pin: 0, inv: 0, bess: 0, tc: 0, bos: 0 };
  for (const h of BAO_GIA.hang) {
    const k = h.ma === p.ma ? 'pin' : maInv.has(h.ma) ? 'inv' : b && h.ma === b.ma ? 'bess' : h.ma === S.ban_kinh ? 'tc' : 'bos';
    t[k] += h.tien;
  }
  const pvVon = (t.pin + t.bos + t.tc) / kwp, invVon = kw ? t.inv / kw : 0;
  const hs = soThap(inv.map(x => x.v.thong_so || '').join('\n'), /hiệu suất[^\n%]*?(9\d(?:[.,]\d+)?)\s*%/i) || (hyb ? 97.5 : 98);
  const vua = k => Array.isArray(S.hm?.[k]) && S.hm[k].some(v => v > 0) ? S.hm[k] : null;
  const mai_max = mai.reduce((a, m) => a + (m.kwp_max ?? m.kwp ?? 0), 0);              // sức chứa của mái
  const tk = heThietKe(mai_max, kwp, kw), max = tk.P, tran = S.bt_dcac || 1.3;
  const may = inv.map(x => mayCo(x.v)), danh_muc = dsInv().map(mayCo);
  const theo_ty = !hyb && S.hm?.ghep === 'ty_le', dx_ty = kw ? coTyLe(tk.ty_le, tran, BUOC_TY) : [];      // theo_ty: inverter khai theo tỷ số DC/AC, chỉ hệ hòa lưới
  // biến tần: 1, 2, 3... máy. Đang dùng phương án HOMER thì đếm theo các máy đã chọn trước đó, để dải không hẹp lại
  const cu = S.homer?.toi_uu && S.homer.inv_truoc?.inv?.map(x => ({ ...x, v: tim('inverter', x.ma) })).filter(x => x.v) || [], goc = cu.length && inv.every(x => cu.some(c => c.ma === x.ma)) ? cu : inv;
  let bo = coMay(goc.map(x => ({ ma: x.v.ma, kw: x.v.kw, sl: x.sl })), max);
  const nguoc = kw > 0 && !bo.length;                                                  // một máy đã không nhỏ hơn dàn pin: giữ hệ trên web và báo lại
  if (nguoc) bo = [{ so: 1, kw: +kw.toFixed(2), may: inv.map(x => ({ ma: x.v.ma, sl: x.sl })) }];
  const dx_inv = kw ? [0, ...thua(bo, hyb ? MUC.may_hybrid : MUC.may, x => x.so, x => Math.abs(x.kw - kw) < 0.01).map(x => x.kw)] : [0], co_inv = kw && vua('co_inv') ? veMuc(S.hm.co_inv, bo.map(x => x.kw)) : dx_inv;
  const cp = b ? coPin({ sl: Math.max(S.bess_sl, S.homer?.toi_uu && S.homer.pin_truoc || 0), kwh: b.kwh, dod: b.dod || 90, tai: TAI?.tai, nang: TAI?.can_bang?.nang, kwp: TAI?.kwp, max, toi_da: MUC.pin }) : null, co_pin = b && (vua('co_pin') || cp.ds);
  // PV: 1, 2, 3... chuỗi, từ mức lớn hơn một biến tần; số mức vừa đủ để HOMER còn giữ mọi trường hợp trong bảng kết quả
  const nho = kw && !theo_ty && !nguoc ? bo[0].kw : 0, du = tk.muc.filter(x => x.kwp > nho), n_may = theo_ty ? dx_ty.length : duong(co_inv) || 1, n_pin = duong(co_pin);
  const cho = Math.floor((DONG_HOMER / 2 - 1 - n_may * n_pin) / (n_may * (1 + n_pin)));
  const toi_da = Math.min(MUC.pv, Math.max(6, cho)), vua_may = theo_ty || du.length <= toi_da ? du : du.filter(x => x.kwp === max || co_inv.some(k => k > 0 && hopTy(x.kwp, k, tran)));
  const giu = vua_may.length >= 6 ? vua_may : du;                                      // nhiều chuỗi quá: bỏ trước các mức không số máy nào vừa, còn nhiều mới lấy cách đều
  const dx_pv = [0, ...thua(giu, toi_da, x => x.chuoi, x => x.kwp === tk.web).map(x => x.kwp)], co_pv = vua('co_pv') ? veMuc(S.hm.co_pv, tk.muc.map(x => x.kwp), [max]) : dx_pv;
  const r = {
    theo_ty, dx_ty, co_ty: kw && vua('co_ty') || dx_ty, dx_pv, t, kwp, kw, inv, b, hs, max, web: tk.web, mai_max, tk, tran, may, danh_muc, mai, ...huongMai(mai), co_pv, dx_inv, co_inv, bo, nguoc, tu_chuoi: du[0].chuoi, bo_muc: giu !== du, cach_muc: giu.length > toi_da, derating: Math.min(100, S.pr / hs * 100),
    pv_von: pvVon, pv_thay: (t.pin + t.tc) / kwp, pv_om: pvVon * OM_PV / 100, pv_tuoi: TUOI_PV,
    inv_von: invVon, inv_thay: invVon, inv_om: invVon * OM_INV / 100, inv_tuoi: TUOI_INV,
  };
  if (b) {
    const ts = b.thong_so || '', von = gia(b.ma, b.gia) || 0, dod = b.dod || 90;
    const ck = soTrong(ts, /([\d.,]+)\s*chu kỳ/i) || 6000, bh = soThap(ts, /bảo hành[^\d\n]*(\d+)\s*năm/i);
    Object.assign(r, {
      dx_pin: cp.ds, co_pin, pin_can: cp.can, pin_tren: cp.tren,
      pin_von: von, pin_thay: von, pin_om: von * OM_PIN / 100, pin_tuoi: bh && bh <= 20 ? bh : TUOI_PIN,
      pin_v: soThap(ts, /điện áp danh định[^\d\n]*([\d.,]+)\s*V/i) || 51.2, pin_ck: ck, pin_dod: dod, pin_tl: ck * b.kwh * dod / 100,
    });
  }
  return r;
}
/** Số dùng để xuất: số người dùng nhập, nếu không có thì số đề xuất. */
export const lay = (D, k) => S.hm?.[k] ?? D[k];
export const kt = k => S.hm?.[k] ?? KT[k];
export const daiCo = ds => ds.map(x => Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 3 })).join('; ');
function duong(ds) { return (ds || []).filter(x => x > 0).length; }
/** Số hệ HOMER phải mô phỏng: chỉ điện lưới, và mọi cách ghép PV, Converter, Storage. */
export const soToHop = D => D.theo_ty ? 1 + duong(D.co_pv) * D.co_ty.length
  : 1 + duong(D.co_inv) * (duong(D.co_pv) * (1 + duong(D.co_pin)) + duong(D.co_pin));
/** Biến tần trong dải có DC/AC trên 1 và không quá mức ở tab 5 với dàn pin P kWp. */
const hopTy = (P, k, tran) => P > k && P / k <= tran * 1.005;
const mayHop = (D, P) => D.co_inv.filter(k => k > 0 && hopTy(P, k, D.tran));
/** Inverter thật cho dàn pin P kWp khi HOMER tính inverter kw (kW): { ma, sl, kw } hoặc null. */
export const mayThat = (D, P, kw) => D && P > 0 && kw > 0 ? mayGan({ P, kw, tran: D.tran, may: D.may, danh_muc: D.danh_muc, chuoi: Math.ceil(D.tk.chuoi * P / D.max - 1e-6) }) : null;

const LOI_CO = {};                                     // dải người dùng gõ sai, giữ lại để báo ngay dưới ô
function bangCo(D) {
  const p = tamPin(), P = D.max;
  const dong = (k, ten, dv, y) => `<tr><td><b>${ten}</b><small>${dv}</small></td><td><textarea class="hm-co" rows="2" data-k="${k}" aria-label="Search Space ${ten}"${LOI_CO[k] ? ' aria-invalid="true"' : ''}>${esc(LOI_CO[k]?.chu ?? daiCo(D[k]))}</textarea>`
    + `${LOI_CO[k] ? `<p class="co-sai">${esc(LOI_CO[k].loi)}</p>` : ''}<p class="ghi-chu">${y}${Array.isArray(S.hm?.[k]) ? ` <button type="button" class="nut nho-nut" data-goc="${k}">Dùng lại dải đề xuất</button>` : ''}</p></td></tr>`;
  return '<tr><th>Thành phần</th><th>Các cỡ HOMER sẽ thử</th></tr>'
    + dong('co_pv', 'PV', 'kW', `Mỗi mức là một số chuỗi pin nguyên, đến ${so(D.tk.chuoi)} chuỗi = ${gon(P)} kWp (${so(P * 1000 / p.w)} tấm ${gon(p.w)} Wp, mỗi chuỗi ${moTaChuoi(D.tk.ds)}).${D.tu_chuoi > 1 ? ` Bắt đầu từ ${so(D.tu_chuoi)} chuỗi, vì ít hơn thì DC không lớn hơn một biến tần ${gon(D.bo[0].kw)} kW.` : ''}${D.bo_muc ? ` Có nhiều chuỗi nên đã bỏ các số chuỗi mà không số máy nào cho DC/AC trên 1 và không quá ${gon(D.tran)}.` : ''}${D.cach_muc ? ' Các mức lấy cách đều nhau để HOMER giữ được mọi trường hợp trong bảng kết quả.' : ''}`)
    + (D.kw && D.theo_ty ? dong('co_ty', 'Inverter', 'tỷ số DC/AC', `HOMER lấy công suất PV chia cho từng tỷ số để ra công suất inverter. Mọi tỷ số đều lớn hơn 1 và không vượt ${gon(D.tran)} đặt ở tab 5. ${D.dx_ty.some(x => Math.abs(x / D.tk.ty_le - 1) < 1e-3) ? `Tỷ số ${so(D.tk.ty_le, 2)} là của hệ trên web. ` : ''}Trang đổi mỗi trường hợp ra số máy inverter thật gần nhất.`) : '')
    + (D.kw && !D.theo_ty ? dong('co_inv', D.b ? 'Converter (biến tần hybrid)' : 'Converter (biến tần)', 'kW AC', `${moTaMay(D)}${D.b ? ' Khai là Converter hai chiều đặt giữa bus DC và AC, nên HOMER cho sạc và xả pin lưu trữ qua biến tần này.' : ''}`) : '')
    + (D.b ? dong('co_pin', 'Storage (pin lưu trữ)', 'số bộ', `Từ 0 (không pin) đến ${so(D.pin_tren)} bộ, mỗi bộ ${esc(D.b.ten)}, dùng được ${gon(D.b.kwh * D.pin_dod / 100)} kWh. ${D.pin_tren > S.bess_sl ? `Tab 3 đang chọn ${so(S.bess_sl)} bộ; ${so(D.pin_tren)} bộ là mức chứa đủ ${so(D.pin_can)} kWh điện dư ban ngày để dùng buổi tối khi lắp ${gon(P)} kWp.` : `${so(D.pin_tren)} bộ là số đề xuất ở tab 3.`}${D.dx_pin.length - 1 < D.pin_tren ? ' Có nhiều bộ nên lấy các mức cách đều nhau.' : ''}`) : '');
}
/** "18 tấm", hoặc "18 đến 19 tấm" khi các chuỗi không bằng nhau. */
function moTaChuoi(ds) { const a = Math.min(...ds), z = Math.max(...ds); return a === z ? `${a} tấm` : `${a} đến ${z} tấm`; }
const tenInv = ma => dsInv().find(v => v.ma === ma)?.ten || ma;
/** Các biến tần của một cỡ Converter: đúng các máy đã đếm, không có thì tìm trong danh mục. */
export function mayCuaCo(D, kw) {
  const b = D.bo.find(x => Math.abs(x.kw / kw - 1) < 0.005);
  if (b) return b.may;
  const m = timMay(kw, D.may, D.danh_muc);
  return m ? [m] : null;
}
const tenMay = L => L ? L.map(m => `${so(m.sl)} × ${esc(tenInv(m.ma))}`).join(' + ') : 'Không khớp biến tần nào trong danh mục';
function moTaMay(D) {
  const z = D.bo[D.bo.length - 1], mot = D.bo[0].may;
  if (D.nguoc) return `Biến tần đang chọn ${gon(D.kw)} kW không nhỏ hơn dàn pin ${gon(D.max)} kWp, nên chỉ có cỡ này và DC không lớn hơn AC. Hãy chọn biến tần nhỏ hơn ở tab 3.`;
  return `${D.bo.length > 1 ? `1 đến ${so(D.bo.length)} máy` : '1 máy'}, bắt đầu từ ${tenMay(mot)} (${gon(D.bo[0].kw)} kW). Dừng ở ${gon(z.kw)} kW để công suất DC lớn nhất vẫn lớn hơn AC.${D.dx_inv.length - 1 < D.bo.length ? ' Có nhiều máy nên lấy các mức cách đều nhau.' : ''}`;
}
/** Mỗi cỡ trong Search Space là bao nhiêu chuỗi, máy, bộ. */
function bangThietBi(D) {
  const w = tamPin().w, chuoi = x => D.tk.muc.find(m => m.kwp === x);
  const cot = (tieu_de, dau, ds) => `<div class="cuon"><table class="bang"><tr><th colspan="${dau.length}">${tieu_de}</th></tr><tr>${dau.map((x, i) => `<th${i ? '' : ' class="so"'}>${x}</th>`).join('')}</tr>${ds.map(r => `<tr>${r.map((x, i) => `<td${i ? '' : ' class="so"'}>${x}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const lon = L => L.filter(x => x > 0), pv = x => [gon(x), so(chuoi(x)?.chuoi), `${so(x * 1000 / w)} tấm × ${gon(w)} Wp`];
  const pin = D.b ? cot('Storage', ['Số bộ', 'Dung lượng'], lon(D.co_pin).map(x => [so(x), `${so(x * D.b.kwh)} kWh, dùng được ${so(x * D.b.kwh * D.pin_dod / 100)} kWh`])) : '';
  if (D.theo_ty && D.kw) {
    const q = [...D.co_ty].sort((a, b) => Math.abs(a - D.tk.ty_le) - Math.abs(b - D.tk.ty_le))[0], a = D.co_ty[0], z = D.co_ty[D.co_ty.length - 1];
    return cot('PV và inverter', ['kWp', 'Số chuỗi', 'Số tấm', 'Inverter HOMER thử (kW)', `Inverter thật gần nhất khi DC/AC ${so(q, 2)}`], lon(D.co_pv).map(x => {
      const m = mayThat(D, x, x / q);
      return [...pv(x), `${gon(x / z)} đến ${gon(x / a)}`, m ? `${tenMay([m])} = ${gon(m.kw)} kW (DC/AC ${so(x / m.kw, 2)})` : 'Danh mục không có máy phù hợp'];
    })) + pin;
  }
  return cot('PV', ['kWp', 'Số chuỗi', 'Số tấm', `Biến tần hợp (DC/AC trên 1, không quá ${gon(D.tran)})`], lon(D.co_pv).map(x => [...pv(x), mayHop(D, x).map(k => `${gon(k)} kW (${so(x / k, 2)})`).join(', ') || 'Không có số máy nào vừa']))
    + (D.kw ? cot('Converter', ['kW', 'Thiết bị'], lon(D.co_inv).map(x => [gon(x), tenMay(mayCuaCo(D, x))])) : '')
    + pin;
}

function bang(D) {
  const o = (k, ten, tien = true) => `<td class="so"><input class="hm-o" ${tien ? 'inputmode="numeric"' : 'type="number" min="1" max="60" step="1"'} data-k="${k}" data-la="${tien ? 'tien' : 'nam'}" value="${S.hm?.[k] != null ? (tien ? so(S.hm[k]) : S.hm[k]) : ''}" placeholder="${tien ? so(D[k]) : gon(D[k])}" aria-label="${esc(ten)}"></td>`;
  const dong = (ten, dv, k, goi_ten) => `<tr><td>${esc(ten)}</td><td>${dv}</td>${o(k + '_von', goi_ten + ', vốn đầu tư')}${o(k + '_thay', goi_ten + ', chi phí thay thế')}${o(k + '_om', goi_ten + ', O&M mỗi năm')}${o(k + '_tuoi', goi_ten + ', tuổi thọ', false)}</tr>`;
  return '<tr><th>Thành phần HOMER</th><th>Đơn vị</th><th class="so">Vốn đầu tư</th><th class="so">Chi phí thay thế</th><th class="so">O&amp;M mỗi năm</th><th class="so">Tuổi thọ (năm)</th></tr>'
    + dong(`PV: ${tamPin().ten}`, 'đ/kW', 'pv', 'PV')
    + dong(`${D.theo_ty ? 'Inverter' : 'Converter'}: ${D.inv.map(x => `${x.sl} × ${x.v.ten}`).join(', ') || 'chưa chọn'}`, 'đ/kW', 'inv', 'Converter')
    + (D.b ? dong(`Storage: ${S.bess_sl} × ${D.b.ten}`, 'đ/bộ', 'pin', 'Storage') : '');
}

function canCu(D) {
  const t = D.t, ds = [
    `<b>PV, vốn đầu tư</b> = (tấm pin ${so(t.pin)} đ + khung, dây, tủ điện, phụ kiện ${so(t.bos)} đ + thi công ${so(t.tc)} đ) ÷ ${so(D.kwp, 2)} kWp của báo giá tab 3, không gồm inverter và pin lưu trữ (hai thứ này khai riêng). HOMER nhân đơn giá này với công suất PV ở Search Space.`,
    `<b>PV, chi phí thay thế</b> = (tấm pin + công lắp đặt) ÷ kWp; khung, dây, tủ điện dùng lại. Tuổi thọ ${TUOI_PV} năm theo bảo hành hiệu suất 25 đến 30 năm của tấm pin, nên trong vòng đời dự án 25 năm thường không phải thay.`,
    `<b>PV, O&amp;M</b> = ${OM_PV}% vốn đầu tư PV mỗi năm, cho vệ sinh tấm pin, kiểm tra đấu nối và tủ điện.`,
    `<b>${D.theo_ty ? 'Inverter' : 'Converter'}</b>: vốn đầu tư = giá inverter ÷ ${gon(D.kw)} kW.${D.theo_ty ? ` Trong file, số này nằm ở thẻ Inverter của thành phần PV; bảng chi phí của HOMER ghi là PV Dedicated Converter.` : ''} Thay thế bằng 100% giá thiết bị hiện tại (giá inverter có xu hướng giảm nên đây là mức an toàn). Tuổi thọ ${TUOI_INV} năm: bảo hành thường 5 đến 10 năm, tuổi thọ thực tế khoảng 10 đến 15 năm. O&amp;M ${OM_INV}% vốn mỗi năm. Hiệu suất ${gon(D.hs)}% (đọc từ thông số inverter nếu danh mục có ghi, không thì là giá trị thường gặp). Mọi cỡ dùng chung đơn giá mỗi kW này.`,
  ];
  if (D.b) ds.push(`<b>Storage</b>: vốn đầu tư = giá một bộ ${esc(D.b.ten)}. Thay thế bằng 100% giá hiện tại. Tuổi thọ ${gon(D.pin_tuoi)} năm theo bảo hành, đồng thời giới hạn theo thông lượng ${so(D.pin_tl)} kWh = ${so(D.pin_ck)} chu kỳ × ${gon(D.b.kwh)} kWh × độ xả sâu ${gon(D.pin_dod)}%; HOMER lấy mốc nào đến trước. O&amp;M ${OM_PIN}% vốn mỗi năm, cho kiểm tra BMS, nhiệt độ và cân bằng cell. Điện áp ${gon(D.pin_v)} V, SOC tối thiểu ${gon(100 - D.pin_dod)}%, hiệu suất sạc xả 90%.`);
  ds.push(`<b>Search Space</b>: PV tính theo số chuỗi pin ở tab 5, biến tần theo số máy${D.b ? ', pin lưu trữ theo số bộ' : ''}; số 0 là không lắp. HOMER mô phỏng mọi tổ hợp rồi xếp hạng theo NPC. HOMER có thể nhắc "PV search space may be insufficient" khi phương án tốt nhất là mức PV lớn nhất: đó là giới hạn của mái và thiết kế, không phải lỗi. Nguồn: hướng dẫn HOMER Pro của UL Solutions (<a href="https://support.ul-renewables.com/homer-manuals-pro/search_space.html" target="_blank" rel="noopener">Search Space</a>, <a href="https://support.ul-renewables.com/homer-manuals-pro/optimization.html" target="_blank" rel="noopener">Optimization</a>).`);
  ds.push(`<b>Tỷ số DC/AC</b> = công suất PV ÷ công suất inverter. Trên web, ${D.tk.nguon === 'so_bo' ? 'số sơ bộ ở tab 2 và 3' : 'sau khi chia chuỗi ở tab 5'} là ${so(D.tk.ty_le, 2)}, mức tối đa đặt ở tab 5 là ${gon(D.tran)}. ` + (D.theo_ty
    ? `File khai inverter gắn với PV bằng danh sách tỷ số (HOMER: "Enter a list of DC-to-AC ratios"), nên sơ đồ HOMER nối PV vào bus AC và không có Converter. Cách này chỉ dùng cho hệ hòa lưới: bộ đổi điện gắn với PV không sạc xả được pin lưu trữ. Nguồn: <a href="https://support.ul-renewables.com/homer-manuals-pro/photovoltaic_panels_pv.html" target="_blank" rel="noopener">Photovoltaic Panels</a>.`
    : `${D.b ? 'Biến tần hybrid khai là Converter hai chiều: sạc pin từ lưới và xả pin ra tải, công suất sạc bằng công suất xả. ' : ''}HOMER ghép mọi mức PV với mọi cỡ biến tần và không có ô nào để đặt giới hạn DC/AC, nên bảng của HOMER vẫn có dòng AC lớn hơn DC hoặc DC/AC quá cao. Khi nhận kết quả, trang chỉ đề xuất phương án có DC lớn hơn AC và DC/AC không quá ${gon(D.tran)}.`));
  ds.push(`<b>Góc nghiêng ${gon(D.nghieng)}°, hướng ${D.huong == null ? 'mặc định của HOMER (về phía xích đạo)' : `${gon(D.huong)}° (HOMER: 0 là Nam, dương về phía Tây)`}</b>${D.mai.length > 1 ? `: trung bình có hướng của ${D.mai.length} mặt mái theo kWp, vì file chỉ khai một khối PV. Muốn chính xác hơn, tách thành nhiều khối PV trong HOMER theo từng mặt mái` : D.mai.length ? ', lấy theo mặt mái ở tab 4' : ', vì chưa có mặt mái nào ở tab 4'}.`);
  ds.push(`<b>Tổn thất PV (Derating factor)</b> = PR ${gon(S.pr)}% ÷ hiệu suất inverter ${gon(D.hs)}% = ${gon(D.derating)}%, và tắt hiệu ứng nhiệt độ trong HOMER, vì PR ở tab 2 đã gồm tổn thất nhiệt và inverter.`);
  ds.push('<b>Kinh tế</b>: lãi suất chiết khấu danh nghĩa và lạm phát là giả định thường dùng, hãy thay theo số liệu bạn trích dẫn được.');
  return ds.map(x => `<p class="ghi-chu">${x}</p>`).join('');
}

const TEN_GIA = { 'Gio binh thuong': 'Giờ bình thường', 'Gio cao diem': 'Giờ cao điểm', 'Gio thap diem': 'Giờ thấp điểm', 'Gia dien': 'Giá điện' };
export const giaLuoi = () => LUOI?.gia.map(([t, v]) => [TEN_GIA[t] || t, v]) || [];

let D = null, veLai = () => {}, luotLuoi = 0, dang = false;
export const xuatDuoc = () => !dang && !!D && D.kw > 0;
const NGUON_HE = { truoc: 'mức lớn nhất trước khi dùng kết quả HOMER', chuoi: 'đã chia chuỗi ở tab 5', so_bo: 'số sơ bộ ở tab 2, chưa chia chuỗi ở tab 5', tay: 'nhập tay' };
function veThietKe(D) {
  const con = D.mai_max - D.max, het = con > Math.max(0.03 * D.max, tamPin().w / 1000), khoa = !!S.homer?.toi_uu, tay = D.tk.nguon === 'tay';
  $('hm-thiet-ke').innerHTML = the([[`Công suất PV lớn nhất đưa vào HOMER (${NGUON_HE[D.tk.nguon]})`, gon(D.max) + ' kWp', 'noi'],
    ...(Math.abs(D.web / D.max - 1) > 0.005 ? [['Công suất PV đang thiết kế trên web', gon(D.web) + ' kWp']] : []),
    ['Inverter đang chọn ở tab 3', D.kw ? `${gon(D.kw)} kW` : 'Chưa chọn'], ['Tỷ số DC/AC trên web', D.kw ? so(D.tk.ty_le, 2) : '']]);
  $('hm-het-mai-o').hidden = !het || tay;
  $('hm-het-mai').disabled = khoa;
  $('hm-het-mai').textContent = `Dùng hết sức chứa của mái: ${gon(D.mai_max)} kWp`;
  $('hm-het-mai-ghi').textContent = khoa ? 'Đang có kết quả HOMER nên số tấm bị khóa. Bấm "Bỏ kết quả HOMER" ở dưới nếu muốn đổi công suất.'
    : `Mái ở tab 4 còn chứa thêm ${gon(con)} kWp. Bấm nút này thì số tấm, inverter, báo giá, bố trí mái và chia chuỗi được tính lại theo công suất lớn nhất đó.`;
}
/** Vẽ phần chi phí và căn cứ. D rỗng: chưa đủ điều kiện để xuất. */
export function veTep(moi) {
  D = moi;
  $('th-hm-o').hidden = !D;
  $('hm-xuat').disabled = !xuatDuoc();
  if (!D) return;
  veThietKe(D);
  if (!$('hm-co-bang').contains(document.activeElement)) $('hm-co-bang').innerHTML = bangCo(D);
  $('hm-co-tb').innerHTML = bangThietBi(D);
  $('hm-ghep-o').hidden = !!D.b;
  $('hm-ghep').value = D.theo_ty ? 'ty_le' : '';
  const n = soToHop(D), hop = D.theo_ty ? 0 : D.co_pv.reduce((a, x) => a + (x > 0 ? mayHop(D, x).length : 0), 0);
  $('hm-co-ghi').textContent = `HOMER sẽ so sánh khoảng ${so(n)} trường hợp: chỉ dùng điện lưới, ${so(duong(D.co_pv))} mức PV, ${D.theo_ty ? `${so(D.co_ty.length)} tỷ số DC/AC` : `${so(duong(D.co_inv))} cỡ inverter`}${D.b ? `, không pin và ${so(duong(D.co_pin))} mức pin lưu trữ` : ''}.${hop ? ` Trong đó ${so(hop)} cách ghép PV với biến tần có DC lớn hơn AC và DC/AC không quá ${gon(D.tran)}; trang chỉ đề xuất trong số này.` : ''}${2 * n > DONG_HOMER ? ' Bảng Overall của HOMER chỉ giữ 2.000 dòng có NPC thấp nhất (mỗi trường hợp hai dòng), nên có thể thiếu dòng chỉ dùng điện lưới để so sánh; hãy bớt cỡ trong ô.' : ''}`;
  if (!$('th-hm-bang').contains(document.activeElement)) $('th-hm-bang').innerHTML = bang(D);
  for (const [id, k] of [['th-hm-lai', 'lai'], ['th-hm-lp', 'lp'], ['th-hm-vd', 'vd']]) if (document.activeElement !== $(id)) $(id).value = kt(k);
  const loi = TAI ? canhBaoTai(TAI) : [];
  if (!D.kw) loi.push('Chưa chọn inverter ở tab 3 nên chưa tạo được file .homer.');
  if (D.tk.nguon === 'so_bo') loi.push('Chưa có kết quả chia chuỗi ở tab 5, nên công suất PV và tỷ số DC/AC đang lấy tạm theo tab 2 và 3. Hãy làm xong tab 4 và tab 5 trước khi xuất.');
  if (D.tk.nguon !== 'truoc' && Math.abs(D.kwp / D.max - 1) > 0.03) loi.push(`Báo giá ở tab 3 đang tính cho ${so(D.kwp, 2)} kWp, khác ${gon(D.max)} kWp đưa vào HOMER, nên đơn giá mỗi kW chỉ gần đúng. ${D.tk.nguon === 'tay' ? 'Xóa ô nhập tay để dùng công suất đã thiết kế.' : 'Hãy bấm "Xếp lại mọi mái" ở tab 4 để hai số khớp nhau.'}`);
  if (D.tk.nguon === 'tay' && D.mai.length && D.max > D.mai_max * 1.005) loi.push(`Công suất nhập tay lớn hơn sức chứa của các mái đã vẽ (${gon(D.mai_max)} kWp).`);
  if (D.kw && D.tk.ty_le > D.tran * 1.005) loi.push(`Tỷ số DC/AC trên web là ${so(D.tk.ty_le, 2)}, vượt mức ${gon(D.tran)} ở tab 5. ${D.theo_ty ? `HOMER chỉ thử đến ${gon(D.tran)}, nên` : 'HOMER vẫn nhận cỡ inverter này để so sánh;'} nên tăng inverter ở tab 3 hoặc bớt tấm.`);
  else if (D.kw && D.tk.ty_le <= 1 && D.tk.nguon !== 'truoc') loi.push(`Trên web, biến tần ${gon(D.kw)} kW không nhỏ hơn dàn pin ${gon(D.web)} kWp (DC/AC ${so(D.tk.ty_le, 2)}). ${D.nguoc && !D.theo_ty ? 'File vì vậy không có trường hợp nào DC lớn hơn AC. ' : ''}Hãy chọn biến tần nhỏ hơn hoặc bớt máy ở tab 3.`);
  if (D.kw && !D.theo_ty && !D.nguoc && !hop) loi.push(`Không có số máy nào của biến tần đang chọn cho DC/AC trên 1 và không quá ${gon(D.tran)}. Hãy chọn model khác ở tab 3.`);
  const tran = S.gia_ban > 0 ? vuotTranBan({ pv: D.co_pv, tai: TAI?.tai, nang: TAI?.can_bang?.nang, kwp: TAI?.kwp }) : null;
  if (tran) loi.push(`Từ ${gon(tran)} kWp trở lên, điện dư vượt 50% sản lượng là mức tối đa được bán (Nghị định 243/2026). HOMER không khai được giới hạn này nên tính bán hết, làm các mức PV lớn trông lợi hơn thực tế. Muốn so chắc chắn hơn, để giá bán bằng 0 ở tab 2 rồi xuất lại. Báo cáo ở tab 7 chỉ tính tiền bán đến 50%.`);
  const th = thieuGia();
  if (th) loi.push(th + ' Các hạng mục này không được tính vào vốn đầu tư trong file HOMER.');
  $('th-hm-loi').innerHTML = canhBao(loi);
  $('th-hm-can-cu').innerHTML = canCu(D);
  const toi = ++luotLuoi;
  goi('homer/luoi', { ...yeuCau(), wp: tamPin().w, pin_dung: dungPin() }).then(g => {
    if (toi !== luotLuoi) return;
    const doi = JSON.stringify(g) !== JSON.stringify(LUOI);
    LUOI = g;
    $('th-hm-luoi').innerHTML = '<tr><th>Biểu giá ghi vào Grid</th><th class="so">đ/kWh (đã gồm VAT)</th></tr>'
      + giaLuoi().map(([t, v]) => `<tr><td>${esc(t)}</td><td class="so">${so(v)}</td></tr>`).join('')
      + (S.gia_ban > 0 ? `<tr><td>Giá bán điện dư (Sellback)</td><td class="so">${so(S.gia_ban)}</td></tr>` : '<tr><td>Bán điện dư lên lưới</td><td class="so">Không (Sale capacity = 0)</td></tr>');
    $('th-hm-luoi-ghi').textContent = g.mo_ta + (g.gia.length > 1 ? ' Ngày thường gồm thứ Hai đến thứ Sáu; HOMER coi thứ Bảy và Chủ nhật là cuối tuần và không có giờ cao điểm, nên thứ Bảy bị tính như Chủ nhật. Báo cáo ở tab 7 tính lại tiền điện theo đúng biểu giá EVN.' : '');
    if (doi) veLai();                                   // bảng số nhập và file hướng dẫn dùng giá này
  }).catch(() => {});
}

async function nasa() {
  if (!S.toa_do) return null;
  const { vi, kinh } = S.toa_do;
  const url = `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN,T2M&community=RE&longitude=${kinh.toFixed(4)}&latitude=${vi.toFixed(4)}&format=JSON`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
    if (!r.ok) return null;
    const j = await r.json(), P = j.properties.parameter;
    const nang = THANG.map(m => P.ALLSKY_SFC_SW_DWN[m]), nhiet = THANG.map(m => P.T2M[m]);
    if ([...nang, ...nhiet].some(x => typeof x !== 'number' || x < -90)) return null;
    return { nang, nhiet, nguon: `NASA POWER (power.larc.nasa.gov), bức xạ ngang và nhiệt độ trung bình tháng, ${j.header?.range || ''}, tại ${vi.toFixed(4)}, ${kinh.toFixed(4)}. Công cụ lấy ngày ${new Date().toLocaleDateString('vi-VN')}.` };
  } catch { return null; }
}

function ghiChu(nguon) {
  return [`Tạo bằng công cụ chuẩn bị dữ liệu HOMER ngày ${new Date().toLocaleDateString('vi-VN')}. Đơn vị tiền: VND. Hãy kiểm tra lại từng thành phần trước khi bấm Calculate.`,
    `Tải: 8760 giờ, ${so(TAI.nam)} kWh/năm, đỉnh ${so(TAI.dinh, 1)} kW, năm lịch ${TAI.lich.nam}.`,
    `PV: ${tamPin().ten}, Search Space ${daiCo(D.co_pv)} kW (${NGUON_HE[D.tk.nguon]}), DC/AC trên web ${so(D.tk.ty_le, 2)}. Vốn ${so(lay(D, 'pv_von'))} đ/kW, thay thế ${so(lay(D, 'pv_thay'))} đ/kW, O&M ${so(lay(D, 'pv_om'))} đ/kW/năm, tuổi thọ ${gon(lay(D, 'pv_tuoi'))} năm. Derating ${gon(D.derating)}% (PR ${gon(S.pr)}% chia hiệu suất inverter), tắt hiệu ứng nhiệt độ. Nghiêng ${gon(D.nghieng)} độ, azimuth ${D.huong == null ? 'mặc định' : gon(D.huong)}.`,
    `Inverter: ${D.inv.map(x => `${x.sl} x ${x.v.ten}`).join(', ')}, ${D.theo_ty ? `khai theo tỷ số DC/AC ${daiCo(D.co_ty)}` : `Search Space ${daiCo(D.co_inv)} kW`}. Vốn ${so(lay(D, 'inv_von'))} đ/kW, thay thế ${so(lay(D, 'inv_thay'))} đ/kW, O&M ${so(lay(D, 'inv_om'))} đ/kW/năm, tuổi thọ ${gon(lay(D, 'inv_tuoi'))} năm.`,
    D.b ? `Storage: ${D.b.ten} (${gon(D.b.kwh)} kWh/bộ), Search Space ${daiCo(D.co_pin)} bộ. Vốn ${so(lay(D, 'pin_von'))} đ/bộ, thay thế ${so(lay(D, 'pin_thay'))} đ/bộ, O&M ${so(lay(D, 'pin_om'))} đ/bộ/năm, tuổi thọ ${gon(lay(D, 'pin_tuoi'))} năm hoặc ${so(D.pin_tl)} kWh thông lượng.` : '',
    `Kinh tế: lãi suất chiết khấu ${gon(kt('lai'))}%, lạm phát ${gon(kt('lp'))}%, vòng đời ${gon(kt('vd'))} năm.`,
    `Bức xạ: ${nguon}`,
    'Chi phí thay thế và O&M là số đề xuất theo tỷ lệ thường dùng (PV 1%/năm, inverter 1%/năm, pin lưu trữ 2%/năm), cần thay bằng số liệu có trích dẫn khi đưa vào đồ án.'].filter(Boolean).join('\n');
}

export const tenTep = () => `du_an_homer_${gon(D.max).replace(/\./g, '').replace(',', '.')}kWp_${S.he === 'hybrid' ? 'hybrid' : 'hoa-luoi'}.homer`;
/** Tạo file .homer theo số đang hiện. Trả về { blob, ghi }: ghi là câu báo nguồn bức xạ. Lỗi thì ném ra. */
export async function taoTep(ten_tai, tienDo = () => {}) {
  if (!TAI || !D) throw new Error('Chưa đủ dữ liệu để tạo file HOMER.');
  if (!D.kw) throw new Error('Chưa chọn inverter ở tab 3 nên chưa tạo được file .homer.');
  dang = true;
  $('hm-xuat').disabled = true;
  try {
    tienDo('Đang lấy bức xạ và nhiệt độ từ NASA POWER...');
    const n = await nasa();
    const nguon = n ? n.nguon : `Không lấy được số liệu NASA POWER (kiểm tra mạng); tạm dùng ${gon(S.gio_nang)} kWh/m²/ngày cho mọi tháng theo số giờ nắng ở tab 2. Trong HOMER, mở Solar GHI Resource và bấm Download để lấy số liệu theo vị trí.`;
    tienDo('Đang tạo file .homer...');
    const p = tamPin(), hyb = !!D.b;
    // tên có chữ PV và Converter để bước 3 nhận ra cột kết quả HOMER xuất ra
    const blob = await layFile('homer', {
      ...yeuCau(), wp: p.w, pin_dung: dungPin(), tai: TAI.tai, nam: TAI.lich.nam, tai_file: ten_tai,
      tieu_de: `PV ${hyb ? 'hybrid' : 'hòa lưới'} ${gon(D.max)} kWp`, ghi_chu: ghiChu(nguon),
      pv: { ten: 'PV ' + p.ten, hang: hang(p.ten), viet_tat: 'PV', kwp: D.max, kich_thuoc: D.co_pv, von: lay(D, 'pv_von'), thay: lay(D, 'pv_thay'), om: lay(D, 'pv_om'), tuoi: lay(D, 'pv_tuoi'),
        derating: D.derating, hieu_suat: p.hieu_suat || 21, he_so_nhiet: p.he_so_nhiet ? -Math.abs(p.he_so_nhiet) : -0.3, nghieng: D.nghieng, huong: D.huong, ghi: `Tấm ${gon(p.w)} Wp` },
      inv: { ten: 'Converter ' + D.inv.map(x => `${x.sl} x ${x.v.ten}`).join(', '), hang: hang(D.inv[0]?.v.ten), viet_tat: 'Converter', kw: D.kw, kich_thuoc: D.co_inv, ty_le: D.theo_ty ? D.co_ty : null, von: lay(D, 'inv_von'), thay: lay(D, 'inv_thay'), om: lay(D, 'inv_om'), tuoi: lay(D, 'inv_tuoi'), hs: D.hs, nap: hyb ? 100 : 0 },
      pin: hyb ? { ten: 'BESS ' + D.b.ten, hang: hang(D.b.ten), viet_tat: 'BESS', so_bo: S.bess_sl, kich_thuoc: D.co_pin, kwh: D.b.kwh, v: D.pin_v, dod: D.pin_dod, hs: 90, von: lay(D, 'pin_von'), thay: lay(D, 'pin_thay'), om: lay(D, 'pin_om'), tuoi: lay(D, 'pin_tuoi'), thong_luong: D.pin_tl } : null,
      kinh_te: { lai_suat: kt('lai'), lam_phat: kt('lp'), vong_doi: kt('vd') },
      vi_tri: S.toa_do, nang: n?.nang || null, nhiet: n?.nhiet || null, nguon_nang: nguon,
    });
    return { blob, ghi: n ? 'Bức xạ và nhiệt độ lấy từ NASA POWER theo vị trí ở tab 4.' : nguon };
  } finally {
    dang = false;
    $('hm-xuat').disabled = !xuatDuoc();
  }
}

export function khoiTao(khi_doi) {
  veLai = khi_doi;
  S.hm = S.hm && typeof S.hm === 'object' ? S.hm : {};
  $('th-hm-bang').addEventListener('change', e => {
    const o = e.target.closest('.hm-o');
    if (!o) return;
    const k = o.dataset.k, chu = o.value.trim();
    if (chu === '') delete S.hm[k];
    else {
      const v = o.dataset.la === 'tien' ? Number(chu.replace(/,.*$/, '').replace(/\D/g, '')) : Number(chu.replace(',', '.'));
      if (isFinite(v) && v >= 0) S.hm[k] = v;
    }
    luu();
    o.blur();
    veLai();
  });
  $('hm-co-bang').addEventListener('change', e => {
    const o = e.target.closest('.hm-co');
    if (!o) return;
    const k = o.dataset.k, chu = o.value.trim(), ds = chu && docCo(chu, { nguyen: k === 'co_pin' });
    delete LOI_CO[k];
    if (k === 'co_ty' && Array.isArray(ds) && ds.some(x => x < 0.5 || x > 3)) { LOI_CO[k] = { chu, loi: 'Tỷ số DC/AC phải từ 0,5 đến 3. File vẫn dùng dải trước đó.' }; o.blur(); veLai(); return; }
    if (!chu || (Array.isArray(ds) && daiCo(ds) === daiCo(D[k.replace('co_', 'dx_')]))) delete S.hm[k];
    else if (typeof ds === 'string') LOI_CO[k] = { chu, loi: ds + ' File vẫn dùng dải trước đó.' };
    else S.hm[k] = ds;
    luu();
    o.blur();
    veLai();
  });
  $('hm-ghep').addEventListener('change', e => { if (e.target.value) S.hm.ghep = e.target.value; else delete S.hm.ghep; luu(); e.target.blur(); veLai(); });
  $('hm-co-bang').addEventListener('click', e => {
    const b = e.target.closest('[data-goc]');
    if (!b) return;
    delete S.hm[b.dataset.goc]; delete LOI_CO[b.dataset.goc];
    luu();
    b.blur();
    veLai();
  });
  for (const [id, k, tu, den] of [['th-hm-lai', 'lai', 0, 30], ['th-hm-lp', 'lp', 0, 30], ['th-hm-vd', 'vd', 5, 40]]) {
    $(id).addEventListener('change', e => {
      const v = Number(e.target.value);
      if (e.target.value === '' || !isFinite(v)) delete S.hm[k]; else S.hm[k] = Math.min(den, Math.max(tu, v));
      luu();
      e.target.value = kt(k);
      veLai();
    });
  }
  $('th-hm-goc').onclick = () => { S.hm = {}; for (const k in LOI_CO) delete LOI_CO[k]; luu(); $('th-hm-bang').innerHTML = ''; veLai(); };
}
