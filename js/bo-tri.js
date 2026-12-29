// Tab 5: khảo sát, ảnh công trình, chia chuỗi và gán MPPT cho inverter
import { $, S, KQ, esc, so, gon, goi, tamPin, dienPin, canhBao, the, tuyChon, luu, khiCoKetQua } from './chung.js';
import { invDangChon } from './bao-gia.js';
import { tcHienTai } from './tieu-chuan.js';

const VIEC = ['Đo chiều dài, chiều rộng từng mặt mái', 'Ghi hướng và độ dốc của mái', 'Tìm vật che nắng: cây, nhà cao, bồn nước, ăng-ten', 'Xem loại mái, kết cấu đỡ, chỗ rỉ sét hoặc dột',
  'Chọn chỗ đặt inverter, tủ điện và đo khoảng cách lên mái', 'Xác định điểm đấu nối và vị trí công tơ', 'Đo đường vận chuyển vật tư lên mái', 'Hỏi kế hoạch dùng điện sắp tới: xe điện, mở rộng sản xuất', 'Chụp ảnh mái, công tơ, tủ điện và tuyến dây'];
const MAU = ['#1f6fd1', '#d9541e', '#0a8f76', '#8a4fc7', '#c2307a', '#6b8a12', '#2f8fb0', '#b8860b', '#4b5bd6', '#a33b3b', '#13806b', '#7a5c2e'];
export let SO_DO = null;          // {html, tom, bang, canh_bao, dien} để dùng lại ở tab 6 và tab 7; dien: DC, AC đã đấu
let luot = 0, hen;

const PIN_COT = [['voc', 'Voc (V)'], ['vmp', 'Vmp (V)'], ['isc', 'Isc (A)'], ['imp', 'Imp (A)'], ['he_so_voc', 'Hệ số nhiệt Voc (%/°C)'], ['he_so_vmp', 'Hệ số nhiệt Pmax (%/°C)']];
const INV_COT = [['mppt', 'Số MPPT'], ['day', 'Chuỗi mỗi MPPT'], ['vdc', 'Điện áp DC tối đa (V)'], ['mppt_tu', 'MPPT thấp nhất (V)'], ['mppt_den', 'MPPT cao nhất (V)'], ['v_khoi_dong', 'Điện áp khởi động (V)'], ['imax', 'Dòng vào tối đa mỗi MPPT (A)'], ['isc_max', 'Dòng ngắn mạch tối đa mỗi MPPT (A)']];

function khaoSat() {
  $('ks-ds').innerHTML = VIEC.map((v, i) => `<label class="danh-dau"><input type="checkbox" data-i="${i}"${S.khao_sat[i] ? ' checked' : ''}><span>${v}</span></label>`).join('');
  $('ks-dem').textContent = `(${VIEC.filter((_, i) => S.khao_sat[i]).length}/${VIEC.length})`;
}

// ---------- Thông số điện ----------
// dienPin() ở chung.js: tab 3 cũng dùng để chọn dây DC.

/** Thông số điện ước tính theo loại inverter khi danh mục chưa có; người dùng sửa theo datasheet. */
function uocTinh(v) {
  const cao = /áp cao/i.test(v.ten), thap = /áp thấp/i.test(v.ten);
  let d;
  if (v.pha === 1) d = v.he === 'hybrid' ? { vdc: 500, mppt_tu: 125, mppt_den: 425, v_khoi_dong: 150 } : { vdc: 600, mppt_tu: 90, mppt_den: 520, v_khoi_dong: 120 };
  else if (thap || (v.he === 'hybrid' && !cao && /deye|sinexcell/i.test(v.ten))) d = { vdc: 800, mppt_tu: 160, mppt_den: 650, v_khoi_dong: 180 };
  else d = { vdc: 1100, mppt_tu: 200, mppt_den: 1000, v_khoi_dong: 200 };
  if (v.vdc) d = { ...d, vdc: v.vdc, mppt_den: Math.min(d.mppt_den, v.vdc) };
  if (v.mppt_tu) d.mppt_tu = v.mppt_tu;
  if (v.mppt_den) d.mppt_den = v.mppt_den;
  const i1 = v.kw >= 30 ? 20 : 16;
  return { mppt: v.mppt, day: v.day, ...d, imax: i1 * v.day, isc_max: Math.round(i1 * 1.5) * v.day };
}
export const dienInv = v => ({ ...uocTinh(v), ...(S.dien_inv[v.ma] || {}) });

