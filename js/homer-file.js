// Tab 6, bước 1: file dự án HOMER Pro (.homer) từ tải 8760 giờ, mái ở tab 4 và đơn giá ở tab 3.
// PV và Converter khai một dải công suất từ 0 đến sức chứa của mái để HOMER tự chọn cỡ có lợi nhất.
import { $, S, KQ, so, gon, esc, tim, gia, tamPin, dungPin, yeuCau, goi, layFile, canhBao, luu } from './chung.js';
import { BAO_GIA, invDangChon, thieuGia } from './bao-gia.js';
import { TAI, canhBaoTai } from './tai-homer.js';

const THANG = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const OM_PV = 1, OM_INV = 1, OM_PIN = 2;                // % vốn đầu tư mỗi năm
const TUOI_PV = 25, TUOI_INV = 12, TUOI_PIN = 10;      // năm
const KT = { lai: 8, lp: 4, vd: 25 };
export let LUOI = null;                                 // giá điện ghi vào Grid, máy chủ tính theo biểu giá tab 2

const soTrong = (chu, k) => { const m = String(chu || '').match(k); return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : null; };
const soThap = (chu, k) => { const m = String(chu || '').match(k); return m ? parseFloat(m[1].replace(',', '.')) : null; };
const hang = ten => String(ten || '').trim().split(/\s+/)[0] || 'Generic';
const RAD = Math.PI / 180;

/** Các cỡ PV cho Search Space: 0 và 25, 50, 75, 90, 100% công suất tối đa của mái (kW). */
export function buocPv(max) {
  return [...new Set([0, ...[0.25, 0.5, 0.75, 0.9, 1].map(k => Math.floor(max * k * 10 + 1e-6) / 10)])].filter(x => x <= max);
}
/** Các cỡ Converter: giữ đúng tỷ lệ kW inverter / kWp của báo giá cho từng cỡ PV, kèm công suất inverter đang chọn. */
function buocInv(pv, kw, kwp, max) {
  const ds = pv.filter(x => x > 0).map(x => Math.ceil(x * kw / kwp * 10 - 1e-6) / 10).filter(x => Math.abs(x / kw - 1) > 0.02);
  return [...new Set([0, ...ds, ...(kwp > max * 1.05 ? [] : [+kw.toFixed(2)])])].sort((a, b) => a - b);
}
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

/** Số đề xuất cho từng ô của HOMER, tính từ bảng báo giá tab 3 và mái ở tab 4. */
export function khaiBao(max, mai) {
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
  const co_pv = buocPv(max);
  const r = {
    t, kwp, kw, inv, b, hs, max, mai, ...huongMai(mai), co_pv, co_inv: kw ? buocInv(co_pv, kw, kwp, max) : [0], derating: Math.min(100, S.pr / hs * 100),
    pv_von: pvVon, pv_thay: (t.pin + t.tc) / kwp, pv_om: pvVon * OM_PV / 100, pv_tuoi: TUOI_PV,
    inv_von: invVon, inv_thay: invVon, inv_om: invVon * OM_INV / 100, inv_tuoi: TUOI_INV,
  };
  if (b) {
    const ts = b.thong_so || '', von = gia(b.ma, b.gia) || 0, dod = b.dod || 90;
    const ck = soTrong(ts, /([\d.,]+)\s*chu kỳ/i) || 6000, bh = soThap(ts, /bảo hành[^\d\n]*(\d+)\s*năm/i);
    Object.assign(r, {
      pin_von: von, pin_thay: von, pin_om: von * OM_PIN / 100, pin_tuoi: bh && bh <= 20 ? bh : TUOI_PIN,
      pin_v: soThap(ts, /điện áp danh định[^\d\n]*([\d.,]+)\s*V/i) || 51.2, pin_ck: ck, pin_dod: dod, pin_tl: ck * b.kwh * dod / 100,
    });
  }
  return r;
}
/** Số dùng để xuất: số người dùng nhập, nếu không có thì số đề xuất. */
export const lay = (D, k) => S.hm?.[k] ?? D[k];
export const kt = k => S.hm?.[k] ?? KT[k];
const daiCo = ds => ds.map(x => String(x)).join('; ');

