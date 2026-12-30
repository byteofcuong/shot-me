# ADR 0013 — Nhận người qua quần áo từng phần, hỏi trước khi bắn

- Trạng thái: **Accepted** (2026-12-31)
- Thay: phần "bộ embedding" của ADR 0003 và ADR 0007 điểm 5 (MobileNet + màu, so bằng một cosine)
- Liên quan: ADR 0001 (fusion), ADR 0009 (khối cơ thể)

## Bối cảnh

Người dùng hỏi game đã nhận đúng người trong trận 3v3 chưa. Chưa có số đo với người thật (cổng Phase 0 chưa chạy), nên tôi dựng
một bài thử: một ảnh người, đổi màu đồ thành 13 bộ, ghép lên ba nền, bảy kiểu ánh sáng (có bóng râm riêng trên người, ngược sáng,
chói), bốn khoảng cách, có điện thoại che mặt và ảnh lật ngược. Mọi phát bắn đi qua đúng AI của game và `decideHit`, GPS sai 5 m.

Bản cũ (MobileNet + màu, một cosine) trên bài thử đó: đồ thường chỉ 67 % đúng, 5 % trừ máu nhầm địch khác, ngắm đồng đội thì 7 %
số phát làm địch mất máu. Ba nguyên nhân: nền phía sau lọt vào vùng lấy màu; ngưỡng tuyệt đối không phân biệt được vì nửa bộ đồ
của ai cũng giống nhau; bóng râm đổi lớp sáng tối của vải.

## Quyết định

1. **`Outfit` thay cho embedding cũ** (`game-v3`): sáu phần (đầu, ngực, eo, đùi, ống chân, tay), mỗi phần 19 số: 12 sắc màu,
   3 mức đen xám trắng, 4 mức sáng tối so với cả bộ đồ. Mỗi điểm ảnh bỏ phiếu mềm giữa hai ô cạnh nhau.
2. **Chỉ lấy điểm ảnh ở lõi cơ thể** (`vision/bodyMask`): 62 % bề dày quanh xương của các khối trong `vision/shape`. Khoảng trống
   giữa hai chân và mép người không còn được tính là quần áo.
3. **Bỏ MobileNet khỏi trận đấu.** Nó không được huấn luyện để nhận người và trên bài thử chỉ làm điểm số sát nhau hơn. Phòng thử
   nghiệm vẫn giữ để so sánh. Một phát bắn giờ mang khoảng 150 byte thay vì 1,4 KB.
4. **Hồ sơ lưu ba kiểu ánh sáng** cho mỗi lần nhìn: như thấy, bóng râm, nắng xiên (`LIGHTS`). `PROFILE_MAX_EMBEDDINGS` lên 72.
5. **Server so từng phần** (`shared/outfit.ts`): điểm là trung bình có trọng số của các phần cả hai ảnh đều thấy; một món đồ chính
   (ngực, eo, đùi) lệch hẳn thì điểm bị chia đôi (`MIN_GARMENT`), xét trên từng mẫu của hồ sơ rồi mới lấy mẫu tốt nhất. Phải có
   ít nhất một món đồ chính ở cả hai ảnh. Áo đỏ không khớp áo đen dù quần giống nhau.
   Tham số riêng: `OUTFIT_FUSION_PARAMS`. Phòng dùng bản app cũ vẫn so bằng cosine như trước.
6. **`LookAlike`**: quét xong, server báo các cặp mặc giống nhau (`RoomSnapshot.lookAlikes`); màn quét và màn mở camera hiện lời nhắc
   đổi áo, đội mũ hoặc dùng mã dán.
7. **`Identify`**: điện thoại hỏi server "người gần tâm ngắm là ai" trước khi bắn, tối đa ba lần mỗi giây. Tên và máu của người
   đó hiện trên đầu họ; đồng đội có nhãn trắng. Không tốn đạn, không đổi gì trên server. Câu hỏi không mang vị trí và câu trả lời
   không dùng vị trí: nếu dùng, một máy gian lận quét la bàn giả sẽ dò ra hướng đối thủ mà không mất gì.
8. **Khoảng cách đo theo thân** (`ShotClaim.stature`, `statureOf`): chiều dài vai tới hông chia 0,3; server lấy số lớn hơn giữa
   nó và chiều cao khung người. Người ngồi xuống hoặc bị khung hình cắt không còn bị coi là đứng xa.

Đã thử và bỏ: trừ trung bình cả phòng rồi cân theo Fisher (không hơn, người ngoài cuộc lọt nhiều hơn); ngưỡng riêng cho cặp
`LookAlike` (mất 5–13 % phát đúng để bớt 1 % phát nhầm).

## Kết quả đo

Bài thử nói trên, 3v3, mọi cách chia đội, có GPS:

| Sáu người mặc    | Đúng người  | Nhầm sang địch khác | Ngắm đồng đội, địch mất máu | Người ngoài bị tính |
| ---------------- | ----------- | ------------------- | --------------------------- | ------------------- |
| Sáu màu khác hẳn | 91 % → 94 % | 2 % → 0 %           | 3 % → 0 %                   | 36 % → 33 %         |
| Đồ thường        | 67 % → 84 % | 5 % → 3 %           | 7 % → 5 %                   | 21 % → 14 %         |
| Ba tối, ba sáng  | 70 % → 84 % | 6 % → 2 %           | 8 % → 3 %                   | 23 % → 15 %         |

Trong bộ "đồ thường" có bốn người mặc gần như cùng màu tối; `LookAlike` báo đúng các cặp đó.

## Review độc lập

Một reviewer không viết mã đã đọc thay đổi và nêu năm lỗi, đều đã sửa và có test: so cặp giống nhau trước khi kiểm tra quyền (có
thể làm treo server); phạt lệch áo sau khi chọn mẫu; người đứng nghiêng sau vật che bị coi là rất xa; `Identify` dò được hướng;
câu trả lời "không chắc" làm mất dấu trúng đoán trước.

## Giới hạn

- **Một người, một dáng.** Bài thử không có khác biệt về vóc dáng, tóc, kiểu áo, cũng không có người thật quay lưng hay chạy.
  Số liệu chỉ để so trước với sau, không phải độ chính xác ngoài sân.
- Hai người mặc cùng màu thì không cách nào phân biệt bằng màu. Lối ra là `LookAlike` và chế độ mã dán áo.
- Người ngoài cuộc mặc giống một người chơi vẫn bị tính; cổng GPS ở tầm 3–12 m quá rộng để chặn.
- Muốn hơn nữa cần model nhận người chuyên dụng (OSNet), phải tải về và đo bằng người thật.
- Bản app cũ và mới không quét chung một phòng được (I9), như mọi lần đổi `embedderVersion`.
