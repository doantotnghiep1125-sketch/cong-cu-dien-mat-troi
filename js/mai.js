// Tab 3: diện tích mái từ ảnh vệ tinh
import { $, S, KQ, esc, so, gon, goi, guiFile, dauXep, tamPin, the, canhBao, tuyChon, taiExcel, doi, khiCoKetQua } from './chung.js';
import { bangKhaoSat } from './hien-truong.js';
import { MAU_CANH, laCi, bangExcelTieuChuan, bangKiem, chonCanh, chonVat, tcHienTai, tenTc, tomKiem } from './tieu-chuan.js';

let A = null;             // ảnh đang mở: {anh, rong, cao, img}
let cong_cu = 'thuoc', thuoc = [], dinh = [], vat = [], vat_tt = [], vat_dang = [], canh = null, kq = null, hen, luot = 0;
const HUONG_DAN = {
  thuoc: 'Bấm hai đầu của một đoạn đã biết chiều dài thật, nên chọn cạnh dài nhất. Nếu không biết, dùng vĩ độ và mức zoom bên dưới.',
  tu_dong: 'Bấm một điểm ở giữa mái. Chương trình loang ra vùng cùng màu; nếu sai, đổi độ nhạy hoặc chọn từng góc.',
  dinh: 'Bấm lần lượt từng góc mái theo một chiều.',
  vat: 'Bấm các góc của cửa lấy sáng, quạt thông gió…, rồi bấm Xong vật cản. Bấm vào vật cản đã khoanh để xóa.',
};

const mpp = () => {
  if (S.ti_le === 'nhap') return S.mpp > 0 ? S.mpp : null;
  if (S.ti_le === 'zoom') return 156543.03392 * Math.cos(S.vi_do * Math.PI / 180) / 2 ** S.zoom / (S.he_so_anh || 1);
  const d = thuoc.length === 2 ? Math.hypot(thuoc[0][0] - thuoc[1][0], thuoc[0][1] - thuoc[1][1]) : 0;
  return d >= 5 && S.thuoc_m > 0 ? S.thuoc_m / d : null;
};

