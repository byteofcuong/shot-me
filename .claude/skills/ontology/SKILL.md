---
name: ontology
description: Maintain and enforce the Shot Me domain ontology in docs/ontology.md (entities, attributes, relations, states, events, invariants). Use when adding or renaming a game concept, message type, state, or shared type; when the user says "ontology", "thuật ngữ", "glossary", "domain model"; when the Stop hook reminds that shared types changed; or to audit that code names match the ontology.
---

# Ontology

`docs/ontology.md` là nguồn sự thật cho từ vựng miền. Code (`packages/shared`), message socket, UI và
tài liệu phải dùng đúng tên trong đó.

## Chế độ

### add / change (thêm hoặc sửa khái niệm)

1. Đọc `docs/ontology.md`. Tìm khái niệm đã có trùng nghĩa — nếu có, dùng lại, không tạo tên mới.
2. Xác định loại: **Entity**, **Value object**, **State** (của state machine), **Event**, hay **Invariant**.
3. Thêm vào đúng mục với các trường:
   - `Code name` (PascalCase cho type/event, camelCase cho field) · `Tiếng Việt` (nhãn UI)
   - Định nghĩa một câu · Thuộc tính (tên: kiểu — ý nghĩa) · Quan hệ (→ Entity, bội số)
   - Ai sở hữu (client/server) · Có rời khỏi máy không (privacy)
4. Nếu là Event: ghi `producer → consumer`, payload, và state transition nó gây ra.
5. Nếu đổi tên: liệt kê mọi chỗ trong code cần đổi (`grep -rn`), đổi cùng commit.
6. Thêm dòng vào mục **Changelog** cuối file: ngày, thay đổi, lý do.

### audit (kiểm tra code khớp ontology)

1. Liệt kê type/interface/schema export từ `packages/shared` và tên event socket ở `apps/server`, `apps/web`.
2. So với ontology: báo (a) tên trong code không có trong ontology, (b) khái niệm ontology không có trong code
   (có thể chưa làm — ghi chú, không coi là lỗi), (c) tên đồng nghĩa/lệch chính tả.
3. Đề xuất sửa; chỉ sửa khi người dùng đồng ý hoặc khi lệch rõ ràng do lỗi gõ.

## Nguyên tắc

- Một khái niệm, một tên. Không đồng nghĩa.
- Dữ liệu được đánh dấu `privacy: device-only` không bao giờ xuất hiện trong message schema.
- Bất biến (invariant) phải kiểm chứng được bằng test ở server; ghi tên test khi đã có.
