# ADR 0009 — Đạn chỉ trúng cơ thể, bắn đúng nhịp, AI chạy ở worker

- Trạng thái: **Accepted** (2026-12-22)
- Liên quan: ADR 0001 (fusion), ADR 0003 (so khớp ở server), ADR 0007 (hai model và theo vết)

## Bối cảnh

Chơi thử Phase 7 trên điện thoại: máy lag; bắn trượt vẫn trừ máu; súng bắn chậm hơn thông số; headshot nhầm cả hai chiều.

Nguyên nhân tìm được:

- **Trượt vẫn trúng:** chỉ cần tâm ngắm nằm trong khung chữ nhật quanh người. Khoảng trống cạnh cổ, dưới tay, giữa hai
  chân đều tính là "limb".
- **Headshot sai:** vùng đầu lấy từ các điểm trên mặt. Điện thoại che mặt thì các điểm đó bị đoán bừa.
- **Bắn chậm:** súng chỉ bắn ở frame kế tiếp sau khi hết thời gian chờ, nên mỗi phát mất thêm tới một frame.
- **Lag:** hai model chạy trên main thread, chặn cả hình lẫn nút bấm.

## Quyết định

1. **Cơ thể là các khối đặc** (`vision/shape.ts`): đầu, cổ, thân, tay, chân. Đạn phải chạm khối mới trúng; sai số cho phép
   rất nhỏ (`AIM_TOLERANCE`). Không chạm thì `hitZone = null`, và server loại phát bắn (`no-target`).
2. **Đầu đặt theo vai và thân** khi các điểm trên mặt không khớp với chúng.
3. **Người phải "đặc" mới bắn trúng** (`Person.solid`): model body đã xác nhận và không vừa mất dấu. Bóng ma của model pose
   (ghế, cây) không ăn đạn.
4. **Phát bắn xét theo lúc bóp cò** (`vision/timeline.ts`): chờ lần nhìn kế tiếp rồi nội suy vị trí người về đúng thời điểm đó.
5. **Nhịp bắn có đồng hồ riêng** (`game/fireClock.ts`), không phụ thuộc FPS. Mỗi phát mang thời điểm đáng lẽ nó nổ.
6. **AI chạy trong Web Worker** (`vision/worker.ts`). Máy không có WebGL trong worker (iOS dưới 17) thì chạy trên trang như cũ.
   Khung hình chỉ chuyển giữa hai luồng của cùng trang, không rời máy.
7. **AI hỏng thì tự khởi động lại** (`LastingKit`): iOS có thể lấy mất worker hoặc GPU giữa trận. Mất 3 worker thì về trang.
8. **Embedding gửi dạng nén** (`packEmbedding`, 8 bit rồi base64). Server vẫn đọc dạng danh sách số của bản app cũ.

## Lưu ý khi sửa phần nạp model

MediaPipe nạp lại wasm loader cho từng model rồi xoá đi, nhưng trình duyệt chỉ chạy một ES module một lần. Vì vậy model thứ hai
trở đi hỏng **âm thầm**: game vẫn chạy, chỉ kém chính xác. `visionFileset()` giữ loader lại cho mọi model. Lúc nạp, cả ba model được chạy nháp một lần
để lần biên dịch đầu không làm đứng hình hay bị tưởng là worker chết. Khi nâng
`@mediapipe/tasks-vision` phải kiểm tra console không có "body detector unavailable" hoặc "MobileNet unavailable".

## Kết quả đo

Trên máy bàn (GPU Intel UHD), một ảnh mẫu, Edge; "chậm ×4" là giả lập CPU chậm.

| Phép đo                                   | Trước            | Sau              |
| ----------------------------------------- | ---------------- | ---------------- |
| Bắn vào khoảng trống cạnh người (40 phát) | 36 phát trúng    | 0 phát           |
| Nhịp bắn súng trường, chậm ×4             | 216 ms (đặt 125) | 100 ms (đặt 100) |
| FPS khi thấy người, chậm ×4               | 35               | 127              |
| FPS khi đang xả đạn vào người, chậm ×4    | 7                | 110              |
| Dung lượng mỗi phát bắn                   | 7,3 KB           | 1,4 KB           |

## Hệ quả

- Ngắm khó hơn trước: phải trúng người thật. Độ toả lúc đứng yên và sát thương trong `constants.ts` đã chỉnh theo.
- Người vừa bước vào khung chưa ăn đạn cho tới khi model body xác nhận.
- **Chưa đo trên điện thoại thật**; xem `docs/field-test.md`.
