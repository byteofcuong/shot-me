---
paths:
  - "apps/web/**"
---

# Quy tắc frontend (apps/web)

- Mobile-first, dọc (portrait). Kiểm tra trên viewport 375×812 và 412×915.
- Camera: `getUserMedia({ video: { facingMode: { ideal: "environment" } } })`, chỉ gọi sau một user gesture
  (bắt buộc trên iOS). Luôn dừng track khi rời màn hình.
- HUD vẽ bằng Canvas/DOM overlay phía trên `<video>`; không re-render toàn bộ UI mỗi frame.
- Vùng chạm tối thiểu 48×48px; nút bắn nằm trong tầm ngón cái.
- DeviceOrientation trên iOS cần `DeviceOrientationEvent.requestPermission()` sau user gesture.
- Vibration API không có trên iOS: luôn kèm phản hồi hình ảnh/âm thanh.
- Chuỗi hiển thị lấy từ `src/i18n/vi.ts`, không hard-code.
- Không gửi frame/ảnh lên mạng. Chỉ gửi message theo schema trong `packages/shared`.
