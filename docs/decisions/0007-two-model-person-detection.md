# ADR 0007 — Tìm người bằng hai model và theo vết qua nhiều frame

- Trạng thái: **Accepted** (2026-12-22)
- Liên quan: ADR 0001 (fusion 3 lớp), ADR 0003 (so khớp ở server)
- Điểm 4 (vùng trúng) được thay bằng ADR 0009

## Bối cảnh

Khi thử thật, thỉnh thoảng app không thấy người dù họ đứng ngay trong tâm ngắm. Nghi vấn: điện thoại che mặt.

MediaPipe Pose bắt đầu từ khuôn mặt. Đo trên một ảnh mẫu (vẽ hình chữ nhật đen làm điện thoại), số frame tìm thấy
người trên tổng 24 frame:

| Tình huống                            | Chỉ pose (cũ) | Hai model (mới) |
| ------------------------------------- | ------------- | --------------- |
| Cả người, che mặt                     | 24            | 24              |
| Đứng gần, khung cắt ngang eo, che mặt | **0**         | **24**          |
| Đứng gần, điện thoại to che mặt       | **0**         | **21**          |
| Người nhỏ trong khung, điện thoại to  | 13            | 23              |
| Khoảng 8 m, che mặt                   | 13            | 21              |
| Khoảng 13 m                           | **0**         | **23**          |
| Không có người                        | 0             | 0               |

Vậy che mặt một mình không phải nguyên nhân chính. Pose hỏng khi che mặt **cộng với** đứng gần (mất nửa người), và khi ở xa.

## Quyết định

1. **Thêm model thứ hai, EfficientDet-Lite0** (nhận dáng cả người, Apache-2.0). Mỗi frame chỉ chạy một model
   (`pickModel`), nên chi phí mỗi frame gần như cũ. Model này không tải được thì game vẫn chạy với pose.
2. **Cắt vùng (ROI) trước khi đưa vào model body.** Đầu vào chỉ 320 × 320; cắt quanh tâm ngắm giúp thấy người ở xa.
3. **Theo vết (`PersonTracker`).** Gộp hai model thành một người, giữ người bị mất vài frame, bỏ khung xương méo.
4. **Vùng trúng.** Có pose tốt thì lấy theo pose; chỉ có khung người thì ước lượng theo tỉ lệ cơ thể.
5. **Nhớ ngoại hình.** Embedding là trung bình vài lần nhìn gần đây, và lúc quét có thêm bước "giơ điện thoại như đang
   ngắm" để hồ sơ có cả dáng che mặt. `embedderVersion` đổi thành `game-v2:…`.
6. **Khoảng cách theo chiều cao trong khung (`visualRangeM`).** Dùng để tính suy giảm sát thương và đổi trọng số ứng
   viên trong fusion (sàn `minRange = 0,35`, không loại ai). Người bị khung cắt thì coi như không biết khoảng cách.
7. **GPS** qua bộ lọc Kalman có trọng số theo sai số.

## Hệ quả

- Lần đầu tải thêm khoảng 7 MB model, sau đó nằm trong cache.
- `bbox` do client gửi nên client gian lận được khoảng cách: lợi nhất là tránh suy giảm sát thương, không bắn được
  người ngoài cổng GPS.
- **Giới hạn của phép đo:** một ảnh mẫu, GPU máy bàn. Chưa đo trên điện thoại thật; xem phần thử hiệp đấu trong
  `docs/field-test.md`.
