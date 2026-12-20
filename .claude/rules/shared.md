---
paths:
  - "packages/shared/**"
---

# Quy tắc packages/shared

- Chứa kiểu dữ liệu, zod schema, hằng số luật game dùng chung. Không chứa code phụ thuộc DOM hoặc Node.
- Đổi schema message = breaking change: cập nhật cả client và server trong cùng commit.
- Tên type khớp entity trong `docs/ontology.md`.
