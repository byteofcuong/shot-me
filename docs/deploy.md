# Hướng dẫn deploy Shot Me (miễn phí)

Shot Me gồm hai phần, deploy ở hai nơi:

| Phần                               | Thư mục       | Nơi chạy          | Địa chỉ sau khi deploy                |
| ---------------------------------- | ------------- | ----------------- | ------------------------------------- |
| Server game (phòng, đội, luật)     | `apps/server` | Render, gói Free  | `https://shot-me-server.onrender.com` |
| Web (giao diện, camera, nhận diện) | `apps/web`    | Vercel, gói Hobby | `https://shot-me.vercel.app`          |

Tên miền thật có thể khác nếu tên đã có người dùng (ví dụ `shot-me-server-x1y2.onrender.com`). Ghi lại địa chỉ
thật ở mỗi bước, các bước sau cần dùng.

**Thứ tự bắt buộc: Render → Vercel → quay lại Render.**
Web cần biết địa chỉ server lúc build. Server cần biết địa chỉ web để chỉ cho đúng trang đó kết nối.

Tổng thời gian khoảng 15–20 phút. Không cần thẻ tín dụng.

---

## Chuẩn bị

- Tài khoản GitHub có quyền với repo `byteofcuong/shot-me`.
- Code nằm ở nhánh `main` (nhánh mặc định của repo). Render và Vercel đều deploy từ nhánh này.
- Một máy tính có trình duyệt. Làm trên điện thoại được nhưng màn hình cài đặt khá chật.

---

## Bước 1 — Deploy server lên Render

### 1.1. Tạo tài khoản và nối GitHub

1. Mở https://dashboard.render.com và bấm **Sign in with GitHub** (hoặc **Get Started** → **GitHub**).
2. GitHub hỏi quyền cho Render: bấm **Authorize Render**.
3. Nếu Render hỏi tên workspace, điền gì cũng được (ví dụ `shot-me`).

### 1.2. Tạo dịch vụ từ Blueprint

Blueprint là file `render.yaml` ở gốc repo. Render đọc file này để tự điền mọi cài đặt (lệnh build, lệnh chạy,
gói Free, vùng Singapore, đường kiểm tra sức khoẻ `/health`), nên bạn không phải tự gõ.

1. Ở dashboard, bấm nút **New +** (góc trên bên phải) và chọn **Blueprint**.
2. Mục **Connect a repository**:
   - Nếu chưa thấy `shot-me`, bấm **Configure account** (hoặc **Connect GitHub**). GitHub mở trang cài
     ứng dụng Render: chọn **Only select repositories**, chọn `shot-me`, bấm **Install**.
   - Quay lại Render và bấm **Connect** cạnh `byteofcuong/shot-me`.
3. Màn hình cài Blueprint:
   - **Blueprint Name**: `shot-me` (tuỳ ý).
   - **Branch**: `main`.
   - Render liệt kê dịch vụ sẽ tạo: **shot-me-server · Web Service · Free**.
4. Mục biến môi trường, ô **CORS_ORIGINS**: lúc này chưa có địa chỉ web, nên tạm điền `*` (cho phép mọi trang).
   Bước 3 sẽ khoá lại.
5. Bấm **Apply** (hoặc **Deploy Blueprint**).

### 1.3. Chờ build và kiểm tra

1. Bấm vào dịch vụ **shot-me-server** → tab **Logs**. Build lần đầu mất khoảng 2–4 phút. Thành công thì log có
   các dòng:
   ```
   ==> Build successful 🎉
   ==> Deploying...
   {"level":30,...,"msg":"Server listening at http://0.0.0.0:10000"}
   ==> Your service is live 🎉
   ```
   Dòng cảnh báo `CORS_ORIGINS is empty: any website may connect` là bình thường khi đang để `*`.
2. Địa chỉ server nằm ở đầu trang dịch vụ, dạng `https://shot-me-server.onrender.com`. **Sao chép lại.**
3. Mở `https://<địa-chỉ-server>/health` trên trình duyệt. Kết quả đúng là:
   ```json
   { "ok": true, "uptimeS": 12, "rooms": 0 }
   ```

Nếu build lỗi, xem phần **Xử lý sự cố** ở cuối trang.

---

