export const APP_THEME_NAME = {
  BIDV: 'BIDV',
  VNPT: 'VNPT'
}

// Các theme dùng giao diện mới (popup BasicAlertPopup, bottom sheet, nút cố định đáy...), làm lần đầu cho BIDV.
// Thêm theme mới vào đây, không so sánh cứng tên theme trong component.
export const NEW_UI_THEME_LIST = [APP_THEME_NAME.BIDV, APP_THEME_NAME.VNPT]

export const isNewUITheme = (themeName) => NEW_UI_THEME_LIST.includes(String(themeName || '').toUpperCase())
