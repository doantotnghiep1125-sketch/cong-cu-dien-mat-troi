/**
 * Nơi nhận yêu cầu khảo sát của trang khao-sat.html, chạy miễn phí trong tài khoản Google của bạn.
 * Mỗi yêu cầu: thêm một dòng vào Google Sheet "Yêu cầu khảo sát điện mặt trời", lưu ảnh và file vào một thư mục Google Drive,
 * và gửi email báo (nếu có điền email). Tab 1 của công cụ đọc, đổi trạng thái và xóa yêu cầu qua đây khi có đúng khóa xem.
 *
 * Cách cài: ở tab 1 bấm "Kết nối Google" rồi làm theo các bước; nút "Sao chép mã" ở đó đã điền sẵn khóa xem.
 * Sửa file này về sau: Triển khai > Quản lý các tùy chọn triển khai > Chỉnh sửa > Phiên bản mới thì mới có hiệu lực.
 */
const CAU_HINH = {
  thu_muc_drive: 'Yeu cau khao sat dien mat troi',   // tên thư mục Drive để lưu yêu cầu (tự tạo nếu chưa có)
  khoa_xem: '',                                       // mật khẩu dài để nhân viên xem yêu cầu ở tab 1; để trống thì không ai xem được qua web
  email_nhan: '',                                     // email nhận thông báo khi có khách mới, để trống nếu không cần
};

