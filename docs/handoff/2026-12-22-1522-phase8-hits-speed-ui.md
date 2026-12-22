# Handoff: Phase 8 — Trúng đạn, tốc độ, giao diện camera nhiệt

- Ngày (UTC): 2026-12-22 15:22
- Nhánh: main @ 70aeb5f (chưa push)
- Giai đoạn: Phase 8 xong phần code; còn thử trên điện thoại thật.

## Đã xong

- Đạn chỉ trúng cơ thể, vùng đầu không phụ thuộc khuôn mặt: `apps/web/src/vision/{shape,zones,tracker,timeline}.ts`; server loại
  phát không có `hitZone`: `apps/server/src/rules/combat.ts` (ADR 0009).
- Nhịp bắn có đồng hồ riêng: `apps/web/src/game/fireClock.ts`. Chỉnh lại số liệu súng ở `packages/shared/src/constants.ts`.
- AI chạy trong worker, tự khởi động lại: `apps/web/src/vision/{worker,core,runtime,assets}.ts`.
- Embedding gửi dạng nén: `packages/shared/src/vector.ts`.
- Giao diện, biểu tượng, slogan mới; tranh chính dựng bằng `tools/key-art/render.py`.
- Ontology v7, `docs/field-test.md` thêm bài bắn vào khoảng trống.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` để deploy, rồi thử trên iPhone và Android thật theo `docs/field-test.md`, phần "Thử hiệp đấu".
2. Chỉnh `AIM_TOLERANCE` (`screens/combat/engine.ts`) nếu bắn trúng người mà bị tính trượt.
3. Còn mở từ trước: cổng Phase 0 (độ chính xác re-ID) chưa có số liệu, ADR 0002 chưa viết.

## Quyết định & lý do

- Đạn phải chạm khối cơ thể, không chỉ khung người (ADR: docs/decisions/0009-shots-hit-bodies.md).
- Giữ wasm loader dùng chung cho mọi model — nếu không, model thứ hai và ba hỏng âm thầm trong worker (ADR 0009).

## Rủi ro / câu hỏi mở

- Mọi số đo là trên máy bàn với một ảnh mẫu. FPS, độ nóng trên điện thoại chưa biết.
- iOS dưới 17 chạy AI trên trang, nên vẫn có thể lag hơn.
- Người vừa bước vào khung chưa ăn đạn cho tới khi model body xác nhận.
- App đã cài bản cũ phải bấm cập nhật để có cách tính trúng mới.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 229 (shared 42, web 99, server 88) · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi, camera giả từ một ảnh: quét, mua, bắn, hạ, hồi sinh, tới kết quả trận; không lỗi console.
- Ngắm: 36 phát vào người đúng vùng cả 36, 40 phát vào khoảng trống trượt cả 40. Giết worker giữa trận: tự hồi phục.
- Chế độ mã dán áo: chỉ xem tới màn quét mã.