function bang(D) {
  const o = (k, ten, tien = true) => `<td class="so"><input class="hm-o" ${tien ? 'inputmode="numeric"' : 'type="number" min="1" max="60" step="1"'} data-k="${k}" data-la="${tien ? 'tien' : 'nam'}" value="${S.hm?.[k] != null ? (tien ? so(S.hm[k]) : S.hm[k]) : ''}" placeholder="${tien ? so(D[k]) : gon(D[k])}" aria-label="${esc(ten)}"></td>`;
  const dong = (ten, dv, k, goi_ten) => `<tr><td>${esc(ten)}</td><td>${dv}</td>${o(k + '_von', goi_ten + ', vốn đầu tư')}${o(k + '_thay', goi_ten + ', chi phí thay thế')}${o(k + '_om', goi_ten + ', O&M mỗi năm')}${o(k + '_tuoi', goi_ten + ', tuổi thọ', false)}</tr>`;
  return '<tr><th>Thành phần HOMER</th><th>Đơn vị</th><th class="so">Vốn đầu tư</th><th class="so">Chi phí thay thế</th><th class="so">O&amp;M mỗi năm</th><th class="so">Tuổi thọ (năm)</th></tr>'
    + dong(`PV: ${tamPin().ten}`, 'đ/kW', 'pv', 'PV')
    + dong(`Converter: ${D.inv.map(x => `${x.sl} × ${x.v.ten}`).join(', ') || 'chưa chọn'}`, 'đ/kW', 'inv', 'Converter')
    + (D.b ? dong(`Storage: ${S.bess_sl} × ${D.b.ten}`, 'đ/bộ', 'pin', 'Storage') : '');
}

function canCu(D) {
  const t = D.t, ds = [
    `<b>PV, vốn đầu tư</b> = (tấm pin ${so(t.pin)} đ + khung, dây, tủ điện, phụ kiện ${so(t.bos)} đ + thi công ${so(t.tc)} đ) ÷ ${so(D.kwp, 2)} kWp của báo giá tab 3, không gồm inverter và pin lưu trữ (hai thứ này khai riêng). HOMER nhân đơn giá này cho mọi cỡ trong dải, nên cỡ khác xa báo giá thì chi phí chỉ là gần đúng.`,
    `<b>PV, chi phí thay thế</b> = (tấm pin + công lắp đặt) ÷ kWp; khung, dây, tủ điện dùng lại. Tuổi thọ ${TUOI_PV} năm theo bảo hành hiệu suất 25 đến 30 năm của tấm pin, nên trong vòng đời dự án 25 năm thường không phải thay.`,
    `<b>PV, O&amp;M</b> = ${OM_PV}% vốn đầu tư PV mỗi năm, cho vệ sinh tấm pin, kiểm tra đấu nối và tủ điện.`,
    `<b>Converter</b>: vốn đầu tư = giá inverter ÷ ${gon(D.kw)} kW. Thay thế bằng 100% giá thiết bị hiện tại (giá inverter có xu hướng giảm nên đây là mức an toàn). Tuổi thọ ${TUOI_INV} năm: bảo hành thường 5 đến 10 năm, tuổi thọ thực tế khoảng 10 đến 15 năm. O&amp;M ${OM_INV}% vốn mỗi năm. Hiệu suất ${gon(D.hs)}% (đọc từ thông số inverter nếu danh mục có ghi, không thì là giá trị thường gặp).`,
  ];
  if (D.b) ds.push(`<b>Storage</b>: vốn đầu tư = giá một bộ ${esc(D.b.ten)}. Thay thế bằng 100% giá hiện tại. Tuổi thọ ${gon(D.pin_tuoi)} năm theo bảo hành, đồng thời giới hạn theo thông lượng ${so(D.pin_tl)} kWh = ${so(D.pin_ck)} chu kỳ × ${gon(D.b.kwh)} kWh × độ xả sâu ${gon(D.pin_dod)}%; HOMER lấy mốc nào đến trước. O&amp;M ${OM_PIN}% vốn mỗi năm, cho kiểm tra BMS, nhiệt độ và cân bằng cell. Điện áp ${gon(D.pin_v)} V, SOC tối thiểu ${gon(100 - D.pin_dod)}%, hiệu suất sạc xả 90%.`);
  ds.push(`<b>Dải công suất</b>: PV ${daiCo(D.co_pv)} kW, tối đa bằng sức chứa của mái. Converter ${daiCo(D.co_inv)} kW, giữ tỷ lệ inverter/tấm pin của báo giá (${gon(D.kw)} kW cho ${so(D.kwp, 2)} kWp). Cỡ 0 để HOMER so sánh với phương án chỉ dùng lưới.`);
  ds.push(`<b>Góc nghiêng ${gon(D.nghieng)}°, hướng ${D.huong == null ? 'mặc định của HOMER (về phía xích đạo)' : `${gon(D.huong)}° (HOMER: 0 là Nam, dương về phía Tây)`}</b>${D.mai.length > 1 ? `: trung bình có hướng của ${D.mai.length} mặt mái theo kWp, vì file chỉ khai một khối PV. Muốn chính xác hơn, tách thành nhiều khối PV trong HOMER theo từng mặt mái` : D.mai.length ? ', lấy theo mặt mái ở tab 4' : ', vì chưa có mặt mái nào ở tab 4'}.`);
  ds.push(`<b>Tổn thất PV (Derating factor)</b> = PR ${gon(S.pr)}% ÷ hiệu suất inverter ${gon(D.hs)}% = ${gon(D.derating)}%, và tắt hiệu ứng nhiệt độ trong HOMER, vì PR ở tab 2 đã gồm tổn thất nhiệt và inverter.`);
  ds.push('<b>Kinh tế</b>: lãi suất chiết khấu danh nghĩa và lạm phát là giả định thường dùng, hãy thay theo số liệu bạn trích dẫn được.');
  return ds.map(x => `<p class="ghi-chu">${x}</p>`).join('');
}

