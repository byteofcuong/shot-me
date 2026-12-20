# Triển khai

## Web (Vercel) — cần ngay từ Phase 0 để thử trên điện thoại

1. Đăng nhập https://vercel.com bằng GitHub → **Add New… → Project** → chọn repo `shot-me`.
2. **Root Directory**: `apps/web`. Vercel đọc `apps/web/vercel.json`, không cần chỉnh lệnh build.
3. **Deploy**. Bước build tự tải model MediaPipe vào `public/models` (khoảng 10 MB).
4. Mở URL `https://<tên>.vercel.app/#/lab` trên điện thoại. Camera chỉ chạy qua HTTPS, và Vercel đã có sẵn HTTPS.

Mỗi lần push lên nhánh, Vercel tạo một bản preview với URL riêng.

## Server (Render) — từ Phase 1

Sẽ bổ sung khi có server game: `render.yaml`, biến `CORS_ORIGINS`, route `/health`.
Lưu ý gói miễn phí: server ngủ sau 15 phút không có request và mất khoảng 1 phút để thức dậy.

## Thử nhanh trong mạng LAN (không cần deploy)

`pnpm dev:web` rồi mở `http://<ip-máy-tính>:5173`. Nhưng trình duyệt điện thoại chặn camera trên HTTP
(trừ `localhost`), nên cách này chỉ dùng được để xem giao diện. Muốn thử camera thì dùng Vercel.
