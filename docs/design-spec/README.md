# Design spec theme VNPT (VNPT Money) - web đặt lịch

- `vnpt-design-spec-rut-gon-cho-developer.html`: bản design spec rút gọn cho developer (nguyên văn), dùng cho hệ sinh thái mini app VNPT.
- Code theme: `src/assets/scss/_themeVNPT.scss` (import trong `src/common.scss`).

## Mini app VNPT trên web này

- Đặt lịch đăng kiểm: `/booking?appThemeName=VNPT` (trang đặt lịch như các đối tác khác).
- Xem lịch hẹn: `/my-booking-history?appThemeName=VNPT` (danh sách lịch hẹn), chi tiết ở `/booking-detail/:customerScheduleId`.
- apikey của VNPT truyền qua link (`apikey=...`) hoặc lấy theo tên miền như các đối tác khác.

## Bật theme

Giống theme BIDV: param `appThemeName=VNPT` (hoặc build với `REACT_APP_THEME_NAME=VNPT`), `App.js` gắn `body[data-theme='VNPT']`.

Giao diện mới (popup thông báo BasicAlertPopup, bottom sheet chọn, nút cố định đáy, form hủy lịch...) làm lần đầu cho BIDV,
nay dùng chung:
- JS: bật theo `NEW_UI_THEME_LIST` trong `src/constants/theme.js` (`isNewUITheme`). Theme mới chỉ cần thêm vào danh sách này.
- SCSS: các block `[data-theme='BIDV']` đã thêm `[data-theme='VNPT']`; màu lấy từ biến nên VNPT tự ra màu theo token.
  Vài chỗ BIDV để cứng màu đã đổi sang biến có giá trị mặc định cũ (BIDV không đổi): `--primary-color-soft`,
  `--card-divider-color`, `--search-input-radius`.

## Token spec -> biến trong source

| Token spec | Biến trong source |
|---|---|
| `--color-primary` #2563EB | `--primary-color`, `--primary-button-color`, `--main-color`, `--step-line-booking` |
| `--color-primary-hover` #1D4ED8 | `--primary-button-hover-color` |
| `--color-primary-light` #DBEAFE | `--primary-color-soft` |
| `--color-neutral-900` #111827 | `--text-color`, `--title-color`, `--header-text-color` |
| `--color-neutral-500` #6B7280 | `--gray-color`, `--text-color-secondary` |
| `--color-neutral-200` / `-300` | `--border-color` / `--input-border-color` |
| Input/button cao 40px, bo 8px | `--input-height`, `--input-radius`, `--button-radius` |
| Card bo 12px, padding 16px | `--card-radius`, `--card-padding` |

## Chưa có

- Đăng nhập tự động từ app VNPT Money (BIDV có `PartnerLogin/handlers/bidvHandler.js` gọi `loginByBIDVAppData`). Cần tài liệu SDK VNPT Money và API server tương ứng.
