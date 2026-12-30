// Kho trong trình duyệt (IndexedDB), chứa được ảnh và file lớn hơn localStorage. Không gửi đi đâu.
//   yeu_cau: yêu cầu khảo sát điền ngay trên máy này, khi trang chưa có nơi nhận
//   khach: phần tính toán đã lưu của từng khách hàng (mọi ô của 7 tab)
//   anh: ảnh công trình ở tab 3; mỗi dự án có một mã bộ ảnh (S.bo_anh)
//   cho_nap: hóa đơn, file số đo của khách đang chờ tab 1 đọc sau khi trang nạp lại
const moKho = () => new Promise((ok, loi) => {
  const y = indexedDB.open('khao-sat-dien-mat-troi', 3);
  y.onupgradeneeded = () => { for (const [ten, o] of [['yeu_cau', { keyPath: 'ma' }], ['cho_nap'], ['khach', { keyPath: 'ma' }]]) if (!y.result.objectStoreNames.contains(ten)) y.result.createObjectStore(ten, o);
    if (!y.result.objectStoreNames.contains('anh')) y.result.createObjectStore('anh', { keyPath: 'ma' }).createIndex('bo', 'bo'); };
  y.onblocked = () => loi(new Error('Trang này đang mở ở một thẻ khác bằng bản cũ. Hãy đóng thẻ đó rồi tải lại trang.'));
  y.onsuccess = () => { y.result.onversionchange = () => y.result.close(); ok(y.result); };
  y.onerror = () => loi(new Error('Trình duyệt không cho lưu tạm.'));
});
async function lam(kho, che, viec) {
  const db = await moKho();
  try {
    return await new Promise((ok, loi) => {
      const t = db.transaction(kho, che), y = viec(t.objectStore(kho));
      t.oncomplete = () => ok(y?.result);
      t.onerror = t.onabort = () => loi(new Error('Trình duyệt hết chỗ lưu tạm.'));
    });
  } finally { db.close(); }
}

export const dsTaiCho = () => lam('yeu_cau', 'readonly', k => k.getAll());
export const layTaiCho = ma => lam('yeu_cau', 'readonly', k => k.get(ma));
export const luuTaiCho = y => lam('yeu_cau', 'readwrite', k => k.put(y));
export const xoaTaiCho = ma => lam('yeu_cau', 'readwrite', k => k.delete(ma));
export const dsKhach = () => lam('khach', 'readonly', k => k.getAll());
export const layKhach = ma => lam('khach', 'readonly', k => k.get(ma));
export const luuKhach = x => lam('khach', 'readwrite', k => k.put(x));
export const xoaKhach = ma => lam('khach', 'readwrite', k => k.delete(ma));
export const dsAnh = bo => lam('anh', 'readonly', k => k.index('bo').getAll(bo));
export const luuAnh = x => lam('anh', 'readwrite', k => k.put(x));
export const xoaAnh = ma => lam('anh', 'readwrite', k => k.delete(ma));
export const xoaBoAnh = bo => lam('anh', 'readwrite', k => { const y = k.index('bo').getAllKeys(bo); y.onsuccess = () => y.result.forEach(x => k.delete(x)); return y; });
export const layCho = () => lam('cho_nap', 'readonly', k => k.get('tep'));
export const luuCho = x => lam('cho_nap', 'readwrite', k => k.put(x, 'tep'));
export const xoaCho = () => lam('cho_nap', 'readwrite', k => k.delete('tep'));