function tMin() {
  if (S.bt_tmin != null) return S.bt_tmin;
  const vi = S.toa_do?.vi ?? 16;
  return vi > 18 ? 5 : vi > 11.8 ? 12 : 16;          // nhiệt độ thấp nhất thường gặp: miền Bắc, miền Trung, miền Nam
}

function veThongSo() {
  const p = tamPin(), d = dienPin(), v = invDangChon();
  const o = (k, gt, du_lieu) => `<input type="number" step="any" ${du_lieu} data-k="${k}" value="${gt ?? ''}">`;
  if (!$('bt-pin').contains(document.activeElement)) {
    $('bt-pin').innerHTML = `<tr><th>Tấm pin</th>${PIN_COT.map(([, t]) => `<th>${t}</th>`).join('')}</tr><tr><td>${esc(p.ten)}</td>${PIN_COT.map(([k]) => `<td>${o(k, d[k], 'data-pin="1"')}</td>`).join('')}</tr>`;
  }
  if (!$('bt-inv').contains(document.activeElement)) {
    $('bt-inv').innerHTML = v.length ? `<tr><th>Inverter</th><th class="so">Số bộ</th>${INV_COT.map(([, t]) => `<th>${t}</th>`).join('')}<th></th></tr>` + v.map(x => {
      const d2 = dienInv(x.v);
      return `<tr><td>${esc(x.v.ten)}</td><td class="so">${x.sl}</td>${INV_COT.map(([k]) => `<td>${o(k, d2[k], `data-inv="${esc(x.v.ma)}"`)}</td>`).join('')}<td>${S.dien_inv[x.v.ma] ? `<button class="nut" data-lai="${esc(x.v.ma)}">Về ước tính</button>` : ''}</td></tr>`;
    }).join('') : '';
  }
  $('bt-inv-ghi').textContent = v.length ? 'Số liệu inverter chưa có trong danh mục được ước tính theo loại máy (1 pha, 3 pha áp thấp, 3 pha áp cao). Hãy đối chiếu datasheet và sửa trực tiếp trong bảng.' : 'Chưa chọn inverter. Chọn ở tab 3.';
  for (const [id, gt] of [['bt-tmin', tMin()], ['bt-tmax', S.bt_tmax], ['bt-dcac', S.bt_dcac], ['bt-theo', cachDau()]]) if (document.activeElement !== $(id)) $(id).value = gt;
  $('bt-theo').disabled = theoHomer();
}

function veMaiTay() {
  $('bt-mai-tay').innerHTML = S.mai_tay.map((m, i) => `<div class="dong"><label class="rong">Tên mặt mái<input data-i="${i}" data-k="ten" value="${esc(m.ten)}" maxlength="60"></label><label>Dài (m)<input type="number" min="0.5" step="0.1" data-i="${i}" data-k="dai" value="${m.dai}"></label><label>Rộng (m)<input type="number" min="0.5" step="0.1" data-i="${i}" data-k="rong" value="${m.rong}"></label><button class="nut" data-xoa="${i}">Bỏ</button></div>`).join('');
}

// ---------- Sơ đồ ----------
const mauChuoi = id => MAU[id % MAU.length];