## Bước 2 — Deploy web lên Vercel

### 2.1. Tạo tài khoản và nối GitHub

1. Mở https://vercel.com/signup, chọn **Hobby** (miễn phí), điền tên, rồi bấm **Continue with GitHub**.
2. GitHub hỏi quyền: bấm **Authorize Vercel**.

### 2.2. Nhập project

1. Ở dashboard, bấm **Add New…** → **Project**.
2. Mục **Import Git Repository**:
   - Nếu chưa thấy `shot-me`, bấm **Adjust GitHub App Permissions →**, chọn `shot-me` rồi **Save**.
   - Bấm **Import** cạnh `shot-me`.
3. Màn hình **Configure Project**, điền đúng như sau:

   | Ô                         | Giá trị                                                                                   |
   | ------------------------- | ----------------------------------------------------------------------------------------- |
   | Project Name              | `shot-me` (thành tên miền `shot-me.vercel.app` nếu còn trống)                             |
   | Framework Preset          | `Vite` (Vercel thường tự nhận ra)                                                         |
   | **Root Directory**        | bấm **Edit**, chọn thư mục `apps/web`, bấm **Continue**. **Bước này quan trọng nhất**     |
   | Build and Output Settings | để nguyên; file `apps/web/vercel.json` đã quy định lệnh cài, lệnh build và thư mục `dist` |

4. Mở mục **Environment Variables** và thêm một biến:

   | Key               | Value                                                                  |
   | ----------------- | ---------------------------------------------------------------------- |
   | `VITE_SERVER_URL` | địa chỉ server ở bước 1.3, ví dụ `https://shot-me-server.onrender.com` |

   Lưu ý: phải có `https://`, **không** có dấu `/` ở cuối.

5. Bấm **Deploy**. Build mất khoảng 1–2 phút; lúc build, Vercel tự tải model nhận diện (khoảng 10 MB).
6. Xong sẽ thấy pháo giấy và nút **Continue to Dashboard**. Địa chỉ web nằm ở mục **Domains**, dạng
   `https://shot-me.vercel.app`. **Sao chép lại.**

### 2.3. Kiểm tra

1. Mở địa chỉ web. Thấy logo tâm ngắm và chữ **SHOT ME** là đúng.
2. Lần đầu có thể thấy nhãn "Đang đánh thức máy chủ…" khoảng 30–60 giây, vì server Render miễn phí đang ngủ.
   Sau đó nhãn chuyển sang **Online** (chấm xanh).
3. Nếu nhãn mãi không đổi: xem **Xử lý sự cố**.

---

## Bước 3 — Khoá CORS (quay lại Render)

Thay `*` bằng địa chỉ web để trang lạ không kết nối được vào server của bạn.

1. Render → dịch vụ **shot-me-server** → menu trái **Environment**.
2. Bấm **Edit** ở `CORS_ORIGINS`, thay `*` bằng:
   ```
   https://shot-me.vercel.app,https://shot-me-*.vercel.app
   ```
   - Thay `shot-me` bằng Project Name thật của bạn trên Vercel.
   - Phần đầu là bản chính; phần có `*` cho các bản xem thử (preview) Vercel tạo cho từng nhánh hoặc pull request.
   - Cách nhau bằng dấu phẩy, không có dấu cách, không có `/` ở cuối.
3. Bấm **Save, rebuild, and deploy** (hoặc **Save Changes**). Render khởi động lại server trong khoảng 1 phút.
4. Mở lại web, kiểm tra nhãn kết nối vẫn là **Online**.

---

## Bước 4 — Chơi thử trên điện thoại

1. Mở địa chỉ web bằng **Safari** (iPhone) hoặc **Chrome** (Android).
2. Máy thứ nhất: nhập biệt danh, bấm **Tạo phòng**. Bấm nút chia sẻ để gửi link mời qua Zalo hoặc Messenger.
3. Máy thứ hai: mở link mời (mã phòng đã điền sẵn) hoặc tự nhập mã 4 chữ, rồi bấm **Vào**.
4. Thử: đổi đội, sẵn sàng, chủ phòng chỉnh luật, bắt đầu trận.
5. Trang thử nhận diện bằng camera: `https://shot-me.vercel.app/#/lab`. Lần đầu trình duyệt hỏi quyền camera:
   bấm **Cho phép**.

