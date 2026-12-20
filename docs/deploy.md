# Triển khai (gói miễn phí)

Làm theo thứ tự: **server trước, web sau**, vì web cần biết địa chỉ server lúc build, còn server cần biết
domain web để chặn các trang lạ.

## 1. Server game → Render

1. Đăng nhập https://render.com bằng GitHub, cho phép truy cập repo `shot-me`.
2. **New → Blueprint** → chọn repo `shot-me`. Render đọc `render.yaml` ở gốc repo, tạo dịch vụ
   `shot-me-server` (gói Free, vùng Singapore).
3. Khi Render hỏi `CORS_ORIGINS`, tạm điền `*` nếu chưa có domain Vercel (cho phép mọi trang), sửa lại ở bước 3.
4. Chờ build xong, mở `https://<tên-dịch-vụ>.onrender.com/health`. Thấy `{"ok":true,...}` là được.

Gói Free của Render:

- Ngủ sau 15 phút không có request. Lần mở đầu tiên mất khoảng 1 phút; web tự gọi `/health` và hiện
  "Đang khởi động máy chủ…" trong lúc chờ.
- Server khởi động lại thì mọi phòng đang mở bị mất (state nằm trong bộ nhớ).
- 750 giờ chạy mỗi tháng, đủ cho một dịch vụ chạy liên tục.

## 2. Web → Vercel

1. Đăng nhập https://vercel.com bằng GitHub → **Add New… → Project** → chọn repo `shot-me`.
2. **Root Directory**: `apps/web`. Vercel đọc `apps/web/vercel.json`, không cần chỉnh lệnh build.
3. **Environment Variables**: thêm `VITE_SERVER_URL` = `https://<tên-dịch-vụ>.onrender.com`
   (không có `/` ở cuối), chọn cả Production và Preview.
4. **Deploy**. Bước build tự tải model MediaPipe vào `public/models` (khoảng 10 MB).

Đổi `VITE_SERVER_URL` sau này thì phải **Redeploy**, vì biến này được gắn vào lúc build.

## 3. Khoá CORS

Quay lại Render → `shot-me-server` → **Environment** → sửa `CORS_ORIGINS` thành domain Vercel, nhiều domain
cách nhau bằng dấu phẩy. Dấu `*` khớp một phần tên miền, dùng cho các bản preview:

```
https://shot-me.vercel.app,https://shot-me-*.vercel.app
```

Lưu lại, Render tự khởi động lại server.

## 4. Thử trên điện thoại

- Mở `https://<tên>.vercel.app` trên hai điện thoại: một máy tạo phòng, máy kia vào bằng mã hoặc link mời.
- Trang lab thử nhận diện: `https://<tên>.vercel.app/#/lab`.
- Camera chỉ chạy qua HTTPS; Vercel và Render đều có sẵn HTTPS.

Mỗi lần push, Vercel tạo một bản preview với URL riêng; Render tự deploy lại khi nhánh mặc định thay đổi.

## Thử nhanh trong mạng LAN (không cần deploy)

`pnpm dev:server` và `pnpm dev:web`, rồi mở `http://<ip-máy-tính>:5173`. Trình duyệt điện thoại chặn camera
trên HTTP (trừ `localhost`), nên cách này chỉ dùng để xem giao diện và thử sảnh chờ.