/** Vẽ một mái thành SVG đúng tỉ lệ (mét): mỗi chuỗi một màu, đường đi dây nối các tấm theo thứ tự, nhãn đầu vào PV của inverter. */
function veMai(m, chuoi) {
  const le = Math.max(m.rong, m.cao) * .03, c = Math.max(m.rong, m.cao) / 800, d = p => p.map(a => a.map(x => +x.toFixed(3)).join(',')).join(' ');
  const tam = o => [0, 1].map(k => o.d.reduce((s, p) => s + p[k], 0) / 4);
  const co = Math.min(0.55, 14 * c + 0.18);
  let o = '', duong = '', nhan = '';
  const theo = new Map();
  for (const x of m.o) {
    const mau = x.day == null ? '#b9bab3' : mauChuoi(x.day);
    o += `<polygon points="${d(x.d)}" fill="${mau}" stroke="#fff" stroke-width="${.9 * c}"><title>${x.day == null ? 'Chưa đấu vào chuỗi' : esc(chuoi[x.day]?.nhan || 'Chuỗi ' + (x.day + 1))}</title></polygon>`;
    if (x.day != null) theo.set(x.day, [...(theo.get(x.day) || []), tam(x)]);
  }
  for (const [id, ds] of theo) {
    duong += `<polyline points="${d(ds)}" fill="none" stroke="#111" stroke-opacity=".55" stroke-width="${1.6 * c}" stroke-linejoin="round"/>`;
    const [a, b] = ds[0], [e, f] = ds.at(-1);
    duong += `<circle cx="${a}" cy="${b}" r="${2.6 * c + .05}" fill="#fff" stroke="#111" stroke-width="${c}"/><text x="${a}" y="${b}" font-size="${co * .7}" text-anchor="middle" dominant-baseline="central" font-weight="700">+</text>`;
    duong += `<circle cx="${e}" cy="${f}" r="${2.6 * c + .05}" fill="#111"/><text x="${e}" y="${f}" font-size="${co * .7}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-weight="700">−</text>`;
    const g = ds[Math.floor(ds.length / 2)];
    nhan += `<text x="${g[0]}" y="${g[1]}" font-size="${co}" text-anchor="middle" dominant-baseline="central" fill="#fff" stroke="#0008" stroke-width="${co * .12}" paint-order="stroke" font-weight="700">${esc(chuoi[id]?.nhan || id + 1)}</text>`;
  }
  return `<div class="so-do"><p><b>${esc(m.ten)}</b>: ${so(m.dat)} tấm</p><svg viewBox="${-le} ${-le} ${m.rong + 2 * le} ${m.cao + 2 * le}" style="max-height:560px" role="img" aria-label="Sơ đồ chuỗi ${esc(m.ten)}"><polygon points="${d(m.dinh)}" fill="#f0f1eb" stroke="#0c447c" stroke-width="${2 * c}"/>${m.vat_can.map(v => `<polygon points="${d(v)}" fill="#9c2b2b" opacity=".75"/>`).join('')}${o}${duong}${nhan}</svg></div>`;
}

