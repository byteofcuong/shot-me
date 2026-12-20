# ADR 0003 — So khớp re-ID ở server, đồng đội là ứng viên gây nhiễu

- Trạng thái: **Accepted** (2026-12-20)
- Liên quan: ADR 0001 (trả lời câu hỏi mở "so khớp ở client hay server")

## Quyết định

1. Client tính embedding của người trong tâm ngắm và gửi `ShotClaim.targetEmbedding` (vector số, không phải ảnh).
   Server so với `AppearanceProfile` và gọi `decideHit` (`packages/shared/src/fusion.ts`).
2. `AppearanceProfile` chỉ nằm trên server, không gửi cho client khác (ontology I8).
3. Danh sách ứng viên gồm **mọi người chơi còn sống trừ người bắn, kể cả đồng đội**. Nếu đồng đội đứng đầu
   bảng xếp hạng → `ShotRejected(friendly)`. Nếu chỉ xét địch, ngắm vào đồng đội có thể bị tính nhầm là trúng
   địch giống nhất.
4. Ngưỡng `minReid` (cosine tuyệt đối) chặn người qua đường: khi chỉ còn 1 địch, softmax luôn cho 100%, nên
   phải có ngưỡng tuyệt đối.
   Lớp geo cũng vậy: sau chuẩn hoá, một ứng viên duy nhất đứng sau lưng vẫn đạt 100%, nên `minGeo` (≈ 2σ lệch hướng)
   đặt geo = 0 để loại hẳn (Phase 3).
5. Thứ tự lý do loại: `no-candidates` → `out-of-view` (geo loại hết) → `low-confidence` (reid thấp) →
   `ambiguous` (hai ứng viên sát nhau) → `low-confidence` (fused thấp) → `friendly`.

## Lý do

- Chống gian lận: client không tự khai "tôi bắn trúng X".
- Riêng tư: profile ngoại hình không phát tán tới mọi máy.
- Chi phí: một embedding khoảng 512 số float, tương đương ~2 KB mỗi phát bắn, chấp nhận được.

## Hệ quả

- Độ trễ hit = mạng + so khớp (< 1 ms cho 8 người × 20 embedding).
- Tham số trong `DEFAULT_FUSION_PARAMS` là giá trị khởi điểm; hiệu chỉnh bằng dữ liệu lab Phase 0 (ADR 0002).