function ve() {
  if (!A) return;
  const c = $('mai-anh'), x = c.getContext('2d'), net = Math.max(2, Math.max(A.rong, A.cao) / 450);
  x.drawImage(A.img, 0, 0);
  if (kq) {
    if (kq.loi) { x.fillStyle = 'rgba(165,214,167,.6)'; for (const v of kq.loi) { x.beginPath(); for (const r of v) { r.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); } x.fill('evenodd'); } }
    x.lineWidth = Math.max(1, net / 3);
    x.fillStyle = 'rgba(34,53,79,.9)'; x.strokeStyle = '#aebfd4';
    for (const o of kq.o) { x.beginPath(); o.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); x.stroke(); }
    x.strokeStyle = '#ff8f00';
    for (const m of kq.mang || []) { x.lineWidth = net * (m.loai === 'gom' ? 1.3 : 0.8); x.beginPath(); m.duong.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); }
  }
  if (kq?.cam) { x.fillStyle = 'rgba(255,82,82,.13)'; for (const v of kq.cam) { x.beginPath(); for (const r of v) { r.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); } x.fill('evenodd'); } }
  const duong = (d, mau, kin) => {
    x.strokeStyle = x.fillStyle = mau; x.lineWidth = net;
    x.beginPath(); d.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); if (kin) x.closePath(); x.stroke();
    for (const [a, b] of d) { x.beginPath(); x.arc(a, b, net * 1.8, 0, 7); x.fill(); }
  };
  duong(dinh, '#ffab00', dinh.length > 2);
  if (kq?.canh?.length === dinh.length) dinh.forEach((p, i) => {
    const q = dinh[(i + 1) % dinh.length], g = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    x.strokeStyle = MAU_CANH[kq.canh[i]]; x.lineWidth = net * 1.6;
    x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.stroke();
    x.font = `700 ${net * 7}px "Segoe UI", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = net * 1.5; x.strokeStyle = '#000'; x.fillStyle = '#fff';
    x.strokeText(i + 1, ...g); x.fillText(i + 1, ...g);
  });
  vat.forEach(v => duong(v, '#e62828', true));
  duong(vat_dang, '#e62828', false);
  duong(thuoc, '#00dc5a', false);
}

function capNhat() {
  if (!A) return;
  document.querySelectorAll('#mai-cong-cu button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === cong_cu)));
  $('mai-huong-dan').textContent = HUONG_DAN[cong_cu];
  $('mai-o-nhay').hidden = cong_cu !== 'tu_dong';
  $('mai-xong-vat').disabled = vat_dang.length < 3;
  $('mai-o-loai-vat').hidden = cong_cu !== 'vat';
  $('mai-goi-y-vat').disabled = dinh.length < 3 || !mpp();
  const m = mpp();
  $('mai-ti-le').textContent = m ? `Tỉ lệ: ${so(m, 4)} m/pixel. Cả ảnh rộng ${so(m * A.rong)} m.` : 'Chưa có tỉ lệ. Chọn công cụ Đo tỉ lệ rồi bấm hai điểm trên ảnh.';
  clearTimeout(hen);
  if (!m || dinh.length < 3) { luot++; kq = null; $('mai-ket-qua').hidden = true; $('mai-canh').innerHTML = ''; ve(); return; }
  ve();
  hen = setTimeout(async () => {
    const toi = ++luot;
    try {
      const r = await goi('mai/tinh', { ...hinhMai(m), bac: S.bac, tam: tamPin() });
      if (toi !== luot) return;
      kq = r;
      $('mai-so').innerHTML = the([['Diện tích mái (theo mặt dốc)', so(r.mai_m2) + ' m²'], ['Phần dùng được', so(r.dung_duoc_m2) + ' m²'], [`Số tấm ${tamPin().w} Wp xếp được`, so(r.tam) + ' tấm'], ['Công suất tối đa', so(r.kwp, 1) + ' kWp', 'noi']]);
      $('mai-kiem').innerHTML = r.kiem ? bangKiem(r.kiem) : '';
      $('mai-canh').innerHTML = (r.canh || []).map((c, i) => `<span><i style="background:${MAU_CANH[c]}"></i>Cạnh ${i + 1}<select data-canh="${i}" aria-label="Loại cạnh ${i + 1}">${chonCanh(c)}</select></span>`).join('');
      const cu = $('mai-huong').selectedIndex;
      $('mai-huong').innerHTML = tuyChon(r.huong.map(h => [h.homer, `${so(h.tu_bac)}° tính từ Bắc (HOMER azimuth ${so(h.homer)}°)`]), r.huong[cu > 0 ? 1 : 0].homer);
      $('mai-ket-qua').hidden = false;
    } catch (e) {
      if (toi !== luot) return;
      kq = null;
      $('mai-ket-qua').hidden = true;
      $('mai-huong-dan').textContent = e.message;
    }
    ve();
  }, 200);
}
const hinhMai = m => ({ dinh, vat_can: vat, mpp: m, nghieng: S.nghieng, lui_bien: S.lui_bien, noc: S.noc, hang: S.hang,
  kieu: 'doc', vi_do: S.toa_do?.vi ?? S.vi_do, bac: S.bac, tc: tcHienTai(), tu_do: !laCi(), khe: .02, canh, vat_tt });
const trong = (v, p) => v.reduce((t, a, i) => { const b = v[(i + 1) % v.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] ? !t : t; }, false);
const loaiVat = () => ({ loai: $('mai-loai-vat').value || 'khac', cao: $('mai-cao-vat').value === '' ? '' : Math.max(0, Number($('mai-cao-vat').value)) });

async function bam(e) {
  const b = e.target.getBoundingClientRect(), p = [(e.clientX - b.left) * A.rong / b.width, (e.clientY - b.top) * A.cao / b.height];
  if (cong_cu === 'thuoc') { thuoc = thuoc.length === 2 ? [p] : [...thuoc, p]; S.ti_le = 'do'; doi(); if (thuoc.length === 2) cong_cu = 'tu_dong'; }
  else if (cong_cu === 'dinh') { dinh = [...dinh, p]; canh = null; }
  else if (cong_cu === 'vat') {
    const k = vat_dang.length ? -1 : vat.findIndex(v => trong(v, p));
    if (k >= 0) { vat = vat.filter((_, i) => i !== k); vat_tt = vat_tt.filter((_, i) => i !== k); } else vat_dang = [...vat_dang, p];
  }
  else {
    try { dinh = (await goi('mai/khoanh', { anh: A.anh, diem: p, do_nhay: Number($('mai-nhay').value) })).dinh; canh = null; } catch (l) { $('mai-huong-dan').textContent = l.message; return; }
  }
  capNhat();
}

export function veDanhSach() {
  const r = KQ.r;
  $('mai-o-ds').hidden = !S.ds_mai.length;
  if (!S.ds_mai.length) return;
  const n = S.ds_mai.reduce((a, m) => a + m.tam, 0), k = S.ds_mai.reduce((a, m) => a + m.kwp, 0), chua = S.ds_mai.reduce((a, m) => a + (m.tam_max ?? m.tam), 0);
  $('mai-ds').innerHTML = '<tr><th>Mái</th><th class="so">Diện tích (m²)</th><th class="so">Dùng được (m²)</th><th class="so">Nghiêng</th><th class="so">HOMER azimuth</th><th class="so">Số tấm</th><th class="so">Mái chứa được</th><th class="so">kWp</th><th>Tiêu chuẩn</th><th></th></tr>' + S.ds_mai.map((m, i) =>
    `<tr><td>${esc(m.ten)}</td><td class="so">${so(m.mai_m2)}</td><td class="so">${so(m.dung_duoc_m2)}</td><td class="so">${gon(m.kieu === 'bang' ? m.nghieng_tam : m.nghieng)}°</td><td class="so">${so(m.homer)}°</td><td class="so">${so(m.tam)}</td><td class="so">${so(m.tam_max ?? m.tam)}</td><td class="so">${so(m.kwp, 1)}</td><td>${m.tc ? `${esc(tenTc(m.tc.loai))}<br>${tomKiem(m.kiem)}` : 'Không áp'}</td><td><button class="nut" data-xoa="${i}">Xóa</button></td></tr>`).join('')
    + `<tr><th>Cộng</th><th class="so">${so(S.ds_mai.reduce((a, m) => a + m.mai_m2, 0))}</th><th class="so">${so(S.ds_mai.reduce((a, m) => a + m.dung_duoc_m2, 0))}</th><th></th><th></th><th class="so">${so(n)}</th><th class="so">${so(chua)}</th><th class="so">${so(k, 1)}</th><th></th><th></th></tr>`;
  $('mai-so-sanh').innerHTML = !r || r.trong ? '' : r.tam > n ? canhBao([r.tam > chua ? `Đang chọn ${so(r.tam)} tấm nhưng các mái đã lưu chỉ chứa được ${so(chua)} tấm.` : `Đang chọn ${so(r.tam)} tấm nhưng mới xếp ${so(n)} tấm; các mái chứa được ${so(chua)} tấm. Bấm "Xếp lại mọi mái" để xếp cho đủ.`]) : canhBao([n === r.tam ? `Các mái đã lưu xếp đúng ${so(r.tam)} tấm đang chọn.` : `Các mái đã lưu đủ chỗ cho ${so(r.tam)} tấm đang chọn (đang xếp ${so(n)} tấm).`], 'la');
}

/** Đổi model tấm pin thì tính lại sức chứa của các mái đã lưu. */
async function tinhLaiMaiDaLuu() {
  const p = tamPin();
  let co_doi = false;
  for (const m of [...S.ds_mai]) {
    const dau = dauXep(!!(m.tc || m.tu_do), p);
    if (m.theo_tam === dau) continue;
    try { const r = await goi('mai/tinh', { ...m, bo: [], tam: p }); ghiKetQua(m, r, dau); co_doi = true; } catch { break; }
  }
  if (co_doi) doi();                       // bản đồ, sơ đồ chuỗi và HOMER lấy lại kết quả mới
}

/** Ghi kết quả xếp mới vào mái đã lưu. */
function ghiKetQua(m, r, dau) {
  Object.assign(m, { tam: r.tam, kwp: r.kwp, dung_duoc_m2: r.dung_duoc_m2, bo: r.bo, theo_tam: dau });
  if (r.tu_do) Object.assign(m, { bo_tay: false, tam_max: r.tong_o, kwp_max: r.kwp_toi_da });
  if (r.kiem) Object.assign(m, { bo_tay: false, kiem: r.kiem, mang_m: r.mang_m, so_nhom: r.nhom.length, tam_max: r.tong_o, kwp_max: r.kwp_toi_da });
}
/** Hai mặt dốc của cùng một mái: tách ra từ một hình vẽ, hoặc cùng diện tích và quay lưng vào nhau. */
const haiMat = (m, n) => m.cap && m.cap === n.cap || Math.abs(Math.abs(m.homer - n.homer) - 180) < 3 && Math.abs(m.mai_m2 / n.mai_m2 - 1) < 0.03;
/** Xếp lại mọi mái theo loại công trình đang chọn (C&I thì áp tiêu chuẩn) và chia số tấm ở tab 2 lần lượt vào từng mái. */
async function xepLaiMoiMai() {
  const p = tamPin(), dau = dauXep(true, p), tc = tcHienTai(), thua = [];
  let con = KQ.r && !KQ.r.trong ? KQ.r.tam : null, ghi = 'Đã xếp lại các mái.';
  $('mai-xep-lai').disabled = true;
  try {
    for (const [i, m] of S.ds_mai.entries()) {
      if (m.dung === false) continue;
      const doi_mat = tc && con > 0 && S.ds_mai.some((n, j) => j > i && n.dung !== false && haiMat(m, n));      // hai mặt của một nhà xưởng: chia đều
      if (con === 0) { m.dung = false; thua.push(m.ten); continue; }
      const y = { ...m, tc, tu_do: !tc, canh: tc && m.tc ? m.canh : null, xep: tc && m.tc ? m.xep : null, can: doi_mat ? Math.ceil(con / 2) : con ?? 0, bo: [] };
      const r = await goi('mai/tinh', { ...y, tam: p });
      if (!tc) for (const k of ['kiem', 'mang_m', 'so_nhom']) delete m[k];
      Object.assign(m, { tc, tu_do: !tc, canh: y.canh, xep: y.xep, can: y.can, muc: 'can' });
      ghiKetQua(m, r, dau);
      if (con != null) con = Math.max(0, con - r.tam);
    }
    if (thua.length) ghi = `Các mái trước đã đủ số tấm nên không dùng: ${thua.join(', ')}. Muốn dùng lại thì chọn lại mái đó ở tab 5.`;
  } catch (e) { ghi = e.message; }
  $('mai-xep-lai').disabled = false;
  $('mai-xep-ghi').textContent = ghi;
  doi();
}

/** Tab 6: dùng hết sức chứa của mái. Tính lại số tấm, inverter, báo giá trước rồi mới xếp lại mái và chia chuỗi. */
let choKetQua = null;
export async function dungHetMai() {
  S.so_tam = sucChua();
  S.inv_tay = false;                       // chọn lại inverter theo công suất mới
  await new Promise(xong => { choKetQua = xong; doi(); });
  await xepLaiMoiMai();
}
/** Số tấm tối đa của các mái đang dùng. */
export const sucChua = () => Math.max(1, S.ds_mai.reduce((a, m) => a + (m.dung === false ? 0 : m.tam_max ?? m.tam), 0));

/** Mở một ảnh để đo. da_co_ti_le: ảnh chụp từ bản đồ, không cần đo tỉ lệ nữa. */
export async function moAnh(f, da_co_ti_le = false) {
    try {
      const a = await guiFile('mai/anh', f), img = new Image(), url = URL.createObjectURL(f);
      img.src = url;
      await img.decode();
      URL.revokeObjectURL(url);
      if (img.naturalWidth !== a.rong) { a.rong = img.naturalWidth; a.cao = img.naturalHeight; }
      A = { ...a, img };
    } catch (l) { return alert(l.message); }
    $('mai-anh').width = A.rong; $('mai-anh').height = A.cao;
    thuoc = []; dinh = []; vat = []; vat_tt = []; canh = null; vat_dang = []; cong_cu = da_co_ti_le ? 'tu_dong' : 'thuoc';
    doi();
    $('mai-lam').hidden = false;
    $('mai-o-anh').open = true;
    $('mai-ten').value = 'Mái ' + (S.ds_mai.length + 1);
    capNhat();
}

export function khoiTao() {
  $('mai-file').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (S.ti_le === 'zoom') S.ti_le = 'do';        // ảnh tự chọn không dùng tỉ lệ của bản đồ lần trước
    moAnh(f);
  });
  $('mai-anh').addEventListener('click', bam);
  $('mai-cong-cu').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cong_cu = b.dataset.v; if (cong_cu !== 'vat') vat_dang = []; capNhat(); } });
  $('mai-nhay').addEventListener('input', e => { e.target.nextElementSibling.textContent = e.target.value; });
  $('mai-lui').onclick = () => {
    if (cong_cu === 'thuoc') thuoc = thuoc.slice(0, -1);
    else if (cong_cu === 'vat') { if (vat_dang.length) vat_dang = vat_dang.slice(0, -1); else { vat = vat.slice(0, -1); vat_tt = vat_tt.slice(0, -1); } } else { dinh = dinh.slice(0, -1); canh = null; }
    capNhat();
  };
  $('mai-xong-vat').onclick = () => { vat = [...vat, vat_dang]; vat_tt = [...vat_tt, loaiVat()]; vat_dang = []; capNhat(); };
  $('mai-loai-vat').innerHTML = chonVat('khac');
  $('mai-goi-y-vat').onclick = async () => {
    let ghi;
    try {
      const r = await goi('mai/vat-can', { anh: A.anh, dinh, mpp: mpp() });
      const moi = r.vat.filter(v => !vat.some(w => trong(w, [0, 1].map(k => v.dinh.reduce((a, p) => a + p[k], 0) / 4))));
      vat = [...vat, ...moi.map(v => v.dinh)]; vat_tt = [...vat_tt, ...moi.map(v => ({ loai: v.loai, cao: '' }))];
      cong_cu = 'vat';
      ghi = moi.length ? `Đã thêm ${moi.length} chỗ khác màu nền mái, trong đó ${moi.filter(v => v.toi).length} chỗ tối có thể chỉ là bóng đổ. Bấm vào chỗ không phải vật cản để xóa.` : 'Không thấy chỗ nào khác màu rõ trên mái.';
      capNhat();
    } catch (l) { ghi = l.message; }
    $('mai-huong-dan').textContent = ghi;
  };
  $('mai-canh').addEventListener('change', e => { const k = e.target.dataset.canh; if (k != null) { canh = [...kq.canh]; canh[k] = e.target.value; capNhat(); } });
  $('mai-xep-lai').onclick = xepLaiMoiMai;
  document.addEventListener('doi-tieu-chuan', () => { canh = null; capNhat(); });
  $('mai-xoa').onclick = () => { dinh = []; vat = []; vat_tt = []; canh = null; vat_dang = []; capNhat(); };
  $('mai-luu').onclick = () => {
    const p = tamPin();
    S.ds_mai.push({ ...structuredClone(hinhMai(mpp())), ten: $('mai-ten').value.trim() || 'Mái ' + (S.ds_mai.length + 1), homer: Number($('mai-huong').value), mai_m2: kq.mai_m2, dung_duoc_m2: kq.dung_duoc_m2, tam: kq.tam, kwp: kq.kwp, dung: true, theo_tam: dauXep(true, p), mang_m: kq.mang_m, kiem: kq.kiem, so_nhom: kq.nhom?.length, tam_max: kq.tong_o, kwp_max: kq.kwp_toi_da });
    dinh = []; vat = []; vat_tt = []; canh = null; vat_dang = []; cong_cu = 'tu_dong';
    $('mai-ten').value = 'Mái ' + (S.ds_mai.length + 1);
    doi(); capNhat();
  };
  $('mai-ds').addEventListener('click', e => { const i = e.target.dataset.xoa; if (i != null) { S.ds_mai.splice(i, 1); doi(); } });
  $('mai-gioi-han').onclick = () => { S.so_tam = sucChua(); doi(); };
  $('mai-excel').onclick = () => taiExcel('dien_tich_mai.xlsx', { 'Mai': [['Mái', 'Diện tích (m²)', 'Dùng được (m²)', 'Độ nghiêng (°)', 'HOMER azimuth (°)', 'Số tấm', 'Công suất (kWp)'], ...S.ds_mai.map(m => [m.ten, +m.mai_m2.toFixed(1), +m.dung_duoc_m2.toFixed(1), m.nghieng, m.homer, m.tam, +m.kwp.toFixed(2)])], ...bangExcelTieuChuan(), ...bangKhaoSat() });
  khiCoKetQua(async () => { await tinhLaiMaiDaLuu(); veDanhSach(); capNhat(); choKetQua?.(); choKetQua = null; });
}