function bangMay(k) {
  const tenNhom = i => esc(k.nhom[i]?.ten || '');
  let h = '<table class="bang"><tr><th>Inverter</th><th>MPPT</th><th>Đầu vào</th><th>Mái</th><th class="so">Tấm mỗi chuỗi</th><th class="so">Số chuỗi</th><th class="so">Voc lúc lạnh (V)</th><th class="so">Vmp (V)</th><th class="so">Imp (A)</th><th class="so">Isc (A)</th><th class="so">kWp</th></tr>';
  for (const m of k.may) {
    const gh = k.gioi_han.find(g => g.ten === m.ten) || k.gioi_han[0];
    m.mppt.forEach((x, i) => {
      const nhan = x.chuoi.map(id => k.chuoi[id].nhan.replace(/^N\d+-/, '')).join(', ');
      const vuot = x.voc > gh.vdc + 1e-6 || (gh.imax && x.imp > gh.imax + 1e-6);
      h += `<tr${vuot ? ' class="vuot"' : ''}>${i ? '' : `<td rowspan="${m.mppt.length + 1}"><b>${k.may.length > 1 ? `N${m.so}: ` : ''}${esc(m.ten)}</b></td>`}<td>MPPT${x.so}</td><td>${nhan}</td><td>${tenNhom(x.nhom)}</td><td class="so">${x.tam}</td><td class="so">${x.so_chuoi}</td><td class="so">${so(x.voc)}</td><td class="so">${so(x.vmp)}</td><td class="so">${so(x.imp, 1)}</td><td class="so">${so(x.isc, 1)}</td><td class="so">${so(x.kw, 2)}</td></tr>`;
    });
    if (!m.mppt.length) h += `<tr><td rowspan="2"><b>${esc(m.ten)}</b></td><td colspan="10">Chưa đấu chuỗi nào</td></tr>`;
    h += `<tr class="cong"><td colspan="9">Cộng: ${m.mppt.length}/${m.so_mppt} MPPT đã dùng · ${so(m.dc, 2)} kWp DC / ${gon(m.kw)} kW AC · tỷ lệ DC/AC ${so(m.ty_le, 2)}</td><td class="so">${so(m.dc, 2)}</td></tr>`;
  }
  return h + '</table>';
}

const soChuoi = ds => ds.map(([L, n]) => `${n} chuỗi × ${L} tấm`).join(' + ');
/** [[2 chuỗi, 4 MPPT], [1 chuỗi, 2 MPPT]] thành câu chữ. */
const soMppt = ds => ds.length === 1 ? `${ds[0][0]} chuỗi trên mỗi MPPT` : ds.map(([c, n]) => `${n} MPPT có ${c} chuỗi`).join(', ');

/** Ô chọn số tấm mỗi chuỗi và bảng các phương án máy chủ đề xuất. */
function veChon(k) {
  const co = k.lmin <= k.lmax ? Array.from({ length: k.lmax - k.lmin + 1 }, (_, i) => k.lmax - i) : [];
  const ds = [[0, 'Tự đề xuất'], ...co.map(L => [L, `${L} tấm`])];
  if (S.bt_L && !co.includes(S.bt_L)) ds.push([S.bt_L, `${S.bt_L} tấm (ngoài khoảng cho phép)`]);
  $('bt-L').innerHTML = tuyChon(ds, S.bt_L);
  $('bt-lech-o').hidden = !S.bt_L || S.bt_L >= k.lmax;
  $('bt-lech').checked = S.bt_lech;
  $('bt-lech-chu').textContent = `Cho một số chuỗi dài ${S.bt_L + 1} tấm để dùng hết tấm`;
  const d = k.de_xuat || [];
  $('bt-de-xuat').innerHTML = d.length ? `<h3>Phương án chia chuỗi</h3><div class="cuon"><table class="bang bt-pa"><tr><th>Phương án</th><th>Chia vào MPPT</th><th class="so">Tấm thừa</th><th class="so">Voc lúc lạnh</th><th></th></tr>${d.map((x, i) =>
    `<tr${x.chon ? ' class="giam"' : ''}><td><b>${soChuoi(x.chuoi)}</b>${i ? '' : ' <span class="nhan-tt da_gui">Đề xuất</span>'}</td><td>${soMppt(x.mppt)}${x.het_mppt ? `, thiếu MPPT cho ${so(x.het_mppt)} tấm` : ''}</td><td class="so">${so(x.thua)}</td><td class="so">${so(x.voc)} V</td><td>${x.chon ? '<em>Đang dùng</em>' : `<button class="nut nho-nut" data-l="${x.L}" data-lech="${x.lech ? 1 : ''}">Chọn</button>`}</td></tr>`).join('')}</table></div>` : '';
}

/** Đang dùng phương án của HOMER thì chỉ đấu đúng số tấm HOMER chọn, dù mái ở tab 4 xếp nhiều hơn. */
const theoHomer = () => S.homer?.toi_uu?.ds?.[S.homer.chon]?.pv_kw > 0;
const cachDau = () => theoHomer() ? 'so_tam' : S.bt_theo;

