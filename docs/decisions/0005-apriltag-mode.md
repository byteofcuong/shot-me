# ADR 0005 — Chế độ AprilTag (mã dán áo)

- Trạng thái: **Accepted** (2026-12-20)
- Liên quan: ADR 0001 (fusion là mặc định, AprilTag là tuỳ chọn), ADR 0003 (server quyết định)

## Bối cảnh

ADR 0001 giữ AprilTag làm chế độ cho nhóm muốn nhận diện chắc chắn. Phase 4 cần chốt:

- Họ mã nào.
- Thư viện nào.
- Gắn mã với người bằng cách nào.
- Server quyết định trúng ra sao.

## Quyết định

1. **Họ mã AprilTag 36h11** (587 mã, khoảng cách Hamming tối thiểu 11).
   - Thư viện: `js-aruco2` (MIT; bảng mã AprilTag theo BSD của U. Michigan).
   - Bộ nhận chỉ chấp nhận mã lệch ≤ 3 bit (`maxHammingDistance: 4`) để tránh nhận nhầm.
   - Bộ nhận chạy trong Web Worker, không chiếm main thread.
2. **Một người, một mã, dán cả ngực lẫn lưng.**
   - Bắn từ phía nào cũng biết là ai.
   - Trang `#/print` in mỗi mã trên một tờ A4: ô mã 18 cm và số mã lớn. Mặc định in 2 bản mỗi mã.
   - Bộ mã in một lần, dùng lại cho mọi phòng và mọi ván.
3. **Gắn mã bằng camera ở bước `scanning`.** Người quét chĩa camera vào mã trên áo người kia, máy đọc được thì gửi
   `TagScanned {subjectId, tagId}`.
   - Không cho gõ tay số mã. Bước quét vừa tránh gõ nhầm, vừa kiểm tra bản in đọc được trước trận.
   - Mỗi mã thuộc tối đa một người (`tag-taken`).
   - `TagBinding` bị xoá khi về sảnh. Quét lại mỗi ván chỉ mất vài giây.
4. **`TagBinding` công khai** (`PublicPlayer.tagId`).
   - Mã in trên áo vốn ai cũng nhìn thấy.
   - HUD dùng nó để hiện tên người đang bị ngắm.
5. **Server vẫn quyết định** (I21).
   - Client gửi `ShotClaim.tagId` (mã trong tâm ngắm) và `hitZone` (vùng trúng theo pose).
   - Server tìm người đeo mã, rồi vẫn áp cổng geo (`out-of-view`) và luật đồng đội (`friendly`), thứ tự giống chế độ fusion.
   - Chế độ này không dùng hồ sơ ngoại hình. `ProfileSubmitted` và `TagScanned` chỉ được nhận ở đúng chế độ của chúng.
6. **Chọn mã trong tâm ngắm** (hàm thuần `pickTag`, có test):
   - Ưu tiên mã nằm trong khung người có tâm ngắm (pose); nhiều mã thì lấy mã gần tâm nhất.
   - Không thấy người (ví dụ đứng quá gần) thì lấy mã có ô vuông chứa tâm ngắm.

## Ghi chú triển khai

- **Giải mã bit tự viết** (`apps/web/src/vision/tags/decode.ts`). Bộ giải mã gốc của js-aruco2 chỉ đọc được mã
  ≥ 8 px/ô, tức khoảng 2,5 m với mã 18 cm.
  - Mình chỉ dùng của thư viện: tìm đường viền, tìm tứ giác ứng viên, và bảng mã.
  - Phần đọc bit: lấy mẫu 3×3 ở tâm mỗi ô qua homography.
  - Ngưỡng sáng/tối = trung điểm giữa độ sáng viền đen và vùng trắng quanh mã.
  - Kết quả với ảnh tổng hợp: đọc được từ 2,5 px/ô ở mọi góc xoay đã thử.
    Trang in PDF thu nhỏ vẫn đọc được ở 22 px cho cả mã, khoảng 8 m với camera 1280 px.
- **js-aruco2 gắn API vào `this` ở cấp module.** Đóng gói thành ES module thì `this` là undefined.
  - Cách xử lý: plugin Vite `arucoCommonJs` (`apps/web/vite.config.ts`) đổi các dòng đó sang `exports` / `require`.
  - Plugin áp cho cả bundle chính và worker.
- **Trang in `#/print`.**
  - Ô đen 18 cm, lề giấy 1,5 cm làm vùng trắng quanh mã.
  - Đã đo trên PDF xuất từ Chromium: đúng 18,0 cm.
  - Trang in không kết nối server. Link ở sảnh mở tab mới để không rớt kết nối phòng.

## Hệ quả

- Tầm bắn bị giới hạn bởi kích thước mã. Ở 1280×720, ô 18 cm cần khoảng ≥ 20 px để đọc, tức khoảng 8 m.
  Chưa đo ngoài thực tế.
- Người chơi phải in giấy và dán áo. Đổi lại, chế độ này không cần quét ngoại hình và không gửi embedding.