const COT = { luc: 0, ma: 1, ten: 2, sdt: 3, dia_chi: 6, loai: 7, tien: 8, kwh: 9, tep: 14, trang_thai: 15, hoa_don: 16, do_tho: 17 };
const TIEU_DE = ['Thời gian', 'Mã', 'Họ tên', 'Điện thoại', 'Email', 'Nhận qua', 'Địa chỉ', 'Loại công trình', 'Tiền điện (đ)', 'kWh/tháng', 'Tọa độ', 'Mái khoanh (m²)', 'Nhu cầu', 'Ghi chú', 'File yêu cầu', 'Trạng thái', 'Hóa đơn', 'File số đo'];
const TRANG_THAI = { moi: 'Mới', dang_lam: 'Đang làm', da_gui: 'Đã gửi báo cáo' };
const LOAI = { nha_o: 'Nhà ở', kinh_doanh: 'Kinh doanh, cửa hàng', san_xuat: 'Nhà xưởng sản xuất', cong_cong: 'Trường học, bệnh viện, cơ quan' };
const traLoi = x => ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
// dấu ' ở đầu để Sheet không hiểu chữ của khách thành công thức
const chuO = x => "'" + String(x == null ? '' : x).slice(0, 1000);
const chuTu = x => String(x == null ? '' : x).replace(/^'/, '');

/** Trang tính lưu danh sách: Sheet chứa mã này (nếu dán từ một Sheet), không thì tự tạo một Sheet mới trong Drive. */
function laySheet() {
  let bang = SpreadsheetApp.getActiveSpreadsheet();
  if (!bang) {
    const nho = PropertiesService.getScriptProperties(), id = nho.getProperty('sheet');
    try { bang = id ? SpreadsheetApp.openById(id) : null; } catch (l) { bang = null; }
    if (!bang) {
      bang = SpreadsheetApp.create('Yêu cầu khảo sát điện mặt trời');
      nho.setProperty('sheet', bang.getId());
    }
  }
  const sheet = bang.getSheets()[0];
  if (sheet.getLastRow() === 0) sheet.appendRow(TIEU_DE);
  return sheet;
}

/** Việc của nhân viên từ tab 1: xem danh sách, mở, đổi trạng thái, xóa một yêu cầu. Phải đúng khóa xem. */
function viecNhanVien(y) {
  if (!CAU_HINH.khoa_xem || String(y.khoa || '') !== CAU_HINH.khoa_xem) {
    Utilities.sleep(1000);                 // làm chậm việc đoán khóa
    return { can_khoa: true, loi: CAU_HINH.khoa_xem ? 'Khóa xem không đúng.' : 'Mã Apps Script chưa đặt khoa_xem nên không xem được yêu cầu khảo sát.' };
  }
  const sheet = laySheet(), cuoi = sheet.getLastRow();
  if (y.viec === 'ds' && cuoi < 2) return { ds: [] };
  if (cuoi < 2) return { loi: 'Không tìm thấy yêu cầu này.' };
  const dau = Math.max(2, cuoi - 499), hang = sheet.getRange(dau, 1, cuoi - dau + 1, 18).getValues();
  if (y.viec === 'ds') {
    return { ds: hang.map(h => ({ ma: chuTu(h[COT.ma]), luc: h[COT.luc] instanceof Date ? h[COT.luc].toISOString() : '', ten: chuTu(h[COT.ten]), sdt: chuTu(h[COT.sdt]), dia_chi: chuTu(h[COT.dia_chi]),
      loai: LOAI[h[COT.loai]] || '', tien: Number(h[COT.tien]) || null, kwh: Number(h[COT.kwh]) || null, hoa_don: Number(h[COT.hoa_don]) || 0, do_tho: Number(h[COT.do_tho]) || 0,
      trang_thai: Object.keys(TRANG_THAI).find(k => TRANG_THAI[k] === h[COT.trang_thai]) || 'moi' })).filter(x => x.ma).reverse() };
  }
  const ma = String(y.ma || ''), i = hang.findIndex(h => ma && chuTu(h[COT.ma]) === ma);
  if (i < 0) return { loi: 'Không tìm thấy yêu cầu này.' };
  if (y.viec === 'trang-thai') {
    if (!TRANG_THAI[y.trang_thai]) return { loi: 'Dữ liệu không hợp lệ.' };
    sheet.getRange(dau + i, COT.trang_thai + 1).setValue(TRANG_THAI[y.trang_thai]);
    return { ok: true };
  }
  const id = String(hang[i][COT.tep]).match(/[-\w]{25,}/);
  if (y.viec === 'xoa') {
    if (id) boVaoThungRac(id[0], ma);
    sheet.deleteRow(dau + i);
    return { ok: true };
  }
  if (y.viec !== 'mot') return { loi: 'Dữ liệu không hợp lệ.' };
  if (!id) return { loi: 'Không tìm thấy file của yêu cầu này trong Drive.' };
  return JSON.parse(DriveApp.getFileById(id[0]).getBlob().getDataAsString('UTF-8'));
}

/** Đưa thư mục của yêu cầu vào Thùng rác Drive (lấy lại được trong 30 ngày). Chỉ động tới thư mục mang đúng mã yêu cầu. */
function boVaoThungRac(id, ma) {
  let tep;
  try { tep = DriveApp.getFileById(id); } catch (l) { return; }          // đã xóa tay trong Drive
  const cha = tep.getParents(), tm = cha.hasNext() ? cha.next() : null;
  if (tm && tm.getName().indexOf(ma) === 0) tm.setTrashed(true); else tep.setTrashed(true);
}

/** Mở link Web app bằng trình duyệt: cho biết đã cài xong. */
function doGet() {
  return ContentService.createTextOutput('Nơi nhận yêu cầu khảo sát đang hoạt động. Hãy chép link này, dán vào ô ở tab 1 của công cụ.');
}

function doPost(e) {
  const khoa = LockService.getScriptLock();
  try {
    const y = JSON.parse(e.postData.contents);
    if (!y.viec || y.viec === 'xoa' || y.viec === 'trang-thai') khoa.waitLock(30000);          // hai khách gửi cùng lúc, hoặc vừa gửi vừa xóa: làm lần lượt
    return traLoi(y.viec ? viecNhanVien(y) : nhanYeuCau(y));
  } catch (l) {
    return traLoi({ loi: 'Chưa xử lý được: ' + l.message });
  } finally { khoa.releaseLock(); }
}

function nhanYeuCau(y) {
  const lh = y.lien_he || {}, ct = y.cong_trinh || {}, d = y.dien || {};
  if (!lh.ten || !/^\+?\d{9,13}$/.test(String(lh.sdt || '').replace(/[^\d+]/g, ''))) return { loi: 'Thiếu họ tên hoặc số điện thoại chưa đúng.' };
  const ma = String(y.ma || Utilities.getUuid()).replace(/[^\w-]/g, '').slice(0, 40), sheet = laySheet();
  const n = sheet.getLastRow();
  if (n > 1 && sheet.getRange(2, COT.ma + 1, n - 1, 1).getValues().some(h => chuTu(h[0]) === ma)) return { ok: true, ma };      // khách bấm gửi lại: đã nhận rồi
  const tm = layThuMuc(CAU_HINH.thu_muc_drive).createFolder(ma + ' ' + String(lh.ten).slice(0, 60));
  const anh = [], anhDuLieu = [], tepGoc = [], tepDuLieu = [];
  (y.anh || []).slice(0, 16).forEach((a, i) => {
    const m = String(a.du_lieu || '').match(/^data:image\/(jpeg|png);base64,(.+)$/);
    if (!m) return;
    const ten = `${i + 1}_${a.loai === 'hoa_don' ? 'hoa_don' : 'mai'}.${m[1] === 'jpeg' ? 'jpg' : 'png'}`;
    tm.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), 'image/' + m[1], ten));
    anh.push(ten);
    anhDuLieu.push({ ten, du_lieu: a.du_lieu });
  });
  const DUOI = { hoa_don: ['pdf'], do_tho: ['xlsx', 'xlsm', 'csv', 'txt'] };
  (y.tep || []).slice(0, 13).forEach(a => {
    const dau = 'data:application/octet-stream;base64,', du = String(a.du_lieu || ''), goc_ten = String(a.ten || '').slice(0, 120), duoi = goc_ten.split('.').pop().toLowerCase();
    if (!(DUOI[a.loai] || []).includes(duoi) || !du.startsWith(dau)) return;
    const ten = `${tepGoc.length + 1}_${a.loai}.${duoi}`;
    tm.createFile(Utilities.newBlob(Utilities.base64Decode(du.slice(dau.length)), 'application/octet-stream', ten));
    tepGoc.push({ ten, goc: goc_ten });
    tepDuLieu.push({ ten, goc: goc_ten, du_lieu: du });
  });
  // file yeu-cau.json chứa cả ảnh và file kèm, nên mở một file này là tab 1 có đủ dữ liệu
  const ban = { ...y, ma, luc: new Date().toISOString(), anh, tep: tepGoc, anh_du_lieu: anhDuLieu, tep_du_lieu: tepDuLieu, trang_thai: 'moi' };
  const dem = loai => anh.concat(tepGoc.map(t => t.ten)).filter(t => t.includes(loai)).length;
  const tep = tm.createFile(Utilities.newBlob(JSON.stringify(ban, null, 1), 'application/json', 'yeu-cau.json'));
  const toa = ct.toa_do ? Number(ct.toa_do.vi) + ', ' + Number(ct.toa_do.kinh) : '';
  sheet.appendRow([new Date(), chuO(ma), chuO(lh.ten), chuO(lh.sdt), chuO(lh.email), chuO(lh.nhan_qua), chuO(ct.dia_chi), LOAI[ct.loai] ? ct.loai : '', Number(d.tien) || '', Number(d.kwh) || '', toa, Number(ct.mai_m2) || '', chuO(y.nhu_cau), chuO(y.ghi_chu), tep.getUrl(), 'Mới', dem('hoa_don'), dem('do_tho')]);
  if (CAU_HINH.email_nhan) {
    try {                                    // hết lượt gửi email trong ngày thì yêu cầu vẫn được nhận
      MailApp.sendEmail(CAU_HINH.email_nhan, `Yêu cầu khảo sát mới: ${lh.ten} - ${lh.sdt}`,
        `Khách: ${lh.ten}, ${lh.sdt}${lh.email ? ', ' + lh.email : ''}\nĐịa chỉ: ${ct.dia_chi || ''}\nTiền điện: ${d.tien || ''} đ/tháng ${d.kwh ? '(' + d.kwh + ' kWh)' : ''}\nTọa độ: ${toa}\n\nMở tab 1 của công cụ để xem, hoặc xem thư mục trong Drive: ${tm.getUrl()}`);
    } catch (l) { console.log(l.message); }
  }
  return { ok: true, ma };
}

function layThuMuc(ten) {
  const ds = DriveApp.getFoldersByName(ten);
  while (ds.hasNext()) { const t = ds.next(); if (!t.isTrashed()) return t; }
  return DriveApp.createFolder(ten);
}
