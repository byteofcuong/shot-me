# Hướng dẫn deploy Shot Me (miễn phí, chỉ cần Render)

Chỉ cần **một dịch vụ Render**: nó vừa chạy server game, vừa phục vụ trang web. Web và server dùng chung một
địa chỉ, nên không phải cài `CORS_ORIGINS` hay địa chỉ server.

Kết quả: một địa chỉ dạng `https://shot-me.onrender.com`, mở trên điện thoại là chơi.
Nếu tên `shot-me` đã có người dùng, Render thêm đuôi, ví dụ `https://shot-me-x1y2.onrender.com`.

Tổng thời gian khoảng 10 phút. Không cần thẻ tín dụng.

---

## Bước 0: Đặt `main` làm nhánh mặc định (làm một lần)

1. Mở `https://github.com/byteofcuong/shot-me`, vào **Settings** → **General**.
2. Ở mục **Default branch**, bấm biểu tượng ⇄, chọn `main`, bấm **Update**, rồi bấm
   **I understand, update the default branch**.

## Bước 1: Tạo tài khoản Render

1. Mở https://dashboard.render.com và bấm **Sign in with GitHub**.
2. GitHub hỏi quyền: bấm **Authorize Render**.
3. Nếu Render hỏi tên workspace, điền gì cũng được (ví dụ `shot-me`).
4. Nếu Render gửi email xác minh: kiểm tra cả thư mục **Spam** và **Quảng cáo**. Đăng nhập bằng GitHub thường
   không phải xác minh thêm.

## Bước 2: Tạo dịch vụ từ Blueprint

Blueprint là file `render.yaml` ở gốc repo. Render đọc file này để tự điền mọi cài đặt (lệnh build, lệnh chạy,
gói Free, vùng Singapore, đường kiểm tra `/health`), bạn không phải gõ gì.

1. Ở dashboard, bấm **New +** (góc trên bên phải) → **Blueprint**.
2. Mục **Connect a repository**:
   - Nếu chưa thấy `shot-me`: bấm **Configure account** (hoặc **Connect GitHub**). GitHub mở trang cài ứng dụng
     Render: chọn **Only select repositories**, chọn `shot-me`, bấm **Install**.
   - Quay lại Render, bấm **Connect** cạnh `byteofcuong/shot-me`.
3. Ở màn hình cài Blueprint:
   - **Blueprint Name**: `shot-me`.
   - **Branch**: `main`.
   - Render liệt kê dịch vụ sẽ tạo: **shot-me · Web Service · Free**.
4. Bấm **Apply** (hoặc **Deploy Blueprint**). Không có ô nào phải điền.

## Bước 3: Chờ build và kiểm tra

1. Bấm vào dịch vụ **shot-me** → tab **Logs**. Lần đầu mất khoảng 3–5 phút, vì phải tải model nhận diện
   (khoảng 10 MB) và build cả web lẫn server. Thành công thì thấy:
   ```
   ==> Build successful 🎉
   Server listening at http://0.0.0.0:10000
   ==> Your service is live 🎉
   ```
2. Sao chép địa chỉ ở đầu trang dịch vụ, dạng `https://shot-me.onrender.com`.
3. Mở `https://<địa-chỉ>/health`. Đúng thì thấy `{"ok":true,"uptimeS":12,"rooms":0}`.
4. Mở `https://<địa-chỉ>`. Thấy logo tâm ngắm, chữ **SHOT ME** và nhãn **Online** (chấm xanh) là xong.

## Bước 4: Chơi thử trên điện thoại

1. Mở địa chỉ bằng **Safari** (iPhone) hoặc **Chrome** (Android).
2. Máy 1: nhập biệt danh, bấm **Tạo phòng**, rồi bấm nút chia sẻ (góc trên bên phải) để gửi link mời qua Zalo
   hoặc Messenger.
3. Máy 2: mở link mời (mã phòng đã điền sẵn) hoặc tự nhập mã 4 chữ, rồi bấm **Vào**.
4. Thử đổi đội, bấm sẵn sàng, cho chủ phòng chỉnh luật, rồi bắt đầu trận.
5. Thử nhận diện bằng camera ở `https://<địa-chỉ>/#/lab`. Lần đầu trình duyệt hỏi quyền camera: bấm
   **Cho phép**.

Muốn có biểu tượng như app:

- Safari: **Chia sẻ** → **Thêm vào MH chính**.
- Chrome: **⋮** → **Thêm vào màn hình chính**.

---

## Cập nhật sau này

