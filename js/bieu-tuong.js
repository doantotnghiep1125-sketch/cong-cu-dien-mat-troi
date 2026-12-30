// Bộ biểu tượng nét của công cụ. Nút có data-bt="tên" được gắn biểu tượng ở đầu, chữ của nút nằm trong <span>.
const NET = {
  dien: 'M4.5 18a8.5 8.5 0 1 1 15 0|M12 14l3.6-4.6|M8 21h8',
  congsuat: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8|M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  mai: 'M2.5 12 12 5l9.5 7|M5.5 10v9h13v-9|M8.5 12.5h7V17h-7z|M12 12.5V17',
  baogia: 'M6 3h9l4 4v14H6z|M15 3v4h4|M9.5 12h6M9.5 16h6',
  botri: 'M3.5 3.5h6v7h-6zM14.5 3.5h6v7h-6z|M6.5 10.5V16h11v-5.5|M12 16v5',
  homer: 'M4 4v16h16.5|M7 15.5c2-8 4.200-8 6.200-3s3.800 3 6.300-5',
  baocao: 'M4 4h16v12H4z|M8.500 20.500h7M12 16v4.500|M8 12.500l2.700-3.200 2.300 2L16 8',
  luu: 'M5 4h11l3 3v13H5z|M8.500 4v5h6V4|M8.500 20v-6h7v6',
  dau: 'M5 12.500l4.500 4.500L19 7.500',
  them: 'M10 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7|M3.500 20c.5-4 3-6 6.500-6 1.200 0 2.300.2 3.200.7|M17.500 14v6M14.500 17h6',
  mat: 'M2.500 12C5 7.500 8.200 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.700 6.500-9.500 6.500S5 16.500 2.500 12z|M12 9.200a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600',
  tai: 'M12 3.500v11M7.500 10.500l4.500 4.500 4.500-4.500|M4 17v3.500h16V17',
  moi: 'M19.500 12a7.500 7.500 0 1 1-2.300-5.400|M19.500 3.500v4h-4',
  thu: 'M11 7l-5 5 5 5M18 7l-5 5 5 5',
  truoc: 'M14 6l-6 6 6 6', sau: 'M10 6l6 6-6 6',
  ve: 'M5 17 8 6l11 2-2 11z|M8 6h.01M19 8h.01M17 19h.01M5 17h.01',
  nhan: 'M4 8.500V4h4.500M15.500 4H20v4.500M20 15.500V20h-4.500M8.500 20H4v-4.500|M8 13l4-3.500 4 3.500v2.500H8z',
  vat: 'M5 5h14v14H5z|M9 9l6 6M15 9l-6 6',
  goi: 'M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4|M12 9v3.500M12 15.500h.01',
  lui: 'M8.500 5 4.500 9l4 4|M4.500 9H14a5 5 0 0 1 0 10h-4',
  huy: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
};
export const bieuTuong = ten => `<svg class="bt ${ten}" viewBox="0 0 24 24" aria-hidden="true">${NET[ten].split('|').map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
export function ganBieuTuong(goc = document) {
  for (const b of goc.querySelectorAll('[data-bt]')) {
    if (b.querySelector('.bt')) continue;
    if (!b.firstElementChild) b.innerHTML = `<span>${b.innerHTML}</span>`;
    b.insertAdjacentHTML(b.dataset.bt === 'sau' ? 'beforeend' : 'afterbegin', bieuTuong(b.dataset.bt));
  }
}
