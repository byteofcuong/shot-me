# Handoff: Giao diện ngập màu và chuyển cảnh liền mạch

- Ngày (UTC): 2026-12-22 22:22
- Nhánh: main, sau dff490a (bốn commit chưa push)
- Giai đoạn: Phase 11 (`docs/plan.md`).

## Đã xong

- Năm màn người dùng đã duyệt: trang chủ, sảnh, cửa hàng, trận, bị hạ — `apps/web/src/screens`.
- Các màn còn lại theo cùng kiểu: luật chơi, an toàn, quét, mở camera, hết hiệp, kết quả, mã dán áo, phòng thử nghiệm.
- Hệ chuyển động: bay qua nòng súng `ui/iris.ts`, đường cong `ui/motion.ts`, số lăn và chữ thay chỗ `ui/Roll.tsx`.
- Bộ hình mới và biểu tượng app — `tools/key-art`, `apps/web/public/art`, `public/weapons`, `public/icons`.

## Đang dở

- Không có.

## Bước tiếp theo (theo thứ tự)

1. Push `main` để deploy khi người dùng đồng ý.
2. Thử trên điện thoại thật theo `docs/field-test.md`; xem thêm: chuyển cảnh trên iPhone, HUD có đọc được ngoài nắng không.

## Quyết định & lý do

- Màu đội tràn màn hình, vòng nòng súng nối các màn (ADR: docs/decisions/0012-flooded-colour-and-one-film.md).

## Rủi ro / câu hỏi mở

- Chưa đo trên điện thoại thật. Số đo dưới đây là trên máy tính.
- Chế độ mã dán áo chưa chơi thử lại trọn trận với giao diện mới.

## Trạng thái kiểm chứng

- typecheck, lint, build: pass · Test: pass, 264 · Thử trên điện thoại thật: chưa.
- E2E bằng Edge, hai người chơi hết trận: không lỗi console. Đã xem sảnh 8 người, trang chủ ở 360, 375, 390, 412 và 1280 px.
- Số khung hình mỗi giây khi chuyển cảnh, một máy: menu và cửa hàng 135–144, vào trận 118, đang bắn 114. CPU chậm 4 lần: 67–142.
