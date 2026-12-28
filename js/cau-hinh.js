// Cấu hình trang khảo sát cho khách (khao-sat.html). Sửa các dòng dưới rồi tải lại file này lên.
export const CAU_HINH = {
  ten_don_vi: '',            // tên nhà máy, công ty hiện ở đầu trang, ví dụ 'Công ty Điện mặt trời ABC'
  sdt: '',                   // số điện thoại để khách gọi, ví dụ '0901 234 567'
  email: '',                 // email nhận yêu cầu dự phòng (khi không gửi được)
  // Địa chỉ trang web công khai. Khi công cụ chạy trên máy này (127.0.0.1), link biểu mẫu gửi khách lấy theo địa chỉ này
  // vì khách không mở được 127.0.0.1.
  link_cong_khai: 'https://doantotnghiep1125-sketch.github.io/cong-cu-dien-mat-troi/',
  // Link Web app của Google Apps Script nhận yêu cầu. Để trống cũng được: bấm "Kết nối Google" ở tab 1 thì link gửi khách tự kèm nơi nhận.
  noi_nhan: '',
};
