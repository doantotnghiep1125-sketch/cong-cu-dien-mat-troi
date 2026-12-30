// Bản chạy trong trình duyệt: thay cho máy chủ. Gửi việc cho py-worker.js (Python chạy bằng Pyodide)
// và đọc chữ trên ảnh, PDF scan bằng Tesseract.js. Mọi file chỉ xử lý trên máy người dùng, không gửi đi đâu.
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js';
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/';

let W = null, so = 0, dangCho = 0, daSan = false;
const cho = new Map();

function oBao() {
  let o = document.getElementById('dang-tai');
  if (!o) {
    o = document.createElement('div');
    o.id = 'dang-tai';
    o.setAttribute('role', 'status');
    o.style.cssText = 'position:fixed;right:16px;bottom:42px;z-index:99;background:#08204d;color:#fff;border-radius:8px;padding:11px 16px;font-size:13.5px;box-shadow:0 10px 30px #06163a55;max-width:min(420px,90vw)';
    document.body.append(o);
  }
  return o;
}
function bao(chu) {
  const o = oBao();
  o.hidden = !chu;
  o.textContent = chu || '';
}

function may() {
  if (!W) {
    W = new Worker(new URL('./py-worker.js', import.meta.url), { type: 'module' });
    W.onmessage = e => {
      if (e.data.tien_do) return document.dispatchEvent(new CustomEvent('tien-do-tai', { detail: e.data.tien_do }));
      if (e.data.thu_vien) return document.dispatchEvent(new CustomEvent('thu-vien-tai', { detail: e.data.thu_vien }));
      const c = cho.get(e.data.id); cho.delete(e.data.id); c?.(e.data);
    };
    W.onerror = e => { for (const c of cho.values()) c({ loi: e.message || 'Phần tính toán bị dừng.' }); cho.clear(); W = null; };
  }
  return W;
}
function gui(viec) {
  dangCho++;
  if (!daSan && !document.getElementById('khoi-dong')) bao('Đang tải phần tính toán lần đầu (khoảng 15-30 MB, chỉ lần đầu). Vui lòng chờ...');
  return new Promise(xong => {
    const id = ++so;
    cho.set(id, r => {
      if (--dangCho === 0) bao('');
      if (!r.loi) daSan = true;
      xong(r);
    });
    may().postMessage({ ...viec, id });
  });
}

// ---------- Đọc chữ ảnh ----------
let mayDoc = null, pdfjs = null;
async function docChuCanvas(canvas) {
  if (!mayDoc) {
    mayDoc = (async () => {
      const T = (await import(TESSERACT)).default;
      return T.createWorker('vie');
    })();
  }
  let m;
  try { m = await mayDoc; } catch (l) { mayDoc = null; throw new Error('Không tải được bộ đọc chữ (cần mạng ở lần đầu): ' + (l?.message || l)); }
  const { data } = await m.recognize(canvas, { rotateAuto: true }, { blocks: true });
  const tu = [];
  let dong = 0;
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    dong++;
    for (const w of l.words || []) if (w.text?.trim()) tu.push([w.text, w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1, dong]);
  }
  return tu;
}
async function canvasAnh(du_lieu) {
  const a = await createImageBitmap(new Blob([du_lieu]), { imageOrientation: 'from-image' });
  // Tesseract đọc tốt nhất khi ảnh rộng khoảng 2400 pixel, xám và tăng tương phản (thử trên ảnh hóa đơn mẫu và hóa đơn thật)
  const k = Math.min(2.5, Math.max(1, 2400 / a.width));
  const c = document.createElement('canvas');
  c.width = Math.round(a.width * k); c.height = Math.round(a.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.filter = 'grayscale(1) contrast(1.4)';
  g.drawImage(a, 0, 0, c.width, c.height);
  return c;
}
async function canvasTrangPdf(du_lieu, i) {
  if (!pdfjs) {
    pdfjs = await import(PDFJS + 'pdf.min.mjs');
    // worker của pdf.js nằm ở tên miền khác: tạo worker từ một đoạn mã cùng tên miền rồi nạp nó vào
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([`import '${PDFJS}pdf.worker.min.mjs';`], { type: 'text/javascript' })), { type: 'module' });
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(du_lieu) }).promise;
  const trang = await pdf.getPage(i + 1);
  const v = trang.getViewport({ scale: 2.5 });            // như bản máy chủ
  const c = document.createElement('canvas');
  c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
  await trang.render({ canvas: c, viewport: v, background: 'white' }).promise;
  pdf.destroy();
  const x = document.createElement('canvas');            // xám, tăng tương phản như ảnh chụp
  x.width = c.width; x.height = c.height;
  const g = x.getContext('2d');
  g.filter = 'grayscale(1) contrast(1.4)';
  g.drawImage(c, 0, 0);
  return x;
}
async function docChu(du_lieu, khoa) {
  const ra = {};
  for (const [j, k] of khoa.entries()) {
    bao(`Đang đọc chữ trên ${k === 'anh' ? 'ảnh' : `trang ${Number(k) + 1} của PDF`}${khoa.length > 1 ? ` (${j + 1}/${khoa.length})` : ''}. Lần đầu cần tải bộ đọc chữ tiếng Việt...`);
    ra[k] = await docChuCanvas(k === 'anh' ? await canvasAnh(du_lieu) : await canvasTrangPdf(du_lieu, Number(k)));
  }
  return JSON.stringify(ra);
}

/** Làm một việc như máy chủ, trả về Response giống fetch. */
export async function goiTrinhDuyet(duong, than, ten = 'file', loai = '') {
  const du_lieu = than == null ? new ArrayBuffer(0) : typeof than === 'string' ? new TextEncoder().encode(than).buffer : await than.arrayBuffer();
  const viec = { duong: '/api/' + duong, than: du_lieu, ten, loai };
  let r = await gui(viec);
  if (r.can_ocr) {
    try { viec.ocr = await docChu(du_lieu, r.can_ocr); } finally { bao(''); }
    r = await gui(viec);
  }
  if (r.loi) throw new Error(r.loi);
  return new Response(r.than, { status: r.ma, headers: { 'Content-Type': r.kieu } });
}