Mỗi lần code mới vào `main`, Render **tự build và deploy lại** (khoảng 3–5 phút), bạn không cần làm gì.
Xem tiến trình ở tab **Events** của dịch vụ.

## Giới hạn gói Free của Render

- Server ngủ sau 15 phút không ai truy cập. Lần mở sau đó **trang trắng khoảng 1 phút** trong lúc server
  thức dậy; cứ để yên chờ.
- Mẹo: trước buổi chơi, một người mở trang trước 1–2 phút.
- Mỗi lần server ngủ, khởi động lại hoặc deploy mới, **mọi phòng đang mở bị xoá** (dữ liệu nằm trong bộ nhớ).
- Có 750 giờ chạy mỗi tháng, đủ cho một dịch vụ chạy suốt.
- Băng thông 100 GB mỗi tháng. Mỗi điện thoại tải khoảng 25 MB lần đầu (model nhận diện); các lần sau trình
  duyệt dùng bản đã lưu.

---

## Xử lý sự cố

| Triệu chứng                               | Cách sửa                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Build lỗi `ERR_PNPM_OUTDATED_LOCKFILE`    | Lockfile không khớp, báo mình sửa rồi merge lại vào `main`                                                    |
| Build lỗi lúc tải model (`fetch-assets`)  | Mạng chập chờn. Bấm **Manual Deploy** → **Deploy latest commit**                                              |
| Mở địa chỉ thấy `Route GET:/ not found` (Chrome có thể dịch thành "Không tìm thấy tuyến đường GET:/") | Dịch vụ chỉ chạy server, chưa phục vụ web: thiếu biến `WEB_DIST` hoặc lệnh build chưa build web. Sửa theo mục "Dịch vụ tạo tay" bên dưới |
| Log có `WEB_DIST=... has no index.html`   | Web build chưa xong hoặc bị lỗi. Xem các dòng lỗi phía trên trong Logs                                        |
| `/health` không mở được, hoặc báo 502     | Server đang khởi động; đợi 1 phút. Vẫn lỗi thì xem tab **Logs**                                               |
| Trang trắng rất lâu (hơn 2 phút)          | Xem tab **Events**: có thể đang deploy. Tải lại trang                                                         |
| Nhãn "Mất kết nối — đang thử lại"         | Mạng điện thoại yếu hoặc server vừa khởi động lại; game tự kết nối lại                                        |
| Camera không bật                          | iPhone: **Cài đặt → Safari → Camera → Cho phép**. Android: ổ khoá trên thanh địa chỉ → **Quyền** → **Camera** |
| Báo "Không tìm thấy phòng này" dù mã đúng | Server vừa ngủ hoặc khởi động lại nên phòng đã mất. Tạo phòng mới                                             |

### Dịch vụ tạo tay (không qua Blueprint)

Nếu dịch vụ được tạo bằng **New + → Web Service** (ví dụ tên `shot-me-server`), hãy điền đúng như `render.yaml`:

1. Mở dịch vụ, vào **Settings**:
   - **Root Directory**: để trống.
   - **Branch**: `main`.
   - **Build Command**:
     ```
     npx --yes pnpm@10.28.0 install --frozen-lockfile --filter "@shot-me/server..." --filter "@shot-me/web..." && npx --yes pnpm@10.28.0 --filter @shot-me/web --filter @shot-me/server build
     ```
   - **Start Command**: `node apps/server/dist/index.js`
   - **Health Check Path**: `/health`
2. Vào **Environment**, thêm:
   - `WEB_DIST` = `apps/web/dist`
   - `NODE_VERSION` = `22`
3. Bấm **Save Changes**, rồi **Manual Deploy** → **Deploy latest commit**.

---

## Tuỳ chọn: tách web sang Vercel

Không cần nếu đã chạy bằng cách trên. Chỉ dùng khi muốn trang web mở ngay cả lúc server Render đang ngủ.

1. Vercel → **Add New… → Project** → chọn repo `shot-me` → **Root Directory**: `apps/web`.
2. Thêm biến `VITE_SERVER_URL` = địa chỉ Render (có `https://`, không có `/` cuối), rồi **Deploy**.
3. Trên Render → **Environment**, thêm `CORS_ORIGINS` = `https://<tên>.vercel.app,https://<tên>-*.vercel.app`.

## Thử nhanh trong mạng LAN (không cần deploy)

Chạy `pnpm dev:server` và `pnpm dev:web`, rồi mở `http://<ip-máy-tính>:5173` trên điện thoại cùng Wi-Fi.
Trình duyệt điện thoại chặn camera trên HTTP (trừ `localhost`), nên cách này chỉ để xem giao diện và thử sảnh
chờ.
