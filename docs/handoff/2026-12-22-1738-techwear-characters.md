# Handoff: Nhân vật kiểu techwear và giao diện bóng

- Ngày (UTC): 2026-12-22 17:38
- Nhánh: main, sau 63a47e6 (hai commit chưa push)
- Giai đoạn: chỉnh hình ảnh sau Phase 9.

## Đã xong

- Bốn nhân vật đổi sang mũ trơn sơn ánh kim, kính đen với mặt LED, áo phao đen bóng, dây đeo chéo — `tools/key-art/{helmets,figure,stage}.py`. Thay bản giáp gai ở 63a47e6.
- Chữ "Shot Me" kiểu kim loại lỏng — `tools/key-art/wordmark.py`. Tranh, chân dung, biểu tượng app render lại.
- Nền giao diện bỏ nếp giấy gấp, dùng ánh bóng `--gloss` — `apps/web/src/styles.css` và các CSS màn hình.
- Tiêu đề cửa hàng và "Bạn là …" dễ đọc hơn — `apps/web/src/screens/combat/combat.css`.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` để deploy khi người dùng đồng ý.
2. Thử trên điện thoại thật theo `docs/field-test.md`.

## Rủi ro / câu hỏi mở

- Ổ C của máy dựng gần đầy; bốn file nhân vật cần khoảng 130 MB. Chỉ render hai cảnh cùng lúc.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 245 · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi: quét, mua, bắn, hạ, hồi sinh, hết trận; không lỗi console. Đã xem sảnh 8 người.
