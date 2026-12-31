# ADR 0006 — PWA: cài lên màn hình chính, cache và cập nhật

- Trạng thái: **Accepted** (2026-12-20)
- Liên quan: ADR 0004 (một service Render phục vụ cả web lẫn server)

## Bối cảnh

Phase 5 biến web thành PWA, với ba mục tiêu:

- Cài được lên màn hình chính.
- Mở nhanh.
- Không tải lại khoảng 24 MB model AI mỗi lần vào trận.

Game cần server để chơi, nên không có "chơi offline". Ngược lại, service worker không được làm hỏng Socket.IO và không
được tự tải lại trang khi người chơi đang trong trận.

## Quyết định

1. **`vite-plugin-pwa` (Workbox, `generateSW`).**
   - Manifest: `display: standalone`, dọc, icon 192/512 và icon maskable.
   - Icon vẽ từ logo tâm ngắm (`public/icons/icon.svg`, xuất PNG bằng `scripts/make-icons.mjs`).
2. **Precache vỏ app.**
   - Gồm: JS/CSS có hash, font woff2, `index.html`, icon. Khoảng 1,7 MB.
   - Không precache file wasm onnxruntime khoảng 15 MB: chỉ trang lab dùng nó.
3. **Model và MediaPipe wasm: cache-first khi dùng lần đầu**, không precache.
   - Cache tên `shotme-vision-v1` (`VISION_CACHE` trong `apps/web/vite.config.ts`).
   - Tên file không có hash, nên **đổi file trong `public/models` hoặc `public/mediapipe` thì phải tăng số phiên bản**.
4. **Điều hướng rơi về `index.html`.**
   - Không áp cho `/socket.io` và `/health`.
   - WebSocket và các request polling không đi qua bộ cache.
5. **Cập nhật kiểu "hỏi".**
   - Bản mới cài xong thì chờ. Ứng dụng chỉ hiện banner "Có bản mới · Cập nhật" khi người chơi không ở trong trận
     (trang chủ, sảnh, kết quả).
   - Trang chỉ tải lại khi người chơi bấm.
   - Server trả `sw.js` và `index.html` với `no-cache`, nên bản mới được phát hiện ngay lần mở sau.
6. **Cài đặt.**
   - Chrome/Edge: bắt `beforeinstallprompt` và hiện nút "Cài app".
   - iOS Safari không có API này, nên hiện hai bước bằng icon thật của Safari ("Chia sẻ" → "Thêm vào MH chính").
   - Thẻ cài ẩn khi đã cài hoặc khi người chơi bấm "Ẩn".

## Hệ quả

- Lần đầu vào trận vẫn phải tải model. Từ lần sau, model và wasm lấy từ cache.
- Mất mạng vẫn mở được app và thấy trạng thái "Mất kết nối".
- Quên tăng `VISION_CACHE` khi đổi model thì máy cũ vẫn chạy model cũ. Có ghi chú cạnh hằng số.

## Bổ sung 2026-12-31 — app đã cài không tự cập nhật

Báo lỗi: app cài ngoài màn hình chính không lên bản mới, biểu tượng cũng không đổi. Tái hiện bằng hai bản build:

- Trình duyệt chỉ tìm service worker mới khi **tải trang**. App đã cài thường được hệ điều hành giữ trong bộ nhớ và gọi lại
  nguyên trạng, nên không bao giờ tải trang. Giờ app tự hỏi (`registration.update()`) khi quay lại màn hình, khi có mạng lại
  và mỗi 10 phút.
- Ở **trang chủ**, bản mới được nhận luôn, không hỏi, nếu người chơi vừa mở app (20 giây) và chưa gõ gì. Ở sảnh và màn kết
  quả vẫn hiện thanh "Có bản mới"; trong trận thì không làm gì.
- Lệnh đổi bản (`SKIP_WAITING`) phải gửi **sau khi trang tải xong** 1,5 giây. Gửi đúng lúc bản mới báo về thì Chrome hoãn việc
  đổi cho tới khi worker cũ rảnh rất lâu (đo được hơn nửa phút), và helper của plugin còn bỏ qua lệnh nếu worker mới chưa được xếp
  vào `waiting`. `applyUpdate` gửi thẳng tới worker mới; trang chỉ tải lại khi màn hình hiện tại cho phép.
- **Biểu tượng**: tên file có số (`icon-192-2.png`). Điện thoại Android chỉ lấy biểu tượng mới khi tên trong manifest đổi, và
  cũng chỉ kiểm tra khoảng một lần mỗi ngày. iPhone giữ nguyên biểu tượng lúc cài: phải xoá app khỏi màn hình chính rồi thêm lại.
  Đổi hình thì tăng số ở `vite.config.ts`, `index.html`, `ui/InstallCard.tsx`, `tools/key-art/pack.py`.

