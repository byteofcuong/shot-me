# Handoff: Phase 9 — Bắn là thấy ngay, 13 súng, mặt nạ, giao diện mới

- Ngày (UTC): 2026-12-22 16:25
- Nhánh: main @ bd0ce72 (chưa push)
- Giai đoạn: Phase 9 xong phần code; còn thử trên điện thoại thật.

## Đã xong

- Phát bắn xét ngay lúc bóp cò, dấu trúng hiện trước khi server trả lời: `apps/web/src/screens/combat/engine.ts`, `apps/web/src/game/predict.ts`.
- Gói `Nudge`: `apps/web/src/net/useGame.ts`.
- 200 máu, 13 khẩu súng, bắn từng loạt: `packages/shared/src/constants.ts`, `range.ts`; mô hình ở `apps/web/src/fx/{gunKit,moreGuns}.ts`.
- Mặt nạ theo người chơi: `apps/web/src/ui/masks.tsx`. Tranh trang chủ và ống ngắm nhiệt: `apps/web/src/ui/Poster.tsx`.
- Tranh, biểu tượng dựng lại từ mã: `tools/key-art/README.md`.
- ADR 0010, ontology v8, thêm bài đo độ trễ trong `docs/field-test.md`.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` để deploy, rồi thử trên iPhone và Android thật theo `docs/field-test.md`, phần "Thử hiệp đấu".
2. Chỉnh số liệu súng trong `constants.ts` theo cảm giác thật; test "balance" ở server báo nếu lệch quá.
3. Còn mở từ trước: cổng Phase 0 chưa có số liệu, ADR 0002 chưa viết.

## Quyết định & lý do

- Điện thoại đoán trước để hết trễ, server vẫn giữ quyền quyết định (ADR: docs/decisions/0010-instant-hits-and-balance.md).

## Rủi ro / câu hỏi mở

- Dấu trúng đôi khi hiện rồi biến mất khi server loại phát bắn. Chưa biết gặp thường xuyên tới đâu ngoài sân.
- Mạng di động rớt gói vẫn gây trễ cho người bị bắn. Muốn hết hẳn phải dùng WebRTC hoặc máy chủ gần hơn.
- Mọi số đo là trên máy bàn với một ảnh mẫu.
- App đã cài bản cũ phải bấm cập nhật; bản cũ và mới không nên chơi chung phòng (số liệu súng khác nhau).

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 245 (shared 42, web 112, server 91) · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi, camera giả từ một ảnh: quét, mua, bắn, hạ, hồi sinh, tới kết quả trận; không lỗi console. Sảnh đủ 8 người đã xem.
- Độ trễ (CPU chậm ×4, mạng 70 ms): người bắn 310 → 7 ms, người bị bắn 270 → 113 ms.
- Ngắm: 35/36 phát vào người đúng vùng (một phát vào chân bị tính trượt), 40/40 phát vào khoảng trống trượt.
- FPS lúc xả đạn vào người, chậm ×4: 71–101.
