// Tab 5: khảo sát, ảnh công trình, sơ đồ bố trí tấm pin và chia dây
import { $, S, KQ, esc, so, gon, goi, tamPin, tamMoiDay, canhBao, luu, khiCoKetQua } from './chung.js';
import { invDangChon } from './bao-gia.js';

const VIEC = ['Đo chiều dài, chiều rộng từng mặt mái', 'Ghi hướng và độ dốc của mái', 'Tìm vật che nắng: cây, nhà cao, bồn nước, ăng-ten', 'Xem loại mái, kết cấu đỡ, chỗ rỉ sét hoặc dột',
  'Chọn chỗ đặt inverter, tủ điện và đo khoảng cách lên mái', 'Xác định điểm đấu nối và vị trí công tơ', 'Đo đường vận chuyển vật tư lên mái', 'Hỏi kế hoạch dùng điện sắp tới: xe điện, mở rộng sản xuất', 'Chụp ảnh mái, công tơ, tủ điện và tuyến dây'];
const MAU = ['#257de0', '#c2561a', '#0a8f76', '#8a5cc7', '#b0367a', '#6b7a12', '#3f6f9e', '#a3731a'];
export let SO_DO = null;          // {kq, html} để dùng lại trong Thuyết minh
let luot = 0;

function khaoSat() {
  $('ks-ds').innerHTML = VIEC.map((v, i) => `<label class="danh-dau"><input type="checkbox" data-i="${i}"${S.khao_sat[i] ? ' checked' : ''}><span>${v}</span></label>`).join('');
  $('ks-dem').textContent = `(${VIEC.filter((_, i) => S.khao_sat[i]).length}/${VIEC.length})`;
}

function cauHinhDay() {
  if (S.bt) return S.bt;
  const v = invDangChon();
  if (!v.length) return { mppt: 2, day: 1, tam: 10 };
  return { mppt: v.reduce((a, x) => a + x.v.mppt * x.sl, 0), day: Math.min(...v.map(x => x.v.day)), tam: Math.min(...v.map(x => tamMoiDay(x.v))) };
}

function veMaiTay() {
  $('bt-mai-tay').innerHTML = S.mai_tay.map((m, i) => `<div class="dong"><label class="rong">Tên mặt mái<input data-i="${i}" data-k="ten" value="${esc(m.ten)}" maxlength="60"></label><label>Dài (m)<input type="number" min="0.5" step="0.1" data-i="${i}" data-k="dai" value="${m.dai}"></label><label>Rộng (m)<input type="number" min="0.5" step="0.1" data-i="${i}" data-k="rong" value="${m.rong}"></label><button class="nut" data-xoa="${i}">Bỏ</button></div>`).join('');
}

/** Vẽ một mái thành SVG, đúng tỉ lệ, kích thước tính bằng mét. */
function veMai(m, soMai) {
  const le = Math.max(m.rong, m.cao) * .02, c = Math.max(m.rong, m.cao) / 800, d = p => p.map(a => a.join(',')).join(' ');
  let truoc = -1, nhan = '';
  const o = m.o.map(x => {
    if (x.day !== truoc) { truoc = x.day; const [a, b] = [0, 1].map(k => x.d.reduce((s, p) => s + p[k], 0) / 4); nhan += `<text x="${a}" y="${b}" font-size="${Math.min(.7, 15 * c + .2)}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-weight="600">${x.day + 1}</text>`; }
    return `<polygon points="${d(x.d)}" fill="${MAU[x.day % MAU.length]}" stroke="#fff" stroke-width="${.8 * c}"><title>Dây ${x.day + 1}</title></polygon>`;
  }).join('');
  return `<div class="so-do"><p><b>${esc(m.ten)}</b>: ${so(m.dat)} tấm đã xếp, sức chứa ${so(m.cho)} tấm</p><svg viewBox="${-le} ${-le} ${m.rong + 2 * le} ${m.cao + 2 * le}" style="max-height:520px" role="img" aria-label="Sơ đồ ${esc(m.ten)}"><polygon points="${d(m.dinh)}" fill="#f0f1eb" stroke="#0c447c" stroke-width="${2 * c}"/>${o}${m.vat_can.map(v => `<polygon points="${d(v)}" fill="#9c2b2b" opacity=".75"/>`).join('')}${nhan}</svg></div>`;
}

