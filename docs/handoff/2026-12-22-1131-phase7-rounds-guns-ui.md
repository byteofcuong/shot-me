# Handoff: Phase 7 — Hiệp đấu, cửa hàng, súng 3D, giao diện mới

- Ngày (UTC): 2026-12-22 11:31
- Nhánh: main @ 0a0a507
- Giai đoạn: Phase 7 xong phần code; còn thử trên điện thoại thật.

## Đã xong

- Luật theo hiệp, tiền, cửa hàng, giáp, mũ, túi y tế, hỗ trợ, bảo vệ sau hồi sinh: `apps/server/src/rules/{engine,combat,economy}.ts`,
  số liệu ở `packages/shared/src/constants.ts` (ADR 0008).
- Súng 3D và hiệu ứng: `apps/web/src/fx/`. Giật, toả đạn: `game/aim.ts`. Âm thanh tổng hợp: `game/{synth,sfx}.ts`.
- Màn chiến đấu tách thành `apps/web/src/screens/combat/`; vòng lặp camera, ngắm, bắn ở `engine.ts`.
- Tìm người bằng hai model và theo vết: `apps/web/src/vision/{detector,body,roi,tracker,appearance}.ts` (ADR 0007).
- Thiết kế lại mọi màn hình; token màu ở `apps/web/src/styles.css`.
- Sửa theo review độc lập: chuyển chủ phòng khi mất kết nối, xoá phòng bỏ hoang, một socket một chỗ, gửi phát bắn đúng
  thứ tự, chặn tốc độ bắn bền vững, chặn tầm bắn khi không có GPS, bỏ phát bắn sau giờ, gửi lại `Loadout` ở trận sau.
- Ontology v6, `docs/field-test.md` thêm phần thử hiệp đấu.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Thử trên iPhone và Android thật theo `docs/field-test.md`, phần "Thử hiệp đấu".
2. Chỉnh sát thương, giá, độ giật trong `constants.ts` theo kết quả.
3. Còn mở từ trước: cổng Phase 0 (độ chính xác re-ID) chưa có số liệu, ADR 0002 chưa viết.

## Quyết định & lý do

- Bỏ hẳn chế độ "đủ mạng hạ" — tránh giữ hai bộ luật (ADR 0008).
- Mỗi frame chỉ chạy một model — giữ chi phí gần như cũ (ADR 0007).
- Mất kết nối không làm cắt giờ mua đồ, chỉ rời phòng mới cắt — mạng chập chờn không nên bị phạt.

## Rủi ro / câu hỏi mở

- Chưa đo FPS, độ nóng với cảnh 3D cộng hai model trên điện thoại.
- Phép đo nhận diện dùng một ảnh mẫu, trên GPU máy bàn.
- Hết giờ thì đội đông người hơn có lợi (tính tổng số mạng).
- Client sửa code vẫn bỏ được độ giật và khai sai `bbox`.
- App đã cài bản cũ phải bấm cập nhật mới chơi được với server mới.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 210 (shared 40, web 83, server 87) · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi, camera giả từ một ảnh: quét, mua, bắn, hạ, hồi sinh, 3 hiệp, tới `ended`; không lỗi console.
- Chế độ mã dán áo: chỉ xem tới màn quét mã, chưa chơi hết trận trên giao diện mới.
- Trang in mã: đã xem trên màn hình và bản in A4, hiển thị đúng.
