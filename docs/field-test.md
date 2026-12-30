# Buổi thử ngoài sân — Phase 0 (đo độ chính xác nhận dạng)

Mục tiêu: biết nhận dạng ngoại hình có đủ chính xác để làm chế độ mặc định hay không (ADR 0001, cổng Phase 0).

## Chuẩn bị

- 4–8 người, mỗi người mặc **quần áo khác nhau rõ** (đây là điều kiện chơi thật, nên thử đúng như vậy).
- Ít nhất 2 điện thoại: 1 iPhone (iPhone 12 hoặc mới hơn) và 1 Android tầm trung.
- Mở trang lab đã deploy (xem `docs/deploy.md`) → **Phòng thử nghiệm nhận diện**.
- Chọn **GPU** trước. Nếu báo lỗi hoặc đứng hình, tải lại trang và chọn **CPU**. Ghi lại cái nào chạy được.

## Bước 1 — Quét ngoại hình (máy A)

1. Tab **Quét**: nhập tên, bấm **Quét 8 giây**.
2. Người được quét đứng cách khoảng 3–4 m, thấy cả người, **xoay chậm một vòng**.
3. Lặp lại cho từng người. Mỗi người nên có 15–24 mẫu.

## Bước 2 — Nhận dạng và ghi nhãn (máy A)

1. Tab **Nhận dạng**. Chọn khoảng cách và ánh sáng đúng thực tế.
2. Mọi người đi lại tự nhiên. Ngắm vào một người, bấm **tên thật** của người đó.
3. Thỉnh thoảng ngắm một người **chưa quét** (người qua đường, bạn khác) và bấm **Người khác (chưa quét)**.
4. Đủ mỗi tổ hợp khoảng 15–20 lần bấm:
   - Khoảng cách: 3 m, 8 m, 15 m.
   - Ánh sáng: nắng, râm (và trong nhà nếu có thể).

> Cổng quyết định cần **≥ 40 mẫu ở 3–8 m** và **≥ 3 người khác nhau**, nếu không công cụ sẽ báo "chưa đủ dữ liệu".

## Bước 3 — Thử chéo máy (máy B)

1. Máy A: tab **Dữ liệu** → **Xuất hồ sơ** → gửi file sang máy B (AirDrop, Zalo…).
2. Máy B: mở lab → **Dữ liệu** → **Nhập hồ sơ từ máy khác**.
3. Lặp lại bước 2 trên máy B. Bước này đo xem camera khác nhau có làm lệch màu và giảm độ chính xác không.

## Bước 4 — Xuất và phân tích

1. Trên mỗi máy: **Dữ liệu** → **Xuất file JSON**, gửi các file cho người phát triển.
2. Chạy:

   ```bash
   pnpm analyze-lab shotme-lab-*.json
   ```

3. Kết quả gồm:
   - Độ chính xác top-1 theo bộ embedding × khoảng cách × ánh sáng.
   - Tham số fusion đề xuất.
   - Kết luận cổng: `PASS`, `FAIL` hoặc `NOT ENOUGH DATA`.
4. Ghi kết luận vào `docs/decisions/0002-phase0-results.md`, chép tham số vào `DEFAULT_FUSION_PARAMS` (`packages/shared/src/constants.ts`).

## Tiêu chí cổng

| Điều kiện                             | Ngưỡng                      |
| ------------------------------------- | --------------------------- |
| Top-1 ở ≤ 8 m (bộ embedding tốt nhất) | ≥ 90 %                      |
| FPS trung bình                        | ≥ 10                        |
| Dữ liệu                               | ≥ 40 mẫu ở ≤ 8 m, ≥ 3 người |

Đạt → giữ fusion làm chế độ mặc định. Không đạt → AprilTag làm mặc định, re-ID thành phụ trợ.

## Tuỳ chọn: model OSNet (re-ID chuyên dụng)

Trang lab chạy được khi không có model này. Muốn thử thêm OSNet thì chạy `tools/export_osnet.py` trên máy
cá nhân (hướng dẫn trong đầu file) để tạo `apps/web/public/models/osnet_x0_25.onnx`, rồi deploy lại. Trang
lab tự phát hiện model và thêm dòng `osnet` vào bảng xếp hạng.

---

# Thử nhận người (Phase 12)

Cần 4–6 người, chế độ "AI ngoại hình". Thêm `?debug=1` để xem lý do trượt.

1. **Cảnh báo mặc giống nhau.** Quét xong, ghi lại màn "Mở camera" báo cặp nào. Cho hai người mặc cùng màu áo: phải báo.
2. **Tên trên đầu.** Ngắm từng người 3 giây ở 3 m, 8 m, 12 m. Ghi: hiện đúng tên, sai tên, hay không hiện.
   Làm lại khi người đó đứng trong bóng râm, quay lưng, và giơ điện thoại che mặt.
3. **Đồng đội.** Ngắm đồng đội: nhãn phải màu trắng. Bắn 10 phát: không ai được mất máu.
4. **Người ngoài.** Ngắm một người không chơi, bắn 10 phát: đếm số phát làm ai đó mất máu.
5. **Ngồi xuống.** Mục tiêu ngồi xổm ở 4 m: sát thương phải bằng lúc đứng.

# Thử hiệp đấu (Phase 7)

Cần 2 người, 2 điện thoại, 15 phút ở bãi trống. Thêm `?debug=1` vào địa chỉ để xem FPS và lý do trượt.

1. **Quét.** Xoay một vòng, rồi giơ điện thoại lên như đang ngắm khi máy báo.
2. **Thấy người.** Ở mỗi tình huống, ngắm 10 giây và ghi lại mũi tên trên đầu có biến mất không:
   - 2 m, chỉ thấy nửa người, điện thoại che mặt.
   - 5 m, 10 m, 15 m, điện thoại che mặt.
   - Quay lưng; đang chạy; trong bóng râm.
3. **Trúng đạn.** Người đứng dang tay, khoảng cách 3 m rồi 8 m. Mỗi chỗ bắn 10 phát, ghi số phát được tính:
   - Giữa thân; đầu (có và không có điện thoại che mặt): đầu phải ra headshot, thân thì không.
   - Khoảng trống cạnh cổ, dưới nách, giữa hai chân: phải là 0.
   - Trượt vô lý thì ghi lý do hiện trên màn hình.
   - Giữ cò súng `smg` hết băng: đếm thời gian, so với số đạn × 75 ms.
4. **Độ trễ.** Bắn từng phát vào người đứng yên, cả hai người nhìn máy mình:
   - Người bắn: dấu trúng phải hiện ngay. Đếm số lần hiện rồi biến mất trong 20 phát, ghi lý do.
   - Người bị bắn: máy rung sau bao lâu. Thử bằng Wi-Fi và bằng 4G.
5. **Cảm giác súng.** Giật có quá tay không, ngắm có đỡ hẳn không, súng có che mất mục tiêu không.
6. **Nhịp trận.** Tiền có đủ mua súng ở hiệp 2 không, 30 giây mua đồ có thừa không.
7. **Máy.** Sau 10 phút: có nóng không, FPS còn bao nhiêu.