async function tinh() {
  const r = KQ.r, toi = ++luot;
  const dung = [...S.ds_mai.filter(m => m.dung !== false), ...S.mai_tay.map(m => ({ ...m, lui_bien: S.lui_bien }))];
  const v = invDangChon();
  SO_DO = null;
  if (!r || r.trong || !dung.length) {
    $('bt-so-do').innerHTML = $('bt-dien').innerHTML = $('bt-de-xuat').innerHTML = '';
    $('bt-ket-qua').innerHTML = canhBao([!r || r.trong ? 'Nhập dữ liệu ở tab 1 để có số tấm cần xếp.' : 'Chưa có mái nào. Hãy vẽ mái và lưu ở tab 4, hoặc thêm mái nhập tay.']);
    return;
  }
  const inv = v.map(x => ({ ten: x.v.ten, sl: x.sl, kw: x.v.kw, ...dienInv(x.v) }));
  let k;
  try {
    k = await goi('bo-tri', { theo: cachDau(), so_tam: r.tam, tam: { ...tamPin(), ...dienPin() }, mai: dung, inv, t_min: tMin(), t_max: S.bt_tmax, tam_moi_chuoi: S.bt_L, lech_mot: S.bt_lech, dc_ac_max: S.bt_dcac });
  } catch (e) { if (toi === luot) { $('bt-ket-qua').innerHTML = canhBao([e.message], 'do'); $('bt-so-do').innerHTML = ''; } return; }
  if (toi !== luot) return;
  veChon(k);
  const g = k.gioi_han[0], dat = k.chuoi.reduce((a, c) => a + c.tam, 0), w = tamPin().w;
  $('bt-dien').innerHTML = g ? the([
    ['Số tấm mỗi chuỗi cho phép', k.lmin <= k.lmax ? `${k.lmin} đến ${k.lmax} tấm` : 'Không có', k.lmin <= k.lmax ? '' : 'do'],
    [`Voc một tấm lúc ${gon(tMin())}°C`, so(g.voc_lanh, 2) + ' V'],
    [`Vmp một tấm lúc ${gon(S.bt_tmax)}°C`, so(g.vmp_nong, 2) + ' V'],
    ['Chuỗi tối đa mỗi MPPT (theo dòng điện)', `${k.chuoi_moi_mppt} chuỗi`],
    ['Đã chia', `${k.chuoi.length} chuỗi, ${so(dat)} tấm`],
    ['Công suất DC đã đấu', so(dat * w / 1000, 2) + ' kWp', 'noi'],
  ]) : '';
  const cb = [...k.canh_bao];
  if (cachDau() === 'so_tam' && k.thieu) cb.unshift(`Không đủ chỗ: cần ${so(k.can)} tấm, các mái chỉ còn ${so(k.tong_cho)} tấm, thiếu ${so(k.thieu)} tấm.`);
  if (cachDau() === 'bo_tri' && k.can !== r.tam) cb.push(`Các mái đang có ${so(k.can)} tấm, khác số ${so(r.tam)} tấm ở tab 2. Bấm "Đặt số tấm theo sức chứa của mái" ở tab 4 nếu muốn báo giá theo bố trí này.`);
  const dem = (ds, khoa) => Object.entries(ds.reduce((a, x) => ({ ...a, [khoa(x)]: (a[khoa(x)] || 0) + 1 }), {})).map(([a, b]) => [Number(a), b]).sort((a, b) => b[0] - a[0]);
  const mp = k.may.flatMap(m => m.mppt);
  const tom = k.chuoi.length ? `${so(dat)} tấm chia thành ${soChuoi(dem(k.chuoi, c => c.tam))}, đấu vào ${mp.length} MPPT của ${k.may.length} inverter: ${soMppt(dem(mp, x => x.so_chuoi))}.` : 'Chưa đấu được chuỗi nào.';
  const cong_thuc = g ? `<details><summary>Cách tính số tấm mỗi chuỗi</summary><p class="ghi-chu">Tối đa = làm tròn xuống của min(Điện áp DC tối đa ÷ Voc lúc lạnh, MPPT cao nhất ÷ Vmp lúc lạnh) = min(${so(g.vdc)} ÷ ${so(g.voc_lanh, 2)}, ${so(g.mppt_den)} ÷ ${so(g.vmp_lanh, 2)}) = ${g.lmax} tấm.<br>Tối thiểu = làm tròn lên của max(MPPT thấp nhất, điện áp khởi động) ÷ Vmp lúc nóng = ${so(Math.max(g.mppt_tu, g.v_khoi_dong))} ÷ ${so(g.vmp_nong, 2)} = ${g.lmin} tấm.<br>Voc lúc lạnh = Voc × (1 + hệ số Voc × (t thấp nhất − 25)); Vmp lúc nóng = Vmp × (1 + hệ số Pmax × (t tấm cao nhất − 25)).<br>Chuỗi mỗi MPPT = min(số chuỗi thiết kế, dòng vào tối đa ÷ Imp, dòng ngắn mạch tối đa ÷ Isc) = ${k.chuoi_moi_mppt}.<br>Số chuỗi được chia đều cho các MPPT trước, rồi mới tính số tấm: chuỗi trên cùng một MPPT cùng số tấm và cùng hướng, các MPPT chênh nhau tối đa một tấm mỗi chuỗi. Để chia đều, chuỗi có thể ngắn hơn mức tối đa nhưng không dưới 60% mức đó. Inverter nào đang có tỷ lệ DC/AC thấp nhất thì nhận chuỗi trước.</p></details>` : '';
  const bang = `<div class="cuon">${bangMay(k)}</div>`;
  $('bt-ket-qua').innerHTML = (k.chuoi.length ? canhBao([tom], 'la') : '') + canhBao(cb) + bang + cong_thuc;
  const hinh = k.mai.filter(m => m.dat).map(m => veMai(m, k.chuoi)).join('');
  const chu_giai = k.chuoi.length ? `<div class="chu-giai">${k.chuoi.map(c => `<span><i style="background:${mauChuoi(c.id)}"></i>${esc(c.nhan || '')} · ${c.tam} tấm${c.thua ? ' (chưa có MPPT)' : ''}</span>`).join('')}<span><i style="background:#b9bab3"></i>Chưa đấu</span></div>` : '';
  $('bt-so-do').innerHTML = hinh ? chu_giai + hinh + '<p class="ghi-chu">Mỗi màu là một chuỗi, nhãn PV là đầu vào trên inverter (N1, N2 là số thứ tự inverter khi có nhiều bộ). Đường đen là thứ tự đi dây từ cực + đến cực −. Vùng đỏ là vật cản. Mái vẽ theo hình chiếu từ trên xuống, phía trên là hướng Bắc với mái vẽ trên bản đồ.</p>' : '';
  const dc = k.may.reduce((a, m) => a + m.dc, 0), chuoi = k.chuoi.filter(c => !c.thua);
  SO_DO = { html: chu_giai + hinh, tom, bang, canh_bao: cb, dien: dc > 0 ? { dc, ac: k.may.reduce((a, m) => a + m.kw, 0), tam: chuoi.reduce((a, c) => a + c.tam, 0), chuoi: chuoi.length, ds_chuoi: chuoi.map(c => c.tam), moi_mppt: k.chuoi_moi_mppt } : null };
  document.dispatchEvent(new Event('so-do-xong'));
}

