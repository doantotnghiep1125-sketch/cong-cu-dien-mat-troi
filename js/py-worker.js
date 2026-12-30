// Bản chạy trong trình duyệt: phần tính toán Python chạy ở đây bằng Pyodide, không cần máy chủ.
// Lần đầu trình duyệt tải Pyodide và thư viện từ CDN (khoảng 15-30 MB), những lần sau lấy từ bộ nhớ đệm.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

let san = null;
const bao = (phan, chu) => self.postMessage({ tien_do: { phan, chu } });

async function batDau() {
  bao(.12, 'Đang tải bộ tính toán');
  const py = await loadPyodide({ indexURL: PYODIDE });
  bao(.5, 'Đang nạp thư viện tính toán');
  await py.loadPackage(['numpy', 'micropip']);
  bao(.72, 'Đang nạp phần đọc và xuất Excel');
  await py.pyimport('micropip').install('openpyxl');
  bao(.84, 'Đang nạp danh mục thiết bị và biểu giá');
  const goc = new URL('../py/', self.location.href);
  const ds = await (await fetch(new URL('danh-sach.json', goc), { cache: 'no-cache' })).json();
  for (const f of ds.file) {
    const r = await fetch(new URL(f, goc), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`Không tải được ${f}`);
    const duong = '/app/' + f;
    py.FS.mkdirTree(duong.slice(0, duong.lastIndexOf('/')));
    py.FS.writeFile(duong, new Uint8Array(await r.arrayBuffer()));
  }
  py.runPython("import sys; sys.path.insert(0, '/app')");
  bao(.95, 'Đang tính lần đầu');
  self.postMessage({ thu_vien: performance.getEntriesByType('resource').map(x => x.name).filter(x => x.startsWith('https://')) });      // để sw.js giữ lại, dùng khi mất mạng
  return py.pyimport('xu_ly.trinh_duyet');
}

self.onmessage = async e => {
  const { id, duong, than, ten, loai, ocr } = e.data;
  try {
    san ??= batDau();
    let m;
    try { m = await san; } catch (l) { san = null; throw new Error('Không tải được phần tính toán (cần mạng ở lần mở đầu tiên): ' + (l?.message || l)); }
    const r = await m.goi(duong, new Uint8Array(than || new ArrayBuffer(0)), ten || 'file', loai || '', ocr || null);
    const ra = r.can_ocr ? { id, can_ocr: [...r.can_ocr] } : { id, ma: r.ma, than: r.than.buffer, kieu: r.kieu };
    self.postMessage(ra, ra.than ? [ra.than] : []);
  } catch (l) {
    self.postMessage({ id, loi: String(l?.message || l) });
  }
};