Muốn có biểu tượng như app: Safari → nút **Chia sẻ** → **Thêm vào MH chính**; Chrome → menu **⋮** → **Thêm vào
màn hình chính**.

---

## Cập nhật sau này

- Mỗi lần code mới được merge vào `main`: Render và Vercel **tự build và deploy lại**, không cần làm gì.
- Mỗi pull request hoặc nhánh khác: Vercel tạo một **bản preview** với địa chỉ riêng (hiện trong pull request
  trên GitHub). Bản preview vẫn dùng server chính trên Render (nhờ `https://shot-me-*.vercel.app` ở bước 3).
- Đổi `VITE_SERVER_URL` trên Vercel thì phải build lại: Vercel → **Deployments** → bản mới nhất → **⋯** →
  **Redeploy**. Biến này được gắn vào lúc build, không đọc lúc chạy.

## Giới hạn gói miễn phí

- **Render Free**
  - Server ngủ sau 15 phút không có ai truy cập; lần mở kế tiếp mất khoảng 1 phút để thức dậy.
  - Mỗi lần server ngủ, khởi động lại hoặc deploy mới, mọi phòng đang mở đều bị xoá (dữ liệu nằm trong bộ nhớ).
  - Được 750 giờ chạy mỗi tháng, đủ cho một server chạy suốt.
  - Mẹo: trước buổi chơi, mở web trước 1–2 phút để server kịp thức.
- **Vercel Hobby**
  - Chỉ dùng phi thương mại.
  - Băng thông 100 GB mỗi tháng, thừa sức cho nhóm bạn chơi.

---

## Xử lý sự cố

| Triệu chứng                                           | Nguyên nhân thường gặp                          | Cách sửa                                                                                                                                |
| ----------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Render build lỗi `ERR_PNPM_OUTDATED_LOCKFILE`         | `pnpm-lock.yaml` chưa khớp `package.json`       | Chạy `pnpm install` trên máy, commit lockfile, merge vào `main`                                                                         |
| Render build lỗi liên quan đến Node                   | Sai phiên bản Node                              | Render → **Environment**: kiểm tra `NODE_VERSION` = `22`                                                                                |
| `/health` không mở được, hoặc trả về 502              | Server đang khởi động hoặc vừa crash            | Đợi 1 phút; xem tab **Logs** trên Render                                                                                                |
| Vercel báo `No Output Directory named "dist"`         | Quên đặt Root Directory                         | Vercel → **Settings → General → Root Directory** = `apps/web`, rồi Redeploy                                                             |
| Vercel build lỗi lúc tải model (`fetch-assets`)       | Mạng tới Google Storage chập chờn               | Bấm **Redeploy**                                                                                                                        |
| Web hiện "Đang đánh thức máy chủ…" mãi                | Sai hoặc thiếu `VITE_SERVER_URL`                | Kiểm tra biến trên Vercel (có `https://`, không có `/` cuối), rồi **Redeploy**                                                          |
| Web hiện "Mất kết nối — đang thử lại" ngay sau bước 3 | `CORS_ORIGINS` không khớp địa chỉ web           | Sửa cho khớp từng ký tự (có `https://`, không có `/` cuối). Trên máy tính: F12 → **Console**; lỗi có chữ `CORS` là đúng nguyên nhân này |
| Camera không bật                                      | Trình duyệt chặn quyền camera                   | iPhone: **Cài đặt → Safari → Camera → Cho phép**. Android: bấm biểu tượng ổ khoá trên thanh địa chỉ → **Quyền** → **Camera**            |
| Vào phòng báo "Không tìm thấy phòng này" dù mã đúng   | Server vừa ngủ hoặc khởi động lại nên mất phòng | Tạo phòng mới                                                                                                                           |

## Thử nhanh trong mạng LAN (không cần deploy)

Chạy `pnpm dev:server` và `pnpm dev:web`, rồi mở `http://<ip-máy-tính>:5173` trên điện thoại cùng mạng Wi-Fi.
Trình duyệt điện thoại chặn camera trên HTTP (trừ `localhost`), nên cách này chỉ dùng để xem giao diện và thử
sảnh chờ.
