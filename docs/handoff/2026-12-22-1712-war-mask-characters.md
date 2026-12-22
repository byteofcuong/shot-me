# Handoff: Nhân vật 3D mới — mặt nạ chiến và giáp

- Ngày (UTC): 2026-12-22 17:12
- Nhánh: main, sau 48824c6 (chưa push)
- Giai đoạn: chỉnh hình ảnh sau Phase 9.

## Đã xong

- Dựng lại bốn nhân vật (hổ, trâu, ưng, rồng): mặt nạ thép, giáp nhiều lớp, áo choàng rách — `tools/key-art/{sdf,helmets,figure}.py`.
- Render lại toàn bộ chân dung, mặt nhỏ, tranh trang chủ và biểu tượng app — `apps/web/public/{art,icons}`. Tên file không đổi.
- Ống ngắm nhiệt ở trang chủ bắt đầu từ ưng để không che mặt hổ — `apps/web/src/ui/Poster.tsx`.
- Bỏ `tools/key-art/masks.py` (mặt nạ giấy cũ).

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` để deploy khi người dùng đồng ý.
2. Thử trên điện thoại thật theo `docs/field-test.md`.

## Rủi ro / câu hỏi mở

- Ổ C của máy dựng gần đầy; bốn file nhân vật cần khoảng 120 MB. Chỉ render hai đến ba cảnh cùng lúc, nhiều hơn thì GPU hết bộ nhớ.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 245 · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi: quét, mua, bắn, hạ, hồi sinh; không lỗi console. Đã xem sảnh 8 người và trang chủ ở ba cỡ màn hình.
