# ADR 0011 — Giao diện đơn giản, nhân vật mới, người chơi tự chọn mũ

- Trạng thái: **Accepted** (2026-12-22); điểm 1, 3 và 6 đã được ADR 0012 thay
- Thay: ADR 0010 điểm 8 và 9 (mặt nạ thú, suy ra từ thứ tự trong đội)

## Bối cảnh

Ba lần làm hình trước (mặt nạ thú, áo giáp, đồ techwear) đều bị chê: nhiều chi tiết, nhiều màu, "rối chứ không ngầu". Ảnh do AI
vẽ cũng bị loại. Yêu cầu là "ngầu đơn giản": khối sạch, ít màu, nền trống. Người dùng duyệt một bản thử rồi mới đưa vào game.

## Quyết định

1. **Ba màu nền và hai màu đội.** Xám `#b4b8c0`, đen, trắng. Đỏ và xanh chỉ dùng cho thứ thuộc về một đội; ngoại lệ là nút nhập mã,
   dấu bắn trúng đầu hoặc hạ gục, và cảnh báo (máu thấp, sắp hết giờ, lỗi). Không gradient, không cạnh chéo, không phát sáng.
2. **Một font**, Be Vietnam Pro, chữ lớn dùng nét 900. Bỏ Chakra Petch.
3. **Menu sáng, màn hình có camera tối.** Biến CSS theo vai trò (`--bg`, `--fg`, `--panel`, `--act`) đổi giá trị trong `.combat`, `.scanner`
   và `.lab`, nên cùng một nút dùng được ở cả hai nơi.
4. **Bốn nhân vật cùng một bộ đồ đen, khác nhau ở mũ và dáng:** Nón Lá, Vô Diện, Vạch Đen, Mắt Thần. Dựng từ mã nguồn trong
   `tools/key-art`; nếp vải do Blender mô phỏng. Không dùng file hay logo của ai.
5. **Người chơi chọn mũ, server giữ.** Trước đây mũ suy ra từ thứ tự trong đội nên không thể chọn. Giờ `CreateRoom` và `JoinRoom`
   nhận `mask` (không bắt buộc, client cũ vẫn vào được), server trả về trong `PublicPlayer.mask` và không để hai đồng đội trùng mũ
   (I32). Lựa chọn lưu trong `localStorage`.
6. **Chỉ trang chủ dùng 3D.** Mỗi mô hình khoảng 350 KB nhờ số nguyên và nén meshopt, tải khi chọn, lưu ở cache `shotme-players`. Trong lúc
   tải, hoặc máy không có WebGL, trang hiện ảnh tĩnh. Chỉ vẽ lại khi có chuyển động. Các màn hình khác dùng ảnh webp khoảng 20 KB.

## Hệ quả

- Client bản mới cần server bản mới (`PublicPlayer.mask`). Hai phần deploy cùng nhau nên không cần bước chuyển tiếp.
- Đội tối đa bốn người và có đúng bốn mũ. Muốn đội đông hơn thì phải thêm mũ.
- Đổi màu xám nền thì phải sửa ở `styles.css`, `index.html`, `vite.config.ts` và `tools/key-art/pack.py`.
