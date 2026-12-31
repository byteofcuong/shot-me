# Handoff: Nhận người qua quần áo từng phần

- Ngày (UTC): 2026-12-30 23:41
- Nhánh: main, sau fce4d8c (thay đổi của phiên này chưa push)
- Giai đoạn: Phase 12 (`docs/plan.md`).

## Đã xong

- `Outfit`: mô tả quần áo theo sáu phần cơ thể, chỉ lấy màu ở lõi thân — `apps/web/src/vision/bodyMask.ts`, `embedders/colorLayout.ts`.
- Server so từng phần, cặp mặc giống nhau, lệnh `Identify` — `packages/shared/src/outfit.ts`, `apps/server/src/rules/combat.ts`.
- Khoảng cách đo theo thân (`ShotClaim.stature`) — `apps/web/src/vision/shape.ts`, `packages/shared/src/range.ts`.
- Tên và máu trên đầu người được nhận ra; HUD chỉ còn báo cảm biến khi có lỗi; lời nhắc mặc khác màu.
- Bỏ MobileNet khỏi trận (phòng thử nghiệm vẫn dùng).
- Mặc định một mạng mỗi hiệp, không hồi sinh trong hiệp (phòng vẫn chọn được tới 5) — `packages/shared/src/constants.ts`.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` khi người dùng đồng ý. Client và server phải lên cùng lúc (`game-v3`).
2. Thử với người thật theo "Thử nhận người (Phase 12)" trong `docs/field-test.md`.
3. Nếu số đo thật chưa đạt: xin phép tải OSNet, thêm thành một khối nữa của `Outfit`.

## Quyết định & lý do

- So quần áo từng phần thay cho một cosine; bỏ MobileNet (ADR: docs/decisions/0013-outfits-part-by-part.md).

## Rủi ro / câu hỏi mở

- Mọi số đo là giả lập từ ảnh một người. Chưa có số đo người thật, chưa chạy trên điện thoại thật.
- Hai người mặc cùng màu vẫn không phân biệt được; game chỉ cảnh báo.
- Chế độ mã dán áo: mới đi tới màn đọc mã trên máy ảo (camera giả không có mã), luật thì có test ở server.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 289 (shared 54, server 101, web 134) · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi hết trận, hai lần: không lỗi console. Sảnh 8 người, vùng chạm ≥ 48 px ở 375 và 412 px.
- Reviewer độc lập nêu năm lỗi ở phần quyết định trúng đạn, đã sửa cả năm (ADR 0013).
- Bài thử 3v3 (ADR 0013): đồ thường 67 % → 84 % đúng, sáu màu khác hẳn 91 % → 94 %.
- CPU chậm 4 lần: đang bắn 60–91 khung hình/giây (trước 67).
