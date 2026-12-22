# ADR 0012 — Ngập màu, và mọi màn nối thành một đoạn phim

- Trạng thái: **Accepted** (2026-12-23)
- Thay: ADR 0011 điểm 1 (nền xám), 3 (menu sáng) và 6 (nhân vật 3D ở trang chủ)

## Bối cảnh

Bản "đơn giản" bị chê đơn điệu, cả hình lẫn giao diện. Người dùng xem bản vẽ rồi duyệt năm màn: trang chủ, sảnh, cửa hàng, trận,
bị hạ. Yêu cầu thêm: chuyển động mượt "theo kiểu motion graphic".

## Quyết định

1. **Màu đội tràn cả màn hình.** Trên đó chỉ có đen, trắng và chữ rất đậm. Không hộp, không viền. Súng và quần áo đen, chỉ mũ có màu.
2. **Một hình lặp lại khắp nơi: vòng nòng súng màu trắng.** Nó là chữ O trong tên, đường đi giữa các màn, nút bắn, đồng hồ hồi sinh và
   biểu tượng app.
3. **Các màn nối nhau bằng cách bay qua nòng súng** (`ui/iris.ts`). Màn cũ đứng yên với dữ liệu cuối cùng của nó cho tới khi màn hình đen
   hẳn, rồi mới đổi (`useScreen` trong `App.tsx`). Vì vậy lúc React dựng màn mới, người chơi không thấy khựng.
4. **Chỉ chuyển động bằng `transform` và `opacity`**, một bộ đường cong chung (`ui/motion.ts`, `styles.css`). Kệ súng tự tính vị trí từng hàng
   để khi chọn chỉ cần dịch chuyển, trình duyệt không phải dàn trang lại. Ngoại lệ: vòng nòng vẽ bằng canvas để luôn sắc nét, và
   vòng đạn là nét SVG.
5. **Trang chủ dùng ảnh nhiều lớp thay cho 3D.** Thân, súng và bốn cái mũ là ảnh riêng, khớp nhau từng điểm ảnh. Bỏ mô hình GLB,
   `fx/hero.ts` và `meshoptimizer`.
6. **Việc nặng làm lúc không ai nhìn.** Súng 3D dựng và nạp shader khi người chơi đọc màn "Mở camera". Trong cửa hàng AI chỉ chạy vài lượt
   để khởi động rồi nghỉ. Lúc cửa hàng mở ra đường phố, AI đợi 0,7 giây, trừ khi có phát bắn cần nó.
7. **Màn bị hạ giữ hình camera**, chuyển đen trắng; người hạ bạn đứng trong đó, nhìn từ mặt đất lên. Nút bắn ở nguyên chỗ và đếm lùi.
8. **Máy bật giảm chuyển động** thì mọi màn đổi ngay, không bay.

## Hệ quả

- Đổi màu đội phải sửa ở `styles.css`, `Combat.tsx`, `index.html`, `vite.config.ts` và `tools/key-art` (ánh sáng trên nhân vật lấy theo màu nền).
- Màn mới phải để `App.tsx` đổi, không tự hiện, nếu không sẽ mất đoạn chuyển cảnh.
- Mọi khẩu súng giờ cùng màu đen, phân biệt bằng dáng và tên.