function ve() {
  veThongSo();
  $('bt-mai-luu').innerHTML = S.ds_mai.map((m, i) => `<label class="danh-dau"><input type="checkbox" data-i="${i}"${m.dung !== false ? ' checked' : ''}><span>${esc(m.ten)}: ${so(m.tam)} tấm, ${so(m.dung_duoc_m2)} m² dùng được (${m.nguon === 'ban_do' ? 'vẽ trên bản đồ' : 'từ ảnh'})</span></label>`).join('');
  if (!$('bt-mai-tay').contains(document.activeElement)) veMaiTay();
  tinh();
}
const tinhSau = () => { luu(); clearTimeout(hen); hen = setTimeout(ve, 250); };

export function khoiTao() {
  khaoSat();
  $('ks-ds').addEventListener('change', e => { S.khao_sat[e.target.dataset.i] = e.target.checked; luu(); khaoSat(); });
  $('ks-xoa').onclick = () => { S.khao_sat = {}; luu(); khaoSat(); };
  $('ks-anh').addEventListener('change', e => {
    for (const f of e.target.files) if (f.type.startsWith('image/')) { const i = new Image(); i.src = URL.createObjectURL(f); i.alt = f.name; $('ks-luoi-anh').append(i); }
    e.target.value = '';
  });
  for (const [id, k] of [['bt-tmin', 'bt_tmin'], ['bt-tmax', 'bt_tmax'], ['bt-dcac', 'bt_dcac']]) {
    $(id).addEventListener('input', e => { if (e.target.value === '' || !e.target.checkValidity()) return; S[k] = Number(e.target.value); tinhSau(); });
  }
  $('bt-L').onchange = e => { S.bt_L = Number(e.target.value); luu(); tinh(); };
  $('bt-lech').onchange = e => { S.bt_lech = e.target.checked; luu(); tinh(); };
  $('bt-de-xuat').addEventListener('click', e => {
    const b = e.target.closest('[data-l]');
    if (b) { S.bt_L = Number(b.dataset.l); S.bt_lech = !!b.dataset.lech; luu(); tinh(); }
  });
  $('bt-theo').onchange = e => { S.bt_theo = e.target.value; tinhSau(); };
  $('bt-pin').addEventListener('input', e => {
    const k = e.target.dataset.k, v = Number(e.target.value), ma = tamPin().ma;
    if (!k || e.target.value === '' || !isFinite(v)) return;
    S.dien_pin[ma] = { ...(S.dien_pin[ma] || {}), [k]: v };
    tinhSau();
  });
  $('bt-inv').addEventListener('input', e => {
    const k = e.target.dataset.k, ma = e.target.dataset.inv, v = Number(e.target.value);
    if (!k || !ma || e.target.value === '' || !(v >= 0)) return;
    S.dien_inv[ma] = { ...(S.dien_inv[ma] || {}), [k]: ['mppt', 'day'].includes(k) ? Math.max(1, Math.round(v)) : v };
    tinhSau();
  });
  $('bt-inv').addEventListener('click', e => { const ma = e.target.dataset.lai; if (ma) { delete S.dien_inv[ma]; luu(); ve(); } });
  $('bt-mai-luu').addEventListener('change', e => { S.ds_mai[e.target.dataset.i].dung = e.target.checked; luu(); tinh(); });
  $('bt-them').onclick = () => { S.mai_tay.push({ ten: 'Mái ' + (S.ds_mai.length + S.mai_tay.length + 1), dai: 12, rong: 8, tc: tcHienTai() }); luu(); veMaiTay(); tinh(); };
  $('bt-mai-tay').addEventListener('input', e => {
    const { i, k } = e.target.dataset, v = k === 'ten' ? e.target.value : Number(e.target.value);
    if (k !== 'ten' && !(v >= .5)) return;
    S.mai_tay[i][k] = v; luu(); tinh();
  });
  $('bt-mai-tay').addEventListener('click', e => { const i = e.target.dataset.xoa; if (i != null) { S.mai_tay.splice(i, 1); luu(); veMaiTay(); tinh(); } });
  khiCoKetQua(ve);
}
