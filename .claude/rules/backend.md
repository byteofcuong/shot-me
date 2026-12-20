---
paths:
  - "apps/server/**"
---

# Quy tắc backend (apps/server)

- Server là nguồn sự thật duy nhất cho MatchState, HP, Kill, Score, Respawn.
- Mọi message vào được validate bằng zod schema từ `packages/shared` trước khi xử lý.
- `ShotClaim` phải idempotent theo `shotId`; bỏ qua claim trùng hoặc quá hạn (theo timestamp server).
- Rate-limit theo fireRate của Weapon; claim vượt fireRate bị loại.
- Logic luật game viết dạng hàm thuần (pure) để unit test, tách khỏi tầng socket.
- Không lưu vị trí GPS sau khi trận kết thúc. Không log embedding.
- Tên event/state khớp `docs/ontology.md`.
