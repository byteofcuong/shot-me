# ADR 0008 — Đấu theo hiệp, tiền và cửa hàng, độ giật

- Trạng thái: **Accepted** (2026-12-22)
- Thay thế: luật "đủ số mạng hạ hoặc hết giờ" của Phase 3

## Bối cảnh

Người dùng muốn nhịp chơi kiểu bắn súng hiện đại: ít mạng, hết mạng thì chờ hiệp sau, có tiền mua súng và giáp, có súng
trên tay, giật, ngắm, nạp đạn.

## Quyết định

1. **Trận gồm nhiều hiệp.** Mặc định: thắng 3 hiệp, 3 mạng mỗi hiệp, 3 phút, hồi sinh sau 6 giây
   (từ 2026-12-31 mặc định là 1 mạng, không hồi sinh trong hiệp; phòng vẫn chọn được tới 5 mạng). Bỏ hẳn chế độ cũ
   thay vì giữ song song: hai bộ luật làm giao diện và kiểm thử phức tạp gấp đôi.
2. **Cửa hàng trước mỗi hiệp**, 30 giây, mọi người bấm xong thì còn 5 giây. Không mua được giữa hiệp: lúc đó phải nhìn đường.
3. **Tiền** do server giữ, chỉ gửi cho chính chủ. Thua liên tiếp được bù thêm để đội yếu còn cơ hội.
4. **Hết mạng thì mất đồ, còn mạng thì giữ.** Nhờ đó giữ mạng cũng có giá trị.
5. **Độ giật và độ toả nằm ở client**, làm lệch hình dưới tâm ngắm đứng yên. Phát súng tính theo điểm tâm ngắm đang chỉ
   thật. Server không kiểm được độ giật (client sửa code thì bỏ được), nhưng vẫn chặn tốc độ bắn, đạn, súng sở hữu.
6. **Chặn tốc độ bắn hai lớp** (I17) vì súng tự động 75 ms qua mạng di động hay tới dồn cục.
7. **Súng 3D bằng three.js, tải lười** khi vào trận. Âm thanh tổng hợp bằng WebAudio, súng tự dựng: không có asset ngoài.

## Hệ quả

- Hết giờ mà hai đội lệch người thì đội đông có lợi, vì tính tổng số mạng. Chấp nhận: chủ phòng nên chia đều.
- Giá, sát thương, tiền thưởng là giá trị khởi điểm (`packages/shared/src/constants.ts`), chỉnh sau khi chơi thật.
