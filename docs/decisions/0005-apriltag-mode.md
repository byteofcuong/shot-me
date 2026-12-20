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

## Hệ quả

- Tầm bắn bị giới hạn bởi kích thước mã. Ở 1280×720, ô 18 cm cần khoảng ≥ 20 px để đọc, tức khoảng 8 m.
  Chưa đo ngoài thực tế.
- Người chơi phải in giấy và dán áo. Đổi lại, chế độ này không cần quét ngoại hình và không gửi embedding.
