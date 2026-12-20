---
paths:
  - "apps/web/src/vision/**"
---

# Quy tắc vision pipeline

- Pipeline: frame → person detection/pose → crop người trong tâm ngắm → re-ID embedding → candidate ranking.
- Chạy model trong Web Worker (OffscreenCanvas) khi trình duyệt hỗ trợ; fallback main thread có throttle.
- Embedding chuẩn hoá L2, so khớp bằng cosine similarity. Ngưỡng tự tin để trong config, không hard-code rải rác.
- Mỗi kết quả trả về kèm `confidence` và `latencyMs` để debug overlay hiển thị.
- Model và wasm tự host trong `public/models/` (không phụ thuộc CDN lúc chơi). Ghi rõ license model.
- Không lưu ảnh crop vào storage; chỉ giữ embedding trong bộ nhớ trận đấu.
- Mọi thay đổi ngưỡng/thuật toán fusion phải cập nhật ADR hoặc ghi chú trong docs/decisions.