const TEN_GIA = { 'Gio binh thuong': 'Giờ bình thường', 'Gio cao diem': 'Giờ cao điểm', 'Gio thap diem': 'Giờ thấp điểm', 'Gia dien': 'Giá điện' };
export const giaLuoi = () => LUOI?.gia.map(([t, v]) => [TEN_GIA[t] || t, v]) || [];

let D = null, veLai = () => {}, luotLuoi = 0, dang = false;
/** Vẽ phần chi phí và căn cứ. D rỗng: chưa đủ điều kiện để xuất. */
export function veTep(moi) {
  D = moi;
  $('th-hm-o').hidden = !D;
  $('th-hm-tai').disabled = dang || !D || !D.kw;
  if (!D) return;
  if (!$('th-hm-bang').contains(document.activeElement)) $('th-hm-bang').innerHTML = bang(D);
  for (const [id, k] of [['th-hm-lai', 'lai'], ['th-hm-lp', 'lp'], ['th-hm-vd', 'vd']]) if (document.activeElement !== $(id)) $(id).value = kt(k);
  const loi = TAI ? canhBaoTai(TAI) : [];
  if (!D.kw) loi.push('Chưa chọn inverter ở tab 3 nên chưa tạo được file .homer.');
  if (D.kwp > D.max * 1.05) loi.push(`Báo giá ở tab 3 đang là ${so(D.kwp, 2)} kWp, lớn hơn sức chứa của mái (${gon(D.max)} kWp). File HOMER chỉ khai đến sức chứa mái, nhưng đơn giá mỗi kW lấy từ hệ lớn hơn nên có thể thấp hơn thực tế; hãy giảm số tấm ở tab 2 trước khi xuất.`);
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
    `PV: ${tamPin().ten}, dải ${daiCo(D.co_pv)} kW (tối đa ${gon(D.max)} kWp theo mái). Vốn ${so(lay(D, 'pv_von'))} đ/kW, thay thế ${so(lay(D, 'pv_thay'))} đ/kW, O&M ${so(lay(D, 'pv_om'))} đ/kW/năm, tuổi thọ ${gon(lay(D, 'pv_tuoi'))} năm. Derating ${gon(D.derating)}% (PR ${gon(S.pr)}% chia hiệu suất inverter), tắt hiệu ứng nhiệt độ. Nghiêng ${gon(D.nghieng)} độ, azimuth ${D.huong == null ? 'mặc định' : gon(D.huong)}.`,
    `Converter: ${D.inv.map(x => `${x.sl} x ${x.v.ten}`).join(', ')}, dải ${daiCo(D.co_inv)} kW. Vốn ${so(lay(D, 'inv_von'))} đ/kW, thay thế ${so(lay(D, 'inv_thay'))} đ/kW, O&M ${so(lay(D, 'inv_om'))} đ/kW/năm, tuổi thọ ${gon(lay(D, 'inv_tuoi'))} năm.`,
    D.b ? `Storage: 0 hoặc ${S.bess_sl} x ${D.b.ten} (${gon(D.b.kwh)} kWh/bộ). Vốn ${so(lay(D, 'pin_von'))} đ/bộ, thay thế ${so(lay(D, 'pin_thay'))} đ/bộ, O&M ${so(lay(D, 'pin_om'))} đ/bộ/năm, tuổi thọ ${gon(lay(D, 'pin_tuoi'))} năm hoặc ${so(D.pin_tl)} kWh thông lượng.` : '',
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
  $('th-hm-tai').disabled = true;
  try {
    tienDo('Đang lấy bức xạ và nhiệt độ từ NASA POWER...');
    const n = await nasa();
    const nguon = n ? n.nguon : `Không lấy được số liệu NASA POWER (kiểm tra mạng); tạm dùng ${gon(S.gio_nang)} kWh/m²/ngày cho mọi tháng theo số giờ nắng ở tab 2. Trong HOMER, mở Solar GHI Resource và bấm Download để lấy số liệu theo vị trí.`;
    tienDo('Đang tạo file .homer...');
    const p = tamPin(), hyb = !!D.b;
    // tên có chữ PV và Converter để bước 3 nhận ra cột kết quả HOMER xuất ra
    const blob = await layFile('homer', {
      ...yeuCau(), wp: p.w, pin_dung: dungPin(), tai: TAI.tai, nam: TAI.lich.nam, tai_file: ten_tai,
      tieu_de: `PV ${hyb ? 'hybrid' : 'hòa lưới'}, tối đa ${gon(D.max)} kWp`, ghi_chu: ghiChu(nguon),
      pv: { ten: 'PV ' + p.ten, hang: hang(p.ten), viet_tat: 'PV', kwp: D.max, kich_thuoc: D.co_pv, von: lay(D, 'pv_von'), thay: lay(D, 'pv_thay'), om: lay(D, 'pv_om'), tuoi: lay(D, 'pv_tuoi'),
        derating: D.derating, hieu_suat: p.hieu_suat || 21, he_so_nhiet: p.he_so_nhiet ? -Math.abs(p.he_so_nhiet) : -0.3, nghieng: D.nghieng, huong: D.huong, ghi: `Tấm ${gon(p.w)} Wp` },
      inv: { ten: 'Converter ' + D.inv.map(x => `${x.sl} x ${x.v.ten}`).join(', '), hang: hang(D.inv[0]?.v.ten), viet_tat: 'Converter', kw: D.kw, kich_thuoc: D.co_inv, von: lay(D, 'inv_von'), thay: lay(D, 'inv_thay'), om: lay(D, 'inv_om'), tuoi: lay(D, 'inv_tuoi'), hs: D.hs, nap: hyb ? 100 : 0 },
      pin: hyb ? { ten: 'BESS ' + D.b.ten, hang: hang(D.b.ten), viet_tat: 'BESS', so_bo: S.bess_sl, kwh: D.b.kwh, v: D.pin_v, dod: D.pin_dod, hs: 90, von: lay(D, 'pin_von'), thay: lay(D, 'pin_thay'), om: lay(D, 'pin_om'), tuoi: lay(D, 'pin_tuoi'), thong_luong: D.pin_tl } : null,
      kinh_te: { lai_suat: kt('lai'), lam_phat: kt('lp'), vong_doi: kt('vd') },
      vi_tri: S.toa_do, nang: n?.nang || null, nhiet: n?.nhiet || null, nguon_nang: nguon,
    });
    return { blob, ghi: n ? 'Bức xạ và nhiệt độ lấy từ NASA POWER theo vị trí ở tab 4.' : nguon };
  } finally {
    dang = false;
    $('th-hm-tai').disabled = !D || !D.kw;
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
  for (const [id, k, tu, den] of [['th-hm-lai', 'lai', 0, 30], ['th-hm-lp', 'lp', 0, 30], ['th-hm-vd', 'vd', 5, 40]]) {
    $(id).addEventListener('change', e => {
      const v = Number(e.target.value);
      if (e.target.value === '' || !isFinite(v)) delete S.hm[k]; else S.hm[k] = Math.min(den, Math.max(tu, v));
      luu();
      e.target.value = kt(k);
      veLai();
    });
  }
  $('th-hm-goc').onclick = () => { S.hm = {}; luu(); $('th-hm-bang').innerHTML = ''; veLai(); };
}
