// Hộp thoại "Thêm model từ datasheet", dùng ở phần chọn tấm pin, inverter và pin lưu trữ
import { $, S, esc, gon, goi, guiFile, canhBao, tuyChon, doi, tamPin, tamMoiDay } from './chung.js';

const TEN = { 'Tấm pin PV': 'Thêm tấm pin từ datasheet', 'Inverter': 'Thêm inverter từ datasheet', 'Pin lưu trữ BESS': 'Thêm pin lưu trữ từ datasheet' };
let loai = '', D = null, r = {}, luot = 0;

const o = (k, nhan, v, kieu = 'number') => `<label>${nhan}<input id="ds-${k}" type="${kieu}" ${kieu === 'number' ? 'min="0" step="any"' : 'maxlength="80"'} value="${esc(v)}"></label>`;

function mo(l) {
  loai = l; D = null; r = {}; luot++;
  $('ds-tieu-de').textContent = TEN[l];
  $('ds-tien-do').textContent = '';
  $('ds-ket-qua').hidden = true;
  $('ds-hop').showModal();
}

async function kiemTra() {
  const toi = ++luot;
  let k;
  try { k = await goi('datasheet/kiem-tra', { loai, so: r }); } catch (e) { $('ds-canh-bao').innerHTML = canhBao([e.message], 'do'); return; }
  if (toi !== luot) return;
  $('ds-canh-bao').innerHTML = k.loi.length ? canhBao([k.loi.join('. ') + '.']) : canhBao(['Các số khớp nhau. Bạn vẫn nên đối chiếu với datasheet gốc.'], 'la');
  $('ds-homer').innerHTML = '<tr><th>Thông số HOMER</th><th class="so">Giá trị</th><th>Đơn vị</th></tr>' + k.homer.map(([a, b, c]) => `<tr><td>${a}</td><td class="so">${gon(b)}</td><td>${c}</td></tr>`).join('');
  if (loai === 'Inverter' && r.vdc && !$('ds-tam').dataset.sua) $('ds-tam').value = tamMoiDay({ vdc: r.vdc }, tamPin());
}

function chonCot(i) {
  r = { ...D.model[i] };
  $('ds-bang').innerHTML = '<tr><th>Thông số</th><th class="so">Giá trị đọc được</th><th>Đơn vị</th></tr>' + D.truong.map(t => `<tr><td>${t.ten}</td><td class="so"><input type="number" step="any" data-k="${t.khoa}" value="${r[t.khoa] ?? ''}" aria-label="${t.ten}"></td><td>${t.don_vi}</td></tr>`).join('');
  const ten = D.ten.replace(/\.[^.]+$/, '');
  $('ds-them-o').innerHTML = loai === 'Inverter'
    ? o('ten', 'Tên hiển thị', ten, 'text') + o('gia', 'Đơn giá (đ/bộ)', 0)
      + `<label>Loại<select id="ds-he">${tuyChon([['luoi', 'Hòa lưới'], ['hybrid', 'Hybrid']], S.he)}</select></label><label>Số pha<select id="ds-pha">${tuyChon([['1', '1 pha'], ['3', '3 pha']], S.pha)}</select></label>`
      + o('day', 'Số dây mỗi MPPT', 1) + o('tam', 'Số tấm tối đa mỗi dây', 10)
    : o('ten', 'Tên hiển thị', ten, 'text') + o('gia', loai === 'Tấm pin PV' ? 'Đơn giá (đ/tấm)' : 'Đơn giá (đ/bộ)', 0);
  $('ds-tam')?.addEventListener('input', e => { e.target.dataset.sua = '1'; });
  kiemTra();
}