async function tinh() {
  const r = KQ.r, toi = ++luot;
  const dung = [...S.ds_mai.filter(m => m.dung !== false), ...S.mai_tay.map(m => ({ ...m, lui_bien: S.lui_bien }))], c = cauHinhDay();
  SO_DO = null;
  if (!r || r.trong || !dung.length) {
    $('bt-so-do').innerHTML = '';
    $('bt-ket-qua').innerHTML = canhBao([!r || r.trong ? 'Nhập dữ liệu ở tab 1 để có số tấm cần xếp.' : 'Chưa có mái nào. Hãy lưu mái ở tab 4 hoặc thêm mái nhập tay.']);
    return;
  }
  let k;
  try { k = await goi('bo-tri', { so_tam: r.tam, tam: tamPin(), mppt: c.mppt, day_moi_mppt: c.day, tam_moi_day: c.tam, mai: dung }); } catch (e) { if (toi === luot) { $('bt-ket-qua').innerHTML = canhBao([e.message], 'do'); $('bt-so-do').innerHTML = ''; } return; }
  if (toi !== luot) return;
  const cb = [];
  if (k.thieu) cb.push(`Không đủ chỗ: cần ${so(k.can)} tấm, các mái chỉ xếp được ${so(k.tong_cho)} tấm, còn thiếu ${so(k.thieu)} tấm.`);
  if (k.vuot_day) cb.push(`Cần ${k.day.length} dây nhưng inverter chỉ nhận ${k.toi_da_day} dây (${c.mppt} MPPT × ${c.day} dây). Hãy thêm inverter hoặc chọn loại nhiều MPPT hơn.`);
  if (k.day_ngan.length) cb.push(`Dây số ${k.day_ngan.join(', ')} quá ngắn, điện áp có thể thấp hơn dải MPPT. Hãy đổi số tấm hoặc bỏ bớt mái nhỏ.`);
  const tom = `${so(k.can - k.thieu)} tấm chia thành ${k.day.length} dây trên ${k.toi_da_day} dây inverter nhận được.`;
  // gộp các dây giống nhau để không liệt kê quá dài
  const nhom = new Map();
  k.day.forEach((d, i) => { const g = `${d.mai}|${d.tam}`; nhom.set(g, [...(nhom.get(g) || []), i + 1]); });
  const bang = '<table class="bang"><tr><th>Mái</th><th>Dây số</th><th class="so">Số tấm mỗi dây</th><th class="so">Voc của dây</th></tr>' + [...nhom].map(([g, ds]) => {
    const [m, n] = g.split('|').map(Number);
    return `<tr><td>${esc(k.mai[m].ten)}</td><td>${ds.length > 2 && ds.at(-1) - ds[0] === ds.length - 1 ? `${ds[0]} đến ${ds.at(-1)}` : ds.join(', ')}</td><td class="so">${n}</td><td class="so">${tamPin().voc ? so(n * tamPin().voc) + ' V' : ''}</td></tr>`;
  }).join('') + '</table>';
  $('bt-ket-qua').innerHTML = canhBao(cb) + (cb.length ? '' : canhBao([tom], 'la')) + `<div class="cuon">${bang}</div>`;
  const hinh = k.mai.filter(m => m.dat).map(veMai).join('');
  $('bt-so-do').innerHTML = hinh + (hinh ? '<p class="ghi-chu">Mỗi màu và số là một dây. Vùng đỏ là vật cản. Mái lấy từ ảnh vẽ theo hình chiếu từ trên xuống.</p>' : '');
  SO_DO = { html: hinh, tom, bang, canh_bao: cb };
  document.dispatchEvent(new Event('so-do-xong'));
}

function ve() {
  const c = cauHinhDay(), v = invDangChon();
  for (const [id, k] of [['bt-mppt', 'mppt'], ['bt-day', 'day'], ['bt-tam', 'tam']]) if (document.activeElement !== $(id)) $(id).value = c[k];
  $('bt-tu-dong').hidden = !S.bt;
  $('bt-nguon').textContent = S.bt ? 'Đang dùng số nhập tay.' : v.length ? `Lấy theo ${v.map(x => x.v.ten + (x.sl > 1 ? ` × ${x.sl}` : '')).join(', ')}.${v.some(x => !x.v.vdc) ? ' Số tấm mỗi dây là ước tính theo danh mục, hãy đối chiếu datasheet.' : ''}` : '';
  $('bt-mai-luu').innerHTML = S.ds_mai.map((m, i) => `<label class="danh-dau"><input type="checkbox" data-i="${i}"${m.dung !== false ? ' checked' : ''}><span>${esc(m.ten)}, ${so(m.dung_duoc_m2)} m² dùng được (từ ảnh vệ tinh)</span></label>`).join('');
  if (!$('bt-mai-tay').contains(document.activeElement)) veMaiTay();
  tinh();
}

export function khoiTao() {
  khaoSat();
  $('ks-ds').addEventListener('change', e => { S.khao_sat[e.target.dataset.i] = e.target.checked; luu(); khaoSat(); });
  $('ks-xoa').onclick = () => { S.khao_sat = {}; luu(); khaoSat(); };
  $('ks-anh').addEventListener('change', e => {
    for (const f of e.target.files) if (f.type.startsWith('image/')) { const i = new Image(); i.src = URL.createObjectURL(f); i.alt = f.name; $('ks-luoi-anh').append(i); }
    e.target.value = '';
  });
  for (const [id, k] of [['bt-mppt', 'mppt'], ['bt-day', 'day'], ['bt-tam', 'tam']]) $(id).addEventListener('input', e => { const n = Math.floor(Number(e.target.value)); if (n >= 1) { S.bt = { ...cauHinhDay(), [k]: n }; luu(); ve(); } });
  $('bt-tu-dong').onclick = () => { S.bt = null; luu(); ve(); };
  $('bt-mai-luu').addEventListener('change', e => { S.ds_mai[e.target.dataset.i].dung = e.target.checked; luu(); tinh(); });
  $('bt-them').onclick = () => { S.mai_tay.push({ ten: 'Mái ' + (S.ds_mai.length + S.mai_tay.length + 1), dai: 10, rong: 6 }); luu(); veMaiTay(); tinh(); };
  $('bt-mai-tay').addEventListener('input', e => {
    const { i, k } = e.target.dataset, v = k === 'ten' ? e.target.value : Number(e.target.value);
    if (k !== 'ten' && !(v >= .5)) return;
    S.mai_tay[i][k] = v; luu(); tinh();
  });
  $('bt-mai-tay').addEventListener('click', e => { const i = e.target.dataset.xoa; if (i != null) { S.mai_tay.splice(i, 1); luu(); veMaiTay(); tinh(); } });
  khiCoKetQua(ve);
}
