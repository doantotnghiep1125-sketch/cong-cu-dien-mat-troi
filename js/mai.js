// Tab 4: diện tích mái từ ảnh vệ tinh
import { $, S, KQ, esc, so, gon, goi, guiFile, tamPin, the, canhBao, tuyChon, taiExcel, doi, khiCoKetQua } from './chung.js';

let A = null;             // ảnh đang mở: {anh, rong, cao, img}
let cong_cu = 'thuoc', thuoc = [], dinh = [], vat = [], vat_dang = [], kq = null, hen, luot = 0;
const HUONG_DAN = {
  thuoc: 'Bấm hai đầu của một đoạn đã biết chiều dài thật, nên chọn cạnh dài nhất. Nếu không biết, dùng vĩ độ và mức zoom bên dưới.',
  tu_dong: 'Bấm một điểm ở giữa mái. Chương trình loang ra vùng cùng màu; nếu sai, đổi độ nhạy hoặc chọn từng góc.',
  dinh: 'Bấm lần lượt từng góc mái theo một chiều.',
  vat: 'Bấm các góc của cửa lấy sáng, quạt thông gió…, rồi bấm Xong vật cản.',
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
    x.lineWidth = Math.max(1, net / 3);
    x.fillStyle = 'rgba(20,60,150,.62)'; x.strokeStyle = '#c4dbff';
    for (const o of kq.o) { x.beginPath(); o.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); x.stroke(); }
  }
  const duong = (d, mau, kin) => {
    x.strokeStyle = x.fillStyle = mau; x.lineWidth = net;
    x.beginPath(); d.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); if (kin) x.closePath(); x.stroke();
    for (const [a, b] of d) { x.beginPath(); x.arc(a, b, net * 1.8, 0, 7); x.fill(); }
  };
  duong(dinh, '#ffab00', dinh.length > 2);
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
  const m = mpp();
  $('mai-ti-le').textContent = m ? `Tỉ lệ: ${so(m, 4)} m/pixel. Cả ảnh rộng ${so(m * A.rong)} m.` : 'Chưa có tỉ lệ. Chọn công cụ Đo tỉ lệ rồi bấm hai điểm trên ảnh.';
  clearTimeout(hen);
  if (!m || dinh.length < 3) { luot++; kq = null; $('mai-ket-qua').hidden = true; ve(); return; }
  ve();
  hen = setTimeout(async () => {
    const toi = ++luot;
    try {
      const r = await goi('mai/tinh', { ...hinhMai(m), bac: S.bac, tam: tamPin() });
      if (toi !== luot) return;
      kq = r;
      $('mai-so').innerHTML = the([['Diện tích mái (theo mặt dốc)', so(r.mai_m2) + ' m²'], ['Phần dùng được', so(r.dung_duoc_m2) + ' m²'], [`Số tấm ${tamPin().w} Wp xếp được`, so(r.tam) + ' tấm'], ['Công suất tối đa', so(r.kwp, 1) + ' kWp', 'noi']]);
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
const hinhMai = m => ({ dinh, vat_can: vat, mpp: m, nghieng: S.nghieng, lui_bien: S.lui_bien, noc: S.noc, hang: S.hang });

async function bam(e) {
  const b = e.target.getBoundingClientRect(), p = [(e.clientX - b.left) * A.rong / b.width, (e.clientY - b.top) * A.cao / b.height];
  if (cong_cu === 'thuoc') { thuoc = thuoc.length === 2 ? [p] : [...thuoc, p]; S.ti_le = 'do'; doi(); if (thuoc.length === 2) cong_cu = 'tu_dong'; }
  else if (cong_cu === 'dinh') dinh = [...dinh, p];
  else if (cong_cu === 'vat') vat_dang = [...vat_dang, p];
  else {
    try { dinh = (await goi('mai/khoanh', { anh: A.anh, diem: p, do_nhay: Number($('mai-nhay').value) })).dinh; } catch (l) { $('mai-huong-dan').textContent = l.message; return; }
  }
  capNhat();
}

export function veDanhSach() {
  const r = KQ.r;
  $('mai-o-ds').hidden = !S.ds_mai.length;
  if (!S.ds_mai.length) return;
  const n = S.ds_mai.reduce((a, m) => a + m.tam, 0), k = S.ds_mai.reduce((a, m) => a + m.kwp, 0);
  $('mai-ds').innerHTML = '<tr><th>Mái</th><th class="so">Diện tích (m²)</th><th class="so">Dùng được (m²)</th><th class="so">Nghiêng</th><th class="so">HOMER azimuth</th><th class="so">Số tấm</th><th class="so">kWp</th><th></th></tr>' + S.ds_mai.map((m, i) =>
    `<tr><td>${esc(m.ten)}</td><td class="so">${so(m.mai_m2)}</td><td class="so">${so(m.dung_duoc_m2)}</td><td class="so">${gon(m.kieu === 'bang' ? m.nghieng_tam : m.nghieng)}°</td><td class="so">${so(m.homer)}°</td><td class="so">${so(m.tam)}</td><td class="so">${so(m.kwp, 1)}</td><td><button class="nut" data-xoa="${i}">Xóa</button></td></tr>`).join('')
    + `<tr><th>Cộng</th><th class="so">${so(S.ds_mai.reduce((a, m) => a + m.mai_m2, 0))}</th><th class="so">${so(S.ds_mai.reduce((a, m) => a + m.dung_duoc_m2, 0))}</th><th></th><th></th><th class="so">${so(n)}</th><th class="so">${so(k, 1)}</th><th></th></tr>`;
  $('mai-so-sanh').innerHTML = !r || r.trong ? '' : r.tam > n ? canhBao([`Đang chọn ${so(r.tam)} tấm nhưng các mái đã lưu chỉ xếp được ${so(n)} tấm.`]) : canhBao([`Các mái đã lưu đủ chỗ cho ${so(r.tam)} tấm đang chọn.`], 'la');
}

/** Đổi model tấm pin thì tính lại sức chứa của các mái đã lưu. */
async function tinhLaiMaiDaLuu() {
  const p = tamPin(), dau = [p.ma, p.dai, p.rong, p.w].join();
  for (const m of S.ds_mai) {
    if (m.theo_tam === dau) continue;
    try { const r = await goi('mai/tinh', { ...m, bo: [], tam: p }); Object.assign(m, { tam: r.tam, kwp: r.kwp, bo: [], theo_tam: dau }); } catch { return; }
  }
}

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
    thuoc = []; dinh = []; vat = []; vat_dang = []; cong_cu = da_co_ti_le ? 'tu_dong' : 'thuoc';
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
    else if (cong_cu === 'vat') { if (vat_dang.length) vat_dang = vat_dang.slice(0, -1); else vat = vat.slice(0, -1); } else dinh = dinh.slice(0, -1);
    capNhat();
  };
  $('mai-xong-vat').onclick = () => { vat = [...vat, vat_dang]; vat_dang = []; capNhat(); };
  $('mai-xoa').onclick = () => { dinh = []; vat = []; vat_dang = []; capNhat(); };
  $('mai-luu').onclick = () => {
    const p = tamPin();
    S.ds_mai.push({ ...structuredClone(hinhMai(mpp())), ten: $('mai-ten').value.trim() || 'Mái ' + (S.ds_mai.length + 1), homer: Number($('mai-huong').value), mai_m2: kq.mai_m2, dung_duoc_m2: kq.dung_duoc_m2, tam: kq.tam, kwp: kq.kwp, dung: true, theo_tam: [p.ma, p.dai, p.rong, p.w].join() });
    dinh = []; vat = []; vat_dang = []; cong_cu = 'tu_dong';
    $('mai-ten').value = 'Mái ' + (S.ds_mai.length + 1);
    doi(); capNhat();
  };
  $('mai-ds').addEventListener('click', e => { const i = e.target.dataset.xoa; if (i != null) { S.ds_mai.splice(i, 1); doi(); } });
  $('mai-gioi-han').onclick = () => { S.so_tam = Math.max(1, S.ds_mai.reduce((a, m) => a + m.tam, 0)); doi(); };
  $('mai-excel').onclick = () => taiExcel('dien_tich_mai.xlsx', { 'Mai': [['Mái', 'Diện tích (m²)', 'Dùng được (m²)', 'Độ nghiêng (°)', 'HOMER azimuth (°)', 'Số tấm', 'Công suất (kWp)'], ...S.ds_mai.map(m => [m.ten, +m.mai_m2.toFixed(1), +m.dung_duoc_m2.toFixed(1), m.nghieng, m.homer, m.tam, +m.kwp.toFixed(2)])] });
  khiCoKetQua(async () => { await tinhLaiMaiDaLuu(); veDanhSach(); capNhat(); });
}