function them() {
  const ten = $('ds-ten').value.trim() || 'Model mới', gia = Number($('ds-gia').value) || 0, ma = 'RIENG_' + Date.now(), thieu = [];
  const can = (k, t) => { if (!(r[k] > 0)) thieu.push(t); return r[k]; };
  let m;
  if (loai === 'Tấm pin PV') {
    m = { ma, ten, gia, w: can('pmax', 'công suất Pmax'), dai: can('dai', 'chiều dài tấm'), rong: can('rong', 'chiều rộng tấm'), voc: r.voc, vmp: r.vmp, isc: r.isc, imp: r.imp, hieu_suat: r.eff, he_so_nhiet: r.tk, noct: r.noct };
  } else if (loai === 'Inverter') {
    const d = Math.max(1, Math.floor(Number($('ds-day').value)) || 1), t = Math.max(1, Math.floor(Number($('ds-tam').value)) || 10);
    m = { ma, ten, gia, he: $('ds-he').value, pha: Number($('ds-pha').value), kw: can('pac', 'công suất AC'), mppt: r.so_mppt || 1, day: d, tam: t, ...($('ds-tam').dataset.sua ? {} : { vdc: r.vdc }),
      thong_so: D.truong.filter(x => r[x.khoa] != null).map(x => `${x.ten}: ${gon(r[x.khoa])} ${x.don_vi}`).join('\n') };
  } else {
    m = { ma, ten, gia, kwh: can('kwh', 'năng lượng danh định'), dod: r.dod || (r.kwh_dung && r.kwh ? r.kwh_dung / r.kwh * 100 : 90), thong_so: D.truong.filter(x => r[x.khoa] != null).map(x => `${x.ten}: ${gon(r[x.khoa])} ${x.don_vi}`).join('\n') };
  }
  if (thieu.length) { $('ds-canh-bao').innerHTML = canhBao([`Chưa thêm được vì thiếu ${thieu.join(', ')}. Hãy nhập vào bảng trên.`], 'do'); $('ds-canh-bao').scrollIntoView({ block: 'center' }); return; }
  if (loai === 'Tấm pin PV') { S.rieng.tam_pin.push(m); S.ma_pin = ma; }
  else if (loai === 'Inverter') { S.rieng.inverter.push(m); S.he = m.he; S.pha = String(m.pha); S.inv = [{ ma, sl: Math.max(1, Math.ceil((+($('bg-kwp').dataset.kwp) || m.kw) / 1.3 / m.kw)) }]; S.inv_tay = true; }
  else { S.rieng.bess.push(m); S.bess = ma; S.bess_tay = false; S.he = 'hybrid'; }
  $('ds-hop').close();
  doi();
}

export function khoiTao() {
  document.querySelectorAll('[data-datasheet]').forEach(b => { b.onclick = () => mo(b.dataset.datasheet); });
  $('ds-file').addEventListener('change', async e => {
    const f = e.target.files[0], toi = ++luot;
    e.target.value = '';
    if (!f) return;
    $('ds-tien-do').textContent = `Đang đọc ${f.name}…`;
    $('ds-ket-qua').hidden = true;
    try {
      const k = await guiFile('datasheet', f, loai);
      if (toi !== luot) return;
      D = { ...k, ten: f.name };
      const chinh = { 'Tấm pin PV': ['pmax', 'W'], 'Inverter': ['pac', 'kW'], 'Pin lưu trữ BESS': ['kwh', 'kWh'] }[loai];
      $('ds-o-cot').hidden = D.model.length < 2;
      $('ds-cot').innerHTML = tuyChon(D.model.map((m, i) => [i, `Cột ${i + 1}: ${gon(m[chinh[0]])} ${chinh[1]}`]), D.model.length - 1);
      $('ds-chu').textContent = D.van_ban;
      $('ds-tien-do').textContent = `${f.name}, đọc bằng ${D.cach_doc}. Ô trống là không tìm thấy, hãy nhập tay.`;
      $('ds-ket-qua').hidden = false;
      chonCot(D.model.length - 1);
    } catch (l) { if (toi === luot) $('ds-tien-do').textContent = l.message; }
  });
  $('ds-cot').addEventListener('change', e => chonCot(Number(e.target.value)));
  $('ds-bang').addEventListener('input', e => { r[e.target.dataset.k] = e.target.value === '' ? null : Number(e.target.value); kiemTra(); });
  $('ds-them').onclick = them;
}
