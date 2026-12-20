# ADR 0001 — Nhận diện trúng đạn bằng fusion 3 lớp

- Trạng thái: **Accepted** (2026-12-20)
- Người quyết định: chủ dự án

## Bối cảnh

Game bắn bằng camera điện thoại cần biết (1) có trúng người thật không, (2) trúng ai, (3) trúng vùng nào.
Webapp phải chạy trên Safari iOS → không có Web Bluetooth, UWB, điều khiển đèn flash.

## Các phương án đã xét

| Phương án             | Kết luận                                                            |
| --------------------- | ------------------------------------------------------------------- |
| ArUco/AprilTag dán áo | Chính xác nhất, nhưng phải in → giữ làm chế độ tuỳ chọn             |
| Màu áo đội + pose     | Chỉ biết đội, không biết người → không đủ                           |
| Nhận diện khuôn mặt   | Nặng, nhạy cảm, bắn sau lưng không được → loại                      |
| Appearance re-ID      | Không cần đồ, biết người → **chọn** làm lớp nhận dạng chính         |
| GPS + la bàn          | Không đủ chính xác một mình → **chọn** làm lớp lọc & chống gian lận |
| Bluetooth/UWB, flash  | Không có trên web iOS → loại                                        |

## Quyết định

Pipeline mỗi phát bắn:

1. **Detect** — MediaPipe person detection/pose trên frame hiện tại. Không có người trong tâm ngắm → trượt.
2. **Zone** — keypoint pose xác định `HitZone` (head/torso/limb).
3. **Re-ID** — crop người trong tâm ngắm → embedding → cosine similarity với `AppearanceProfile` của **đội đối phương** → `Candidate[]`.
4. **Geo gate (server)** — với mỗi candidate, kiểm tra bearing từ shooter tới target nằm trong nón ngắm
   (± sai số heading + sai số GPS) và khoảng cách ≤ `maxRangeM`. Tính `fusedScore`.
5. **Decide (server)** — `fusedScore` cao nhất vượt ngưỡng và cách biệt đủ với ứng viên thứ hai → `Hit`;
   ngược lại `ShotRejected(ambiguous)`.

Khuyến nghị người chơi: phân đội bằng băng tay/băng đô màu, quần áo cá nhân khác nhau.

## Hệ quả

- Cần bước "quét ngoại hình" ở sảnh (MatchState `scanning`).
- Embedding (không phải ảnh) được gửi lên server để server so khớp chéo và chống gian lận. Cần nêu rõ trong
  màn hình xin quyền.
- Độ chính xác re-ID ngoài thực tế **chưa được kiểm chứng** → Phase 0 là prototype đo đạc trước khi làm game.
- Ngưỡng và trọng số fusion là tham số cấu hình, sẽ hiệu chỉnh từ dữ liệu Phase 0.

## Câu hỏi mở

- Model re-ID nào chạy đủ nhanh trên Safari iOS (TF.js/ONNX Runtime Web/MediaPipe image embedder)?
- So khớp re-ID chạy ở client (gửi candidates) hay server (gửi embedding của crop)? Ảnh hưởng chống gian lận và độ trễ.
